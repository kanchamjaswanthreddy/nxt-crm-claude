// Two different level numbering systems exist, and they must never be mixed up.
//
// Exhibit A of the Agent Ownership Agreement numbers the levels from 0 and has two Financial
// Director steps between Financial Director and Senior Financial Director. The back office
// numbers its own levels from 1 and does not use those two steps.
//
// Anything printed on a signed agreement has to use the agreement's own numbering, or the
// signature page contradicts the Exhibit A printed four pages later in the same document.

import { AGENT_LEVELS } from './constants';

/** Exhibit A of the AOA, exactly as printed. The last row covers Level 6 and above. */
export const AGREEMENT_LEVELS = [
  { level: 0, title: 'Unlicensed Associate', fee: 10 },
  { level: 1, title: 'Financial Associate', fee: 20 },
  { level: 2, title: 'Senior Financial Associate', fee: 25 },
  { level: 3, title: 'Financial Director', fee: 30 },
  { level: 4, title: 'Financial Director II', fee: 35 },
  { level: 5, title: 'Financial Director III', fee: 35 },
  { level: 6, title: 'Senior Financial Director', fee: 40, andAbove: true },
];

const clean = (v) => String(v == null ? '' : v).trim();

/**
 * The Exhibit A row for a back-office level. Accepts the back-office level number (1 to 5, how
 * it is stored on an agent and in a signed agreement) or a title. Matching is by title, so the
 * two tables stay in step even if either list changes. Returns null when there is no match.
 */
export function agreementLevelFor(value) {
  const raw = clean(value);
  if (!raw) return null;
  const title = /^\d+$/.test(raw)
    ? (AGENT_LEVELS.find(l => l.level === Number(raw)) || {}).title
    : raw;
  if (!title) return null;
  const want = clean(title).toLowerCase();
  return AGREEMENT_LEVELS.find(l => l.title.toLowerCase() === want) || null;
}

/**
 * What goes on the "Assigned Level as of the Effective Date" line, and on the screen where the
 * agent signs: the agreement's own number together with the title, so the line cannot be read
 * as a different tier. Falls back to the plain value if the level is not one we know.
 */
export function assignedLevelText(value) {
  const row = agreementLevelFor(value);
  if (row) return `Level ${row.level}${row.andAbove ? '+' : ''} - ${row.title}`;
  const raw = clean(value);
  return raw ? `Level ${raw}` : '';
}

/** The agreement's number for a back-office level, as it is written: "0", "3", "6+". */
export function levelNumber(value) {
  const row = agreementLevelFor(value);
  return row ? `${row.level}${row.andAbove ? '+' : ''}` : clean(value);
}
