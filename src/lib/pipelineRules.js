// Pipeline Board: which stage a contact should be in after something is logged.
// Used on the server (to move the contact) and in the browser (to say beforehand what will happen).
// A contact only ever moves forward on its own; closed contacts never move.

export const OUTREACH = ['called', 'texted', 'whatsapp', 'emailed', 'voicemail', 'met_in_person', 'zoom', 'sent_presentation', 'meeting_booked'];
const CLOSED = /not interested|lost|declined|withdrew|hired|issued/i;

export const sortStages = (stages) => [...(stages || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const isClosedStage = (name) => CLOSED.test(name || '');

/** The stage that follows `currentName` in order, skipping the closed "bad outcome" stages at the end. */
export function followingStage(stages, currentName) {
  const list = sortStages(stages);
  const idx = Math.max(0, list.findIndex(s => s.name === currentName));
  if (isClosedStage(list[idx]?.name)) return null;
  const next = list[idx + 1];
  return next && !/not interested|lost|declined|withdrew/i.test(next.name) ? next.name : null;
}

/** The stage a logged activity moves the contact to, or null when it should stay where it is. */
export function autoStage(stages, currentName, activityType) {
  const list = sortStages(stages);
  if (!list.length) return null;
  let idx = list.findIndex(s => s.name === currentName);
  if (idx < 0) idx = 0;
  const current = list[idx].name;
  if (isClosedStage(current)) return null;
  const ahead = (re) => { const s = list.find((x, i) => i > idx && re.test(x.name)); return s ? s.name : null; };

  // A meeting or presentation was booked.
  if (activityType === 'meeting_booked') return ahead(/scheduled/i);
  // The booked meeting took place.
  if (['met_in_person', 'zoom'].includes(activityType) && /scheduled/i.test(current)) return ahead(/presentation done/i) || followingStage(list, current);
  // Paperwork going out and coming back (sales).
  if (activityType === 'sent_documents' && /presentation done/i.test(current)) return ahead(/application started/i);
  if (activityType === 'received_documents' && /presentation done|application started/i.test(current)) return ahead(/application submitted/i);
  // First time the agent reaches out to a brand-new contact.
  if (idx === 0 && OUTREACH.includes(activityType)) return followingStage(list, current);
  return null;
}
