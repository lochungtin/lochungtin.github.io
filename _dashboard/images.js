// Image library: browse, upload, replace and delete files in img/.

import {
  app, button, dialog, h, pageTitle, post, postFile, resolveUrl, slug, toast,
} from './core.js';
import { focusNext, imageField } from './forms.js';

const ACCEPT = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

/** Every image on every page: { doc, path, obj, src } */
export function imageRefs() {
  const refs = [];
  for (const [doc, data] of Object.entries(app.docs)) {
    (data.sections || []).forEach((section, s) => (section.blocks || []).forEach((block, b) => {
      const path = `sections.${s}.blocks.${b}`;
      if (block.type === 'image') refs.push({ doc, path, obj: block, section, src: block.src });
      if (block.type === 'gallery') {
        (block.items || []).forEach((obj, i) => refs.push({ doc, path: `${path}.items.${i}`, obj, section, src: obj.src }));
      }
    }));
  }
  return refs;
}

const usersOf = path => imageRefs().filter(ref => resolveUrl(ref.doc, ref.src).path === path);

/** URL the dashboard can load an image from. */
export function imageUrl(doc, src) {
  const target = resolveUrl(doc, src);
  return target.path ? libraryUrl(target.path) : src;
}

function libraryUrl(path) {
  const image = app.images.find(i => i.path === path);
  return `/${path.split('/').map(encodeURIComponent).join('/')}${image ? `?v=${image.mtime}` : ''}`;
}

const formatSize = bytes => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

const folderFor = doc => (doc && doc !== 'main' ? `img/${doc.replace(/^project_/, '')}` : 'img');

function adopt(result) {
  app.images = result.images;
  app.siteFiles = result.siteFiles;
}

/** Upload a file into the page's image folder. Resolves to its path, or null. */
export async function uploadImage(file, doc, folder = folderFor(doc)) {
  if (!ACCEPT.test(file.name)) {
    toast(`${file.name} isn't an image the site can use. Choose a PNG, JPG, GIF, WebP, AVIF or SVG file.`, { error: true });
    return null;
  }
  const extension = file.name.match(ACCEPT)[0].toLowerCase();
  const path = `${folder}/${slug(file.name.replace(ACCEPT, '')) || 'image'}${extension}`;
  try {
    const result = await postFile(`image?path=${encodeURIComponent(path)}`, file);
    adopt(result);
    return result.path;
  } catch (err) {
    toast(err.message, { error: true });
    return null;
  }
}

async function replaceImage(path, file) {
  const extension = path.match(ACCEPT)[0].toLowerCase();
  if (!file.name.toLowerCase().endsWith(extension)) {
    toast(`Choose a ${extension} file to replace this one, or upload the new image and select it on the page.`, { error: true });
    return;
  }
  try {
    adopt(await postFile(`image?replace=1&path=${encodeURIComponent(path)}`, file));
    app.refresh({ render: true });
    toast(`${path} replaced`);
  } catch (err) {
    toast(err.message, { error: true });
  }
}

async function deleteImage(path) {
  const sure = await dialog({
    title: 'Delete this image?',
    body: h('p', null, `${path} will be deleted from your computer now. This can't be undone here.`),
    actions: [{ label: 'Delete image', value: true, primary: true, danger: true }, { label: 'Cancel', value: null }],
  });
  if (!sure) return;
  try {
    adopt(await post('image/delete', { path }));
    app.refresh({ render: true });
    toast(`${path} deleted`);
  } catch (err) {
    toast(`${err.message}. Save your changes first if you have already removed it there.`, { error: true });
  }
}

function filePicker(onfiles, { multiple = false, accept = 'image/*' } = {}) {
  return h('input', { type: 'file', accept, multiple, hidden: true, onchange: ev => { onfiles([...ev.target.files]); ev.target.value = ''; } });
}

/** Dialog to choose an image from the library or the web. Resolves to a path or URL. */
export function pickImage(doc) {
  const folder = `${folderFor(doc)}/`;
  const images = [...app.images].sort((a, b) => b.path.startsWith(folder) - a.path.startsWith(folder));
  const url = h('input', { type: 'text', id: 'image-url', placeholder: 'https://', inputmode: 'url' });
  return dialog({
    title: 'Choose an image',
    wide: true,
    body: finish => {
      const input = filePicker(async ([file]) => { const path = file && await uploadImage(file, doc); if (path) finish(path); });
      return [
        h('div', { class: 'button-row' }, button('Upload a new image', () => input.click(), { class: 'btn primary' }), input),
        images.length
          ? h('div', { class: 'picker' }, images.map(image =>
            h('button', { type: 'button', onclick: () => finish(image.path) },
              h('img', { src: libraryUrl(image.path), alt: '', loading: 'lazy' }), h('span', null, image.path.replace('img/', '')))))
          : h('p', { class: 'hint' }, 'There are no images in the img folder yet.'),
        h('div', { class: 'field' }, h('label', { for: 'image-url' }, 'Or use an image from the web'), url),
      ];
    },
    actions: [{
      label: 'Use web address', primary: true,
      value: () => {
        if (/^https?:\/\/\S+$/.test(url.value.trim())) return url.value.trim();
        url.focus();
        return undefined;
      },
    }, { label: 'Cancel', value: null }],
  });
}

