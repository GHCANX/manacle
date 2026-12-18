// Site pages. Each is the same index.html with a different view shown; every page but Music is
// rewritten on the way out so its HTML (title, canonical URL, visible view) is right before app.js runs.
import { isSlug } from './routes/shows';

export type Page = 'music' | 'shows' | 'gallery' | 'shop' | 'about';
export const PAGES: readonly Page[] = ['music', 'shows', 'gallery', 'shop', 'about'];

const PATHS: Record<string, Page> = { '/': 'music', '/shows': 'shows', '/gallery': 'gallery', '/shop': 'shop', '/about': 'about' };

export const TITLES: Record<Page, string> = {
  music: 'MANACLE | Heavy Metal from Toronto',
  shows: 'Shows | MANACLE',
  gallery: 'Gallery | MANACLE',
  shop: 'Shop | MANACLE',
  about: 'About | MANACLE',
};

/** The page served at `pathname`, or null if it isn't one. /shows/<slug> is the Shows page showing one show. */
export function pageFor(pathname: string): Page | null {
  if (pathname.startsWith('/shows/') && isSlug(pathname.slice(7))) return 'shows';
  return PATHS[pathname] ?? null;
}

/** The show slug in a /shows/<slug> path, or null. */
export function showSlugFor(pathname: string): string | null {
  const slug = pathname.startsWith('/shows/') ? pathname.slice(7) : '';
  return isSlug(slug) ? slug : null;
}

/** `/gallery/`, `/shows/x/` … redirect to the slash-less URL; null otherwise. */
export function trailingSlashRedirect(pathname: string): string | null {
  return pathname.length > 1 && pathname.endsWith('/') && pageFor(pathname.slice(0, -1))
    ? pathname.slice(0, -1)
    : null;
}

export interface PageMeta {
  path?: string; // canonical path, default /<page>
  title?: string;
  description?: string;
  image?: string; // absolute URL for og:image
}

/** index.html as served for a page other than Music: title, canonical URL and the visible view. */
export function rewritePage(html: Response, page: Exclude<Page, 'music'>, canonicalBase: string, meta: PageMeta = {}): Response {
  const url = new URL(meta.path ?? `/${page}`, canonicalBase).toString();
  const title = meta.title ?? TITLES[page];
  const show = (visible: boolean) => ({
    element: (el: Element) => {
      if (visible) el.removeAttribute('hidden');
      else el.setAttribute('hidden', '');
    },
  });
  let rewriter = new HTMLRewriter()
    .on('title', { element: (el) => { el.setInnerContent(title); } })
    .on('meta[property="og:title"]', { element: (el) => { el.setAttribute('content', title); } })
    .on('link[rel="canonical"]', { element: (el) => { el.setAttribute('href', url); } })
    .on('meta[property="og:url"]', { element: (el) => { el.setAttribute('content', url); } })
    .on('#view-music', show(false))
    .on('#side-music', show(false))
    .on(`#view-${page}`, show(true))
    .on(`#side-${page}`, show(true))
    .on('.views a[data-view]', {
      element: (el) => {
        if (el.getAttribute('data-view') === page) el.setAttribute('aria-current', 'page');
        else el.removeAttribute('aria-current');
      },
    })
    // The Music cover is hidden here: lazy-loading keeps it from being downloaded until shown.
    .on('#feature-cover', {
      element: (el) => {
        el.removeAttribute('fetchpriority');
        el.setAttribute('loading', 'lazy');
      },
    });
  if (meta.description) {
    const d = meta.description;
    rewriter = rewriter.on('meta[name="description"]', { element: (el) => { el.setAttribute('content', d); } });
  }
  if (meta.image) {
    const i = meta.image;
    rewriter = rewriter.on('meta[property="og:image"]', { element: (el) => { el.setAttribute('content', i); } });
  }
  return rewriter.transform(html);
}
