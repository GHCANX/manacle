// Newsletter through Mailgun: subscribers are members of a Mailgun mailing list (MAILGUN_LIST_ADDRESS),
// newsletters are Mailgun templates sent to that list. Mailgun handles unsubscribes through the
// %mailing_list_unsubscribe_url% link each template must contain.
import { EMAIL_RE } from './inquiry';
import { headerSafe, type MailgunConfig } from './mail/mailgun';

export const UNSUBSCRIBE_VAR = '%mailing_list_unsubscribe_url%';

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

/** Adds (or re-subscribes) an address on the mailing list. */
export function addListMember(config: MailgunConfig, list: string, email: string, fetcher?: typeof fetch) {
  const form = new FormData();
  form.set('address', email);
  form.set('subscribed', 'yes');
  form.set('upsert', 'yes');
  return call(config, `/v3/lists/${encodeURIComponent(list)}/members`, { method: 'POST', body: form }, fetcher);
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

/** Sends template `template` to `to` (the list address, or one person for a test). */
export function buildTemplateSend(config: MailgunConfig, from: string, to: string, template: string, subject: string, tags: string[]): Request {
  const form = new FormData();
  form.set('from', headerSafe(from));
  form.set('to', to);
  form.set('subject', headerSafe(subject));
  form.set('template', template);
  form.set('t:variables', '{}');
  for (const t of tags) form.append('o:tag', t);
  return new Request(`${base(config)}/v3/${encodeURIComponent(config.domain)}/messages`, { method: 'POST', headers: auth(config), body: form });
}

export async function sendTemplate(config: MailgunConfig, from: string, to: string, template: string, subject: string, tags: string[], fetcher: typeof fetch = fetch) {
  const res = await fetcher(buildTemplateSend(config, from, to, template, subject, tags));
  const text = await res.text();
  if (!res.ok) throw new MailgunError(res.status, text);
  try { return (JSON.parse(text) as { id?: string }).id ?? null; } catch { return null; }
}
