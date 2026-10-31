// Bindings (DB) and variables are set on the Pages project in the Cloudflare dashboard;
// locally they come from wrangler.jsonc and .dev.vars.
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  // Optional R2 bucket holding track audio, served at /audio/<key>.
  AUDIO?: R2Bucket;
  SITE_CANONICAL_URL: string;
  CONTACT_RECIPIENT_EMAIL?: string; // default manacle@manacle.net
  // Admin alerts (src/alerts.ts) go here; default CONTACT_RECIPIENT_EMAIL. Sent through Mailgun.
  ADMIN_ALERT_EMAIL?: string;
  // Outbound email via Mailgun (src/mail/mailgun.ts). Unset key or domain = no email is sent.
  MAILGUN_API_KEY?: string; // secret
  MAILGUN_DOMAIN?: string; // sending domain, e.g. mg.manacle.net
  MAILGUN_FROM?: string; // default "MANACLE <noreply@MAILGUN_DOMAIN>"
  MAILGUN_API_BASE?: string; // https://api.eu.mailgun.net for EU-region domains
  // Contact-form captcha (src/turnstile.ts). Unset secret = submissions aren't checked.
  TURNSTILE_SITE_KEY?: string; // public, put on the widget in the served HTML
  TURNSTILE_SECRET_KEY?: string; // secret
}

