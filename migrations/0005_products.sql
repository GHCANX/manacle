-- Migration number: 0005  Shop catalogue (Bandcamp is the store; this table only lists what to show)
-- bandcamp_url: the item's page on Bandcamp, where the purchase happens (/album/…, /track/… or /merch/…).
-- bandcamp_item_type / bandcamp_item_id: set for music, so the shop can show Bandcamp's player as a preview.
-- price_label: optional display text ("CA$10", "Name your price"). Bandcamp's price is the one charged.
CREATE TABLE IF NOT EXISTS products (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  title              TEXT    NOT NULL,
  category           TEXT    NOT NULL CHECK (category IN ('Music', 'Apparel', 'Accessories')),
  format             TEXT    NOT NULL,              -- 'EP', 'LP', 'Shirt', 'Patch', …
  description        TEXT,
  image_url          TEXT,
  bandcamp_url       TEXT    NOT NULL CHECK (bandcamp_url LIKE 'https://%.bandcamp.com/%'),
  bandcamp_item_type TEXT    CHECK (bandcamp_item_type IN ('album', 'track')),
  bandcamp_item_id   INTEGER,
  price_label        TEXT,
  sold_out           INTEGER NOT NULL DEFAULT 0,
  sort_order         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_products_order ON products (sort_order, id);
