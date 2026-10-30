import PostalMime, { type Address } from 'postal-mime';

// Inbound email parsed into the row stored in D1 `inbound_emails` (migration 0006).
export interface InboundEmail {
  envelopeFrom: string;
  envelopeTo: string;
  fromName: string | null;
  fromAddress: string | null;
  subject: string | null;
  messageId: string | null;
  inReplyTo: string | null;
  text: string | null;
  html: string | null;
  attachmentCount: number;
  rawSize: number;
}

// D1 rows max out at 2 MB; bodies longer than this are cut (the forwarded copy stays complete).
export const MAX_BODY_CHARS = 200_000;

const clip = (s: string | undefined) => (s === undefined ? null : s.slice(0, MAX_BODY_CHARS));

function mailbox(address: Address | undefined): { name: string | null; address: string | null } {
  if (!address) return { name: null, address: null };
  // A group ("undisclosed-recipients: a@x, b@y;") — take its first member.
  const box = address.group ? address.group[0] : address;
  return { name: box?.name || null, address: box?.address || null };
}

export async function parseInbound(
  raw: ArrayBuffer | Uint8Array | string,
  envelope: { from: string; to: string; rawSize: number },
): Promise<InboundEmail> {
  const email = await PostalMime.parse(raw);
  const from = mailbox(email.from);
  return {
    envelopeFrom: envelope.from,
    envelopeTo: envelope.to,
    fromName: from.name,
    fromAddress: from.address,
    subject: email.subject ?? null,
    messageId: email.messageId ?? null,
    inReplyTo: email.inReplyTo ?? null,
    text: clip(email.text),
    html: clip(email.html),
    attachmentCount: email.attachments.length,
    rawSize: envelope.rawSize,
  };
}

export async function storeInbound(db: D1Database, m: InboundEmail): Promise<void> {
  await db
    .prepare(
      `INSERT INTO inbound_emails
         (envelope_from, envelope_to, from_name, from_address, subject, message_id, in_reply_to,
          text_body, html_body, attachment_count, raw_size)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      m.envelopeFrom, m.envelopeTo, m.fromName, m.fromAddress, m.subject, m.messageId, m.inReplyTo,
      m.text, m.html, m.attachmentCount, m.rawSize,
    )
    .run();
}
