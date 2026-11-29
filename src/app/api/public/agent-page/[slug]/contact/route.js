import { NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase/adminApp';
import { isRateLimited } from '@/lib/validation';
import { createAgentPageContact, WEBSITE_URL } from '@/lib/agentPage';

// The form on an agent's public page posts here from the website. Open to the public, so: only our own
// website may call it from a browser, it is rate-limited, and a hidden field catches simple bots.
const ALLOWED = new Set([WEBSITE_URL, WEBSITE_URL.replace('://', '://www.'), 'https://nxt-claude.vercel.app', ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:3300'])]);
const cors = (origin) => (ALLOWED.has(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : { Vary: 'Origin' });

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: cors(request.headers.get('origin') || '') });
}

export async function POST(request, { params }) {
  const origin = request.headers.get('origin') || ''; const headers = cors(origin);
  const reply = (body, status = 200) => NextResponse.json(body, { status, headers });
  if (!ALLOWED.has(origin)) return reply({ success: false, error: 'Not allowed.' }, 403);
  const { slug } = await params;
  try {
    const raw = await request.text(); if (raw.length > 4000) return reply({ success: false, error: 'Too long.' }, 413);
    const input = JSON.parse(raw || '{}');
    if (String(input.website || '').trim()) return reply({ success: true }); // the hidden field real people never fill in
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    if (isRateLimited(`agentpage-contact:${ip}`, 5, 3600000)) return reply({ success: false, error: 'Too many requests. Please try again later.' }, 429);
    const admin = getAdminApp();
    const result = await createAgentPageContact(admin.firestore(), admin, slug, input);
    return reply(result, result.success ? 200 : 400);
  } catch { return reply({ success: false, error: 'Something went wrong. Please try again.' }, 500); }
}
