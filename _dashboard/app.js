// Start-up, navigation, saving, and the frame around each screen.

import {
  $, app, button, canRedo, canUndo, clearHistory, dialog, get, h, icon, openPath,
  pageTitle, post, projectNames, redo, toast, undo, unsaved,
} from './core.js';
import { applyFocus, focusNext, growAll } from './forms.js';
import { imageRefs, imagesView } from './images.js';
import { linksView, newPage, problems, readingOrder } from './links.js';
import { pageHeader, pageView } from './pages.js';
import { highlight, initPreview, showPreview } from './preview.js';

const view = $('#view');

// ── Loading ──────────────────────────────────────────────────────────

const toDisk = file => ({ json: JSON.stringify(file.data), version: file.version });

function adoptState(state, keepEdits) {
  const dirty = keepEdits ? unsaved() : {};
  for (const [name, file] of Object.entries(state.files)) {
    if (dirty[name]) continue;
    app.docs[name] = file.data;
    app.disk[name] = toDisk(file);
  }
  for (const name of Object.keys(app.disk)) {
    if (name in state.files || dirty[name]) continue;
    delete app.docs[name];
    delete app.disk[name];
  }
  for (const key of ['mainSections', 'siteFiles', 'otherPages', 'images', 'template', 'broken']) app[key] = state[key];
}

/** Pick up JSON files edited outside the dashboard, without touching unsaved work. */
async function checkDisk() {
  if (saving) return;
  let versions;
  try { versions = await get('versions'); } catch { return; }
  const known = Object.fromEntries(Object.entries(app.disk).map(([n, d]) => [n, d.version]));
  const changed = [...new Set([...Object.keys(versions), ...Object.keys(known)])].filter(n => versions[n] !== known[n]);
  const dirty = unsaved();
  if (saving || !changed.some(n => !dirty[n])) return; // edited in both places: Save will ask
  adoptState(await get('state'), true);
  clearHistory();
  app.refresh({ render: true });
  toast('Reloaded files that changed on disk');
}

// ── Navigation ───────────────────────────────────────────────────────

function readRoute() {
  const [, screen, name, path] = location.hash.split('/');
  if (screen === 'links' || screen === 'images') return { view: screen };
  return { view: 'page', name: name in app.docs ? name : 'main', path: name in app.docs ? path : null };
}

function navigate() {
  const route = readRoute();
  const same = route.view === app.route.view && route.name === app.route.name;
  app.route = route;
  if (route.path) {
    reveal(route.path);
    window.history.replaceState(null, '', `#/page/${route.name}`); // so the same link works twice
    return;
  }
  highlight(null);
  render();
  if (!same) { view.scrollTop = 0; view.focus({ preventScroll: true }); }
}

/** Open the card at this path and focus it. */
function reveal(path) {
  openPath(app.route.name, path);
  focusNext(path);
  render();
  highlight(path);
}

// ── Rendering ────────────────────────────────────────────────────────

const VIEWS = { page: () => pageView(app.route.name), links: linksView, images: imagesView };

function render() {
  if (app.route.view === 'page' && !(app.route.name in app.docs)) app.route = { view: 'page', name: 'main' };
  const focused = document.activeElement;
  const key = view.contains(focused) && focused.dataset.key;
  const caret = key && focused.selectionStart != null ? [focused.selectionStart, focused.selectionEnd] : null;
  const scroll = view.scrollTop;

  view.replaceChildren(...VIEWS[app.route.view]().flat(Infinity).filter(Boolean));
  view.className = `view view-${app.route.view}`;
  $('#layout').classList.toggle('no-preview', app.route.view !== 'page');
  $('#preview-toggle').hidden = app.route.view !== 'page';
  growAll(view);
  view.scrollTop = scroll;
  if (!applyFocus(view) && key) {
    const again = view.querySelector(`[data-key="${CSS.escape(key)}"]`);
    again?.focus({ preventScroll: true });
    if (caret && again?.setSelectionRange) again.setSelectionRange(...caret);
  }
  frame();
  showPreview(app.route.view === 'page' ? app.route.name : null, 60);
}

function frame() {
  const changes = unsaved();
  const count = Object.keys(changes).length;
  $('#save').disabled = count === 0;
  $('#save').textContent = count > 1 ? `Save ${count} files` : 'Save';
  $('#undo').disabled = !canUndo();
  $('#redo').disabled = !canRedo();
  $('#status').textContent = saving ? 'Saving…' : count ? 'Unsaved changes' : 'All changes saved';
  $('#status').classList.toggle('dirty', count > 0);
  $('#logo').textContent = app.docs.main?.meta.initials || '';
  document.title = `${count ? '• ' : ''}Site editor`;
  sidebar(changes);
}

