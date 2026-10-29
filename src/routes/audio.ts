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

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i;

/** Same rule as the client's slugify(): lower case, runs of non-alphanumerics become "-". */
export const slugify = (t: string) =>
  t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Works out { release slug, track number } from a bucket key. Accepts:
 *    "<Artist> - <Album> - NN <Title>.mp3"   (album taken from the filename, any folder)
 *    "<folder>/NN<anything>.mp3"             (album taken from the folder, e.g. "demonstration-of-force/01.mp3") */
export function parseAudioKey(key: string): { release: string; track: number } | null {
  if (!AUDIO_EXT.test(key)) return null;
  const parts = key.split('/');
  const name = parts.pop()!.replace(AUDIO_EXT, '');

  const tagged = name.match(/^.+? - (.+?) - (\d{1,3})(?:\D|$)/);
  if (tagged) return { release: slugify(tagged[1]), track: Number(tagged[2]) };

  const numbered = name.match(/^(\d{1,3})(?:\D|$)/);
  if (numbered && parts.length) return { release: slugify(parts[parts.length - 1]), track: Number(numbered[1]) };
  return null;
}

/** Maps bucket keys to { "<release-slug>/<N>": "/audio/<key>" }. Keys it can't place are ignored. */
export function audioIndex(keys: string[]): Record<string, string> {
  const index: Record<string, string> = {};
  for (const key of [...keys].sort()) {
    const t = parseAudioKey(key);
    if (!t || !t.release) continue;
    index[`${t.release}/${t.track}`] ??= `/audio/${key.split('/').map(encodeURIComponent).join('/')}`;
  }
  return index;
}

// GET /api/audio -> which tracks have audio in the bucket, so uploads need no database edits.
export async function getAudioIndex(env: Env): Promise<Response> {
  const keys: string[] = [];
  if (env.AUDIO) {
    let cursor: string | undefined;
    do {
      const page = await env.AUDIO.list({ cursor, limit: 1000 });
      keys.push(...page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return new Response(JSON.stringify(audioIndex(keys)), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' },
  });
}
