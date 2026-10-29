-- Migration number: 0002  Bandcamp embed ids for releases
-- bandcamp_item_type: 'album' or 'track'; bandcamp_item_id: numeric id from Bandcamp's Share/Embed dialog.
ALTER TABLE releases ADD COLUMN bandcamp_item_type TEXT CHECK (bandcamp_item_type IN ('album', 'track'));
ALTER TABLE releases ADD COLUMN bandcamp_item_id INTEGER;
