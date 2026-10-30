# MANACLE — Official Website

Serverless site for the heavy metal band **MANACLE** (Toronto), running entirely on Cloudflare:

- **Cloudflare Pages (advanced mode)** — `public/` served at the edge, `src/index.ts` (bundled to `_worker.js`) handles the API and domain redirects
- **Cloudflare D1** — shows, releases, tracks, inquiries, inbound email
- **Mailgun** — outbound email (contact-form notifications)
- **Cloudflare Email Routing + an Email Worker** — inbound email (`src/email.ts`, deployed separately)
- **Cloudflare Pages Git integration** — builds and deploys on push to `main`
- **GitHub Actions** — checks only (typecheck, tests, build, migration dry-run). No Cloudflare secrets in GitHub.

No Docker. Everything runs on Node.js 22+ and Wrangler.

```
src/
  index.ts              router: 301 alias → canonical domain, security headers, API, audio, static assets
  client/player.ts      audio engine + floating dock (bundled to dist/player.js)
  routes/audio.ts       GET /audio/<key> from R2, with Range support
  routes/shows.ts       GET  /api/shows[?all=1]
  routes/releases.ts    GET  /api/releases   (with tracklists)
  routes/inquiries.ts   POST /api/inquiries  (JSON or form; honeypot field "website"), emails the band
  mail/mailgun.ts       outbound email via the Mailgun HTTP API
  mail/inbound.ts       parse (postal-mime) + store inbound email
  email.ts              Email Routing worker: store in D1, forward to EMAIL_FORWARD_TO
  canonical.ts          redirect logic
  inquiry.ts            validation
  env.ts                binding / variable types
migrations/             D1 SQL migrations
seeds/seed.sql          sample data
public/                 static site (index.html, app.js, styles.css, EPK)
test/                   vitest unit tests
wrangler.jsonc          Worker config, D1 binding, assets, nodejs_compat
wrangler.email.jsonc    Email Routing worker config (manacle-email)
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

## Audio player

Bandcamp's iframe is cross-origin and has no control API, so nothing outside it can pause, skip or seek it.
The site therefore plays music with its own `<audio>` engine (`src/client/player.ts`, bundled to `player.js`):

- **Tracklist:** each track row is a button. Clicking one starts playback right away, and the playing row shows
  animated bars. The list scrolls inside its card and keeps the active row in view.
- **Dock:** a floating bar fixed to the bottom of the screen. It slides in when playback starts and has artwork,
  title, previous/play/next, a scrub bar with elapsed and remaining time, and volume/mute (volume is remembered).
  While the dock is open the page reserves its height, so the page still never scrolls.
- **Controller:** `AudioController` owns the queue and state. It skips tracks with no audio, auto-advances, and
  restarts the current track when "previous" is pressed more than 3s in. It also supports the Media Session API
  (lock-screen and media keys) and the space bar.
- **Fallback:** a release with no hosted audio shows Bandcamp's slim embed instead. Clicking an album track cues
  it in that embed (`t=N`).

### Uploading audio

Audio lives in the R2 bucket bound as `AUDIO`. The worker serves it at `/audio/<key>` with HTTP Range
support, so seeking works. **Files are matched to tracks by name. No database edits needed.** Either layout works:

```
<any folder>/<Artist> - <Album> - NN <Title>.mp3
Demonstration Of Force/Manacle - Demonstration Of Force - 01 No Fear To Persevere.mp3

