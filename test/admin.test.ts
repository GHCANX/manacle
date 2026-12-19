import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ATTEMPTS } from '../src/confirm';
import type { Env } from '../src/env';
import { maybeRunNewsletter, resetNewsletterCheck, runBatch } from '../src/newsletter-batch';
import { mailgunConfig } from '../src/mail/mailgun';
import { adminApi } from '../src/routes/admin';
import { testD1 } from './helpers/d1';

// News posts and shows save directly; sending a newsletter needs the code emailed to the admin address.

const ADMIN = 'bob@manacle.net';
let sent: { url: string; form: FormData }[];
let members: string[];
let unsubscribed: string[];

function env(extra: Partial<Env> = {}): Env {
  return { DB: testD1(), MAILGUN_API_KEY: 'key', MAILGUN_DOMAIN: 'mg.manacle.net', MAILGUN_LIST_ADDRESS: 'news@mg.manacle.net', ...extra } as Env;
}
const call = (e: Env, path: string, body?: object, method = body ? 'POST' : 'GET') =>
  adminApi(new Request(`https://manacle.net/api/admin/${path}`, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    e, ADMIN, path.split('/'));
const lastCode = () => /code is (\d{6})/.exec(String(sent.at(-1)!.form.get('text')))![1];
const nl = { action: 'newsletter-send', template: 'winter', subject: 'Winter news' };
const post = { published_at: '2026-12-18', title: 'New site', body: 'Shows and more', link_url: 'https://manacle.net/shows' };

beforeEach(() => {
  sent = [];
  members = ['a@example.com', 'b@example.com'];
  unsubscribed = [];
  vi.stubGlobal('fetch', async (req: Request) => {
    const url = new URL(req.url);
    if (req.url.includes('/templates/')) {
      return Response.json({ template: { name: 'winter', version: { template: '<p>Hi</p><a href="%unsubscribe_url%">x</a>', headers: { Subject: 'Winter news' } } } });
    }
    // Mailgun paging: page=2 is empty.
    if (url.pathname.endsWith('/members/pages')) {
      return Response.json(url.searchParams.get('page') ? { items: [] }
        : { items: members.map((address) => ({ address, subscribed: true })), paging: { next: `${req.url}&page=2` } });
    }
    if (url.pathname.endsWith('/unsubscribes')) {
      return Response.json(url.searchParams.get('page') ? { items: [] }
        : { items: unsubscribed.map((address) => ({ address })), paging: { next: `${req.url}&page=2` } });
    }
    sent.push({ url: req.url, form: await req.formData() });
    return Response.json({ id: '<id@mg>', message: 'Queued' });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('admin confirmations', () => {
  it('saves news posts directly, without a code', async () => {
    const e = env();
    const res = await call(e, 'save', { action: 'post-create', ...post });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
    const posts = await (await call(e, 'posts')).json() as { id: number; title: string }[];
    const created = posts.find((p) => p.title === 'New site')!;
    expect(created).toBeTruthy();
    expect((await call(e, 'save', { action: 'post-update', id: created.id, ...post, title: 'Newer site' })).status).toBe(200);
    expect((await call(e, 'save', { action: 'post-delete', id: created.id })).status).toBe(200);
    const after = await (await call(e, 'posts')).json() as { title: string }[];
    expect(after.map((p) => p.title)).not.toContain('Newer site');
    // Codes are only for newsletters, and a newsletter can't skip its code.
    expect((await call(e, 'confirm', { action: 'post-create', ...post })).status).toBe(400);
    expect((await call(e, 'save', nl)).status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it('sends a newsletter only after the emailed code is entered', async () => {
    const e = env();
    const start = await (await call(e, 'confirm', nl)).json() as { id: string; sentTo: string };
    expect(start.sentTo).toBe('admin@manacle.net');
    expect(sent[0].form.get('to')).toBe('admin@manacle.net');
    const code = lastCode();
    expect((await call(e, 'execute', { id: start.id, code })).status).toBe(200);
    expect(sent.at(-1)!.form.get('template')).toBe('winter');
    // The code is used up.
    expect((await call(e, 'execute', { id: start.id, code })).status).toBe(410);
  });

  it('refuses wrong codes and gives up after the last try', async () => {
    const e = env();
    const { id } = await (await call(e, 'confirm', nl)).json() as { id: string };
    const wrong = lastCode() === '000000' ? '111111' : '000000';
    for (let i = 1; i < MAX_ATTEMPTS; i++) expect((await call(e, 'execute', { id, code: wrong })).status).toBe(403);
    expect((await call(e, 'execute', { id, code: wrong })).status).toBe(410);
    expect((await call(e, 'execute', { id, code: lastCode() })).status).toBe(410);
  });

  it('emails one code when the same request arrives twice at once', async () => {
    const e = env();
    const [a, b] = await Promise.all([call(e, 'confirm', nl), call(e, 'confirm', nl)]);
    const ra = await a.json() as { id: string };
    const rb = await b.json() as { id: string };
    expect(sent).toHaveLength(1);
    expect(rb.id).toBe(ra.id);
    // A different request still gets its own code.
    await call(e, 'confirm', { ...nl, subject: 'Another' });
    expect(sent).toHaveLength(2);
  });

  it('validates a post before emailing a code', async () => {
    const res = await call(env(), 'save', { action: 'post-create', ...post, link_url: 'not a link' });
    expect(res.status).toBe(422);
    expect(sent).toHaveLength(0);
  });

  it('sends a newsletter to the list members once confirmed, skipping unsubscribed, and logs it', async () => {
    const e = env();
    unsubscribed = ['b@example.com'];
    members = ['a@example.com', 'B@example.com', 'c@example.com'];
    const { id } = await (await call(e, 'confirm', { action: 'newsletter-send', template: 'winter', subject: 'Winter news' })).json() as { id: string };
    const res = await call(e, 'execute', { id, code: lastCode() });
    expect(res.status).toBe(200);
    const msg = sent.at(-1)!;
    expect(msg.url).toBe('https://api.mailgun.net/v3/mg.manacle.net/messages');
    expect(msg.form.getAll('to')).toEqual(['a@example.com', 'c@example.com']);
    expect(JSON.parse(String(msg.form.get('recipient-variables')))).toEqual({ 'a@example.com': {}, 'c@example.com': {} });
    expect(msg.form.get('template')).toBe('winter');
    expect(msg.form.get('subject')).toBe('Winter news');
    const log = await (await call(e, 'newsletters')).json() as { newsletters: { sent_by: string; status: string; sent_count: number; total: number }[] };
    expect(log.newsletters[0]).toMatchObject({ sent_by: ADMIN, status: 'sent', sent_count: 2, total: 2 });
  });

  it('sends at most the daily limit, and the rest on later days', async () => {
    const e = env({ NEWSLETTER_DAILY_LIMIT: '50' });
    members = Array.from({ length: 120 }, (_, i) => `fan${String(i).padStart(3, '0')}@example.com`);
    const { id } = await (await call(e, 'confirm', { action: 'newsletter-send', template: 'winter', subject: 'Winter news' })).json() as { id: string };
    const done = await (await call(e, 'execute', { id, code: lastCode() })).json() as { batch: { sent: number; remaining: number } };
    expect(done.batch).toMatchObject({ sent: 50, remaining: 70 });
    const mg = mailgunConfig(e)!;
    // Same day: nothing more goes out.
    expect(await runBatch(e, mg)).toMatchObject({ sent: 0, sentToday: 50, remaining: 70 });
    const tomorrow = new Date(Date.now() + 86_400_000);
    expect(await runBatch(e, mg, tomorrow)).toMatchObject({ sent: 50, remaining: 20 });
    const later = new Date(Date.now() + 2 * 86_400_000);
    expect(await runBatch(e, mg, later)).toMatchObject({ sent: 20, remaining: 0 });
    const everyone = sent.filter((m) => m.form.get('template')).flatMap((m) => m.form.getAll('to'));
    expect(new Set(everyone).size).toBe(120);
    expect(everyone).toHaveLength(120);
    const log = await (await call(e, 'newsletters')).json() as { newsletters: { status: string; sent_count: number }[] };
    expect(log.newsletters[0]).toMatchObject({ status: 'sent', sent_count: 120 });
  });

  it('sends the next day\'s batch on a site visit, checking at most every 10 minutes', async () => {
    resetNewsletterCheck();
    const e = env({ NEWSLETTER_DAILY_LIMIT: '1' });
    const mg = mailgunConfig(e)!;
    expect(await maybeRunNewsletter(e, mg)).toBeNull(); // nothing being sent
    const { id } = await (await call(e, 'confirm', { action: 'newsletter-send', template: 'winter', subject: 'Winter news' })).json() as { id: string };
    await call(e, 'execute', { id, code: lastCode() });
    const tomorrow = Date.now() + 86_400_000;
    expect(await maybeRunNewsletter(e, mg, tomorrow)).toMatchObject({ sent: 1, remaining: 0 });
    resetNewsletterCheck();
    expect(await maybeRunNewsletter(e, mg, tomorrow + 1000)).toBeNull();
  });

  it('puts a failed batch back to try again, and can stop a send', async () => {
    const e = env({ NEWSLETTER_DAILY_LIMIT: '1' });
    const { id } = await (await call(e, 'confirm', { action: 'newsletter-send', template: 'winter', subject: 'Winter news' })).json() as { id: string };
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (req: Request) => (req.url.endsWith('/messages') && sent.length > 0 ? new Response('nope', { status: 500 }) : realFetch(req)));
    const done = await (await call(e, 'execute', { id, code: lastCode() })).json() as { batch: { sent: number; error?: string; remaining: number } };
    expect(done.batch.sent).toBe(0);
    expect(done.batch.error).toMatch(/500/);
    expect(done.batch.remaining).toBe(2);
    const { newsletters } = await (await call(e, 'newsletters')).json() as { newsletters: { id: number }[] };
    expect((await call(e, `newsletters/${newsletters[0].id}/cancel`, {})).status).toBe(200);
    vi.stubGlobal('fetch', realFetch);
    expect(await runBatch(e, mailgunConfig(e)!)).toMatchObject({ sent: 0, remaining: 0 });
  });

  it('adds, edits and deletes a show without codes', async () => {
    const e = env();
    const show = { date: '2027-05-01', venue: 'The Rivoli', city: 'Toronto', bands: 'Manacle\r\nOther Band', price: '$20', flyer_url: '/media/shows/x.png' };
    let res = await (await call(e, 'save', { action: 'show-create', ...show })).json() as { show: { id: number; slug: string; bands: string; country: string; status: string } };
    expect(res.show).toMatchObject({ slug: '2027-05-01-the-rivoli', bands: 'Manacle\nOther Band', country: '', status: 'upcoming' });
    // A second show the same night at the same venue gets its own slug.
    const second = await (await call(e, 'save', { action: 'show-create', ...show })).json() as { show: { id: number; slug: string } };
    expect(second.show.slug).toBe('2027-05-01-the-rivoli-2');
    res = await (await call(e, 'save', { action: 'show-update', id: res.show.id, ...show, venue: 'Lee\'s Palace' })).json() as typeof res;
    expect(res.show.slug).toBe('2027-05-01-lee-s-palace');
    expect((await call(e, 'save', { action: 'show-delete', id: second.show.id })).status).toBe(200);
    expect((await (await call(e, 'shows')).json() as unknown[]).length).toBe(1);
    expect(sent).toHaveLength(0);
  });

  it('accepts a show with any field left out, and lists it as upcoming without a date', async () => {
    const e = env();
    const res = await (await call(e, 'save', { action: 'show-create', title: 'Secret show' })).json() as { show: { slug: string; date: string; venue: string } };
    expect(res.show).toMatchObject({ slug: 'tba-show', date: '', venue: '' });
    const { getShows } = await import('../src/routes/shows');
    const upcoming = await (await getShows(new Request('https://manacle.net/api/shows'), e)).json() as { title: string }[];
    expect(upcoming.map((s) => s.title)).toEqual(['Secret show']);
  });

  it('rejects an empty show or a bad date', async () => {
    expect((await call(env(), 'save', { action: 'show-create', country: 'Canada', status: 'upcoming' })).status).toBe(422);
    expect((await call(env(), 'save', { action: 'show-create', date: '2027-13-45' })).status).toBe(422);
  });

  it('limits how many codes can be requested', async () => {
    const e = env();
    for (let i = 0; i < 5; i++) expect((await call(e, 'confirm', { ...nl, subject: `News ${i}` })).status).toBe(200);
    expect((await call(e, 'confirm', { ...nl, subject: 'News 5' })).status).toBe(429);
  });

  it('sends a test only to the signed-in admin, without a code', async () => {
    const res = await call(env(), 'newsletters/test', { template: 'winter', subject: 'Winter news' });
    expect(res.status).toBe(200);
    expect(sent[0].form.get('to')).toBe(ADMIN);
    expect(sent[0].form.get('subject')).toBe('[Test] Winter news');
  });

  it('flags a template without an unsubscribe link', async () => {
    const t = await (await call(env(), 'templates/winter')).json() as { hasUnsubscribe: boolean; subject: string };
    expect(t).toMatchObject({ hasUnsubscribe: true, subject: 'Winter news' });
  });
});
