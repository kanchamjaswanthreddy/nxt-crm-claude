// NXT's own policies and field guides, kept as PDFs in /public/documents.
// One list, so every screen that points to a policy shows the same name and file.

export const COMPANY_DOCS = {
  immigration: {
    title: 'Immigration & Residency Guidelines',
    about: 'Which carriers can appoint an agent, and which can insure a client, by SSN, ITIN, green card or visa type.',
    url: '/documents/NXT_Immigration_Residency_Guidelines.pdf',
    pages: 4,
  },
  socialMedia: {
    title: 'Social Media & Advertising Policy',
    about: 'How to present yourself and NXT online: profile names, titles, required disclosures, approvals and logo use.',
    url: '/documents/NXT_Social_Media_Advertising_Policy.pdf',
    pages: 3,
  },
};

export const COMPANY_DOC_LIST = [COMPANY_DOCS.immigration, COMPANY_DOCS.socialMedia];

// The Social Media & Advertising Policy (section 5) reserves these titles for people who hold the licence for them.
const PROTECTED_TITLES = ['financial advisor', 'financial adviser', 'financial planner', 'wealth manager'];
export const protectedTitleIn = (text) => {
  const t = String(text || '').toLowerCase();
  return PROTECTED_TITLES.find(p => t.includes(p)) || null;
};
