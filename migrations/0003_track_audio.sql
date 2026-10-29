-- Migration number: 0003  Playable audio per track
-- audio_url: '/audio/<key>' for files in the AUDIO R2 bucket, or any absolute https URL.
ALTER TABLE tracks ADD COLUMN audio_url TEXT;
