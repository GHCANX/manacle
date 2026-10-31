import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { postInquiry } from '../src/routes/inquiries';

// The rest of POST /api/inquiries: body parsing, honeypot, validation, storage and email dispatch.
// Captcha outcomes are covered in turnstile.test.ts.

const fields = { name: 'Sam', email: 'sam@fan.com', subject: 'booking', message: 'Can you play our fest?' };
const PASS = { success: true, hostname: 'manacle.net', action: 'contact' };

function setup(extra: Partial<Env> = {}) {
  const bind = vi.fn((..._args: unknown[]) => ({ run }));
  const run = vi.fn(async () => ({}));
  const DB = { prepare: vi.fn(() => ({ bind })) } as unknown as D1Database;
  const env = { DB, TURNSTILE_SECRET_KEY: 'sec', ...extra } as unknown as Env;
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p) } as unknown as ExecutionContext;
  return { env, ctx, bind, run, pending };
}

const post = (body: BodyInit, type = 'application/json') =>
  new Request('https://manacle.net/api/inquiries', { method: 'POST', headers: { 'content-type': type }, body });
const postJson = (body: object) => post(JSON.stringify({ 'cf-turnstile-response': 'tok', ...body }));

describe('postInquiry', () => {
  let calls: Request[];
  beforeEach(() => {
    calls = [];
    vi.stubGlobal('fetch', async (req: Request) => {
      calls.push(req);
      if (req.url.includes('siteverify')) return Response.json(PASS);
      return Response.json({ id: '<m@mg>', message: 'Queued' });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stores a valid JSON inquiry and answers 201', async () => {
    const { env, ctx, bind, run } = setup();
    const res = await postInquiry(postJson(fields), env, ctx);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(bind).toHaveBeenCalledWith('Sam', 'sam@fan.com', 'booking', 'Can you play our fest?');
    expect(run).toHaveBeenCalledOnce();
  });

  it('accepts a form-encoded body', async () => {
    const { env, ctx, run } = setup();
    const body = new URLSearchParams({ ...fields, 'cf-turnstile-response': 'tok' });
    const res = await postInquiry(post(body, 'application/x-www-form-urlencoded'), env, ctx);
    expect(res.status).toBe(201);
    expect(run).toHaveBeenCalledOnce();
  });

  it('answers 400 for an unparseable body', async () => {
    const { env, ctx, run } = setup();
    const res = await postInquiry(post('{not json'), env, ctx);
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('pretends to accept a honeypot hit but stores and sends nothing', async () => {
    const { env, ctx, run, pending } = setup();
    const res = await postInquiry(postJson({ ...fields, website: 'http://spam.example' }), env, ctx);
    expect(res.status).toBe(202);
    expect(run).not.toHaveBeenCalled();
    expect(pending).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  it('answers 422 with field errors before using the captcha token', async () => {
    const { env, ctx, run } = setup();
    const res = await postInquiry(postJson({ ...fields, email: 'nope', message: 'short' }), env, ctx);
    expect(res.status).toBe(422);
    expect(Object.keys(((await res.json()) as { errors: object }).errors).sort()).toEqual(['email', 'message']);
    expect(run).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0); // the single-use token is still good for the corrected retry
  });

  it('emails the band and the sender after responding when Mailgun is configured', async () => {
    const { env, ctx, pending } = setup({ MAILGUN_API_KEY: 'key', MAILGUN_DOMAIN: 'mg.manacle.net' });
    const res = await postInquiry(postJson(fields), env, ctx);
    expect(res.status).toBe(201);
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    const mails = calls.filter((r) => r.url.includes('mailgun'));
    const to = await Promise.all(mails.map(async (r) => (await r.formData()).get('to')));
    expect(to.sort()).toEqual(['manacle@manacle.net', 'sam@fan.com']);
  });

  it('sends no email without Mailgun settings, but still stores the inquiry', async () => {
    const { env, ctx, run, pending } = setup();
    const res = await postInquiry(postJson(fields), env, ctx);
    expect(res.status).toBe(201);
    expect(run).toHaveBeenCalledOnce();
    expect(pending).toHaveLength(0);
  });

  it('still answers 201 when Mailgun fails: the inquiry is already stored', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (req: Request) =>
      req.url.includes('siteverify') ? Response.json(PASS) : new Response('down', { status: 500 }));
    const { env, ctx, run, pending } = setup({ MAILGUN_API_KEY: 'key', MAILGUN_DOMAIN: 'mg.manacle.net' });
    const res = await postInquiry(postJson(fields), env, ctx);
    expect(res.status).toBe(201);
    expect(run).toHaveBeenCalledOnce();
    await expect(Promise.all(pending)).resolves.toBeDefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Mailgun notification 500'));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Mailgun confirmation 500'));
    error.mockRestore();
  });

  it('lets a database error propagate (the router turns it into a 503)', async () => {
    const { env, ctx, run } = setup();
    run.mockRejectedValueOnce(new Error('D1_ERROR'));
    await expect(postInquiry(postJson(fields), env, ctx)).rejects.toThrow('D1_ERROR');
  });
});
