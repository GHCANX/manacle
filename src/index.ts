import { alertAdmin } from './alerts';
import { canonicalRedirect } from './canonical';
import type { Env } from './env';
import { SECURITY_HEADERS } from './headers';
import { json } from './http';
import { checkAdmin } from './access';
import { type PageMeta, pageFor, rewritePage, showSlugFor, trailingSlashRedirect } from './pages';
import { adminApi } from './routes/admin';
import { getMedia } from './routes/media';
import { getSite, pressKitRedirect } from './routes/content';
import { maybeRunNewsletter } from './newsletter-batch';
import { mailgunConfig } from './mail/mailgun';
import { audioKey, getAudio, getAudioIndex } from './routes/audio';
import { postInquiry } from './routes/inquiries';
import { getReleases } from './routes/releases';
import { findShow, getShow, getShows } from './routes/shows';
import { postSubscribe } from './routes/subscribe';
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

  // Admin: Cloudflare Access guards these paths; the worker checks the Access token again here.
  if (pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/api/admin/')) {
    const admin = await checkAdmin(request, env);
    const noindex = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' };
    if (!admin.ok) {
      return pathname.startsWith('/api/')
        ? json({ error: admin.error }, { status: admin.status, headers: noindex })
        : new Response(admin.error, { status: admin.status, headers: { ...noindex, 'content-type': 'text/plain; charset=utf-8' } });
    }
    let res: Response;
    if (pathname.startsWith('/api/admin/')) {
      try {
        res = await adminApi(request, env, admin.email, pathname.slice('/api/admin/'.length).split('/'));
      } catch (err) {
        alertAdmin(env, ctx, 'api-error', `${method} ${pathname} failed`, err);
        res = json({ error: 'Something went wrong. Try again, or check the logs.' }, { status: 500 });
      }
    } else {
      // /admin and /admin/ both serve public/admin/index.html.
      const assetPath = pathname === '/admin' ? '/admin/' : pathname;
      res = await env.ASSETS.fetch(new Request(new URL(assetPath, url), request));
    }
    res = new Response(res.body, res);
    for (const [k, v] of Object.entries(noindex)) res.headers.set(k, v);
    return res;
  }

  if (pathname.startsWith('/api/')) {
    try {
      if (pathname === '/api/shows' && method === 'GET') return await getShows(request, env);
      if (pathname.startsWith('/api/shows/') && method === 'GET') return await getShow(env, pathname.slice('/api/shows/'.length));
      if (pathname === '/api/subscribe' && method === 'POST') return await postSubscribe(request, env, ctx);
      if (pathname === '/api/posts' && method === 'GET') return await getPosts(env, ctx);
      if (pathname === '/api/releases' && method === 'GET') return await getReleases(env);
      if (pathname === '/api/products' && method === 'GET') return await getProducts(env, ctx);
      if (pathname === '/api/site' && method === 'GET') return await getSite(env);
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

  if (pathname.startsWith('/media/') && (method === 'GET' || method === 'HEAD')) {
    return getMedia(request, env, pathname.slice('/media/'.length));
  }

  // A stable link to the press kit: the one uploaded from /admin, or the one built into the site.
  if (pathname === '/press-kit' && (method === 'GET' || method === 'HEAD')) return pressKitRedirect(env, url);

  if (GONE.has(pathname)) {
    return new Response('Gone', { status: 410, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  const slashless = trailingSlashRedirect(pathname);
  if (slashless) return Response.redirect(new URL(slashless + url.search, url).toString(), 301);
  const page = pageFor(pathname);
  if (page && page !== 'music') {
    const html = await env.ASSETS.fetch(new Request(new URL('/', url), request));
    if (!html.ok) return html;
    const canonical = env.SITE_CANONICAL_URL || DEFAULT_CANONICAL_URL;
    const slug = showSlugFor(pathname);
    if (!slug) return rewritePage(html, page, canonical);
    // A show's own page: its title and flyer in the page's tags, so shared links preview well.
    let meta: PageMeta = { path: pathname };
    let status = 200;
    try {
      const show = await findShow(env, slug);
      if (show) {
        // Every show field is optional, so each part is left out when empty.
        const date = show.date
          ? new Date(`${show.date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })
          : 'Date TBA';
        const name = show.title || (show.venue ? `MANACLE at ${show.venue}` : 'MANACLE live');
        const where = [show.venue, show.city].filter(Boolean).join(', ');
        meta = {
          path: pathname,
          title: `${name} · ${date} | MANACLE`,
          description: `${date}${where ? ` at ${where}` : ''}.${show.price ? ` ${show.price}.` : ''}`,
          image: show.flyer_url && !show.flyer_url.endsWith('.svg') ? new URL(show.flyer_url, canonical).toString() : undefined,
        };
      } else status = 404;
    } catch (err) {
      // No database (a preview without bindings): the page still loads and app.js shows what it can.
      console.warn('Show lookup failed', err);
    }
    const res = rewritePage(html, page, canonical, meta);
    return status === 200 ? res : new Response(res.body, { status, headers: res.headers });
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
    // A page visit also sends the day's newsletter batch when one is waiting (src/newsletter-batch.ts).
    if (isHtml && env.DB) {
      ctx.waitUntil(maybeRunNewsletter(env, mailgunConfig(env)).then((r) => {
        if (r?.error) alertAdmin(env, ctx, 'api-error', 'Newsletter batch failed', new Error(r.error));
      }, (err) => console.error('Newsletter batch failed', err)));
    }
    if (isHtml && env.TURNSTILE_SITE_KEY) response = injectSiteKey(response, env.TURNSTILE_SITE_KEY);
    const res = new Response(response.body, response);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    // Pages always revalidates HTML so it never references stale hashed assets.
    if (isHtml) res.headers.set('cache-control', 'no-cache');
    return res;
  },
} satisfies ExportedHandler<Env>;
