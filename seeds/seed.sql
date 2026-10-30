-- Seed data. Releases/tracks are the real catalog (Bandcamp); shows are sample dates.
-- Local/dev seed data. Idempotent: wipes and re-inserts catalog + shows (inquiries untouched).
-- Run: npm run db:seed:local   (wrangler d1 execute DB --local --file=./seeds/seed.sql)

DELETE FROM tracks;
DELETE FROM releases;
DELETE FROM shows;

INSERT INTO shows (date, venue, city, country, ticket_url, rsvp_url, status) VALUES
  ('2026-11-14', 'Hard Luck Bar',         'Toronto, ON',       'Canada',         'https://ticketweb.ca',               'https://facebook.com/events/12345678',      'upcoming'),
  ('2026-11-28', 'Reggies Rock Club',     'Chicago, IL',       'USA',            'https://reggieslive.com',            'https://facebook.com/events/12345679',      'upcoming'),
  ('2026-12-05', 'Saint Vitus Bar',       'Brooklyn, NY',      'USA',            'https://dice.fm',                    'https://facebook.com/events/12345680',      'selling_fast'),
  ('2027-04-18', 'Keep It True Festival', 'Lauda-Königshofen', 'Germany',        'https://keep-it-true.de',            'https://facebook.com/events/keepittrue2027', 'confirmed'),
  ('2027-05-02', 'The Underworld',        'London',            'United Kingdom', 'https://theunderworldcamden.co.uk', NULL,                                         'upcoming');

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

-- Shop: music links to the album page (Bandcamp's player is shown as a preview); merch links to Bandcamp's
-- merch page until each item's own /merch/<slug> URL is filled in.
DELETE FROM products;
INSERT INTO products (title, category, format, description, image_url, bandcamp_url, bandcamp_item_type, bandcamp_item_id, sort_order) VALUES
  ('Demonstration of Force', 'Music',       'EP',    'The 2026 EP. Three tracks of traditional heavy metal.',  '/images/demonstration-of-force.webp', 'https://manacleheavymetal.bandcamp.com/album/demonstration-of-force', 'album', 3896481451, 1),
  ('No Fear to Persevere',   'Music',       'LP',    'Debut full-length, released 2018 on No Remorse Records.', '/images/no-fear-to-persevere.webp',   'https://manacleheavymetal.bandcamp.com/album/no-fear-to-persevere-2', 'album', 1859837064, 2),
  ('Logo T-Shirt',           'Apparel',     'Shirt', 'Classic Manacle logo shirt.',                             '/images/logo.webp',                   'https://manacleheavymetal.bandcamp.com/merch',                        NULL,    NULL,       3),
  ('Logo Patch',             'Accessories', 'Patch', 'Woven logo patch for the battle vest.',                   '/images/logo.webp',                   'https://manacleheavymetal.bandcamp.com/merch',                        NULL,    NULL,       4);
