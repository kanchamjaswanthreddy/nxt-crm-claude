import { getAdminApp } from '@/lib/firebase/adminApp';
import { getPublicAgentPhoto } from '@/lib/agentPage';

// The approved photo for one agent's public page.
export async function GET(_request, { params }) {
  const { slug } = await params;
  try {
    const photo = await getPublicAgentPhoto(getAdminApp().firestore(), slug);
    if (!photo) return new Response('Not found', { status: 404 });
    return new Response(photo.body, { headers: { 'Content-Type': photo.type, 'Cache-Control': 'public, max-age=3600, s-maxage=86400', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return new Response('Unavailable', { status: 503 }); }
}
