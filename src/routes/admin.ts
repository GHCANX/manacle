// /api/admin/*: news posts and newsletters. Every request has already passed checkAdmin()
// (src/access.ts). Every change also needs the code emailed by src/confirm.ts:
//   POST /api/admin/confirm   {action, ...}  -> checks the request, emails a code, returns {id}
//   POST /api/admin/execute   {id, code}     -> carries it out once the code matches
import { type ConfirmAction, finishConfirmation, startConfirmation } from '../confirm';
import type { Env } from '../env';
import { json } from '../http';
import { mailgunConfig } from '../mail/mailgun';
import { getList, getTemplate, isTemplateName, listTemplates, MailgunError, sendTemplate, UNSUBSCRIBE_VAR } from '../newsletter';

type Input = Record<string, unknown>;
type Post = { published_at: string; title: string; body: string; link_url: string; link_label: string | null };
type Newsletter = { template: string; subject: string };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const isUrl = (v: string) => /^https?:\/\/[^\s]+$/i.test(v) || /^\/[^\s/][^\s]*$/.test(v);

export function validatePost(input: Input): { ok: true; value: Post } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const published_at = str(input.published_at);
  const title = str(input.title);
  const body = str(input.body);
  const link_url = str(input.link_url);
  const link_label = str(input.link_label);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(published_at) || Number.isNaN(Date.parse(published_at))) errors.published_at = 'Pick a date.';
  if (!title || title.length > 140) errors.title = 'Required, at most 140 characters.';
  if (body.length > 600) errors.body = 'At most 600 characters.';
  if (!isUrl(link_url) || link_url.length > 500) errors.link_url = 'A full link (https://…) is required.';
  if (link_label.length > 60) errors.link_label = 'At most 60 characters.';
  return Object.keys(errors).length ? { ok: false, errors }
    : { ok: true, value: { published_at, title, body, link_url, link_label: link_label || null } };
}

const idFrom = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v
  : typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : null);

const listAddress = (env: Env) => env.MAILGUN_LIST_ADDRESS?.trim() || null;
const newsletterFrom = (env: Env, domain: string) => env.NEWSLETTER_FROM || `MANACLE <news@${domain}>`;

function mailgunError(err: unknown): Response {
  if (err instanceof MailgunError) {
    return json({ error: err.status === 404 ? 'Not found in Mailgun.' : `Mailgun refused the request (${err.status}).`, detail: err.detail.slice(0, 300) }, { status: 502 });
  }
  throw err;
}

async function body(request: Request): Promise<Input | null> {
  try { return (await request.json()) as Input; } catch { return null; }
}

