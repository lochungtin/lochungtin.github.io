// Editors for the main page and the project pages.

import {
  app, button, clone, edit, h, htmlPath, icon, iconButton, isOpen, mainSections, menu, pageTitle,
  removeWithUndo, setKey, setOpen, slug, toast, undo, unsaved,
} from './core.js';
import {
  addButton, addItem, boundInput, card, controls, field, focusNext, grip, imageField, labelled,
  linkField, listBox, objectList, select, stringList,
} from './forms.js';
import { deletePage, duplicatePage, neighbours, renamePage } from './links.js';

const words = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

// ── Project page blocks ──────────────────────────────────────────────

const asText = item => (typeof item === 'string' ? item : [item.title, item.text].filter(Boolean).join(': '));
const asStep = item => (typeof item === 'string' ? { title: item, text: '' } : item);
const BOLD_HINT = 'Use **double asterisks** for bold.';

const BLOCKS = {
  paragraph: {
    label: 'Paragraph', hint: 'Plain text',
    make: () => ({ type: 'paragraph', text: '' }), order: ['type', 'style', 'text'],
    styles: [['body', 'Normal'], ['lead', 'Large intro']],
  },
  image: {
    label: 'Image', hint: 'One picture with a caption',
    make: () => ({ type: 'image', src: '', alt: '', label: '', caption: '' }),
  },
  gallery: {
    label: 'Gallery', hint: 'Scrolling strip of pictures',
    make: () => ({ type: 'gallery', title: '', items: [{ src: '', alt: '', caption: '' }] }), order: ['type', 'title', 'items'],
  },
  bullet_list: {
    label: 'Bullet list', hint: 'Dashes or boxed rows',
    make: () => ({ type: 'bullet_list', style: 'simple', items: [''] }), order: ['type', 'style', 'title', 'items'],
    styles: [['simple', 'Dashes'], ['boxed', 'Boxed rows']],
  },
  numbered_list: {
    label: 'Numbered list', hint: 'Steps, ranked items, next steps',
    make: () => ({ type: 'numbered_list', style: 'simple', items: [''] }), order: ['type', 'style', 'title', 'items'],
    styles: [['simple', 'Plain'], ['steps', 'Big steps'], ['boxed', 'Boxed rows'], ['next', "What's next"]],
  },
  callout: {
    label: 'Key numbers', hint: 'Up to four large stats',
    make: () => ({ type: 'callout', stats: [{ num: '', label: '' }] }),
  },
  quote: {
    label: 'Quote', hint: 'With an optional source',
    make: () => ({ type: 'quote', text: '' }), order: ['type', 'text', 'cite'],
  },
  table: {
    label: 'Table', hint: 'Columns and highlighted rows',
    make: () => ({ type: 'table', headers: ['', ''], rows: [{ cells: ['', ''], highlight: false }] }),
  },
  code: {
    label: 'Code', hint: 'With a language and file name',
    make: () => ({ type: 'code', lang: '', filename: '', code: '' }),
  },
  challenges: {
    label: 'Challenges', hint: 'Titled cards',
    make: () => ({ type: 'challenges', items: [{ title: '', text: '' }] }),
  },
};

function setStyle(ctx, block, style) {
  edit(ctx.doc, () => {
    if (block.type === 'paragraph' && style === 'body') delete block.style;
    else setKey(block, 'style', style, ctx);
    if (block.type === 'numbered_list') block.items = block.items.map(style === 'steps' ? asStep : asText);
  });
}

