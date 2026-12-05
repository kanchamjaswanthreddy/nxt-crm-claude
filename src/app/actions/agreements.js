'use server';

import { getAdminApp } from '@/lib/firebase/adminApp';
import { requireUser, requireAdmin } from '@/lib/serverAuth';
import { getDisplayName } from '@/lib/constants';
import { logActivity } from '@/lib/activityLogger';
import { agreementsToResign, AGREEMENT_TITLES } from '@/lib/agreements';

const MAX_NAME = 100;

/**
 * An agent signs the ICA and/or AOA again on the current PDFs, so the agreement carries the
 * day they first signed as its Effective Date.
 *
 * signatures: { ica?: { signatureName, printName, consent }, aoa?: { ... } }
 * Every agreement the agent still has to re-sign must be included.
 *
 * For each one this keeps the first signing day as effective_date, stores the earlier
 * signature under previous_signature, and records the new signature and time.
 */
export async function resignAgreements(signatures) {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }

  try {
    const admin = getAdminApp();
    const ref = admin.firestore().collection('agents').doc(caller.uid);
    const snap = await ref.get();
    if (!snap.exists) return { success: false, error: 'Your account could not be found.' };
    const agent = snap.data();

    const pending = agreementsToResign(agent);
    if (pending.length === 0) return { success: true, alreadyDone: true };

    const now = new Date().toISOString();
    const update = {};
    for (const { doc, firstSignedAt } of pending) {
      const sig = signatures?.[doc];
      const signatureName = typeof sig?.signatureName === 'string' ? sig.signatureName.trim() : '';
      const printName = typeof sig?.printName === 'string' ? sig.printName.trim() : '';
      if (!signatureName || !printName) return { success: false, error: `Type your signature and printed name for the ${AGREEMENT_TITLES[doc]}.` };
      if (signatureName.length > MAX_NAME || printName.length > MAX_NAME) return { success: false, error: `Names must be ${MAX_NAME} characters or fewer.` };
      if (sig.consent !== true) return { success: false, error: `Tick the box to confirm you agree to the ${AGREEMENT_TITLES[doc]}.` };

      const old = agent.agreement[doc];
      update[`agreement.${doc}.effective_date`] = firstSignedAt;
      // Keep the very first signature; a later re-signing only replaces the current one.
      if (!old.previous_signature) {
        update[`agreement.${doc}.previous_signature`] = {
          signatureName: old.signatureName || '',
          printName: old.printName || '',
          signed_at: old.signed_at,
        };
      } else {
        update[`agreement.${doc}.replaced_signature`] = {
          signatureName: old.signatureName || '',
          printName: old.printName || '',
          signed_at: old.signed_at,
        };
      }
      update[`agreement.${doc}.signatureName`] = signatureName;
      update[`agreement.${doc}.printName`] = printName;
      update[`agreement.${doc}.signed_at`] = now;
      update[`agreement.${doc}.resigned_at`] = now;
    }
    update['agreement.resigned_at'] = now;
    await ref.update(update);

    const name = [agent.first_name, agent.middle_name, agent.last_name].filter(Boolean).join(' ') || agent.full_name || '';
    await logActivity({
      category: 'documents',
      action: 'agreements_resigned',
      actorId: caller.uid,
      actorName: name,
      actorNxtId: agent.nxt_id || null,
      targetId: caller.uid,
      targetName: name,
      description: `${name || 'Agent'} signed again: ${pending.map(p => AGREEMENT_TITLES[p.doc]).join(' and ')}`,
      metadata: { documents: pending.map(p => p.doc), effective_dates: Object.fromEntries(pending.map(p => [p.doc, p.firstSignedAt])) },
    });

    return { success: true };
  } catch (err) {
    console.error('resignAgreements failed:', err);
    return { success: false, error: 'Your signature could not be saved. Please try again.' };
  }
}

/**
 * Admin report: where every person in the agency stands on the three agreements.
 * group is one of:
 *   'none'    nothing signed (an older single agreement, if any, is reported in legacySignedAt)
 *   'partial' one or two of the three are missing
 *   'resign'  all signed, but the ICA or AOA must be signed again for the Effective Date
 *   'current' all signed and up to date
 */
export async function fetchAgreementStatus() {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }

  try {
    const snap = await getAdminApp().firestore().collection('agents').where('agency_id', '==', caller.agencyId).get();
    const iso = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
    const people = [];
    snap.forEach(d => {
      const a = d.data();
      const ag = a.agreement || {};
      const docs = { ica: iso(ag.ica?.signed_at), aoa: iso(ag.aoa?.signed_at), businessStandards: iso(ag.businessStandards?.signed_at) };
      const signedCount = Object.values(docs).filter(Boolean).length;
      const toResign = agreementsToResign(a).map(p => p.doc);
      const group = signedCount === 0 ? 'none' : signedCount < 3 ? 'partial' : toResign.length > 0 ? 'resign' : 'current';
      people.push({
        id: d.id,
        name: getDisplayName(a) || '(no name)',
        email: a.email || '',
        nxtId: a.nxt_id || '',
        role: a.is_owner ? 'owner' : (a.role || 'agent'),
        status: a.status || '',
        docs,
        toResign,
        resignedAt: iso(ag.resigned_at),
        legacySignedAt: iso(ag.signed_at),
        group,
      });
    });
    people.sort((x, y) => x.name.localeCompare(y.name));
    return { success: true, people };
  } catch (err) {
    console.error('fetchAgreementStatus failed:', err);
    return { success: false, error: 'The list could not be loaded. Please try again.' };
  }
}
