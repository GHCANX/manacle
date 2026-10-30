import { describe, expect, it } from 'vitest';
import { pageFor, trailingSlashRedirect } from '../src/pages';

describe('pageFor', () => {
  it('maps the three page paths', () => {
    expect(pageFor('/')).toBe('music');
    expect(pageFor('/gallery')).toBe('gallery');
    expect(pageFor('/shop')).toBe('shop');
  });
  it('returns null for anything else', () => {
    expect(pageFor('/foo')).toBeNull();
    expect(pageFor('/gallery/x')).toBeNull();
    expect(pageFor('/gallery/')).toBeNull();
  });
});

describe('trailingSlashRedirect', () => {
  it('drops the trailing slash on page paths', () => {
    expect(trailingSlashRedirect('/gallery/')).toBe('/gallery');
    expect(trailingSlashRedirect('/shop/')).toBe('/shop');
  });
  it('leaves other paths alone', () => {
    expect(trailingSlashRedirect('/')).toBeNull();
    expect(trailingSlashRedirect('/shop')).toBeNull();
    expect(trailingSlashRedirect('/foo/')).toBeNull();
  });
});
