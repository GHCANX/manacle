import { describe, expect, it } from 'vitest';
import { pageFor, showSlugFor, trailingSlashRedirect } from '../src/pages';
import { showSlug } from '../src/routes/shows';

describe('pageFor', () => {
  it('maps the page paths', () => {
    expect(pageFor('/')).toBe('music');
    expect(pageFor('/shows')).toBe('shows');
    expect(pageFor('/gallery')).toBe('gallery');
    expect(pageFor('/shop')).toBe('shop');
    expect(pageFor('/about')).toBe('about');
  });
  it('maps a show page to Shows', () => {
    expect(pageFor('/shows/2027-03-14-the-rivoli')).toBe('shows');
    expect(showSlugFor('/shows/2027-03-14-the-rivoli')).toBe('2027-03-14-the-rivoli');
    expect(pageFor('/shows/not-a-show')).toBeNull();
    expect(pageFor('/shows/2027-03-14-THE-RIVOLI')).toBeNull();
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

describe('showSlug', () => {
  it('joins the date and a plain-ASCII venue', () => {
    expect(showSlug('2027-03-14', 'The Rivoli')).toBe('2027-03-14-the-rivoli');
    expect(showSlug('2027-04-18', 'Lauda-Königshofen Tauberhalle!')).toBe('2027-04-18-lauda-konigshofen-tauberhalle');
  });
});
