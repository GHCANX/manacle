import { alertAdmin } from '../alerts';
import type { Env } from '../env';
import { json } from '../http';
import { type Inquiry, validateInquiry } from '../inquiry';
import { type MailgunConfig, mailgunConfig, type OutboundMessage, sendMail } from '../mail/mailgun';
import { DEFAULT_CONTACT_RECIPIENT } from '../mail/recipients';
import { verifyTurnstile } from '../turnstile';

const UNAVAILABLE = 'Verification is unavailable right now. Please try again later.';

// POST /api/inquiries  (JSON or form-encoded) -> checks the Turnstile token, stores a booking/press
// inquiry, emails it to the band (CONTACT_RECIPIENT_EMAIL) and sends the sender a confirmation, both
// through Mailgun
export async function postInquiry(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const type = request.headers.get('content-type') ?? '';
  let input: Record<string, unknown>;
  try {
    input = type.includes('application/json')
      ? await request.json()
      : Object.fromEntries(await request.formData());
  } catch {
    return json({ error: 'Invalid request body.' }, { status: 400 });
  }

  // Honeypot: bots fill hidden fields; pretend success and drop it.
  if (typeof input.website === 'string' && input.website !== '') {
    return json({ ok: true }, { status: 202 });
  }

  const result = validateInquiry(input);
  if (!result.ok) return json({ errors: result.errors }, { status: 422 });

  // Checked after validation so a typo doesn't use up the visitor's single-use token.
  // Fails closed: without the secret the form would email anyone a confirmation unchecked.
  if (!env.TURNSTILE_SECRET_KEY) {
    alertAdmin(env, ctx, 'turnstile-no-secret', 'Contact form closed: TURNSTILE_SECRET_KEY is not set',
      'Set TURNSTILE_SECRET_KEY (Secret) on the Pages project. Until then every submission gets a 503.');
    return json({ error: UNAVAILABLE }, { status: 503 });
  }
  const captcha = await verifyTurnstile(
    env.TURNSTILE_SECRET_KEY,
    input['cf-turnstile-response'],
    request.headers.get('cf-connecting-ip'),
    new URL(request.url).hostname,
  );
  if (!captcha.ok) {
    if (captcha.reason === 'unavailable') {
      alertAdmin(env, ctx, 'turnstile-unavailable', 'Contact form: Turnstile verification unavailable',
        'siteverify was unreachable or rejected the secret key (or a test key is set in production). ' +
        'Visitors get a 503 and nothing is stored. See the logs for the exact error.');
    }
    return captcha.reason === 'unavailable'
      ? json({ error: UNAVAILABLE }, { status: 503 })
      : json({ errors: { captcha: 'Please complete the verification and try again.' } }, { status: 403 });
  }

  const inquiry = result.value;
  const { name, email, subject, message } = inquiry;
  await env.DB.prepare(
    `INSERT INTO inquiries (name, email, subject, message) VALUES (?, ?, ?, ?)`,
  )
    .bind(name, email, subject, message)
    .run();

  // The inquiry is already saved, so email in the background and never fail the request over it.
  const mailgun = mailgunConfig(env);
  if (mailgun) {
    ctx.waitUntil(
      sendInquiryEmails(mailgun, inquiry, env.CONTACT_RECIPIENT_EMAIL || DEFAULT_CONTACT_RECIPIENT).then((sent) => {
        if (!sent) {
          // Quoted in full so it isn't missed; it's also in D1 (inquiries table).
          alertAdmin(env, ctx, 'inquiry-notification-failed', `Inquiry from ${name} was not emailed to the band`,
            `It is saved in D1 (inquiries). Mailgun refused or couldn't be reached; see the logs.\n\n` +
            inquiryNotification(inquiry, '').text);
        }
      }),
    );
  }
  return json({ ok: true }, { status: 201 });
}

/**
 * Sends the band notification and the sender's confirmation independently: one failing (or throwing)
 * never stops the other. Failures are logged, never thrown. Resolves to whether the band's
 * notification was accepted by Mailgun.
 */
export async function sendInquiryEmails(
  config: MailgunConfig,
  inquiry: Inquiry,
  recipient: string,
  fetcher?: (req: Request) => Promise<Response>,
): Promise<boolean> {
  const jobs = [
    ['notification', inquiryNotification(inquiry, recipient)],
    ['confirmation', inquiryConfirmation(inquiry, recipient)],
  ] as const;
  const results = await Promise.allSettled(jobs.map(([, msg]) => sendMail(config, msg, fetcher)));
  results.forEach((r, i) => {
    const label = jobs[i][0];
    if (r.status === 'rejected') console.error(`Mailgun ${label} request failed`, r.reason);
    else if (!r.value.ok) console.error(`Mailgun ${label} ${r.value.status}: ${r.value.error}`);
  });
  return results[0].status === 'fulfilled' && results[0].value.ok;
}

function subjectLabel(inquiry: Inquiry): string {
  return inquiry.subject[0].toUpperCase() + inquiry.subject.slice(1);
}

/** Email to the band for a new inquiry; replying goes straight to the sender. */
export function inquiryNotification(inquiry: Inquiry, to: string): OutboundMessage {
  const label = subjectLabel(inquiry);
  return {
    to,
    subject: `[${label}] New inquiry from ${inquiry.name}`,
    // Quoted so commas etc. in the name can't split it into several addresses.
    replyTo: `"${inquiry.name.replace(/["\\]/g, '')}" <${inquiry.email}>`,
    text: [
      `Name: ${inquiry.name}`,
      `Email: ${inquiry.email}`,
      `Subject: ${label}`,
      '',
      'Message:',
      inquiry.message,
      '',
      '—',
      'Sent from the manacle.net contact form.',
    ].join('\n'),
    tags: ['inquiry', inquiry.subject],
  };
}

/** Auto-reply to the sender confirming we got their inquiry; replying reaches the band. */
export function inquiryConfirmation(inquiry: Inquiry, replyTo: string): OutboundMessage {
  return {
    to: inquiry.email,
    subject: 'Confirmation: We received your message',
    replyTo,
    text: [
      `Hi ${inquiry.name},`,
      '',
      'Thanks for reaching out to MANACLE. We received your message and will get back to you as soon as possible.',
      '',
      'Here is a copy of what you sent:',
      '',
      `Subject: ${subjectLabel(inquiry)}`,
      'Message:',
      inquiry.message.replace(/^/gm, '> '),
      '',
      '— MANACLE',
      'https://manacle.net',
    ].join('\n'),
    tags: ['inquiry-confirmation', inquiry.subject],
  };
}
