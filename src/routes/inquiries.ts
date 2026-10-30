import type { Env } from '../env';
import { json } from '../http';
import { type Inquiry, validateInquiry } from '../inquiry';
import { mailgunConfig, type OutboundMessage, sendMail } from '../mail/mailgun';

// POST /api/inquiries  (JSON or form-encoded) -> stores a booking/press inquiry and emails it to
// CONTACT_RECIPIENT_EMAIL through Mailgun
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

  const inquiry = result.value;
  const { name, email, subject, message } = inquiry;
  await env.DB.prepare(
    `INSERT INTO inquiries (name, email, subject, message) VALUES (?, ?, ?, ?)`,
  )
    .bind(name, email, subject, message)
    .run();

  // The inquiry is already saved, so email in the background and never fail the request over it.
  const mailgun = mailgunConfig(env);
  if (mailgun && env.CONTACT_RECIPIENT_EMAIL) {
    ctx.waitUntil(
      sendMail(mailgun, inquiryNotification(inquiry, env.CONTACT_RECIPIENT_EMAIL))
        .then((r) => { if (!r.ok) console.error(`Mailgun ${r.status}: ${r.error}`); })
        .catch((err) => console.error('Mailgun request failed', err)),
    );
  }
  return json({ ok: true }, { status: 201 });
}

/** Email to the band for a new inquiry; replying goes straight to the sender. */
export function inquiryNotification(inquiry: Inquiry, to: string): OutboundMessage {
  const label = inquiry.subject[0].toUpperCase() + inquiry.subject.slice(1);
  return {
    to,
    subject: `[${label}] New inquiry from ${inquiry.name}`,
    // Quoted so commas etc. in the name can't split it into several addresses.
    replyTo: `"${inquiry.name.replace(/["\\]/g, '')}" <${inquiry.email}>`,
    text: `${inquiry.message}\n\n—\nFrom: ${inquiry.name} <${inquiry.email}>\nType: ${label}\nSent from the manacle.net contact form.`,
    tags: ['inquiry', inquiry.subject],
  };
}
