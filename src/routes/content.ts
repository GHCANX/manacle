// Site content edited from /admin (migration 0007): the About text and photo, shop descriptions,
// gallery photos and albums, and the press kit.
//   GET /api/site                -> { about, albums, photos, pressKit } for the public pages
//   POST /api/admin/save         -> the content actions below (admin only, see routes/admin.ts)
// Anything not set yet (or a database without migration 0007) falls back to the copy built into the site.
import type { Env } from '../env';
import { json } from '../http';
import { deleteMedia } from './media';

type Input = Record<string, unknown>;
export type About = { description: string; lineup: { name: string; role: string }[]; photo_url: string | null; photo_alt: string };
export type PressKit = { url: string; name: string; size: number; uploaded_at: string };
export type Album = { id: number; name: string };
export type Photo = { id: number; album_id: number; album: string; url: string; caption: string };
export type Site = { about: About | null; albums: Album[]; photos: Photo[]; pressKit: PressKit | null };

export const CONTENT_ACTIONS = ['about-update', 'product-update', 'album-create', 'album-update', 'album-delete',
  'photo-create', 'photo-update', 'photo-delete', 'press-kit-set', 'press-kit-delete'] as const;
export type ContentAction = (typeof CONTENT_ACTIONS)[number];
export const isContentAction = (a: unknown): a is ContentAction => (CONTENT_ACTIONS as readonly unknown[]).includes(a);

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const idFrom = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const mediaUrl = (v: unknown, kind: string) => {
  const s = str(v, 300);
  return new RegExp(`^/media/${kind}/[0-9a-f-]{36}\\.[a-z]{3,4}$`).test(s) ? s : null;
};
const missingTable = (err: unknown) => String(err).includes('no such table');

