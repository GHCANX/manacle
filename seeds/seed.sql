-- Seed data. Releases/tracks are the real catalog (Bandcamp); shows are sample dates for local dev only:
-- don't load them into production (the README's production command loads products only).
-- Local/dev seed data. Idempotent: wipes and re-inserts catalog + shows (inquiries untouched).
-- Run: npm run db:seed:local   (wrangler d1 execute DB --local --file=./seeds/seed.sql)

DELETE FROM tracks;
DELETE FROM releases;
DELETE FROM shows;

INSERT INTO shows (date, venue, city, country, ticket_url, rsvp_url, status) VALUES
  ('2026-11-14', 'Hard Luck Bar',         'Toronto, ON',       'Canada',         'https://ticketweb.ca',              NULL, 'upcoming'),
  ('2026-11-28', 'Reggies Rock Club',     'Chicago, IL',       'USA',            'https://reggieslive.com',           NULL, 'upcoming'),
  ('2026-12-05', 'Saint Vitus Bar',       'Brooklyn, NY',      'USA',            'https://dice.fm',                   NULL, 'selling_fast'),
  ('2027-04-18', 'Keep It True Festival', 'Lauda-Königshofen', 'Germany',        'https://keep-it-true.de',           NULL, 'confirmed'),
  ('2027-05-02', 'The Underworld',        'London',            'United Kingdom', 'https://theunderworldcamden.co.uk', NULL, 'upcoming');

INSERT INTO releases (id, title, release_year, cover_art_url, bandcamp_url, spotify_url, bandcamp_item_type, bandcamp_item_id) VALUES
  (1, 'Demonstration of Force', 2026, '/images/demonstration-of-force.webp', 'https://manacleheavymetal.bandcamp.com/album/demonstration-of-force', NULL, 'album', 3896481451),
  (2, 'No Fear to Persevere',   2018, '/images/no-fear-to-persevere.webp',   'https://manacleheavymetal.bandcamp.com/album/no-fear-to-persevere-2', NULL, 'album', 1859837064);

INSERT INTO tracks (release_id, track_number, title, duration_seconds) VALUES
  (1, 1, 'No Fear to Persevere', 244),
  (1, 2, 'Power',                259),
  (1, 3, 'Live (In the Moment)', 203),
  (2, 1, 'Fight for Your Life',  292),
  (2, 2, 'Tears of Wrath',       262),
  (2, 3, 'Journey''s End',       391),
  (2, 4, 'Live Fast, Die Fast',  243),
  (2, 5, 'Witches Hallow',       283),
  (2, 6, 'Stand Tall',           264);

-- Shop: what's for sale on Bandcamp (music is digital, name your price; plus merch). Purchases happen on each item's Bandcamp page.
DELETE FROM products;
INSERT INTO products (title, category, format, description, image_url, bandcamp_url, bandcamp_item_type, bandcamp_item_id, price_label, sort_order) VALUES
  ('Demonstration of Force', 'Music', 'Digital EP',     'The 2026 EP. Three tracks, as MP3, FLAC and more.',                                           '/images/shop/demonstration-of-force.webp', 'https://manacleheavymetal.bandcamp.com/album/demonstration-of-force', 'album', 3896481451, 'Name your price', 1),
  ('Live (In the Moment)',   'Music', 'Digital single', 'The 2025 single, as MP3, FLAC and more.',                                                     '/images/shop/live-in-the-moment.webp',     'https://manacleheavymetal.bandcamp.com/track/live-in-the-moment',     'track', 1494439740, 'Name your price', 2),
  ('No Fear to Persevere',   'Music', 'Digital LP',     'Debut full-length, released 2018 on No Remorse Records. Six tracks, as MP3, FLAC and more.', '/images/shop/no-fear-to-persevere.webp',   'https://manacleheavymetal.bandcamp.com/album/no-fear-to-persevere-2', 'album', 1859837064, 'Name your price', 3),
  ('Demonstration of Force Shirt', 'Apparel', 'Shirt', 'Black T-shirt, white print, Gildan Heavy Cotton (100% cotton). Artwork by Florence Sofia, design by Brett Hexx, printed by Chippewar.', '/images/shop/demonstration-of-force-shirt.webp', 'https://manacleheavymetal.bandcamp.com/merch/demonstration-of-force-design', NULL, NULL, 'CA$20', 4);
