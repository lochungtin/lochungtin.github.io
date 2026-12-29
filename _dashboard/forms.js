// Reusable form pieces: fields, cards, and lists that can be reordered.

import {
  $, anchors, app, button, clone, edit, h, htmlPath, icon, iconButton, isOpen, nameForPath, newId,
  pageTitle, projectNames, relativeUrl, removeWithUndo, resolveUrl, setKey, setOpen,
} from './core.js';
import { imageUrl, pickImage, uploadImage } from './images.js';

// ── Focus after a re-render ──────────────────────────────────────────

let pendingFocus = null;

/** After the next render, focus the item at path (its first field, or one of its buttons). */
export const focusNext = (path, { control = null, caret = null } = {}) => {
  pendingFocus = { path, control, caret };
};

export function applyFocus(view) {
  if (!pendingFocus) return false;
  const { path, control, caret } = pendingFocus;
  pendingFocus = null;
  const item = view.querySelector(`[data-path="${CSS.escape(path)}"]`);
  if (!item) return false;
  let target = control && item.querySelector(`[data-control="${control}"]`);
  if (target?.disabled) target = item.querySelector(`[data-control="${control === 'up' ? 'down' : 'up'}"]`);
  target ||= item.querySelector('input:not([type=file], [type=checkbox]), textarea') || item.querySelector('select');
  target ||= item.querySelector('button');
  target?.focus({ preventScroll: true });
  if (caret != null && target?.setSelectionRange) target.setSelectionRange(caret, caret);
  const box = item.getBoundingClientRect();
  const frame = view.getBoundingClientRect();
  if (box.top < frame.top + 60 || box.top > frame.bottom - 120) {
    item.scrollIntoView({ block: box.height > frame.height * 0.7 ? 'start' : 'center' });
  }
  return true;
}

// ── Text fields ──────────────────────────────────────────────────────

const autoSizes = CSS.supports('field-sizing', 'content');

export function growAll(root) {
  if (autoSizes) return;
  for (const area of root.querySelectorAll('textarea')) grow(area);
}

