// Shared state, undo history, server calls and small DOM helpers.

export const app = {
  docs: {},          // file name -> data being edited, e.g. docs.main, docs.project_deck
  disk: {},          // file name -> { json, version } as last read from or saved to disk
  mainSections: [],  // default main-page sections, from generate_html.py
  images: [],
  siteFiles: [],
  otherPages: [],    // hand-written HTML pages
  template: '',
  route: { view: 'page', name: 'main' },
  refresh() {},      // set by app.js; called after every change
};

// ── DOM ──────────────────────────────────────────────────────────────

export const $ = (selector, root = document) => root.querySelector(selector);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  let value;
  for (const [key, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), v);
    else if (key === 'value') value = v;
    else if (key === 'checked') el.checked = v;
    else el.setAttribute(key, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c != null && c !== false));
  if (value !== undefined) el.value = value;
  return el;
}

const ICONS = {
  grip: '<g fill="currentColor" stroke="none"><circle cx="6" cy="3.5" r="1.2"/><circle cx="10" cy="3.5" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12.5" r="1.2"/><circle cx="10" cy="12.5" r="1.2"/></g>',
  up: '<path d="M8 13V3M4 7l4-4 4 4"/>',
  down: '<path d="M8 3v10M4 9l4 4 4-4"/>',
  left: '<path d="M13 8H3M7 4L3 8l4 4"/>',
  right: '<path d="M3 8h10M9 4l4 4-4 4"/>',
  copy: '<path d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3"/>',
  remove: '<path d="M4 4l8 8M12 4l-8 8"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  chevron: '<path d="M6 4l4 4-4 4"/>',
};

export function icon(name) {
  const span = h('span', { class: `icon icon-${name}`, 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">${ICONS[name]}</svg>`;
  return span;
}

export function iconButton(name, label, onclick, props = {}) {
  return h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick, ...props }, icon(name));
}

export function button(label, onclick, props = {}) {
  return h('button', { type: 'button', class: 'btn', onclick, ...props }, label);
}

let ids = 0;
export const newId = () => `f${++ids}`;

export const clone = value => JSON.parse(JSON.stringify(value));

export const slug = text => text.toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ── Which cards are open. Keyed by data object, so it survives moves. ──

const openState = new WeakMap();
export const isOpen = (obj, fallback = false) => openState.get(obj) ?? fallback;
export const setOpen = (obj, open) => { openState.set(obj, open); };

/** Copy open/closed state from old data onto its replacement after an undo or redo. */
function carryOpen(from, to) {
  if (!from || !to || typeof from !== 'object' || typeof to !== 'object') return;
  if (openState.has(from)) openState.set(to, openState.get(from));
  if (!Array.isArray(from) || !Array.isArray(to)) {
    for (const key of Object.keys(to)) carryOpen(from[key], to[key]);
    return;
  }
  // Items may have moved: pair up identical ones first, then the rest in order
  const left = from.map(item => ({ item, json: JSON.stringify(item) }));
  const take = at => (at < 0 ? undefined : left.splice(at, 1)[0].item);
  const pairs = to.map(item => [take(left.findIndex(l => l.json === JSON.stringify(item))), item]);
  for (const [old, item] of pairs) carryOpen(old ?? left.shift()?.item, item);
}

export const getPath = (data, path) =>
  path.split('.').reduce((value, key) => value?.[key], data);

export function openPath(doc, path) {
  let value = app.docs[doc];
  for (const key of path.split('.')) {
    value = value?.[key];
    if (value && typeof value === 'object') setOpen(value, true);
  }
}

// ── Editing and undo ─────────────────────────────────────────────────

const history = { undo: [], redo: [] };
const snapshot = name => (name in app.docs ? JSON.stringify(app.docs[name]) : null);

/**
 * Run fn, which changes app.docs, and record it as one undo step.
 * names: the file or files fn may touch, or '*'.
 * key: consecutive edits with the same key (typing in one field) merge into one step.
 */
export function edit(names, fn, { key = null, render = true } = {}) {
  const list = () => (names === '*' ? Object.keys(app.docs) : [names].flat());
  const before = Object.fromEntries(list().map(n => [n, snapshot(n)]));
  fn();
  const step = { key, time: Date.now(), before: {}, after: {} };
  for (const name of new Set([...Object.keys(before), ...list()])) {
    const now = snapshot(name);
    if (now === (before[name] ?? null)) continue;
    step.before[name] = before[name] ?? null;
    step.after[name] = now;
  }
  if (Object.keys(step.after).length) {
    dismissUndoToast();
    const last = history.undo.at(-1);
    if (key && last?.key === key && step.time - last.time < 1500) {
      Object.assign(last.after, step.after);
      last.time = step.time;
    } else {
      history.undo.push(step);
    }
    history.redo.length = 0;
  }
  app.refresh({ render });
}

