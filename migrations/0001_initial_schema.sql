-- Migration number: 0001  Initial Manacle schema

CREATE TABLE IF NOT EXISTS shows (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT    NOT NULL,                 -- ISO-8601 (YYYY-MM-DD)
  venue       TEXT    NOT NULL,
  city        TEXT    NOT NULL,
  country     TEXT    NOT NULL,
  ticket_url  TEXT,
  rsvp_url    TEXT,
  status      TEXT    NOT NULL DEFAULT 'upcoming'
              CHECK (status IN ('upcoming', 'selling_fast', 'sold_out', 'confirmed', 'cancelled'))
);
CREATE INDEX IF NOT EXISTS idx_shows_date ON shows (date);

CREATE TABLE IF NOT EXISTS releases (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT    NOT NULL,
  release_year  INTEGER NOT NULL,
  cover_art_url TEXT,
  bandcamp_url  TEXT,
  spotify_url   TEXT
);

CREATE TABLE IF NOT EXISTS tracks (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  release_id       INTEGER NOT NULL REFERENCES releases (id) ON DELETE CASCADE,
  track_number     INTEGER NOT NULL,
  title            TEXT    NOT NULL,
  duration_seconds INTEGER,
  UNIQUE (release_id, track_number)
);

CREATE TABLE IF NOT EXISTS inquiries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  subject    TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  status     TEXT    NOT NULL DEFAULT 'new'
             CHECK (status IN ('new', 'read', 'replied', 'archived', 'spam'))
);
CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries (status, created_at);
