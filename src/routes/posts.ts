import { alertAdmin } from '../alerts';
import type { Env } from '../env';
import { json } from '../http';

// GET /api/posts -> band updates, newest first
export async function getPosts(env: Env, ctx: ExecutionContext): Promise<Response> {
  let results: unknown[] = [];
  try {
    ({ results } = await env.DB.prepare(
      `SELECT id, published_at, title, body, link_url, link_label FROM posts ORDER BY published_at DESC, id DESC LIMIT 50`,
    ).all());
  } catch (err) {
    // Before migration 0004 is applied the table doesn't exist; serve an empty feed instead of a 503.
    if (!String(err).includes('no such table')) throw err;
    alertAdmin(env, ctx, 'migration-missing', 'D1 migration 0004 has not been applied',
      'Run: npx wrangler d1 migrations apply DB --remote');
  }
  return json(results, { headers: { 'cache-control': 'public, max-age=300' } });
}
