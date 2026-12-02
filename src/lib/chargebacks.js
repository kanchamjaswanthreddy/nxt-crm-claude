// Chargebacks: money an agent owes back to NXT after a client cancels a policy (or stops paying)
// once the commission on it has been paid. No 'use server' here: these are plain helpers and sums,
// shared by the server actions and the screens, and easy to test on their own.

export const CHARGEBACK_REASONS = [
  { key: 'cancelled', label: 'Client cancelled the policy' },
  { key: 'lapsed', label: 'Policy lapsed (client stopped paying)' },
  { key: 'not_taken', label: 'Policy not taken or returned in the free-look period' },
  { key: 'reduced', label: 'Premium was reduced' },
  { key: 'other', label: 'Other' },
];
export const reasonLabel = (key) => (CHARGEBACK_REASONS.find(r => r.key === key) || CHARGEBACK_REASONS[4]).label;

export const PAYMENT_METHODS = [
  { key: 'deducted', label: 'Deducted from a commission payment' },
  { key: 'bank', label: 'Bank transfer or cheque from the agent' },
  { key: 'other', label: 'Other' },
];
export const methodLabel = (key) => (PAYMENT_METHODS.find(m => m.key === key) || PAYMENT_METHODS[2]).label;

// Shown on every statement and on the screens that record a chargeback.
export const CHARGEBACK_EXPLAINED =
  'A chargeback happens when a client cancels a policy, lets it lapse or does not take it after the commission on it was paid. ' +
  'The carrier takes that commission back, so the agent who was paid it owes the same amount back. ' +
  'Leaders who were paid an override on the same policy owe their override back too.';

export const cents = (n) => Math.round((Number(n) || 0) * 100);
export const money2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (list, pick) => money2(list.reduce((t, x) => t + cents(pick(x)), 0) / 100);

/** A date as YYYY-MM-DD, from an ISO string, a Date or a Firestore timestamp. */
export function dayOf(v) {
  if (!v) return null;
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
  const d = typeof v.toDate === 'function' ? v.toDate() : v;
  return d instanceof Date && !isNaN(d) ? d.toISOString().slice(0, 10) : null;
}
const inPeriod = (day, from, to) => !!day && (!from || day >= from) && (!to || day <= to);

/** What one agent owes right now: open chargebacks minus what has been paid back. Never below zero. */
export function balanceOwed(chargebacks, payments, asOf) {
  const cb = chargebacks.filter(c => c.status === 'open' && (!asOf || (c.day || '') <= asOf));
  const pay = payments.filter(p => p.status !== 'void' && (!asOf || (p.day || '') <= asOf));
  const charged = sum(cb, c => c.amount);
  const repaid = sum(pay, p => p.amount);
  const owed = money2(charged - repaid);
  return { charged, repaid, owed: Math.max(0, owed), credit: owed < 0 ? money2(-owed) : 0 };
}

/**
 * The figures of one agent's statement.
 * commissions: [{ day, paidDay, status, amount, paidAmount, ... }]   own sales
 * overrides:   [{ day, status, amount, ... }]                        paid on the team's sales
 * chargebacks: [{ day, status: 'open' | 'waived' | 'void', amount, ... }]
 * payments:    [{ day, status: 'ok' | 'void', amount, ... }]
 * from / to: optional YYYY-MM-DD limits for the lines shown. The balance owed is always the running balance up to `to`.
 */
export function buildStatement({ commissions = [], overrides = [], chargebacks = [], payments = [], from = null, to = null }) {
  const lineDay = (c) => (c.status === 'paid' ? (c.paidDay || c.day) : c.day);
  const paidOf = (c) => (c.paidAmount != null ? c.paidAmount : c.amount);

  const comm = commissions.filter(c => inPeriod(lineDay(c), from, to)).sort((a, b) => (lineDay(a) || '').localeCompare(lineDay(b) || ''));
  const over = overrides.filter(o => inPeriod(o.day, from, to)).sort((a, b) => (a.day || '').localeCompare(b.day || ''));
  const cbs = chargebacks.filter(c => c.status !== 'void' && inPeriod(c.day, from, to)).sort((a, b) => (a.day || '').localeCompare(b.day || ''));
  const pays = payments.filter(p => p.status !== 'void' && inPeriod(p.day, from, to)).sort((a, b) => (a.day || '').localeCompare(b.day || ''));

  const commissionsPaid = sum(comm.filter(c => c.status === 'paid'), paidOf);
  const commissionsPending = sum(comm.filter(c => c.status !== 'paid'), c => c.amount);
  const overridesPaid = sum(over.filter(o => o.status === 'paid'), o => o.amount);
  const overridesPending = sum(over.filter(o => o.status !== 'paid'), o => o.amount);
  const chargedBack = sum(cbs.filter(c => c.status === 'open'), c => c.amount);
  const waived = sum(cbs.filter(c => c.status === 'waived'), c => c.amount);
  const repaid = sum(pays, p => p.amount);
  const balance = balanceOwed(chargebacks, payments, to);

  return {
    lines: { commissions: comm, overrides: over, chargebacks: cbs, payments: pays },
    totals: {
      commissionsPaid, commissionsPending, overridesPaid, overridesPending,
      earnedPaid: money2(commissionsPaid + overridesPaid),
      chargedBack, waived, repaid,
      // What the period comes to: money paid to the agent, less what was charged back in the same period.
      net: money2(commissionsPaid + overridesPaid - chargedBack),
      owed: balance.owed, credit: balance.credit,
    },
    inChargeback: balance.owed > 0,
  };
}

/** Preset periods for the statement screen. `today` is YYYY-MM-DD. */
export function statementPeriods(today) {
  const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const month = (yy, mm) => ({ from: `${yy}-${pad(mm)}-01`, to: `${yy}-${pad(mm)}-${pad(lastDay(yy, mm))}` });
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  return [
    { key: 'all', label: 'All time', from: null, to: today },
    { key: 'month', label: 'This month', from: `${y}-${pad(m)}-01`, to: today },
    { key: 'last', label: 'Last month', ...month(prev.y, prev.m) },
    { key: 'year', label: 'This year', from: `${y}-01-01`, to: today },
  ];
}
