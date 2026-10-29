const STATUS_LABEL = {
  upcoming: 'Upcoming', selling_fast: 'Selling Fast', sold_out: 'Sold Out',
  confirmed: 'Confirmed', cancelled: 'Cancelled',
};

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};
const link = (href, text, className = 'btn small') =>
  href ? el('a', { href, textContent: text, className, target: '_blank', rel: 'noopener' }) : null;
const mmss = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const fmtDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC' });

async function load(url, target, render, empty) {
  const root = document.getElementById(target);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.statusText);
    const rows = await res.json();
    root.replaceChildren(...(rows.length ? rows.map(render) : [el('p', { className: 'muted', textContent: empty })]));
  } catch {
    root.replaceChildren(el('p', { className: 'muted', textContent: 'Could not load right now.' }));
  }
}

const renderShow = (s) =>
  el('div', { className: 'row' },
    el('span', { className: 'date', textContent: fmtDate(s.date) }),
    el('div', { className: 'venue' }, el('strong', { textContent: s.venue }), el('span', { textContent: `${s.city}, ${s.country}` })),
    el('span', { className: `badge ${s.status}`, textContent: STATUS_LABEL[s.status] ?? s.status }),
    link(s.ticket_url, 'Tickets', 'btn small primary'),
    link(s.rsvp_url, 'RSVP'));

const renderRelease = (r) =>
  el('article', { className: 'card' },
    r.cover_art_url ? el('img', { src: r.cover_art_url, alt: `${r.title} cover art`, loading: 'lazy' }) : null,
    el('h3', { textContent: r.title }),
    el('span', { className: 'muted', textContent: String(r.release_year) }),
    el('ol', {}, ...r.tracks.map((t) =>
      el('li', {}, el('span', { textContent: t.title }), el('span', { className: 'muted', textContent: mmss(t.duration_seconds) })))),
    el('div', { className: 'links' }, link(r.bandcamp_url, 'Bandcamp'), link(r.spotify_url, 'Spotify')));

document.getElementById('year').textContent = new Date().getFullYear();
load('/api/shows', 'shows', renderShow, 'No dates announced — check back soon.');
load('/api/releases', 'releases', renderRelease, 'Discography coming soon.');

const form = document.getElementById('inquiry-form');
const status = document.getElementById('form-status');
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
    status.textContent = 'Inquiry received. The band and management will be in touch shortly.';
  } else {
    const body = await res?.json().catch(() => null);
    status.textContent = body?.errors ? Object.values(body.errors).join(' ') : 'Something went wrong. Please try again.';
  }
});
