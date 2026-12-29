// Live preview: the real generators render the unsaved draft, and clicking
// something in the page opens the matching field in the editor.

import { $, app, h, htmlPath, nameForPath, post } from './core.js';

const DESKTOP = 1280;
const PHONE = 390;
let width = 'desktop';

// Two frames: the next version loads in the hidden one, so there is no flicker
const frames = [0, 1].map(() => h('iframe', { title: 'Page preview', src: 'about:blank' }));
let front = 0;
let shown = null;     // page in the front frame
let shownContent = ''; // what that page was rendered from
let wanted = null;    // page that should be shown
let timer = 0, busy = false, again = false;
let targets = [];     // [{ el, path }] for the front frame
let active = null;    // path being edited
let unscrolled = false; // the active part still has to be scrolled into view
let onpick = () => {};

export function initPreview(pick) {
  onpick = pick;
  $('#stage').append(...frames);
  new ResizeObserver(layout).observe($('#stage'));
  for (const b of document.querySelectorAll('[data-width]')) {
    b.addEventListener('click', () => { width = b.dataset.width; layout(); });
  }
  layout();
}

function layout() {
  const stage = $('#stage');
  const { clientWidth: w, clientHeight: ht } = stage;
  if (!w) return;
  const phone = width === 'phone';
  const page = phone ? Math.min(PHONE, w) : Math.max(DESKTOP, w);
  const scale = phone ? 1 : w / page;
  frames.forEach((frame, i) => {
    Object.assign(frame.style, {
      width: `${page}px`, height: `${ht / scale}px`, transform: `scale(${scale})`,
      left: `${phone ? (w - page) / 2 : 0}px`, visibility: i === front ? 'visible' : 'hidden',
    });
  });
  for (const b of document.querySelectorAll('[data-width]')) b.setAttribute('aria-pressed', String(b.dataset.width === width));
}

/** Show this page's current draft soon. Pass null when the screen has no preview. */
export function showPreview(name, delay = 250) {
  wanted = name;
  clearTimeout(timer);
  if (name) timer = setTimeout(update, delay);
}

async function update() {
  if (busy) { again = true; return; }
  const name = wanted;
  const content = JSON.stringify([app.docs[name], app.images]);
  if (name === shown && content === shownContent) { mark(); return; }
  busy = true;
  const error = $('#preview-error');
  try {
    await post('preview', { name, data: app.docs[name] });
    error.hidden = true;
    await load(name);
    shownContent = content;
  } catch (err) {
    shownContent = '';
    error.textContent = err.message;
    error.hidden = false;
  }
  busy = false;
  if (again) { again = false; if (wanted) update(); }
}

function load(name) {
  return new Promise(resolve => {
    const back = frames[1 - front];
    let done = false;
    const ready = () => {
      if (done || back.contentDocument?.readyState === 'loading' || !back.contentWindow.location.href.includes('/preview/')) return;
      done = true;
      back.removeEventListener('load', ready);
      const scroll = shown === name ? frames[front].contentWindow.scrollY : 0;
      back.contentWindow.scrollTo({ top: scroll, behavior: 'instant' });
      front = 1 - front;
      shown = name;
      layout();
      connect(name, back.contentDocument);
      resolve();
    };
    back.addEventListener('load', ready);
    // replace() keeps previews out of the browser's Back history
    back.contentWindow.location.replace(`/preview/${htmlPath(name)}?t=${Date.now()}`);
    setTimeout(ready, 1500); // don't wait for slow images or fonts
    setTimeout(() => { if (!done) { done = true; back.removeEventListener('load', ready); resolve(); } }, 8000);
  });
}

// ── Matching page elements to JSON paths ─────────────────────────────

function mapProject(doc, data) {
  const map = [{ el: $('.proj-header', doc), path: 'meta' }];
  doc.querySelectorAll('.proj-section').forEach((sectionEl, s) => {
    const section = data.sections[s];
    if (!section) return;
    map.push({ el: sectionEl, path: `sections.${s}` });
    const children = [...$('.proj-content', sectionEl).children];
    section.blocks.forEach((block, b) => {
      const path = `sections.${s}.blocks.${b}`;
      let el = children.shift();
      if (el?.classList.contains('proj-block-title')) { map.push({ el, path }); el = children.shift(); }
      if (el) map.push({ el, path });
    });
  });
  return map;
}

