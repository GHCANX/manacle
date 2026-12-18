import { alertAdmin } from '../alerts';
import type { Env } from '../env';
import { json } from '../http';
import { mailgunConfig } from '../mail/mailgun';
import { addListMember, normalizeEmail } from '../newsletter';
import { NEWSLETTER_ACTION, verifyTurnstile } from '../turnstile';

const UNAVAILABLE = 'Signup is unavailable right now. Please try again later.';

// POST /api/subscribe {email, cf-turnstile-response, website} -> adds the address to the Mailgun
// mailing list (MAILGUN_LIST_ADDRESS), single opt-in. Answers the same whether or not the address was
// already on the list. Unsubscribing is Mailgun's link in every newsletter.
export async function postSubscribe(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let input: Record<string, unknown>;
  try {
    input = (request.headers.get('content-type') ?? '').includes('application/json')
      ? await request.json()
      : Object.fromEntries(await request.formData());
  } catch {
    return json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (typeof input.website === 'string' && input.website !== '') return json({ ok: true }, { status: 202 });

  const email = normalizeEmail(input.email);
  if (!email) return json({ errors: { email: 'Please enter a valid email address.' } }, { status: 422 });

  const mg = mailgunConfig(env);
  const list = env.MAILGUN_LIST_ADDRESS?.trim();
  if (!mg || !list) {
    alertAdmin(env, ctx, 'newsletter-not-configured', 'Newsletter signup closed: Mailgun or MAILGUN_LIST_ADDRESS is not set');
    return json({ error: UNAVAILABLE }, { status: 503 });
  }
  if (!env.TURNSTILE_SECRET_KEY) {
    alertAdmin(env, ctx, 'turnstile-no-secret', 'Newsletter signup closed: TURNSTILE_SECRET_KEY is not set');
    return json({ error: UNAVAILABLE }, { status: 503 });
  }
  const captcha = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, input['cf-turnstile-response'],
    request.headers.get('cf-connecting-ip'), new URL(request.url).hostname, fetch, NEWSLETTER_ACTION);
  if (!captcha.ok) {
    if (captcha.reason === 'unavailable') {
      alertAdmin(env, ctx, 'turnstile-unavailable', 'Newsletter signup: Turnstile verification unavailable');
      return json({ error: UNAVAILABLE }, { status: 503 });
    }
    return json({ errors: { captcha: 'Please complete the verification and try again.' } }, { status: 403 });
  }

  try {
    await addListMember(mg, list, email);
  } catch (err) {
    alertAdmin(env, ctx, 'api-error', 'Newsletter signup: Mailgun refused to add a list member', err);
    return json({ error: UNAVAILABLE }, { status: 503 });
  }
  return json({ ok: true }, { status: 201 });
}
