import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { postInquiry } from '../src/routes/inquiries';
import { SITEVERIFY_URL, verifyTurnstile } from '../src/turnstile';

const reply = (body: unknown) => async () => Response.json(body);

describe('verifyTurnstile', () => {
  it('posts secret, token and IP to siteverify', async () => {
    let sent: Request | undefined;
    const r = await verifyTurnstile('sec', 'tok', '203.0.113.5', async (req) => {
      sent = req;
      return Response.json({ success: true });
    });
    expect(r).toEqual({ ok: true });
    expect(sent!.url).toBe(SITEVERIFY_URL);
    const form = await sent!.formData();
    expect([form.get('secret'), form.get('response'), form.get('remoteip')]).toEqual(['sec', 'tok', '203.0.113.5']);
  });
  it('rejects a missing token without calling siteverify', async () => {
    const fetcher = vi.fn();
    expect(await verifyTurnstile('sec', undefined, null, fetcher)).toEqual({ ok: false, reason: 'missing' });
    expect(await verifyTurnstile('sec', '', null, fetcher)).toEqual({ ok: false, reason: 'missing' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('reports a failed challenge as invalid', async () => {
    const r = await verifyTurnstile('sec', 'tok', null, reply({ success: false, 'error-codes': ['invalid-input-response'] }));
    expect(r).toEqual({ ok: false, reason: 'invalid' });
  });
  it('reports a bad secret or outage as unavailable', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await verifyTurnstile('sec', 'tok', null, reply({ success: false, 'error-codes': ['invalid-input-secret'] })))
      .toEqual({ ok: false, reason: 'unavailable' });
    expect(await verifyTurnstile('sec', 'tok', null, async () => new Response('', { status: 500 })))
      .toEqual({ ok: false, reason: 'unavailable' });
    expect(await verifyTurnstile('sec', 'tok', null, async () => { throw new Error('down'); }))
      .toEqual({ ok: false, reason: 'unavailable' });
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
    vi.stubGlobal('fetch', reply({ success: true }));
    const { env, run } = envWithDb();
    const res = await postInquiry(post({ ...fields, 'cf-turnstile-response': 'good' }), env, ctx);
    expect(res.status).toBe(201);
    expect(run).toHaveBeenCalledOnce();
  });
});
