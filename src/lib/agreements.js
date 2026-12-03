// Shared rules for the ICA and AOA Effective Date. No server-only imports: used by the
// PDF code, the server action and the re-sign screen.

/** Agreements signed from this moment carry the signing day as their Effective Date. */
export const EFFECTIVE_DATE_START = new Date('2026-12-03T00:00:00-05:00');
/** The date printed in the original PDFs. */
export const PRINTED_EFFECTIVE_DATE = new Date('2026-10-21T12:00:00-04:00');
/** Every date on an agreement is given in this time zone. */
export const AGREEMENT_TIME_ZONE = 'America/New_York';
/** The agreements that have an Effective Date. */
export const DATED_AGREEMENTS = ['ica', 'aoa'];

export const AGREEMENT_TITLES = {
  ica: 'Independent Contractor Agreement',
  aoa: 'Agent Ownership Agreement',
};

function validDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "December 4, 2026" in the agreements' time zone. */
export function formatAgreementDate(date, timeZone = AGREEMENT_TIME_ZONE) {
  return date.toLocaleDateString('en-US', { timeZone, year: 'numeric', month: 'long', day: 'numeric' });
}

/**
 * The Effective Date one signed agreement should show:
 * - effective_date when the agent has re-signed (it holds the day they first signed),
 * - the signing day when signed from EFFECTIVE_DATE_START onward,
 * - otherwise the originally printed date.
 */
export function effectiveDateFor(sig) {
  const kept = validDate(sig?.effective_date);
  if (kept) return kept;
  const signed = validDate(sig?.signed_at);
  if (signed && signed >= EFFECTIVE_DATE_START) return signed;
  return PRINTED_EFFECTIVE_DATE;
}

/**
 * Which agreements an agent must sign again: those signed before EFFECTIVE_DATE_START,
 * when the PDFs still said 21 October 2026, and not re-signed since.
 * Returns [{ doc, firstSignedAt }] (empty when nothing is needed).
 */
export function agreementsToResign(agent) {
  if (!agent || agent.is_owner) return [];
  const out = [];
  for (const doc of DATED_AGREEMENTS) {
    const sig = agent.agreement?.[doc];
    const signed = validDate(sig?.signed_at);
    if (signed && signed < EFFECTIVE_DATE_START && !validDate(sig.effective_date)) {
      out.push({ doc, firstSignedAt: signed.toISOString() });
    }
  }
  return out;
}
