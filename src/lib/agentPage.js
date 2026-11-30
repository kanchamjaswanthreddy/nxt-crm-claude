// Shared pieces for each agent's public page (nxtfinancialgroup.com/agent/<slug>).
// This file has no 'use server' on purpose: nothing in it can be called from the browser.
//
// agentPages/{agentId}       the words: what the agent last submitted, and `live`, the copy an admin approved
// agentPagePhotos/{agentId}       the picture the agent last sent: { draft } as a data URL (kept apart so lists stay small)
// agentPagePhotos/{agentId}_live  the approved picture: { live }. Two records, because one record cannot hold two large pictures.
// agentPageSocials/{agentId}     the agent's social profile links. These need no approval (they can only point at the
//                                 networks themselves), so they show on the page as soon as they are saved.
// All are read and written only on the server. The public site sees `live` only, and never while the page is switched off.

import { incrementAgentMetrics } from '@/app/actions/metrics';
import { validateEmail, validatePhone } from '@/lib/validation';
import { AGENT_LEVELS, getDisplayName } from '@/lib/constants';

export const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || 'https://nxtfinancialgroup.com').replace(/\/$/, '');
export const PAGE_TASK = 'agent-public-page';
export const BIO_MIN = 40; export const BIO_MAX = 900;
export const SYSTEM_SENDER = 'NXT Back Office';
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const PHOTO_MAX = 700000; // characters of the data URL, about 500 KB of picture

export const text = (v, max) => String(v || '').replace(/\s+\n/g, '\n').trim().slice(0, max);
export const pageLink = (slug) => `${WEBSITE_URL}/agent/${slug}`;
export const validPhoto = (v) => typeof v === 'string' && v.length <= PHOTO_MAX && PHOTO_RE.test(v);

// ── Social profiles ────────────────────────────────────────────────────────
// A link is accepted only if it points at the network itself, so an agent can add their own profile
// but cannot use this to put any other website on a public NXT page.
export const SOCIAL_NETWORKS = [
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com'], build: (h) => `https://www.facebook.com/${h}`, example: 'facebook.com/yourname' },
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'], build: (h) => `https://www.instagram.com/${h}`, example: 'instagram.com/yourname' },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'], build: (h) => `https://x.com/${h}`, example: 'x.com/yourname' },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'], build: (h) => `https://www.tiktok.com/@${h}`, example: 'tiktok.com/@yourname' },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com'], build: (h) => `https://www.youtube.com/@${h}`, example: 'youtube.com/@yourchannel' },
  { key: 'linkedin', label: 'LinkedIn', hosts: ['linkedin.com'], build: (h) => `https://www.linkedin.com/in/${h}`, example: 'linkedin.com/in/yourname' },
];