<album folder>/NN.mp3
demonstration-of-force/01.mp3
```

- **Album:** comes from the filename when it is written as `Artist - Album - NN Title`, otherwise from the folder.
  It is compared to the release title ignoring case, spaces and punctuation.
- **Track number:** `NN`. `01` and `1` both work.
- **Formats:** `.m4a`, `.aac`, `.ogg`, `.opus`, `.wav` and `.flac` also work. A 192 kbps MP3 is a good size/quality balance.

**From the dashboard:** go to **R2 → (your bucket) → Upload**, create the folder (for example `demonstration-of-force`)
and upload `01.mp3`, `02.mp3`, ….

**Or from the terminal:**
```bash
npx wrangler r2 object put <bucket>/demonstration-of-force/01.mp3 --file=./01.mp3 --content-type=audio/mpeg --remote
```

New uploads show up on the site within about a minute (`/api/audio` is cached for 60s). A track becomes playable
as soon as its file exists. A release with no uploaded files keeps the Bandcamp embed.

To point one track somewhere else, set `tracks.audio_url` in D1 (migration `0003`). It overrides the path match.

## Bandcamp embed (fallback)

`public/bandcamp.js` builds Bandcamp's official embed:

```
https://bandcamp.com/EmbeddedPlayer/album=3896481451/size=small/bgcol=0b0b12/linkcol=e0362c/artwork=none/tracklist=false/transparent=true/
```

| Flag | Value | Why |
|---|---|---|
| `size` | `small` (42px row) / `large` | `small` fits the single-screen layout |
| `bgcol` | `0b0b12` | the site's panel colour |
| `linkcol` | `e0362c` | ember red accent |
| `artwork` | `none` / `small` | the page already shows the cover |
| `tracklist` | `false` / `true` | the page renders its own tracklist |
| `transparent` | `true` | lets the card background show through |
| `t` | `N` | cues album track N |

The iframe uses `loading="lazy"`, `allow="autoplay; encrypted-media"`, `frameborder="0"` and `seamless`.
Bandcamp doesn't let embeds hide its own logo or buy links, which is one more reason the native player is the
primary one.

**Finding an id:** on the release page, open **Share / Embed** → **Embed this album**. The code contains
`EmbeddedPlayer/album=<id>` (or `track=<id>`). The page source also has it as `"item_id":`. Store it in
`releases.bandcamp_item_type` / `releases.bandcamp_item_id`, or in `CATALOG` in `public/app.js`.

## Shop (Bandcamp storefront)

`/shop` lists what's for sale. **Bandcamp is the store:** the site has no cart, prices or payment of its own.
Each product's **Buy on Bandcamp** button opens that item's Bandcamp page in a new tab, where Bandcamp handles
the cart, payment (card / PayPal), shipping, tax and download codes. No card data ever touches this site.

- **Music** (`bandcamp_item_type` + `bandcamp_item_id` set) also shows Bandcamp's slim player as a preview,
  themed like the fallback embed below. The iframe is only created while `/shop` is on screen.
- **Merch** can't be embedded (Bandcamp only embeds albums and tracks), so it shows the photo + buy button.

The shop lists only what's for sale on Bandcamp. Right now that's three digital releases, all "name your price":
*Demonstration of Force* (EP), *Live (In the Moment)* (single) and *No Fear to Persevere* (LP). There's no
merch or physical edition on Bandcamp yet (`/merch` redirects to the latest album).

Products live in D1 `products` (migration `0005`); `public/app.js` has a built-in copy used until the table has rows.
Product artwork is Bandcamp's own (`https://f4.bcbits.com/img/a<art_id>_0.jpg`), saved as
`public/images/shop/<slug>.webp` with `-800`, `-600` and `-160` copies. The sidebar's category filters only
appear once there's more than one category.

