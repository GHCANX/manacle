-- Migration number: 0004  Band updates feed
CREATE TABLE IF NOT EXISTS posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  published_at TEXT NOT NULL,              -- ISO date, e.g. '2026-10-29'
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  link_url     TEXT,
  link_label   TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_posts_published ON posts (published_at DESC);