function blockBody(ctx, block, list, i) {
  const { doc, path } = ctx;
  const title = () => field(ctx, 'title', 'Heading above', { optional: true, wide: true });
  switch (block.type) {
    case 'paragraph':
      return boundInput({
        doc, key: `${path}.text`, value: block.text, area: true, set: v => { block.text = v; }, 'aria-label': 'Paragraph text',
        placeholder: 'Write something. Enter starts a new paragraph.',
        onsplit: parts => {
          const added = parts.slice(1).map(text => ({ type: 'paragraph', text }));
          focusNext(`${list.path}.${i + added.length}`, { caret: 0 });
          edit(doc, () => { block.text = parts[0]; list.arr.splice(i + 1, 0, ...added); });
        },
      });
    case 'image':
      return [imageField(ctx), h('div', { class: 'fields' },
        field(ctx, 'label', 'Label', { placeholder: 'Fig. 1' }),
        field(ctx, 'caption', 'Caption', { area: true }),
        field(ctx, 'alt', 'Description for screen readers', { area: true }))];
    case 'gallery':
      return [h('div', { class: 'fields' }, title()),
        objectList(ctx, 'items', '', {
          noun: 'picture', make: () => ({ src: '', alt: '', caption: '' }),
          fields: item => [imageField(item), field(item, 'caption', 'Caption', { area: true }), field(item, 'alt', 'Description for screen readers', { area: true })],
        })];
    case 'bullet_list':
      return [h('div', { class: 'fields' }, title()), stringList(ctx, 'items', 'Items')];
    case 'numbered_list':
      return [h('div', { class: 'fields' }, title()),
        block.style === 'steps'
          ? objectList(ctx, 'items', 'Steps', {
            noun: 'step', make: () => ({ title: '', text: '' }),
            fields: item => [field(item, 'title', 'Title', { wide: true }), field(item, 'text', 'Text', { area: true })],
          })
          : [stringList(ctx, 'items', 'Items'), block.style !== 'next' && h('p', { class: 'hint' }, BOLD_HINT)]];
    case 'callout':
      return objectList(ctx, 'stats', '', {
        noun: 'number', make: () => ({ num: '', label: '' }), cls: 'inline',
        fields: item => [field(item, 'num', 'Number'), field(item, 'label', 'Label', { area: true, wide: false })],
      });
    case 'quote':
      return h('div', { class: 'fields' }, field(ctx, 'text', 'Quote', { area: true }), field(ctx, 'cite', 'Source', { optional: true, wide: true }));
    case 'code':
      return h('div', { class: 'fields' }, field(ctx, 'lang', 'Language'), field(ctx, 'filename', 'File name'), field(ctx, 'code', 'Code', { code: true }));
    case 'table':
      return tableEditor(ctx, block);
    case 'challenges':
      return objectList(ctx, 'items', '', {
        noun: 'challenge', make: () => ({ title: '', text: '' }),
        fields: item => [field(item, 'title', 'Title', { wide: true }), field(item, 'text', 'Text', { area: true })],
      });
    default:
      return h('p', { class: 'note warn' }, `The dashboard can't edit "${block.type}" blocks. Edit data/${doc}.json directly.`);
  }
}

