// Admin page (/admin): news posts, shows and newsletters. Cloudflare Access signs you in before this page
// loads. News entries and shows save directly; sending a newsletter is confirmed with a code emailed to the
// admin address.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
};
const day = (d) => (!d ? 'Date TBA' : d.length === 4 ? d : new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }));
const today = () => new Date().toISOString().slice(0, 10);

async function api(path, { method = 'GET', body } = {}) {
  const init = { method, headers: {} };
  if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  const res = await fetch(`/api/admin/${path}`, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.errors ? Object.values(data.errors).join(' ') : data.error || `Error ${res.status}`);
  return data;
}
function say(form, text, error = false) {
  const s = form.querySelector('.status');
  s.textContent = text;
  s.classList.toggle('error', error);
}
const formData = (form) => Object.fromEntries(new FormData(form));

// ---------- Tabs ----------
const tabs = [...document.querySelectorAll('.admin-tabs button')];
function selectTab(name) {
  for (const t of tabs) {
    t.setAttribute('aria-selected', String(t.dataset.tab === name));
    $(`tab-${t.dataset.tab}`).hidden = t.dataset.tab !== name;
  }
  history.replaceState(null, '', `#${name}`);
}
for (const t of tabs) t.addEventListener('click', () => selectTab(t.dataset.tab));
if (tabs.some((t) => `#${t.dataset.tab}` === location.hash)) selectTab(location.hash.slice(1));

// ---------- Confirmation dialog ----------
// confirmAction(request, form): asks the server to email a code, then waits for it in the dialog.
// Resolves with the server's result once the code is accepted, or null if cancelled.
const dialog = $('confirm');
const confirmForm = $('confirm-form');
for (const b of dialog.querySelectorAll('[data-close]')) b.addEventListener('click', () => dialog.close());
let pending = null;
// Only one code request at a time: a double click, or Enter pressed while the first request is still
// emailing, used to send a second code (and the dialog then only accepted the later one).
let requesting = false;
async function confirmAction(request, form) {
  if (requesting || dialog.open) return null;
  requesting = true;
  const buttons = [...form.querySelectorAll('button')].filter((b) => !b.disabled);
  for (const b of buttons) b.disabled = true;
  say(form, 'Emailing a confirmation code…');
  let started;
  try { started = await api('confirm', { method: 'POST', body: request }); } catch (err) { say(form, err.message, true); return null; }
  finally { requesting = false; for (const b of buttons) b.disabled = false; }
  say(form, '');
  $('confirm-summary').textContent = `You're about to ${started.summary}.`;
  $('confirm-sent').textContent = `We emailed a 6-digit code to ${started.sentTo}. It works for 10 minutes.`;
  confirmForm.reset();
  say(confirmForm, '');
  dialog.showModal();
  confirmForm.elements.namedItem('code').focus();
  return new Promise((resolve) => {
    pending = { id: started.id, resolve };
    dialog.addEventListener('close', () => { if (pending) { pending.resolve(null); pending = null; } }, { once: true });
  });
}
// saveAction(request, form): news posts and shows are saved straight away, no code needed.
// Resolves with the server's result, or null if it failed (the error is shown on the form).
async function saveAction(request, form) {
  if (requesting) return null;
  requesting = true;
  const buttons = [...form.querySelectorAll('button')].filter((b) => !b.disabled);
  for (const b of buttons) b.disabled = true;
  say(form, 'Saving…');
  try { return await api('save', { method: 'POST', body: request }); } catch (err) { say(form, err.message, true); return null; }
  finally { requesting = false; for (const b of buttons) b.disabled = false; }
}
confirmForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pending) return;
  const submit = confirmForm.querySelector('[type=submit]');
  submit.disabled = true;
  say(confirmForm, 'Checking…');
  try {
    const result = await api('execute', { method: 'POST', body: { id: pending.id, code: formData(confirmForm).code } });
    const p = pending;
    pending = null;
    dialog.close();
    p.resolve(result);
  } catch (err) {
    say(confirmForm, err.message, true);
    if (/Start again|already used/.test(err.message)) setTimeout(() => dialog.close(), 2500);
  }
  submit.disabled = false;
});

