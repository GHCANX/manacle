import type { Env } from '../env';
import { json } from '../http';

// GET /api/shows            -> upcoming shows
// GET /api/shows?all=1      -> every show, including past
export async function getShows(request: Request, env: Env): Promise<Response> {
  const all = new URL(request.url).searchParams.has('all');
  const sql = all
    ? `SELECT * FROM shows ORDER BY date`
    : `SELECT * FROM shows WHERE date >= date('now') AND status != 'cancelled' ORDER BY date`;
  const { results } = await env.DB.prepare(sql).all();
  return json(results, { headers: { 'cache-control': 'public, max-age=300' } });
}
