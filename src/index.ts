import { alertAdmin } from './alerts';
import { canonicalRedirect } from './canonical';
import type { Env } from './env';
import { SECURITY_HEADERS } from './headers';
import { json } from './http';
import { pageFor, rewritePage, trailingSlashRedirect } from './pages';
import { audioKey, getAudio, getAudioIndex } from './routes/audio';
import { postInquiry } from './routes/inquiries';
import { getReleases } from './routes/releases';
import { getShows } from './routes/shows';
import { getPosts } from './routes/posts';
import { getProducts } from './routes/products';
import { injectSiteKey } from './turnstile';

// Used when SITE_CANONICAL_URL isn't configured on the deployment.
const DEFAULT_CANONICAL_URL = 'https://manacle.net';

// Files deliberately removed from the site. Answered here with 410 Gone: Pages' asset cache can keep
// serving a deleted file under its old Cache-Control for days, and a zone cache purge doesn't reach it.
const GONE = new Set(['/downloads/manacle-electronic-press-kit.pdf']);

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  if (pathname.startsWith('/api/')) {
    try {
      if (pathname === '/api/shows' && method === 'GET') return await getShows(request, env);
      if (pathname === '/api/posts' && method === 'GET') return await getPosts(env, ctx);
      if (pathname === '/api/releases' && method === 'GET') return await getReleases(env);
      if (pathname === '/api/products' && method === 'GET') return await getProducts(env, ctx);
      if (pathname === '/api/audio' && method === 'GET') return await getAudioIndex(request, env, ctx);
      if (pathname === '/api/inquiries' && method === 'POST') return await postInquiry(request, env, ctx);
    } catch (err) {
      alertAdmin(env, ctx, 'api-error', `${method} ${pathname} failed`, err);
      return json({ error: 'Service unavailable' }, { status: 503 });
    }
    return json({ error: 'Not found' }, { status: 404 });
  }

  if (pathname.startsWith('/audio/') && (method === 'GET' || method === 'HEAD')) {
    return getAudio(request, env, audioKey(pathname));
  }

  if (GONE.has(pathname)) {
    return new Response('Gone', { status: 410, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  const slashless = trailingSlashRedirect(pathname);
  if (slashless) return Response.redirect(new URL(slashless + url.search, url).toString(), 301);
  const page = pageFor(pathname);
  if (page && page !== 'music') {
    const html = await env.ASSETS.fetch(new Request(new URL('/', url), request));
    if (!html.ok) return html;
    return rewritePage(html, page, env.SITE_CANONICAL_URL || DEFAULT_CANONICAL_URL);
  }

  const asset = await env.ASSETS.fetch(request);
  // Pages falls back to index.html for unknown paths. A missing file (e.g. /ai-catalog.json)
  // should be a real 404, not HTML that crawlers then fail to parse.
  if (isFileRequest(pathname) && asset.headers.get('content-type')?.includes('text/html')) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return asset;
}

/** A path naming a non-HTML file, or anything under /.well-known/. */
export function isFileRequest(pathname: string): boolean {
  if (pathname.startsWith('/.well-known/')) return true;
  const ext = /\.([a-z0-9]+)$/i.exec(pathname)?.[1]?.toLowerCase();
  return ext !== undefined && ext !== 'html' && ext !== 'htm';
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const target = canonicalRedirect(
      request.url,
      env.SITE_CANONICAL_URL || DEFAULT_CANONICAL_URL,
    );
    if (target) return Response.redirect(target, 301);

    let response: Response;
    try {
      response = await route(request, env, ctx);
    } catch (err) {
      alertAdmin(env, ctx, 'worker-error', `${request.method} ${new URL(request.url).pathname} crashed`, err);
      response = new Response('Something went wrong. Please try again later.', {
        status: 500,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    const isHtml = response.headers.get('content-type')?.includes('text/html');
    if (isHtml && env.TURNSTILE_SITE_KEY) response = injectSiteKey(response, env.TURNSTILE_SITE_KEY);
    const res = new Response(response.body, response);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    // Pages always revalidates HTML so it never references stale hashed assets.
    if (isHtml) res.headers.set('cache-control', 'no-cache');
    return res;
  },
} satisfies ExportedHandler<Env>;
