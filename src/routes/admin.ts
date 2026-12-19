// /api/admin/*: news posts, shows and newsletters. Every request has already passed checkAdmin()
// (src/access.ts). News posts, shows and site content (About, shop, gallery, press kit) are changed with
//   POST /api/admin/save      {action, ...}  -> checks the request and carries it out
// Sending a newsletter also needs the code emailed by src/confirm.ts:
//   POST /api/admin/confirm   {action: 'newsletter-send', ...}  -> emails a code, returns {id}
//   POST /api/admin/execute   {id, code}     -> sends once the code matches
import { type ConfirmAction, finishConfirmation, startConfirmation } from '../confirm';
import type { Env } from '../env';
import { json } from '../http';
import { mailgunConfig } from '../mail/mailgun';
import { getList, getTemplate, isTemplateName, LIST_UNSUBSCRIBE_VAR, listTemplates, MailgunError, sendTemplate, UNSUBSCRIBE_VAR } from '../newsletter';
import { cancelNewsletter, dailyLimit, newsletterFrom, runBatch, startNewsletter, torontoDay } from '../newsletter-batch';
import { isContentAction, loadSite, saveContent } from './content';
import { uploadMedia } from './media';
import { describeShow, SHOW_STATUSES, showSlug } from './shows';

type Input = Record<string, unknown>;
type Post = { published_at: string; title: string; body: string; link_url: string; link_label: string | null };
type Newsletter = { template: string; subject: string };
type ShowInput = {
  date: string; title: string | null; venue: string; city: string; country: string; address: string | null;
  doors: string | null; price: string | null; ticket_url: string | null; status: (typeof SHOW_STATUSES)[number];
  description: string | null; bands: string | null; flyer_url: string | null; venue_image_url: string | null;
};
const SHOW_FIELDS = ['date', 'title', 'venue', 'city', 'country', 'address', 'doors', 'price', 'ticket_url', 'status',
  'description', 'bands', 'flyer_url', 'venue_image_url'] as const;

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

export function validateShow(input: Input): { ok: true; value: ShowInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const v = Object.fromEntries(SHOW_FIELDS.map((k) => [k, str(input[k])])) as Record<(typeof SHOW_FIELDS)[number], string>;
  v.bands = v.bands.replace(/\r\n?/g, '\n');
  const limits: Partial<Record<(typeof SHOW_FIELDS)[number], number>> = {
    title: 140, venue: 140, city: 80, country: 80, address: 200, doors: 40, price: 100, description: 2000, bands: 1000,
  };
  // Every field is optional. date, venue, city and country are NOT NULL columns, so "not given" is ''.
  if (v.date && (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || Number.isNaN(Date.parse(v.date)))) errors.date = 'Pick a valid date, or leave it empty.';
  if (!SHOW_FIELDS.some((k) => k !== 'status' && k !== 'country' && v[k])) errors.form = 'Fill in at least one field.';
  for (const [k, max] of Object.entries(limits)) if (v[k as keyof typeof v].length > max!) errors[k] = `At most ${max} characters.`;
  for (const k of ['ticket_url', 'flyer_url', 'venue_image_url'] as const) {
    if (v[k] && (!isUrl(v[k]) || v[k].length > 500)) errors[k] = 'A full link (https://…) or an uploaded image.';
  }
  if (!v.status) v.status = 'upcoming';
  if (!(SHOW_STATUSES as readonly string[]).includes(v.status)) errors.status = 'Pick a status.';
  if (Object.keys(errors).length) return { ok: false, errors };
  const orNull = (x: string) => x || null;
  return { ok: true, value: {
    date: v.date, title: orNull(v.title), venue: v.venue, city: v.city, country: v.country, address: orNull(v.address),
    doors: orNull(v.doors), price: orNull(v.price), ticket_url: orNull(v.ticket_url), status: v.status as ShowInput['status'],
    description: orNull(v.description), bands: orNull(v.bands), flyer_url: orNull(v.flyer_url), venue_image_url: orNull(v.venue_image_url),
  } };
}

/** A slug no other show uses: date-venue, then date-venue-2, -3… */
async function freeSlug(env: Env, date: string, venue: string, ownId: number | null): Promise<string> {
  const base = showSlug(date, venue);
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const row = await env.DB.prepare(`SELECT id FROM shows WHERE slug = ?`).bind(slug).first<{ id: number }>();
    if (!row || row.id === ownId) return slug;
  }
  return `${base}-${Date.now()}`;
}

