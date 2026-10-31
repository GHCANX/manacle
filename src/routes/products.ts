import { alertAdmin } from '../alerts';
import type { Env } from '../env';
import { json } from '../http';

// GET /api/products -> shop catalogue in display order. Purchases happen on Bandcamp (bandcamp_url).
export async function getProducts(env: Env, ctx: ExecutionContext): Promise<Response> {
  let results: unknown[] = [];
  try {
    ({ results } = await env.DB.prepare(
      `SELECT id, title, category, format, description, image_url, bandcamp_url,
              bandcamp_item_type, bandcamp_item_id, price_label, sold_out
       FROM products ORDER BY sort_order, id`,
    ).all());
  } catch (err) {
    // Before migration 0005 is applied the table doesn't exist; the client falls back to its built-in list.
    if (!String(err).includes('no such table')) throw err;
    alertAdmin(env, ctx, 'migration-missing', 'D1 migration 0005 has not been applied',
      'Run: npx wrangler d1 migrations apply DB --remote');
  }
  return json(results, { headers: { 'cache-control': 'public, max-age=300' } });
}
