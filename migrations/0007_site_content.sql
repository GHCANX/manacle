-- Migration number: 0007  Site content edited from /admin: About text, gallery photos and albums, press kit.
-- (Shop descriptions are edited in the existing products table.)

-- One JSON value per key: 'about' {description, lineup: [{name, role}], photo_url, photo_alt},
-- 'press_kit' {url, name, size, uploaded_at}. A missing key means the built-in copy is used.
CREATE TABLE IF NOT EXISTS site_content (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by  TEXT
);

-- Gallery albums ("2026", "Live", …) group the photos; the public sidebar filters by album.
CREATE TABLE IF NOT EXISTS gallery_albums (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- url: /media/gallery/<uuid>.<ext> for uploads (R2 MEDIA), or a built-in /images/… file.
CREATE TABLE IF NOT EXISTS gallery_photos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  album_id    INTEGER NOT NULL REFERENCES gallery_albums (id) ON DELETE CASCADE,
  url         TEXT    NOT NULL,
  caption     TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_gallery_photos_album ON gallery_photos (album_id, id);

-- The gallery as it was before the admin could edit it.
INSERT OR IGNORE INTO gallery_albums (name) VALUES ('2026'), ('2018'), ('Logos');
INSERT INTO gallery_photos (album_id, url, caption)
SELECT a.id, p.url, p.caption FROM (
  SELECT '2026' AS album, '/images/demonstration-of-force.webp' AS url, 'Demonstration of Force (2026), cover art' AS caption, 1 AS n
  UNION ALL SELECT '2018', '/images/no-fear-to-persevere.webp', 'No Fear to Persevere (2018), cover art', 2
  UNION ALL SELECT 'Logos', '/images/logo.webp', 'Manacle logo', 3
) p JOIN gallery_albums a ON a.name = p.album
WHERE NOT EXISTS (SELECT 1 FROM gallery_photos)
ORDER BY p.n;
