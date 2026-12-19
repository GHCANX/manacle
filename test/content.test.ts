import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { adminApi } from '../src/routes/admin';
import { loadSite, pressKitRedirect } from '../src/routes/content';
import { testD1 } from './helpers/d1';

// About, shop descriptions, gallery and press kit, edited from /admin without codes.

function bucket() {
  const objects = new Map<string, { body: ArrayBuffer; meta: unknown }>();
  return {
    objects,
    async put(key: string, body: ArrayBuffer, meta: unknown) { objects.set(key, { body, meta }); },
    async delete(key: string) { objects.delete(key); },
  };
}
function env() {
  const media = bucket();
  return { e: { DB: testD1(), MEDIA: media } as unknown as Env, media };
}
const call = (e: Env, path: string, body?: object) =>
  adminApi(new Request(`https://manacle.net/api/admin/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    e, 'bob@manacle.net', path.split('?')[0].split('/'));
const save = async (e: Env, body: object) => {
  const res = await call(e, 'save', body);
  return { status: res.status, data: await res.json() as Record<string, unknown> };
};
async function upload(e: Env, kind: string, file: File) {
  const form = new FormData();
  form.set('file', file);
  const res = await adminApi(new Request(`https://manacle.net/api/admin/media?kind=${kind}`, { method: 'POST', body: form }), e, 'bob@manacle.net', ['media']);
  return { status: res.status, data: await res.json() as { url: string; name: string; size: number; error?: string } };
}
const png = (name = 'a.png') => new File([new Uint8Array(10)], name, { type: 'image/png' });

describe('site content', () => {
  it('starts with the built-in gallery and no About or press kit', async () => {
    const { e } = env();
    const site = await loadSite(e);
    expect(site.about).toBeNull();
    expect(site.pressKit).toBeNull();
    expect(site.albums.map((a) => a.name)).toEqual(['2026', '2018', 'Logos']);
    expect(site.photos).toHaveLength(3);
  });

  it('saves the About text, lineup and photo, and removes the replaced photo', async () => {
    const { e, media } = env();
    const first = await upload(e, 'about', png());
    expect(first.status).toBe(201);
    expect(first.data.url).toMatch(/^\/media\/about\/[0-9a-f-]{36}\.png$/);
    const lineup = [{ name: 'Inti Paredes', role: 'Guitars, Vocals' }, { name: '', role: 'ignored' }];
    expect((await save(e, { action: 'about-update', description: 'Heavy metal.\n\nFrom Toronto.', lineup, photo_url: first.data.url })).status).toBe(200);
    expect((await loadSite(e)).about).toMatchObject({ description: 'Heavy metal.\n\nFrom Toronto.', lineup: [{ name: 'Inti Paredes', role: 'Guitars, Vocals' }], photo_url: first.data.url });
    const second = await upload(e, 'about', png());
    await save(e, { action: 'about-update', description: 'New', lineup: [], photo_url: second.data.url });
    expect([...media.objects.keys()]).toEqual([second.data.url.slice(7)]);
    expect((await save(e, { action: 'about-update', description: '', lineup: [] })).status).toBe(422);
    expect((await save(e, { action: 'about-update', description: 'x', photo_url: 'https://evil.example/x.png' })).status).toBe(422);
  });

  it('edits a shop description only', async () => {
    const { e } = env();
    await e.DB.prepare(`INSERT INTO products (id, title, category, format, description, bandcamp_url, price_label) VALUES (1, 'EP', 'Music', 'EP', 'Old', 'https://manacle.bandcamp.com/album/x', 'CA$5')`).run();
    expect((await save(e, { action: 'product-update', id: 1, description: 'New words', title: 'Hacked' })).status).toBe(200);
    expect(await e.DB.prepare(`SELECT title, description, price_label FROM products WHERE id = 1`).first()).toEqual({ title: 'EP', description: 'New words', price_label: 'CA$5' });
    expect((await save(e, { action: 'product-update', id: 99, description: 'x' })).status).toBe(404);
  });

  it('adds, renames and deletes albums and photos', async () => {
    const { e, media } = env();
    const album = (await save(e, { action: 'album-create', name: 'Live 2027' })).data.album as { id: number };
    expect((await save(e, { action: 'album-create', name: 'live 2027' })).status).toBe(422); // names are unique
    const { data } = await upload(e, 'gallery', png('show.png'));
    expect((await save(e, { action: 'photo-create', album_id: album.id, url: data.url, caption: 'Lee\'s Palace' })).status).toBe(200);
    expect((await save(e, { action: 'photo-create', album_id: album.id, url: '/images/logo.webp' })).status).toBe(422);
    let site = await loadSite(e);
    const photo = site.photos[0];
    expect(photo).toMatchObject({ album: 'Live 2027', url: data.url, caption: 'Lee\'s Palace' });
    await save(e, { action: 'album-update', id: album.id, name: 'Live' });
    await save(e, { action: 'photo-update', id: photo.id, album_id: album.id, caption: 'Encore' });
    site = await loadSite(e);
    expect(site.photos[0]).toMatchObject({ album: 'Live', caption: 'Encore' });
    expect((await save(e, { action: 'album-delete', id: album.id })).data.message).toMatch(/1 photo/);
    site = await loadSite(e);
    expect(site.albums.map((a) => a.name)).not.toContain('Live');
    expect(site.photos).toHaveLength(3);
    expect(media.objects.size).toBe(0);
  });

  it('replaces and removes the press kit, and /press-kit follows it', async () => {
    const { e, media } = env();
    const url = new URL('https://manacle.net/press-kit');
    expect((await pressKitRedirect(e, url)).headers.get('location')).toBe('https://manacle.net/downloads/manacle-press-kit.zip');
    expect((await upload(e, 'press-kit', png())).status).toBe(415);
    const kit = await upload(e, 'press-kit', new File([new Uint8Array(20)], 'MANACLE kit.zip', { type: 'application/zip' }));
    expect(kit.status).toBe(201);
    expect(media.objects.get(kit.data.url.slice(7))!.meta).toMatchObject({ httpMetadata: { contentDisposition: 'attachment; filename="MANACLE kit.zip"' } });
    await save(e, { action: 'press-kit-set', ...kit.data });
    expect((await pressKitRedirect(e, url)).headers.get('location')).toBe(`https://manacle.net${kit.data.url}`);
    const pdf = await upload(e, 'press-kit', new File([new Uint8Array(5)], 'kit.pdf', { type: 'application/pdf' }));
    await save(e, { action: 'press-kit-set', ...pdf.data });
    expect([...media.objects.keys()]).toEqual([pdf.data.url.slice(7)]);
    await save(e, { action: 'press-kit-delete' });
    expect(media.objects.size).toBe(0);
    expect((await loadSite(e)).pressKit).toBeNull();
  });

  it('never takes a code for content changes', async () => {
    const { e } = env();
    expect((await call(e, 'confirm', { action: 'album-create', name: 'x' })).status).toBe(400);
  });
});