function grow(area) {
  if (autoSizes) return;
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight + 2}px`;
}

function refreshCards(el) {
  for (let card = el.closest('.card'); card; card = card.parentElement.closest('.card')) card._refresh?.();
}

/**
 * An input bound to a value. Line breaks have no effect on the site outside code,
 * so Enter does nothing, or splits the item in two when onsplit is given.
 */
export function boundInput({ doc, key, value, set, area = false, code = false, onsplit, onemptyback, ...props }) {
  const input = h(area || code ? 'textarea' : 'input', {
    'data-key': `${doc}:${key}`, value: value ?? '', rows: area || code ? 1 : null,
    type: area || code ? null : 'text', spellcheck: code ? 'false' : null, ...props,
  });
  input.addEventListener('input', () => {
    edit(doc, () => set(input.value), { key: input.dataset.key, render: false });
    grow(input);
    refreshCards(input);
  });
  if (code) {
    input.addEventListener('keydown', ev => {
      if (ev.key !== 'Tab' || ev.shiftKey) return;
      ev.preventDefault();
      document.execCommand('insertText', false, '    ');
    });
    return input;
  }
  input.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      onsplit?.([input.value.slice(0, input.selectionStart).trimEnd(), input.value.slice(input.selectionEnd).trimStart()]);
    }
    if (ev.key === 'Backspace' && !input.value && onemptyback) { ev.preventDefault(); onemptyback(); }
  });
  input.addEventListener('paste', ev => {
    const text = ev.clipboardData.getData('text/plain');
    if (!/[\r\n]/.test(text)) return;
    ev.preventDefault();
    const lines = text.split(/[\r\n]+/).map(line => line.trim()).filter(Boolean);
    if (!onsplit || lines.length < 2) {
      document.execCommand('insertText', false, lines.join(' '));
      return;
    }
    lines[0] = input.value.slice(0, input.selectionStart) + lines[0];
    lines[lines.length - 1] += input.value.slice(input.selectionEnd);
    onsplit(lines);
  });
  return input;
}

export function labelled(label, control, { hint, wide } = {}) {
  const id = control.id || (control.id = newId());
  return h('div', { class: `field${wide ? ' wide' : ''}` },
    h('label', { for: id }, label), control, hint && h('p', { class: 'hint' }, hint));
}

/** Text field for obj[key]. */
export function field({ doc, obj, path, order }, key, label, options = {}) {
  const { optional, hint, wide, ...rest } = options;
  const control = boundInput({
    doc, key: `${path}.${key}`, value: obj[key], set: v => setKey(obj, key, v, { optional, order }), ...rest,
  });
  return labelled(optional ? h('span', null, label, h('em', null, ' optional')) : label, control, { hint, wide: wide ?? (rest.area || rest.code) });
}

export function select(label, value, options, onchange, props = {}) {
  return h('select', { 'aria-label': label, onchange: ev => onchange(ev.target.value), value, ...props },
    options.map(([v, text]) => h('option', { value: v }, text)));
}

// ── Cards ────────────────────────────────────────────────────────────

/** A collapsible row. title and summary are functions so they track typing. */
export function card({ obj, path, title, summary = () => '', badge, open = false, handle, controls, body, item = true, cls = '' }) {
  const opened = isOpen(obj, open);
  const titleEl = h('span', { class: 'card-title' });
  const summaryEl = h('span', { class: 'card-summary' });
  const bodyId = newId();
  const el = h('article', { class: `card ${opened ? 'open' : ''} ${cls}`, 'data-path': path, 'data-item': item },
    h('header', { class: 'card-head' },
      handle,
      h('button', {
        type: 'button', class: 'card-toggle', 'aria-expanded': String(opened), 'aria-controls': bodyId, 'data-control': 'toggle',
        onclick: () => { setOpen(obj, !opened); focusNext(path, { control: 'toggle' }); app.refresh({ render: true }); },
      }, icon('chevron'), titleEl, badge, summaryEl),
      controls),
    opened && h('div', { class: 'card-body', id: bodyId }, body()));
  el._refresh = () => {
    titleEl.textContent = title() || 'Untitled';
    titleEl.classList.toggle('untitled', !title());
    summaryEl.textContent = summary();
  };
  el._refresh();
  return el;
}

// ── Reorderable lists ────────────────────────────────────────────────

/**
 * list = { doc, arr, path, kind, onmove }. Items can be dragged between lists of
 * the same kind. onmove(from, to, targetList) replaces the default array move.
 */
export function listBox(list, children, cls = '') {
  const box = h('div', { class: `list ${cls}`, 'data-drop': list.kind || `${list.doc}:${list.path}` }, children);
  box._list = list;
  return box;
}

function moveItem(from, index, to, target) {
  if (from.onmove) from.onmove(index, to, target);
  else edit([...new Set([from.doc, to.doc])], () => to.arr.splice(target, 0, ...from.arr.splice(index, 1)));
}

/** Up / down / duplicate / remove buttons for item i. */
export function controls(list, i, name, { duplicate = true, remove = true, count = list.arr.length, extra } = {}) {
  const shift = by => {
    focusNext(`${list.path}.${i + by}`, { control: by < 0 ? 'up' : 'down' });
    moveItem(list, i, list, i + by);
  };
  return h('div', { class: 'controls' },
    extra,
    iconButton('up', `Move ${name} up`, () => shift(-1), { disabled: i === 0, 'data-control': 'up' }),
    iconButton('down', `Move ${name} down`, () => shift(1), { disabled: i === count - 1, 'data-control': 'down' }),
    duplicate && iconButton('copy', `Duplicate ${name}`, () => {
      const copy = clone(list.arr[i]);
      if (typeof duplicate === 'function') duplicate(copy);
      if (copy && typeof copy === 'object') setOpen(copy, true);
      focusNext(`${list.path}.${i + 1}`);
      edit(list.doc, () => list.arr.splice(i + 1, 0, copy));
    }),
    remove && iconButton('remove', `Remove ${name}`, () => {
      removeWithUndo(list.doc, name[0].toUpperCase() + name.slice(1), () => list.arr.splice(i, 1));
    }));
}

export function addItem(list, value, at = list.arr.length) {
  if (value && typeof value === 'object') setOpen(value, true);
  focusNext(`${list.path}.${at}`);
  edit(list.doc, () => list.arr.splice(at, 0, value));
}

export const addButton = (label, onclick) =>
  h('button', { type: 'button', class: 'add', onclick }, icon('plus'), label);

/** Editor for a list of strings: rows of text, or compact chips. */
export function stringList(owner, key, label, { noun = 'item', chips = false } = {}) {
  const { doc, obj, path } = owner;
  const arr = obj[key];
  const list = { doc, arr, path: `${path}.${key}` };
  const rows = arr.map((text, i) => {
    const itemPath = `${list.path}.${i}`;
    const split = parts => {
      focusNext(`${list.path}.${i + parts.length - 1}`, { caret: 0 });
      edit(doc, () => arr.splice(i, 1, ...parts));
    };
    const input = boundInput({
      doc, key: itemPath, value: text, set: v => { arr[i] = v; }, area: !chips, onsplit: split,
      onemptyback: () => {
        if (i > 0) focusNext(`${list.path}.${i - 1}`, { caret: arr[i - 1].length });
        edit(doc, () => arr.splice(i, 1));
      },
      'aria-label': `${label} ${i + 1}`, size: chips ? Math.max(4, text.length) : null,
    });
    if (chips) input.addEventListener('input', () => { input.size = Math.max(4, input.value.length); });
    return h('div', { class: chips ? 'chip' : 'row', 'data-item': true, 'data-path': itemPath },
      grip(`${noun} ${i + 1}`), input,
      chips
        ? iconButton('remove', `Remove ${text || noun}`, () => removeWithUndo(doc, text || noun, () => arr.splice(i, 1)))
        : controls(list, i, `${noun} ${i + 1}`, { duplicate: false }));
  });
  return h('div', { class: 'group', role: 'group', 'aria-label': label },
    h('p', { class: 'group-label' }, label),
    listBox(list, rows, chips ? 'chips' : 'rows'),
    addButton(`Add ${noun}`, () => addItem(list, '')));
}

/** Editor for a list of small objects, each shown as a boxed set of fields. */
export function objectList(owner, key, label, { noun = 'item', make, fields, cls = '' }) {
  const { doc, obj, path } = owner;
  const arr = obj[key];
  const list = { doc, arr, path: `${path}.${key}` };
  return h('div', { class: 'group', role: 'group', 'aria-label': label },
    label && h('p', { class: 'group-label' }, label),
    listBox(list, arr.map((item, i) => {
      const itemPath = `${list.path}.${i}`;
      return h('div', { class: `box ${cls}`, 'data-item': true, 'data-path': itemPath },
        grip(`${noun} ${i + 1}`),
        h('div', { class: 'fields' }, fields({ doc, obj: item, path: itemPath, order: Object.keys(make()) })),
        controls(list, i, `${noun} ${i + 1}`));
    })),
    addButton(`Add ${noun}`, () => addItem(list, make())));
}

// ── Drag and drop ────────────────────────────────────────────────────

export const grip = label =>
  h('button', { type: 'button', class: 'grip', tabindex: '-1', title: 'Drag to move', 'aria-label': `Drag ${label}`, onpointerdown: startDrag }, icon('grip'));

const itemsOf = box => [...box.children].filter(el => el.hasAttribute('data-item'));

function findTarget(kind, x, y) {
  let best = null;
  for (const box of document.querySelectorAll(`[data-drop="${CSS.escape(kind)}"]`)) {
    const r = box.getBoundingClientRect();
    const distance = Math.max(r.top - y, y - r.bottom, 0) + Math.max(r.left - x, x - r.right, 0);
    if (!best || distance < best.distance) best = { box, r, distance };
  }
  if (!best) return null;
  const items = itemsOf(best.box);
  const rects = items.map(el => el.getBoundingClientRect());
  if (best.box.classList.contains('chips') && items.length) {
    let near = 0;
    const gap = r => Math.hypot(x - (r.left + r.width / 2), (y - (r.top + r.height / 2)) * 4);
    rects.forEach((r, i) => { if (gap(r) < gap(rects[near])) near = i; });
    const r = rects[near];
    const after = x > r.left + r.width / 2;
    return { box: best.box, index: near + after, line: { left: (after ? r.right + 2 : r.left - 4), top: r.top, width: 2, height: r.height } };
  }
  const index = rects.filter(r => r.top + r.height / 2 < y).length;
  const at = !items.length ? best.r.top + 4 : index === 0 ? rects[0].top - 4 : rects[index - 1].bottom + 3;
  return { box: best.box, index, line: { left: best.r.left, top: at, width: best.r.width, height: 2 } };
}

function startDrag(ev) {
  if (ev.button) return;
  ev.preventDefault();
  const handle = ev.currentTarget;
  const item = handle.closest('[data-item]');
  const from = item.parentElement;
  const kind = from.dataset.drop;
  const index = itemsOf(from).indexOf(item);
  const view = $('#view');
  const origin = { x: ev.clientX, y: ev.clientY };
  const point = { ...origin };
  let target = null, started = false, frame = 0;
  const line = h('div', { class: 'drop-line' });
  const ghost = h('div', { class: 'drag-ghost' },
    $('.card-title', item)?.textContent || $('.block-type', item)?.textContent || $('input, textarea', item)?.value || 'Item');

  const begin = () => {
    started = true;
    document.body.classList.add('is-dragging');
    item.classList.add('dragging');
    if (from.classList.contains('collapse-on-drag')) {
      // Tall open sections are hard to sort, so fold them while keeping the grip under the pointer
      const before = handle.getBoundingClientRect().top;
      from.classList.add('sorting');
      view.scrollTop += handle.getBoundingClientRect().top - before;
    }
    document.body.append(line, ghost);
    tick();
  };
  const tick = () => {
    const r = view.getBoundingClientRect();
    const edge = 70;
    if (point.y < r.top + edge) view.scrollTop -= (r.top + edge - point.y) / 5;
    if (point.y > r.bottom - edge) view.scrollTop += (point.y - r.bottom + edge) / 5;
    target = findTarget(kind, point.x, point.y);
    if (target) for (const [k, v] of Object.entries(target.line)) line.style[k] = `${v}px`;
    ghost.style.transform = `translate(${point.x + 14}px, ${point.y + 10}px)`;
    frame = requestAnimationFrame(tick);
  };
  const move = e => {
    Object.assign(point, { x: e.clientX, y: e.clientY });
    if (!started && Math.hypot(point.x - origin.x, point.y - origin.y) > 4) begin();
  };
  const finish = drop => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', escape, true);
    if (!started) return;
    document.body.classList.remove('is-dragging');
    item.classList.remove('dragging');
    from.classList.remove('sorting');
    line.remove();
    ghost.remove();
    const to = target && target.index - (target.box === from && target.index > index);
    if (!drop || !target || (target.box === from && to === index)) return;
    focusNext(`${target.box._list.path}.${to}`, { control: 'toggle' });
    moveItem(from._list, index, target.box._list, to);
  };
  const up = () => finish(true);
  const cancel = () => finish(false);
  const escape = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', escape, true);
}

// ── Link targets ─────────────────────────────────────────────────────

const LINK_NOTES = {
  empty: 'No target set.',
  placeholder: 'This is a placeholder, not a real link.',
  missing: "That page or file doesn't exist.",
  'missing-section': "That section doesn't exist on the page.",
};

/** Choose what a link points to: a page (and section), a file, or a web address. */
export function linkField({ doc, path, value, set, label = 'Links to' }) {
  const target = resolveUrl(doc, value);
  const internal = 'path' in target && target.kind !== 'missing';
  const change = url => { focusNext(path); edit(doc, () => set(url)); };
  const option = (p, text) => h('option', { value: p }, text);
  const pages = ['main', ...projectNames()].map(n => option(htmlPath(n), pageTitle(n)));
  const others = app.otherPages.map(p => option(p.path, p.title));
  const files = app.siteFiles.filter(f => f.endsWith('.pdf')).map(f => option(f, f));
  const known = [...pages, ...others, ...files].some(o => o.value === target.path);
  const id = newId();

  const picker = h('select', {
    id, value: internal ? target.path : target.kind === 'missing' ? 'missing' : 'web',
    onchange: ev => change(ev.target.value === 'web' ? 'https://' : relativeUrl(doc, ev.target.value)),
  },
    h('option', { value: 'web' }, 'Web or email address'),
    target.kind === 'missing' && h('option', { value: 'missing', disabled: true }, `Missing: ${target.path}`),
    h('optgroup', { label: 'Pages' }, pages),
    others.length > 0 && h('optgroup', { label: 'Hand-written pages' }, others),
    files.length > 0 && h('optgroup', { label: 'Files' }, files),
    internal && !known && option(target.path, target.path));

  const page = internal && nameForPath(target.path);
  const sections = page && anchors(page);
  const extra = !internal && target.kind !== 'missing'
    ? boundInput({ doc, key: `${path}.url`, value, set, 'aria-label': 'Web address', placeholder: 'https://', inputmode: 'url' })
    : sections?.length > 0 && select('Section', target.anchor || '', [
      ['', 'Top of the page'], ...sections.map(s => [s.id, s.title]),
      ...(target.kind === 'missing-section' ? [[target.anchor, `Missing: #${target.anchor}`]] : []),
    ], anchor => change(relativeUrl(doc, target.path, anchor)));

  const note = h('p', { class: 'note warn' });
  const showNote = () => {
    const { kind } = resolveUrl(doc, extra?.matches?.('input') ? extra.value : value);
    note.textContent = LINK_NOTES[kind] || '';
    note.hidden = !LINK_NOTES[kind];
  };
  showNote();
  if (extra?.matches?.('input')) extra.addEventListener('input', showNote);
  return h('div', { class: 'field wide link-field', 'data-path': path },
    h('label', { for: id }, label), h('div', { class: 'link-inputs' }, picker, extra), note);
}

