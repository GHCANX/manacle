// Built-in catalog (from Bandcamp). Used when the API has no releases yet.
const BANDCAMP = 'https://manacleheavymetal.bandcamp.com';
const CATALOG = [
  {
    title: 'Demonstration of Force', release_year: 2026, kind: 'EP',
    cover_art_url: '/images/demonstration-of-force.webp',
    bandcamp_url: `${BANDCAMP}/album/demonstration-of-force`,
    tracks: [['No Fear to Persevere', 244], ['Power', 259], ['Live (In the Moment)', 203]],
  },
  {
    title: 'Live (In the Moment)', release_year: 2025, kind: 'Single',
    cover_art_url: '/images/live-in-the-moment.webp',
    bandcamp_url: `${BANDCAMP}/track/live-in-the-moment`,
    tracks: [['Live (In the Moment)', 203]],
  },
  {
    title: 'No Fear to Persevere', release_year: 2018, kind: 'LP · No Remorse Records',
    cover_art_url: '/images/no-fear-to-persevere.webp',
    bandcamp_url: `${BANDCAMP}/album/no-fear-to-persevere-2`,
    tracks: [['Fight for Your Life', 292], ['Tears of Wrath', 262], ["Journey's End", 391],
      ['Live Fast, Die Fast', 243], ['Witches Hallow', 283], ['Stand Tall', 264]],
  },
].map((r) => ({ ...r, tracks: r.tracks.map(([title, duration_seconds]) => ({ title, duration_seconds })) }));

const STATUS_LABEL = {
  upcoming: 'Upcoming', selling_fast: 'Selling fast', sold_out: 'Sold out',
  confirmed: 'Confirmed', cancelled: 'Cancelled',
};

const $ = (id) => document.getElementById(id);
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

function feature(index) {
  const r = releases[index];
  $('feature-cover').src = r.cover_art_url ?? '/images/logo.png';
  $('feature-cover').alt = `${r.title} cover art`;
  $('feature-meta').textContent = [r.release_year, r.kind].filter(Boolean).join(' · ');
  $('feature-title').textContent = r.title;
  $('feature-tracks').replaceChildren(...r.tracks.map((t) =>
    el('li', {}, el('span', { textContent: t.title }), el('time', { textContent: mmss(t.duration_seconds) }))));
  const total = r.tracks.reduce((n, t) => n + (t.duration_seconds ?? 0), 0);
  $('feature-runtime').textContent = `${r.tracks.length} track${r.tracks.length === 1 ? '' : 's'} · ${mmss(total)}`;
  $('backdrop').style.backgroundImage = `url("${r.cover_art_url ?? '/images/logo.png'}")`;
  $('feature-actions').replaceChildren(...[
    link(r.bandcamp_url, 'Listen on Bandcamp', 'btn primary'),
    link(r.spotify_url, 'Spotify', 'btn'),
  ].filter(Boolean));
  for (const [i, b] of [...$('shelf').children].entries()) b.setAttribute('aria-current', String(i === index));
}

function renderShelf() {
  $('shelf').replaceChildren(...releases.map((r, i) =>
    el('button', { type: 'button', onclick: () => feature(i) },
      el('img', { src: r.cover_art_url ?? '/images/logo.png', alt: '', loading: 'lazy' }),
      el('strong', { textContent: r.title }), el('small', { textContent: String(r.release_year) }))));
  feature(0);
}

// ---------- Shows ----------
function renderShow(s) {
  const d = new Date(`${s.date}T00:00:00Z`);
  const opts = { timeZone: 'UTC' };
  return el('article', { className: 'show' },
    el('div', { className: 'date' },
      el('small', { textContent: d.toLocaleDateString('en-US', { ...opts, month: 'short' }).toUpperCase() }),
      d.toLocaleDateString('en-US', { ...opts, day: '2-digit' })),
    el('div', { className: 'where' },
      el('strong', { textContent: s.venue }), el('span', { textContent: `${s.city}, ${s.country}` })),
    el('div', { className: 'actions' },
      el('span', { className: `badge ${s.status}`, textContent: STATUS_LABEL[s.status] ?? s.status }),
      link(s.ticket_url, 'Tickets', 'btn small primary'),
      link(s.rsvp_url, 'RSVP')));
}

function emptyShows() {
  return el('div', { className: 'empty' },
    el('strong', { textContent: 'New dates soon' }),
    el('p', { className: 'muted', textContent: 'Promoters and festivals: bring Manacle to your stage.' }),
    el('button', { className: 'btn primary', type: 'button', textContent: 'Book the band', onclick: openContact }));
}

async function loadShows() {
  const root = $('shows');
  try {
    const rows = await getJSON('/api/shows');
    root.replaceChildren(...(rows.length
      ? rows.map(renderShow)
      : [emptyShows()]));
  } catch {
    root.replaceChildren(emptyShows());
  }
}

async function loadReleases() {
  try {
    const rows = await getJSON('/api/releases');
    if (rows.length) releases = rows;
  } catch { /* keep built-in catalog */ }
  renderShelf();
}

// ---------- Contact dialog ----------
const dialog = $('contact');
const form = $('inquiry-form');
const status = $('form-status');
function openContact() { dialog.showModal(); }
for (const b of document.querySelectorAll('[data-open-contact]')) b.addEventListener('click', openContact);
$('close-contact').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.textContent = 'Sending…';
  const res = await fetch('/api/inquiries', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.fromEntries(new FormData(form))),
  }).catch(() => null);
  if (res?.ok) {
    form.reset();
    status.textContent = 'Received. We will be in touch.';
  } else {
    const body = await res?.json().catch(() => null);
    status.textContent = body?.errors ? Object.values(body.errors).join(' ') : 'Something went wrong. Please try again.';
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

$('year').textContent = new Date().getFullYear();
renderShelf();
loadReleases();
loadShows();