function tableEditor({ doc, path }, block) {
  const columns = Math.max(block.headers.length, ...block.rows.map(r => r.cells.length));
  const rows = { doc, arr: block.rows, path: `${path}.rows` };
  const lines = [block.headers, ...block.rows.map(r => r.cells)];
  const pad = line => { while (line.length < columns) line.push(''); };
  const eachLine = fn => edit(doc, () => lines.forEach(line => { pad(line); fn(line); }));
  const cell = (line, c, key, label) => boundInput({
    doc, key, value: line[c], area: true, 'aria-label': label, set: v => { pad(line); line[c] = v; },
  });
  const range = [...Array(columns).keys()];
  return [
    h('div', { class: 'table-scroll' }, h('table', { class: 'table-editor' },
      h('thead', null,
        h('tr', null, h('td'), range.map(c => h('td', null, h('div', { class: 'controls' },
          iconButton('left', `Move column ${c + 1} left`, () => eachLine(l => l.splice(c - 1, 0, ...l.splice(c, 1))), { disabled: c === 0 }),
          iconButton('right', `Move column ${c + 1} right`, () => eachLine(l => l.splice(c + 1, 0, ...l.splice(c, 1))), { disabled: c === columns - 1 }),
          iconButton('remove', `Remove column ${c + 1}`, () => removeWithUndo(doc, 'Column', () => lines.forEach(l => l.splice(c, 1))), { disabled: columns === 1 })))),
          h('td', null, h('span', { class: 'group-label' }, 'Highlight')), h('td')),
        h('tr', null, h('td'), range.map(c => h('th', null, cell(block.headers, c, `${path}.headers.${c}`, `Heading ${c + 1}`))), h('td'), h('td'))),
      (() => {
        const body = h('tbody', { 'data-drop': `${doc}:${rows.path}` }, block.rows.map((row, r) =>
          h('tr', { 'data-item': true, 'data-path': `${rows.path}.${r}`, class: row.highlight ? 'highlight' : '' },
            h('td', null, grip(`row ${r + 1}`)),
            range.map(c => h('td', null, cell(row.cells, c, `${rows.path}.${r}.${c}`, `Row ${r + 1}, column ${c + 1}`))),
            h('td', { class: 'center' }, h('input', {
              type: 'checkbox', checked: row.highlight, 'aria-label': `Highlight row ${r + 1}`,
              onchange: ev => edit(doc, () => { row.highlight = ev.target.checked; }),
            })),
            h('td', null, controls(rows, r, `row ${r + 1}`, { duplicate: false })))));
        body._list = rows;
        return body;
      })())),
    h('div', { class: 'button-row' },
      addButton('Add row', () => addItem(rows, { cells: Array(columns).fill(''), highlight: false })),
      addButton('Add column', () => eachLine(l => l.push('')))),
    h('p', { class: 'hint' }, BOLD_HINT),
  ];
}

function blockCard(doc, sections, s, list, i) {
  const block = list.arr[i];
  const type = BLOCKS[block.type];
  const path = `${list.path}.${i}`;
  const ctx = { doc, obj: block, path, order: type?.order };
  const label = type?.label || block.type;
  const moveTo = sections.length > 1 && h('select', {
    class: 'move-to', 'aria-label': `Move ${label} to another section`, title: 'Move to another section', value: '',
    onchange: ev => {
      const target = sections[Number(ev.target.value)];
      setOpen(target, true);
      focusNext(`sections.${ev.target.value}.blocks.${target.blocks.length}`);
      edit(doc, () => target.blocks.push(...list.arr.splice(i, 1)));
    },
  }, h('option', { value: '', disabled: true }, 'Move to…'),
    sections.map((sec, n) => n !== s && h('option', { value: n }, sec.title || 'Untitled')));
  return h('div', { class: 'block', 'data-item': true, 'data-path': path },
    h('div', { class: 'block-head' },
      grip(label),
      h('span', { class: 'block-type' }, label),
      type?.styles && select(`${label} style`, block.style || type.styles[0][0], type.styles, v => setStyle(ctx, block, v)),
      controls(list, i, label.toLowerCase(), { extra: moveTo })),
    h('div', { class: 'block-body' }, blockBody(ctx, block, list, i)));
}

const blockMenu = (list, at) => ev => menu(ev.currentTarget, Object.values(BLOCKS).map(type => ({
  label: type.label, hint: type.hint, run: () => addItem(list, type.make(), at),
})));

const insertButton = (list, at) => h('button', {
  type: 'button', class: 'insert', 'aria-label': 'Add a block here', title: 'Add a block here', onclick: blockMenu(list, at),
}, icon('plus'));

// New sections take their #id from the title until the id is edited or the page reloads
const autoIds = new Set();

function uniqueId(sections, base) {
  let id = base || 'section';
  for (let n = 2; sections.some(s => s.id === id); n++) id = `${base || 'section'}-${n}`;
  return id;
}

