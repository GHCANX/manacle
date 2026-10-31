import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { postInquiry } from '../src/routes/inquiries';
import { SITEVERIFY_URL, verifyTurnstile } from '../src/turnstile';

const reply = (body: unknown) => async () => Response.json(body);
const HOST = 'manacle.net';
// What siteverify returns for a real token issued by the contact widget on manacle.net.
const PASS = { success: true, hostname: HOST, action: 'contact' };
// What it returns for Cloudflare's test secret keys (checked against the live endpoint).
const TEST_KEY_PASS = { success: true, hostname: 'example.com', 'error-codes': [], metadata: { result_with_testing_key: true } };

describe('verifyTurnstile', () => {
  it('posts secret, token and IP to siteverify', async () => {
    let sent: Request | undefined;
    const r = await verifyTurnstile('sec', 'tok', '203.0.113.5', HOST, async (req) => {
      sent = req;
      return Response.json(PASS);
    });
    expect(r).toEqual({ ok: true });
    expect(sent!.url).toBe(SITEVERIFY_URL);
    const form = await sent!.formData();
    expect([form.get('secret'), form.get('response'), form.get('remoteip')]).toEqual(['sec', 'tok', '203.0.113.5']);
  });
  it('rejects a missing token without calling siteverify', async () => {
    const fetcher = vi.fn();
    expect(await verifyTurnstile('sec', undefined, null, HOST, fetcher)).toEqual({ ok: false, reason: 'missing' });
    expect(await verifyTurnstile('sec', '', null, HOST, fetcher)).toEqual({ ok: false, reason: 'missing' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('reports a failed challenge as invalid', async () => {
    const r = await verifyTurnstile('sec', 'tok', null, HOST, reply({ success: false, 'error-codes': ['invalid-input-response'] }));
    expect(r).toEqual({ ok: false, reason: 'invalid' });
  });
  it('reports a bad secret or outage as unavailable', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await verifyTurnstile('sec', 'tok', null, HOST, reply({ success: false, 'error-codes': ['invalid-input-secret'] })))
      .toEqual({ ok: false, reason: 'unavailable' });
    expect(await verifyTurnstile('sec', 'tok', null, HOST, async () => new Response('', { status: 500 })))
      .toEqual({ ok: false, reason: 'unavailable' });
    expect(await verifyTurnstile('sec', 'tok', null, HOST, async () => { throw new Error('down'); }))
      .toEqual({ ok: false, reason: 'unavailable' });
    error.mockRestore();
  });
  it('rejects a token issued on another host or for another action', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await verifyTurnstile('sec', 'tok', null, HOST, reply({ ...PASS, hostname: 'evil.example' })))
      .toEqual({ ok: false, reason: 'invalid' });
    expect(await verifyTurnstile('sec', 'tok', null, HOST, reply({ ...PASS, action: 'login' })))
      .toEqual({ ok: false, reason: 'invalid' });
    expect(await verifyTurnstile('sec', 'tok', null, HOST, reply({ success: true })))
      .toEqual({ ok: false, reason: 'invalid' });
    warn.mockRestore();
  });
  it('accepts test-key results on localhost only', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await verifyTurnstile('1x0', 'tok', null, 'localhost', reply(TEST_KEY_PASS))).toEqual({ ok: true });
    expect(await verifyTurnstile('1x0', 'tok', null, HOST, reply(TEST_KEY_PASS)))
      .toEqual({ ok: false, reason: 'unavailable' });
    expect(error).toHaveBeenCalledWith(expect.stringContaining('test secret key'));
    error.mockRestore();
  });
});

describe('postInquiry captcha', () => {
  afterEach(() => vi.unstubAllGlobals());

  const fields = { name: 'Sam', email: 'sam@fan.com', subject: 'general', message: 'Hello there, band!' };
  const post = (body: object) =>
    new Request('https://manacle.net/api/inquiries', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const ctx = { waitUntil() {} } as unknown as ExecutionContext;
  function envWithDb() {
    const run = vi.fn(async () => ({}));
    const DB = { prepare: () => ({ bind: () => ({ run }) }) } as unknown as D1Database;
    return { env: { DB, TURNSTILE_SECRET_KEY: 'sec' } as unknown as Env, run };
  }

  it('refuses a submission without a valid token and stores nothing', async () => {
    vi.stubGlobal('fetch', reply({ success: false, 'error-codes': ['invalid-input-response'] }));
    const { env, run } = envWithDb();
    const res = await postInquiry(post({ ...fields, 'cf-turnstile-response': 'bad' }), env, ctx);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ errors: { captcha: 'Please complete the verification and try again.' } });
    expect(run).not.toHaveBeenCalled();
  });

  it('stores a submission with a valid token', async () => {
    vi.stubGlobal('fetch', reply(PASS));
    const { env, run } = envWithDb();
    const res = await postInquiry(post({ ...fields, 'cf-turnstile-response': 'good' }), env, ctx);
    expect(res.status).toBe(201);
    expect(run).toHaveBeenCalledOnce();
  });

  it('fails closed with 503 when TURNSTILE_SECRET_KEY is not set', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const { env, run } = envWithDb();
    delete (env as Partial<Env>).TURNSTILE_SECRET_KEY;
    const res = await postInquiry(post({ ...fields, 'cf-turnstile-response': 'good' }), env, ctx);
    expect(res.status).toBe(503);
    expect(run).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('answers 503 and stores nothing when siteverify is down', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response('', { status: 502 }));
    const { env, run } = envWithDb();
    const res = await postInquiry(post({ ...fields, 'cf-turnstile-response': 'good' }), env, ctx);
    expect(res.status).toBe(503);
    expect(run).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
