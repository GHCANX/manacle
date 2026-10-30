-- Migration number: 0006  Inbound email received through Cloudflare Email Routing (src/email.ts)

CREATE TABLE IF NOT EXISTS inbound_emails (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  envelope_from    TEXT    NOT NULL,   -- SMTP MAIL FROM
  envelope_to      TEXT    NOT NULL,   -- SMTP RCPT TO (which of our addresses it was sent to)
  from_name        TEXT,
  from_address     TEXT,               -- From: header
  subject          TEXT,
  message_id       TEXT,
  in_reply_to      TEXT,
  text_body        TEXT,
  html_body        TEXT,
  attachment_count INTEGER NOT NULL DEFAULT 0,
  raw_size         INTEGER NOT NULL,
  status           TEXT    NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new', 'read', 'replied', 'archived', 'spam'))
);
CREATE INDEX IF NOT EXISTS idx_inbound_emails_status ON inbound_emails (status, received_at);
