// Admin alerts: problems someone should fix (errors, misconfiguration, a lost notification) are
// logged and emailed through Mailgun to ADMIN_ALERT_EMAIL, or CONTACT_RECIPIENT_EMAIL when unset.
import type { Env } from './env';
import { mailgunConfig, sendMail } from './mail/mailgun';
import { DEFAULT_CONTACT_RECIPIENT } from './mail/recipients';

export type AlertKey =
  | 'worker-error' // an uncaught exception: the visitor got a 500
  | 'api-error' // an /api/ route threw (D1, R2 …): the visitor got a 503
  | 'turnstile-no-secret' // TURNSTILE_SECRET_KEY missing: the contact form is closed
  | 'turnstile-unavailable' // siteverify down, a bad secret or a test secret in production
  | 'inquiry-notification-failed' // the band wasn't emailed about an inquiry (it's still in D1)
  | 'migration-missing' // a D1 table doesn't exist: a migration hasn't been applied
  | 'newsletter-not-configured'; // Mailgun or MAILGUN_LIST_ADDRESS missing: newsletter signup is closed

// One email per alert key per hour per Cloudflare data centre, so an outage sends one email,
// not one per request.
export const ALERT_THROTTLE_SECONDS = 3600;

/**
 * Logs the problem and, in the background, emails the admin. Never throws. Without Mailgun
 * settings the log line is all there is (Workers Logs in the Pages dashboard).
 */
export function alertAdmin(env: Env, ctx: ExecutionContext, key: AlertKey, summary: string, detail?: unknown): void {
  console.error(`[alert:${key}] ${summary}`, detail ?? '');
  ctx.waitUntil(
    sendAlert(env, key, summary, detail).catch((err) => console.error('Alert email failed', err)),
  );
}

export async function sendAlert(env: Env, key: AlertKey, summary: string, detail?: unknown): Promise<void> {
  const config = mailgunConfig(env);
  if (!config) return;

  // The Cache API needs a URL on the site's own zone; the marker's presence means "sent recently".
  const cache = (globalThis as { caches?: CacheStorage }).caches?.default;
  const site = env.SITE_CANONICAL_URL || 'https://manacle.net';
  const marker = new Request(new URL(`/__alert-throttle/${key}`, site));
  if (await cache?.match(marker)) return;
  await cache?.put(marker, new Response('sent', { headers: { 'cache-control': `max-age=${ALERT_THROTTLE_SECONDS}` } }));

  const res = await sendMail(config, {
    to: env.ADMIN_ALERT_EMAIL || env.CONTACT_RECIPIENT_EMAIL || DEFAULT_CONTACT_RECIPIENT,
    subject: `[manacle.net alert] ${summary}`,
    text: [
      summary,
      '',
      `Alert: ${key}`,
      `Time: ${new Date().toISOString()}`,
      '',
      formatDetail(detail),
      '',
      '—',
      `Further "${key}" alerts are held for an hour. Logs: Cloudflare dashboard → Workers & Pages → manacle → Logs.`,
    ].join('\n'),
    tags: ['alert', key],
  });
  if (!res.ok) console.error(`Alert email ${res.status}: ${res.error}`);
}

function formatDetail(detail: unknown): string {
  if (detail instanceof Error) return detail.stack ?? `${detail.name}: ${detail.message}`;
  if (typeof detail === 'string') return detail;
  if (detail === undefined) return '';
  try {
    return JSON.stringify(detail, null, 2);
  } catch {
    return String(detail);
  }
}