function sectionCard(doc, sections, list, s) {
  const section = sections[s];
  const path = `sections.${s}`;
  const blocks = { doc, arr: section.blocks, path: `${path}.blocks`, kind: 'blocks' };
  const autoKey = () => `${doc}#${section.id}`;
  const idInput = boundInput({
    doc, key: `${path}.id`, value: section.id, class: 'mono',
    set: v => { autoIds.delete(autoKey()); section.id = slug(v); },
  });
  idInput.addEventListener('blur', () => { idInput.value = section.id; });
  const titleInput = boundInput({
    doc, key: `${path}.title`, value: section.title,
    set: v => {
      section.title = v;
      if (!autoIds.delete(autoKey())) return;
      section.id = uniqueId(sections.filter(x => x !== section), slug(v));
      autoIds.add(autoKey());
      idInput.value = section.id;
    },
  });
  const clash = !section.id || sections.some((x, n) => n !== s && x.id === section.id);
  return card({
    obj: section, path, cls: 'section-card',
    title: () => section.title, summary: () => (section.blocks.length ? words(section.blocks.length, 'block') : 'Empty'),
    handle: grip('section'),
    controls: controls(list, s, 'section', { duplicate: copy => { copy.id = uniqueId(sections, copy.id); } }),
    body: () => [
      h('div', { class: 'fields' },
        labelled('Section title', titleInput),
        labelled('Link name', idInput, { hint: 'Used in links that jump to this section.' })),
      clash && h('p', { class: 'note warn' }, section.id ? 'Another section has the same link name, so links will go to the first one.' : 'This section needs a link name to appear in the contents list.'),
      listBox(blocks, section.blocks.flatMap((_, i) => [insertButton(blocks, i), blockCard(doc, sections, s, blocks, i)]), 'blocks'),
      addButton('Add block', blockMenu(blocks, section.blocks.length)),
    ],
  });
}

function projectEditor(doc) {
  const data = app.docs[doc];
  const { meta, sections } = data;
  const ctx = { doc, obj: meta, path: 'meta', order: [] };
  const list = { doc, arr: sections, path: 'sections', kind: 'sections' };
  sections.forEach((s, i) => setOpen(s, isOpen(s, i === 0))); // the first starts open, then keeps its state when moved
  const allOpen = sections.every(s => isOpen(s));
  const { prev, next } = neighbours(doc);
  return [
    card({
      obj: meta, path: 'meta', item: false, cls: 'section-card', title: () => 'Page details',
      summary: () => [meta.status, meta.year, meta.role].filter(Boolean).join(' · '),
      body: () => [
        h('div', { class: 'fields' },
          field(ctx, 'title_prefix', 'Title, first line'),
          field(ctx, 'title_italic', 'Title, second line in italics'),
          field(ctx, 'tagline', 'Tagline', { area: true }),
          field(ctx, 'status', 'Status'), field(ctx, 'year', 'Year'),
          field(ctx, 'role', 'Role'), field(ctx, 'stack', 'Stack'),
          field(ctx, 'number', 'Page number'), field(ctx, 'nav_logo', 'Logo text')),
        stringList(ctx, 'tags', 'Tags', { noun: 'tag', chips: true }),
        headerLinks(ctx),
      ],
    }),
    h('div', { class: 'section-bar' },
      h('h2', null, 'Sections'),
      sections.length > 1 && button(allOpen ? 'Collapse all' : 'Expand all', () => {
        sections.forEach(s => setOpen(s, !allOpen));
        app.refresh({ render: true });
      }, { class: 'btn small quiet' })),
    listBox(list, sections.map((_, s) => sectionCard(doc, sections, list, s)), 'collapse-on-drag'),
    addButton('Add section', () => {
      const section = { id: uniqueId(sections, 'new-section'), title: 'New section', blocks: [{ type: 'paragraph', text: '' }] };
      autoIds.add(`${doc}#${section.id}`);
      addItem(list, section);
    }),
    doc !== app.template && h('p', { class: 'hint footer-links' },
      `Previous page: ${prev ? pageTitle(prev) : 'none'}. Next page: ${next ? pageTitle(next) : 'none'}. `,
      h('a', { href: '#/links' }, 'Change the reading order')),
  ];
}

