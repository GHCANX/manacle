import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { CONTENT_SECURITY_POLICY } from '../src/headers';
import worker from '../src/index';

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const env = { SITE_CANONICAL_URL: 'https://manacle.net' } as Env;
const fetchWorker = (url: string) => worker.fetch(new Request(url) as Parameters<typeof worker.fetch>[0], env, ctx);

describe('security headers', () => {
  it('sends the CSP and the other security headers on every response', async () => {
    const res = await fetchWorker('https://manacle.net/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('CONTENT_SECURITY_POLICY', () => {
  const directives = Object.fromEntries(
    CONTENT_SECURITY_POLICY.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]),
  );
  it('allows only the third parties the site uses', () => {
    expect(directives['script-src']).toEqual(["'self'", 'https://challenges.cloudflare.com']);
    expect(directives['frame-src']).toEqual(['https://challenges.cloudflare.com', 'https://bandcamp.com']);
    expect(directives['connect-src']).toEqual(["'self'"]);
  });
  it('never allows inline or eval scripts, plugins or framing', () => {
    expect(directives['script-src']).not.toContain("'unsafe-inline'");
    expect(directives['script-src']).not.toContain("'unsafe-eval'");
    expect(directives['object-src']).toEqual(["'none'"]);
    expect(directives['frame-ancestors']).toEqual(["'none'"]);
  });
});
