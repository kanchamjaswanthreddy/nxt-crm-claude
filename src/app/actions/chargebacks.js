'use server';

import { getAdminApp } from '@/lib/firebase/adminApp';
import { requireUser, requireAdmin } from '@/lib/serverAuth';
import { AGENT_LEVELS, getDisplayName } from '@/lib/constants';
import { postSystemMessage, notify } from '@/lib/agentPage';
import { CHARGEBACK_REASONS, PAYMENT_METHODS, reasonLabel, balanceOwed, buildStatement, cents, money2, dayOf } from '@/lib/chargebacks';

// Chargebacks and the agent statement.
//
// Two collections, both read and written only here (the browser has no access to them):
//   chargebacks        one record per person per cancelled policy: what they owe back
//   chargebackPayments money an agent has paid back, or had deducted
// Recording a chargeback never changes the original commission or deal record.

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'https://crm.nxtfinancialgroup.com';
const STATEMENT_HREF = '/dashboard/commissions/statement';
const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);
const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const validDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : null);
const today = () => new Date().toISOString().slice(0, 10);
const privileged = (c) => c.isOwner || c.role === 'admin' || c.role === 'it_engineer';
const levelTitle = (a) => (AGENT_LEVELS.find(l => l.level === Number(a?.agentLevel)) || {}).title || '';

const shapeChargeback = (d) => {
  const x = d.data();
  return {
    id: d.id, agentId: x.agentId, agentName: x.agentName || '', kind: x.kind, commissionId: x.commissionId || null, dealId: x.dealId || null,
    carrierName: x.carrierName || '', product: x.product || '', policyNumber: x.policyNumber || '', insuredName: x.insuredName || '',
    writingAgentName: x.writingAgentName || '', premiumAmount: x.premiumAmount ?? null, originalAmount: x.originalAmount ?? null,
    amount: Number(x.amount) || 0, reason: x.reason || 'other', day: x.cancelDate || dayOf(x.createdAt), note: x.note || '',
    status: x.status || 'open', statusNote: x.statusNote || '', createdByName: x.createdByName || '', createdAt: dayOf(x.createdAt),
  };
};
const shapePayment = (d) => {
  const x = d.data();
  return { id: d.id, agentId: x.agentId, amount: Number(x.amount) || 0, day: x.date || dayOf(x.createdAt), method: x.method || 'other', note: x.note || '', status: x.status || 'ok', createdByName: x.createdByName || '' };
};

async function loadAgent(db, agencyId, agentId) {
  if (!agentId) return null;
  const snap = await db.collection('agents').doc(String(agentId)).get();
  if (!snap.exists || snap.data().agency_id !== agencyId) return null;
  return { id: snap.id, ...snap.data() };
}

/** Policy details for a commission, gathered from its deal, carrier and lead. Used to pre-fill the form and to print statements. */
async function policyDetails(db, comm) {
  const [dealSnap, carrierSnap] = await Promise.all([
    comm.dealId ? db.collection('deals').doc(comm.dealId).get() : null,
    comm.carrierId ? db.collection('carriers').doc(comm.carrierId).get() : null,
  ]);
  const deal = dealSnap && dealSnap.exists ? dealSnap.data() : {};
  let insuredName = '';
  if (deal.leadId) {
    const lead = await db.collection('leads').doc(deal.leadId).get();
    if (lead.exists) insuredName = [lead.data().firstName, lead.data().lastName].filter(Boolean).join(' ');
  }
  return {
    carrierName: carrierSnap && carrierSnap.exists ? (carrierSnap.data().name || '') : '',
    product: comm.policyType || deal.policyType || '',
    policyNumber: deal.policyNumber || '',
    insuredName,
    premiumAmount: comm.premiumAmount ?? deal.premiumAmount ?? null,
  };
}

/** Tells the person, in Messages and in the bell, that something changed on their statement. */
async function tell(db, admin, agencyId, agentId, text) {
  try {
    await postSystemMessage(db, admin, agencyId, agentId, `${text}\n\nSee your statement: ${BASE_URL}${STATEMENT_HREF}`);
    await notify(db, admin, agencyId, agentId, text.split('\n')[0].slice(0, 180), STATEMENT_HREF);
  } catch { /* the record is saved; a failed message must not undo it */ }
}

/**
 * Admin: everything needed to record a chargeback on one commission: the policy, what was paid to the writing agent
 * and to each leader, and what has already been charged back on it.
 */
