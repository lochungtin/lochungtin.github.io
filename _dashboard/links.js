// What links to what: the Links screen, the reading order, and creating,
// renaming and deleting pages (which all have to keep links in step).

import {
  app, button, clone, dialog, edit, h, htmlPath, isProject, nameForPath, pageTitle, projectNames,
  relativeUrl, resolveUrl, setOpen, toast,
} from './core.js';
import { addButton, boundInput, card, controls, grip, linkField, listBox } from './forms.js';

// ── Reading links ────────────────────────────────────────────────────

/**
 * Every link written in the JSON files. set(url) changes it, remove() takes it out;
 * call both inside edit().
 */
export function linksFrom(doc) {
  const data = app.docs[doc];
  const links = [];
  const inList = (arr, base, kind, label) => arr.forEach((item, i) => {
    if (item.separator) return;
    links.push({
      doc, kind, path: `${base}.${i}`, label: item[label], url: item.url ?? '',
      set: url => { item.url = url; }, remove: () => arr.splice(arr.indexOf(item), 1),
    });
  });
  if (doc === 'main') {
    inList(data.projects, 'projects', 'Project list', 'name');
    inList(data.about.socials, 'about.socials', 'Connect', 'label');
    data.academics.publications.forEach((item, i) => item.url && links.push({
      doc, kind: 'Publication', path: `academics.publications.${i}`, label: item.title, url: item.url,
      set: url => { item.url = url; }, remove: () => { delete item.url; },
    }));
    return links;
  }
  const { meta } = data;
  links.push({
    doc, kind: 'Back to main page', path: 'meta.portfolio_url', label: '← All Projects', url: meta.portfolio_url ?? '',
    set: url => { meta.portfolio_url = url; },
  });
  for (const [key, kind] of [['prev_project', 'Previous page'], ['next_project', 'Next page']]) {
    if (!meta[key]) continue;
    links.push({
      doc, kind, key, path: `meta.${key}`, label: meta[key].label, url: meta[key].url ?? '',
      set: url => { meta[key].url = url; }, remove: () => { meta[key] = null; },
    });
  }
  inList(meta.links || [], 'meta.links', 'Page header', 'label');
  return links;
}

const publishedPages = () => ['main', ...projectNames()];

/** Pages that link to this path: [{ title, name, kind }], leaving out automatic back links. */
export function linksTo(path) {
  const found = [];
  for (const doc of publishedPages()) {
    for (const link of linksFrom(doc)) {
      if (link.path === 'meta.portfolio_url') continue;
      if (htmlPath(doc) !== path && resolveUrl(doc, link.url).path === path) found.push({ title: pageTitle(doc), name: doc, kind: link.kind });
    }
  }
  for (const page of app.otherPages) {
    if (page.path !== path && page.links.some(url => resolveFrom(page.path, url) === path)) found.push({ title: page.title, kind: 'Hand-written page' });
  }
  return found;
}

