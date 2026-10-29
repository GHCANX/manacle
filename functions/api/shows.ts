import type { Env } from '../../src/env';
import { json } from '../../src/http';

// GET /api/shows            -> upcoming shows
// GET /api/shows?all=1      -> every show, including past
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const all = new URL(request.url).searchParams.has('all');
  const sql = all
    ? `SELECT * FROM shows ORDER BY date`
    : `SELECT * FROM shows WHERE date >= date('now') AND status != 'cancelled' ORDER BY date`;
  const { results } = await env.DB.prepare(sql).all();
  return json(results, { headers: { 'cache-control': 'public, max-age=300' } });
};
