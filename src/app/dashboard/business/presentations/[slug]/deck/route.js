import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { findPresentation } from '@/data/presentations';
import { requireUserFromRequest } from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /dashboard/business/presentations/[slug]/deck
 * Serves one slide deck (a self-contained HTML file) to a signed-in user.
 * The files live in /presentations at the repo root, outside /public, so they
 * are not reachable without a session.
 */
export async function GET(request, { params }) {
  try {
    await requireUserFromRequest(request);
  } catch {
    const login = new URL('/auth/login', request.url);
    login.searchParams.set('redirect', new URL(request.url).pathname);
    return NextResponse.redirect(login);
  }

  const { slug } = await params;
  const deck = findPresentation(slug);
  if (!deck) return new NextResponse('Presentation not found', { status: 404 });

  try {
    const html = await readFile(join(process.cwd(), 'presentations', deck.file), 'utf8');
    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch (err) {
    console.error('Presentation file could not be read:', deck.file, err?.message);
    return new NextResponse('This presentation is unavailable right now.', { status: 500 });
  }
}
