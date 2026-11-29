import { getAdminApp } from '@/lib/firebase/adminApp';
import { getPublicAgentPhoto } from '@/lib/agentPage';

// The approved photo for one agent's public page. Kept for a few minutes only, so a page that is switched off loses its photo soon after.
export const dynamic = 'force-dynamic';
export async function GET(_request, { params }) {
  const { slug } = await params;
  try {
    const photo = await getPublicAgentPhoto(getAdminApp().firestore(), slug);
    if (!photo) return new Response('Not found', { status: 404 });
    return new Response(photo.body, { headers: { 'Content-Type': photo.type, 'Cache-Control': 'public, max-age=300, s-maxage=300', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return new Response('Unavailable', { status: 503 }); }
}