const idFrom = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v
  : typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : null);

const listAddress = (env: Env) => env.MAILGUN_LIST_ADDRESS?.trim() || null;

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
    return json({ email, mailgun: Boolean(mg), list, codeEmail: env.ADMIN_CODE_EMAIL || 'admin@manacle.net',
      dailyLimit: dailyLimit(env), media: Boolean(env.MEDIA) });
  }

  if (resource === 'posts' && method === 'GET' && !name) {
    const { results } = await env.DB.prepare(`SELECT * FROM posts ORDER BY published_at DESC, id DESC`).all();
    return json(results);
  }

  if (resource === 'shows' && method === 'GET' && !name) {
    const { results } = await env.DB.prepare(`SELECT * FROM shows ORDER BY date = '' DESC, date DESC, id DESC`).all();
    return json(results);
  }

  // Uploading an image only stores it; it shows on the site once a confirmed show uses it.
  if (resource === 'media' && method === 'POST' && !name) return uploadMedia(request, env, email);

  if (resource === 'newsletters' && method === 'GET' && !name) {
    const { results } = await env.DB.prepare(`SELECT * FROM newsletters ORDER BY id DESC LIMIT 100`).all();
    const today = torontoDay();
    const sentToday = (await env.DB.prepare(
      `SELECT count(*) AS n FROM newsletter_recipients WHERE sent_on = ? AND status != 'pending'`).bind(today).first<{ n: number }>())?.n ?? 0;
    return json({ newsletters: results, sentToday, dailyLimit: dailyLimit(env) });
  }

  // Sends whatever is left of today's allowance now, instead of waiting for the daily run.
  // It only continues sends that were already confirmed with a code.
  if (resource === 'newsletters' && name === 'run' && method === 'POST') {
    if (!mg) return json({ error: 'Mailgun is not set up.' }, { status: 503 });
    return json(await runBatch(env, mg));
  }

  // Stopping a send needs no code: it can only mean fewer emails go out.
  if (resource === 'newsletters' && name && /^\d+$/.test(name) && path[2] === 'cancel' && method === 'POST') {
    return (await cancelNewsletter(env, Number(name))) ? json({ ok: true, message: 'Stopped. Nobody else gets it.' })
      : json({ error: 'That newsletter is not being sent.' }, { status: 409 });
  }

  if (resource === 'templates' && method === 'GET') {
    if (!mg) return json({ error: 'Mailgun is not set up.' }, { status: 503 });
    try {
      if (!name) return json(await listTemplates(mg));
      const tpl = decodeURIComponent(name);
      if (!isTemplateName(tpl)) return json({ error: 'Not a template name.' }, { status: 400 });
      const t = await getTemplate(mg, tpl);
      return json({ ...t, hasUnsubscribe: t.html.includes(UNSUBSCRIBE_VAR), hasListUnsubscribe: t.html.includes(LIST_UNSUBSCRIBE_VAR) });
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

  // Carries out an action: news posts and shows straight away (POST /api/admin/save), newsletters
  // only after the emailed code (POST /api/admin/execute).
  const perform = async (action: ConfirmAction, p: Record<string, unknown>): Promise<Response> => {
    switch (action) {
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
      case 'show-create':
      case 'show-update': {
        const v = p.show as ShowInput;
        const id = action === 'show-update' ? (p.id as number) : null;
        const slug = await freeSlug(env, v.date, v.venue, id);
        const values = [slug, ...SHOW_FIELDS.map((k) => v[k])];
        const row = id
          ? await env.DB.prepare(`UPDATE shows SET slug = ?, ${SHOW_FIELDS.map((k) => `${k} = ?`).join(', ')} WHERE id = ? RETURNING *`).bind(...values, id).first()
          : await env.DB.prepare(`INSERT INTO shows (slug, ${SHOW_FIELDS.join(', ')}) VALUES (?, ${SHOW_FIELDS.map(() => '?').join(', ')}) RETURNING *`).bind(...values).first();
        return row ? json({ ok: true, message: id ? 'Show updated.' : 'Show added. It shows on the site within a minute.', show: row })
          : json({ error: 'That show no longer exists.' }, { status: 404 });
      }
      case 'show-delete':
        await env.DB.prepare(`DELETE FROM shows WHERE id = ?`).bind(p.id).run();
        return json({ ok: true, message: 'Show deleted.' });
      case 'newsletter-send': {
        const { template, subject } = p as Newsletter;
        const list = listAddress(env);
        if (!mg || !list) return json({ error: 'Mailgun or the mailing list is not set up.' }, { status: 503 });
        try {
          const started = await startNewsletter(env, mg, { template, subject, list, by: email });
          if (!started.total) return json({ ok: true, message: 'Nobody is subscribed yet, so nothing was sent.' });
          const batch = await runBatch(env, mg);
          const days = Math.ceil(batch.remaining / batch.limit);
          return json({ ok: true, batch, message: batch.error
            ? `Saved for ${started.total} subscribers, but the first batch failed: ${batch.error}. It will be retried tomorrow, or use "Send today's batch now".`
            : `Sending to ${started.total} subscribers: ${batch.sent} went out now${batch.remaining ? `, the other ${batch.remaining} over the next ${days} day${days === 1 ? '' : 's'} (${batch.limit} a day)` : ''}.` });
        } catch (err) { return mailgunError(err); }
      }
    }
    return json({ error: 'Unknown action.' }, { status: 400 });
  };

  if (resource === 'site' && method === 'GET') return json(await loadSite(env));

  if ((resource === 'confirm' || resource === 'save') && method === 'POST') {
    const input = await body(request);
    if (!input) return json({ error: 'Invalid JSON.' }, { status: 400 });
    // About, shop descriptions, gallery and press kit (routes/content.ts).
    if (isContentAction(input.action)) {
      return resource === 'save' ? saveContent(env, email, input.action, input) : json({ error: 'Only newsletters need a confirmation code.' }, { status: 400 });
    }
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
    } else if (action === 'show-create' || action === 'show-update') {
      const v = validateShow(input);
      if (!v.ok) return json({ errors: v.errors }, { status: 422 });
      const id = action === 'show-update' ? idFrom(input.id) : null;
      if (action === 'show-update' && !id) return json({ error: 'Missing show id.' }, { status: 400 });
      summary = `${action === 'show-create' ? 'add' : 'update'} the show ${describeShow(v.value)}`;
      payload = { id, show: v.value };
    } else if (action === 'show-delete') {
      const id = idFrom(input.id);
      const row = id ? await env.DB.prepare(`SELECT date, title, venue FROM shows WHERE id = ?`).bind(id).first<{ date: string; title: string | null; venue: string }>() : null;
      if (!row) return json({ error: 'No such show.' }, { status: 404 });
      summary = `delete the show ${describeShow(row)}`;
      payload = { id };
    } else if (action === 'newsletter-send') {
      const template = str(input.template);
      const subject = str(input.subject);
      if (!isTemplateName(template)) return json({ errors: { template: 'Pick a template.' } }, { status: 422 });
      if (!subject || subject.length > 150) return json({ errors: { subject: 'A subject is required (150 characters at most).' } }, { status: 422 });
      const list = listAddress(env);
      if (!mg || !list) return json({ error: 'Set MAILGUN_LIST_ADDRESS (the Mailgun mailing list) before sending.' }, { status: 503 });
      summary = `send the newsletter "${subject}" (template ${template}) to everyone on ${list}, ${dailyLimit(env)} emails a day`;
      payload = { template, subject } satisfies Newsletter;
    } else {
      return json({ error: 'Unknown action.' }, { status: 400 });
    }
    // Only newsletters need the emailed code; news posts and shows are saved directly.
    if (resource === 'save') {
      return action === 'newsletter-send' ? json({ error: 'Newsletters need a confirmation code.' }, { status: 400 })
        : perform(action, payload as Record<string, unknown>);
    }
    if (action !== 'newsletter-send') return json({ error: 'Only newsletters need a confirmation code.' }, { status: 400 });
    const started = await startConfirmation(env, email, action, summary, payload);
    return started.ok ? json({ id: started.id, sentTo: started.sentTo, summary }) : json({ error: started.error }, { status: started.status });
  }

  if (resource === 'execute' && method === 'POST') {
    const input = await body(request);
    const done = await finishConfirmation<Record<string, unknown>>(env, input?.id, input?.code);
    if (!done.ok) return json({ error: done.error }, { status: done.status });
    return perform(done.action, done.payload);
  }

  return json({ error: 'Not found' }, { status: 404 });
}
