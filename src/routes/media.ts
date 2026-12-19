// Files uploaded from /admin live in the MEDIA R2 bucket: show flyers (shows/), gallery photos (gallery/),
// the About photo (about/) and the press kit (press-kit/, a .zip or .pdf).
//   GET /media/<key>                  -> the file (public, cached for a year: keys are never reused)
//   POST /api/admin/media?kind=<kind> -> upload (admin only, see routes/admin.ts); returns { url, name, size }
import type { Env } from '../env';
import { json } from '../http';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
};
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = {
  'application/zip': 'zip', 'application/x-zip-compressed': 'zip', 'application/pdf': 'pdf',
};
export const MEDIA_KINDS = ['shows', 'gallery', 'about', 'press-kit'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
const KEY_RE = /^((shows|gallery|about)\/[0-9a-f-]{36}\.(jpg|png|webp|gif|avif)|press-kit\/[0-9a-f-]{36}\.(zip|pdf))$/;

export const isMediaKey = (key: string) => KEY_RE.test(key);

export async function getMedia(request: Request, env: Env, key: string): Promise<Response> {
  if (!env.MEDIA || !isMediaKey(key)) return new Response('Not found', { status: 404 });
  const obj = request.method === 'HEAD' ? await env.MEDIA.head(key) : await env.MEDIA.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  headers.set('x-content-type-options', 'nosniff');
  return new Response('body' in obj ? (obj as R2ObjectBody).body : null, { headers });
}

/** Stores one uploaded file (multipart field "file") under <kind>/<uuid>.<ext>. */
export async function uploadMedia(request: Request, env: Env, email: string): Promise<Response> {
  if (!env.MEDIA) return json({ error: 'Uploads are not set up (no MEDIA bucket).' }, { status: 503 });
  const kindParam = new URL(request.url).searchParams.get('kind') ?? 'shows';
  if (!(MEDIA_KINDS as readonly string[]).includes(kindParam)) return json({ error: 'Unknown upload kind.' }, { status: 400 });
  const kind = kindParam as MediaKind;
  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get('file');
    file = f instanceof File ? f : null;
  } catch { /* not multipart */ }
  if (!file) return json({ error: 'Choose a file to upload.' }, { status: 400 });
  const name = file.name.replace(/[^\w .()-]/g, '_').slice(0, 120) || 'file';
  let ext: string | undefined;
  if (kind === 'press-kit') {
    ext = FILE_TYPES[file.type] ?? (/\.(zip|pdf)$/i.exec(name)?.[1].toLowerCase());
    if (!ext) return json({ error: 'The press kit must be a .zip or .pdf file.' }, { status: 415 });
    if (file.size > MAX_FILE_BYTES) return json({ error: 'The press kit can be at most 50 MB.' }, { status: 413 });
  } else {
    ext = IMAGE_TYPES[file.type];
    if (!ext) return json({ error: 'Use a JPEG, PNG, WebP, GIF or AVIF image.' }, { status: 415 });
    if (file.size > MAX_IMAGE_BYTES) return json({ error: 'Images can be at most 8 MB.' }, { status: 413 });
  }
  const key = `${kind}/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, await file.arrayBuffer(), {
    httpMetadata: kind === 'press-kit'
      ? { contentType: ext === 'pdf' ? 'application/pdf' : 'application/zip', contentDisposition: `attachment; filename="${name}"` }
      : { contentType: file.type },
    customMetadata: { uploadedBy: email, originalName: name },
  });
  return json({ url: `/media/${key}`, name, size: file.size }, { status: 201 });
}

/** Removes an uploaded file once nothing uses it. Built-in files (/images/…) are left alone. */
export async function deleteMedia(env: Env, url: string | null | undefined): Promise<void> {
  const key = url?.startsWith('/media/') ? url.slice('/media/'.length) : '';
  if (env.MEDIA && isMediaKey(key)) await env.MEDIA.delete(key);
}
