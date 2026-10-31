import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import worker from '../src/index';
import { audioKey, getAudio, getAudioIndex, isPlayerRequest } from '../src/routes/audio';

const URL_BASE = 'https://manacle.net/audio/demonstration-of-force/01.mp3';
const BYTES = new Uint8Array(1000).map((_, i) => i % 256);

// The headers Chromium sends for the site's own <audio> element (checked against a real browser).
const PLAYER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'audio', 'sec-fetch-mode': 'no-cors' };

function bucket(objects: Record<string, Uint8Array>) {
  return {
    head: vi.fn(async (key: string) =>
      objects[key] ? { size: objects[key].length, httpEtag: '"e1"', httpMetadata: {} } : null),
    get: vi.fn(async (key: string, opts?: { range?: { offset: number; length: number } }) => {
      const data = objects[key];
      if (!data) return null;
      const { offset = 0, length = data.length } = opts?.range ?? {};
      return { body: data.slice(offset, offset + length) };
    }),
    list: vi.fn(async () => ({ objects: Object.keys(objects).map((key) => ({ key })), truncated: false })),
  };
}

const envWith = (audio: ReturnType<typeof bucket> | undefined) => ({ AUDIO: audio }) as unknown as Env;
const ctx = () => ({ waitUntil: vi.fn(), passThroughOnException: vi.fn() }) as unknown as ExecutionContext;
const get = (headers: Record<string, string> = PLAYER, url = URL_BASE) => new Request(url, { headers });

describe('audioKey', () => {
  it('decodes the key and returns null for malformed escapes', () => {
    expect(audioKey('/audio/Demonstration%20Of%20Force/01.mp3')).toBe('Demonstration Of Force/01.mp3');
    expect(audioKey('/audio/%E0%A4%A')).toBeNull();
    expect(audioKey('/audio/%')).toBeNull();
  });
});

describe('isPlayerRequest', () => {
  it("allows the site's own <audio> element", () => {
    expect(isPlayerRequest(get())).toBe(true);
  });
  it('refuses direct visits, downloads, other sites and scripted fetches', () => {
    expect(isPlayerRequest(get({ 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document' }))).toBe(false);
    expect(isPlayerRequest(get({ 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'document' }))).toBe(false);
    expect(isPlayerRequest(get({ 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'audio' }))).toBe(false);
    expect(isPlayerRequest(get({ 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'audio' }))).toBe(false);
    expect(isPlayerRequest(get({ 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' }))).toBe(false);
  });
  it('falls back to a same-origin Referer when Sec-Fetch-* is missing', () => {
    expect(isPlayerRequest(get({ referer: 'https://manacle.net/shop' }))).toBe(true);
    expect(isPlayerRequest(get({ referer: 'https://example.com/' }))).toBe(false);
    expect(isPlayerRequest(get({ referer: 'not a url' }))).toBe(false);
    expect(isPlayerRequest(get({}))).toBe(false); // curl, wget
  });
  it("allows iOS's media stack, which may send neither", () => {
    expect(isPlayerRequest(get({ 'user-agent': 'AppleCoreMedia/1.0.0.21A350 (iPhone; U; CPU OS 17_0 like Mac OS X)' }))).toBe(true);
  });
});

describe('getAudio', () => {
  const key = 'demonstration-of-force/01.mp3';

  it('streams the whole file to the player', async () => {
    const res = await getAudio(get(), envWith(bucket({ [key]: BYTES })), key);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(res.headers.get('content-length')).toBe('1000');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(res.headers.get('cache-control')).toMatch(/^private/);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
  });
  it('serves a byte range as 206 for seeking', async () => {
    const res = await getAudio(get({ ...PLAYER, range: 'bytes=100-199' }), envWith(bucket({ [key]: BYTES })), key);
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 100-199/1000');
    expect(res.headers.get('content-length')).toBe('100');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES.slice(100, 200));
  });
  it('answers an unsatisfiable range with 416', async () => {
    const res = await getAudio(get({ ...PLAYER, range: 'bytes=5000-' }), envWith(bucket({ [key]: BYTES })), key);
    expect(res.status).toBe(416);
    expect(res.headers.get('content-range')).toBe('bytes */1000');
  });
  it('refuses anything but the player with 403, without reading the bucket', async () => {
    const audio = bucket({ [key]: BYTES });
    const res = await getAudio(get({ 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document' }), envWith(audio), key);
    expect(res.status).toBe(403);
    expect(audio.head).not.toHaveBeenCalled();
  });
  it('404s missing objects, bad keys and a missing bucket', async () => {
    expect((await getAudio(get(), envWith(bucket({})), key)).status).toBe(404);
    expect((await getAudio(get(), envWith(bucket({ [key]: BYTES })), null)).status).toBe(404);
    expect((await getAudio(get(), envWith(bucket({ [key]: BYTES })), '../secret')).status).toBe(404);
    expect((await getAudio(get(), envWith(undefined), key)).status).toBe(404);
  });
});

describe('getAudioIndex', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists the bucket when the edge cache is unavailable', async () => {
    const audio = bucket({ 'demonstration-of-force/01.mp3': BYTES });
    const res = await getAudioIndex(new Request('https://manacle.net/api/audio'), envWith(audio), ctx());
    expect(await res.json()).toEqual({ 'demonstration-of-force/1': '/audio/demonstration-of-force/01.mp3' });
  });
  it('serves from the edge cache and fills it on a miss', async () => {
    const store = new Map<string, Response>();
    const cache = {
      match: vi.fn(async (req: Request) => store.get(req.url)?.clone()),
      put: vi.fn(async (req: Request, res: Response) => { store.set(req.url, res); }),
    };
    vi.stubGlobal('caches', { default: cache });
    const audio = bucket({ 'demonstration-of-force/01.mp3': BYTES });
    const c = ctx();

    const first = await getAudioIndex(new Request('https://manacle.net/api/audio?x=1'), envWith(audio), c);
    await Promise.all((c.waitUntil as ReturnType<typeof vi.fn>).mock.calls.map(([p]) => p));
    const second = await getAudioIndex(new Request('https://manacle.net/api/audio'), envWith(audio), c);

    expect(audio.list).toHaveBeenCalledTimes(1);
    expect(await second.json()).toEqual(await first.json());
    // Query strings share one cache entry, so they can't be used to bypass it.
    expect(cache.put.mock.calls[0][0].url).toBe('https://manacle.net/api/audio');
  });
});

describe('worker /audio/ route', () => {
  it('answers a malformed percent-escape with 404 instead of crashing', async () => {
    const env = { ...envWith(bucket({})), SITE_CANONICAL_URL: 'https://manacle.net' } as Env;
    const req = get(PLAYER, 'https://manacle.net/audio/%E0%A4%A') as Parameters<typeof worker.fetch>[0];
    const res = await worker.fetch(req, env, ctx());
    expect(res.status).toBe(404);
  });
});
