import { describe, expect, it } from 'vitest';
import { audioIndex, parseRange } from '../src/routes/audio';

describe('parseRange', () => {
  it('parses open, closed and suffix ranges', () => {
    expect(parseRange('bytes=0-', 1000)).toEqual({ offset: 0, length: 1000 });
    expect(parseRange('bytes=100-199', 1000)).toEqual({ offset: 100, length: 100 });
    expect(parseRange('bytes=-200', 1000)).toEqual({ offset: 800, length: 200 });
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ offset: 900, length: 100 });
  });
  it('rejects missing, malformed and unsatisfiable ranges', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('bytes=-', 1000)).toBeNull();
    expect(parseRange('items=0-1', 1000)).toBeNull();
    expect(parseRange('bytes=2000-', 1000)).toBeNull();
  });
});

describe('audioIndex', () => {
  it('maps <slug>/<NN>.<ext> keys to track ids', () => {
    expect(audioIndex([
      'demonstration-of-force/01.mp3',
      'demonstration-of-force/02.m4a',
      'No-Fear-To-Persevere/6.MP3',
      'notes.txt',
      'demonstration-of-force/covers/01.mp3',
      'loose.mp3',
    ])).toEqual({
      'demonstration-of-force/1': '/audio/demonstration-of-force/01.mp3',
      'demonstration-of-force/2': '/audio/demonstration-of-force/02.m4a',
      'no-fear-to-persevere/6': '/audio/No-Fear-To-Persevere/6.MP3',
    });
  });
});
