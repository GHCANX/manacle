// Cloudflare Turnstile (https://developers.cloudflare.com/turnstile/): the contact form's captcha.
// The widget hands the browser a single-use token; the worker checks it with siteverify before
// accepting the form.

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type TurnstileResult = { ok: true } | { ok: false; reason: 'missing' | 'invalid' | 'unavailable' };

export async function verifyTurnstile(
  secret: string,
  token: unknown,
  remoteIp: string | null,
  fetcher: (req: Request) => Promise<Response> = fetch,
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
    const body = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (body.success) return { ok: true };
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

/** Puts the public site key on the form's widget container, so it's configured in one place. */
export function injectSiteKey(html: Response, siteKey: string): Response {
  return new HTMLRewriter()
    .on('#turnstile', { element: (el) => { el.setAttribute('data-sitekey', siteKey); } })
    .transform(html);
}
