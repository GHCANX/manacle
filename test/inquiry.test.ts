import { describe, expect, it } from 'vitest';
import { validateInquiry } from '../src/inquiry';

const valid = { name: 'Promoter', email: 'p@venue.com', subject: 'booking', message: 'Want you for a festival slot.' };

describe('validateInquiry', () => {
  it('accepts a valid inquiry and trims fields', () => {
    const r = validateInquiry({ ...valid, name: '  Promoter ' });
    expect(r).toEqual({ ok: true, value: valid });
  });
  it('rejects bad email, subject and short message', () => {
    const r = validateInquiry({ ...valid, email: 'nope', subject: 'spam', message: 'hi' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['email', 'message', 'subject']);
  });
});
