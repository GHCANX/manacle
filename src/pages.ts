// Site pages. Each is the same index.html with a different view shown; /gallery and /shop
// are rewritten on the way out so their HTML is right before app.js runs.

export type Page = 'music' | 'gallery' | 'shop';

const PATHS: Record<string, Page> = { '/': 'music', '/gallery': 'gallery', '/shop': 'shop' };

const TITLES: Record<Exclude<Page, 'music'>, string> = {
  gallery: 'Gallery | MANACLE',
  shop: 'Shop | MANACLE',
};

/** The page served at `pathname`, or null if it isn't one. */
export function pageFor(pathname: string): Page | null {
  return PATHS[pathname] ?? null;
}

/** `/gallery/` and `/shop/` redirect to the slash-less URL; null otherwise. */
export function trailingSlashRedirect(pathname: string): string | null {
  return pathname.length > 1 && pathname.endsWith('/') && pageFor(pathname.slice(0, -1))
    ? pathname.slice(0, -1)
    : null;
}

/** index.html as served at /gallery or /shop: title, canonical URL and the visible view. */
export function rewritePage(html: Response, page: Exclude<Page, 'music'>, canonicalBase: string): Response {
  const url = new URL(`/${page}`, canonicalBase).toString();
  const show = (visible: boolean) => ({
    element: (el: Element) => {
      if (visible) el.removeAttribute('hidden');
      else el.setAttribute('hidden', '');
    },
  });
  return new HTMLRewriter()
    .on('title', { element: (el) => { el.setInnerContent(TITLES[page]); } })
    .on('meta[property="og:title"]', { element: (el) => { el.setAttribute('content', TITLES[page]); } })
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
    })
    .transform(html);
}
