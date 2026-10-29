import { describe, expect, it } from 'vitest';
import { parseRange } from '../src/routes/audio';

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
