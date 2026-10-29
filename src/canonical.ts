// Hosts that are aliases of the canonical site and get a 301 to it.
export const ALIAS_HOSTS = new Set([
  'manacleband.com',
  'www.manacleband.com',
  'www.manacle.net',
]);

/**
 * Returns the canonical URL for `requestUrl` if it arrived on an alias host,
 * preserving path and query string; otherwise null (serve as-is). Preview
 * deployments (*.pages.dev) and localhost are never redirected.
 */
export function canonicalRedirect(requestUrl: string, canonicalBase: string): string | null {
  const url = new URL(requestUrl);
  const canonical = new URL(canonicalBase);
  const host = url.hostname.toLowerCase();

  const isAlias = ALIAS_HOSTS.has(host);
  const needsHttps =
    host === canonical.hostname && canonical.protocol === 'https:' && url.protocol === 'http:';
  if (!isAlias && !needsHttps) return null;

  const target = new URL(url.pathname + url.search, canonical);
  return target.toString();
}
