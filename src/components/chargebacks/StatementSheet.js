import React from 'react';
import { CHARGEBACK_EXPLAINED, reasonLabel, methodLabel } from '@/lib/chargebacks';
import s from './statementSheet.module.css';

// The statement itself, on NXT letterhead. Shown on the statement screen and, alone, on the print page.

const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);
const when = (day) => day ? new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const words = (t) => String(t || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const TYPE = { initial: 'First year', trail: 'Trail', renewal: 'Renewal' };
const KIND = { commission: 'Commission', override: 'Override', manual: 'Commission' };

export default function StatementSheet({ data, loading = false }) {
  const { agent, totals, lines, period } = data;
  const periodText = period.from ? `${when(period.from)} to ${when(period.to)}` : `Everything up to ${when(period.to)}`;
  const nothing = lines.commissions.length + lines.overrides.length + lines.chargebacks.length + lines.payments.length === 0;

  return (
    <article className={s.sheet} data-loading={loading || undefined} aria-busy={loading}>
        <header className={s.head}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.logo} src="/new-nxt-logo.png" alt="NXT Financial Group" width={184} height={85} />
          <div className={s.headText}>
            <h2>Commission and Chargeback Statement</h2>
            <p>{periodText}</p>
          </div>
        </header>

        <section className={s.top}>
          <dl className={s.agent}>
            <div><dt>Agent</dt><dd>{agent.name}</dd></div>
            <div><dt>Level</dt><dd>{agent.level || 'Not set'}</dd></div>
            <div><dt>NXT ID</dt><dd>{agent.nxtId || 'Not set'}</dd></div>
            <div><dt>Statement date</dt><dd>{when(data.today)}</dd></div>
          </dl>
          <div className={s.owed} data-clear={!data.inChargeback || undefined}>
            <p>{data.inChargeback ? 'Owed back to NXT' : 'Chargeback balance'}</p>
            <b>{usd(totals.owed)}</b>
            <span className={s.status}>{data.inChargeback ? 'In Chargeback' : 'Nothing Owed'}</span>
          </div>
        </section>

        {nothing && <p className={s.none}>Nothing to show for this period. Paid commissions, overrides and any chargebacks appear here.</p>}

        {lines.chargebacks.length > 0 && (
          <section className={s.block}>
            <h3>Chargebacks</h3>
            <p className={s.blockNote}>Commission that has to be paid back because the policy was cancelled, lapsed or was not taken.</p>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead><tr><th>Date</th><th>Company</th><th>Product</th><th>Policy</th><th>Insured</th><th>Reason</th><th>Type</th><th className={s.num}>Amount</th></tr></thead>
                <tbody>
                  {lines.chargebacks.map(c => (
                    <tr key={c.id} data-waived={c.status === 'waived' || undefined}>
                      <td>{when(c.day)}</td><td>{c.carrierName}</td><td>{words(c.product)}</td><td>{c.policyNumber}</td><td>{c.insuredName}</td>
                      <td>{reasonLabel(c.reason)}{c.note ? <small>{c.note}</small> : null}{c.status === 'waived' ? <small>Waived{c.statusNote ? `: ${c.statusNote}` : ''}</small> : null}</td>
                      <td>{KIND[c.kind]}{c.kind === 'override' && c.writingAgentName ? <small>Written by {c.writingAgentName}</small> : null}</td>
                      <td className={s.num} data-neg>{c.status === 'waived' ? <s>-{usd(c.amount)}</s> : `-${usd(c.amount)}`}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={7}>Total charged back{totals.waived > 0 ? ` (${usd(totals.waived)} waived, not counted)` : ''}</td><td className={s.num} data-neg>-{usd(totals.chargedBack)}</td></tr></tfoot>
              </table>
            </div>
          </section>
        )}

        {lines.payments.length > 0 && (
          <section className={s.block}>
            <h3>Paid Back</h3>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead><tr><th>Date</th><th>How</th><th>Note</th><th className={s.num}>Amount</th></tr></thead>
                <tbody>{lines.payments.map(p => <tr key={p.id}><td>{when(p.day)}</td><td>{methodLabel(p.method)}</td><td>{p.note}</td><td className={s.num} data-pos>+{usd(p.amount)}</td></tr>)}</tbody>
                <tfoot><tr><td colSpan={3}>Total paid back</td><td className={s.num} data-pos>+{usd(totals.repaid)}</td></tr></tfoot>
              </table>
            </div>
          </section>
        )}

        {lines.commissions.length > 0 && (
          <section className={s.block}>
            <h3>Commissions on Your Own Sales</h3>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead><tr><th>Date</th><th>Company</th><th>Product</th><th>Policy</th><th>Insured</th><th className={s.num}>Premium</th><th className={s.num}>Rate</th><th>Type</th><th>Status</th><th className={s.num}>Income</th></tr></thead>
                <tbody>
                  {lines.commissions.map(c => (
                    <tr key={c.id} data-pending={c.status !== 'paid' || undefined}>
                      <td>{when(c.status === 'paid' ? (c.paidDay || c.day) : c.day)}</td><td>{c.carrierName}</td><td>{words(c.product)}</td><td>{c.policyNumber}</td><td>{c.insuredName}</td>
                      <td className={s.num}>{c.premiumAmount != null ? usd(c.premiumAmount) : ''}</td><td className={s.num}>{c.ratePercent != null ? `${c.ratePercent}%` : ''}</td>
                      <td>{TYPE[c.type] || words(c.type)}</td><td>{c.status === 'paid' ? 'Paid' : 'Pending'}</td>
                      <td className={s.num}>{usd(c.status === 'paid' && c.paidAmount != null ? c.paidAmount : c.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={9}>Total paid</td><td className={s.num}>{usd(totals.commissionsPaid)}</td></tr>
                  {totals.commissionsPending > 0 && <tr data-soft><td colSpan={9}>Pending, not paid yet</td><td className={s.num}>{usd(totals.commissionsPending)}</td></tr>}
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {lines.overrides.length > 0 && (
          <section className={s.block}>
            <h3>Overrides From Your Team</h3>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead><tr><th>Date</th><th>Company</th><th>Product</th><th>Policy</th><th>Insured</th><th>Writing agent</th><th className={s.num}>Premium</th><th className={s.num}>Override</th><th>Status</th><th className={s.num}>Income</th></tr></thead>
                <tbody>
                  {lines.overrides.map(o => (
                    <tr key={o.id} data-pending={o.status !== 'paid' || undefined}>
                      <td>{when(o.day)}</td><td>{o.carrierName}</td><td>{words(o.product)}</td><td>{o.policyNumber}</td><td>{o.insuredName}</td><td>{o.writingAgentName}</td>
                      <td className={s.num}>{o.premiumAmount != null ? usd(o.premiumAmount) : ''}</td><td className={s.num}>{o.percent != null ? `${o.percent}%` : ''}</td>
                      <td>{o.status === 'paid' ? 'Paid' : 'Pending'}</td><td className={s.num}>{usd(o.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={9}>Total paid</td><td className={s.num}>{usd(totals.overridesPaid)}</td></tr>
                  {totals.overridesPending > 0 && <tr data-soft><td colSpan={9}>Pending, not paid yet</td><td className={s.num}>{usd(totals.overridesPending)}</td></tr>}
                </tfoot>
              </table>
            </div>
          </section>
        )}

        <section className={s.summary}>
          <div>
            <h3>This Period</h3>
            <dl>
              <div><dt>Commissions paid</dt><dd>{usd(totals.commissionsPaid)}</dd></div>
              <div><dt>Overrides paid</dt><dd>{usd(totals.overridesPaid)}</dd></div>
              <div><dt>Charged back</dt><dd data-neg>-{usd(totals.chargedBack)}</dd></div>
              <div data-total><dt>Paid, less chargebacks</dt><dd data-neg={totals.net < 0 || undefined}>{totals.net < 0 ? `-${usd(-totals.net)}` : usd(totals.net)}</dd></div>
            </dl>
          </div>
          <div>
            <h3>Chargeback Balance on {when(period.to)}</h3>
            <dl>
              <div data-total><dt>Still owed back to NXT</dt><dd data-neg={totals.owed > 0 || undefined}>{usd(totals.owed)}</dd></div>
              {totals.credit > 0 && <div><dt>Paid back more than was owed</dt><dd>{usd(totals.credit)}</dd></div>}
            </dl>
            <p className={s.blockNote}>All open chargebacks up to this date, less everything paid back.</p>
          </div>
        </section>

        <footer className={s.foot}>
          <p><b>What a chargeback is.</b> {CHARGEBACK_EXPLAINED}</p>
          <p>Questions about a line on this statement? Write to your upline leader or the NXT back office before the next commission run.</p>
          <p className={s.address}>NXT Financial Group | NXT World Holdings Inc. | 75 Pleasant Street, Unit 207, Malden, MA 02148 | nxtfinancialgroup.com</p>
        </footer>
    </article>
  );
}
