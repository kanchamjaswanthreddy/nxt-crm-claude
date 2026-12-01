// Recruitment score. Every person who joins is worth exactly 1, shared among the people who brought them in.
//
//   - If the new person has a commission split (commissionOverrides), the 1 is shared in the same proportions
//     as that split: Shiv 50%, Sony 25%, Jaswanth 25% gives 0.5, 0.25 and 0.25. The split need not add up to
//     100; 10% and 10% is still half each.
//   - If there is no split, the whole 1 goes to their upline, as it always has.
//
// The team tree is not touched: this only changes how recruits are counted.

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * agents:    [{ id, uplineId, name, status, joinedAt }]
 * overrides: [{ agentId, beneficiaryId, percent }]
 * returns    Map(recruiterId -> [{ id, name, status, joinedAt, share }])   share is 0..1
 */
export function recruitShares(agents, overrides) {
  const known = new Set(agents.map(a => a.id));
  const splitOf = new Map();
  for (const o of overrides) {
    const pct = Number(o.percent);
    if (!o.agentId || !o.beneficiaryId || o.beneficiaryId === o.agentId || !known.has(o.beneficiaryId) || !Number.isFinite(pct) || pct <= 0) continue;
    if (!splitOf.has(o.agentId)) splitOf.set(o.agentId, new Map());
    const m = splitOf.get(o.agentId); m.set(o.beneficiaryId, (m.get(o.beneficiaryId) || 0) + pct);
  }
  const out = new Map();
  const give = (recruiterId, a, share) => {
    if (!out.has(recruiterId)) out.set(recruiterId, []);
    out.get(recruiterId).push({ id: a.id, name: a.name, status: a.status, joinedAt: a.joinedAt, share });
  };
  for (const a of agents) {
    const split = splitOf.get(a.id);
    if (split && split.size > 0) {
      const total = [...split.values()].reduce((s, v) => s + v, 0);
      split.forEach((pct, recruiterId) => give(recruiterId, a, pct / total));
    } else if (a.uplineId && known.has(a.uplineId)) give(a.uplineId, a, 1);
  }
  return out;
}

/** Adds up shares to a score with at most two decimals (0.5 + 0.25 + 1 = 1.75). */
export const scoreOf = (recruits) => round2(recruits.reduce((s, r) => s + r.share, 0));

/**
 * The commission splits of one agency. The collection also holds one record per paid deal, which have no
 * `percent` field, so asking for percent > 0 reads only the splits (a handful) instead of every deal record.
 */
export async function loadSplits(db, agencyId) {
  const snap = await db.collection('commissionOverrides').where('percent', '>', 0).select('agentId', 'beneficiaryId', 'percent', 'agencyId').get();
  return snap.docs.map(d => d.data()).filter(o => o.agencyId === agencyId);
}
