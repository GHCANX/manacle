# MANACLE — Official Website

Serverless site for the heavy metal band **MANACLE** (Toronto), running entirely on Cloudflare's edge:

- **Cloudflare Pages** — static frontend (`public/` → `dist/`)
- **Pages Functions** (`functions/`) — JSON API + canonical-domain middleware
- **Cloudflare D1** — shows, releases, tracks, inquiries
- **GitHub Actions** — check, migrate, deploy on push to `main`

No Docker, no PHP. Everything runs on Node.js 22+ and Wrangler.

```
functions/
  _middleware.ts        301 alias → canonical domain, security headers
  api/shows.ts          GET  /api/shows[?all=1]
  api/releases.ts       GET  /api/releases   (with tracklists)
  api/inquiries.ts      POST /api/inquiries  (JSON or form; honeypot field "website")
src/                    shared logic (env types, canonical redirect, validation)
migrations/             D1 SQL migrations (wrangler d1 migrations apply)
seeds/seed.sql          sample data
public/                 static site (index.html, app.js, styles.css, EPK)
test/                   vitest unit tests
wrangler.jsonc          Pages config, D1 binding, vars, nodejs_compat
```

## Local development

```bash
npm install
```

```bash
npm run db:migrate:local && npm run db:seed:local
```

```bash
npm run build && npm run dev
```

Open http://localhost:8788. `npm run check` runs typecheck + tests; `npm run db:reset:local` rebuilds the local DB.

## Domains

`manacle.net` is canonical (`SITE_CANONICAL_URL`). Requests to `manacleband.com`, `www.manacleband.com`
and `www.manacle.net` get a **301** to `https://manacle.net` with path and query string preserved
(see `src/canonical.ts`, the list `ALIAS_HOSTS`). `*.pages.dev` previews and localhost are never redirected.

---

## Setup checklist (before the first deploy)

### Bindings used in code

| Binding | Type | Where |
|---|---|---|
| `env.DB` | D1 database (`manacle-db`) | `functions/api/*` |
| `env.SITE_CANONICAL_URL` | var | `functions/_middleware.ts` |
| `env.CONTACT_RECIPIENT_EMAIL` | var | `functions/api/inquiries.ts` (notification hook) |

### GitHub Actions repository secrets

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API token with **Account › Cloudflare Pages: Edit** and **Account › D1: Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID (dashboard sidebar → Account ID) |

The deploy job uses a GitHub environment named `production`; create it (Settings → Environments) to add approvals, or it will be created automatically.

### Provisioning commands

1. Log in:
   ```bash
   npx wrangler login
   ```
2. Create the D1 database, then paste the printed `database_id` into `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create manacle-db
   ```
3. Create the Pages project:
   ```bash
   npx wrangler pages project create manacle --production-branch=main
   ```
4. Apply the schema and (optionally) seed production:
   ```bash
   npx wrangler d1 migrations apply DB --remote
   ```
   ```bash
   npm run db:seed:remote
   ```
5. (Optional) store any future secret, e.g. an email API key — never put it in `wrangler.jsonc`:
   ```bash
   npx wrangler pages secret put EMAIL_API_KEY --project-name=manacle
   ```
6. Set the GitHub secrets:
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   ```
   ```bash
   gh secret set CLOUDFLARE_ACCOUNT_ID
   ```
7. First deploy (or just push to `main`):
   ```bash
   npm run deploy -- --project-name=manacle
   ```
8. Domains: add `manacle.net` and `manacleband.com` as Cloudflare zones, then in
   **Workers & Pages → manacle → Custom domains** attach `manacle.net`, `www.manacle.net`,
   `manacleband.com` and `www.manacleband.com`. The middleware does the 301s.

### Adding a migration

```bash
npx wrangler d1 migrations create DB describe_change
```

Edit the new file in `migrations/`, test with `npm run db:migrate:local`, commit. CI applies it remotely before deploying.
