// Admin page (/admin): news posts and newsletters. Cloudflare Access signs you in before this page
// loads, and every change is confirmed with a code emailed to the admin address.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
};
const day = (d) => (d.length === 4 ? d : new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }));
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
async function confirmAction(request, form) {
  say(form, 'Emailing a confirmation code…');
  let started;
  try { started = await api('confirm', { method: 'POST', body: request }); } catch (err) { say(form, err.message, true); return null; }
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
      const r = await confirmAction({ action: 'post-delete', id: p.id }, postForm);
      if (r) { say(postForm, r.message); loadPosts(); }
    } }))));
}
postForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = formData(postForm);
  const r = await confirmAction({ ...data, action: data.id ? 'post-update' : 'post-create' }, postForm);
  if (!r) return;
  postForm.reset();
  say(postForm, r.message);
  loadPosts();
});
postForm.elements.namedItem('published_at').value = today();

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
    say(nlForm, t.hasUnsubscribe ? '' : 'This template has no unsubscribe link. Add %mailing_list_unsubscribe_url% to it in Mailgun before sending.', !t.hasUnsubscribe);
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
async function loadNewsletters() {
  const list = await api('newsletters');
  $('newsletter-list').replaceChildren(...list.map((n) => el('li', {},
    el('div', {}, el('strong', { textContent: n.subject }),
      el('small', { textContent: `${day(n.sent_at)} · template ${n.template} · to ${n.list} · by ${n.sent_by}` })))));
}

// ---------- Start ----------
(async () => {
  try {
    const me = await api('me');
    $('who').textContent = `Signed in as ${me.email}`;
    $('list-info').textContent = me.list
      ? `Goes to the Mailgun list ${me.list.address}${me.list.members != null ? ` (${me.list.members} members)` : ''}. Confirmation codes go to ${me.codeEmail}.`
      : '';
    const warnings = [
      !me.mailgun && 'Mailgun is not set up: confirmation codes and newsletters cannot be sent.',
      me.mailgun && !me.list && 'Set MAILGUN_LIST_ADDRESS to your Mailgun mailing list before sending newsletters.',
    ].filter(Boolean);
    $('warnings').textContent = warnings.join(' ');
    $('warnings').hidden = !warnings.length;
  } catch (err) {
    $('warnings').textContent = err.message;
    $('warnings').hidden = false;
    return;
  }
  await Promise.all([loadPosts(), loadNewsletters(), loadTemplates()]).catch((err) => {
    $('warnings').textContent = err.message;
    $('warnings').hidden = false;
  });
})();
