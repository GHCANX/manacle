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

// ---------- Updates feed ----------
// Shown until posts are added to the D1 `posts` table.
const POSTS = [
  { published_at: '2026', title: 'Demonstration of Force out now',
    body: 'Our new EP is streaming and available on Bandcamp.',
    link_url: `${BANDCAMP}/album/demonstration-of-force`, link_label: 'Listen on Bandcamp' },
];

function renderPost(p) {
  // A bare year ('2026') is shown as-is; full dates as 'Oct 29, 2026'.
  const date = p.published_at.length === 4 ? p.published_at
    : new Date(`${p.published_at.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
  return el('article', { className: 'post' },
    el('time', { dateTime: p.published_at, textContent: date }),
    el('h3', { textContent: p.title }),
    el('p', { textContent: p.body }),
    link(p.link_url, p.link_label || 'Read more', 'link-btn'));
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
}

// ---------- Contact dialog ----------
const dialog = $('contact');
const form = $('inquiry-form');
const status = $('form-status');
// Cloudflare Turnstile: the script loads the first time the dialog opens. With no site key (local
// dev without one) the widget is skipped and the worker doesn't ask for a token either.
const captcha = $('turnstile');
let captchaWidget = null;
function loadCaptcha() {
  const sitekey = captcha.dataset.sitekey;
  if (!sitekey || captchaWidget !== null) return;
  captchaWidget = false;
  window.onTurnstileLoad = () => {
    captchaWidget = window.turnstile.render(captcha, { sitekey, theme: 'dark', action: 'contact' });
  };
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
  s.async = true;
  s.onerror = () => { captchaWidget = null; status.textContent = 'The verification check could not load. Please try again.'; };
  document.head.append(s);
}
function openContact() { dialog.showModal(); loadCaptcha(); }
for (const b of document.querySelectorAll('[data-open-contact]')) b.addEventListener('click', openContact);
$('close-contact').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

const submit = form.querySelector('[type="submit"]');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  // One request at a time: a second click would send the same single-use token and be refused.
  if (submit.disabled) return;
  // Don't send before the widget has a token; the worker would only refuse it.
  if (captcha.dataset.sitekey && !(captchaWidget && window.turnstile.getResponse(captchaWidget))) {
    status.textContent = 'Please complete the verification first.';
    return;
  }
  submit.disabled = true;
  status.textContent = 'Sending…';
  const res = await fetch('/api/inquiries', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.fromEntries(new FormData(form))),
  }).catch(() => null);
  submit.disabled = false;
  // Tokens are single-use, so get a fresh one for any further attempt.
  if (captchaWidget) window.turnstile.reset(captchaWidget);
  if (res?.ok) {
    form.reset();
    status.textContent = 'Received. We will be in touch.';
  } else {
    const body = await res?.json().catch(() => null);
    status.textContent = body?.errors ? Object.values(body.errors).join(' ') : body?.error ?? 'Something went wrong. Please try again.';
  }
});

// ---------- Tabs ----------
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
  tab.focus();
}
for (const t of tabs) {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(t);
    if (e.key === 'ArrowRight') selectTab(tabs[(i + 1) % tabs.length]);
    if (e.key === 'ArrowLeft') selectTab(tabs[(i - 1 + tabs.length) % tabs.length]);
  });
}

// ---------- Views (Music / Gallery / Shop) ----------
// Path routes (/, /gallery, /shop) swap the stage in place: no reload, and the page never scrolls.
// The Worker serves the same HTML for each path, with the right view already shown.
const VIEWS = ['music', 'gallery', 'shop'];
const TITLES = { music: 'MANACLE | Heavy Metal from Toronto', gallery: 'Gallery | MANACLE', shop: 'Shop | MANACLE' };
function showView() {
  const name = location.pathname.replace(/^\/|\/$/g, '') || 'music';
  const view = VIEWS.includes(name) ? name : 'music';
  document.title = TITLES[view];
  for (const v of VIEWS) {
    $(`view-${v}`).hidden = v !== view;
    $(`side-${v}`).hidden = v !== view;
  }
  renderProductPlayer();
  for (const a of document.querySelectorAll('.views [data-view]')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
for (const a of document.querySelectorAll('a[data-view]')) {
  a.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (a.pathname !== location.pathname) history.pushState(null, '', a.pathname);
    showView();
  });
}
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
matchMedia('(max-width: 900px), (max-height: 560px)').addEventListener('change', (e) => { if (!e.matches) setNav(false); });

// ---------- Gallery ----------
// Add band photos to public/images/gallery/ and list them here; `album` drives the sidebar filter.
const GALLERY = [
  { src: '/images/demonstration-of-force.webp', album: '2026', caption: 'Demonstration of Force (2026), cover art' },
  { src: '/images/no-fear-to-persevere.webp', album: '2018', caption: 'No Fear to Persevere (2018), cover art' },
  { src: '/images/logo.webp', album: 'Logos', caption: 'Manacle logo' },
];
// Year albums newest first, then named albums.
const ALBUMS = ['All', ...[...new Set(GALLERY.map((g) => g.album))]
  .sort((a, b) => (/^\d+$/.test(b) - /^\d+$/.test(a)) || b.localeCompare(a))];
let galleryAlbum = 'All';
let galleryItems = GALLERY;

function showPhoto(i) {
  const g = galleryItems[i];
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

// The preview iframe is only built while the shop is on screen, so other pages never load Bandcamp.
function renderProductPlayer() {
  const frame = product && !$('view-shop').hidden ? bandcampPlayer(product, 'slim') : null;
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
