'use client';

import React, { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import AgentSearchSelect from '@/components/AgentSearchSelect';
import { fetchChargebackContext, recordChargeback } from '@/app/actions/chargebacks';
import { CHARGEBACK_REASONS, CHARGEBACK_EXPLAINED } from '@/lib/chargebacks';
import s from './chargebacks.module.css';

// Records a chargeback. Opened two ways:
//   with commissionId: the policy and the amounts paid are filled in from the commission;
//   without it: an admin picks the agent and types the policy details (for policies that are not in the CRM).

const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);
const todayStr = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ reason: 'cancelled', cancelDate: todayStr(), note: '', amount: '', agentId: '', carrierName: '', product: '', policyNumber: '', insuredName: '' });

export default function ChargebackModal({ isOpen, onClose, onSaved, commissionId = null, agents = [] }) {
  const [ctx, setCtx] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(blank);
  const [leaders, setLeaders] = useState({});     // overrideId -> { on, amount }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !commissionId) return undefined;
    let live = true;
    fetchChargebackContext(commissionId).catch(() => ({ success: false })).then(r => {
      if (!live) return;
      if (!r.success) { setLoadError(r.error || 'Could not load this commission.'); return; }
      setCtx(r); setLoadError('');
      setForm(f => ({ ...f, amount: r.writer.remaining > 0 ? String(r.writer.remaining) : '', carrierName: r.commission.carrierName, product: r.commission.product, policyNumber: r.commission.policyNumber, insuredName: r.commission.insuredName }));
      setLeaders(Object.fromEntries(r.leaders.map(l => [l.overrideId, { on: l.remaining > 0, amount: l.remaining > 0 ? String(l.remaining) : '' }])));
    });
    return () => { live = false; };
  }, [isOpen, commissionId]);

  const close = () => { if (saving) return; setCtx(null); setForm(blank()); setLeaders({}); setError(''); setLoadError(''); onClose(); };
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const leaderTotal = ctx ? ctx.leaders.reduce((t, l) => t + (leaders[l.overrideId]?.on ? Number(leaders[l.overrideId].amount) || 0 : 0), 0) : 0;
  const total = (Number(form.amount) || 0) + leaderTotal;

  const save = async (e) => {
    e.preventDefault(); setError(''); setSaving(true);
    const res = await recordChargeback({
      ...form, commissionId: commissionId || null,
      leaders: ctx ? ctx.leaders.filter(l => leaders[l.overrideId]?.on).map(l => ({ overrideId: l.overrideId, amount: leaders[l.overrideId].amount })) : [],
    }).catch(() => ({ success: false, error: 'Could not save. Check your connection and try again.' }));
    setSaving(false);
    if (!res.success) { setError(res.error || 'Could not save the chargeback.'); return; }
    setCtx(null); setForm(blank()); setLeaders({});
    onSaved?.(res); onClose();
  };

  const waiting = commissionId && !ctx && !loadError;

  return (
    <Modal isOpen={isOpen} onClose={close} title="Record a Chargeback" size="lg">
      {loadError ? <p className={s.error} role="alert">{loadError}</p> : waiting ? <p className={s.muted}>Loading the policy…</p> : (
        <form className={s.form} onSubmit={save} noValidate>
          <p className={s.explain}>{CHARGEBACK_EXPLAINED}</p>

          {ctx ? (
            <dl className={s.policy}>
              <div><dt>Carrier</dt><dd>{ctx.commission.carrierName || 'Not recorded'}</dd></div>
              <div><dt>Writing agent</dt><dd>{ctx.writer.name}</dd></div>
              <div><dt>Premium</dt><dd>{ctx.commission.premiumAmount != null ? usd(ctx.commission.premiumAmount) : 'Not recorded'}</dd></div>
              <div><dt>Commission</dt><dd>{usd(ctx.writer.paid)} <em>{ctx.commission.status === 'paid' ? 'paid' : 'not marked paid yet'}</em></dd></div>
            </dl>
          ) : (
            <label className={s.field}>
              <span>Agent who owes it back</span>
              <AgentSearchSelect items={agents} value={form.agentId} onChange={(id) => setForm(f => ({ ...f, agentId: id }))} placeholder="Search by name or NXT ID" />
            </label>
          )}

          {ctx && ctx.commission.status !== 'paid' && (
            <p className={s.caution} role="status">This commission is not marked as paid in the CRM. Record a chargeback only if the money was really paid to the agent.</p>
          )}

          <div className={s.grid}>
            <label className={s.field}><span>Policy number</span><input type="text" maxLength={60} value={form.policyNumber} onChange={set('policyNumber')} /></label>
            <label className={s.field}><span>Insured person</span><input type="text" maxLength={120} value={form.insuredName} onChange={set('insuredName')} /></label>
            {!ctx && <label className={s.field}><span>Carrier</span><input type="text" maxLength={120} value={form.carrierName} onChange={set('carrierName')} /></label>}
            {!ctx && <label className={s.field}><span>Product</span><input type="text" maxLength={120} value={form.product} onChange={set('product')} /></label>}
            <label className={s.field}>
              <span>Reason</span>
              <select value={form.reason} onChange={set('reason')}>{CHARGEBACK_REASONS.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
            </label>
            <label className={s.field}><span>Date the policy was cancelled</span><input type="date" max={todayStr()} value={form.cancelDate} onChange={set('cancelDate')} /></label>
          </div>

          <fieldset className={s.owed}>
            <legend>Who owes what back</legend>
            <label className={s.owedRow}>
              <span><b>{ctx ? ctx.writer.name : 'The agent'}</b><small>{ctx ? `Commission paid ${usd(ctx.writer.paid)}${ctx.writer.alreadyCharged > 0 ? `, ${usd(ctx.writer.alreadyCharged)} already charged back` : ''}` : 'Amount to pay back'}</small></span>
              <span className={s.amount}><i>$</i><input type="number" inputMode="decimal" min="0" step="0.01" value={form.amount} onChange={set('amount')} aria-label="Amount the agent owes back" /></span>
            </label>
            {ctx && ctx.leaders.map(l => {
              const row = leaders[l.overrideId] || { on: false, amount: '' };
              return (
                <div key={l.overrideId} className={s.owedRow} data-off={!row.on || undefined}>
                  <label className={s.check}>
                    <input type="checkbox" checked={row.on} disabled={l.remaining <= 0} onChange={(e) => setLeaders(x => ({ ...x, [l.overrideId]: { ...row, on: e.target.checked } }))} />
                    <span><b>{l.name}</b><small>Override paid {usd(l.paid)}{l.percent != null ? ` (${l.percent}%)` : ''}{l.alreadyCharged > 0 ? `, ${usd(l.alreadyCharged)} already charged back` : ''}</small></span>
                  </label>
                  <span className={s.amount}><i>$</i><input type="number" inputMode="decimal" min="0" step="0.01" value={row.amount} disabled={!row.on} onChange={(e) => setLeaders(x => ({ ...x, [l.overrideId]: { ...row, amount: e.target.value } }))} aria-label={`Amount ${l.name} owes back`} /></span>
                </div>
              );
            })}
            <p className={s.total}><span>Total charged back</span><b>{usd(total)}</b></p>
          </fieldset>

          <label className={s.field}>
            <span>Note for the agent {form.reason !== 'other' && <em>optional</em>}</span>
            <textarea rows={2} maxLength={500} value={form.note} onChange={set('note')} placeholder="For example: carrier letter dated Nov 20, client moved abroad" />
          </label>

          {error && <p className={s.error} role="alert">{error}</p>}
          <div className={s.foot}>
            <button type="button" className="nxt-btn" onClick={close} disabled={saving}>Cancel</button>
            <button type="submit" className="nxt-btn nxt-btn-primary" disabled={saving || !(total > 0)}>{saving ? 'Saving…' : 'Record Chargeback'}</button>
          </div>
          <p className={s.muted}>Each person is told in Messages and it appears on their statement straight away.</p>
        </form>
      )}
    </Modal>
  );
}
