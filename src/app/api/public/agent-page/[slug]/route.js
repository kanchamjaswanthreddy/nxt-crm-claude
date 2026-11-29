import { NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase/adminApp';
import { getPublicAgentPage } from '@/lib/agentPage';

// Read-only: the approved details of one agent's public page, for the website to show. No sign-in needed.
// Never cached: when an admin switches a page off, or approves a change, it must show at once.
export const dynamic = 'force-dynamic';
export async function GET(_request, { params }) {
  const { slug } = await params;
  try {
    const page = await getPublicAgentPage(getAdminApp().firestore(), slug);
    if (!page) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json(page, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'unavailable' }, { status: 503 }); }
}
