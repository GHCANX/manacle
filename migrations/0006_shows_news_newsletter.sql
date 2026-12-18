-- Migration number: 0006  Show pages, admin confirmations, newsletter log
-- Show pages (/shows/<slug>): everything the detail page lists. Images are site paths (/images/shows/…)
-- or https URLs. `bands` is one band per line, in running order.
ALTER TABLE shows ADD COLUMN slug TEXT;
ALTER TABLE shows ADD COLUMN title TEXT;            -- optional event name, e.g. 'Winter Warlords'
ALTER TABLE shows ADD COLUMN address TEXT;          -- street address, used for the Google Maps link
ALTER TABLE shows ADD COLUMN doors TEXT;            -- e.g. '7:00 PM'
ALTER TABLE shows ADD COLUMN price TEXT;            -- e.g. '$15 advance / $20 door'
ALTER TABLE shows ADD COLUMN description TEXT;
ALTER TABLE shows ADD COLUMN bands TEXT;
ALTER TABLE shows ADD COLUMN flyer_url TEXT;
ALTER TABLE shows ADD COLUMN venue_image_url TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_shows_slug ON shows (slug);

-- Admin confirmation codes: every post or newsletter send from /admin waits here until the code
-- emailed to the admin address is typed in. The code itself is stored only as a hash.
CREATE TABLE IF NOT EXISTS admin_confirmations (
  id          TEXT    PRIMARY KEY,
  code_hash   TEXT    NOT NULL,
  action      TEXT    NOT NULL,
  payload     TEXT    NOT NULL,             -- JSON of what will be done once confirmed
  email       TEXT    NOT NULL,             -- who asked (from Cloudflare Access)
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_confirmations_created ON admin_confirmations (created_at);

-- Newsletters sent from /admin (the subscribers themselves live in the Mailgun mailing list).
-- A send is spread over several days: each day at most NEWSLETTER_DAILY_LIMIT (default 50) emails go
-- out, so the rest of the Mailgun quota stays free for the contact form and admin codes.
CREATE TABLE IF NOT EXISTS newsletters (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  template     TEXT    NOT NULL,
  subject      TEXT    NOT NULL,
  list         TEXT    NOT NULL,
  sent_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),  -- when the send was started
  sent_by      TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'cancelled')),
  total        INTEGER NOT NULL DEFAULT 0,
  sent_count   INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT
);

-- One row per address a newsletter goes to, taken from the mailing list when the send starts.
CREATE TABLE IF NOT EXISTS newsletter_recipients (
  newsletter_id INTEGER NOT NULL REFERENCES newsletters (id) ON DELETE CASCADE,
  address       TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  sent_on       TEXT,                       -- Toronto calendar day (YYYY-MM-DD) it went out
  mailgun_id    TEXT,
  PRIMARY KEY (newsletter_id, address)
);
CREATE INDEX IF NOT EXISTS idx_newsletter_recipients_day ON newsletter_recipients (sent_on);

-- The news entry the site used to show from its built-in list, so the feed looks the same.
INSERT INTO posts (published_at, title, body, link_url, link_label)
SELECT '2026', 'Demonstration of Force out now', 'Our new EP is streaming and available on Bandcamp.',
       'https://manacleheavymetal.bandcamp.com/album/demonstration-of-force', 'Listen on Bandcamp'
WHERE NOT EXISTS (SELECT 1 FROM posts);
