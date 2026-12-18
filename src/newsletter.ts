// Newsletter through Mailgun: subscribers are members of a Mailgun mailing list (MAILGUN_LIST_ADDRESS),
// newsletters are Mailgun templates. A send goes to the list's members a few at a time (see
// src/newsletter-batch.ts), one email per person, so each template needs Mailgun's
// %unsubscribe_url% link; unsubscribes land on the domain's suppression list and are skipped.
import { EMAIL_RE } from './inquiry';
import { headerSafe, type MailgunConfig } from './mail/mailgun';

export const UNSUBSCRIBE_VAR = '%unsubscribe_url%';
export const LIST_UNSUBSCRIBE_VAR = '%mailing_list_unsubscribe_url%';

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

const base = (config: MailgunConfig) => (config.apiBase || 'https://api.mailgun.net').replace(/\/+$/, '');
const auth = (config: MailgunConfig) => ({ authorization: `Basic ${btoa(`api:${config.apiKey}`)}` });

export class MailgunError extends Error {
  constructor(public status: number, public detail: string) { super(`Mailgun ${status}: ${detail.slice(0, 300)}`); }
}

async function call<T>(config: MailgunConfig, path: string, init: RequestInit = {}, fetcher: typeof fetch = fetch): Promise<T> {
  const res = await fetcher(new Request(`${base(config)}${path}`, { ...init, headers: { ...auth(config), ...(init.headers ?? {}) } }));
  const text = await res.text();
  if (!res.ok) throw new MailgunError(res.status, text);
  try { return JSON.parse(text) as T; } catch { return {} as T; }
}

/** Adds (or re-subscribes) an address on the mailing list, and lifts an earlier unsubscribe. */
export async function addListMember(config: MailgunConfig, list: string, email: string, fetcher?: typeof fetch) {
  const form = new FormData();
  form.set('address', email);
  form.set('subscribed', 'yes');
  form.set('upsert', 'yes');
  const r = await call(config, `/v3/lists/${encodeURIComponent(list)}/members`, { method: 'POST', body: form }, fetcher);
  try {
    await call(config, `/v3/${encodeURIComponent(config.domain)}/unsubscribes/${encodeURIComponent(email)}`, { method: 'DELETE' }, fetcher);
  } catch (err) {
    if (!(err instanceof MailgunError && err.status === 404)) throw err;
  }
  return r;
}

// Mailgun pages lists with a full `paging.next` URL; this follows it (same host only) until a page is empty.
async function allPages<T>(config: MailgunConfig, first: string, fetcher?: typeof fetch, maxPages = 200): Promise<T[]> {
  const out: T[] = [];
  let path: string | null = first;
  for (let i = 0; path && i < maxPages; i++) {
    const r: { items?: T[] | null; paging?: { next?: string } } = await call(config, path, {}, fetcher);
    const items = r.items ?? [];
    if (!items.length) break;
    out.push(...items);
    const next = r.paging?.next ? new URL(r.paging.next) : null;
    const nextPath = next && next.origin === new URL(base(config)).origin ? next.pathname + next.search : null;
    path = nextPath && nextPath !== path ? nextPath : null;
  }
  return out;
}

/** Subscribed members of the list, minus addresses that unsubscribed through an email link. */
export async function subscribedMembers(config: MailgunConfig, list: string, fetcher?: typeof fetch): Promise<string[]> {
  const members = await allPages<{ address: string; subscribed?: boolean }>(
    config, `/v3/lists/${encodeURIComponent(list)}/members/pages?subscribed=yes&limit=100`, fetcher);
  const unsubscribed = new Set((await allPages<{ address: string }>(
    config, `/v3/${encodeURIComponent(config.domain)}/unsubscribes?limit=1000`, fetcher)).map((u) => u.address.toLowerCase()));
  const seen = new Set<string>();
  for (const m of members) {
    const a = m.address.trim().toLowerCase();
    if (m.subscribed !== false && !unsubscribed.has(a)) seen.add(a);
  }
  return [...seen];
}

export interface ListInfo { address: string; name?: string; members_count?: number }
export async function getList(config: MailgunConfig, list: string, fetcher?: typeof fetch): Promise<ListInfo> {
  return (await call<{ list: ListInfo }>(config, `/v3/lists/${encodeURIComponent(list)}`, {}, fetcher)).list;
}

export interface TemplateSummary { name: string; description?: string; createdAt?: string }
export async function listTemplates(config: MailgunConfig, fetcher?: typeof fetch): Promise<TemplateSummary[]> {
  const r = await call<{ items?: TemplateSummary[] | null }>(config, `/v3/${encodeURIComponent(config.domain)}/templates?limit=100`, {}, fetcher);
  return (r.items ?? []).map(({ name, description, createdAt }) => ({ name, description, createdAt }));
}

export interface TemplateContent { name: string; description?: string; html: string; subject: string | null }
export async function getTemplate(config: MailgunConfig, name: string, fetcher?: typeof fetch): Promise<TemplateContent> {
  const r = await call<{ template: { name: string; description?: string; version?: { template?: string; headers?: Record<string, string> } | null } }>(
    config, `/v3/${encodeURIComponent(config.domain)}/templates/${encodeURIComponent(name)}?active=yes`, {}, fetcher);
  const v = r.template.version;
  return { name: r.template.name, description: r.template.description, html: v?.template ?? '', subject: v?.headers?.Subject ?? v?.headers?.subject ?? null };
}

export const isTemplateName = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(s);

/**
 * Sends template `template` to `to`. With several addresses, recipient variables make Mailgun send
 * each person their own copy, so nobody sees the other addresses.
 */
export function buildTemplateSend(config: MailgunConfig, from: string, to: string | string[], template: string, subject: string, tags: string[]): Request {
  const form = new FormData();
  form.set('from', headerSafe(from));
  const list = Array.isArray(to) ? to : [to];
  for (const a of list) form.append('to', a);
  if (list.length > 1) form.set('recipient-variables', JSON.stringify(Object.fromEntries(list.map((a) => [a, {}]))));
  form.set('subject', headerSafe(subject));
  form.set('template', template);
  form.set('t:variables', '{}');
  for (const t of tags) form.append('o:tag', t);
  return new Request(`${base(config)}/v3/${encodeURIComponent(config.domain)}/messages`, { method: 'POST', headers: auth(config), body: form });
}

export async function sendTemplate(config: MailgunConfig, from: string, to: string | string[], template: string, subject: string, tags: string[], fetcher: typeof fetch = fetch) {
  const res = await fetcher(buildTemplateSend(config, from, to, template, subject, tags));
  const text = await res.text();
  if (!res.ok) throw new MailgunError(res.status, text);
  try { return (JSON.parse(text) as { id?: string }).id ?? null; } catch { return null; }
}
