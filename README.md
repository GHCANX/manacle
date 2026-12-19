# MANACLE — Official Website

Serverless site for the heavy metal band **MANACLE** (Toronto), running entirely on Cloudflare:

- **Cloudflare Pages (advanced mode)** — `public/` served at the edge, `src/index.ts` (bundled to `_worker.js`) handles the API and domain redirects
- **Cloudflare D1** — shows, releases, tracks, inquiries
- **Mailgun** — outbound email (contact-form notifications)
- **Cloudflare Email Routing** — inbound email, forwarded to real inboxes (dashboard config only)
- **Cloudflare Pages Git integration** — builds and deploys on push to `main` (preview deployments are off)
- **GitHub Actions** — checks only (`npm audit`, typecheck, tests, build, migration dry-run). No Cloudflare secrets in GitHub.
- **Dependabot** — weekly dependency PRs (`.github/dependabot.yml`): minor/patch grouped, majors one per PR, security fixes immediately

No Docker. Everything runs on Node.js 22+ and Wrangler.

```
src/
  index.ts              router: 301 alias → canonical domain, security headers, API, audio, static assets
  client/player.ts      audio engine + floating dock (bundled to dist/player.js)
  routes/audio.ts       GET /audio/<key> from R2 (player only, Range support); GET /api/audio (edge-cached)
  routes/shows.ts       GET  /api/shows[?all=1]
  routes/releases.ts    GET  /api/releases   (with tracklists)
  routes/inquiries.ts   POST /api/inquiries  (JSON or form; honeypot field "website"), emails the band
  mail/mailgun.ts       outbound email via the Mailgun HTTP API
  alerts.ts             admin alert emails (errors, misconfiguration, lost notifications)
  canonical.ts          redirect logic
  headers.ts            security headers, including the Content-Security-Policy
  inquiry.ts            validation
  env.ts                binding / variable types
migrations/             D1 SQL migrations
seeds/seed.sql          sample data
public/                 static site (index.html, app.js, styles.css)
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

New uploads show up on the site within about a minute (`/api/audio` is kept in Cloudflare's edge cache for 60s,
so the bucket is listed at most once a minute per data centre). A track becomes playable as soon as its file exists.
A release with no uploaded files keeps the Bandcamp embed.

**Player-only access.** `/audio/<key>` answers only the site's own player: an `<audio>` request from a
manacle.net page (`Sec-Fetch-Dest: audio`, `Sec-Fetch-Site: same-origin`; older browsers fall back to a
same-origin `Referer`, and iOS's media stack is allowed). Opening the URL directly, `curl`, a download manager
or another site embedding the file gets a **403**. Responses are `Cache-Control: private`, so no shared cache
hands the file out. This stops casual downloads and hotlinking. It isn't DRM: headers can be forged, and
anything a browser can play it can save. Keep lossless masters out of the bucket (a 192 kbps MP3 is plenty).
A malformed `/audio/` URL is a 404.

To point one track somewhere else, set `tracks.audio_url` in D1 (migration `0003`). It overrides the path match.

## Bandcamp embed (fallback)

`public/bandcamp.js` builds Bandcamp's official embed (bundled into `app.js` by `npm run build`, so it isn't
shipped as a separate file):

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
npx wrangler d1 execute DB --remote --command "DELETE FROM products; INSERT INTO products (title, category, format, description, image_url, bandcamp_url, bandcamp_item_type, bandcamp_item_id, price_label, sort_order) VALUES ('Demonstration of Force', 'Music', 'Digital EP', 'The 2026 EP. Three tracks, as MP3, FLAC and more.', '/images/shop/demonstration-of-force.webp', 'https://manacleheavymetal.bandcamp.com/album/demonstration-of-force', 'album', 3896481451, 'Name your price', 1), ('Live (In the Moment)', 'Music', 'Digital single', 'The 2025 single, as MP3, FLAC and more.', '/images/shop/live-in-the-moment.webp', 'https://manacleheavymetal.bandcamp.com/track/live-in-the-moment', 'track', 1494439740, 'Name your price', 2), ('No Fear to Persevere', 'Music', 'Digital LP', 'Debut full-length, released 2018 on No Remorse Records. Six tracks, as MP3, FLAC and more.', '/images/shop/no-fear-to-persevere.webp', 'https://manacleheavymetal.bandcamp.com/album/no-fear-to-persevere-2', 'album', 1859837064, 'Name your price', 3), ('Demonstration of Force Shirt', 'Apparel', 'Shirt', 'Black T-shirt, white print, Gildan Heavy Cotton (100% cotton). Artwork by Florence Sofia, design by Brett Hexx, printed by Chippewar.', '/images/shop/demonstration-of-force-shirt.webp', 'https://manacleheavymetal.bandcamp.com/merch/demonstration-of-force-design', NULL, NULL, 'CA$20', 4)"
```

