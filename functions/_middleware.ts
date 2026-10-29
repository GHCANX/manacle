import { canonicalRedirect } from '../src/canonical';
import type { Env } from '../src/env';

const SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const target = canonicalRedirect(request.url, env.SITE_CANONICAL_URL);
  if (target) return Response.redirect(target, 301);

  const response = await next();
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  return res;
};
