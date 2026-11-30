'use server';

import { getAdminApp } from '@/lib/firebase/adminApp';
import { requireUser, requireAdmin } from '@/lib/serverAuth';
import { getDisplayName, AGENT_LEVELS } from '@/lib/constants';
import { isRateLimited } from '@/lib/validation';
import { SOCIAL_NETWORKS, cleanSocials, publicSocials, PAGE_TASK, BIO_MIN, BIO_MAX, cleanPageInput, validPhoto, publicTitle, slugBase, pageLink, postSystemMessage, notify, pageTaskData, setPageTask } from '@/lib/agentPage';

// Each agent's public page: what the agent fills in, and what an admin approves. See src/lib/agentPage.js.
// Status: 'pending' (waiting for an admin), 'returned' (sent back with a note), 'live', 'off' (switched off by an admin).

const privileged = (u) => u.isOwner || u.role === 'admin' || u.role === 'it_engineer';
const iso = (t) => t?.toDate?.()?.toISOString?.() || (typeof t === 'string' ? t : null);

async function freeSlug(db, name, ownId) {
  const base = slugBase(name);
  for (let i = 1; i < 60; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const snap = await db.collection('agentPages').where('slug', '==', slug).limit(1).get();
    if (snap.empty || snap.docs[0].id === ownId) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** The signed-in person's own page, plus what to pre-fill from their account. */
export async function fetchMyAgentPage() {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }
  try {
    const db = getAdminApp().firestore();
    const [agentSnap, pageSnap, photoSnap, socialSnap] = await Promise.all([db.collection('agents').doc(caller.uid).get(), db.collection('agentPages').doc(caller.uid).get(), db.collection('agentPagePhotos').doc(caller.uid).get(), db.collection('agentPageSocials').doc(caller.uid).get()]);
    const agent = agentSnap.data() || {}; const page = pageSnap.exists ? pageSnap.data() : null;
    const profilePhoto = validPhoto(agent.photo_url) ? agent.photo_url : '';
    return {
      success: true,
      account: { name: getDisplayName(agent) || caller.fullName, title: publicTitle(agent), email: agent.email || caller.email, profilePhoto },
      page: page ? {
        status: page.status, note: page.note || '', slug: page.slug, link: page.live && page.status !== 'off' ? pageLink(page.slug) : '',
        title: page.title || '', bio: page.bio, email: page.email, phone: page.phone || '', city: page.city || '', photo: (photoSnap.exists && photoSnap.data().draft) || '',
        submittedAt: iso(page.submittedAt), publishedAt: iso(page.publishedAt), changedSinceLive: !!page.live && page.status === 'pending', hasLive: !!page.live,
      } : null,
      limits: { bioMin: BIO_MIN, bioMax: BIO_MAX },
      socials: publicSocials(socialSnap.exists ? socialSnap.data() : null),
      networks: SOCIAL_NETWORKS.map(n => ({ key: n.key, label: n.label, example: n.example })),
    };
  } catch (error) { return { success: false, error: error.message }; }
}

/** The agent sends (or re-sends) their page for approval. This is what closes the task. */
export async function submitAgentPage(input) {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }
  if (caller.status !== 'active') return { success: false, error: 'Your public page opens once your account is active.' };
  if (isRateLimited(`agentpage:${caller.uid}`, 12, 3600000)) return { success: false, error: 'You have sent this several times. Please wait a little and try again.' };
  const checked = cleanPageInput(input); if (checked.error) return { success: false, error: checked.error };
  const admin = getAdminApp(); const db = admin.firestore();
  try {
    const agentSnap = await db.collection('agents').doc(caller.uid).get(); const agent = agentSnap.data() || {};
    // Photo: a new picture, or "profile" to use the one on their account.
    let photo = '';
    if (input?.photo === 'profile') photo = validPhoto(agent.photo_url) ? agent.photo_url : '';
    else if (input?.photo) { if (!validPhoto(input.photo)) return { success: false, error: 'That photo could not be used. Choose a JPG or PNG picture.' }; photo = input.photo; }
    if (!photo) return { success: false, error: 'Add a photo of yourself for the page.' };

    const ref = db.collection('agentPages').doc(caller.uid); const before = await ref.get(); const old = before.exists ? before.data() : null;
    const name = getDisplayName(agent) || caller.fullName;
    const slug = old?.slug || await freeSlug(db, name, caller.uid);
    await db.collection('agentPagePhotos').doc(caller.uid).set({ agencyId: caller.agencyId, draft: photo }, { merge: true });
    await ref.set({
      agencyId: caller.agencyId, agentId: caller.uid, slug, name, ...checked.fields, title: checked.fields.title || publicTitle(agent), hasPhoto: true,
      status: 'pending', note: '', submittedAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(old ? {} : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
    }, { merge: true });

    await setPageTask(db, admin, caller.agencyId, caller.uid, agent.hierarchyPath, true);

    // Tell the people who approve pages.
    const staff = await db.collection('agents').where('agency_id', '==', caller.agencyId).get();
    await Promise.all(staff.docs.filter(d => d.id !== caller.uid && (d.data().is_owner === true || d.data().role === 'admin')).slice(0, 20)
      .map(d => notify(db, admin, caller.agencyId, d.id, `${name} sent their public page for approval`, '/dashboard/admin/agent-pages')));
    return { success: true, status: 'pending' };
  } catch (error) { return { success: false, error: error.message }; }
}

/** The agent saves their social profile links. No approval: they show on the page straight away (or as soon as the page is live). */
export async function saveAgentSocials(input) {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }
  if (isRateLimited(`agentsocials:${caller.uid}`, 20, 3600000)) return { success: false, error: 'You have saved this many times. Please wait a little and try again.' };
  const checked = cleanSocials(input); if (checked.error) return { success: false, error: checked.error };
  try {
    const admin = getAdminApp(); const db = admin.firestore();
    await db.collection('agentPageSocials').doc(caller.uid).set({ agencyId: caller.agencyId, ...checked.socials, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    return { success: true, socials: publicSocials(checked.socials) };
  } catch (error) { return { success: false, error: error.message }; }
}

/** Admin list: every page in the agency, the ones waiting first. Pictures come only for pages that are waiting. */
export async function listAgentPages() {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  try {
    const db = getAdminApp().firestore();
    const [pagesSnap, agentsSnap, launch, socialsSnap] = await Promise.all([
      db.collection('agentPages').where('agencyId', '==', caller.agencyId).get(),
      db.collection('agents').where('agency_id', '==', caller.agencyId).where('status', '==', 'active').get(),
      db.collection('agentPageSettings').doc(caller.agencyId).get(),
      db.collection('agentPageSocials').where('agencyId', '==', caller.agencyId).get(),
    ]);
    const socialById = Object.fromEntries(socialsSnap.docs.map(d => [d.id, publicSocials(d.data())]));
    const waiting = pagesSnap.docs.filter(d => d.data().status === 'pending');
    const photos = waiting.length ? await db.getAll(...waiting.map(d => db.collection('agentPagePhotos').doc(d.id))) : [];
    const photoById = Object.fromEntries(photos.map(p => [p.id, (p.exists && p.data().draft) || '']));
    const rank = { pending: 0, returned: 1, live: 2, off: 3 };
    const pages = pagesSnap.docs.map(d => { const p = d.data(); return {
      id: d.id, status: p.status, slug: p.slug, name: p.name, title: p.title, city: p.city || '', bio: p.bio, email: p.email, phone: p.phone || '', note: p.note || '',
      socials: socialById[d.id] || {}, photo: photoById[d.id] || '', link: p.live ? pageLink(p.slug) : '', hasLive: !!p.live, submittedAt: iso(p.submittedAt), publishedAt: iso(p.publishedAt),
    }; }).sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || (b.submittedAt || '').localeCompare(a.submittedAt || ''));
    const levelTitle = Object.fromEntries(agentsSnap.docs.map(d => { const lvl = AGENT_LEVELS.find(l => l.level === (d.data().agentLevel || 1)); return [d.id, lvl ? lvl.title : '']; }));
    pages.forEach(p => { p.accountTitle = levelTitle[p.id] || ''; });
    const withPage = new Set(pagesSnap.docs.map(d => d.id));
    const without = agentsSnap.docs.filter(d => !withPage.has(d.id) && !d.data().is_owner).map(d => getDisplayName(d.data()) || d.data().email).sort();
    return { success: true, pages, without, launched: launch.exists && !!launch.data().launchedAt };
  } catch (error) { return { success: false, error: error.message }; }
}

/** Admin decision on one page: 'approve', 'return' (needs a note), 'off' or 'on'. */
export async function reviewAgentPage(agentId, decision, note) {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  const admin = getAdminApp(); const db = admin.firestore();
  try {
    const ref = db.collection('agentPages').doc(String(agentId)); const snap = await ref.get();
    if (!snap.exists || snap.data().agencyId !== caller.agencyId) return { success: false, error: 'Page not found.' };
    const page = snap.data(); const now = admin.firestore.FieldValue.serverTimestamp();
    const agentSnap = await db.collection('agents').doc(ref.id).get(); const agent = agentSnap.data() || {};

    if (decision === 'approve') {
      if (page.status !== 'pending') return { success: false, error: 'This page is not waiting for approval.' };
      const photoRef = db.collection('agentPagePhotos').doc(ref.id); const photo = await photoRef.get();
      const draft = (photo.exists && photo.data().draft) || '';
      if (!validPhoto(draft)) return { success: false, error: 'This page has no usable photo. Send it back and ask for a new one.' };
      const first = !page.live;
      await db.collection('agentPagePhotos').doc(`${ref.id}_live`).set({ agencyId: caller.agencyId, live: draft });
      if (photo.data().live) await photoRef.update({ live: admin.firestore.FieldValue.delete() });   // older pages kept both in one record
      await ref.update({
        status: 'live', note: '', reviewedBy: caller.uid, reviewedAt: now, publishedAt: now, updatedAt: now,
        live: { name: page.name, title: page.title, city: page.city || '', bio: page.bio, email: page.email, phone: page.phone || '', hasPhoto: true, version: Date.now().toString(36) },
      });
      const link = pageLink(page.slug);
      await notify(db, admin, caller.agencyId, ref.id, first ? 'Your public page is live. The link is in your Messages.' : 'The changes to your public page are live.', '/dashboard/my-page');
      await postSystemMessage(db, admin, caller.agencyId, ref.id, first
        ? `Your public page is live.\n\n${link}\n\nShare this link with clients and with people you would like on your team. Requests from the page come to you as leads. You can change your photo, bio or contact details any time under My Public Page; changes go live after approval.`
        : `The changes to your public page are live.\n\n${link}`);
      return { success: true, link };
    }
    if (decision === 'return') {
      const why = String(note || '').trim().slice(0, 400);
      if (why.length < 5) return { success: false, error: 'Write a short note so they know what to change.' };
      if (page.status !== 'pending') return { success: false, error: 'This page is not waiting for approval.' };
      await ref.update({ status: 'returned', note: why, reviewedBy: caller.uid, reviewedAt: now, updatedAt: now });
      await setPageTask(db, admin, caller.agencyId, ref.id, agent.hierarchyPath, false, why);
      await notify(db, admin, caller.agencyId, ref.id, 'Your public page was sent back with a note. Open it to make the change.', '/dashboard/my-page');
      return { success: true };
    }
    if (decision === 'off') {
      if (page.status !== 'live') return { success: false, error: 'This page is not live.' };
      await ref.update({ status: 'off', reviewedBy: caller.uid, reviewedAt: now, updatedAt: now });
      await notify(db, admin, caller.agencyId, ref.id, 'Your public page has been switched off by an admin.', '/dashboard/my-page');
      return { success: true };
    }
    if (decision === 'on') {
      if (page.status !== 'off' || !page.live) return { success: false, error: 'This page cannot be switched on.' };
      await ref.update({ status: 'live', reviewedBy: caller.uid, reviewedAt: now, updatedAt: now });
      return { success: true, link: pageLink(page.slug) };
    }
    return { success: false, error: 'Unknown decision.' };
  } catch (error) { return { success: false, error: error.message }; }
}

/** Admin: start it for the agency. Every active agent without a page gets the task, and new agents get it automatically from now on. */
export async function sendAgentPageTasks() {
  let caller;
  try { caller = await requireAdmin(); } catch { return { success: false, error: 'Unauthorized' }; }
  const admin = getAdminApp(); const db = admin.firestore();
  try {
    const [agentsSnap, pagesSnap, tasksSnap] = await Promise.all([
      db.collection('agents').where('agency_id', '==', caller.agencyId).where('status', '==', 'active').get(),
      db.collection('agentPages').where('agencyId', '==', caller.agencyId).get(),
      db.collection('tasks').where('agencyId', '==', caller.agencyId).where('sourceTemplateId', '==', PAGE_TASK).get(),
    ]);
    const skip = new Set([...pagesSnap.docs.map(d => d.id), ...tasksSnap.docs.map(d => d.data().ownerAgentId)]);
    const need = agentsSnap.docs.filter(d => !skip.has(d.id) && d.data().is_owner !== true);
    for (let i = 0; i < need.length; i += 400) {
      const batch = db.batch();
      need.slice(i, i + 400).forEach(d => batch.set(db.collection('tasks').doc(), pageTaskData(admin, caller.agencyId, d.data(), d.id, caller)));
      await batch.commit();
    }
    await db.collection('agentPageSettings').doc(caller.agencyId).set({ launchedAt: new Date().toISOString(), launchedBy: caller.uid }, { merge: true });
    return { success: true, sent: need.length };
  } catch (error) { return { success: false, error: error.message }; }
}

/** Once the agency has started public pages, an active agent who has neither a page nor the task gets the task. Safe to call often. */
export async function ensureAgentPageTask() {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false }; }
  if (caller.status !== 'active' || caller.isOwner) return { success: true, created: false };
  const admin = getAdminApp(); const db = admin.firestore();
  try {
    const launch = await db.collection('agentPageSettings').doc(caller.agencyId).get();
    if (!launch.exists || !launch.data().launchedAt) return { success: true, created: false };
    const taskRef = db.collection('tasks').doc(`${PAGE_TASK}_${caller.uid}`);
    const [page, mine, own] = await Promise.all([db.collection('agentPages').doc(caller.uid).get(), db.collection('tasks').where('agencyId', '==', caller.agencyId).where('ownerAgentId', '==', caller.uid).get(), taskRef.get()]);
    if (page.exists || own.exists || mine.docs.some(d => d.data().sourceTemplateId === PAGE_TASK)) return { success: true, created: false };
    const agent = (await db.collection('agents').doc(caller.uid).get()).data() || {};
    await taskRef.create(pageTaskData(admin, caller.agencyId, agent, caller.uid, null)).catch(() => null);
    return { success: true, created: true };
  } catch { return { success: false }; }
}