export function headerLinks(ctx) {
  return objectList(ctx, 'links', 'Links in the page header', {
    noun: 'link', make: () => ({ label: '', url: 'https://' }),
    fields: item => [
      field(item, 'label', 'Text', { wide: true, placeholder: 'GitHub ↗' }),
      linkField({ doc: ctx.doc, path: `${item.path}.url`, value: item.obj.url, set: v => { item.obj.url = v; } }),
    ],
  });
}

// ── Main page ────────────────────────────────────────────────────────

/** Fields for each list on the main page: [key, label, options] */
const LISTS = {
  education: {
    label: 'Education', noun: 'degree', title: x => x.degree, summary: x => x.years,
    fields: [['degree', 'Degree'], ['years', 'Years'], ['institution', 'Institution', { hint: 'The CV shows the part before the first comma.' }],
      ['tag', 'Result or status', { optional: true }], ['description', 'Description', { area: true }],
      ['cv_note', 'Extra line on the CV', { optional: true, area: true, hint: 'Only appears on the CV, not on the website.' }]],
    order: ['years', 'degree', 'institution', 'description', 'tag', 'cv_note'],
  },
  certificates: {
    label: 'Online certificates', noun: 'certificate', title: x => x.title, summary: x => x.year,
    fields: [['title', 'Title'], ['year', 'When'], ['body', 'Awarded by', { wide: true }], ['description', 'Description', { area: true }]],
    order: ['year', 'title', 'body', 'description'],
  },
  conferences: {
    label: 'Conference presentations', noun: 'presentation', title: x => x.title, summary: x => x.venue.split('·')[0],
    fields: [['title', 'Title', { area: true }], ['type', 'Type'], ['year', 'Year'], ['venue', 'Venue', { wide: true, hint: 'The CV shows the part before the first · character.' }]],
    order: ['type', 'title', 'venue', 'year'],
  },
  publications: {
    label: 'Publications', noun: 'publication', title: x => x.title, summary: x => x.venue,
    fields: [['title', 'Title', { area: true }], ['type', 'Type'], ['venue', 'Journal and volume'], ['year_doi', 'Year and DOI', { wide: true }],
      ['url', 'Web address', { optional: true, wide: true, placeholder: 'https://doi.org/' }]],
    order: ['type', 'title', 'venue', 'year_doi', 'url'],
  },
  experience: {
    noun: 'job', title: x => x.role, summary: x => `${x.company} · ${x.date}`,
    fields: [['role', 'Role'], ['company', 'Company and place'], ['date', 'Dates'], ['type', 'Type'], ['description', 'Description', { area: true }]],
    order: ['date', 'type', 'role', 'company', 'description', 'highlights', 'tags'],
    extra: item => [stringList(item, 'highlights', 'Highlights', { noun: 'highlight' }), stringList(item, 'tags', 'Tags', { noun: 'tag', chips: true })],
    defaults: { highlights: [], tags: [] },
  },
};

function makeEntry(schema) {
  const entry = {};
  const optional = schema.fields.filter(f => f[2]?.optional).map(f => f[0]);
  for (const key of schema.order) if (!optional.includes(key)) entry[key] = clone(schema.defaults?.[key] ?? '');
  return entry;
}

function entryList(arr, path, name) {
  const schema = LISTS[name];
  const list = { doc: 'main', arr, path };
  return h('div', { class: 'group' },
    schema.label && h('h3', null, schema.label),
    listBox(list, arr.map((item, i) => {
      const ctx = { doc: 'main', obj: item, path: `${path}.${i}`, order: schema.order };
      return card({
        obj: item, path: ctx.path, title: () => schema.title(item), summary: () => schema.summary(item),
        handle: grip(schema.noun), controls: controls(list, i, schema.noun),
        body: () => [h('div', { class: 'fields' }, schema.fields.map(([key, label, options]) => field(ctx, key, label, options))), schema.extra?.(ctx)],
      });
    })),
    addButton(`Add ${schema.noun}`, () => addItem(list, makeEntry(schema))));
}

