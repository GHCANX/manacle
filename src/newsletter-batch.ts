// Newsletters go out a few at a time: each Toronto calendar day at most NEWSLETTER_DAILY_LIMIT
// emails (default 50), so the Mailgun plan's daily quota stays free for the contact form and the
// admin codes. Starting a send copies the list's subscribed members into newsletter_recipients;
// runBatch() then sends the day's share. It runs right after a send starts, from the admin page's
// "Send today's batch now", and in the background on site visits (maybeRunNewsletter): Pages has no
// cron triggers and the account's free cron slots are used, so the first visit of each day sends it.
import type { Env } from './env';
import { type MailgunConfig } from './mail/mailgun';
import { MailgunError, sendTemplate, subscribedMembers } from './newsletter';

export const DEFAULT_DAILY_LIMIT = 50;
export const TIME_ZONE = 'America/Toronto';

export function dailyLimit(env: Pick<Env, 'NEWSLETTER_DAILY_LIMIT'>): number {
  const n = Number(env.NEWSLETTER_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 1000) : DEFAULT_DAILY_LIMIT;
}

/** YYYY-MM-DD in Toronto. */
export function torontoDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const newsletterFrom = (env: Env, domain: string) => env.NEWSLETTER_FROM || `MANACLE <news@${domain}>`;

export interface StartedNewsletter { id: number; total: number }

