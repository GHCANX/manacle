import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alertAdmin, sendAlert } from '../src/alerts';
import type { Env } from '../src/env';
import worker from '../src/index';
import { postInquiry } from '../src/routes/inquiries';
import { getPosts } from '../src/routes/posts';

const MAILGUN = { MAILGUN_API_KEY: 'key', MAILGUN_DOMAIN: 'mg.manacle.net', SITE_CANONICAL_URL: 'https://manacle.net' };

function context() {
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
  return { ctx, settle: () => Promise.all(pending) };
}

// A Cache API stand-in, so the hourly throttle can be exercised.
function stubCache() {
  const store = new Map<string, Response>();
  vi.stubGlobal('caches', {
    default: {
      match: async (req: Request) => store.get(req.url),
      put: async (req: Request, res: Response) => { store.set(req.url, res); },
    },
  });
  return store;
}

let mails: { to: string; subject: string; text: string }[];
let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  mails = [];
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (req: Request) => {
    if (req.url.includes('siteverify')) return Response.json({ success: true, hostname: 'manacle.net', action: 'contact' });
    const form = await req.formData();
    mails.push({ to: String(form.get('to')), subject: String(form.get('subject')), text: String(form.get('text')) });
    return Response.json({ id: '<1@mg>' });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  error.mockRestore();
});

describe('sendAlert', () => {
  it('emails ADMIN_ALERT_EMAIL, else CONTACT_RECIPIENT_EMAIL, else the default inbox', async () => {
    await sendAlert({ ...MAILGUN, ADMIN_ALERT_EMAIL: 'admin@x.com', CONTACT_RECIPIENT_EMAIL: 'band@x.com' } as Env, 'api-error', 'a');
    await sendAlert({ ...MAILGUN, CONTACT_RECIPIENT_EMAIL: 'band@x.com' } as Env, 'api-error', 'b');
    await sendAlert(MAILGUN as Env, 'api-error', 'c');
    expect(mails.map((m) => m.to)).toEqual(['admin@x.com', 'band@x.com', 'manacle@manacle.net']);
    expect(mails[0].subject).toBe('[manacle.net alert] a');
  });
  it('includes an error stack in the body', async () => {
    await sendAlert(MAILGUN as Env, 'worker-error', 'boom', new Error('D1_ERROR: disk full'));
    expect(mails[0].text).toContain('D1_ERROR: disk full');
    expect(mails[0].text).toContain('Alert: worker-error');
  });
  it('sends one email per alert key per hour', async () => {
    stubCache();
    for (let i = 0; i < 3; i++) await sendAlert(MAILGUN as Env, 'api-error', 'GET /api/releases failed');
    await sendAlert(MAILGUN as Env, 'worker-error', 'GET / crashed');
    expect(mails.map((m) => m.subject)).toEqual([
      '[manacle.net alert] GET /api/releases failed',
      '[manacle.net alert] GET / crashed',
    ]);
  });
  it('sends nothing without Mailgun settings', async () => {
    await sendAlert({} as Env, 'api-error', 'x');
    expect(mails).toHaveLength(0);
  });
});

describe('alertAdmin', () => {
  it('logs straight away and never throws when the email fails', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('network down'); });
    const { ctx, settle } = context();
    alertAdmin(MAILGUN as Env, ctx, 'api-error', 'GET /api/shows failed');
    expect(error).toHaveBeenCalledWith('[alert:api-error] GET /api/shows failed', '');
    await expect(settle()).resolves.toBeDefined();
    expect(error).toHaveBeenCalledWith('Alert email failed', expect.any(Error));
  });
});

