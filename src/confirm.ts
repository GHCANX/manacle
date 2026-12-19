// Second check before a newsletter goes out from /admin: the request is parked in D1 and a 6-digit code is
// emailed to the admin address (ADMIN_CODE_EMAIL, default admin@manacle.net). Only the right code,
// typed within 10 minutes and in at most 5 tries, carries the action out. Codes are stored hashed.
import type { Env } from './env';
import { mailgunConfig, sendMail } from './mail/mailgun';

export const CODE_TTL_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
// At most this many codes requested in 10 minutes, so the form can't flood the inbox.
export const MAX_PENDING = 5;
// Identical requests this close together share one code.
export const DEDUPE_SECONDS = 60;
export const DEFAULT_CODE_EMAIL = 'admin@manacle.net';

export type ConfirmAction = 'post-create' | 'post-update' | 'post-delete' | 'show-create' | 'show-update' | 'show-delete' | 'newsletter-send';

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function newCode(): string {
  // Rejection sampling keeps all 1,000,000 codes equally likely.
  const buf = new Uint32Array(1);
  let n: number;
  do { crypto.getRandomValues(buf); n = buf[0]; } while (n >= 4_294_000_000);
  return String(n % 1_000_000).padStart(6, '0');
}

export type StartResult = { ok: true; id: string; sentTo: string } | { ok: false; status: number; error: string };

export async function startConfirmation(env: Env, email: string, action: ConfirmAction, summary: string, payload: unknown,
  send: typeof sendMail = sendMail): Promise<StartResult> {
  const mg = mailgunConfig(env);
  if (!mg) return { ok: false, status: 503, error: 'Mailgun is not set up, so no confirmation code can be sent.' };
  await env.DB.prepare(`DELETE FROM admin_confirmations WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`).run();
  const recent = await env.DB.prepare(
    `SELECT count(*) AS n FROM admin_confirmations WHERE created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 minutes')`).first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_PENDING) return { ok: false, status: 429, error: 'Too many codes requested. Wait a few minutes and try again.' };

  const id = crypto.randomUUID();
  const code = newCode();
  const to = env.ADMIN_CODE_EMAIL || DEFAULT_CODE_EMAIL;
  const json = JSON.stringify(payload);
  // The same request asked for twice within a minute (double click, second tab) reuses the code
  // already emailed instead of sending another. Checked and inserted in one statement so two requests
  // arriving together can't both get through.
  const inserted = await env.DB.prepare(
    `INSERT INTO admin_confirmations (id, code_hash, action, payload, email, expires_at)
     SELECT ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+${CODE_TTL_MINUTES} minutes')
     WHERE NOT EXISTS (SELECT 1 FROM admin_confirmations WHERE action = ? AND payload = ? AND email = ? AND attempts = 0
       AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${DEDUPE_SECONDS} seconds'))`,
  ).bind(id, await sha256(`${id}:${code}`), action, json, email, action, json, email).run();
  if (!inserted.meta.changes) {
    const existing = await env.DB.prepare(
      `SELECT id FROM admin_confirmations WHERE action = ? AND payload = ? AND email = ? ORDER BY created_at DESC LIMIT 1`,
    ).bind(action, json, email).first<{ id: string }>();
    if (existing) return { ok: true, id: existing.id, sentTo: to };
    return { ok: false, status: 409, error: 'A code for this was just requested. Check your email or try again in a minute.' };
  }
  const res = await send(mg, {
    to,
    subject: `MANACLE admin code: ${code}`,
    text: [
      `Your confirmation code is ${code}`,
      '',
      `${email} asked to: ${summary}`,
      '',
      `Type the code in the admin page within ${CODE_TTL_MINUTES} minutes. If you didn't ask for this, ignore this email; nothing happens without the code.`,
    ].join('\n'),
    tags: ['admin-code'],
  });
  if (!res.ok) {
    await env.DB.prepare(`DELETE FROM admin_confirmations WHERE id = ?`).bind(id).run();
    return { ok: false, status: 502, error: `The code email could not be sent (Mailgun ${res.status}).` };
  }
  return { ok: true, id, sentTo: to };
}

export type FinishResult<T> = { ok: true; action: ConfirmAction; payload: T } | { ok: false; status: number; error: string };

/** Checks the code. On success the confirmation is used up and its action and payload returned. */
export async function finishConfirmation<T>(env: Env, id: unknown, code: unknown): Promise<FinishResult<T>> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return { ok: false, status: 400, error: 'Unknown confirmation.' };
  const row = await env.DB.prepare(
    `SELECT code_hash, action, payload, attempts, expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS expired FROM admin_confirmations WHERE id = ?`,
  ).bind(id).first<{ code_hash: string; action: ConfirmAction; payload: string; attempts: number; expired: number }>();
  if (!row) return { ok: false, status: 410, error: 'This confirmation was already used or has expired. Start again.' };
  if (row.expired) {
    await env.DB.prepare(`DELETE FROM admin_confirmations WHERE id = ?`).bind(id).run();
    return { ok: false, status: 410, error: 'The code has expired. Start again.' };
  }
  const clean = typeof code === 'string' ? code.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(clean) || (await sha256(`${id}:${clean}`)) !== row.code_hash) {
    const attempts = row.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await env.DB.prepare(`DELETE FROM admin_confirmations WHERE id = ?`).bind(id).run();
      return { ok: false, status: 410, error: 'Too many wrong codes. Start again.' };
    }
    await env.DB.prepare(`UPDATE admin_confirmations SET attempts = ? WHERE id = ?`).bind(attempts, id).run();
    return { ok: false, status: 403, error: `Wrong code. ${MAX_ATTEMPTS - attempts} tries left.` };
  }
  // Used up before acting, so the same code can't run the action twice.
  const used = await env.DB.prepare(`DELETE FROM admin_confirmations WHERE id = ? RETURNING id`).bind(id).first();
  if (!used) return { ok: false, status: 410, error: 'This confirmation was already used.' };
  return { ok: true, action: row.action, payload: JSON.parse(row.payload) as T };
}
