import { beforeEach, describe, expect, it } from 'vitest';
import { allowedEmail, checkAdmin, clearAccessKeyCache } from '../src/access';
import type { Env } from '../src/env';

const TEAM = 'https://manacle.cloudflareaccess.com';
const AUD = 'aud-tag-123';
const NOW = 1_800_000_000_000;

const b64url = (data: Uint8Array | string) =>
  btoa(typeof data === 'string' ? data : String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function setup() {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey) as JsonWebKey), kid: 'k1' };
  const fetcher = (async (url: string) => {
    expect(url).toBe(`${TEAM}/cdn-cgi/access/certs`);
    return new Response(JSON.stringify({ keys: [jwk] }));
  }) as unknown as typeof fetch;
  const sign = async (payload: object, kid = 'k1') => {
    const head = b64url(JSON.stringify({ alg: 'RS256', kid }));
    const body = b64url(JSON.stringify(payload));
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`)));
    return `${head}.${body}.${b64url(sig)}`;
  };
  return { fetcher, sign };
}

const env = (extra: Partial<Env> = {}) => ({ ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ...extra }) as Env;
const req = (token?: string, host = 'manacle.net') =>
  new Request(`https://${host}/api/admin/me`, { headers: token ? { 'cf-access-jwt-assertion': token } : {} });
const good = { aud: [AUD], email: 'admin@manacle.net', iss: TEAM, exp: NOW / 1000 + 3600 };

describe('checkAdmin', () => {
  beforeEach(() => clearAccessKeyCache());

  it('accepts a valid Access token for a manacle.net address', async () => {
    const { fetcher, sign } = await setup();
    expect(await checkAdmin(req(await sign(good)), env(), fetcher, NOW)).toEqual({ ok: true, email: 'admin@manacle.net' });
  });
  it('accepts the team domain without https:// (as set in the dashboard)', async () => {
    const { fetcher, sign } = await setup();
    const e = env({ ACCESS_TEAM_DOMAIN: 'manacle.cloudflareaccess.com/' });
    expect(await checkAdmin(req(await sign(good)), e, fetcher, NOW)).toEqual({ ok: true, email: 'admin@manacle.net' });
  });
  it('reads the CF_Authorization cookie too', async () => {
    const { fetcher, sign } = await setup();
    const r = new Request('https://manacle.net/admin', { headers: { cookie: `x=1; CF_Authorization=${await sign(good)}` } });
    expect((await checkAdmin(r, env(), fetcher, NOW)).ok).toBe(true);
  });
  it('refuses other email domains', async () => {
    const { fetcher, sign } = await setup();
    const res = await checkAdmin(req(await sign({ ...good, email: 'someone@gmail.com' })), env(), fetcher, NOW);
    expect(res).toMatchObject({ ok: false, status: 403 });
  });
  it('refuses a wrong audience, an expired token and a bad signature', async () => {
    const { fetcher, sign } = await setup();
    expect((await checkAdmin(req(await sign({ ...good, aud: ['other'] })), env(), fetcher, NOW)).ok).toBe(false);
    expect((await checkAdmin(req(await sign({ ...good, exp: NOW / 1000 - 1 })), env(), fetcher, NOW)).ok).toBe(false);
    const forged = (await sign(good)).replace(/\.[^.]+$/, '.AAAA');
    expect((await checkAdmin(req(forged), env(), fetcher, NOW)).ok).toBe(false);
    expect((await checkAdmin(req(await sign(good, 'unknown')), env(), fetcher, NOW)).ok).toBe(false);
  });
  it('refuses a missing token, and stays closed without configuration', async () => {
    const { fetcher } = await setup();
    expect(await checkAdmin(req(), env(), fetcher, NOW)).toMatchObject({ ok: false, status: 401 });
    expect(await checkAdmin(req('x'), env({ ACCESS_AUD: undefined }), fetcher, NOW)).toMatchObject({ ok: false, status: 503 });
  });
  it('allows the dev email on localhost only', async () => {
    const { fetcher } = await setup();
    expect((await checkAdmin(req(undefined, 'localhost'), env({ ADMIN_DEV_EMAIL: 'me@manacle.net' }), fetcher, NOW)).ok).toBe(true);
    expect((await checkAdmin(req(undefined, 'manacle.net'), env({ ADMIN_DEV_EMAIL: 'me@manacle.net' }), fetcher, NOW)).ok).toBe(false);
  });
});

describe('allowedEmail', () => {
  it('matches the domain exactly', () => {
    expect(allowedEmail('Admin@Manacle.net')).toBe(true);
    expect(allowedEmail('admin@notmanacle.net')).toBe(false);
    expect(allowedEmail('admin@manacle.net.evil.com')).toBe(false);
    expect(allowedEmail(undefined)).toBe(false);
  });
});