export async function adminApi(request: Request, env: Env, email: string, path: string[]): Promise<Response> {
  const method = request.method;
  const [resource, name] = path;
  const mg = mailgunConfig(env);

  if (resource === 'me' && method === 'GET') {
    let list: { address: string; members: number | null } | null = null;
    const address = listAddress(env);
    if (mg && address) {
      try {
        const info = await getList(mg, address);
        list = { address: info.address, members: info.members_count ?? null };
      } catch { list = { address, members: null }; }
    }
    return json({ email, mailgun: Boolean(mg), list, codeEmail: env.ADMIN_CODE_EMAIL || 'admin@manacle.net' });
  }

  if (resource === 'posts' && method === 'GET' && !name) {
    const { results } = await env.DB.prepare(`SELECT * FROM posts ORDER BY published_at DESC, id DESC`).all();
    return json(results);
  }

  if (resource === 'newsletters' && method === 'GET' && !name) {
    const { results } = await env.DB.prepare(`SELECT * FROM newsletters ORDER BY id DESC LIMIT 100`).all();
    return json(results);
  }

  if (resource === 'templates' && method === 'GET') {
    if (!mg) return json({ error: 'Mailgun is not set up.' }, { status: 503 });
    try {
      if (!name) return json(await listTemplates(mg));
      const tpl = decodeURIComponent(name);
      if (!isTemplateName(tpl)) return json({ error: 'Not a template name.' }, { status: 400 });
      const t = await getTemplate(mg, tpl);
      return json({ ...t, hasUnsubscribe: t.html.includes(UNSUBSCRIBE_VAR) || t.html.includes('%unsubscribe_url%') });
    } catch (err) { return mailgunError(err); }
  }

  // A test copy goes only to the signed-in admin, so it needs no code.
  if (resource === 'newsletters' && name === 'test' && method === 'POST') {
    if (!mg) return json({ error: 'Mailgun is not set up.' }, { status: 503 });
    const input = await body(request);
    const template = str(input?.template);
    const subject = str(input?.subject);
    if (!isTemplateName(template) || !subject) return json({ error: 'Pick a template and a subject.' }, { status: 422 });
    try {
      await sendTemplate(mg, newsletterFrom(env, mg.domain), email, template, `[Test] ${subject}`, ['newsletter-test']);
      return json({ ok: true, to: email });
    } catch (err) { return mailgunError(err); }
  }

  if (resource === 'confirm' && method === 'POST') {
    const input = await body(request);
    if (!input) return json({ error: 'Invalid JSON.' }, { status: 400 });
    const action = input.action as ConfirmAction;
    let summary: string;
    let payload: unknown;
    if (action === 'post-create' || action === 'post-update') {
      const v = validatePost(input);
      if (!v.ok) return json({ errors: v.errors }, { status: 422 });
      const id = action === 'post-update' ? idFrom(input.id) : null;
      if (action === 'post-update' && !id) return json({ error: 'Missing post id.' }, { status: 400 });
      summary = `${action === 'post-create' ? 'publish' : 'update'} the news entry "${v.value.title}"`;
      payload = { id, post: v.value };
    } else if (action === 'post-delete') {
      const id = idFrom(input.id);
      const row = id ? await env.DB.prepare(`SELECT title FROM posts WHERE id = ?`).bind(id).first<{ title: string }>() : null;
      if (!row) return json({ error: 'No such post.' }, { status: 404 });
      summary = `delete the news entry "${row.title}"`;
      payload = { id };
    } else if (action === 'newsletter-send') {
      const template = str(input.template);
      const subject = str(input.subject);
      if (!isTemplateName(template)) return json({ errors: { template: 'Pick a template.' } }, { status: 422 });
      if (!subject || subject.length > 150) return json({ errors: { subject: 'A subject is required (150 characters at most).' } }, { status: 422 });
      const list = listAddress(env);
      if (!mg || !list) return json({ error: 'Set MAILGUN_LIST_ADDRESS (the Mailgun mailing list) before sending.' }, { status: 503 });
      summary = `send the newsletter "${subject}" (template ${template}) to everyone on ${list}`;
      payload = { template, subject } satisfies Newsletter;
    } else {
      return json({ error: 'Unknown action.' }, { status: 400 });
    }
    const started = await startConfirmation(env, email, action, summary, payload);
    return started.ok ? json({ id: started.id, sentTo: started.sentTo, summary }) : json({ error: started.error }, { status: started.status });
  }

  if (resource === 'execute' && method === 'POST') {
    const input = await body(request);
    const done = await finishConfirmation<Record<string, unknown>>(env, input?.id, input?.code);
    if (!done.ok) return json({ error: done.error }, { status: done.status });
    const p = done.payload;
    switch (done.action) {
      case 'post-create': {
        const v = p.post as Post;
        const row = await env.DB.prepare(`INSERT INTO posts (published_at, title, body, link_url, link_label) VALUES (?, ?, ?, ?, ?) RETURNING *`)
          .bind(v.published_at, v.title, v.body, v.link_url, v.link_label).first();
        return json({ ok: true, message: 'Published. It shows on the site within a minute.', post: row });
      }
      case 'post-update': {
        const v = p.post as Post;
        const row = await env.DB.prepare(`UPDATE posts SET published_at = ?, title = ?, body = ?, link_url = ?, link_label = ? WHERE id = ? RETURNING *`)
          .bind(v.published_at, v.title, v.body, v.link_url, v.link_label, p.id).first();
        return row ? json({ ok: true, message: 'Updated.', post: row }) : json({ error: 'That post no longer exists.' }, { status: 404 });
      }
      case 'post-delete':
        await env.DB.prepare(`DELETE FROM posts WHERE id = ?`).bind(p.id).run();
        return json({ ok: true, message: 'Deleted.' });
      case 'newsletter-send': {
        const { template, subject } = p as Newsletter;
        const list = listAddress(env);
        if (!mg || !list) return json({ error: 'Mailgun or the mailing list is not set up.' }, { status: 503 });
        try {
          const id = await sendTemplate(mg, newsletterFrom(env, mg.domain), list, template, subject, ['newsletter', `template-${template}`]);
          await env.DB.prepare(`INSERT INTO newsletters (template, subject, list, sent_by, mailgun_id) VALUES (?, ?, ?, ?, ?)`)
            .bind(template, subject, list, email, id).run();
          return json({ ok: true, message: `Sent to ${list}. Mailgun delivers it to every subscribed member.` });
        } catch (err) { return mailgunError(err); }
      }
    }
  }

  return json({ error: 'Not found' }, { status: 404 });
}
