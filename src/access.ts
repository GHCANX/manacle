// Admin sign-in through Cloudflare Access (https://developers.cloudflare.com/cloudflare-one/).
// Access stands in front of /admin and /api/admin/* and only lets in the emails its policy allows.
// As a second lock the worker checks Access's signed token itself on every admin request, so the
// admin stays closed even if the Access application were removed or misconfigured.
import type { Env } from './env';

export type AdminCheck = { ok: true; email: string } | { ok: false; status: 401 | 403 | 503; error: string };

interface Jwk extends JsonWebKey { kid: string }
interface JwtHeader { alg?: string; kid?: string }
interface JwtPayload { aud?: string | string[]; email?: string; exp?: number; nbf?: number; iss?: string }

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const DEFAULT_DOMAIN = 'manacle.net';

// Access signing keys, cached per isolate for 10 minutes (Access rotates them every few weeks).
let keyCache: { team: string; at: number; keys: Map<string, CryptoKey> } | null = null;

function b64urlBytes(s: string): Uint8Array {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
}
function b64urlJson<T>(s: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as T;
}

async function signingKeys(team: string, fetcher: typeof fetch, now: number): Promise<Map<string, CryptoKey>> {
  if (keyCache && keyCache.team === team && now - keyCache.at < 600_000) return keyCache.keys;
  const res = await fetcher(`${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  const map = new Map<string, CryptoKey>();
  for (const jwk of keys) {
    map.set(jwk.kid, await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  keyCache = { team, at: now, keys: map };
  return map;
}

/** The Access token from the header Access adds, or the CF_Authorization cookie. */
export function accessToken(request: Request): string | null {
  const header = request.headers.get('cf-access-jwt-assertion');
  if (header) return header;
  const cookie = request.headers.get('cookie') ?? '';
  return /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(cookie)?.[1] ?? null;
}

/** Whether `email` may use the admin: an address at ADMIN_EMAIL_DOMAIN (default manacle.net). */
export function allowedEmail(email: string | undefined, domain = DEFAULT_DOMAIN): email is string {
  return typeof email === 'string' && email.toLowerCase().endsWith(`@${domain.toLowerCase()}`);
}

export async function checkAdmin(request: Request, env: Env, fetcher: typeof fetch = fetch, now = Date.now()): Promise<AdminCheck> {
  const host = new URL(request.url).hostname;
  if (env.ADMIN_DEV_EMAIL && LOCAL_HOSTS.has(host)) return { ok: true, email: env.ADMIN_DEV_EMAIL };
  // Accept "team.cloudflareaccess.com" as well as "https://team.cloudflareaccess.com".
  const raw = env.ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, '');
  const team = raw ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : undefined;
  if (!team || !env.ACCESS_AUD) return { ok: false, status: 503, error: 'The admin is not set up yet.' };

  const token = accessToken(request);
  if (!token) return { ok: false, status: 401, error: 'Sign in through Cloudflare Access first.' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, status: 401, error: 'Invalid sign-in token.' };
  let header: JwtHeader;
  let payload: JwtPayload;
  try {
    header = b64urlJson<JwtHeader>(parts[0]);
    payload = b64urlJson<JwtPayload>(parts[1]);
  } catch {
    return { ok: false, status: 401, error: 'Invalid sign-in token.' };
  }
  if (header.alg !== 'RS256' || !header.kid) return { ok: false, status: 401, error: 'Invalid sign-in token.' };

  let keys: Map<string, CryptoKey>;
  try {
    keys = await signingKeys(team, fetcher, now);
  } catch (err) {
    console.error('Access certs unavailable', err);
    return { ok: false, status: 503, error: 'Sign-in check unavailable. Try again shortly.' };
  }
  const key = keys.get(header.kid);
  const valid = key && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) return { ok: false, status: 401, error: 'Invalid sign-in token.' };

  const seconds = now / 1000;
  const aud = [payload.aud ?? []].flat();
  if (!aud.includes(env.ACCESS_AUD)) return { ok: false, status: 401, error: 'Sign-in token is for another application.' };
  if (payload.iss && payload.iss !== team) return { ok: false, status: 401, error: 'Sign-in token from another team.' };
  if (typeof payload.exp !== 'number' || payload.exp < seconds) return { ok: false, status: 401, error: 'Sign-in expired. Reload the page.' };
  if (typeof payload.nbf === 'number' && payload.nbf > seconds + 60) return { ok: false, status: 401, error: 'Invalid sign-in token.' };
  if (!allowedEmail(payload.email, env.ADMIN_EMAIL_DOMAIN || DEFAULT_DOMAIN)) {
    return { ok: false, status: 403, error: 'This email address may not use the admin.' };
  }
  return { ok: true, email: payload.email };
}

/** For tests. */
export function clearAccessKeyCache(): void { keyCache = null; }
