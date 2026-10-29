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

INSERT INTO releases (id, title, release_year, cover_art_url, bandcamp_url, spotify_url) VALUES
  (1, 'No Fear to Persevere', 2018, NULL, 'https://manaclemetal.bandcamp.com/album/no-fear-to-persevere', 'https://open.spotify.com/album/manacle-no-fear'),
  (2, 'Blade of the Night',   2023, NULL, 'https://manaclemetal.bandcamp.com/album/blade-of-the-night',   'https://open.spotify.com/album/manacle-blade'),
  (3, 'Manacle (Demo)',       2015, NULL, 'https://manaclemetal.bandcamp.com/album/demo-2015',            NULL);

INSERT INTO tracks (release_id, track_number, title, duration_seconds) VALUES
  (1, 1, 'Fight for Your Life', 255),
  (1, 2, 'Tear the Walls Down', 228),
  (1, 3, 'Live Fast, Die Free', 242),
  (1, 4, 'Stand Tall',          312),
  (1, 5, 'Witches Hollow',      270),
  (1, 6, 'Journey''s End',      364),
  (2, 1, 'Nightstalker',        235),
  (2, 2, 'Steel Chains',        261),
  (2, 3, 'Over the Abyss',      304),
  (3, 1, 'Heavy Metal Victory', 210),
  (3, 2, 'Speed Assault',       225);
