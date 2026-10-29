// Bindings (DB) and variables are set on the Pages project in the Cloudflare dashboard;
// locally they come from wrangler.jsonc and .dev.vars.
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SITE_CANONICAL_URL: string;
  CONTACT_RECIPIENT_EMAIL: string;
}