| Column | Example |
|---|---|
| `title`, `format`, `description` | `Demonstration of Force`, `Digital EP`, … |
| `category` | `Music`, `Apparel` or `Accessories` |
| `image_url` | `/images/shop/demonstration-of-force.webp` (any aspect ratio; it's letterboxed) |
| `bandcamp_url` | the item's own Bandcamp page (`/album/…`, `/track/…` or `/merch/…`), so the fan lands on its buy button |
| `bandcamp_item_type` / `bandcamp_item_id` | music only, e.g. `album` / `3896481451` |
| `price_label` | optional hint (`Name your price`, `$25`). Bandcamp's price is what's charged |
| `sold_out` | `1` shows "Sold out · View on Bandcamp" |
| `sort_order` | lower first |

Load the current catalogue into production (the `products` part of the seed, without touching shows or releases):

```bash
npx wrangler d1 execute DB --remote --command "DELETE FROM products; INSERT INTO products (title, category, format, description, image_url, bandcamp_url, bandcamp_item_type, bandcamp_item_id, price_label, sort_order) VALUES ('Demonstration of Force', 'Music', 'Digital EP', 'The 2026 EP. Three tracks, as MP3, FLAC and more.', '/images/shop/demonstration-of-force.webp', 'https://manacleheavymetal.bandcamp.com/album/demonstration-of-force', 'album', 3896481451, 'Name your price', 1), ('Live (In the Moment)', 'Music', 'Digital single', 'The 2025 single, as MP3, FLAC and more.', '/images/shop/live-in-the-moment.webp', 'https://manacleheavymetal.bandcamp.com/track/live-in-the-moment', 'track', 1494439740, 'Name your price', 2), ('No Fear to Persevere', 'Music', 'Digital LP', 'Debut full-length, released 2018 on No Remorse Records. Six tracks, as MP3, FLAC and more.', '/images/shop/no-fear-to-persevere.webp', 'https://manacleheavymetal.bandcamp.com/album/no-fear-to-persevere-2', 'album', 1859837064, 'Name your price', 3)"
```

`/api/products` is cached for 5 minutes.

## Email

### Outbound — Mailgun

When the contact form saves an inquiry, the worker emails it to `CONTACT_RECIPIENT_EMAIL` through the
[Mailgun HTTP API](https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages)
(`src/mail/mailgun.ts`; Workers can't use SMTP). **Reply-To** is the sender, so hitting reply in your mail
client answers them directly. Sending happens after the response (`waitUntil`) and failures are only logged,
so a Mailgun outage never loses an inquiry: it's always in D1 first. With no `MAILGUN_API_KEY` /
`MAILGUN_DOMAIN` set, nothing is sent.

Setup:

1. In Mailgun, add a sending domain. Use a subdomain such as **`mg.manacle.net`**, so its SPF/MX records
   don't clash with Cloudflare Email Routing on the root domain.
2. Add the DNS records Mailgun lists (SPF `TXT`, DKIM `TXT`, optional tracking `CNAME`) in
   **Cloudflare → DNS** for `manacle.net`, with the proxy **off** (grey cloud). Wait for Mailgun to verify.
3. Create a **Sending API key** (Mailgun → Domain settings → Sending keys).
4. Set the variables below on the Pages project (`MAILGUN_API_KEY` as a **Secret**).

`sendMail()` can be reused for any other outbound email (e.g. an admin reply tool); pass it
`mailgunConfig(env)` and `{ to, subject, text, html?, replyTo?, tags? }`.

### Inbound — Cloudflare Email Routing

Pages can't receive email, so a small separate Worker, **`manacle-email`** (`src/email.ts`), does. For each
message Email Routing hands it, it:

1. parses it with [postal-mime](https://github.com/postalsys/postal-mime) and stores it in D1
   `inbound_emails` (migration `0006`: sender, recipient, subject, text/HTML body, Message-ID, In-Reply-To),
2. forwards the original to `EMAIL_FORWARD_TO` (if set), so it still lands in a normal inbox.

If storing fails the message is still forwarded; if it can't be stored *or* forwarded, the worker throws so
Email Routing reports a failure instead of silently dropping it.

Setup:

1. **Email → Email Routing** for `manacle.net` → enable. Cloudflare adds its MX and SPF records.
2. **Destination addresses** → add and verify the inbox that should get copies (e.g. a Gmail address).
3. Apply the migration (`npm run db:migrate:remote`, or let the `main` build do it), then deploy the worker:

   ```bash
   npm run deploy:email
   ```

4. **Workers & Pages → manacle-email → Settings → Variables**: `EMAIL_FORWARD_TO` = the verified address.
5. **Email Routing → Routing rules**: for `booking@manacle.net` (and any others, or the **catch-all**),
   action **Send to a Worker** → `manacle-email`.

Since `CONTACT_RECIPIENT_EMAIL` is a routed address, contact-form notifications sent by Mailgun come back in
through this worker too, so they're stored and forwarded like any other mail.

Read what's arrived:

```bash
npx wrangler d1 execute DB --remote --command "SELECT id, received_at, from_address, subject FROM inbound_emails WHERE status = 'new' ORDER BY received_at DESC"
```

Try it locally with `npx wrangler dev -c wrangler.email.jsonc`, then post a raw message to
`http://localhost:8787/cdn-cgi/handler/email?from=a@example.com&to=booking@manacle.net`
(`curl --data-binary @message.eml`).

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
| `MAILGUN_API_KEY` | **Secret.** Mailgun sending API key |
| `MAILGUN_DOMAIN` | Mailgun sending domain, e.g. `mg.manacle.net` |
| `MAILGUN_FROM` | optional, default `MANACLE <noreply@MAILGUN_DOMAIN>` |
| `MAILGUN_API_BASE` | optional, `https://api.eu.mailgun.net` for an EU-region domain |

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