`/api/products` is cached for 5 minutes.

## Email

### Outbound — Mailgun

When the contact form saves an inquiry, the worker sends two emails through the
[Mailgun HTTP API](https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages)
(`src/mail/mailgun.ts`; Workers can't use SMTP):

- **Notification** to `CONTACT_RECIPIENT_EMAIL` (default `manacle@manacle.net`) with the sender's name, email,
  inquiry type and message. **Reply-To** is the sender, so hitting reply answers them directly.
- **Confirmation** to the sender ("Confirmation: We received your message") quoting what they sent.
  Its Reply-To is `CONTACT_RECIPIENT_EMAIL`, so their replies reach the band.

Both are sent independently after the response (`waitUntil` + `Promise.allSettled`), so a failed confirmation
never drops the notification. Failures are only logged, so a Mailgun outage never loses an inquiry: it's
always in D1 first. With no `MAILGUN_API_KEY` /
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

### Spam protection — Cloudflare Turnstile

The contact form uses [Turnstile](https://developers.cloudflare.com/turnstile/), Cloudflare's captcha
(usually invisible, sometimes a single checkbox). The widget loads only when the contact dialog opens, and the
worker checks its single-use token with Turnstile's `siteverify` before storing or emailing anything
(`src/turnstile.ts`). The token must also have been issued **on the host the form was posted to** and for the
widget's `contact` action, so a token from another site or widget is refused.

| Situation | Response | Stored / emailed |
|---|---|---|
| Valid token | 201 | yes |
| Missing, failed, wrong-host or wrong-action token | 403 | no |
| `siteverify` unreachable, or a bad secret | 503, "try again later" | no |
| `TURNSTILE_SECRET_KEY` not set | 503 (fails closed) | no |
| Cloudflare test secret on a non-localhost host | 503 (treated as misconfigured) | no |

The honeypot field stays as a second filter. In the browser, the **Dispatch** button is disabled while a
request is in flight and won't send until the widget has produced a token, so a double click can't burn the
single-use token.

Setup:

1. **Cloudflare dashboard → Turnstile → Add widget**: hostname `manacle.net` (add `manacle.pages.dev` if
   the form should work there too), mode **Managed**.
2. Set `TURNSTILE_SITE_KEY` (plain variable) and `TURNSTILE_SECRET_KEY` (**Secret**) on the Pages project.
   The worker adds the site key to the page, so it isn't in the code. **Both are required**: without the
   secret the form is closed.

Locally, `.dev.vars.example` ships Cloudflare's always-pass test keys; the worker accepts their results on
`localhost` only.

### Admin alerts

Problems an admin should fix are logged and **emailed through Mailgun** to `ADMIN_ALERT_EMAIL`
(default: `CONTACT_RECIPIENT_EMAIL`), from `src/alerts.ts`:

| Alert | When | What the visitor sees |
|---|---|---|
| `worker-error` | an uncaught exception anywhere | a plain 500 page |
| `api-error` | an `/api/` route throws (D1, R2 …) | 503 JSON |
| `turnstile-no-secret` | `TURNSTILE_SECRET_KEY` isn't set, so the contact form is closed | 503 |
| `turnstile-unavailable` | siteverify down, a bad secret, or a test secret in production | 503 |
| `inquiry-notification-failed` | Mailgun refused the band's copy of an inquiry. The alert quotes the whole inquiry (it's also in D1) | 201, as normal |
| `migration-missing` | `posts` / `products` table missing: a D1 migration wasn't applied | the built-in fallback |

Each alert emails **at most once an hour per Cloudflare data centre** (a marker in the edge cache), so an
outage sends one email, not one per request. Every occurrence is still in the logs: **Workers & Pages →
manacle → Logs**. Alerts need Mailgun configured; if Mailgun itself is down or its key is revoked, the alert
can't be sent either, and the logs are the only record.

**Failed deploys** can't be caught by the site's code (it never runs), so a Cloudflare notification covers them:
**Notifications → "manacle.net: production deployment failed"** (Pages Alerts, project `manacle`, Production,
Deployment failed), emailed to the account owner. A failed deploy leaves the previous deployment live.

### Inbound — Cloudflare Email Routing

Receiving needs no code: **Cloudflare Email Routing** accepts mail for `@manacle.net` and forwards it to
real inboxes. Nothing is stored by the site.

1. **Email → Email Routing** for `manacle.net` → enable. Cloudflare adds its MX and SPF records
   (leave them alone; Mailgun's records live on `mg.manacle.net`).
2. **Destination addresses** → add each inbox that should receive mail (e.g. a Gmail address) and click the
   verification link Cloudflare emails it.
3. **Routing rules** → add a custom address per mailbox, action **Send to an email** → a verified destination:

   | Custom address | Forward to |
   |---|---|
   | `booking@manacle.net` | band inbox |
   | `press@manacle.net` | band inbox |
   | catch-all (optional) | band inbox, or **Drop** |

`CONTACT_RECIPIENT_EMAIL` should be one of these routed addresses, so contact-form notifications sent by
Mailgun arrive through the same rule. To answer from `@manacle.net` rather than the destination inbox, add
Mailgun's SMTP credentials to that inbox as a "send mail as" identity.

## Security headers

The worker adds these to every response (`src/headers.ts`): HSTS, `X-Content-Type-Options`,
`Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` and a **Content-Security-Policy**:

| Directive | Allows | Why |
|---|---|---|
| `script-src` | `'self'`, `https://challenges.cloudflare.com` | `app.js`, Turnstile |
| `style-src` | `'self'`, `'unsafe-inline'` | the build inlines `styles.css` into `index.html` |
| `frame-src` | `https://challenges.cloudflare.com`, `https://bandcamp.com` | Turnstile widget, Bandcamp player |
| `media-src` | `'self'`, `https:` | `/audio/…`, or a `tracks.audio_url` on another https host |
| `img-src` / `font-src` / `connect-src` | `'self'` (+ `data:` images) | everything else is first-party |
| `frame-ancestors` / `object-src` | `'none'` | no framing of the site, no plugins |

**Adding a third party** (an analytics script, a YouTube embed, images from a CDN): add its origin to the
matching directive in `src/headers.ts`, or the browser will block it and log a CSP error in the console.

## Pages

`/` Music, `/shows` (and `/shows/<date>-<venue>` for one show), `/gallery`, `/shop`, `/about`. Every path serves
`index.html`; the worker rewrites the title, canonical URL and visible view (`src/pages.ts`), and `public/app.js`
switches views in place. Shows come from D1 `shows` (migration `0006` adds address, doors, price, bands
and a flyer). Placeholder shows are drawn when `/api/shows` can't be reached, and on `*.pages.dev`/localhost
while there are no real shows, so the styling can be checked; manacle.net never shows them.

**Press kit:** put the photos in `press-kit/`. The build zips them into `/downloads/manacle-press-kit.zip`, which the
Gallery links to. With an empty folder the zip holds a short "coming soon" note, so the link always works.

## Admin (`/admin`): news, shows and newsletters

- **Sign-in:** Cloudflare Access (Zero Trust → Access → Applications) guards `manacle.net/admin` and
  `manacle.net/api/admin`, allowing emails ending in `@manacle.net` (one-time PIN). The worker checks the Access
  token again (`src/access.ts`), so set `ACCESS_TEAM_DOMAIN` (e.g. `https://<team>.cloudflareaccess.com`) and
  `ACCESS_AUD` (the application's Audience tag). Without both, the admin answers 503.
- **Shows:** add, edit or delete shows. Flyers are uploaded to the R2 bucket `manacle-media`
  (binding `MEDIA`, served at `/media/shows/…`). A show's URL is `/shows/<date>-<venue>`.
- **News entries and shows save straight away** (deleting asks "are you sure?" first).
- **About, Shop, Gallery and Press kit tabs** (migration 0007, `src/routes/content.ts`): the About text, lineup and
  photo; each shop product's description (the rest comes from Bandcamp); gallery albums and photos (uploads go to
  `MEDIA` under `gallery/`, scaled to 2000 px in the browser); and the press kit (.zip or .pdf, up to 50 MB, under
  `press-kit/`). The public pages read them from `GET /api/site` and fall back to the built-in copy until something
  is saved. `/press-kit` always redirects to the current press kit.
- **Sending a newsletter is confirmed by email:** it first emails a 6-digit code to `ADMIN_CODE_EMAIL`
  (default `admin@manacle.net`). The send starts only when that code is typed in the dialog within 10 minutes
  (5 tries; `src/confirm.ts`).
- **Newsletters are Mailgun templates.** Create them in Mailgun (Send → Templates) on `mg.manacle.net`. The admin
  lists them, previews the active version, sends you a test, and sends to the members of `MAILGUN_LIST_ADDRESS`.
  Each template must contain a link to `%unsubscribe_url%` (Mailgun replaces it with the reader's own link;
  unsubscribed addresses are skipped on later sends).
- **Sent in batches:** at most `NEWSLETTER_DAILY_LIMIT` (default 50) newsletter emails go out per Toronto day, so the
  Mailgun quota stays free for the contact form and admin codes (`src/newsletter-batch.ts`). The first batch goes
  out when you confirm. Pages has no cron triggers (and the account's free cron slots are taken), so each later
  day's batch goes out in the background on the first site visit that day, or from the admin's "Send today's
  batch now". The admin shows progress and can stop a send.
- **Subscribers** are members of that Mailgun mailing list. The footer's Newsletter form adds them
  (`POST /api/subscribe`, Turnstile action `newsletter`). Import the Bandcamp list (Bandcamp → Tools → Mailing
  list → export) in Mailgun: Mailing lists → the list → Upload.

Locally, set `ADMIN_DEV_EMAIL` in `.dev.vars` to use `/admin` on localhost without Access.

## Licence

All rights reserved: see [`LICENSE`](LICENSE). The two web fonts in `public/fonts/` are under the SIL Open
Font License 1.1 and keep that licence.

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

**Bindings** (Production)

| Type | Variable name | Resource |
|---|---|---|
| D1 database | `DB` | `manacle-db` |
| R2 bucket | `AUDIO` | `manacle-audio` (track audio; without it the site falls back to Bandcamp's player) |
| R2 bucket | `MEDIA` | `manacle-media` (show flyers uploaded in the admin) |

**Preview deployments: off.** *Settings → Builds → Branch control → Preview branches* is **None**, so pull
requests don't get a `*.pages.dev` preview. Previews are public URLs, so this keeps unreviewed branches
off the internet. The Preview environment has no bindings or secrets either. If you turn previews back on,
give Preview its **own** D1 database (`npx wrangler d1 create manacle-db-preview`) and its own Mailgun and
Turnstile settings. Never bind `manacle-db` there, or test submissions land in the real inquiries table and
send real email. PR checks still run in GitHub Actions. Preview deployments made before the switch are still
listed under *Deployments* and can be deleted there.

**Variables and Secrets** (runtime)

| Name | Value |
|---|---|
| `SITE_CANONICAL_URL` | `https://manacle.net` |
| `CONTACT_RECIPIENT_EMAIL` | optional, default `manacle@manacle.net` |
| `ADMIN_ALERT_EMAIL` | optional, where admin alerts go; default `CONTACT_RECIPIENT_EMAIL` |
| `MAILGUN_API_KEY` | **Secret.** Mailgun sending API key |
| `MAILGUN_DOMAIN` | Mailgun sending domain, e.g. `mg.manacle.net` |
| `MAILGUN_FROM` | optional, default `MANACLE <noreply@MAILGUN_DOMAIN>` |
| `MAILGUN_API_BASE` | optional, `https://api.eu.mailgun.net` for an EU-region domain |
| `TURNSTILE_SITE_KEY` | Turnstile widget site key (public) |
| `TURNSTILE_SECRET_KEY` | **Secret.** Turnstile secret key. Required: unset = the contact form answers 503 |
| `MAILGUN_LIST_ADDRESS` | the Mailgun mailing list for the newsletter, e.g. `news@mg.manacle.net` |
| `NEWSLETTER_FROM` | optional, default `MANACLE <news@MAILGUN_DOMAIN>` |
| `NEWSLETTER_DAILY_LIMIT` | optional, most newsletter emails per day, default 50 |
| `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` | Cloudflare Access team URL and the admin application's AUD tag |
| `ADMIN_CODE_EMAIL` | optional, where admin confirmation codes go; default `admin@manacle.net` |

**Build variables** (optional, enables automatic D1 migrations on `main` builds)

| Name | Type | Value |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | API token with **Account › D1: Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Text | your account ID |

Without them, apply migrations yourself once per new migration:

```bash
npx wrangler d1 migrations apply DB --remote
```

Don't run `seeds/seed.sql` against production: it wipes the catalogue tables and loads **sample shows**
for local development. To load the shop catalogue, use the products-only command in the Shop section.

**Custom domains**: add `manacle.net`, `www.manacle.net`, `manacleband.com`, `www.manacleband.com`.
The worker does the 301s to `https://manacle.net`.

### Adding a migration

```bash
npx wrangler d1 migrations create DB describe_change
```

Edit the new file in `migrations/`, test with `npm run db:migrate:local`, commit. The next `main` build applies it (if the build token is set), or run the command above.
