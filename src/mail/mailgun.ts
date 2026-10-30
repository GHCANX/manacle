// Outbound email through the Mailgun HTTP API (https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages).
// Workers can't open SMTP connections, so this is a plain fetch with HTTP basic auth.

export interface MailgunConfig {
  apiKey: string;
  domain: string;
  from: string;
  // https://api.mailgun.net (US, default) or https://api.eu.mailgun.net (EU).
  apiBase?: string;
}

export interface OutboundMessage {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  tags?: string[];
}

export type SendResult = { ok: true; id: string } | { ok: false; status: number; error: string };

const DEFAULT_API_BASE = 'https://api.mailgun.net';

/** Mailgun settings from the environment, or null when outbound email isn't set up. */
export function mailgunConfig(env: {
  MAILGUN_API_KEY?: string;
  MAILGUN_DOMAIN?: string;
  MAILGUN_FROM?: string;
  MAILGUN_API_BASE?: string;
}): MailgunConfig | null {
  const { MAILGUN_API_KEY: apiKey, MAILGUN_DOMAIN: domain } = env;
  if (!apiKey || !domain) return null;
  if (domain.includes('://') || domain.includes('/')) {
    // A common mix-up: the API URL belongs in MAILGUN_API_BASE, not MAILGUN_DOMAIN.
    console.error(`MAILGUN_DOMAIN must be the sending domain (e.g. mg.manacle.net), not a URL: ${domain}`);
    return null;
  }
  return {
    apiKey,
    domain,
    from: env.MAILGUN_FROM || `MANACLE <noreply@${domain}>`,
    apiBase: env.MAILGUN_API_BASE || DEFAULT_API_BASE,
  };
}

/** Header values can't carry line breaks (they would start a new header). */
export function headerSafe(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function buildMailgunRequest(config: MailgunConfig, msg: OutboundMessage): Request {
  const form = new FormData();
  form.set('from', headerSafe(config.from));
  for (const to of [msg.to].flat()) form.append('to', headerSafe(to));
  form.set('subject', headerSafe(msg.subject));
  form.set('text', msg.text);
  if (msg.html) form.set('html', msg.html);
  if (msg.replyTo) form.set('h:Reply-To', headerSafe(msg.replyTo));
  for (const tag of msg.tags ?? []) form.append('o:tag', tag);

  const base = (config.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '');
  return new Request(`${base}/v3/${encodeURIComponent(config.domain)}/messages`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`api:${config.apiKey}`)}` },
    body: form,
  });
}

export async function sendMail(
  config: MailgunConfig,
  msg: OutboundMessage,
  fetcher: (req: Request) => Promise<Response> = fetch,
): Promise<SendResult> {
  const res = await fetcher(buildMailgunRequest(config, msg));
  const body = await res.text();
  if (!res.ok) return { ok: false, status: res.status, error: body.slice(0, 500) };
  let id = '';
  try {
    id = (JSON.parse(body) as { id?: string }).id ?? '';
  } catch {
    // A 2xx without JSON still means Mailgun queued it.
  }
  return { ok: true, id };
}