/** One link as typed (a full address or just the username) -> a clean https address, '' when empty, or null when it is not that network. */
export function cleanSocialLink(net, raw) {
  const v = String(raw || '').trim().slice(0, 300);
  if (!v) return '';
  if (/^@?[A-Za-z0-9._-]{1,60}$/.test(v) && !/\.(com|net|org|co|io|me)$/i.test(v)) return net.build(v.replace(/^@/, ''));
  let u;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!net.hosts.some(h => host === h || host.endsWith(`.${h}`))) return null;   // the network itself or one of its own sub-sites (www., m., in.linkedin.com)
  const path = u.pathname.replace(/\/+$/, '');
  if (path.length < 2 || path.length > 120 || /[<>"'\s]/.test(decodeURIComponent(path))) return null;
  // Facebook profiles without a username look like profile.php?id=123; nothing else keeps its query.
  const id = net.key === 'facebook' && /^\/profile\.php$/i.test(path) ? u.searchParams.get('id') : '';
  if (net.key === 'facebook' && /^\/profile\.php$/i.test(path) && !/^\d{5,20}$/.test(id || '')) return null;
  return `https://${u.hostname.toLowerCase()}${path}${id ? `?id=${id}` : ''}`;
}

/** All four at once. Returns { socials } or { error }. */
export function cleanSocials(input) {
  const socials = {};
  for (const net of SOCIAL_NETWORKS) {
    const link = cleanSocialLink(net, input?.[net.key]);
    if (link === null) return { error: `The ${net.label} box needs a link to your ${net.label} profile, for example ${net.example}, or just your username.` };
    socials[net.key] = link;
  }
  return { socials };
}

/** What is stored -> only the links that are filled in and still valid. */
export function publicSocials(data) {
  const out = {};
  for (const net of SOCIAL_NETWORKS) { const link = cleanSocialLink(net, data?.[net.key]); if (link) out[net.key] = link; }
  return out;
}

/** The title shown under the name. People who are not licensed yet are shown simply as "Associate". */
export function publicTitle(agent) {
  const lvl = AGENT_LEVELS.find(l => l.level === (agent.agentLevel || 1));
  return !lvl || lvl.level === 1 ? 'Associate' : lvl.title;
}

export function slugBase(name) {
  return String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'agent';
}

/** Checks what the agent typed. Returns { error } or { fields }. */
export function cleanPageInput(input) {
  const bio = text(input?.bio, BIO_MAX + 200);
  const email = text(input?.email, 120).toLowerCase();
  const phone = text(input?.phone, 30);
  const city = text(input?.city, 60);
  const title = text(input?.title, 80).replace(/\s+/g, ' ');
  if (title && (title.length < 2 || title.length > 60)) return { error: 'Keep your title between 2 and 60 characters.' };
  if (title && /https?:|www\.|\.(com|net|org|io|co|us|biz|info)\b/i.test(title)) return { error: 'Please leave web addresses out of your title.' };
  if (title && !/^[\p{L}\p{N} .,&'\/()-]+$/u.test(title)) return { error: 'Your title can use letters, numbers and simple punctuation only.' };
  if (bio.length < BIO_MIN) return { error: `Write a little more about yourself: at least ${BIO_MIN} characters.` };
  if (bio.length > BIO_MAX) return { error: `Your bio is too long. Keep it under ${BIO_MAX} characters.` };
  if (/https?:\/\/|www\./i.test(bio)) return { error: 'Please leave web links out of your bio.' };
  if (!email) return { error: 'Add the email address people should use to reach you.' };
  const e = validateEmail(email); if (e) return { error: e };
  if (phone) { const p = validatePhone(phone); if (p) return { error: p }; }
  return { fields: { bio, email, phone, city, title } };
}

/** Puts a message from "NXT Back Office" in a person's Messages. One read-only chat per person. */
export async function postSystemMessage(db, admin, agencyId, uid, body) {
  const ref = db.collection('conversations').doc(`system_${uid}`);
  const now = new Date();
  const snap = await ref.get();
  if (!snap.exists) await ref.set({ type: 'system', name: SYSTEM_SENDER, agencyId, memberIds: [uid], lastAt: null, lastText: '', lastRead: {}, unreadBy: {}, createdAt: now.toISOString() });
  await ref.collection('messages').add({ authorId: 'system', authorName: SYSTEM_SENDER, text: String(body).slice(0, 4000), file: null, card: null, replyTo: null, reactions: {}, createdAt: admin.firestore.Timestamp.fromDate(now) });
  await ref.update({ lastAt: now.toISOString(), lastText: String(body).slice(0, 120), lastBy: SYSTEM_SENDER, lastById: 'system', [`unreadBy.${uid}`]: admin.firestore.FieldValue.increment(1) });
}

export const notify = (db, admin, agencyId, userId, message, href) => db.collection('notifications').add({
  userId, agencyId, type: 'info', read: false, href, message, createdAt: admin.firestore.FieldValue.serverTimestamp(),
}).catch(() => null);

/** The task every agent gets. Finishing the form closes it; nobody ticks it by hand. */
export function pageTaskData(admin, agencyId, agent, agentId, by) {
  const due = new Date(); due.setDate(due.getDate() + 7);
  return {
    agencyId, ownerAgentId: agentId, ownerAgentName: getDisplayName(agent) || agent.email || 'Unknown', ownerHierarchyPath: agent.hierarchyPath || null,
    createdByAgentId: by?.uid || 'system', createdByAgentName: by?.fullName || SYSTEM_SENDER,
    title: 'Set up your public page',
    description: 'Every NXT advisor gets a page on nxtfinancialgroup.com with their photo, a short bio and their contact details.\n\nOpen "My Public Page", choose your photo, write your bio and add your email. Your phone number is optional.\n\nThis task closes by itself when you send the form. Your page goes live after it is approved, and the link is then sent to your Messages.',
    dueAt: admin.firestore.Timestamp.fromDate(due), priority: 'medium', status: 'open', completedAt: null,
    autoGenerated: true, sourceTemplateId: PAGE_TASK, actionHref: '/dashboard/my-page', actionLabel: 'Open the form',
    createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

/** Open or close this agent's page task, keeping the tasks-completed counter right. */
export async function setPageTask(db, admin, agencyId, agentId, hierarchyPath, done, note) {
  const snap = await db.collection('tasks').where('agencyId', '==', agencyId).where('ownerAgentId', '==', agentId).get();
  const tasks = snap.docs.filter(d => d.data().sourceTemplateId === PAGE_TASK);
  for (const d of tasks) {
    const t = d.data();
    if (done && t.status !== 'completed') {
      await db.runTransaction(async (tx) => {
        tx.update(d.ref, { status: 'completed', completedAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() });
        await incrementAgentMetrics(tx, admin, db, agencyId, agentId, hierarchyPath || t.ownerHierarchyPath, { tasksCompletedCount: 1 });
      });
    } else if (!done && t.status === 'completed') {
      await db.runTransaction(async (tx) => {
        tx.update(d.ref, { status: 'open', completedAt: null, updatedAt: admin.firestore.FieldValue.serverTimestamp(), ...(note ? { description: `Your page was sent back with this note:\n\n"${note}"\n\nOpen "My Public Page", make the change and send it again. This task closes by itself when you do.` } : {}) });
        await incrementAgentMetrics(tx, admin, db, agencyId, agentId, hierarchyPath || t.ownerHierarchyPath, { tasksCompletedCount: -1 });
      });
    }
  }
  return tasks.length;
}

// ── What the public website may read ────────────────────────────────────────

async function findLive(db, slug) {
  const s = String(slug || '').toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(s)) return null;
  const snap = await db.collection('agentPages').where('slug', '==', s).limit(1).get();
  if (snap.empty) return null;
  const page = snap.docs[0].data();
  // The approved copy stays up while a change waits for approval or has been sent back; only "off" takes it down.
  if (!page.live || page.status === 'off') return null;
  const [agentSnap, socialSnap] = await db.getAll(db.collection('agents').doc(snap.docs[0].id), db.collection('agentPageSocials').doc(snap.docs[0].id));
  if (!agentSnap.exists || agentSnap.data().status !== 'active') return null;
  return { id: snap.docs[0].id, page, agent: agentSnap.data(), socials: publicSocials(socialSnap.exists ? socialSnap.data() : null) };
}

/** Only the approved details, and nothing else about the person. */
export async function getPublicAgentPage(db, slug) {
  const hit = await findLive(db, slug); if (!hit) return null;
  const { page, agent, socials } = hit; const live = page.live;
  return {
    slug: page.slug, name: live.name, firstName: String(live.name).split(' ')[0], title: live.title, city: live.city || '', bio: live.bio,
    email: live.email, phone: live.phone || '', hasPhoto: !!live.hasPhoto, socials,
    // Paths on this CRM; the website adds the CRM address in front.
    photoPath: live.hasPhoto ? `/api/public/agent-page/${page.slug}/photo?v=${encodeURIComponent(live.version || '1')}` : '',
    joinPath: `/join${agent.referral_code ? `?ref=${encodeURIComponent(agent.referral_code)}` : ''}`,
    contactPath: `/api/public/agent-page/${page.slug}/contact`,
  };
}

export async function getPublicAgentPhoto(db, slug) {
  const hit = await findLive(db, slug); if (!hit || !hit.page.live.hasPhoto) return null;
  const [liveSnap, oldSnap] = await db.getAll(db.collection('agentPagePhotos').doc(`${hit.id}_live`), db.collection('agentPagePhotos').doc(hit.id));
  const data = (liveSnap.exists && liveSnap.data().live) || (oldSnap.exists && oldSnap.data().live) || '';   // older pages kept both in one record
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data || ''); if (!m) return null;
  return { type: m[1], body: Buffer.from(m[2], 'base64') };
}

/** A visitor asks this agent to get in touch: becomes a lead for that agent (or a note on the lead we already have). */
export async function createAgentPageContact(db, admin, slug, input) {
  const fail = (error) => ({ success: false, error });
  const name = text(input?.name, 80); const email = text(input?.email, 120).toLowerCase(); const phone = text(input?.phone, 30); const message = text(input?.message, 600);
  const want = input?.interest === 'career' ? 'career' : 'coverage';
  if (name.length < 2) return fail('Please enter your name.');
  if (!email && !phone) return fail('Please leave an email or a phone number so we can reach you.');
  if (email) { const e = validateEmail(email); if (e) return fail(e); }
  if (phone) { const p = validatePhone(phone); if (p) return fail(p); }
  const hit = await findLive(db, slug); if (!hit) return fail('This page is not available right now.');
  const { id: agentId, agent, page } = hit; const agencyId = agent.agency_id;
  const parts = name.split(/\s+/); const firstName = parts[0]; const lastName = parts.slice(1).join(' ') || '-';
  const noteBody = `${want === 'career' ? 'Asked about joining the team' : 'Asked for a consultation'} from the public page (${pageLink(page.slug)}).${message ? `\n\nTheir message: ${message}` : ''}`;

  let leadId = null;
  if (email) { const dup = await db.collection('leads').where('agencyId', '==', agencyId).where('email', '==', email).limit(1).get(); if (!dup.empty) leadId = dup.docs[0].id; }
  if (!leadId) {
    const leadRef = db.collection('leads').doc(); const ownerPath = agent.hierarchyPath || `/${agentId}`;
    await db.runTransaction(async (tx) => {
      tx.set(leadRef, {
        agencyId, ownerAgentId: agentId, ownerHierarchyPath: ownerPath, firstName, lastName, email: email || null, phone: phone || null, dateOfBirth: null,
        address: { street: '', city: '', state: '', zip: '' }, source: 'agent_page', status: 'new', tags: ['agent-page', want], duplicateOfLeadId: null, flagged: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp(), lastContactedAt: null, createdByAgentId: agentId,
      });
      await incrementAgentMetrics(tx, admin, db, agencyId, agentId, ownerPath, { leadsAssignedCount: 1 });
    });
    leadId = leadRef.id;
  }
  await db.collection('leadNotes').add({ leadId, authorAgentId: 'system', body: noteBody, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  await notify(db, admin, agencyId, agentId, `${name} ${want === 'career' ? 'asked about joining your team' : 'asked for a consultation'} from your public page`, `/dashboard/leads/${leadId}`);
  return { success: true };
}
