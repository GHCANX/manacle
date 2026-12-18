import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ATTEMPTS } from '../src/confirm';
import type { Env } from '../src/env';
import { adminApi } from '../src/routes/admin';
import { testD1 } from './helpers/d1';

// Every change from /admin needs the code emailed to the admin address.

const ADMIN = 'bob@manacle.net';
let sent: { url: string; form: FormData }[];

function env(extra: Partial<Env> = {}): Env {
  return { DB: testD1(), MAILGUN_API_KEY: 'key', MAILGUN_DOMAIN: 'mg.manacle.net', MAILGUN_LIST_ADDRESS: 'news@mg.manacle.net', ...extra } as Env;
}
const call = (e: Env, path: string, body?: object, method = body ? 'POST' : 'GET') =>
  adminApi(new Request(`https://manacle.net/api/admin/${path}`, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    e, ADMIN, path.split('/'));
const lastCode = () => /code is (\d{6})/.exec(String(sent.at(-1)!.form.get('text')))![1];
const post = { published_at: '2026-12-18', title: 'New site', body: 'Shows and more', link_url: 'https://manacle.net/shows' };

beforeEach(() => {
  sent = [];
  vi.stubGlobal('fetch', async (req: Request) => {
    if (req.url.includes('/templates/')) {
      return Response.json({ template: { name: 'winter', version: { template: '<p>Hi</p><a href="%mailing_list_unsubscribe_url%">x</a>', headers: { Subject: 'Winter news' } } } });
    }
    sent.push({ url: req.url, form: await req.formData() });
    return Response.json({ id: '<id@mg>', message: 'Queued' });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('admin confirmations', () => {
  it('publishes a post only after the emailed code is entered', async () => {
    const e = env();
    const start = await (await call(e, 'confirm', { action: 'post-create', ...post })).json() as { id: string; sentTo: string };
    expect(start.sentTo).toBe('admin@manacle.net');
    expect(sent[0].form.get('to')).toBe('admin@manacle.net');
    expect(await (await call(e, 'posts')).json()).toEqual([expect.objectContaining({ title: 'Demonstration of Force out now' })]);

    const done = await call(e, 'execute', { id: start.id, code: lastCode() });
    expect(done.status).toBe(200);
    const posts = await (await call(e, 'posts')).json() as { title: string }[];
    expect(posts.map((p) => p.title)).toContain('New site');
    // The code is used up.
    expect((await call(e, 'execute', { id: start.id, code: lastCode() })).status).toBe(410);
  });

  it('refuses wrong codes and gives up after the last try', async () => {
    const e = env();
    const { id } = await (await call(e, 'confirm', { action: 'post-create', ...post })).json() as { id: string };
    const wrong = lastCode() === '000000' ? '111111' : '000000';
    for (let i = 1; i < MAX_ATTEMPTS; i++) expect((await call(e, 'execute', { id, code: wrong })).status).toBe(403);
    expect((await call(e, 'execute', { id, code: wrong })).status).toBe(410);
    expect((await call(e, 'execute', { id, code: lastCode() })).status).toBe(410);
  });

  it('validates a post before emailing a code', async () => {
    const res = await call(env(), 'confirm', { action: 'post-create', ...post, link_url: 'not a link' });
    expect(res.status).toBe(422);
    expect(sent).toHaveLength(0);
  });

  it('sends a newsletter template to the Mailgun list once confirmed, and logs it', async () => {
    const e = env();
    const { id } = await (await call(e, 'confirm', { action: 'newsletter-send', template: 'winter', subject: 'Winter news' })).json() as { id: string };
    const res = await call(e, 'execute', { id, code: lastCode() });
    expect(res.status).toBe(200);
    const msg = sent.at(-1)!;
    expect(msg.url).toBe('https://api.mailgun.net/v3/mg.manacle.net/messages');
    expect(msg.form.get('to')).toBe('news@mg.manacle.net');
    expect(msg.form.get('template')).toBe('winter');
    expect(msg.form.get('subject')).toBe('Winter news');
    const log = await (await call(e, 'newsletters')).json() as { sent_by: string }[];
    expect(log[0].sent_by).toBe(ADMIN);
  });

  it('limits how many codes can be requested', async () => {
    const e = env();
    for (let i = 0; i < 5; i++) expect((await call(e, 'confirm', { action: 'post-create', ...post })).status).toBe(200);
    expect((await call(e, 'confirm', { action: 'post-create', ...post })).status).toBe(429);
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
