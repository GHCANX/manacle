import { describe, expect, it } from 'vitest';
import { canonicalRedirect } from '../src/canonical';

const BASE = 'https://manacle.net';

describe('canonicalRedirect', () => {
  it('redirects the alias domain preserving path and query', () => {
    expect(canonicalRedirect('https://manacleband.com/tour?x=1&y=2', BASE)).toBe(
      'https://manacle.net/tour?x=1&y=2',
    );
  });
  it('redirects www variants', () => {
    expect(canonicalRedirect('https://www.manacleband.com/', BASE)).toBe('https://manacle.net/');
    expect(canonicalRedirect('https://www.manacle.net/a', BASE)).toBe('https://manacle.net/a');
  });
  it('upgrades http on the canonical host', () => {
    expect(canonicalRedirect('http://manacle.net/x', BASE)).toBe('https://manacle.net/x');
  });
  it('leaves canonical, preview and local hosts alone', () => {
    expect(canonicalRedirect('https://manacle.net/x', BASE)).toBeNull();
    expect(canonicalRedirect('https://abc123.manacle.pages.dev/', BASE)).toBeNull();
    expect(canonicalRedirect('http://localhost:8788/', BASE)).toBeNull();
    expect(canonicalRedirect('http://localhost:8787/x', 'http://localhost:8787')).toBeNull();
  });
});