const MAIN_TARGETS = [
  ['#about .about-body', () => 'about.paragraphs.0'],
  ['#about .social-row', i => `about.socials.${i}`],
  ['.academics-col:nth-child(1) .entry', i => `academics.education.${i}`],
  ['.academics-col:nth-child(2) .entry', i => `academics.certificates.${i}`],
  ['.subsection-full:nth-of-type(3) .pub-card', i => `academics.conferences.${i}`],
  ['.subsection-full:nth-of-type(4) .pub-card', i => `academics.publications.${i}`],
  ['.exp-row', i => `experience.${i}`],
  ['#skills .skill-category', i => `skills.${['languages', 'libraries', 'tools', 'domains', 'spoken_languages'][i]}.0`],
  ['.project-list > *', i => `projects.${i}`],
];

function mapMain(doc) {
  const map = [{ el: $('#hero', doc), path: 'meta' }];
  for (const id of ['about', 'academics', 'experience', 'skills', 'projects']) map.push({ el: doc.getElementById(id), path: id });
  for (const [selector, path] of MAIN_TARGETS) doc.querySelectorAll(selector).forEach((el, i) => map.push({ el, path: path(i) }));
  return map;
}

function connect(name, doc) {
  targets = (name === 'main' ? mapMain(doc) : mapProject(doc, app.docs[name] || { sections: [] })).filter(t => t.el);
  const byElement = new Map(targets.map(t => [t.el, t.path]));
  const find = node => {
    for (let el = node; el; el = el.parentElement) if (byElement.has(el)) return el;
    return null;
  };
  let hovered = null;
  const hover = el => {
    if (el === hovered) return;
    hovered?.classList.remove('dash-hover');
    hovered = el;
    hovered?.classList.add('dash-hover');
  };
  doc.addEventListener('mouseover', ev => hover(find(ev.target)));
  doc.documentElement.addEventListener('mouseleave', () => hover(null));
  doc.addEventListener('click', ev => {
    if (ev.target.closest('button')) return;
    const el = find(ev.target);
    const link = ev.target.closest('a[href]');
    if (link) {
      const url = new URL(link.href);
      const page = url.origin === location.origin && nameForPath(url.pathname.replace(/^\/preview\//, ''));
      if (page === name && url.hash) return; // a jump within the page
      ev.preventDefault();
      const isContent = el && !link.matches('.proj-back');
      if (!isContent) { if (page) location.hash = `#/page/${page}`; return; }
    }
    if (el) onpick(byElement.get(el));
  });
  mark();
}

/** Outline the part of the page that is being edited, scrolling to it if needed. */
export function highlight(path) {
  if (path === active) return;
  active = path;
  unscrolled = true;
  mark();
}

function mark() {
  const doc = frames[front].contentDocument;
  doc?.querySelectorAll('.dash-active').forEach(el => el.classList.remove('dash-active'));
  if (!active || shown !== wanted) return;
  let best = null;
  for (const t of targets) {
    if ((active === t.path || active.startsWith(`${t.path}.`) || t.path.startsWith(`${active}.`)) && t.path.length > (best?.path.length || 0)) {
      best = t;
      if (t.path === active) break;
    }
  }
  if (!best) return;
  // A whole section needs no outline, only its parts do
  if (best.path.includes('.') && !/^sections\.\d+$/.test(best.path)) {
    for (const t of targets) if (t.path === best.path) t.el.classList.add('dash-active'); // a list and its heading
  }
  if (!unscrolled) return;
  unscrolled = false;
  const box = best.el.getBoundingClientRect();
  const win = frames[front].contentWindow;
  if (box.bottom < 120 || box.top > win.innerHeight - 80) {
    win.scrollTo({ top: win.scrollY + box.top - Math.min(160, win.innerHeight / 4), behavior: 'instant' });
  }
}
