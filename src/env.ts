// Bindings come from wrangler.jsonc; SITE_CANONICAL_URL and CONTACT_RECIPIENT_EMAIL are set in
// the Cloudflare dashboard (Worker → Settings → Variables and Secrets), or .dev.vars locally.
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SITE_CANONICAL_URL: string;
  CONTACT_RECIPIENT_EMAIL: string;
}
