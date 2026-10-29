import { canonicalRedirect } from './canonical';
import type { Env } from './env';
import { json } from './http';
import { getAudio, getAudioIndex } from './routes/audio';
import { postInquiry } from './routes/inquiries';
import { getReleases } from './routes/releases';
import { getShows } from './routes/shows';
import { getPosts } from './routes/posts';

// Used when SITE_CANONICAL_URL isn't configured on the deployment.
const DEFAULT_CANONICAL_URL = 'https://manacle.net';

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

  if (pathname.startsWith('/api/')) {
    try {
      if (pathname === '/api/shows' && method === 'GET') return await getShows(request, env);
      if (pathname === '/api/posts' && method === 'GET') return await getPosts(env);
      if (pathname === '/api/releases' && method === 'GET') return await getReleases(env);
      if (pathname === '/api/audio' && method === 'GET') return await getAudioIndex(env);
      if (pathname === '/api/inquiries' && method === 'POST') return await postInquiry(request, env);
    } catch (err) {
      console.error(err);
      return json({ error: 'Service unavailable' }, { status: 503 });
    }
    return json({ error: 'Not found' }, { status: 404 });
  }

  if (pathname.startsWith('/audio/') && (method === 'GET' || method === 'HEAD')) {
    return getAudio(request, env, decodeURIComponent(pathname.slice('/audio/'.length)));
  }

  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env): Promise<Response> {
    const target = canonicalRedirect(
      request.url,
      env.SITE_CANONICAL_URL || DEFAULT_CANONICAL_URL,
    );
    if (target) return Response.redirect(target, 301);

    const response = await route(request, env);
    const res = new Response(response.body, response);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    // Pages always revalidates HTML so it never references stale hashed assets.
    if (res.headers.get('content-type')?.includes('text/html')) res.headers.set('cache-control', 'no-cache');
    return res;
  },
} satisfies ExportedHandler<Env>;
