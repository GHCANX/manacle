import type { Env } from '../../src/env';
import { json } from '../../src/http';

interface ReleaseRow {
  id: number;
  title: string;
  release_year: number;
  cover_art_url: string | null;
  bandcamp_url: string | null;
  spotify_url: string | null;
}
interface TrackRow {
  id: number;
  release_id: number;
  track_number: number;
  title: string;
  duration_seconds: number | null;
}

// GET /api/releases -> releases (newest first), each with its tracklist
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const [releases, tracks] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM releases ORDER BY release_year DESC, id DESC`),
    env.DB.prepare(`SELECT * FROM tracks ORDER BY release_id, track_number`),
  ]);
  const byRelease = new Map<number, TrackRow[]>();
  for (const t of tracks.results as unknown as TrackRow[]) {
    byRelease.set(t.release_id, [...(byRelease.get(t.release_id) ?? []), t]);
  }
  const body = (releases.results as unknown as ReleaseRow[]).map((r) => ({
    ...r,
    tracks: byRelease.get(r.id) ?? [],
  }));
  return json(body, { headers: { 'cache-control': 'public, max-age=3600' } });
};