function sidebar(changes) {
  const link = (hash, label, { current, state, count } = {}) => h('a', { href: hash, class: 'side-link', 'aria-current': current ? 'page' : null },
    h('span', { class: 'side-label' }, label),
    state && h('span', { class: 'dot', title: state === 'new' ? 'New, not saved yet' : 'Unsaved changes' }),
    count > 0 && h('span', { class: 'count', title: `${count} to fix` }, count));
  const page = (name, label = pageTitle(name)) =>
    link(`#/page/${name}`, label, { current: app.route.view === 'page' && app.route.name === name, state: changes[name] });
  const order = readingOrder();
  const others = projectNames().filter(n => !order.includes(n)).sort((a, b) => pageTitle(a).localeCompare(pageTitle(b)));
  const noImage = imageRefs().filter(r => r.doc !== app.template && !r.src).length;
  $('#sidebar').replaceChildren(...[
    page('main'),
    h('p', { class: 'side-heading' }, 'Project pages'),
    ...[...order, ...others].map(n => page(n)),
    h('button', { type: 'button', class: 'add', onclick: () => newPage() }, icon('plus'), 'New page'),
    h('p', { class: 'side-heading' }, 'Whole site'),
    link('#/links', 'Links', { current: app.route.view === 'links', count: problems().length }),
    link('#/images', 'Images', { current: app.route.view === 'images', count: noImage }),
    app.docs[app.template] && page(app.template, 'New-page template'),
  ].filter(Boolean));
}

app.refresh = ({ render: full }) => {
  if (full) { render(); return; }
  if (app.route.view === 'page') {
    $('.page-head', view).replaceWith(pageHeader(app.route.name));
    showPreview(app.route.name);
  }
  frame();
};

// ── Saving ───────────────────────────────────────────────────────────

let saving = false;

async function save({ force = false } = {}) {
  const changes = unsaved();
  if (saving || !Object.keys(changes).length) return true;
  const files = {}, deletes = {}, sent = {};
  for (const [name, state] of Object.entries(changes)) {
    if (state === 'deleted') { deletes[name] = app.disk[name].version; continue; }
    files[name] = { data: app.docs[name], version: app.disk[name]?.version ?? null };
    sent[name] = JSON.stringify(app.docs[name]);
  }
  saving = true;
  frame();
  let result;
  try {
    result = await post('save', { files, deletes, force });
  } catch (err) {
    saving = false;
    frame();
    if (err.status === 409 && err.data.conflicts) return resolveConflict(err.data.conflicts);
    toast(`Not saved. ${err.message}`, { error: true });
    return false;
  }
  saving = false;
  for (const [name, json] of Object.entries(sent)) app.disk[name] = { json, version: result.versions[name] };
  for (const name of Object.keys(deletes)) delete app.disk[name];
  app.siteFiles = result.siteFiles;
  app.refresh({ render: true });
  const pages = result.changed.filter(f => f.endsWith('.html'));
  toast(`Saved${pages.length ? ` and regenerated ${pages.length === 1 ? pages[0] : `${pages.length} pages`}` : ''}`);
  if (result.changed.includes('cv.tex')) {
    toast('The CV text changed, so cv.pdf is out of date.', { action: ['Compile it', buildAll] });
  }
  return true;
}

async function resolveConflict(names) {
  const choice = await dialog({
    title: 'These files changed on disk',
    body: [
      h('p', null, 'They were edited outside the dashboard after you opened them, so saving would overwrite those edits:'),
      h('ul', { class: 'plain-list' }, names.map(n => h('li', { class: 'path' }, `data/${n}.json`))),
    ],
    actions: [
      { label: 'Keep my version', value: 'mine', primary: true },
      { label: 'Use the version on disk', value: 'disk' },
      { label: 'Cancel', value: null },
    ],
  });
  if (choice === 'mine') return save({ force: true });
  if (choice === 'disk') {
    const state = await get('state');
    for (const name of names) {
      if (state.files[name]) { app.docs[name] = state.files[name].data; app.disk[name] = toDisk(state.files[name]); }
      else { delete app.docs[name]; delete app.disk[name]; }
    }
    clearHistory();
    app.refresh({ render: true });
  }
  return false;
}

async function buildAll() {
  if (!(await save())) return;
  const btn = $('#build');
  btn.disabled = true;
  btn.textContent = 'Building…';
  try {
    const { ok, output } = await post('build');
    const log = h('pre', { class: 'log', tabindex: '0' }, output.trim());
    dialog({
      title: ok ? 'Build finished' : 'Build stopped with an error', wide: true,
      body: [!ok && h('p', null, output.trim().split('\n').at(-1).replace(/^Error: /, '')), log].filter(Boolean),
      actions: [{ label: 'Close', value: true, primary: true }],
    });
    log.scrollTop = ok ? 0 : log.scrollHeight;
  } catch (err) {
    toast(err.message, { error: true });
  }
  btn.disabled = false;
  btn.textContent = 'Build all + CV';
}

// ── Going live ───────────────────────────────────────────────────────

