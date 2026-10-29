import { canonicalRedirect } from './canonical';
import type { Env } from './env';
import { json } from './http';
import { postInquiry } from './routes/inquiries';
import { getReleases } from './routes/releases';
import { getShows } from './routes/shows';

const SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method;

  if (pathname === '/api/shows' && method === 'GET') return getShows(request, env);
  if (pathname === '/api/releases' && method === 'GET') return getReleases(env);
  if (pathname === '/api/inquiries' && method === 'POST') return postInquiry(request, env);
  if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, { status: 404 });

  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env): Promise<Response> {
    const target = canonicalRedirect(request.url, env.SITE_CANONICAL_URL);
    if (target) return Response.redirect(target, 301);

    const response = await route(request, env);
    const res = new Response(response.body, response);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    return res;
  },
} satisfies ExportedHandler<Env>;
