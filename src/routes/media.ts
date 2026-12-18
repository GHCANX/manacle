// Images uploaded from /admin (show flyers and venue photos) live in the MEDIA R2 bucket.
//   GET /media/<key>            -> the image (public, cached for a year: keys are never reused)
//   POST /api/admin/media       -> upload (admin only, see routes/admin.ts); returns { url }
import type { Env } from '../env';
import { json } from '../http';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
};
const KEY_RE = /^(shows)\/[0-9a-f-]{36}\.(jpg|png|webp|gif|avif)$/;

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

/** Stores one uploaded image (multipart field "file") under shows/<uuid>.<ext>. */
export async function uploadMedia(request: Request, env: Env, email: string): Promise<Response> {
  if (!env.MEDIA) return json({ error: 'Image uploads are not set up (no MEDIA bucket).' }, { status: 503 });
  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get('file');
    file = f instanceof File ? f : null;
  } catch { /* not multipart */ }
  if (!file) return json({ error: 'Choose an image to upload.' }, { status: 400 });
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return json({ error: 'Use a JPEG, PNG, WebP, GIF or AVIF image.' }, { status: 415 });
  if (file.size > MAX_IMAGE_BYTES) return json({ error: 'Images can be at most 8 MB.' }, { status: 413 });
  const key = `shows/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { uploadedBy: email, originalName: file.name.slice(0, 200) },
  });
  return json({ url: `/media/${key}` }, { status: 201 });
}
