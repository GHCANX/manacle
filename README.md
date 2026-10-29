# MANACLE — Official Website

Serverless site for the heavy metal band **MANACLE** (Toronto), running entirely on Cloudflare:

- **Cloudflare Worker + static assets** — `public/` served at the edge, `src/index.ts` handles the API and domain redirects
- **Cloudflare D1** — shows, releases, tracks, inquiries
- **Cloudflare Workers Builds** — builds, migrates and deploys on push to `main`
- **GitHub Actions** — checks only (typecheck, tests, build, migration dry-run). No Cloudflare secrets in GitHub.

No Docker. Everything runs on Node.js 22+ and Wrangler.

```
src/
  index.ts              router: 301 alias → canonical domain, security headers, API, static assets
  routes/shows.ts       GET  /api/shows[?all=1]
  routes/releases.ts    GET  /api/releases   (with tracklists)
  routes/inquiries.ts   POST /api/inquiries  (JSON or form; honeypot field "website")
  canonical.ts          redirect logic
  inquiry.ts            validation
  env.ts                binding / variable types
migrations/             D1 SQL migrations
seeds/seed.sql          sample data
public/                 static site (index.html, app.js, styles.css, EPK)
test/                   vitest unit tests
wrangler.jsonc          Worker config, D1 binding, assets, nodejs_compat
```

## Local development

```bash
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

```bash
npm run db:migrate:local && npm run db:seed:local
```

```bash
npm run dev
```

Open http://localhost:8787. `npm run check` runs typecheck + tests; `npm run db:reset:local` rebuilds the local DB.

## Domains

`manacle.net` is canonical (`SITE_CANONICAL_URL`). Requests to `manacleband.com`, `www.manacleband.com`
and `www.manacle.net` (and plain http) get a **301** to `https://manacle.net`, path and query string preserved
(`src/canonical.ts`, `ALIAS_HOSTS`). `*.workers.dev` previews and localhost are never redirected.

---

## Configuration — all in Cloudflare

### Bindings and variables

| Name | Type | Where it's set |
|---|---|---|
| `env.DB` | D1 database `manacle-db` | `wrangler.jsonc` (`database_id` is an identifier, not a secret) |
| `env.ASSETS` | Static assets | `wrangler.jsonc` |
| `env.SITE_CANONICAL_URL` | Variable — `https://manacle.net` | Cloudflare dashboard |
| `env.CONTACT_RECIPIENT_EMAIL` | Variable — e.g. `booking@manacle.net` | Cloudflare dashboard |

`keep_vars: true` in `wrangler.jsonc` stops deploys from wiping variables set in the dashboard.
Local values go in `.dev.vars` (gitignored).

### One-time setup

1. **Workers & Pages → manacle → Settings → Variables and Secrets**: add `SITE_CANONICAL_URL` = `https://manacle.net`
   and `CONTACT_RECIPIENT_EMAIL`. Use type *Secret* for anything sensitive added later (API keys).
2. **Workers & Pages → manacle → Settings → Build** (the Git connection to this repo):
   - Build command: `npm ci && npm test`
   - Deploy command: `npm run deploy` (applies pending D1 migrations, then `wrangler deploy`)
   - Production branch: `main`. Workers Builds provides its own API token; nothing to add in GitHub.
3. (Optional) seed production once:
   ```bash
   npx wrangler d1 execute DB --remote --file=./seeds/seed.sql
   ```
4. **Domains**: in **Workers & Pages → manacle → Settings → Domains & Routes** add custom domains
   `manacle.net`, `www.manacle.net`, `manacleband.com`, `www.manacleband.com` (both zones must be on Cloudflare).
   The Worker does the 301s.

### Adding a migration

```bash
npx wrangler d1 migrations create DB describe_change
```

Edit the new file in `migrations/`, test with `npm run db:migrate:local`, commit. The next Cloudflare deploy applies it.