function skillList(ctx, key, label) {
  return objectList(ctx, key, label, {
    noun: 'skill', make: () => ({ name: '', level: '', pct: 50 }), cls: 'inline',
    fields: item => {
      const output = h('output', null, `${item.obj.pct}%`);
      const range = h('input', {
        type: 'range', min: 0, max: 100, step: 1, value: item.obj.pct, 'data-key': `main:${item.path}.pct`,
        oninput: ev => {
          output.textContent = `${ev.target.value}%`;
          edit('main', () => { item.obj.pct = Number(ev.target.value); }, { key: `main:${item.path}.pct`, render: false });
        },
      });
      return [field(item, 'name', 'Name'), field(item, 'level', 'Level'), labelled(h('span', null, 'Bar ', output), range)];
    },
  });
}

function projectList(arr) {
  const list = { doc: 'main', arr, path: 'projects' };
  return [
    listBox(list, arr.map((item, i) => {
      const path = `projects.${i}`;
      if (item.separator) {
        return h('div', { class: 'separator', 'data-item': true, 'data-path': path },
          grip('divider'), h('span', { class: 'card-title' }, 'Divider'), controls(list, i, 'divider', { duplicate: false }));
      }
      const ctx = { doc: 'main', obj: item, path, order: ['name', 'description', 'tech', 'url'] };
      return card({
        obj: item, path, title: () => item.name, summary: () => item.tech, handle: grip('project'), controls: controls(list, i, 'project'),
        body: () => h('div', { class: 'fields' },
          field(ctx, 'name', 'Name'), field(ctx, 'tech', 'Technology'), field(ctx, 'description', 'Description', { area: true }),
          linkField({ doc: 'main', path: `${path}.url`, value: item.url, set: v => { item.url = v; } })),
      });
    })),
    h('div', { class: 'button-row' },
      addButton('Add project', () => addItem(list, { name: '', description: '', tech: '', url: '' })),
      addButton('Add divider', () => addItem(list, { separator: true }))),
  ];
}

const MAIN_BODIES = {
  about: data => {
    const ctx = { doc: 'main', obj: data.about, path: 'about' };
    return [
      stringList(ctx, 'paragraphs', 'Who I am', { noun: 'paragraph' }),
      objectList(ctx, 'socials', 'Connect', {
        noun: 'link', make: () => ({ label: '', handle: '', url: 'https://', arrow: '↗' }),
        fields: item => [
          field(item, 'label', 'Name'), field(item, 'handle', 'Shown text'),
          linkField({ doc: 'main', path: `${item.path}.url`, value: item.obj.url, set: v => { item.obj.url = v; } }),
          labelled('Arrow', select('Arrow', item.obj.arrow, [...new Set(['↗', '→', '↓', item.obj.arrow])].map(a => [a, a]),
            v => edit('main', () => { item.obj.arrow = v; }))),
        ],
      }),
    ];
  },
  academics: data => ['education', 'certificates', 'conferences', 'publications'].map(key => entryList(data.academics[key], `academics.${key}`, key)),
  experience: data => entryList(data.experience, 'experience', 'experience'),
  skills: data => {
    const ctx = { doc: 'main', obj: data.skills, path: 'skills' };
    return [
      skillList(ctx, 'languages', 'Programming languages'), skillList(ctx, 'libraries', 'ML / data libraries'),
      stringList(ctx, 'tools', 'Frameworks & tools', { noun: 'tool', chips: true }),
      stringList(ctx, 'domains', 'Domain expertise', { noun: 'domain', chips: true }),
      skillList(ctx, 'spoken_languages', 'Languages (spoken)'),
    ];
  },
  projects: data => projectList(data.projects),
};

