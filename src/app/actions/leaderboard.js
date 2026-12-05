'use server';

import { getAdminApp } from '@/lib/firebase/adminApp';
import { requireUser } from '@/lib/serverAuth';
import { getDisplayName } from '@/lib/constants';
import { recruitShares, scoreOf, loadSplits } from '@/lib/recruitScore';

/**
 * Fetch recruitment leaderboard for an agency.
 * Each person who joins is worth 1, shared among their recruiters by commission split, or given whole to the
 * upline when there is no split. See src/lib/recruitScore.js.
 * Returns ranked list with recruiter info and their recruits.
 */
export async function fetchRecruitmentLeaderboard() {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }

  const admin = getAdminApp();
  const db = admin.firestore();

  try {
    const [agentsSnap, splits] = await Promise.all([
      db.collection('agents').where('agency_id', '==', caller.agencyId).get(),
      loadSplits(db, caller.agencyId),
    ]);

    const agentMap = {}; const people = [];
    agentsSnap.forEach(doc => {
      const d = doc.data();
      const name = getDisplayName(d) || d.preferred_name || d.email || 'Unknown';
      const joinedAt = d.created_at || d.onboarding_completed_at || null;
      agentMap[doc.id] = { id: doc.id, name, email: d.email || '', nxtId: d.nxt_id || null, photoUrl: d.photo_url || null, role: d.role || 'agent', isOwner: !!d.is_owner, status: d.status || 'unknown', joinedAt };
      people.push({ id: doc.id, uplineId: d.upline_id || null, name, status: d.status || 'unknown', joinedAt });
    });

    // Each recruit is worth 1, shared by commission split (see src/lib/recruitScore.js).
    const shares = recruitShares(people, splits);
    const onBoard = [...shares.entries()].filter(([recruiterId]) => agentMap[recruiterId] && !agentMap[recruiterId].isOwner); // the agency owner is left off so agents see real competition
    const newestFirst = (a, b) => (b.joinedAt || '').localeCompare(a.joinedAt || '');
    const tidy = (r) => ({ ...r, share: Math.round(r.share * 100) / 100 });

    const leaderboard = onBoard.map(([recruiterId, recruits]) => ({
      ...agentMap[recruiterId],
      recruitCount: scoreOf(recruits),                                  // the score: can be 2.5 or 3.25
      peopleCount: recruits.length,                                     // how many people they had a hand in
      activeRecruits: scoreOf(recruits.filter(r => r.status === 'active')),
      recruits: [...recruits].sort(newestFirst).slice(0, 10).map(tidy), // latest 10 for display
    })).sort((a, b) => b.recruitCount - a.recruitCount || a.name.localeCompare(b.name));

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const monthlyLeaderboard = onBoard.map(([recruiterId, recruits]) => {
      const thisMonth = recruits.filter(r => r.joinedAt && r.joinedAt >= monthStart);
      return { ...agentMap[recruiterId], recruitCount: scoreOf(thisMonth), peopleCount: thisMonth.length, recruits: thisMonth.sort(newestFirst).map(tidy) };
    }).filter(r => r.recruitCount > 0).sort((a, b) => b.recruitCount - a.recruitCount || a.name.localeCompare(b.name));

    // Who recruited whom is the agency's business, not everyone's: an agent gets the names of
    // their own recruits only. The scores stay visible, because the board is a ranking.
    const canSeeAll = caller.isOwner || caller.role === 'admin' || caller.role === 'it_engineer';
    const mine = (rows) => (canSeeAll ? rows : rows.map(r => (r.id === caller.uid ? r : { ...r, recruits: [] })));

    return { success: true, canSeeAll, leaderboard: mine(leaderboard), monthlyLeaderboard: mine(monthlyLeaderboard), totalAgents: agentsSnap.size };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Lightweight version for the dashboard card — just top 5 recruiters.
 */
export async function fetchTopRecruiters() {
  let caller;
  try { caller = await requireUser(); } catch { return { success: false, error: 'Unauthorized' }; }

  const admin = getAdminApp();
  const db = admin.firestore();

  try {
    const [agentsSnap, splits] = await Promise.all([
      db.collection('agents').where('agency_id', '==', caller.agencyId).get(),
      loadSplits(db, caller.agencyId),
    ]);
    const agentMap = {}; const people = [];
    agentsSnap.forEach(doc => {
      const d = doc.data();
      const name = getDisplayName(d) || d.preferred_name || d.email || 'Unknown';
      agentMap[doc.id] = { name, photoUrl: d.photo_url || null, nxtId: d.nxt_id || null, isOwner: !!d.is_owner };
      people.push({ id: doc.id, uplineId: d.upline_id || null, name, status: d.status || 'unknown', joinedAt: d.created_at || null });
    });
    const topRecruiters = [...recruitShares(people, splits).entries()]
      .filter(([id]) => agentMap[id] && !agentMap[id].isOwner)
      .map(([id, recruits]) => ({ id, name: agentMap[id].name, photoUrl: agentMap[id].photoUrl, nxtId: agentMap[id].nxtId, count: scoreOf(recruits) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return { success: true, topRecruiters };
  } catch (error) {

    return { success: false, error: error.message };
  }
}
