import { NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase/adminApp';
import { fillPreviewPdf } from '@/lib/fillPdf';
import { requireUserFromRequest } from '@/lib/serverAuth';
import { DATED_AGREEMENTS, agreementsToResign } from '@/lib/agreements';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_DOCS = ['ica', 'aoa', 'businessStandards'];
const FILE_NAMES = { ica: 'NXT_ICA', aoa: 'NXT_AOA', businessStandards: 'NXT_Business_Standards' };

/**
 * GET /api/documents/preview?doc=ica
 * The unsigned agreement an agent reads before signing. For the ICA and AOA the
 * Effective Date in the opening sentence is today's date. No sign-in is needed:
 * the same unsigned documents are public files under /documents.
 *
 * GET /api/documents/preview?doc=ica&for=me
 * For a signed-in agent who has to sign again: the agreement with the Effective Date
 * set to the day they first signed it.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const doc = searchParams.get('doc');
  if (!doc || !VALID_DOCS.includes(doc)) {
    return NextResponse.json({ error: 'Missing or invalid doc parameter' }, { status: 400 });
  }

  let date = new Date();
  if (searchParams.get('for') === 'me' && DATED_AGREEMENTS.includes(doc)) {
    let caller;
    try {
      caller = await requireUserFromRequest(request);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
      const snap = await getAdminApp().firestore().collection('agents').doc(caller.uid).get();
      const pending = agreementsToResign(snap.data()).find(p => p.doc === doc);
      if (pending) date = new Date(pending.firstSignedAt);
    } catch (err) {
      console.error('Error loading agent for agreement preview:', err);
      return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 });
    }
  }

  try {
    const pdfBytes = await fillPreviewPdf(doc, date);
    return new NextResponse(pdfBytes, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${FILE_NAMES[doc]}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Error generating agreement preview:', err);
    return NextResponse.json({ error: 'Failed to generate PDF' }, { status: 500 });
  }
}
