import { bandcampPlayer } from './bandcamp.js';
import { AudioController, mountDock, playable, versioned } from './player.js';

// Built-in catalog (from Bandcamp). Used when the API has no releases yet.
const BANDCAMP = 'https://manacleheavymetal.bandcamp.com';
const CATALOG = [
  {
    title: 'Demonstration of Force', release_year: 2026, kind: 'EP',
    cover_art_url: '/images/demonstration-of-force.webp',
    bandcamp_url: `${BANDCAMP}/album/demonstration-of-force`,
    bandcamp_item: { type: 'album', id: 3896481451 },
    tracks: [['No Fear to Persevere', 244], ['Power', 259], ['Live (In the Moment)', 203]],
  },
  {
    title: 'No Fear to Persevere', release_year: 2018, kind: 'LP · No Remorse Records',
    cover_art_url: '/images/no-fear-to-persevere.webp',
    bandcamp_url: `${BANDCAMP}/album/no-fear-to-persevere-2`,
    bandcamp_item: { type: 'album', id: 1859837064 },
    tracks: [['Fight for Your Life', 292], ['Tears of Wrath', 262], ["Journey's End", 391],
      ['Live Fast, Die Fast', 243], ['Witches Hallow', 283], ['Stand Tall', 264]],
  },
].map((r) => ({ ...r, tracks: r.tracks.map(([title, duration_seconds]) => ({ title, duration_seconds })) }));

const $ = (id) => document.getElementById(id);

// Resized copies sit next to each cover: <name>-600.webp and <name>-160.webp (thumbnails).
const RESIZED = /^\/images\/(shop\/[a-z0-9-]+|demonstration-of-force|no-fear-to-persevere|logo)\.webp$/;
const COVER_SIZES = '(max-width: 900px) 90vw, 40vw';
const thumb = (src) => versioned(RESIZED.test(src) ? src.replace(/\.webp$/, '-160.webp') : src);
function setCover(img, src) {
  // Already showing it (e.g. the first cover, which ships in the HTML): resetting src/srcset
  // would make the browser re-evaluate the image and push LCP back.
  if (img.getAttribute('src') === versioned(src)) return;
  // srcset/sizes first, so the browser picks one file instead of fetching src too.
  if (RESIZED.test(src) && !src.startsWith('/images/logo')) {
    img.sizes = COVER_SIZES;
    img.srcset = ['600', '800'].map((w) => `${versioned(src.replace(/\.webp$/, `-${w}.webp`))} ${w}w`).concat(`${versioned(src)} 1200w`).join(', ');
  } else {
    img.removeAttribute('srcset');
  }
  img.src = versioned(src);
}
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
};
const link = (href, text, className = 'btn small') =>
  href ? el('a', { href, textContent: text, className, target: '_blank', rel: 'noopener' }) : null;
const mmss = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.statusText);
  return res.json();
}

// ---------- Releases ----------
let releases = CATALOG;
let current = 0;

// API rows carry bandcamp_item_type / bandcamp_item_id columns.
const withItem = (r) => (r.bandcamp_item || !r.bandcamp_item_id ? r
  : { ...r, bandcamp_item: { type: r.bandcamp_item_type, id: r.bandcamp_item_id } });

// ---------- Playback ----------
// Tracks with audio_url play through the native engine + dock. Releases with no hosted
// audio fall back to the slim Bandcamp embed; clicking a track cues it there (t=N).
const player = new AudioController();
mountDock($('dock'), player);

const hasAudio = (r) => r.tracks.some(playable);

function renderPlayer(r, cue) {
  const frame = hasAudio(r) ? null : bandcampPlayer(r, 'slim', cue);
  $('player').hidden = !frame;
  $('player-frame').replaceChildren(...(frame ? [frame] : []));
  $('buy').href = r.bandcamp_url ?? 'https://manacleheavymetal.bandcamp.com/music';
}

function playTrack(r, i) {
  if (playable(r.tracks[i])) player.play(r, i);
  else if (r.bandcamp_item?.type === 'album') renderPlayer(r, i + 1);
}