// ---------- News ----------
const postForm = $('post-form');
postForm.addEventListener('reset', () => setTimeout(() => {
  postForm.elements.namedItem('id').value = '';
  postForm.elements.namedItem('published_at').value = today();
  postForm.querySelector('h2').textContent = 'Add a news entry';
}));
async function loadPosts() {
  const posts = await api('posts');
  $('post-list').replaceChildren(...posts.map((p) => el('li', {},
    el('div', {}, el('strong', { textContent: p.title }), el('small', { textContent: `${day(p.published_at)} · ${p.link_url}` })),
    el('button', { className: 'btn small', type: 'button', textContent: 'Edit', onclick: () => {
      for (const k of ['id', 'published_at', 'title', 'body', 'link_url', 'link_label']) postForm.elements.namedItem(k).value = p[k] ?? '';
      if (p.published_at.length === 4) postForm.elements.namedItem('published_at').value = `${p.published_at}-01-01`;
      postForm.querySelector('h2').textContent = 'Edit news entry';
      postForm.scrollIntoView({ behavior: 'smooth' });
    } }),
    el('button', { className: 'btn small', type: 'button', textContent: 'Delete…', onclick: async () => {
      if (!window.confirm(`Delete the news entry "${p.title}"? This can't be undone.`)) return;
      const r = await saveAction({ action: 'post-delete', id: p.id }, postForm);
      if (r) { say(postForm, r.message); loadPosts(); }
    } }))));
}
postForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = formData(postForm);
  const r = await saveAction({ ...data, action: data.id ? 'post-update' : 'post-create' }, postForm);
  if (!r) return;
  postForm.reset();
  say(postForm, r.message);
  loadPosts();
});
postForm.elements.namedItem('published_at').value = today();

// ---------- Shows ----------
const showForm = $('show-form');
const SHOW_KEYS = ['id', 'date', 'title', 'status', 'venue', 'city', 'country', 'address', 'doors', 'price', 'ticket_url',
  'flyer_url'];
const imageFields = [...showForm.querySelectorAll('.image-field')];
function setImage(field, url) {
  field.querySelector('input[type=hidden]').value = url || '';
  const img = field.querySelector('img');
  img.hidden = !url;
  if (url) img.src = url; else img.removeAttribute('src');
  field.querySelector('[data-remove]').hidden = !url;
}
for (const field of imageFields) {
  field.querySelector('[data-remove]').addEventListener('click', () => setImage(field, ''));
  field.querySelector('input[type=file]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    say(showForm, `Uploading ${file.name}…`);
    const body = new FormData();
    body.set('file', file);
    try {
      const res = await fetch('/api/admin/media', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
      setImage(field, data.url);
      say(showForm, 'Uploaded. Save the show to use it.');
    } catch (err) { say(showForm, err.message, true); }
  });
}
showForm.addEventListener('reset', () => setTimeout(() => {
  showForm.elements.namedItem('id').value = '';
  for (const f of imageFields) setImage(f, '');
  showForm.querySelector('h2').textContent = 'Add a show';
}));
const STATUS_LABEL = { upcoming: 'Upcoming', confirmed: 'Confirmed', selling_fast: 'Selling fast', sold_out: 'Sold out', cancelled: 'Cancelled' };
async function loadShows() {
  const shows = await api('shows');
  const now = today();
  $('show-list').replaceChildren(...(shows.length ? shows.map((s) => el('li', { className: s.date && s.date < now ? 'past' : '' },
    el('div', {},
      el('strong', { textContent: `${day(s.date)} · ${s.title || s.venue || 'Untitled show'}` }),
      el('small', { textContent: [s.title ? s.venue : null, s.city, STATUS_LABEL[s.status], s.date && s.date < now ? 'past' : null].filter(Boolean).join(' · ') })),
    s.slug && el('a', { className: 'btn small', href: `/shows/${s.slug}`, target: '_blank', rel: 'noopener', textContent: 'View' }),
    el('button', { className: 'btn small', type: 'button', textContent: 'Edit', onclick: () => {
      for (const k of SHOW_KEYS) {
        const input = showForm.elements.namedItem(k);
        if (input) input.value = s[k] ?? '';
      }
      for (const f of imageFields) setImage(f, s[f.dataset.field]);
      showForm.querySelector('h2').textContent = 'Edit show';
      showForm.scrollIntoView({ behavior: 'smooth' });
    } }),
    el('button', { className: 'btn small', type: 'button', textContent: 'Delete…', onclick: async () => {
      if (!window.confirm(`Delete the show "${day(s.date)} · ${s.title || s.venue || 'Untitled show'}"? This can't be undone.`)) return;
      const r = await saveAction({ action: 'show-delete', id: s.id }, showForm);
      if (r) { say(showForm, r.message); loadShows(); }
    } }))) : [el('li', { className: 'muted', textContent: 'No shows yet. The public Shows page lists "No upcoming shows" until you add one.' })]));
}
showForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = formData(showForm);
  const r = await saveAction({ ...data, action: data.id ? 'show-update' : 'show-create' }, showForm);
  if (!r) return;
  showForm.reset();
  say(showForm, r.message);
  loadShows();
});

