// Slide decks agents present from the back office. Each deck is one self-contained
// HTML file in /presentations at the repo root, served only to signed-in users by
// src/app/dashboard/business/presentations/[slug]/deck/route.js.
export const PRESENTATIONS = [
  {
    slug: 'business-opportunity-meeting',
    file: 'business-opportunity-meeting.html',
    title: 'Business Opportunity Meeting',
    audience: 'For recruits',
    summary: 'The BOM deck: who we are, the market, how the business pays and how to get started. Includes the live income calculator.',
    slides: 29,
  },
  {
    slug: 'client-prosperity-plan',
    file: 'client-prosperity-plan.html',
    title: 'Client Prosperity Plan',
    audience: 'For clients',
    summary: 'A family strategy session: the Financial Freedom Number, the seven pillars, how money works, and Term vs IUL.',
    slides: 18,
  },
];

export function findPresentation(slug) {
  return PRESENTATIONS.find(p => p.slug === slug) || null;
}