// Marks the active/playing row without rebuilding the list.
function syncTracklist() {
  const s = player.state;
  const r = releases[current];
  for (const [i, li] of [...$('feature-tracks').children].entries()) {
    const active = s.release === r && s.index === i;
    li.classList.toggle('is-active', active);
    li.classList.toggle('is-playing', active && s.playing);
    li.querySelector('button').setAttribute('aria-current', active ? 'true' : 'false');
    // Keep the active row visible inside the scrolling tracklist (scrolls the list, not the page).
    if (active && !li.dataset.wasActive) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    li.dataset.wasActive = active ? '1' : '';
  }
}
player.addEventListener('change', syncTracklist);
// The list shrinks when the dock opens (or the window resizes); keep the active row in view.
new ResizeObserver(() => {
  $('feature-tracks').querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
}).observe($('feature-tracks'));

function feature(index) {
  const r = releases[index];
  current = index;
  setCover($('feature-cover'), r.cover_art_url ?? '/images/logo.webp');
  $('feature-cover').alt = `${r.title} cover art`;
  $('feature-meta').textContent = [r.release_year, r.kind].filter(Boolean).join(' · ');
  $('feature-title').textContent = r.title;
  // Cueing in the Bandcamp embed only applies when the embed is shown (no hosted audio).
  const canCue = !hasAudio(r) && r.bandcamp_item?.type === 'album';
  $('feature-tracks').replaceChildren(...r.tracks.map((t, i) =>
    el('li', {}, el('button', {
      type: 'button',
      className: 'track',
      disabled: !(playable(t) || canCue),
      title: playable(t) ? `Play ${t.title}` : `Cue ${t.title} in the Bandcamp player`,
      onclick: () => playTrack(r, i),
    },
    el('span', { className: 'num', textContent: String(i + 1).padStart(2, '0') }),
    el('span', { className: 'eq', ariaHidden: 'true' }, el('i'), el('i'), el('i')),
    el('span', { className: 'name', textContent: t.title }),
    el('time', { textContent: mmss(t.duration_seconds) })))));
  const total = r.tracks.reduce((n, t) => n + (t.duration_seconds ?? 0), 0);
  $('feature-runtime').textContent = `${r.tracks.length} track${r.tracks.length === 1 ? '' : 's'} · ${mmss(total)}`;
  $('play-all').hidden = !hasAudio(r);
  $('play-all').onclick = () => playTrack(r, r.tracks.findIndex(playable));
  // Only releases with neither hosted audio nor an embed need a big outbound button.
  $('feature-actions').replaceChildren(...[
    !hasAudio(r) && !r.bandcamp_item ? link(r.bandcamp_url, 'Listen on Bandcamp', 'btn primary') : null,
    link(r.spotify_url, 'Spotify', 'btn'),
  ].filter(Boolean));
  for (const [i, b] of [...$('shelf').children].entries()) b.setAttribute('aria-current', String(i === index));
  renderPlayer(r);
  syncTracklist();
}

function renderShelf() {
  $('shelf').replaceChildren(...releases.map((r, i) =>
    el('button', { type: 'button', onclick: () => feature(i) },
      el('img', { src: thumb(r.cover_art_url ?? '/images/logo.webp'), alt: '', loading: 'lazy' }),
      el('strong', { textContent: r.title }), el('small', { textContent: String(r.release_year) }))));
  feature(0);
}

// ---------- News feed ----------
const POSTS = [
  { published_at: '2026', title: 'Demonstration of Force out now',
    body: 'Our new EP is streaming and available on Bandcamp.',
    link_url: `${BANDCAMP}/album/demonstration-of-force`, link_label: 'Listen on Bandcamp' },
];

