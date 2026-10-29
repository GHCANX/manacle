import type { Env } from '../env';
import { json } from '../http';

// GET /api/posts -> band updates, newest first
export async function getPosts(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT id, published_at, title, body, link_url, link_label FROM posts ORDER BY published_at DESC, id DESC LIMIT 50`,
  ).all();
  return json(results, { headers: { 'cache-control': 'public, max-age=300' } });
}