function resolveFrom(path, url) {
  if (!url || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return null;
  return new URL(url, `http://site/${path}`).pathname.slice(1) || 'index.html';
}

// ── Reading order: the previous / next links between project pages ───

function sibling(doc, key) {
  const link = app.docs[doc].meta[key];
  const name = link && nameForPath(resolveUrl(doc, link.url).path);
  return name && isProject(name) && name !== doc ? name : null;
}

export const neighbours = doc => (isProject(doc)
  ? { prev: sibling(doc, 'prev_project'), next: sibling(doc, 'next_project') } : {});

/** Project pages in reading order, following the next links (or previous links where next is missing). */
export function readingOrder() {
  const names = projectNames();
  const next = {};
  for (const n of names) if (sibling(n, 'next_project')) next[n] = sibling(n, 'next_project');
  for (const n of names) {
    const prev = sibling(n, 'prev_project');
    if (prev && !next[prev] && !Object.values(next).includes(n)) next[prev] = n;
  }
  const targets = new Set(Object.values(next));
  const linked = names.filter(n => next[n] || targets.has(n));
  const order = [];
  const follow = n => { while (n && !order.includes(n)) { order.push(n); n = next[n]; } };
  linked.filter(n => !targets.has(n)).forEach(follow);
  linked.forEach(follow); // loops have no starting page
  return order;
}

const bare = label => label.replace(/^←\s*|\s*→$/g, '');
const squash = text => text.toLowerCase().replace(/\s+/g, '');

/** How links name a page: its title, or the spelling links already use ("CoinControl" for "Coin Control"). */
function linkName(doc) {
  const title = pageTitle(doc);
  for (const other of projectNames()) {
    for (const key of ['prev_project', 'next_project']) {
      const label = sibling(other, key) === doc && bare(app.docs[other].meta[key].label || '');
      if (label && squash(label) === squash(title)) return label;
    }
  }
  return title;
}

/** Rewrite the previous / next links so the pages follow this order. Call inside edit(). */
function applyOrder(order, removed = []) {
  const names = Object.fromEntries(order.map(doc => [doc, linkName(doc)])); // read before any link changes
  const link = (doc, key, target, label) => {
    const { meta } = app.docs[doc];
    if (target) meta[key] = { label, url: relativeUrl(doc, htmlPath(target)) };
    else meta[key] = null;
  };
  order.forEach((doc, i) => {
    const [prev, next] = [order[i - 1], order[i + 1]];
    link(doc, 'prev_project', prev, prev && `← ${names[prev]}`);
    link(doc, 'next_project', next, next && `${names[next]} →`);
  });
  for (const doc of removed) {
    link(doc, 'prev_project');
    link(doc, 'next_project');
  }
}

const pad = n => String(n).padStart(2, '0');

// ── Problems ─────────────────────────────────────────────────────────

const PROBLEMS = {
  empty: link => `${link.kind} “${link.label || 'untitled'}” has no target`,
  placeholder: link => `${link.kind} “${link.label || 'untitled'}” is a placeholder (${link.url})`,
  missing: link => `${link.kind} “${link.label || 'untitled'}” goes to a page that doesn't exist (${link.url})`,
  'missing-section': link => `${link.kind} “${link.label || 'untitled'}” goes to a section that doesn't exist (${link.url})`,
};

/** [{ doc, text, fix: { label, run } }] */
export function problems() {
  const found = [];
  const order = readingOrder();
  for (const doc of publishedPages()) {
    for (const link of linksFrom(doc)) {
      const { kind } = resolveUrl(doc, link.url);
      if (!PROBLEMS[kind]) continue;
      const fix = link.path === 'meta.portfolio_url'
        ? { label: 'Link to main page', run: () => edit(doc, () => link.set(relativeUrl(doc, 'index.html'))) }
        : { label: link.kind === 'Project list' ? 'Remove from list' : 'Remove link', run: () => edit(doc, link.remove) };
      found.push({ doc, text: PROBLEMS[kind](link), fix, path: link.path });
    }
    if (doc === 'main') continue;

    const at = order.indexOf(doc);
    for (const [key, target, word] of [['prev_project', order[at - 1], 'Previous'], ['next_project', order[at + 1], 'Next']]) {
      if (at < 0) break;
      const current = sibling(doc, key);
      const label = app.docs[doc].meta[key]?.label || '';
      const relink = { label: 'Fix', run: () => edit('*', () => applyOrder(order)) };
      if (current !== (target ?? null)) {
        found.push({ doc, text: `${word} link should go to ${target ? `“${pageTitle(target)}”` : 'nothing'}, to match the reading order`, fix: relink });
      } else if (target && squash(bare(label)) !== squash(pageTitle(target))) {
        found.push({
          doc, text: `${word} link says “${label}” but the page is called “${pageTitle(target)}”`,
          fix: { label: 'Update text', run: () => edit('*', () => applyOrder(order)) },
        });
      }
    }
    if (!linksTo(htmlPath(doc)).length) {
      found.push({ doc, text: 'No other page links here, so visitors can’t find it', fix: { label: 'Add to main page', run: () => edit('main', () => listOnMain(doc)) } });
    }
  }
  return found;
}

const mainEntry = doc => app.docs.main.projects.find(p => !p.separator && resolveUrl('main', p.url).path === htmlPath(doc));

function listOnMain(doc) {
  const { meta } = app.docs[doc];
  app.docs.main.projects.push({ name: pageTitle(doc), description: meta.tagline || '', tech: meta.stack || '', url: relativeUrl('main', htmlPath(doc)) });
}

// ── Links screen ─────────────────────────────────────────────────────

const goTo = (doc, path) => { location.hash = `#/page/${doc}${path ? `/${path}` : ''}`; };

function orderEditor() {
  const order = readingOrder();
  const outside = projectNames().filter(n => !order.includes(n));
  const lists = { order: { doc: 'order', arr: order, path: 'order', kind: 'reading-order' }, outside: { doc: 'order', arr: outside, path: 'outside', kind: 'reading-order' } };
  const move = from => (index, to, target) => {
    const next = [...order];
    const name = from.arr[index];
    if (from === lists.order) next.splice(index, 1);
    else if (to === lists.outside) return;
    if (to === lists.order) next.splice(target, 0, name);
    edit('*', () => applyOrder(next, next.includes(name) ? [] : [name]));
  };
  lists.order.onmove = move(lists.order);
  lists.outside.onmove = move(lists.outside);
  const row = (list, doc, i) => h('div', { class: 'order-row', 'data-item': true, 'data-path': `${list.path}.${i}` },
    grip(pageTitle(doc)),
    h('span', { class: 'mono' }, app.docs[doc].meta.number || '--'),
    h('span', { class: 'card-title' }, pageTitle(doc)),
    list === lists.order
      ? controls(list, i, pageTitle(doc), {
        duplicate: false, remove: false, extra: button('Take out', () => list.onmove(i, lists.outside, 0), { class: 'btn small quiet' }),
      })
      : button('Add to the end', () => list.onmove(i, lists.order, order.length), { class: 'btn small' }));
  const numbered = order.every((doc, i) => app.docs[doc].meta.number === pad(i + 1));
  return h('section', null,
    h('h2', null, 'Reading order'),
    h('p', { class: 'hint' }, 'Sets the previous and next links at the bottom of each project page. Moving a page updates its neighbours too.'),
    listBox(lists.order, order.map((doc, i) => row(lists.order, doc, i)), 'order-list'),
    !numbered && button('Renumber these pages from 01', () => edit('*', () => order.forEach((doc, i) => { app.docs[doc].meta.number = pad(i + 1); }))),
    h('h3', null, 'Not in the reading order'),
    listBox(lists.outside, outside.length
      ? outside.map((doc, i) => row(lists.outside, doc, i))
      : h('p', { class: 'hint empty' }, 'Every project page is in the reading order. Drag one here to take it out.'), 'order-list'));
}

function inbound(path) {
  const from = linksTo(path);
  if (!from.length) return h('p', { class: 'note warn' }, 'No other page links here.');
  return h('p', { class: 'inbound' }, 'Linked from ', from.map(f =>
    (f.name ? button(`${f.title} (${f.kind.toLowerCase()})`, () => goTo(f.name), { class: 'link-chip' }) : h('span', { class: 'link-chip' }, f.title))));
}

const openCards = {}; // stable keys for this screen's cards

function pageLinks(doc) {
  const links = linksFrom(doc);
  const path = htmlPath(doc);
  const listed = isProject(doc) && mainEntry(doc);
  return card({
    obj: (openCards[doc] ||= {}), path: `links-${doc}`, item: false, title: () => pageTitle(doc),
    summary: () => `${links.length} out · ${linksTo(path).length} in`,
    body: () => [
      doc !== 'main' && inbound(path),
      doc !== 'main' && h('label', { class: 'check' }, h('input', {
        type: 'checkbox', checked: !!listed,
        onchange: ev => edit('main', () => {
          if (ev.target.checked) listOnMain(doc);
          else app.docs.main.projects.splice(app.docs.main.projects.indexOf(mainEntry(doc)), 1);
        }),
      }), 'In the project list on the main page'),
      h('div', { class: 'link-rows' }, links.map(link => {
        const id = `links-${doc}-${link.path}`;
        return h('div', { class: 'link-row' },
          h('div', { class: 'link-row-head' },
            h('span', { class: 'block-type' }, link.kind),
            link.key
              ? boundInput({ doc, key: `${id}-label`, value: link.label, set: v => { app.docs[doc].meta[link.key].label = v; }, 'aria-label': `${link.kind} text` })
              : h('span', { class: 'link-label' }, link.label || 'Untitled'),
            link.path !== 'meta.portfolio_url' && !link.key && button('Edit', () => goTo(doc, link.path), { class: 'btn small quiet' }),
            link.remove && link.kind !== 'Project list' && button('Remove', () => edit(doc, link.remove), { class: 'btn small quiet' })),
          linkField({ doc, path: id, value: link.url, set: link.set }));
      })),
      doc !== 'main' && addButton('Add a link to the page header', () => edit(doc, () => {
        const { meta } = app.docs[doc];
        meta.links = [...(meta.links || []), { label: 'New link', url: 'https://' }];
      })),
    ],
  });
}

export function linksView() {
  const issues = problems();
  const order = readingOrder();
  const pages = ['main', ...order, ...projectNames().filter(n => !order.includes(n))];
  return [
    h('header', { class: 'page-head' }, h('h1', null, 'Links'),
      h('p', { class: 'hint' }, 'Which pages lead to which. Changes here are saved with the Save button, like any other edit.')),
    h('section', null,
      h('h2', null, issues.length ? `To fix (${issues.length})` : 'No problems found'),
      issues.length > 0 && h('ul', { class: 'issues' }, issues.map(issue => h('li', null,
        h('div', null, h('strong', null, pageTitle(issue.doc)), h('span', null, issue.text)),
        h('div', { class: 'button-row' },
          issue.path && issue.path !== 'meta.portfolio_url' && button('Change', () => {
            setOpen(openCards[issue.doc] ||= {}, true);
            app.refresh({ render: true });
            const target = document.querySelector(`[data-path="${CSS.escape(`links-${issue.doc}-${issue.path}`)}"]`);
            target?.scrollIntoView({ block: 'center' });
            target?.querySelector('select').focus({ preventScroll: true });
          }, { class: 'btn small' }),
          button(issue.fix.label, issue.fix.run, { class: 'btn small' })))))),
    orderEditor(),
    h('section', null, h('h2', null, 'Links by page'), pages.map(pageLinks)),
    app.otherPages.length > 0 && h('section', null, h('h2', null, 'Hand-written pages'),
      h('p', { class: 'hint' }, 'These are plain HTML files, so their own links are edited in the file.'),
      app.otherPages.map(page => h('div', { class: 'box plain' },
        h('strong', null, page.title), h('p', { class: 'path' }, page.path), inbound(page.path)))),
  ];
}

// ── Creating, renaming and deleting pages ────────────────────────────

const fileName = text => `project_${text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

function nameProblem(name) {
  if (!/^project_[a-z0-9_]+$/.test(name)) return 'Use letters, numbers and underscores.';
  if (name in app.docs || name in app.disk) return 'A page with this address already exists.';
  return '';
}

function textInput(label, props = {}) {
  const input = h('input', { type: 'text', id: `new-${label.replace(/\W+/g, '-')}`, ...props });
  return { input, row: h('div', { class: 'field' }, h('label', { for: input.id }, label), input) };
}

function blankPage() {
  return {
    meta: {
      nav_logo: '', portfolio_url: '', title_prefix: '', title_italic: '', number: '', tagline: '', status: 'In Progress',
      year: String(new Date().getFullYear()), role: '', stack: '', tags: [], links: [], prev_project: null, next_project: null,
    },
    sections: [{ id: 'overview', title: 'Overview', blocks: [{ type: 'paragraph', style: 'lead', text: '' }] }],
  };
}

export async function newPage(source = '') {
  const first = textInput('Title, first line');
  const second = textInput('Title, second line in italics');
  const address = textInput('Web address');
  const note = h('p', { class: 'hint' });
  let typed = false;
  const update = () => {
    const base = fileName(`${first.input.value} ${second.input.value}`);
    if (!typed) address.input.value = base === 'project_' ? '' : base.replace(/^project_/, '');
    const problem = address.input.value && nameProblem(fileName(address.input.value));
    note.textContent = problem || (address.input.value ? `${htmlPath(fileName(address.input.value))}` : 'Filled in from the title.');
    note.classList.toggle('warn', !!problem);
  };
  first.input.addEventListener('input', update);
  second.input.addEventListener('input', update);
  address.input.addEventListener('input', () => { typed = address.input.value !== ''; update(); });
  update();
  const from = h('select', { id: 'new-source', value: source },
    h('option', { value: '' }, 'A blank page'),
    app.docs[app.template] && h('option', { value: app.template }, 'The template, with example blocks'),
    h('optgroup', { label: 'A copy of' }, projectNames().map(n => h('option', { value: n }, pageTitle(n)))));
  const list = h('input', { type: 'checkbox', checked: true });
  const chain = h('input', { type: 'checkbox', checked: true });

  const name = await dialog({
    title: source ? `Duplicate ${pageTitle(source)}` : 'New project page',
    body: [first.row, second.row, h('div', null, address.row, note),
      h('div', { class: 'field' }, h('label', { for: 'new-source' }, 'Start from'), from),
      h('label', { class: 'check' }, list, 'Add it to the project list on the main page'),
      h('label', { class: 'check' }, chain, 'Add it to the end of the reading order')],
    actions: [{
      label: 'Create page', primary: true,
      value: () => {
        if (!first.input.value.trim() && !second.input.value.trim()) { first.input.focus(); return undefined; }
        const chosen = fileName(address.input.value);
        if (nameProblem(chosen)) { address.input.focus(); return undefined; }
        return chosen;
      },
    }, { label: 'Cancel', value: null }],
  });
  if (!name) return;

  edit('*', () => {
    const order = readingOrder();
    const numbers = projectNames().map(n => parseInt(app.docs[n].meta.number, 10) || 0);
    const data = from.value ? clone(app.docs[from.value]) : blankPage();
    Object.assign(data.meta, {
      nav_logo: app.docs[projectNames()[0]]?.meta.nav_logo || app.docs.main.meta.initials,
      portfolio_url: '../index.html', title_prefix: first.input.value.trim(), title_italic: second.input.value.trim(),
      number: pad(Math.max(0, ...numbers) + 1), prev_project: null, next_project: null,
    });
    if (from.value === app.template) data.meta.links = [];
    app.docs[name] = data;
    if (list.checked) listOnMain(name);
    if (chain.checked) applyOrder([...order, name]);
  });
  goTo(name);
  toast('Page added. It is created on disk when you save.');
}

export const duplicatePage = name => newPage(name);

export async function renamePage(name) {
  const address = textInput('Web address', { value: name.replace(/^project_/, '') });
  const note = h('p', { class: 'hint' });
  const chosen = () => fileName(address.input.value);
  const update = () => {
    const problem = chosen() !== name && nameProblem(chosen());
    note.textContent = problem || `${htmlPath(chosen())}`;
    note.classList.toggle('warn', !!problem);
  };
  address.input.addEventListener('input', update);
  update();
  const next = await dialog({
    title: 'Change web address',
    body: [address.row, note, h('p', { class: 'hint' }, 'Links from your other pages are updated. Links from other websites to the old address will stop working.')],
    actions: [{
      label: 'Change address', primary: true,
      value: () => {
        if (chosen() === name) return null;
        if (nameProblem(chosen())) { address.input.focus(); return undefined; }
        return chosen();
      },
    }, { label: 'Cancel', value: null }],
  });
  if (!next) return;
  edit('*', () => {
    const old = htmlPath(name);
    const uses = Object.keys(app.docs).flatMap(linksFrom).map(link => ({ link, target: resolveUrl(link.doc, link.url) }))
      .filter(u => u.target.path === old);
    for (const { link, target } of uses) link.set(relativeUrl(link.doc, htmlPath(next), target.anchor));
    app.docs[next] = app.docs[name];
    delete app.docs[name];
  });
  goTo(next);
}

export async function deletePage(name) {
  const title = pageTitle(name);
  const users = [...new Set(linksTo(htmlPath(name)).map(l => l.title))];
  const sure = await dialog({
    title: `Delete “${title}”?`,
    body: [
      h('p', null, `This removes data/${name}.json and ${htmlPath(name)} the next time you save.`),
      users.length > 0 && h('p', null, `Links to it will be removed from: ${users.join(', ')}.`),
      h('p', { class: 'hint' }, 'You can undo this. Its images stay in the library.'),
    ],
    actions: [{ label: 'Delete page', value: true, primary: true, danger: true }, { label: 'Cancel', value: null }],
  });
  if (!sure) return;
  edit('*', () => {
    const order = readingOrder().filter(n => n !== name);
    const path = htmlPath(name);
    const uses = Object.keys(app.docs).filter(n => n !== name).flatMap(linksFrom)
      .filter(link => link.remove && resolveUrl(link.doc, link.url).path === path);
    delete app.docs[name];
    uses.forEach(link => link.remove());
    applyOrder(order);
  });
  goTo('main');
}