/** Records a newsletter and everyone it goes to. Nothing is emailed yet. */
export async function startNewsletter(env: Env, mg: MailgunConfig, n: { template: string; subject: string; list: string; by: string },
  fetcher?: typeof fetch): Promise<StartedNewsletter> {
  const addresses = await subscribedMembers(mg, n.list, fetcher);
  const row = await env.DB.prepare(
    `INSERT INTO newsletters (template, subject, list, sent_by, total, status) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(n.template, n.subject, n.list, n.by, addresses.length, addresses.length ? 'sending' : 'sent').first<{ id: number }>();
  const id = row!.id;
  const insert = env.DB.prepare(`INSERT OR IGNORE INTO newsletter_recipients (newsletter_id, address) VALUES (?, ?)`);
  for (let i = 0; i < addresses.length; i += 100) {
    await env.DB.batch(addresses.slice(i, i + 100).map((a) => insert.bind(id, a)));
  }
  if (!addresses.length) {
    await env.DB.prepare(`UPDATE newsletters SET completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`).bind(id).run();
  }
  return { id, total: addresses.length };
}

export interface BatchResult {
  sent: number;           // emails handed to Mailgun in this run
  sentToday: number;      // including earlier runs today
  limit: number;
  remaining: number;      // still waiting, across all newsletters being sent
  error?: string;
}

/** Sends as much of today's allowance as there is waiting, oldest newsletter first. */
export async function runBatch(env: Env, mg: MailgunConfig, now: Date = new Date(), fetcher?: typeof fetch): Promise<BatchResult> {
  const today = torontoDay(now);
  const limit = dailyLimit(env);
  const countToday = async () => (await env.DB.prepare(
    `SELECT count(*) AS n FROM newsletter_recipients WHERE sent_on = ? AND status != 'pending'`).bind(today).first<{ n: number }>())?.n ?? 0;
  let sentToday = await countToday();
  let sent = 0;
  let error: string | undefined;

  const { results: active } = await env.DB.prepare(
    `SELECT id, template, subject FROM newsletters WHERE status = 'sending' ORDER BY id`).all<{ id: number; template: string; subject: string }>();
  for (const n of active) {
    if (limit - sentToday <= 0) break;
    // Claim the next addresses in one statement, counting today's sends inside it, so two runs at
    // the same moment can neither email anyone twice nor go over the day's limit.
    const { results: claimed } = await env.DB.prepare(
      `UPDATE newsletter_recipients SET status = 'sent', sent_on = ?1
       WHERE newsletter_id = ?2 AND status = 'pending' AND address IN (
         SELECT address FROM newsletter_recipients WHERE newsletter_id = ?2 AND status = 'pending' ORDER BY address
         LIMIT max(0, ?3 - (SELECT count(*) FROM newsletter_recipients WHERE sent_on = ?1 AND status != 'pending')))
       RETURNING address`,
    ).bind(today, n.id, limit).all<{ address: string }>();
    const to = claimed.map((r) => r.address);
    if (to.length) {
      try {
        const mailgunId = await sendTemplate(mg, newsletterFrom(env, mg.domain), to, n.template, n.subject,
          ['newsletter', `newsletter-${n.id}`], fetcher);
        await env.DB.prepare(`UPDATE newsletter_recipients SET mailgun_id = ? WHERE newsletter_id = ? AND sent_on = ? AND address IN (${to.map(() => '?').join(',')})`)
          .bind(mailgunId, n.id, today, ...to).run();
        sent += to.length;
      } catch (err) {
        // Put them back; the next run tries again.
        await env.DB.prepare(`UPDATE newsletter_recipients SET status = 'pending', sent_on = NULL WHERE newsletter_id = ? AND address IN (${to.map(() => '?').join(',')})`)
          .bind(n.id, ...to).run();
        error = err instanceof MailgunError ? `Mailgun refused the batch (${err.status}): ${err.detail.slice(0, 200)}` : String(err);
      }
    }
    await refreshCounts(env, n.id);
    if (error) break;
    sentToday = await countToday();
  }

  const remaining = (await env.DB.prepare(
    `SELECT count(*) AS n FROM newsletter_recipients r JOIN newsletters n ON n.id = r.newsletter_id
     WHERE n.status = 'sending' AND r.status = 'pending'`).first<{ n: number }>())?.n ?? 0;
  return { sent, sentToday, limit, remaining, ...(error ? { error } : {}) };
}

/** Updates a newsletter's counters, and marks it sent once nobody is left. */
export async function refreshCounts(env: Env, id: number): Promise<void> {
  await env.DB.prepare(
    `UPDATE newsletters SET
       sent_count   = (SELECT count(*) FROM newsletter_recipients WHERE newsletter_id = newsletters.id AND status = 'sent'),
       failed_count = (SELECT count(*) FROM newsletter_recipients WHERE newsletter_id = newsletters.id AND status = 'failed')
     WHERE id = ?`).bind(id).run();
  await env.DB.prepare(
    `UPDATE newsletters SET status = 'sent', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND status = 'sending'
       AND NOT EXISTS (SELECT 1 FROM newsletter_recipients WHERE newsletter_id = ? AND status = 'pending')`).bind(id, id).run();
}

/** Stops a newsletter that is still going out. Whoever already got it keeps it. */
export async function cancelNewsletter(env: Env, id: number): Promise<boolean> {
  const r = await env.DB.prepare(
    `UPDATE newsletters SET status = 'cancelled', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND status = 'sending' RETURNING id`,
  ).bind(id).first();
  return Boolean(r);
}

// Background run on site visits: at most one check per isolate every CHECK_EVERY_MS.
const CHECK_EVERY_MS = 10 * 60 * 1000;
let nextCheck = 0;

/** Sends today's batch if a newsletter is waiting. Cheap when there is nothing to do. */
export async function maybeRunNewsletter(env: Env, mg: MailgunConfig | null, now = Date.now()): Promise<BatchResult | null> {
  if (!mg || now < nextCheck) return null;
  nextCheck = now + CHECK_EVERY_MS;
  const today = torontoDay(new Date(now));
  const waiting = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM newsletters WHERE status = 'sending') AS active,
            (SELECT count(*) FROM newsletter_recipients WHERE sent_on = ? AND status != 'pending') AS today`,
  ).bind(today).first<{ active: number; today: number }>();
  if (!waiting?.active || waiting.today >= dailyLimit(env)) return null;
  return runBatch(env, mg, new Date(now));
}

/** For tests: forget when the last background check ran. */
export function resetNewsletterCheck(): void { nextCheck = 0; }
