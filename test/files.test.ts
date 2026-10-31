import { describe, expect, it } from 'vitest';
import { isFileRequest } from '../src/index';

describe('isFileRequest', () => {
  it('treats non-HTML files and /.well-known/ as files', () => {
    expect(isFileRequest('/ai-catalog.json')).toBe(true);
    expect(isFileRequest('/llms.txt')).toBe(true);
    expect(isFileRequest('/.well-known/ai-catalog.json')).toBe(true);
    expect(isFileRequest('/.well-known/anything')).toBe(true);
  });
  it('leaves pages to the SPA fallback', () => {
    expect(isFileRequest('/')).toBe(false);
    expect(isFileRequest('/index.html')).toBe(false);
    expect(isFileRequest('/gallery')).toBe(false);
  });
});

describe('removed files', () => {
  it('answers the removed press kit with 410 Gone without touching the assets', async () => {
    const { default: worker } = await import('../src/index');
    const ASSETS = { fetch: async () => new Response('stale pdf', { headers: { 'content-type': 'application/pdf' } }) };
    const env = { ASSETS, SITE_CANONICAL_URL: 'https://manacle.net' } as unknown as import('../src/env').Env;
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const req = new Request('https://manacle.net/downloads/manacle-electronic-press-kit.pdf') as Parameters<typeof worker.fetch>[0];
    const res = await worker.fetch(req, env, ctx);
    expect(res.status).toBe(410);
    expect(await res.text()).toBe('Gone');
  });
});
