import type { Env } from '../env';

const TYPES: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac',
};

// Parses a single "bytes=start-end" / "bytes=-suffix" range into R2's range form.
export function parseRange(header: string | null, size: number): { offset: number; length: number } | null {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') {
    const length = Math.min(Number(m[2]), size);
    return { offset: size - length, length };
  }
  const offset = Number(m[1]);
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (offset > end) return null;
  return { offset, length: end - offset + 1 };
}

// GET /audio/<key> -> streams an object from the AUDIO R2 bucket, with Range support for seeking.
export async function getAudio(request: Request, env: Env, key: string): Promise<Response> {
  if (!env.AUDIO || !key || key.includes('..')) return new Response('Not found', { status: 404 });

  const head = await env.AUDIO.head(key);
  if (!head) return new Response('Not found', { status: 404 });

  const headers = new Headers({
    'content-type': head.httpMetadata?.contentType ?? TYPES[key.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream',
    'accept-ranges': 'bytes',
    'cache-control': 'public, max-age=86400',
    etag: head.httpEtag,
  });

  const range = parseRange(request.headers.get('range'), head.size);
  if (request.headers.has('range') && !range) {
    headers.set('content-range', `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }

  const object = await env.AUDIO.get(key, range ? { range } : undefined);
  if (!object) return new Response('Not found', { status: 404 });

  if (range) {
    headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
    headers.set('content-length', String(range.length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('content-length', String(head.size));
  return new Response(object.body, { headers });
}
