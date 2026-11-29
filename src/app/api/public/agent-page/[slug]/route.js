import { NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase/adminApp';
import { getPublicAgentPage } from '@/lib/agentPage';

// Read-only: the approved details of one agent's public page, for the website to show. No sign-in needed.
export async function GET(_request, { params }) {
  const { slug } = await params;
  try {
    const page = await getPublicAgentPage(getAdminApp().firestore(), slug);
    if (!page) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'public, max-age=30' } });
    return NextResponse.json(page, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60' } });
  } catch { return NextResponse.json({ error: 'unavailable' }, { status: 503 }); }
}
