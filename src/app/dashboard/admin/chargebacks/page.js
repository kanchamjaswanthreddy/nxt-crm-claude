'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import SegTabs from '@/components/ui/SegTabs';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import ChargebackModal from '@/components/chargebacks/ChargebackModal';
import { listChargebacks, recordChargebackPayment, updateChargebackEntry } from '@/app/actions/chargebacks';
import { CHARGEBACK_EXPLAINED, reasonLabel, methodLabel, PAYMENT_METHODS } from '@/lib/chargebacks';
import s from './chargebacks.module.css';

// Admins record chargebacks and repayments here, and see what each agent owes back.

const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);
const when = (day) => day ? new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const todayStr = () => new Date().toISOString().slice(0, 10);
const STATUS = { open: 'Owed', waived: 'Waived', void: 'Removed' };
const KIND = { commission: 'Commission', override: 'Override', manual: 'Entered by hand' };

export default function ChargebacksAdmin() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('agents');
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(null);   // { agentId, name, owed }
  const [pay, setPay] = useState({ amount: '', date: todayStr(), method: 'deducted', note: '' });
  const [change, setChange] = useState(null);   // { kind, id, action, title, text }
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const apply = useCallback((r) => {
    if (r.success) { setData(r); setError(''); } else setError(r.error === 'Unauthorized' ? 'Only the owner, admins and IT can open this screen.' : (r.error || 'Could not load the chargebacks.'));
  }, []);
  const load = useCallback(() => listChargebacks().catch(() => ({ success: false })).then(apply), [apply]);
  useEffect(() => { let live = true; listChargebacks().catch(() => ({ success: false })).then(r => { if (live) apply(r); }); return () => { live = false; }; }, [apply]);

  if (error) return <div><PageHeader title="Chargebacks" /><p className={s.error} role="alert">{error}</p></div>;
  if (!data) return <LoadingSpinner label="Loading chargebacks" />;

  const inChargeback = data.balances.filter(b => b.owed > 0);
  const shownChargebacks = data.chargebacks.filter(c => c.status !== 'void');

  const openPay = (b) => { setPaying(b); setPay({ amount: '', date: todayStr(), method: 'deducted', note: '' }); setFormError(''); };
  const savePay = async (e) => {
    e.preventDefault(); setBusy(true); setFormError('');
    const r = await recordChargebackPayment({ agentId: paying.agentId, ...pay }).catch(() => ({ success: false }));
    setBusy(false);
    if (!r.success) { setFormError(r.error || 'Could not save the repayment.'); return; }
    toast.success(r.owed > 0 ? `Saved. ${paying.name} still owes ${usd(r.owed)}.` : `Saved. ${paying.name} has cleared the balance.`);
    setPaying(null); load();
  };
  const ask = (kind, id, action, title, text) => { setChange({ kind, id, action, title, text }); setWhy(''); setFormError(''); };
  const saveChange = async (e) => {
    e.preventDefault(); setBusy(true); setFormError('');
    const r = await updateChargebackEntry(change.kind, change.id, change.action, why).catch(() => ({ success: false }));
    setBusy(false);
    if (!r.success) { setFormError(r.error || 'Could not save the change.'); return; }
    toast.success('Saved.'); setChange(null); load();
  };
  const reopen = async (id) => {
    const r = await updateChargebackEntry('chargeback', id, 'reopen', '').catch(() => ({ success: false }));
    if (r.success) { toast.success('The chargeback is owed again.'); load(); } else toast.error(r.error || 'Could not save the change.');
  };

  return (
    <div>
      <PageHeader title="Chargebacks" subtitle="Commission that has to be paid back after a client cancels"
        actions={<button type="button" className="nxt-btn nxt-btn-primary" onClick={() => setAdding(true)}>Record a Chargeback</button>} />

      <div className={s.intro}>
        <p>{CHARGEBACK_EXPLAINED}</p>
        <p className={s.introTip}>For a policy that is in the CRM, open its commission and use “Record a Chargeback” there: the policy and the amounts fill in for you. Use the button above for a policy that is not in the CRM.</p>
      </div>

      <div className={s.tiles}>
        <section className={s.tile} data-tone="owed"><p>Owed back to NXT now</p><b>{usd(data.totalOwed)}</b></section>
        <section className={s.tile}><p>Agents in chargeback</p><b>{inChargeback.length}</b></section>
        <section className={s.tile}><p>Chargebacks recorded</p><b>{shownChargebacks.length}</b></section>
      </div>

      <div className={s.tabs}>
        <SegTabs label="Chargeback views" value={tab} onChange={setTab} tabs={[
          { key: 'agents', label: `By Agent (${data.balances.length})` },
          { key: 'all', label: `All Chargebacks (${shownChargebacks.length})` },
          { key: 'payments', label: `Repayments (${data.payments.filter(p => p.status !== 'void').length})` },
        ]} />
      </div>

      {tab === 'agents' && (data.balances.length === 0 ? (
        <div className={s.empty}><b>No chargebacks yet</b><p>When a client cancels a policy after its commission was paid, record it here and it appears on the agent’s statement.</p></div>
      ) : (
        <ul className={s.list}>
          {data.balances.map(b => (
            <li key={b.agentId} className={s.row} data-owed={b.owed > 0 || undefined}>
              <span className={s.who}><b>{b.name}</b><small>{b.level || 'Agent'}{b.open > 0 ? `, ${b.open} open` : ''}</small></span>
              <span className={s.fig}><small>Charged back</small>{usd(b.charged)}</span>
              <span className={s.fig}><small>Paid back</small>{usd(b.repaid)}</span>
              <span className={s.fig} data-strong><small>Still owes</small>{usd(b.owed)}</span>
              <span className={s.acts}>
                <Link className="nxt-btn nxt-btn-sm" href={`/dashboard/commissions/statement?agent=${b.agentId}`}>Statement</Link>
                <button type="button" className="nxt-btn nxt-btn-sm nxt-btn-primary" disabled={!(b.owed > 0)} onClick={() => openPay(b)}>Record Repayment</button>
              </span>
            </li>
          ))}
        </ul>
      ))}

      {tab === 'all' && (shownChargebacks.length === 0 ? (
        <div className={s.empty}><b>Nothing recorded</b><p>Chargebacks you record appear here, newest first.</p></div>
      ) : (
        <ul className={s.list}>
          {shownChargebacks.map(c => (
            <li key={c.id} className={s.entry} data-status={c.status}>
              <div className={s.entryMain}>
                <p className={s.entryTop}><b>{c.agentName || 'Agent'}</b><span className={s.pill}>{STATUS[c.status]}</span><span className={s.kind}>{KIND[c.kind] || ''}</span></p>
                <p className={s.meta}>{[c.carrierName, c.product, c.policyNumber && `Policy ${c.policyNumber}`, c.insuredName && `Insured ${c.insuredName}`].filter(Boolean).join(' · ') || 'No policy details'}</p>
                <p className={s.meta}>{reasonLabel(c.reason)}, {when(c.day)}{c.kind === 'override' && c.writingAgentName ? `. Written by ${c.writingAgentName}` : ''}{c.createdByName ? `. Recorded by ${c.createdByName}` : ''}</p>
                {c.note && <p className={s.note}>{c.note}</p>}
                {c.status === 'waived' && c.statusNote && <p className={s.note}>Waived: {c.statusNote}</p>}
              </div>
              <div className={s.entrySide}>
                <b className={s.minus}>-{usd(c.amount)}</b>
                <span className={s.acts}>
                  {c.commissionId && <Link className="nxt-btn nxt-btn-sm" href={`/dashboard/commissions/${c.commissionId}`}>Commission</Link>}
                  {c.status === 'open' && <button type="button" className="nxt-btn nxt-btn-sm" onClick={() => ask('chargeback', c.id, 'waive', 'Waive This Chargeback', `${c.agentName} will no longer owe ${usd(c.amount)}. It stays on the statement, marked as waived.`)}>Waive</button>}
                  {c.status === 'open' && <button type="button" className="nxt-btn nxt-btn-sm nxt-btn-danger" onClick={() => ask('chargeback', c.id, 'void', 'Remove This Chargeback', `Use this only if it was entered by mistake. It disappears from ${c.agentName}’s statement.`)}>Remove</button>}
                  {c.status === 'waived' && <button type="button" className="nxt-btn nxt-btn-sm" onClick={() => reopen(c.id)}>Make It Owed Again</button>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ))}

      {tab === 'payments' && (data.payments.filter(p => p.status !== 'void').length === 0 ? (
        <div className={s.empty}><b>No repayments yet</b><p>When an agent pays money back, or you deduct it from a commission payment, record it from the By Agent tab.</p></div>
      ) : (
        <ul className={s.list}>
          {data.payments.filter(p => p.status !== 'void').map(p => (
            <li key={p.id} className={s.entry}>
              <div className={s.entryMain}>
                <p className={s.entryTop}><b>{p.agentName}</b></p>
                <p className={s.meta}>{methodLabel(p.method)}, {when(p.day)}{p.createdByName ? `. Recorded by ${p.createdByName}` : ''}</p>
                {p.note && <p className={s.note}>{p.note}</p>}
              </div>
              <div className={s.entrySide}>
                <b className={s.plus}>+{usd(p.amount)}</b>
                <span className={s.acts}><button type="button" className="nxt-btn nxt-btn-sm nxt-btn-danger" onClick={() => ask('payment', p.id, 'void', 'Remove This Repayment', `Use this only if it was entered by mistake. ${p.agentName} will owe ${usd(p.amount)} again.`)}>Remove</button></span>
              </div>
            </li>
          ))}
        </ul>
      ))}

      <ChargebackModal isOpen={adding} onClose={() => setAdding(false)} agents={data.agents.map(a => ({ id: a.id, full_name: a.name, nxt_id: a.nxtId }))}
        onSaved={() => { toast.success('Chargeback recorded. The agent has been told.'); load(); }} />

      <Modal isOpen={!!paying} onClose={() => !busy && setPaying(null)} title="Record a Repayment" size="md">
        {paying && (
          <form className={s.form} onSubmit={savePay} noValidate>
            <p className={s.lead}><b>{paying.name}</b> owes <b>{usd(paying.owed)}</b>.</p>
            <div className={s.grid}>
              <label className={s.field}><span>Amount paid back</span><input type="number" inputMode="decimal" min="0" step="0.01" max={paying.owed} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
              <label className={s.field}><span>Date</span><input type="date" max={todayStr()} value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></label>
            </div>
            <button type="button" className={s.linkBtn} onClick={() => setPay({ ...pay, amount: String(paying.owed) })}>Use the full {usd(paying.owed)}</button>
            <label className={s.field}><span>How it was paid</span>
              <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{PAYMENT_METHODS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
            </label>
            <label className={s.field}><span>Note <em>optional</em></span><input type="text" maxLength={300} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} /></label>
            {formError && <p className={s.error} role="alert">{formError}</p>}
            <div className={s.foot}>
              <button type="button" className="nxt-btn" onClick={() => setPaying(null)} disabled={busy}>Cancel</button>
              <button type="submit" className="nxt-btn nxt-btn-primary" disabled={busy || !(Number(pay.amount) > 0)}>{busy ? 'Saving…' : 'Save Repayment'}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal isOpen={!!change} onClose={() => !busy && setChange(null)} title={change?.title || ''} size="md">
        {change && (
          <form className={s.form} onSubmit={saveChange} noValidate>
            <p className={s.lead}>{change.text}</p>
            <label className={s.field}><span>Why</span><input type="text" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="A short note for the record" /></label>
            {formError && <p className={s.error} role="alert">{formError}</p>}
            <div className={s.foot}>
              <button type="button" className="nxt-btn" onClick={() => setChange(null)} disabled={busy}>Cancel</button>
              <button type="submit" className={`nxt-btn ${change.action === 'void' ? 'nxt-btn-danger' : 'nxt-btn-primary'}`} disabled={busy || !why.trim()}>{busy ? 'Saving…' : change.action === 'waive' ? 'Waive It' : 'Remove It'}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
