import type { Env } from '../env';
import { json } from '../http';

export const SHOW_STATUSES = ['upcoming', 'selling_fast', 'sold_out', 'confirmed', 'cancelled'] as const;

export interface Show {
  id: number;
  slug: string | null;
  date: string;
  title: string | null;
  venue: string;
  city: string;
  country: string;
  address: string | null;
  doors: string | null;
  price: string | null;
  ticket_url: string | null;
  status: (typeof SHOW_STATUSES)[number];
  description: string | null;
  bands: string | null;
  flyer_url: string | null;
  venue_image_url: string | null;
}

const COLUMNS = `id, slug, date, title, venue, city, country, address, doors, price, ticket_url, status,
  description, bands, flyer_url, venue_image_url`;

/** URL slug for a show: its date and venue, e.g. 2027-03-14-the-rivoli; "tba" stands in for a missing date. */
export function showSlug(date: string, venue: string): string {
  const v = venue.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${date || 'tba'}-${v || 'show'}`.slice(0, 120);
}

export const isSlug = (s: string): boolean => /^(\d{4}-\d{2}-\d{2}|tba)-[a-z0-9-]{1,110}$/.test(s);

// GET /api/shows            -> upcoming shows (from today, not cancelled), soonest first; shows without
//                              a date (date = '') count as upcoming and come last
// GET /api/shows?all=1      -> every show, including past
export async function getShows(request: Request, env: Env): Promise<Response> {
  const all = new URL(request.url).searchParams.has('all');
  const sql = all
    ? `SELECT ${COLUMNS} FROM shows ORDER BY date = '', date, id`
    : `SELECT ${COLUMNS} FROM shows WHERE (date >= date('now') OR date = '') AND status != 'cancelled' ORDER BY date = '', date, id`;
  const { results } = await env.DB.prepare(sql).all();
  return json(results, { headers: { 'cache-control': 'public, max-age=60' } });
}

export async function findShow(env: Env, slug: string): Promise<Show | null> {
  if (!isSlug(slug)) return null;
  return env.DB.prepare(`SELECT ${COLUMNS} FROM shows WHERE slug = ?`).bind(slug).first<Show>();
}

// GET /api/shows/<slug> -> one show (past ones too, so an old link still works)
export async function getShow(env: Env, slug: string): Promise<Response> {
  const show = await findShow(env, slug);
  if (!show) return json({ error: 'Show not found' }, { status: 404 });
  return json(show, { headers: { 'cache-control': 'public, max-age=60' } });
}

/** How a show is named in messages: "Winter Warlords (2027-02-13, Hard Luck Bar)", skipping what's missing. */
export function describeShow(s: { date: string; title?: string | null; venue: string }): string {
  const name = s.title || s.venue || 'show';
  const extra = [s.date || 'date TBA', s.title ? s.venue : ''].filter(Boolean).join(', ');
  return `${name} (${extra})`;
}
