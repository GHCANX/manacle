// Headers the worker sets on every response (src/index.ts). Kept out of the entry module, which
// may only export handlers.

// Third parties: Turnstile (script + iframe on challenges.cloudflare.com) and Bandcamp's player
// iframe. styles.css is inlined into index.html by the build, hence 'unsafe-inline' for styles only.
// media-src allows https: because tracks.audio_url may point at any https URL (migration 0003).
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "media-src 'self' https:",
  "connect-src 'self'",
  'frame-src https://challenges.cloudflare.com https://bandcamp.com',
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'strict-transport-security': 'max-age=31536000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
