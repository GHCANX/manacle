// Cloudflare Turnstile (https://developers.cloudflare.com/turnstile/): the contact form's captcha.
// The widget hands the browser a single-use token; the worker checks it with siteverify before
// accepting the form.

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// Match `action` in public/app.js's turnstile.render() calls, so a token from one form can't be used on another.
export const TURNSTILE_ACTION = 'contact';
export const NEWSLETTER_ACTION = 'newsletter';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export type TurnstileResult = { ok: true } | { ok: false; reason: 'missing' | 'invalid' | 'unavailable' };

interface SiteverifyBody {
  success?: boolean;
  'error-codes'?: string[];
  hostname?: string;
  action?: string;
  metadata?: { result_with_testing_key?: boolean };
}

/**
 * Checks `token` with siteverify. A real token must also have been issued on `hostname` (the host the
 * form was posted to) for the contact widget's action. Cloudflare's test keys answer with
 * hostname "example.com" and no action, so their results are accepted on localhost only: a test
 * secret in production is a misconfiguration, not a pass.
 */
export async function verifyTurnstile(
  secret: string,
  token: unknown,
  remoteIp: string | null,
  hostname: string,
  fetcher: (req: Request) => Promise<Response> = fetch,
  action: string = TURNSTILE_ACTION,
): Promise<TurnstileResult> {
  if (typeof token !== 'string' || token === '' || token.length > 2048) return { ok: false, reason: 'missing' };
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);
  try {
    const res = await fetcher(new Request(SITEVERIFY_URL, { method: 'POST', body: form }));
    if (!res.ok) {
      console.error(`Turnstile siteverify ${res.status}`);
      return { ok: false, reason: 'unavailable' };
    }
    const body = (await res.json()) as SiteverifyBody;
    if (body.metadata?.result_with_testing_key) {
      if (LOCAL_HOSTS.has(hostname)) return body.success ? { ok: true } : { ok: false, reason: 'invalid' };
      console.error(`Turnstile misconfigured: a test secret key is set on ${hostname}`);
      return { ok: false, reason: 'unavailable' };
    }
    if (body.success) {
      if (body.hostname === hostname && body.action === action) return { ok: true };
      console.warn(`Turnstile token for ${body.hostname}/${body.action}, expected ${hostname}/${action}`);
      return { ok: false, reason: 'invalid' };
    }
    const codes = body['error-codes'] ?? [];
    // A bad secret is our misconfiguration, not the visitor's fault.
    if (codes.some((c) => c.includes('secret'))) {
      console.error(`Turnstile misconfigured: ${codes.join(', ')}`);
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: false, reason: 'invalid' };
  } catch (err) {
    console.error('Turnstile siteverify failed', err);
    return { ok: false, reason: 'unavailable' };
  }
}

/** Puts the public site key on the forms' widget containers, so it's configured in one place. */
export function injectSiteKey(html: Response, siteKey: string): Response {
  return new HTMLRewriter()
    .on('[data-turnstile]', { element: (el) => { el.setAttribute('data-sitekey', siteKey); } })
    .transform(html);
}
