// Bindings (DB) and variables are set on the Pages project in the Cloudflare dashboard;
// locally they come from wrangler.jsonc and .dev.vars.
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  // Optional R2 bucket holding track audio, served at /audio/<key>.
  AUDIO?: R2Bucket;
  SITE_CANONICAL_URL: string;
  CONTACT_RECIPIENT_EMAIL: string;
  // Outbound email via Mailgun (src/mail/mailgun.ts). Unset key or domain = no email is sent.
  MAILGUN_API_KEY?: string; // secret
  MAILGUN_DOMAIN?: string; // sending domain, e.g. mg.manacle.net
  MAILGUN_FROM?: string; // default "MANACLE <noreply@MAILGUN_DOMAIN>"
  MAILGUN_API_BASE?: string; // https://api.eu.mailgun.net for EU-region domains
}

// The Email Routing Worker (src/email.ts, wrangler.email.jsonc).
export interface EmailEnv {
  DB: D1Database;
  // Verified Email Routing destination that gets a copy of every inbound message.
  EMAIL_FORWARD_TO?: string;
}