function travel(from, to, side) {
  const step = history[from].pop();
  if (!step) return;
  history[to].push(step);
  step.key = null; // typing after an undo starts a new step
  for (const [name, json] of Object.entries(step[side])) {
    if (json === null) {
      delete app.docs[name];
    } else {
      const next = JSON.parse(json);
      carryOpen(app.docs[name], next);
      app.docs[name] = next;
    }
  }
  dismissUndoToast();
  const touched = Object.keys(step[side]);
  const { view, name } = app.route;
  const shown = touched.find(n => n in app.docs);
  if (view === 'page' && !touched.includes(name) && shown) location.hash = `#/page/${shown}`;
  app.refresh({ render: true });
}

export const undo = () => travel('undo', 'redo', 'before');
export const redo = () => travel('redo', 'undo', 'after');
export const canUndo = () => history.undo.length > 0;
export const canRedo = () => history.redo.length > 0;
export const clearHistory = () => { history.undo.length = history.redo.length = 0; };

/** Set or clear a field. New keys land in schema order, so the JSON stays tidy. */
export function setKey(obj, key, value, { optional = false, order = [] } = {}) {
  if (optional && value === '') { delete obj[key]; return; }
  const isNew = !(key in obj);
  obj[key] = value;
  if (!isNew || !order.includes(key)) return;
  const copy = { ...obj };
  for (const k of Object.keys(copy)) delete obj[k];
  for (const k of order) if (k in copy) obj[k] = copy[k];
  for (const k of Object.keys(copy)) obj[k] = copy[k];
}

/** { name: 'new' | 'changed' | 'deleted' } for everything that differs from disk. */
export function unsaved() {
  const result = {};
  for (const name of Object.keys(app.docs)) {
    if (!app.disk[name]) result[name] = 'new';
    else if (snapshot(name) !== app.disk[name].json) result[name] = 'changed';
  }
  for (const name of Object.keys(app.disk)) if (!(name in app.docs)) result[name] = 'deleted';
  return result;
}

// ── Pages and links ──────────────────────────────────────────────────

export const htmlPath = name => (name === 'main' ? 'index.html' : `pages/${name}.html`);
export const isProject = name => name !== 'main' && name !== app.template;
export const projectNames = () => Object.keys(app.docs).filter(isProject);
export const nameForPath = path => ['main', ...projectNames()].find(n => htmlPath(n) === path);

export function pageTitle(name) {
  if (name === 'main') return 'Main page';
  const meta = app.docs[name]?.meta || {};
  return `${meta.title_prefix || ''} ${meta.title_italic || ''}`.trim() || name;
}

export const mainSections = () => app.docs.main?.sections || app.mainSections;

/** Sections of a page that a link can jump to: [{ id, title }] */
export function anchors(name) {
  return name === 'main' ? mainSections().filter(s => !s.hidden) : app.docs[name]?.sections || [];
}

export function pathExists(path) {
  if (nameForPath(path)) return true;
  // Generated pages of deleted or renamed files are on disk until the next save
  const stale = Object.keys(app.disk).some(n => !(n in app.docs) && htmlPath(n) === path);
  return !stale && app.siteFiles.includes(path);
}

const PLACEHOLDER = /(^|\/\/|\.)example\.(com|org|net)\b|your-?_?(handle|name|username)/i;

/** What a URL written in a page's JSON points to. */
export function resolveUrl(name, url) {
  url = (url || '').trim();
  if (!url) return { kind: 'empty' };
  if (url === '#') return { kind: 'placeholder' };
  if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) {
    return { kind: PLACEHOLDER.test(url) ? 'placeholder' : 'external' };
  }
  const { pathname, hash } = new URL(url, `http://site/${htmlPath(name)}`);
  let path = pathname.slice(1) || 'index.html';
  try { path = decodeURIComponent(path); } catch { /* keep it as written */ }
  if (!pathExists(path)) return { kind: 'missing', path };
  const target = nameForPath(path);
  const anchor = hash.slice(1);
  if (anchor && target && !anchors(target).some(s => s.id === anchor)) {
    return { kind: 'missing-section', path, anchor };
  }
  return { kind: 'internal', path, anchor };
}

export function relativeUrl(name, path, anchor = '') {
  const dir = 'pages/';
  let url = path;
  if (name !== 'main') url = path.startsWith(dir) ? path.slice(dir.length) : `../${path}`;
  return url + (anchor ? `#${anchor}` : '');
}

