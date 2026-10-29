// Bindings (DB) and variables are set on the Pages project in the Cloudflare dashboard;
// locally they come from wrangler.jsonc and .dev.vars.
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  // Optional R2 bucket holding track audio, served at /audio/<key>.
  AUDIO?: R2Bucket;
  SITE_CANONICAL_URL: string;
  CONTACT_RECIPIENT_EMAIL: string;
}