function goTo(ref) {
  focusNext(ref.path);
  location.hash = `#/page/${ref.doc}/${ref.path}`;
}

/** The Images screen. */
export function imagesView() {
  const refs = imageRefs();
  const published = refs.filter(r => r.doc !== app.template);
  const empty = published.filter(r => !r.src);
  const missing = published.filter(r => r.src && resolveUrl(r.doc, r.src).kind === 'missing');
  const folders = [...new Set(['img', ...app.images.map(i => i.path.slice(0, i.path.lastIndexOf('/')))])];
  const folder = h('select', { id: 'upload-folder', value: 'img' }, folders.map(f => h('option', { value: f }, f)));

  const upload = async files => {
    let count = 0;
    for (const file of files) if (await uploadImage(file, null, folder.value)) count++;
    if (count) { app.refresh({ render: true }); toast(`${count} image${count > 1 ? 's' : ''} uploaded`); }
  };
  const input = filePicker(upload, { multiple: true });
  const drop = h('div', { class: 'dropzone' },
    h('p', null, 'Drop images here, or ', button('Choose files', () => input.click()), input),
    h('div', { class: 'inline-field' }, h('label', { for: 'upload-folder' }, 'Upload to'), folder));
  drop.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('drop'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drop'));
  drop.addEventListener('drop', ev => { ev.preventDefault(); drop.classList.remove('drop'); upload([...ev.dataTransfer.files]); });

  const slot = ref => h('div', { class: 'slot' },
    h('div', { class: 'slot-head' },
      h('strong', null, pageTitle(ref.doc)), h('span', null, ref.section.title),
      button('Go to block', () => goTo(ref), { class: 'btn small' })),
    ref.obj.alt && h('p', { class: 'hint' }, ref.obj.alt),
    imageField({ doc: ref.doc, obj: ref.obj, path: `slot-${ref.doc}-${ref.path}` }));

  return [
    h('header', { class: 'page-head' }, h('h1', null, 'Images'),
      h('p', { class: 'hint' }, 'Files in the img folder. Uploading, replacing and deleting happen straight away, without Save.')),
    missing.length > 0 && h('section', null, h('h2', null, 'Missing files'),
      h('p', { class: 'hint' }, "These pages use an image file that doesn't exist."), missing.map(slot)),
    empty.length > 0 && h('section', null, h('h2', null, 'Waiting for an image'),
      h('p', { class: 'hint' }, 'These show a placeholder box on the live page.'), empty.map(slot)),
    h('section', null, h('h2', null, 'Library'), drop,
      h('div', { class: 'library' }, app.images.map(image => {
        const users = usersOf(image.path);
        const size = h('span', null, formatSize(image.size));
        const swap = filePicker(([file]) => file && replaceImage(image.path, file), { accept: image.path.match(ACCEPT)[0] });
        return h('figure', { class: 'library-item' },
          h('a', { href: libraryUrl(image.path), target: '_blank', rel: 'noopener', class: 'library-thumb', 'aria-label': `Open ${image.path}` },
            h('img', {
              src: libraryUrl(image.path), alt: '', loading: 'lazy',
              onload: ev => { size.textContent = `${ev.target.naturalWidth} × ${ev.target.naturalHeight} · ${formatSize(image.size)}`; },
            })),
          h('figcaption', null,
            h('span', { class: 'path' }, image.path), h('span', { class: 'hint' }, size),
            users.length
              ? h('div', { class: 'used' }, users.map(ref => button(pageTitle(ref.doc), () => goTo(ref), { class: 'link-chip', title: `Used in ${ref.section.title}` })))
              : h('span', { class: 'hint' }, 'Not used on any page'),
            h('div', { class: 'button-row' },
              button('Replace', () => swap.click(), { class: 'btn small' }), swap,
              button('Delete', () => deleteImage(image.path), {
                class: 'btn small quiet', disabled: users.length > 0, title: users.length ? 'Remove it from its pages first' : null,
              }))));
      }))),
  ];
}