async function getValue<T>(env: Env, key: string): Promise<T | null> {
  const row = await env.DB.prepare(`SELECT value FROM site_content WHERE key = ?`).bind(key).first<{ value: string }>();
  return row ? (JSON.parse(row.value) as T) : null;
}
async function setValue(env: Env, key: string, value: unknown, email: string) {
  await env.DB.prepare(
    `INSERT INTO site_content (key, value, updated_by) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  ).bind(key, JSON.stringify(value), email).run();
}

export async function loadSite(env: Env): Promise<Site> {
  try {
    const [about, pressKit, albums, photos] = await Promise.all([
      getValue<About>(env, 'about'),
      getValue<PressKit>(env, 'press_kit'),
      env.DB.prepare(`SELECT id, name FROM gallery_albums ORDER BY id`).all<Album>(),
      env.DB.prepare(`SELECT p.id, p.album_id, a.name AS album, p.url, p.caption FROM gallery_photos p
        JOIN gallery_albums a ON a.id = p.album_id ORDER BY p.id DESC`).all<Photo>(),
    ]);
    return { about, pressKit, albums: albums.results, photos: photos.results };
  } catch (err) {
    if (!missingTable(err)) throw err;
    return { about: null, pressKit: null, albums: [], photos: [] };
  }
}

export async function getSite(env: Env): Promise<Response> {
  return json(await loadSite(env), { headers: { 'cache-control': 'public, max-age=60' } });
}

/** GET /press-kit: the uploaded press kit, or the one built into the site. */
export async function pressKitRedirect(env: Env, url: URL): Promise<Response> {
  let kit: PressKit | null = null;
  try { kit = await getValue<PressKit>(env, 'press_kit'); } catch (err) { if (!missingTable(err)) throw err; }
  const target = new URL(kit?.url ?? '/downloads/manacle-press-kit.zip', url);
  return new Response(null, { status: 302, headers: { location: target.toString(), 'cache-control': 'no-store' } });
}

const bad = (error: string, status = 422) => json({ error }, { status });

/** Carries out one content action from /admin. */
export async function saveContent(env: Env, email: string, action: ContentAction, input: Input): Promise<Response> {
  switch (action) {
    case 'about-update': {
      const description = str(input.description, 4000);
      if (!description) return bad('Write a description.');
      const lineup = (Array.isArray(input.lineup) ? input.lineup : [])
        .map((m: Input) => ({ name: str(m?.name, 80), role: str(m?.role, 80) }))
        .filter((m) => m.name).slice(0, 20);
      const photoIn = str(input.photo_url, 300);
      const photo_url = photoIn ? (mediaUrl(photoIn, 'about') ?? (photoIn.startsWith('/images/') ? photoIn : null)) : null;
      if (photoIn && !photo_url) return bad('Upload the photo again.');
      const old = await getValue<About>(env, 'about');
      await setValue(env, 'about', { description, lineup, photo_url, photo_alt: str(input.photo_alt, 200) } satisfies About, email);
      if (old?.photo_url && old.photo_url !== photo_url) await deleteMedia(env, old.photo_url);
      return json({ ok: true, message: 'About page saved. It shows on the site within a minute.' });
    }
    case 'product-update': {
      const id = idFrom(input.id);
      if (!id) return bad('Missing product.', 400);
      const row = await env.DB.prepare(`UPDATE products SET description = ? WHERE id = ? RETURNING id`)
        .bind(str(input.description, 1000) || null, id).first();
      return row ? json({ ok: true, message: 'Description saved.' }) : bad('That product no longer exists.', 404);
    }
    case 'album-create':
    case 'album-update': {
      const name = str(input.name, 40);
      if (!name) return bad('Name the album.');
      const id = action === 'album-update' ? idFrom(input.id) : null;
      if (action === 'album-update' && !id) return bad('Missing album.', 400);
      const taken = await env.DB.prepare(`SELECT id FROM gallery_albums WHERE name = ? AND id IS NOT ?`).bind(name, id).first();
      if (taken) return bad(`There is already an album called "${name}".`);
      const row = id
        ? await env.DB.prepare(`UPDATE gallery_albums SET name = ? WHERE id = ? RETURNING id, name`).bind(name, id).first<Album>()
        : await env.DB.prepare(`INSERT INTO gallery_albums (name) VALUES (?) RETURNING id, name`).bind(name).first<Album>();
      return row ? json({ ok: true, message: id ? 'Album renamed.' : 'Album added.', album: row }) : bad('That album no longer exists.', 404);
    }
    case 'album-delete': {
      const id = idFrom(input.id);
      if (!id) return bad('Missing album.', 400);
      const { results } = await env.DB.prepare(`SELECT url FROM gallery_photos WHERE album_id = ?`).bind(id).all<{ url: string }>();
      await env.DB.batch([
        env.DB.prepare(`DELETE FROM gallery_photos WHERE album_id = ?`).bind(id),
        env.DB.prepare(`DELETE FROM gallery_albums WHERE id = ?`).bind(id),
      ]);
      for (const r of results) await deleteMedia(env, r.url);
      return json({ ok: true, message: results.length ? `Album and its ${results.length} photo${results.length === 1 ? '' : 's'} deleted.` : 'Album deleted.' });
    }
    case 'photo-create':
    case 'photo-update': {
      const album_id = idFrom(input.album_id);
      if (!album_id || !(await env.DB.prepare(`SELECT 1 FROM gallery_albums WHERE id = ?`).bind(album_id).first())) return bad('Pick an album.');
      const caption = str(input.caption, 200);
      if (action === 'photo-create') {
        const url = mediaUrl(input.url, 'gallery');
        if (!url) return bad('Upload the photo again.');
        const row = await env.DB.prepare(`INSERT INTO gallery_photos (album_id, url, caption) VALUES (?, ?, ?) RETURNING id`)
          .bind(album_id, url, caption).first();
        return json({ ok: true, message: 'Photo added.', photo: row });
      }
      const id = idFrom(input.id);
      const row = id ? await env.DB.prepare(`UPDATE gallery_photos SET album_id = ?, caption = ? WHERE id = ? RETURNING id`)
        .bind(album_id, caption, id).first() : null;
      return row ? json({ ok: true, message: 'Photo saved.' }) : bad('That photo no longer exists.', 404);
    }
    case 'photo-delete': {
      const id = idFrom(input.id);
      const row = id ? await env.DB.prepare(`DELETE FROM gallery_photos WHERE id = ? RETURNING url`).bind(id).first<{ url: string }>() : null;
      if (!row) return bad('That photo no longer exists.', 404);
      await deleteMedia(env, row.url);
      return json({ ok: true, message: 'Photo deleted.' });
    }
    case 'press-kit-set': {
      const url = mediaUrl(input.url, 'press-kit');
      if (!url) return bad('Upload the press kit again.');
      const old = await getValue<PressKit>(env, 'press_kit');
      const size = Number(input.size);
      await setValue(env, 'press_kit', {
        url, name: str(input.name, 120) || 'MANACLE press kit', size: Number.isFinite(size) && size > 0 ? size : 0,
        uploaded_at: new Date().toISOString(),
      } satisfies PressKit, email);
      if (old && old.url !== url) await deleteMedia(env, old.url);
      return json({ ok: true, message: 'Press kit updated. The Gallery download link uses it now.' });
    }
    case 'press-kit-delete': {
      const old = await getValue<PressKit>(env, 'press_kit');
      await env.DB.prepare(`DELETE FROM site_content WHERE key = 'press_kit'`).run();
      if (old) await deleteMedia(env, old.url);
      return json({ ok: true, message: 'Press kit removed. The download link goes back to the built-in one.' });
    }
  }
}
