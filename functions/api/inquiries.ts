import type { Env } from '../../src/env';
import { json } from '../../src/http';
import { validateInquiry } from '../../src/inquiry';

// POST /api/inquiries  (JSON or form-encoded) -> stores a booking/press inquiry
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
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

  const { name, email, subject, message } = result.value;
  await env.DB.prepare(
    `INSERT INTO inquiries (name, email, subject, message) VALUES (?, ?, ?, ?)`,
  )
    .bind(name, email, subject, message)
    .run();

  // Hook for email notification to env.CONTACT_RECIPIENT_EMAIL (e.g. Cloudflare Email
  // Routing `send_email` binding or a transactional email API) goes here.
  return json({ ok: true }, { status: 201 });
};