// Each entry is one card linking elsewhere (posted from the admin, /admin).
function renderPost(p) {
  // A bare year ('2026') is shown as-is; full dates as 'Oct 29, 2026'.
  const date = p.published_at.length === 4 ? p.published_at
    : new Date(`${p.published_at.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
  const external = !p.link_url.startsWith('/');
  return el('a', { className: 'post', href: p.link_url, ...(external ? { target: '_blank', rel: 'noopener' } : {}) },
    el('time', { dateTime: p.published_at, textContent: date }),
    el('h3', { textContent: p.title }),
    p.body ? el('p', { textContent: p.body }) : null,
    el('span', { className: 'post-link', textContent: `${p.link_label || 'Read more'}${external ? ' ↗' : ''}` }));
}

async function loadPosts() {
  let rows = [];
  try { rows = await getJSON('/api/posts'); } catch { /* fall back to built-in posts */ }
  $('posts').replaceChildren(...(rows.length ? rows : POSTS).map(renderPost));
}

// Audio uploaded to the R2 bucket as "<release-slug>/<NN>.mp3" is picked up automatically
// (e.g. demonstration-of-force/01.mp3). A track's own audio_url from D1 takes precedence.
const slugify = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function attachAudio(list) {
  let index;
  try { index = await getJSON('/api/audio'); } catch { return list; }
  return list.map((r) => ({
    ...r,
    tracks: r.tracks.map((t, i) => ({
      ...t,
      audio_url: t.audio_url || index[`${slugify(r.title)}/${t.track_number ?? i + 1}`] || null,
    })),
  }));
}

async function loadReleases() {
  try {
    const rows = await getJSON('/api/releases');
    if (rows.length) releases = rows.map(withItem);
  } catch { /* keep built-in catalog */ }
  releases = await attachAudio(releases);
  renderShelf();
  renderProductPlayer();
}

// ---------- Dialogs: Contact and Newsletter ----------
// Cloudflare Turnstile: the script loads the first time a form dialog opens, then each form gets its
// own widget (action 'contact' or 'newsletter', checked by the worker). With no site key (local dev
// without one) the widget is skipped and the worker doesn't ask for a token either.
let turnstileReady = null;
function loadTurnstile() {
  turnstileReady ??= new Promise((resolve, reject) => {
    window.onTurnstileLoad = () => resolve(window.turnstile);
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
    s.async = true;
    s.onerror = () => { turnstileReady = null; reject(new Error('Turnstile failed to load')); };
    document.head.append(s);
  });
  return turnstileReady;
}

function closeOnBackdrop(dialog) {
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  for (const b of dialog.querySelectorAll('[data-close]')) b.addEventListener('click', () => dialog.close());
}

/** Wires a form dialog: opens from `openers`, renders its captcha on first open, posts JSON to `endpoint`. */
function formDialog({ dialog, form, status, captcha, action, endpoint, openers, done }) {
  let widget = null;
  const open = () => {
    dialog.showModal();
    if (!captcha.dataset.sitekey || widget !== null) return;
    widget = false;
    loadTurnstile()
      .then((t) => { widget = t.render(captcha, { sitekey: captcha.dataset.sitekey, theme: 'dark', action }); })
      .catch(() => { widget = null; status.textContent = 'The verification check could not load. Please try again.'; });
  };
  for (const b of document.querySelectorAll(openers)) b.addEventListener('click', open);
  closeOnBackdrop(dialog);
  const submit = form.querySelector('[type="submit"]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // One request at a time: a second click would send the same single-use token and be refused.
    if (submit.disabled) return;
    // Don't send before the widget has a token; the worker would only refuse it.
    if (captcha.dataset.sitekey && !(widget && window.turnstile.getResponse(widget))) {
      status.textContent = 'Please complete the verification first.';
      return;
    }
    submit.disabled = true;
    status.textContent = 'Sending…';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    }).catch(() => null);
    submit.disabled = false;
    // Tokens are single-use, so get a fresh one for any further attempt.
    if (widget) window.turnstile.reset(widget);
    if (res?.ok) {
      form.reset();
      status.textContent = done;
    } else {
      const body = await res?.json().catch(() => null);
      status.textContent = body?.errors ? Object.values(body.errors).join(' ') : body?.error ?? 'Something went wrong. Please try again.';
    }
  });
}

formDialog({
  dialog: $('contact'), form: $('inquiry-form'), status: $('form-status'), captcha: $('turnstile'),
  action: 'contact', endpoint: '/api/inquiries', openers: '[data-open-contact]', done: 'Received. We will be in touch.',
});
$('close-contact').addEventListener('click', () => $('contact').close());
const newsletterForm = $('newsletter-form');
formDialog({
  dialog: $('newsletter'), form: newsletterForm, status: newsletterForm.querySelector('.form-status'),
  captcha: $('turnstile-newsletter'), action: 'newsletter', endpoint: '/api/subscribe', openers: '[data-open-newsletter]',
  done: "You're on the list. Thanks for subscribing.",
});

// Lightbox for show flyers and venue photos.
const lightbox = $('lightbox');
closeOnBackdrop(lightbox);
function enlarge(src, alt) {
  const img = lightbox.querySelector('img');
  img.src = src;
  img.alt = alt;
  lightbox.showModal();
}

// ---------- Shows ----------
// Upcoming shows from D1 (added in the admin). Placeholder shows appear when the API can't be
// reached, and on preview/local hosts while there are no real shows, so the styling can be checked.
// manacle.net itself never shows them.
const PH_FLYER = '/images/shows/placeholder-flyer.svg';
const PLACEHOLDER_SHOWS = [
  { slug: '2027-02-13-hard-luck-bar', date: '2027-02-13', title: 'Winter Warlords', venue: 'Hard Luck Bar', city: 'Toronto, ON', country: 'Canada',
    address: '1606 Dundas St W, Toronto, ON', doors: '8:00 PM', price: '$15 advance / $20 door',
    ticket_url: 'https://example.com/tickets', status: 'upcoming',
    description: 'Placeholder show for styling. MANACLE headline a night of traditional heavy metal with three local bands.\n\nAll ages. Merch table open all night.',
    bands: 'Manacle\nSample Band One\nSample Band Two\nSample Band Three', flyer_url: PH_FLYER },
  { slug: '2027-03-20-the-rivoli', date: '2027-03-20', title: null, venue: 'The Rivoli', city: 'Toronto, ON', country: 'Canada',
    address: '334 Queen St W, Toronto, ON', doors: '7:30 PM', price: '$20', ticket_url: null, status: 'selling_fast',
    description: 'Placeholder show for styling. No flyer and no ticket link, to show both are optional.',
    bands: 'Sample Headliner\nManacle\nSample Opener', flyer_url: null },
  { slug: '2027-04-18-keep-it-true-festival', date: '2027-04-18', title: 'Keep It True XXVII', venue: 'Keep It True Festival',
    city: 'Lauda-Königshofen', country: 'Germany', address: 'Tauberhalle, Lauda-Königshofen, Germany', doors: '2:00 PM',
    price: '€99 weekend pass', ticket_url: 'https://example.com/tickets', status: 'confirmed',
    description: 'Placeholder show for styling. A festival date with a long bill.',
    bands: 'Sample Festival Headliner\nSample Band Two\nManacle\nSample Band Four\nSample Band Five', flyer_url: PH_FLYER },
];
const STATUS_LABELS = { sold_out: 'Sold out', cancelled: 'Cancelled' };
let shows = null; // null until loaded
let showsPromise = null;
const showName = (s) => s.title || s.venue || 'MANACLE live';
// Every show field is optional: a show without a date reads "TBA".
const showDay = (d, opts, tba = 'TBA') => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts }) : tba);
// Venue, street address (or city when there's none) and country, without repeating a part already in the address.
const fullAddress = (s) => [s.venue, s.address || s.city, s.country]
  .filter((part, i, all) => part && !all.slice(0, i).some((p) => p && p.toLowerCase().includes(part.toLowerCase()))).join(', ');
const mapsUrl = (s) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress(s))}`;

function loadShows() {
  const preview = /\.pages\.dev$|^localhost$|^127\.0\.0\.1$/.test(location.hostname);
  showsPromise ??= getJSON('/api/shows').then(
    (rows) => { shows = rows.length || !preview ? rows : PLACEHOLDER_SHOWS; },
    () => { shows = PLACEHOLDER_SHOWS; });
  return showsPromise;
}

// The flyer is optional: without one the Shows view drops its flyer column (.no-flyer).
function setFlyer(s) {
  const zoom = $('show-flyer-zoom');
  const img = $('show-flyer');
  zoom.hidden = !s?.flyer_url;
  $('view-shows').classList.toggle('no-flyer', !s?.flyer_url);
  if (!s?.flyer_url) return;
  img.src = s.flyer_url;
  img.alt = `${showName(s)} flyer`;
  zoom.onclick = () => enlarge(s.flyer_url, img.alt);
}

function renderShowList() {
  $('show-detail').hidden = true;
  $('show-list-pane').hidden = false;
  if (!shows.length) {
    $('show-list').replaceChildren(el('li', { className: 'empty' },
      el('p', { textContent: 'No shows announced right now.' }),
      el('button', { type: 'button', className: 'btn primary', textContent: 'Get notified by email',
        onclick: () => document.querySelector('[data-open-newsletter]').click() })));
    setFlyer(null);
    return;
  }
  $('show-list').replaceChildren(...shows.map((s) =>
    el('li', { className: 'show-item', onmouseenter: () => s.flyer_url && setFlyer(s) }, el('a', { href: `/shows/${s.slug}`, className: 'show-row', onfocus: () => s.flyer_url && setFlyer(s),
      onclick: (e) => navigate(e, `/shows/${s.slug}`) },
    el('time', { className: 'show-date', dateTime: s.date },
      el('span', { textContent: showDay(s.date, { month: 'short' }, 'Date') }),
      el('strong', { textContent: showDay(s.date, { day: 'numeric' }) }),
      el('small', { textContent: showDay(s.date, { year: 'numeric' }, '') })),
    el('span', { className: 'show-what' },
      el('strong', { textContent: showName(s) }),
      el('small', { textContent: [s.title ? s.venue : null, s.city].filter(Boolean).join(' · ') })),
    STATUS_LABELS[s.status] ? el('span', { className: `show-status ${s.status}`, textContent: STATUS_LABELS[s.status] }) : null,
    el('span', { className: 'show-arrow', ariaHidden: 'true', textContent: '→' })),
    ticketsButton(s, 'small'))));
  setFlyer(shows.find((x) => x.flyer_url));
}

// "Get tickets" for a show that has a ticket link and isn't sold out or cancelled; otherwise nothing.
function ticketsButton(s, size = '') {
  if (!s.ticket_url || s.status === 'cancelled' || s.status === 'sold_out') return null;
  return el('a', { className: `btn primary tickets ${size}`.trim(), href: s.ticket_url, target: '_blank', rel: 'noopener',
    textContent: 'Get tickets ↗', ariaLabel: `Get tickets for ${showName(s)} (opens in a new tab)` });
}

async function renderShowDetail(slug) {
  $('show-list-pane').hidden = true;
  const box = $('show-detail');
  box.hidden = false;
  let s = shows.find((x) => x.slug === slug);
  if (!s) s = await getJSON(`/api/shows/${slug}`).catch(() => null); // a past show isn't in the upcoming list
  const back = el('a', { href: '/shows', className: 'link-btn muted back', textContent: '← All shows', onclick: (e) => navigate(e, '/shows') });
  if (!s) {
    setFlyer(null);
    box.replaceChildren(back, el('h2', { className: 'title', textContent: 'Show not found' }),
      el('p', { className: 'muted', textContent: 'This show may have been moved or removed.' }));
    return;
  }
  document.title = `${showName(s)} · ${showDay(s.date, { month: 'short', day: 'numeric', year: 'numeric' }, 'Date TBA')} | MANACLE`;
  setFlyer(s);
  const line = (cls, ...children) => el('p', { className: `show-line ${cls}` }, ...children);
  box.replaceChildren(...[
    back,
    el('div', { className: 'show-head' }, el('h2', { className: 'title', textContent: showName(s) }), ticketsButton(s)),
    STATUS_LABELS[s.status] ? el('p', { className: `show-status ${s.status}`, textContent: STATUS_LABELS[s.status] }) : null,
    line('date', el('time', { dateTime: s.date, textContent: showDay(s.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }, 'Date TBA') }),
      s.doors ? ` · Doors ${s.doors}` : ''),
    fullAddress(s) ? line('where', el('a', { className: 'map-link', href: mapsUrl(s), target: '_blank', rel: 'noopener', title: 'Open in Google Maps',
      textContent: `${fullAddress(s)} ↗` })) : null,
  ].filter(Boolean));
  box.scrollTop = 0;
}

async function renderShows() {
  if (!shows) await loadShows();
  const slug = /^\/shows\/([a-z0-9-]+)$/.exec(location.pathname)?.[1];
  if (slug) await renderShowDetail(slug);
  else renderShowList();
}

// ---------- Views (Music / Shows / Gallery / Shop / About) ----------
// Path routes (/, /shows, /shows/<slug>, /gallery, /shop, /about) swap the stage in place: no reload,
// and on desktop the page never scrolls. The Worker serves the same HTML for each path, with the
// right view already shown.
const VIEWS = ['music', 'shows', 'gallery', 'shop', 'about'];
const TITLES = { music: 'MANACLE | Toronto Heavy Metal', shows: 'Shows | MANACLE', gallery: 'Gallery | MANACLE',
  shop: 'Shop | MANACLE', about: 'About | MANACLE' };
function showView() {
  const name = location.pathname.split('/')[1] || 'music';
  const view = VIEWS.includes(name) ? name : 'music';
  document.title = TITLES[view];
  if (view === 'shows') renderShows();
  for (const v of VIEWS) {
    $(`view-${v}`).hidden = v !== view;
    const side = $(`side-${v}`); // Shows has no sidebar: its view spans the full width
    if (side) side.hidden = v !== view;
  }
  renderProductPlayer();
  for (const a of document.querySelectorAll('.views [data-view]')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
function navigate(e, path) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (path !== location.pathname) history.pushState(null, '', path);
  showView();
}
for (const a of document.querySelectorAll('a[data-view]')) a.addEventListener('click', (e) => navigate(e, a.pathname));
addEventListener('popstate', showView);

// External links dropdown: close on outside click, Escape or after picking a link.
const external = $('external');
document.addEventListener('click', (e) => { if (!external.contains(e.target)) external.open = false; });
external.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && external.open) { external.open = false; external.querySelector('summary').focus(); }
});
for (const a of external.querySelectorAll('a')) a.addEventListener('click', () => { external.open = false; });

