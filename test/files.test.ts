import { describe, expect, it } from 'vitest';
import { isFileRequest } from '../src/index';

describe('isFileRequest', () => {
  it('treats non-HTML files and /.well-known/ as files', () => {
    expect(isFileRequest('/ai-catalog.json')).toBe(true);
    expect(isFileRequest('/llms.txt')).toBe(true);
    expect(isFileRequest('/.well-known/ai-catalog.json')).toBe(true);
    expect(isFileRequest('/.well-known/anything')).toBe(true);
  });
  it('leaves pages to the SPA fallback', () => {
    expect(isFileRequest('/')).toBe(false);
    expect(isFileRequest('/index.html')).toBe(false);
    expect(isFileRequest('/gallery')).toBe(false);
  });
});
