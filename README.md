# MANACLE — Official Website

Serverless site for the heavy metal band **MANACLE** (Toronto), running entirely on Cloudflare:

- **Cloudflare Pages (advanced mode)** — `public/` served at the edge, `src/index.ts` (bundled to `_worker.js`) handles the API and domain redirects
- **Cloudflare D1** — shows, releases, tracks, inquiries
- **Cloudflare Pages Git integration** — builds and deploys on push to `main`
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

## Bandcamp player

`public/bandcamp.js` builds Bandcamp's official embed iframe
(`https://bandcamp.com/EmbeddedPlayer/album=<id>/size=…/bgcol=…/linkcol=…/…/transparent=true/`).

- **Inline:** the slim `size=small` player (42px tall, `artwork=none`) sits under the tracklist. It has a fixed
  height, so it never changes the single-screen layout.
- **Drawer:** "Full player & tracklist" opens a side drawer with `size=large`, `artwork=small` and `tracklist=true`.
  Closing the drawer removes the iframe, which stops playback.
- **Theme:** `bgcol=0b0b12`, `linkcol=e0362c` and `transparent=true` match the site palette. Change `THEME` in
  `bandcamp.js` to restyle.
- **Fallback:** every player has a plain "Buy on Bandcamp" link, so visitors whose blockers stop the iframe still
  have a way to listen and buy.

### Finding a release's id

1. Open the release on Bandcamp and click **Share / Embed** → **Embed this album** (or track).
2. Pick any style. The generated code contains `EmbeddedPlayer/album=3896481451/…` (or `track=…`). That number
   is the id.
3. Or view the page source and search for `"item_id":`. The id is next to `"item_type":"a"` (album) or `"t"` (track).

Store the id in D1 (`releases.bandcamp_item_type` = `album` | `track`, `releases.bandcamp_item_id`), or in the
built-in `CATALOG` in `public/app.js`.

## Domains

`manacle.net` is canonical (`SITE_CANONICAL_URL`). Requests to `manacleband.com`, `www.manacleband.com`
and `www.manacle.net` (and plain http) get a **301** to `https://manacle.net`, path and query string preserved
(`src/canonical.ts`, `ALIAS_HOSTS`). `*.pages.dev` previews and localhost are never redirected.

---

## Configuration — all in Cloudflare (Pages project)

`npm run build` writes `dist/`: the static site plus `dist/_worker.js` (Pages "advanced mode"),
which runs `src/index.ts` in front of every request. Pages ignores `wrangler.jsonc`; that file is
only used for local dev and migrations. Bindings and variables live on the Pages project.

### Workers & Pages → manacle → Settings

**Build configuration**

| Setting | Value |
|---|---|
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |

**Bindings** — add a **D1 database** binding: variable name `DB` → `manacle-db`
(for both Production and Preview).

**Variables and Secrets** (runtime)

| Name | Value |
|---|---|
| `SITE_CANONICAL_URL` | `https://manacle.net` |
| `CONTACT_RECIPIENT_EMAIL` | e.g. `booking@manacle.net` |

**Build variables** (optional, enables automatic D1 migrations on `main` builds)

| Name | Type | Value |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | API token with **Account › D1: Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Text | your account ID |

Without them, apply migrations yourself once per new migration:

```bash
npx wrangler d1 migrations apply DB --remote
```

(Optional) seed production once:

```bash
npx wrangler d1 execute DB --remote --file=./seeds/seed.sql
```

**Custom domains**: add `manacle.net`, `www.manacle.net`, `manacleband.com`, `www.manacleband.com`.
The worker does the 301s to `https://manacle.net`.

### Adding a migration

```bash
npx wrangler d1 migrations create DB describe_change
```

Edit the new file in `migrations/`, test with `npm run db:migrate:local`, commit. The next `main` build applies it (if the build token is set), or run the command above.