describe('alerts raised by the site', () => {
  const failingDb = { prepare: () => ({}), batch: async () => { throw new Error('D1_ERROR: overloaded'); } };
  const fetchWorker = (env: object, url: string, ctx: ExecutionContext) =>
    worker.fetch(new Request(url) as Parameters<typeof worker.fetch>[0], env as Env, ctx);

  it('an API route that throws: 503 to the visitor, an alert to the admin', async () => {
    const { ctx, settle } = context();
    const res = await fetchWorker({ ...MAILGUN, DB: failingDb }, 'https://manacle.net/api/releases', ctx);
    expect(res.status).toBe(503);
    await settle();
    expect(mails[0].subject).toBe('[manacle.net alert] GET /api/releases failed');
    expect(mails[0].text).toContain('D1_ERROR: overloaded');
  });

  it('an uncaught exception: a plain 500 instead of a crash, and an alert', async () => {
    const { ctx, settle } = context();
    const ASSETS = { fetch: async () => { throw new Error('assets down'); } };
    const res = await fetchWorker({ ...MAILGUN, ASSETS }, 'https://manacle.net/llms.txt', ctx);
    expect(res.status).toBe(500);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    await settle();
    expect(mails[0].subject).toBe('[manacle.net alert] GET /llms.txt crashed');
  });

  it('a missing migration: the empty fallback is served and the admin is told', async () => {
    const { ctx, settle } = context();
    const DB = { prepare: () => ({ all: async () => { throw new Error('D1_ERROR: no such table: posts'); } }) };
    const res = await getPosts({ ...MAILGUN, DB } as unknown as Env, ctx);
    expect(await res.json()).toEqual([]);
    await settle();
    expect(mails[0].subject).toBe('[manacle.net alert] D1 migration 0004 has not been applied');
  });

  const fields = { name: 'Sam', email: 'sam@fan.com', subject: 'press', message: 'Interview request for our zine', 'cf-turnstile-response': 'tok' };
  const post = () => new Request('https://manacle.net/api/inquiries', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fields),
  });
  const okDb = { prepare: () => ({ bind: () => ({ run: async () => ({}) }) }) };

  it('a missing Turnstile secret: the form is closed and the admin is told', async () => {
    const { ctx, settle } = context();
    const res = await postInquiry(post(), { ...MAILGUN, DB: okDb } as unknown as Env, ctx);
    expect(res.status).toBe(503);
    await settle();
    expect(mails.map((m) => m.subject)).toEqual(['[manacle.net alert] Contact form closed: TURNSTILE_SECRET_KEY is not set']);
  });

  it('Turnstile unavailable: the admin is told', async () => {
    const { ctx, settle } = context();
    const env = { ...MAILGUN, DB: okDb, TURNSTILE_SECRET_KEY: 'sec' } as unknown as Env;
    const mailFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (req: Request) => (req.url.includes('siteverify') ? new Response('', { status: 502 }) : mailFetch(req)));
    const res = await postInquiry(post(), env, ctx);
    expect(res.status).toBe(503);
    await settle();
    expect(mails.map((m) => m.subject)).toEqual(['[manacle.net alert] Contact form: Turnstile verification unavailable']);
  });

  it("a band notification Mailgun refused: the alert quotes the whole inquiry so it isn't lost", async () => {
    const { ctx, settle } = context();
    const env = { ...MAILGUN, DB: okDb, TURNSTILE_SECRET_KEY: 'sec', ADMIN_ALERT_EMAIL: 'admin@x.com' } as unknown as Env;
    const mailFetch = globalThis.fetch;
    // Mailgun refuses the notification to the band; everything else goes through.
    vi.stubGlobal('fetch', async (req: Request) => {
      if (req.url.includes('mailgun') && (await req.clone().formData()).get('to') === 'manacle@manacle.net') {
        return new Response('Forbidden', { status: 403 });
      }
      return mailFetch(req);
    });
    expect((await postInquiry(post(), env, ctx)).status).toBe(201);
    await settle();
    await new Promise((r) => setTimeout(r, 0)); // the alert's own waitUntil
    await settle();
    const alert = mails.find((m) => m.to === 'admin@x.com');
    expect(alert?.subject).toBe('[manacle.net alert] Inquiry from Sam was not emailed to the band');
    expect(alert?.text).toContain('Interview request for our zine');
    expect(alert?.text).toContain('sam@fan.com');
  });
});