// ── Images ───────────────────────────────────────────────────────────

export function imageField({ doc, obj, path }, key = 'src') {
  const src = obj[key];
  const target = resolveUrl(doc, src);
  const missing = target.kind === 'missing';
  const use = imagePath => {
    focusNext(path);
    edit(doc, () => { obj[key] = imagePath.includes('://') ? imagePath : relativeUrl(doc, imagePath); });
  };
  const upload = async file => {
    const saved = file && await uploadImage(file, doc);
    if (saved) use(saved);
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => upload(file.files[0]) });
  const box = h('div', { class: 'image-field' },
    h('div', { class: `thumb${missing ? ' broken' : ''}` },
      src && !missing ? h('img', { src: imageUrl(doc, src), alt: '' }) : h('span', null, missing ? 'File missing' : 'No image')),
    h('div', { class: 'image-side' },
      h('div', { class: 'button-row' },
        button(src ? 'Change image' : 'Choose image', async () => { const p = await pickImage(doc); if (p) use(p); }),
        button('Upload', () => file.click()),
        src && button('Remove', () => edit(doc, () => { obj[key] = ''; }), { class: 'btn quiet' }), file),
      h('p', { class: src ? `path${missing ? ' warn' : ''}` : 'hint' },
        src || 'The page shows a placeholder until you choose an image. You can also drop a file here.')));
  const over = on => ev => {
    if (!ev.dataTransfer?.types.includes('Files')) return;
    ev.preventDefault();
    box.classList.toggle('drop', on);
  };
  box.addEventListener('dragover', over(true));
  box.addEventListener('dragleave', over(false));
  box.addEventListener('drop', ev => { over(false)(ev); upload(ev.dataTransfer.files[0]); });
  return box;
}