// ---------- Newsletter ----------
const nlForm = $('newsletter-form');
const templateSelect = nlForm.elements.namedItem('template');
const subjects = new Map(); // template name -> subject saved with the template in Mailgun
async function loadTemplates() {
  try {
    const list = await api('templates');
    templateSelect.replaceChildren(
      el('option', { value: '', textContent: list.length ? 'Pick a template' : 'No templates yet: create one in Mailgun' }),
      ...list.map((t) => el('option', { value: t.name, textContent: t.description ? `${t.name} — ${t.description}` : t.name })));
  } catch (err) { say(nlForm, err.message, true); }
}
async function loadTemplate(name) {
  const t = await api(`templates/${encodeURIComponent(name)}`);
  if (t.subject) subjects.set(name, t.subject);
  return t;
}
templateSelect.addEventListener('change', async () => {
  $('nl-frame').hidden = true;
  if (!templateSelect.value) return;
  try {
    const t = await loadTemplate(templateSelect.value);
    const subject = nlForm.elements.namedItem('subject');
    if (t.subject && !subject.value) subject.value = t.subject;
    say(nlForm, t.hasUnsubscribe ? ''
      : t.hasListUnsubscribe ? 'This template uses %mailing_list_unsubscribe_url%, which only works for list-wide sends. Change it to %unsubscribe_url% in Mailgun.'
      : 'This template has no unsubscribe link. Add a link to %unsubscribe_url% in Mailgun before sending.', !t.hasUnsubscribe);
  } catch (err) { say(nlForm, err.message, true); }
});
$('nl-refresh').addEventListener('click', loadTemplates);
$('nl-preview').addEventListener('click', async () => {
  if (!templateSelect.value) { say(nlForm, 'Pick a template first.', true); return; }
  try {
    const t = await loadTemplate(templateSelect.value);
    // Mailgun fills these in when it sends; the preview shows sample values.
    const html = t.html
      .replace(/%mailing_list_unsubscribe_url%|%unsubscribe_url%/g, '#unsubscribe')
      .replace(/%recipient(\.[a-z_]+)?%/gi, 'fan@example.com');
    $('nl-frame').srcdoc = html;
    $('nl-frame').hidden = false;
    $('nl-frame').scrollIntoView({ behavior: 'smooth' });
  } catch (err) { say(nlForm, err.message, true); }
});
$('nl-test').addEventListener('click', async () => {
  const d = formData(nlForm);
  say(nlForm, 'Sending a test…');
  try {
    const { to } = await api('newsletters/test', { method: 'POST', body: d });
    say(nlForm, `Test sent to ${to}.`);
  } catch (err) { say(nlForm, err.message, true); }
});
nlForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await confirmAction({ ...formData(nlForm), action: 'newsletter-send' }, nlForm);
  if (!r) return;
  say(nlForm, r.message);
  nlForm.reset();
  $('nl-frame').hidden = true;
  loadNewsletters();
});
const NL_STATUS = { sending: 'Sending', sent: 'Sent', cancelled: 'Stopped' };
async function loadNewsletters() {
  const { newsletters, sentToday, dailyLimit } = await api('newsletters');
  const sending = newsletters.some((n) => n.status === 'sending');
  $('nl-quota').textContent = `${sentToday} of ${dailyLimit} newsletter emails sent today (Toronto time). The rest go out automatically each morning.`;
  $('nl-run').hidden = !sending || sentToday >= dailyLimit;
  $('newsletter-list').replaceChildren(...newsletters.map((n) => el('li', {},
    el('div', {}, el('strong', { textContent: n.subject }),
      el('small', { textContent: `${NL_STATUS[n.status] ?? n.status}: ${n.sent_count} of ${n.total} sent · started ${day(n.sent_at)} by ${n.sent_by} · template ${n.template}` })),
    n.status === 'sending' && el('button', { className: 'btn small', type: 'button', textContent: 'Stop', onclick: async () => {
      try { const r = await api(`newsletters/${n.id}/cancel`, { method: 'POST' }); say(nlForm, r.message); } catch (err) { say(nlForm, err.message, true); }
      loadNewsletters();
    } }))));
}
$('nl-run').addEventListener('click', async () => {
  const status = $('nl-run-status');
  status.textContent = 'Sending…';
  try {
    const r = await api('newsletters/run', { method: 'POST' });
    status.textContent = r.error || `Sent ${r.sent} now. ${r.remaining} still waiting.`;
  } catch (err) { status.textContent = err.message; }
  loadNewsletters();
});

// ---------- Start ----------
(async () => {
  try {
    const me = await api('me');
    $('who').textContent = `Signed in as ${me.email}`;
    $('list-info').textContent = me.list
      ? `Goes to the Mailgun list ${me.list.address}${me.list.members != null ? ` (${me.list.members} members)` : ''}, at most ${me.dailyLimit} emails a day. Confirmation codes go to ${me.codeEmail}.`
      : '';
    const warnings = [
      !me.mailgun && 'Mailgun is not set up: confirmation codes and newsletters cannot be sent.',
      me.mailgun && !me.list && 'Set MAILGUN_LIST_ADDRESS to your Mailgun mailing list before sending newsletters.',
      !me.media && 'Image uploads are off: the MEDIA bucket is not bound.',
    ].filter(Boolean);
    $('warnings').textContent = warnings.join(' ');
    $('warnings').hidden = !warnings.length;
  } catch (err) {
    $('warnings').textContent = err.message;
    $('warnings').hidden = false;
    return;
  }
  await Promise.all([loadPosts(), loadShows(), loadNewsletters(), loadTemplates()]).catch((err) => {
    $('warnings').textContent = err.message;
    $('warnings').hidden = false;
  });
})();