/** The section list in main.json, created on the first change to it. Call inside edit(). */
function ownSections() {
  if (!app.docs.main.sections) {
    const { meta, ...rest } = app.docs.main;
    app.docs.main = { meta, sections: clone(app.mainSections), ...rest };
  }
  return app.docs.main.sections;
}

function mainEditor() {
  const data = app.docs.main;
  const { meta } = data;
  const ctx = { doc: 'main', obj: meta, path: 'meta', order: [] };
  const sections = mainSections().filter(s => MAIN_BODIES[s.id]);
  const list = {
    doc: 'main', arr: sections, path: 'sections', kind: 'main-sections',
    onmove: (from, to, target) => {
      focusNext(sections[from].id, { control: target < from ? 'up' : target > from ? 'down' : 'toggle' });
      edit('main', () => { const all = ownSections(); all.splice(target, 0, ...all.splice(from, 1)); });
    },
  };
  return [
    card({
      obj: meta, path: 'meta', item: false, cls: 'section-card', title: () => 'Header', summary: () => meta.name,
      body: () => h('div', { class: 'fields' },
        field(ctx, 'name', 'Name'), field(ctx, 'initials', 'Logo text'), field(ctx, 'title', 'Title', { area: true }),
        field(ctx, 'year', 'Year'), field(ctx, 'bio', 'Intro', { area: true, hint: 'This field accepts HTML, such as <strong>.' })),
    }),
    h('div', { class: 'section-bar' }, h('h2', null, 'Sections')),
    listBox(list, sections.map((section, i) => {
      const id = section.id;
      const setting = (key, label) => labelled(label, boundInput({
        doc: 'main', key: `sections.${id}.${key}`, value: section[key],
        set: v => { ownSections().find(s => s.id === id)[key] = v; },
      }));
      return card({
        obj: data[id], path: id, cls: `section-card${section.hidden ? ' is-hidden' : ''}`,
        title: () => mainSections().find(s => s.id === id).title,
        badge: section.hidden && h('span', { class: 'badge' }, 'Hidden'),
        handle: grip('section'),
        controls: controls(list, i, 'section', {
          duplicate: false, remove: false,
          extra: button(section.hidden ? 'Show' : 'Hide', () => edit('main', () => {
            const s = ownSections().find(x => x.id === id);
            if (s.hidden) delete s.hidden; else s.hidden = true;
          }), { class: 'btn small quiet' }),
        }),
        body: () => [h('div', { class: 'fields' }, setting('title', 'Section title'), setting('nav', 'Menu label')), MAIN_BODIES[id](data)],
      });
    }), 'collapse-on-drag'),
  ];
}

// ── Page screen ──────────────────────────────────────────────────────

export function pageHeader(name) {
  const isTemplate = name === app.template;
  const more = name !== 'main' && !isTemplate && button('Page actions', ev => menu(ev.currentTarget, [
    { label: 'Duplicate page', run: () => duplicatePage(name) },
    { label: 'Change web address', run: () => renamePage(name) },
    { label: 'Delete page', run: () => deletePage(name) },
  ]), { class: 'btn small', 'aria-haspopup': 'menu' });
  return h('header', { class: 'page-head' },
    h('div', { class: 'page-title' },
      h('h1', null, isTemplate ? 'New-page template' : pageTitle(name)),
      h('div', { class: 'button-row' },
        unsaved()[name] === 'changed' && button('Discard changes', () => discard(name), { class: 'btn small' }),
        more)),
    isTemplate
      ? h('p', { class: 'hint' }, 'New pages can start from this. It is never published.')
      : h('p', { class: 'path' }, `data/${name}.json → `,
        app.disk[name] ? h('a', { href: `/${htmlPath(name)}`, target: '_blank' }, htmlPath(name)) : htmlPath(name)));
}

function discard(name) {
  edit(name, () => { app.docs[name] = JSON.parse(app.disk[name].json); });
  toast('Changes to this page discarded', { action: ['Undo', undo], undoable: true });
}

export const pageView = name => [pageHeader(name), name === 'main' ? mainEditor() : projectEditor(name)];