// ── Server ───────────────────────────────────────────────────────────

async function call(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("The dashboard server isn't responding. Check that dashboard.py is still running.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error || `The server returned an error (${response.status})`), { status: response.status, data });
  }
  return data;
}

export const get = path => call(`/api/${path}`);

export const post = (path, body = {}) => call(`/api/${path}`, {
  method: 'POST',
  headers: { 'X-Dashboard': '1', 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const postFile = (path, file) =>
  call(`/api/${path}`, { method: 'POST', headers: { 'X-Dashboard': '1' }, body: file });

// ── Messages, dialogs and menus ──────────────────────────────────────

let undoToast = null;

export function toast(message, { action, error = false, undoable = false } = {}) {
  const el = h('div', { class: `toast${error ? ' error' : ''}` }, h('span', null, message));
  const close = () => el.remove();
  if (action) el.append(button(action[0], () => { close(); action[1](); }, { class: 'btn small' }));
  el.append(iconButton('remove', 'Dismiss', close));
  $('#toasts').append(el);
  $('#toasts').querySelectorAll('.toast:not(.error)').forEach((old, i, all) => { if (i < all.length - 3) old.remove(); });
  if (undoable) undoToast = el;
  if (!error) setTimeout(close, action ? 9000 : 5000);
}

function dismissUndoToast() {
  undoToast?.remove();
  undoToast = null;
}

/** Remove something as one undo step, and offer to bring it back. */
export function removeWithUndo(names, label, fn) {
  edit(names, fn);
  toast(`${label} removed`, { action: ['Undo', undo], undoable: true });
}

/**
 * Show a dialog. actions: [{ label, value, primary, danger }]. A value may be a
 * function; if it returns undefined the dialog stays open. Resolves to the
 * chosen value, or null if dismissed.
 */
export function dialog({ title, body, actions = [], wide = false }) {
  return new Promise(resolve => {
    let result = null;
    const el = h('dialog', { class: wide ? 'wide' : '', 'aria-label': title });
    const finish = value => { result = value; el.close(); };
    const form = h('form', {
      onsubmit: async ev => {
        ev.preventDefault();
        const chosen = actions[Number(ev.submitter?.dataset.index ?? actions.findIndex(a => a.primary))];
        if (!chosen) return;
        const value = typeof chosen.value === 'function' ? await chosen.value() : chosen.value;
        if (value !== undefined) finish(value);
      },
    },
      h('div', { class: 'dialog-head' }, h('h2', null, title), iconButton('remove', 'Close', () => finish(null))),
      h('div', { class: 'dialog-body' }, typeof body === 'function' ? body(finish) : body),
      actions.length > 0 && h('div', { class: 'dialog-actions' }, actions.map((a, i) =>
        h('button', { type: 'submit', 'data-index': i, class: `btn${a.primary ? ' primary' : ''}${a.danger ? ' danger' : ''}` }, a.label))),
    );
    el.append(form);
    el.addEventListener('close', () => { el.remove(); resolve(result); });
    document.body.append(el);
    el.showModal();
    // Start in the first field; without one, on the last (safest) button
    (form.querySelector('.dialog-body input[type=text]') || form.querySelector('.dialog-actions button:last-child'))?.focus();
  });
}

/** Small popup menu. items: [{ label, hint, run }] */
export function menu(anchor, items) {
  document.querySelector('.menu')?.remove();
  const el = h('div', { class: 'menu', role: 'menu' }, items.map(item =>
    h('button', { type: 'button', role: 'menuitem', onclick: () => { close(); item.run(); } },
      h('span', null, item.label), item.hint && h('small', null, item.hint))));
  const close = () => {
    el.remove();
    document.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('blur', close);
  };
  const outside = ev => { if (!el.contains(ev.target)) close(); };
  el.addEventListener('keydown', ev => {
    const options = [...el.children];
    const at = options.indexOf(document.activeElement);
    if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); close(); anchor.focus(); }
    if (ev.key === 'ArrowDown') { ev.preventDefault(); options[(at + 1) % options.length].focus(); }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); options.at(at - 1).focus(); }
  });
  document.body.append(el);
  const box = anchor.getBoundingClientRect();
  const top = box.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, box.top - el.offsetHeight - 4) : box.bottom + 4;
  el.style.top = `${top}px`;
  el.style.left = `${Math.min(box.left, innerWidth - el.offsetWidth - 8)}px`;
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('blur', close); // clicks inside the preview iframe
  el.firstElementChild.focus();
}