/** "Update Main page, Ghost AI and 2 more" from the files being published. */
function describe(changes) {
  const names = [...new Set(changes.map(({ path }) => {
    const page = path.match(/(?:data|pages)\/(project_\w+)\./)?.[1];
    if (page) return page === app.template ? 'page template' : pageTitle(page);
    if (/^(data\/main\.json|index\.html)$/.test(path)) return 'main page';
    if (path.startsWith('img/')) return 'images';
    return path.startsWith('cv.') ? 'CV' : path;
  }))];
  const shown = names.slice(0, 3).join(', ');
  return names.length ? `Update ${shown}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : '';
}

async function goLive() {
  if (!(await save())) return;
  const btn = $('#live');
  const busy = label => { btn.disabled = !!label; btn.textContent = label || 'Go Live'; };
  busy('Checking…');
  try {
    const { build, changes, unpushed, site } = await post('live/check');
    const place = site || 'the live site';
    if (!changes.length && !unpushed.length) {
      toast(`Nothing to publish. Everything here is already on ${place}.`);
      return;
    }
    const files = list => list.map(change => {
      const box = h('input', { type: 'checkbox', checked: change.site });
      return { box, change, row: h('label', { class: 'check' }, box, h('span', { class: 'path' }, change.path), change.state && h('span', { class: 'badge' }, change.state)) };
    });
    const mine = files(changes.filter(c => c.site));
    const others = files(changes.filter(c => !c.site));
    const chosen = () => [...mine, ...others].filter(f => f.box.checked).map(f => f.change);
    const message = h('input', { type: 'text', id: 'live-message', value: describe(changes.filter(c => c.site)) });
    const plan = await dialog({
      title: 'Go live',
      body: [
        h('p', null, `This commits the files you choose and pushes them to GitHub, which publishes them on ${place}.`),
        !build.ok && h('p', { class: 'note warn' }, `Something didn't build, so its last version will be published. ${build.output.trim().split('\n').at(-1)}`),
        changes.length > 0 && h('div', { class: 'field' }, h('label', { for: 'live-message' }, 'What changed'), message),
        mine.length > 0 && h('div', { class: 'group' }, h('p', { class: 'group-label' }, `Site files (${mine.length})`), h('div', { class: 'file-list' }, mine.map(f => f.row))),
        others.length > 0 && h('div', { class: 'group' }, h('p', { class: 'group-label' }, 'Other changed files, not included unless you tick them'), h('div', { class: 'file-list' }, others.map(f => f.row))),
        unpushed.length > 0 && h('div', { class: 'group' }, h('p', { class: 'group-label' }, 'Earlier commits that will be published too'), h('ul', { class: 'plain-list' }, unpushed.map(s => h('li', null, s)))),
      ].filter(Boolean),
      actions: [{
        label: 'Go Live', primary: true,
        value: () => {
          const paths = chosen().map(c => c.path);
          if (paths.length && !message.value.trim()) { message.focus(); return undefined; }
          if (!paths.length && !unpushed.length) return undefined;
          return { paths, message: message.value };
        },
      }, { label: 'Cancel', value: null }],
    });
    if (!plan) return;
    busy('Publishing…');
    await post('live', plan);
    toast(`Pushed to GitHub. ${place} usually updates within a few minutes.`, site ? { action: ['Open site', () => window.open(`https://${site}`, '_blank', 'noopener')] } : {});
  } catch (err) {
    toast(err.message, { error: true });
  } finally {
    busy(null);
  }
}

// ── Start ────────────────────────────────────────────────────────────

$('#save').addEventListener('click', () => save());
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#build').addEventListener('click', buildAll);
$('#live').addEventListener('click', goLive);
$('#preview-toggle').addEventListener('click', ev => {
  const on = $('#layout').classList.toggle('show-preview');
  ev.target.textContent = on ? 'Back to editing' : 'Show preview';
});

window.addEventListener('keydown', ev => {
  if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || document.querySelector('dialog[open]')) return;
  const key = ev.key.toLowerCase();
  const run = key === 's' ? save : key === 'y' || (key === 'z' && ev.shiftKey) ? redo : key === 'z' ? undo : null;
  if (!run) return;
  ev.preventDefault();
  run();
});
window.addEventListener('beforeunload', ev => { if (Object.keys(unsaved()).length) ev.preventDefault(); });
window.addEventListener('hashchange', navigate);
window.addEventListener('focus', checkDisk);
// A file dropped outside a drop area would otherwise replace the dashboard
for (const type of ['dragover', 'drop']) window.addEventListener(type, ev => ev.preventDefault());

view.addEventListener('focusin', ev => {
  if (app.route.view !== 'page') return;
  highlight(ev.target.closest('[data-path]')?.dataset.path ?? null);
});

try {
  adoptState(await get('state'), false);
  initPreview(path => {
    if ($('#layout').classList.contains('show-preview')) $('#preview-toggle').click();
    reveal(path);
  });
  for (const { file, error } of app.broken) toast(`${file} isn't valid JSON, so it can't be edited here: ${error}`, { error: true });
  if (!app.docs.main) throw new Error("data/main.json is missing or isn't valid JSON. Fix it, then reload this page.");
  navigate();
} catch (err) {
  view.replaceChildren(h('p', { class: 'loading' }, err.message), button('Try again', () => location.reload()));
}