export async function fetchChargebackContext(commissionId) {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  try {
    const db = getAdminApp().firestore();
    const snap = await db.collection('commissions').doc(String(commissionId || '')).get();
    if (!snap.exists || snap.data().agencyId !== caller.agencyId) return { success: false, error: 'This commission could not be found.' };
    const comm = snap.data();
    const [details, agent, overridesSnap, existingSnap] = await Promise.all([
      policyDetails(db, comm),
      loadAgent(db, caller.agencyId, comm.agentId),
      db.collection('commissionOverrides').where('originatingCommissionId', '==', snap.id).get(),
      db.collection('chargebacks').where('commissionId', '==', snap.id).get(),
    ]);
    const existing = existingSnap.docs.map(shapeChargeback).filter(c => c.status === 'open');
    const already = (agentId, kind) => money2(existing.filter(c => c.agentId === agentId && c.kind === kind).reduce((t, c) => t + cents(c.amount), 0) / 100);

    const leaders = [];
    for (const o of overridesSnap.docs) {
      const od = o.data();
      if (od.agencyId !== caller.agencyId || !od.beneficiaryAgentId) continue;
      const b = await loadAgent(db, caller.agencyId, od.beneficiaryAgentId);
      const paid = Number(od.overrideAmount) || 0;
      leaders.push({ overrideId: o.id, agentId: od.beneficiaryAgentId, name: b ? getDisplayName(b) : 'Former agent', percent: od.overridePercent ?? null,
        paid, status: od.status || 'pending', alreadyCharged: already(od.beneficiaryAgentId, 'override'), remaining: Math.max(0, money2(paid - already(od.beneficiaryAgentId, 'override'))) });
    }
    const paid = Number(comm.status === 'paid' && comm.actualPaidAmount != null ? comm.actualPaidAmount : comm.commissionAmount) || 0;
    return {
      success: true,
      commission: { id: snap.id, status: comm.status || 'pending', type: comm.commissionType || 'initial', ratePercent: comm.commissionRatePercent ?? null, ...details },
      writer: { agentId: comm.agentId, name: agent ? getDisplayName(agent) : 'Former agent', paid, alreadyCharged: already(comm.agentId, 'commission'), remaining: Math.max(0, money2(paid - already(comm.agentId, 'commission'))) },
      leaders,
      reasons: CHARGEBACK_REASONS,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Admin: record a chargeback.
 * With `commissionId`: charges the writing agent `amount`, and each leader listed in `leaders` ([{ overrideId, amount }]) their override.
 * Without it: a single chargeback against `agentId`, with the policy details typed in by hand.
 */
export async function recordChargeback(input = {}) {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  const admin = getAdminApp(); const db = admin.firestore();

  const reason = CHARGEBACK_REASONS.some(r => r.key === input.reason) ? input.reason : null;
  if (!reason) return { success: false, error: 'Choose a reason for the chargeback.' };
  const cancelDate = validDay(input.cancelDate);
  if (!cancelDate) return { success: false, error: 'Enter the date the policy was cancelled.' };
  if (cancelDate > today()) return { success: false, error: 'The cancel date cannot be in the future.' };
  const note = clean(input.note, 500);
  if (reason === 'other' && !note) return { success: false, error: 'Add a note saying why, since the reason is “Other”.' };
  const amount = money2(input.amount);
  const leadersIn = Array.isArray(input.leaders) ? input.leaders.slice(0, 20) : [];

  try {
    const now = admin.firestore.FieldValue.serverTimestamp();
    const base = { agencyId: caller.agencyId, reason, cancelDate, note, status: 'open', createdBy: caller.uid, createdByName: caller.fullName || caller.email || '', createdAt: now, updatedAt: now };
    const groupId = db.collection('chargebacks').doc().id;
    const created = [];   // [{ agentId, amount, kind }]
    let details;

    if (input.commissionId) {
      const commRef = db.collection('commissions').doc(String(input.commissionId));
      const commSnap = await commRef.get();
      if (!commSnap.exists || commSnap.data().agencyId !== caller.agencyId) return { success: false, error: 'This commission could not be found.' };
      const comm = commSnap.data();
      const found = await policyDetails(db, comm);
      const writer = await loadAgent(db, caller.agencyId, comm.agentId);
      details = {
        carrierName: clean(input.carrierName, 120) || found.carrierName, product: clean(input.product, 120) || found.product,
        policyNumber: clean(input.policyNumber, 60) || found.policyNumber, insuredName: clean(input.insuredName, 120) || found.insuredName,
        premiumAmount: found.premiumAmount, writingAgentName: writer ? getDisplayName(writer) : '', commissionId: commRef.id, dealId: comm.dealId || null, groupId,
      };

      // Who is charged what. The amounts are checked again inside the transaction against what is already charged.
      const wanted = [];
      if (amount > 0) wanted.push({ kind: 'commission', agentId: comm.agentId, amount, overrideId: null });
      for (const l of leadersIn) { const a = money2(l && l.amount); if (l && l.overrideId && a > 0) wanted.push({ kind: 'override', overrideId: String(l.overrideId), amount: a }); }
      if (wanted.length === 0) return { success: false, error: 'Enter an amount to charge back.' };

      const error = await db.runTransaction(async (tx) => {
        const existing = (await tx.get(db.collection('chargebacks').where('commissionId', '==', commRef.id))).docs.map(d => d.data()).filter(c => c.status === 'open');
        const charged = (agentId, kind) => existing.filter(c => c.agentId === agentId && c.kind === kind).reduce((t, c) => t + cents(c.amount), 0);
        const writes = [];
        for (const w of wanted) {
          let paid; let agentId = w.agentId; let name;
          if (w.kind === 'commission') {
            paid = Number(comm.status === 'paid' && comm.actualPaidAmount != null ? comm.actualPaidAmount : comm.commissionAmount) || 0;
            name = details.writingAgentName;
          } else {
            const o = await tx.get(db.collection('commissionOverrides').doc(w.overrideId));
            if (!o.exists || o.data().originatingCommissionId !== commRef.id || o.data().agencyId !== caller.agencyId) return 'One of the leaders listed does not belong to this commission.';
            agentId = o.data().beneficiaryAgentId; paid = Number(o.data().overrideAmount) || 0;
            const b = await loadAgent(db, caller.agencyId, agentId); name = b ? getDisplayName(b) : '';
          }
          if (!agentId) return 'A person to charge could not be found.';
          const left = cents(paid) - charged(agentId, w.kind);
          if (cents(w.amount) > left) return `${name || 'This person'} was paid ${usd(paid)} on this policy and ${usd((cents(paid) - left) / 100)} is already charged back, so at most ${usd(Math.max(0, left) / 100)} more can be charged.`;
          writes.push({ ...base, ...details, kind: w.kind, agentId, agentName: name, overrideId: w.overrideId || null, originalAmount: money2(paid), amount: w.amount });
        }
        for (const w of writes) { tx.set(db.collection('chargebacks').doc(), w); created.push({ agentId: w.agentId, amount: w.amount, kind: w.kind }); }
        return null;
      });
      if (error) return { success: false, error };
    } else {
      const agent = await loadAgent(db, caller.agencyId, input.agentId);
      if (!agent) return { success: false, error: 'Choose the agent this chargeback is for.' };
      if (!(amount > 0)) return { success: false, error: 'Enter an amount to charge back.' };
      if (amount > 1000000) return { success: false, error: 'That amount looks too large. Check it and try again.' };
      details = {
        carrierName: clean(input.carrierName, 120), product: clean(input.product, 120), policyNumber: clean(input.policyNumber, 60),
        insuredName: clean(input.insuredName, 120), premiumAmount: null, writingAgentName: getDisplayName(agent), commissionId: null, dealId: null, groupId,
      };
      if (!details.policyNumber && !details.insuredName) return { success: false, error: 'Enter the policy number or the insured person’s name, so the agent knows which policy this is.' };
      await db.collection('chargebacks').add({ ...base, ...details, kind: 'manual', agentId: agent.id, agentName: getDisplayName(agent), overrideId: null, originalAmount: null, amount });
      created.push({ agentId: agent.id, amount, kind: 'manual' });
    }

    const which = [details.carrierName, details.policyNumber && `policy ${details.policyNumber}`, details.insuredName && `insured ${details.insuredName}`].filter(Boolean).join(', ');
    for (const c of created) {
      await tell(db, admin, caller.agencyId, c.agentId,
        `A chargeback of ${usd(c.amount)} was added to your statement${which ? ` (${which})` : ''}.\nReason: ${reasonLabel(reason)}. ${c.kind === 'override' ? 'This is the override you were paid on that policy.' : 'This is commission you were paid on that policy.'}`);
    }
    return { success: true, count: created.length };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/** Admin: money an agent has paid back, or had deducted from a commission payment. */
export async function recordChargebackPayment(input = {}) {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  const admin = getAdminApp(); const db = admin.firestore();
  try {
    const agent = await loadAgent(db, caller.agencyId, input.agentId);
    if (!agent) return { success: false, error: 'This agent could not be found.' };
    const amount = money2(input.amount);
    if (!(amount > 0)) return { success: false, error: 'Enter the amount that was paid back.' };
    const date = validDay(input.date);
    if (!date) return { success: false, error: 'Enter the date it was paid back.' };
    if (date > today()) return { success: false, error: 'The date cannot be in the future.' };
    const method = PAYMENT_METHODS.some(m => m.key === input.method) ? input.method : 'other';

    const [cbSnap, paySnap] = await Promise.all([
      db.collection('chargebacks').where('agencyId', '==', caller.agencyId).where('agentId', '==', agent.id).get(),
      db.collection('chargebackPayments').where('agencyId', '==', caller.agencyId).where('agentId', '==', agent.id).get(),
    ]);
    const { owed } = balanceOwed(cbSnap.docs.map(shapeChargeback), paySnap.docs.map(shapePayment));
    if (amount > owed) return { success: false, error: `${getDisplayName(agent)} owes ${usd(owed)}, so the payment cannot be more than that.` };

    const now = admin.firestore.FieldValue.serverTimestamp();
    await db.collection('chargebackPayments').add({ agencyId: caller.agencyId, agentId: agent.id, agentName: getDisplayName(agent), amount, date, method, note: clean(input.note, 300), status: 'ok',
      createdBy: caller.uid, createdByName: caller.fullName || caller.email || '', createdAt: now, updatedAt: now });
    const left = money2(owed - amount);
    await tell(db, admin, caller.agencyId, agent.id, `${usd(amount)} was recorded as paid back toward your chargebacks.\n${left > 0 ? `You still owe ${usd(left)}.` : 'Your chargeback balance is now cleared.'}`);
    return { success: true, owed: left };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Admin: change one chargeback or repayment.
 *   waive  the agent no longer owes this chargeback (it stays on the statement, marked waived)
 *   void   it was entered by mistake (it disappears from the statement)
 *   reopen back to owed
 */
export async function updateChargebackEntry(kind, id, action, why) {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  const admin = getAdminApp(); const db = admin.firestore();
  const col = kind === 'payment' ? 'chargebackPayments' : kind === 'chargeback' ? 'chargebacks' : null;
  const next = kind === 'payment' ? { void: 'void', reopen: 'ok' }[action] : { waive: 'waived', void: 'void', reopen: 'open' }[action];
  if (!col || !next) return { success: false, error: 'That change is not available.' };
  const statusNote = clean(why, 300);
  if ((action === 'waive' || action === 'void') && !statusNote) return { success: false, error: 'Add a short note saying why.' };
  try {
    const ref = db.collection(col).doc(String(id || ''));
    const snap = await ref.get();
    if (!snap.exists || snap.data().agencyId !== caller.agencyId) return { success: false, error: 'This entry could not be found.' };
    await ref.update({ status: next, statusNote, statusBy: caller.uid, statusByName: caller.fullName || caller.email || '', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    const x = snap.data();
    if (kind === 'chargeback' && action === 'waive') await tell(db, admin, caller.agencyId, x.agentId, `A chargeback of ${usd(x.amount)}${x.policyNumber ? ` on policy ${x.policyNumber}` : ''} was waived. You no longer owe it.`);
    if (kind === 'chargeback' && action === 'void') await tell(db, admin, caller.agencyId, x.agentId, `A chargeback of ${usd(x.amount)}${x.policyNumber ? ` on policy ${x.policyNumber}` : ''} was removed from your statement. It had been entered by mistake.`);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/** Admin: every chargeback and repayment in the agency, and what each agent owes. */
export async function listChargebacks() {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  try {
    const db = getAdminApp().firestore();
    const [cbSnap, paySnap, agentsSnap] = await Promise.all([
      db.collection('chargebacks').where('agencyId', '==', caller.agencyId).get(),
      db.collection('chargebackPayments').where('agencyId', '==', caller.agencyId).get(),
      db.collection('agents').where('agency_id', '==', caller.agencyId).get(),
    ]);
    const chargebacks = cbSnap.docs.map(shapeChargeback).sort((a, b) => (b.day || '').localeCompare(a.day || ''));
    const payments = paySnap.docs.map(shapePayment).sort((a, b) => (b.day || '').localeCompare(a.day || ''));
    const agents = agentsSnap.docs.map(d => ({ id: d.id, name: getDisplayName(d.data()), level: levelTitle(d.data()), nxtId: d.data().nxt_id || '', status: d.data().status || '' }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const nameOf = Object.fromEntries(agents.map(a => [a.id, a]));
    const ids = [...new Set([...chargebacks.map(c => c.agentId), ...payments.map(p => p.agentId)])];
    const balances = ids.map(id => {
      const mine = chargebacks.filter(c => c.agentId === id); const paid = payments.filter(p => p.agentId === id);
      return { agentId: id, name: nameOf[id]?.name || mine[0]?.agentName || 'Former agent', level: nameOf[id]?.level || '', ...balanceOwed(mine, paid), open: mine.filter(c => c.status === 'open').length };
    }).sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name));
    payments.forEach(p => { p.agentName = nameOf[p.agentId]?.name || 'Former agent'; });
    return { success: true, chargebacks, payments, balances, agents, totalOwed: money2(balances.reduce((t, b) => t + cents(b.owed), 0) / 100), reasons: CHARGEBACK_REASONS, methods: PAYMENT_METHODS };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/** The caller's own chargeback position, for the Commissions page. */
export async function fetchMyChargebackSummary() {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }
  try {
    const db = getAdminApp().firestore();
    const [cbSnap, paySnap] = await Promise.all([
      db.collection('chargebacks').where('agencyId', '==', caller.agencyId).where('agentId', '==', caller.uid).get(),
      db.collection('chargebackPayments').where('agencyId', '==', caller.agencyId).where('agentId', '==', caller.uid).get(),
    ]);
    const chargebacks = cbSnap.docs.map(shapeChargeback).filter(c => c.status !== 'void').sort((a, b) => (b.day || '').localeCompare(a.day || ''));
    return { success: true, chargebacks, ...balanceOwed(chargebacks, paySnap.docs.map(shapePayment)) };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/** Open chargebacks on one commission that the caller may see: their own, or all of them for owner, admins and IT. */
export async function fetchCommissionChargebacks(commissionId) {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }
  try {
    const db = getAdminApp().firestore();
    const snap = await db.collection('chargebacks').where('commissionId', '==', String(commissionId || '')).get();
    const all = snap.docs.filter(d => d.data().agencyId === caller.agencyId).map(shapeChargeback).filter(c => c.status !== 'void');
    return { success: true, canRecord: privileged(caller), chargebacks: privileged(caller) ? all : all.filter(c => c.agentId === caller.uid) };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * One agent's statement: commissions and overrides paid, chargebacks, repayments and the balance owed.
 * An agent gets their own. Owner, admins and IT can ask for anyone's by passing `agentId`.
 */
export async function fetchStatement({ agentId = null, from = null, to = null } = {}) {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }
  const targetId = agentId && agentId !== caller.uid ? String(agentId) : caller.uid;
  if (targetId !== caller.uid && !privileged(caller)) return { success: false, error: 'You can open only your own statement.' };
  const fromDay = from ? validDay(from) : null; const toDay = (to ? validDay(to) : null) || today();
  if ((from && !fromDay) || (fromDay && fromDay > toDay)) return { success: false, error: 'Those dates are not valid.' };

  try {
    const db = getAdminApp().firestore();
    const agent = await loadAgent(db, caller.agencyId, targetId);
    if (!agent) return { success: false, error: 'This agent could not be found.' };

    const [commSnap, overSnap, cbSnap, paySnap, carriersSnap, agencySnap] = await Promise.all([
      db.collection('commissions').where('agencyId', '==', caller.agencyId).where('agentId', '==', targetId).get(),
      db.collection('commissionOverrides').where('agencyId', '==', caller.agencyId).where('beneficiaryAgentId', '==', targetId).get(),
      db.collection('chargebacks').where('agencyId', '==', caller.agencyId).where('agentId', '==', targetId).get(),
      db.collection('chargebackPayments').where('agencyId', '==', caller.agencyId).where('agentId', '==', targetId).get(),
      db.collection('carriers').where('agencyId', '==', caller.agencyId).get(),
      db.collection('agencies').doc(caller.agencyId).get(),
    ]);
    const carrierName = Object.fromEntries(carriersSnap.docs.map(d => [d.id, d.data().name || '']));

    // Policy number and insured name live on the deal and its lead. Read each deal once.
    const overrideComms = {};
    const commIds = [...new Set(overSnap.docs.map(d => d.data().originatingCommissionId).filter(Boolean))];
    for (let i = 0; i < commIds.length; i += 100) {
      const got = await db.getAll(...commIds.slice(i, i + 100).map(id => db.collection('commissions').doc(id)));
      got.forEach(s => { if (s.exists && s.data().agencyId === caller.agencyId) overrideComms[s.id] = s.data(); });
    }
    const dealIds = [...new Set([...commSnap.docs.map(d => d.data().dealId), ...overSnap.docs.map(d => d.data().dealId)].filter(Boolean))];
    const deals = {};
    for (let i = 0; i < dealIds.length; i += 100) {
      const got = await db.getAll(...dealIds.slice(i, i + 100).map(id => db.collection('deals').doc(id)));
      got.forEach(s => { if (s.exists && s.data().agencyId === caller.agencyId) deals[s.id] = s.data(); });
    }
    const leadIds = [...new Set(Object.values(deals).map(d => d.leadId).filter(Boolean))];
    const insured = {};
    for (let i = 0; i < leadIds.length; i += 100) {
      const got = await db.getAll(...leadIds.slice(i, i + 100).map(id => db.collection('leads').doc(id)));
      got.forEach(s => { if (s.exists && s.data().agencyId === caller.agencyId) insured[s.id] = [s.data().firstName, s.data().lastName].filter(Boolean).join(' '); });
    }
    const writerIds = [...new Set(Object.values(overrideComms).map(c => c.agentId).filter(Boolean))];
    const writers = {};
    for (let i = 0; i < writerIds.length; i += 100) {
      const got = await db.getAll(...writerIds.slice(i, i + 100).map(id => db.collection('agents').doc(id)));
      got.forEach(s => { if (s.exists && s.data().agency_id === caller.agencyId) writers[s.id] = getDisplayName(s.data()); });
    }
    const policyOf = (dealId) => { const d = deals[dealId] || {}; return { policyNumber: d.policyNumber || '', insuredName: insured[d.leadId] || '' }; };

    const commissions = commSnap.docs.map(d => {
      const x = d.data();
      return { id: d.id, day: dayOf(x.createdAt), paidDay: dayOf(x.actualPaidDate), status: x.status === 'paid' ? 'paid' : 'pending', type: x.commissionType || 'initial',
        carrierName: carrierName[x.carrierId] || '', product: x.policyType || '', ...policyOf(x.dealId), premiumAmount: x.premiumAmount ?? null,
        ratePercent: x.needsRateReview ? null : (x.commissionRatePercent ?? null), amount: Number(x.commissionAmount) || 0, paidAmount: x.actualPaidAmount ?? null };
    });
    const overrides = overSnap.docs.map(d => {
      const x = d.data(); const c = overrideComms[x.originatingCommissionId] || {};
      return { id: d.id, day: dayOf(x.updatedAt) || dayOf(x.createdAt), status: x.status === 'paid' ? 'paid' : 'pending', carrierName: carrierName[c.carrierId] || '', product: c.policyType || '',
        ...policyOf(x.dealId), writingAgentName: writers[c.agentId] || '', premiumAmount: c.premiumAmount ?? null, percent: x.overridePercent ?? null, amount: Number(x.overrideAmount) || 0 };
    });
    const chargebacks = cbSnap.docs.map(shapeChargeback);
    const payments = paySnap.docs.map(shapePayment);

    const statement = buildStatement({ commissions, overrides, chargebacks, payments, from: fromDay, to: toDay });
    return {
      success: true,
      agent: { id: agent.id, name: getDisplayName(agent), level: levelTitle(agent), nxtId: agent.nxt_id || '', email: agent.email || '' },
      agencyName: agencySnap.exists ? (agencySnap.data().name || '') : '',
      own: targetId === caller.uid, canManage: privileged(caller),
      period: { from: fromDay, to: toDay }, today: today(),
      ...statement,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