// Mobile menu toggle (the CSS shows it only on narrow screens): same closing rules as External,
// and it closes when the window widens to the desktop layout.
const navToggle = $('nav-toggle');
const siteNav = $('site-nav');
const setNav = (open) => navToggle.setAttribute('aria-expanded', String(open));
navToggle.addEventListener('click', () => setNav(navToggle.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('click', (e) => {
  if (!navToggle.contains(e.target) && !siteNav.contains(e.target)) setNav(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') { setNav(false); navToggle.focus(); }
});
for (const a of siteNav.querySelectorAll('a')) a.addEventListener('click', () => setNav(false));
matchMedia('(max-width: 1399px), (max-height: 560px)').addEventListener('change', (e) => { if (!e.matches) setNav(false); });

// ---------- Gallery ----------
// Photos and albums are managed in /admin (loadSite); this built-in list is used until that has photos.
let GALLERY = [
  { src: '/images/demonstration-of-force.webp', album: '2026', caption: 'Demonstration of Force (2026), cover art' },
  { src: '/images/no-fear-to-persevere.webp', album: '2018', caption: 'No Fear to Persevere (2018), cover art' },
  { src: '/images/logo.webp', album: 'Logos', caption: 'Manacle logo' },
];
// Year albums newest first, then named albums.
const albumOrder = (a, b) => (/^\d+$/.test(b) - /^\d+$/.test(a)) || (/^\d+$/.test(a) ? b.localeCompare(a) : a.localeCompare(b));
let ALBUMS = [];
function setGallery(items) {
  GALLERY = items;
  ALBUMS = ['All', ...[...new Set(GALLERY.map((g) => g.album))].sort(albumOrder)];
}
setGallery(GALLERY);
let galleryAlbum = 'All';
let galleryItems = GALLERY;

function showPhoto(i) {
  const g = galleryItems[i];
  if (!g) return;
  setCover($('gallery-image'), g.src);
  $('gallery-image').alt = g.caption;
  $('gallery-caption').textContent = g.caption;
  for (const [j, b] of [...$('gallery-thumbs').children].entries()) b.setAttribute('aria-current', String(j === i));
}

function renderGallery() {
  $('gallery-albums').replaceChildren(...ALBUMS.map((a) => {
    const n = a === 'All' ? GALLERY.length : GALLERY.filter((g) => g.album === a).length;
    return el('button', { type: 'button', ariaPressed: String(a === galleryAlbum),
      onclick: () => { galleryAlbum = a; renderGallery(); } },
    el('span', { textContent: a }), el('small', { textContent: String(n) }));
  }));
  galleryItems = GALLERY.filter((g) => galleryAlbum === 'All' || g.album === galleryAlbum);
  $('gallery-count').textContent = `· ${galleryAlbum === 'All' ? '' : `${galleryAlbum} · `}${galleryItems.length}`;
  $('gallery-thumbs').replaceChildren(...galleryItems.map((g, i) =>
    el('button', { type: 'button', ariaLabel: g.caption, onclick: () => showPhoto(i) },
      el('img', { src: thumb(g.src), alt: '', loading: 'lazy' }))));
  showPhoto(0);
}

// ---------- Shop ----------
// Bandcamp is the store: every product links to its Bandcamp page, where the cart, payment and
// download happen, and shows Bandcamp's player as a preview. The list comes from the D1 `products`
// table; this built-in copy mirrors what's on Bandcamp and is used until that has rows.
// Artwork is Bandcamp's, saved as public/images/shop/<slug>.webp with -800/-600/-160 sizes.
let products = [
  { title: 'Demonstration of Force', category: 'Music', format: 'Digital EP', image: '/images/shop/demonstration-of-force.webp',
    description: 'The 2026 EP. Three tracks, as MP3, FLAC and more.', price: 'Name your price',
    bandcamp_url: `${BANDCAMP}/album/demonstration-of-force`, bandcamp_item: { type: 'album', id: 3896481451 } },
  { title: 'Live (In the Moment)', category: 'Music', format: 'Digital single', image: '/images/shop/live-in-the-moment.webp',
    description: 'The 2025 single, as MP3, FLAC and more.', price: 'Name your price',
    bandcamp_url: `${BANDCAMP}/track/live-in-the-moment`, bandcamp_item: { type: 'track', id: 1494439740 } },
  { title: 'No Fear to Persevere', category: 'Music', format: 'Digital LP', image: '/images/shop/no-fear-to-persevere.webp',
    description: 'Debut full-length, released 2018 on No Remorse Records. Six tracks, as MP3, FLAC and more.', price: 'Name your price',
    bandcamp_url: `${BANDCAMP}/album/no-fear-to-persevere-2`, bandcamp_item: { type: 'album', id: 1859837064 } },
  { title: 'Demonstration of Force Shirt', category: 'Apparel', format: 'Shirt', image: '/images/shop/demonstration-of-force-shirt.webp',
    description: 'Black T-shirt, white print, Gildan Heavy Cotton (100% cotton). Artwork by Florence Sofia, design by Brett Hexx, printed by Chippewar.', price: 'CA$20',
    bandcamp_url: `${BANDCAMP}/merch/demonstration-of-force-design`, bandcamp_item: null },
];
let shopCategory = 'All';
let product = null;

// API rows use the D1 column names.
const fromRow = (r) => ({
  title: r.title, category: r.category, format: r.format, description: r.description ?? '',
  image: r.image_url ?? '/images/logo.webp', bandcamp_url: r.bandcamp_url, price: r.price_label,
  sold_out: Boolean(r.sold_out),
  bandcamp_item: r.bandcamp_item_id ? { type: r.bandcamp_item_type, id: r.bandcamp_item_id } : null,
});

// Music products play through the site's own player when their tracks are hosted: an album is matched
// to the release of the same title, a single to the album track of the same name.
function productAudio(p) {
  if (!p?.bandcamp_item) return null;
  const key = slugify(p.title);
  const release = releases.find((r) => slugify(r.title) === key);
  if (release?.tracks.some(playable)) return { release, indexes: release.tracks.map((_, i) => i) };
  for (const r of releases) {
    const i = r.tracks.findIndex((t) => slugify(t.title) === key && playable(t));
    if (i >= 0) return { release: r, indexes: [i] };
  }
  return null;
}

function syncProductTracks() {
  const s = player.state;
  for (const li of $('product-tracks').children) {
    const active = s.release === li.release && s.index === li.index;
    li.classList.toggle('is-active', active);
    li.classList.toggle('is-playing', active && s.playing);
  }
}
player.addEventListener('change', syncProductTracks);

// The Bandcamp iframe is only built while the shop is on screen, so other pages never load Bandcamp.
function renderProductPlayer() {
  const onShop = product && !$('view-shop').hidden;
  const audio = onShop ? productAudio(product) : null;
  $('product-tracks').hidden = !audio;
  $('product-tracks').replaceChildren(...(audio ? audio.indexes.map((i) => {
    const t = audio.release.tracks[i];
    return el('li', { release: audio.release, index: i }, el('button', {
      type: 'button', className: 'track', title: `Play ${t.title}`, onclick: () => player.play(audio.release, i) },
    el('span', { className: 'num', textContent: String(audio.indexes.length === 1 ? 1 : i + 1).padStart(2, '0') }),
    el('span', { className: 'eq', ariaHidden: 'true' }, el('i'), el('i'), el('i')),
    el('span', { className: 'name', textContent: t.title }),
    el('time', { textContent: mmss(t.duration_seconds) })));
  }) : []));
  syncProductTracks();
  const frame = onShop && !audio ? bandcampPlayer(product, 'slim') : null;
  $('product-player').hidden = !frame;
  $('product-player-frame').replaceChildren(...(frame ? [frame] : []));
}

function showProduct(p) {
  product = p;
  setCover($('product-image'), p.image);
  $('product-image').alt = p.title;
  $('product-category').textContent = `${p.category} · ${p.format}`;
  $('product-title').textContent = p.title;
  $('product-desc').textContent = p.description;
  // Bandcamp's price is the one charged; a label here is only a hint.
  $('product-price').textContent = p.price ?? '';
  $('product-price').hidden = !p.price;
  const buy = $('product-buy');
  buy.href = p.bandcamp_url;
  buy.textContent = p.sold_out ? 'Sold out · View on Bandcamp ↗' : 'Buy on Bandcamp ↗';
  buy.classList.toggle('primary', !p.sold_out);
  buy.setAttribute('aria-label', `${p.sold_out ? 'View' : 'Buy'} ${p.title} on Bandcamp (opens in a new tab)`);
  for (const b of $('shop-products').children) b.setAttribute('aria-current', String(b.product === p));
  renderProductPlayer();
}

// Stacked layout: the product list sits below the stage, so bring the picked product into view.
const stacked = matchMedia('(max-width: 900px), (max-height: 560px)');

function renderShop() {
  // Only categories that have products; no filter row when there's just one.
  const categories = ['All', ...new Set(products.map((p) => p.category))];
  $('shop-filters').hidden = categories.length < 3;
  $('shop-filters').replaceChildren(...categories.map((c) =>
    el('button', { type: 'button', textContent: c, ariaPressed: String(c === shopCategory),
      onclick: () => { shopCategory = c; renderShop(); } })));
  const items = products.filter((p) => shopCategory === 'All' || p.category === shopCategory);
  $('shop-products').replaceChildren(...items.map((p) =>
    el('button', { type: 'button', product: p, onclick: () => {
      showProduct(p);
      if (stacked.matches) $('view-shop').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } },
    el('img', { src: thumb(p.image), alt: '', loading: 'lazy' }),
    el('strong', { textContent: p.title }),
    el('small', { textContent: [p.format, p.price, p.sold_out && 'Sold out'].filter(Boolean).join(' · ') }))));
  if (items.length) showProduct(items.includes(product) ? product : items[0]);
}

// About text, lineup and photo, gallery photos and the press kit, as edited in /admin.
async function loadSite() {
  let site;
  try { site = await getJSON('/api/site'); } catch { return; /* keep the built-in copy */ }
  const about = site.about;
  if (about) {
    const paras = about.description.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
    $('about-text').replaceChildren(...paras.map((t, i) => el('p', { className: i ? '' : 'lede', textContent: t })));
    $('about-lineup').replaceChildren(...about.lineup.map((m) => el('li', {}, el('span', { textContent: m.name }), el('small', { textContent: m.role }))));
    $('about-lineup').hidden = $('about-lineup-head').hidden = !about.lineup.length;
    if (about.photo_url) {
      const img = $('about-photo');
      img.removeAttribute('srcset');
      img.src = about.photo_url;
      img.alt = about.photo_alt || 'MANACLE';
    }
  }
  if (site.photos.length) {
    const byAlbum = (a, b) => albumOrder(a.album, b.album);
    setGallery(site.photos.map((p) => ({ src: p.url, album: p.album, caption: p.caption })).sort(byAlbum));
    galleryAlbum = 'All';
    renderGallery();
  }
  if (site.pressKit) {
    const link = $('press-kit');
    link.href = site.pressKit.url;
    link.download = site.pressKit.name;
    const ext = /\.(\w+)$/.exec(site.pressKit.url)?.[1] ?? 'zip';
    link.querySelector('small').textContent = `(.${ext}${site.pressKit.size ? `, ${site.pressKit.size < 1048576 ? `${Math.max(1, Math.round(site.pressKit.size / 1024))} KB` : `${(site.pressKit.size / 1048576).toFixed(1)} MB`}` : ''})`;
  }
}

async function loadProducts() {
  try {
    const rows = await getJSON('/api/products');
    if (rows.length) products = rows.map(fromRow);
  } catch { return; /* keep built-in list */ }
  product = null;
  renderShop();
}

$('year').textContent = new Date().getFullYear();
renderShelf();
renderGallery();
renderShop();
// Old hash links (#/gallery, #/shop) from before path routes.
const legacy = /^#\/(gallery|shop)?$/.exec(location.hash);
if (legacy) history.replaceState(null, '', `/${legacy[1] ?? ''}`);
showView();
loadReleases();
loadPosts();
loadProducts();
loadSite();
