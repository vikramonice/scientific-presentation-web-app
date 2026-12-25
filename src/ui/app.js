import './style.css';
import { h, fill, toast, dialog, menu } from './dom.js';
import { createEditor, newSlide, toggleShow } from './editor.js';
import { Preview, paper, drawSvg } from './preview.js';
import { figureTool } from './figuretool.js';
import { cropTool } from './croptool.js';
import { Guide } from './guide.js';
import { LocalStore, canUseFolders } from '../store/local.js';
import { BrowserStore } from '../store/browser.js';
import * as od from '../store/onedrive.js';
import { Conflict, conflictName } from '../store/common.js';
import { kv } from '../store/idb.js';
import { checkTalk, clock } from '../core/check.js';
import { parseFigures, writeFigures, join, dirname, basename, stem } from '../core/figures.js';
import { slideName } from '../core/expand.js';
import { TINTS, parseDeck, parseFrontMatter, parseBackground, backgroundText, withCrop } from '../core/parse.js';
import { toneOf } from '../core/tone.js';
import { THEMES, CAPTIONS, tintOf, coloursOf, pickTheme, contrast } from '../core/themes.js';
import { PALETTES } from '../core/palettes.js';

const S = {
  store: null, files: [], texts: new Map(), sizes: new Map(), path: null, stamp: undefined, saved: '', dirty: false, version: '', format: null, // null: the shape the talk is made for
  deck: null, metas: new Map(), errors: new Map(), seq: 0, ids: new Map(), urls: new Map(), light: new Map(), asked: new Set(), timing: [], tab: 'slides', view: 'write',
};
const framed = window.top !== window; // shown inside another site, where folders, sign-in and downloads are blocked
window.sastrugi = S; // for the speed test, and for a curious user's console
const isMd = (p) => p.endsWith('.md');

// ---- workers ------------------------------------------------------------
const newTypst = () => new Worker(new URL('../worker/typst.js', import.meta.url), { type: 'module', name: new URL('./', document.baseURI).href });
const typst = newTypst();
const imager = new Worker(new URL('../worker/images.js', import.meta.url), { type: 'module' });
typst.onmessage = ({ data: m }) => ON[m.t]?.(m);
imager.onmessage = ({ data: m }) => ON[m.t]?.(m);
const waiting = new Map(); // edit number -> time it was typed

const ON = {
  loading: (m) => { if (navigator.serviceWorker?.controller) return; S.loading = m.mb; status(); }, // later visits read it from the device
  ready: (m) => { S.ready = m.ms; S.loading = 0; status(); keepOffline(); },
  dead: (m) => { S.loading = 0; status(); toast(`The slide compiler could not start: ${m.text}`, { ms: 0, level: 'error' }); },
  failed: (m) => { release(m.seq); console.error(m.stack); toast(`Something went wrong while reading the talk: ${m.text}`, { level: 'error' }); },
  deck(m) {
    if (m.seq < (S.deck?.seq ?? 0)) return;
    const focus = pageAt(editor.line(), m.pages);
    S.deck = m; S.ids = new Map(m.imgIds);
    preview.setDeck(m.pages, m.size); preview.setFocus(focus);
    editor.labels(labelsOf(m));
    need(m.needs); m.pages.forEach((p) => p.imgs.forEach((i) => wantLight(i.path))); m.logos.forEach(wantLight);
    top();
  },
  svg(m) {
    S.metas.set(m.key, m.metas); S.errors.set(m.key, m.errors);
    const fresh = preview.setSvg(m.key, m.svg);
    if (m.i !== preview.focus) return;
    release(m.seq);
    if (!fresh && !m.ms) return;
    let t; for (const [k, at] of waiting) if (k <= m.seq) { t ??= at; waiting.delete(k); } // counted from the oldest key press this picture answers
    if (t !== undefined) requestAnimationFrame(() => setTimeout(() => { S.timing.push(S.lastMs = performance.now() - t); if (S.timing.length > 500) S.timing.shift(); status(); }));
  },
  done(m) {
    for (const k of waiting.keys()) if (k <= m.seq) waiting.delete(k);
    S.done = m.seq; release(m.seq);
    if (m.seq === S.seq) { check(); if (S.metas.size > 600) { const live = new Set(S.deck.pages.map((p) => p.key)); for (const M of [S.metas, S.errors]) for (const k of M.keys()) if (!live.has(k)) M.delete(k); } }
  },
  sizes(m) { for (const [p, d] of m.sizes) S.sizes.set(p, d); typst.postMessage({ t: 'files', images: m.sizes }); send(); },
  light(m) { if (m.tone) setTone(m.path, m.tone); if (m.blob) setUrl(m.path, m.blob); else if (S.light.get(m.path) instanceof Blob) setUrl(m.path, S.light.get(m.path)); },
  bad: (m) => toast(`${basename(m.path)} could not be read as an image`),
  library: (m) => libraryDeck(m), libsvg: (m) => librarySvg(m),
};
/** Brightness of a photo, to choose white or black words on it. */
function setTone(path, tone) {
  const now = { ...S.sizes.get(path), tone }; if (!now.w) return; S.sizes.set(path, now); typst.postMessage({ t: 'files', images: [[path, now]] });
  if (S.deck?.pages.some((p) => (p.look?.words === 'none' || p.look?.captions === 'none') && p.imgs.some((i) => i.path === path))) send();
}
function setUrl(path, blob) {
  const old = S.urls.get(path), u = URL.createObjectURL(blob); S.urls.set(path, u);
  const id = S.ids.get(path); if (id !== undefined) { preview.image(id, u); libImage(id, u); }
  document.querySelectorAll('img[data-path]').forEach((i) => { if (i.dataset.path === path) i.src = u; });
  if (old) setTimeout(() => URL.revokeObjectURL(old), 4000);
}
const urlOf = (id) => { for (const [p, i] of S.ids) if (i === id) return S.urls.get(p); };

/** Reads the size of figures the talk uses. Nothing else in the folder is opened, so OneDrive does not fetch it. */
async function need(paths) {
  const now = paths.filter((p) => !S.asked.has(p)); if (!now.length) return;
  now.forEach((p) => S.asked.add(p));
  const files = await Promise.all(now.map(async (p) => { try { return [p, await S.store.readFile(p)]; } catch (e) { S.asked.delete(p); return null; } }));
  const ok = files.filter(Boolean);
  for (const [p, f] of ok) S.light.set(p, f);
  if (ok.length < now.length) toast('Some figures could not be read. They may still be downloading, or you are offline.');
  if (ok.length) imager.postMessage({ t: 'sizes', id: 0, files: ok });
}
async function wantLight(path) { // sizes were known from the listing (OneDrive): fetch a small copy only
  if (S.urls.has(path) || S.asked.has(path) || !S.sizes.get(path)) return;
  S.asked.add(path);
  try {
    const blob = await (S.store.readLight ?? S.store.readFile).call(S.store, path); setUrl(path, blob);
    // a listing may give the size of an upright phone photo as if it were lying down: the picture itself decides
    if (/\.(jpe?g|webp)$/i.test(path)) { const b = await createImageBitmap(blob), was = S.sizes.get(path); if (was && (b.width - b.height) * (was.w - was.h) < 0) { const now = { w: was.h, h: was.w }; S.sizes.set(path, now); typst.postMessage({ t: 'files', images: [[path, now]] }); send(); } setTone(path, toneOf(b)); b.close(); }
  } catch { S.asked.delete(path); }
}

// ---- typing -> slides ----------------------------------------------------
// One text is on its way at a time. While the page is behind, only the newest text is sent next.
let queued = false, away = 0, again = false;
function send(typedAt) {
  if (!S.path) return;
  S.seq++; if (typedAt) waiting.set(S.seq, typedAt);
  if (away && typedAt) { again = true; return; }
  post();
}
function post() {
  if (queued) return; queued = true;
  queueMicrotask(() => { queued = again = false; away = S.seq; typst.postMessage({ t: 'compose', seq: S.seq, path: S.path, text: editor.text(), version: S.version, format: S.format ?? undefined, focus: Math.max(0, pageAt(editor.line(), S.deck?.pages ?? [])), visible: preview.visibleList().slice(0, 12) }); });
}
function release(seq) { if (seq < away) return; away = 0; if (again) requestAnimationFrame(() => { if (again) post(); }); }
function pageAt(line, pages) {
  let hit = -1;
  for (let i = 0; i < pages.length; i++) { const p = pages[i]; if (line >= p.line && line <= p.end) { if (hit < 0 || (p.group === pages[hit].group && p.steps > 1 && !p.from)) hit = i; } else if (line < p.line) break; }
  if (hit >= 0) return hit;
  for (let i = pages.length - 1; i >= 0; i--) if (pages[i].line <= line) return i;
  return pages.length ? 0 : -1;
}
function labelsOf(d) {
  const out = new Map();
  for (const p of d.pages) { const o = out.get(p.line); if (o) o.s += p.seconds; else out.set(p.line, { n: p.n, s: p.seconds, b: p.backup }); }
  return [...out].map(([line, o]) => [line, `${o.b ? 'backup' : o.n}  ·  ${clock(o.s)}`]);
}

// ---- saving --------------------------------------------------------------
let saveTimer, saving = Promise.resolve();
function changed() { S.dirty = true; status(); clearTimeout(saveTimer); saveTimer = setTimeout(save, S.store.saveDelay); }
const save = () => (saving = saving.then(saveNow, saveNow));
async function saveNow() {
  clearTimeout(saveTimer);
  if (!S.dirty || !S.path) return;
  const path = S.path, text = editor.text();
  try {
    const stamp = await S.store.writeText(path, text, S.stamp);
    S.texts.set(path, text); shareTexts([path]);
    if (path === S.path) { S.stamp = stamp; S.saved = text; S.dirty = editor.text() !== text; if (S.dirty) changed(); }
    S.saveError = null;
  } catch (e) {
    if (e instanceof Conflict) await conflict(path, text); else { S.saveError = e.message; saveTimer = setTimeout(save, 5000); }
  }
  status();
}
/** Both sides changed: the other version stays under its name, ours goes beside it, nothing is lost. */
async function conflict(path, text) {
  const copy = conflictName(path);
  await S.store.writeText(copy, text);
  if (S.store.kind === 'onedrive') await S.store.list();
  const now = await S.store.readText(path);
  S.texts.set(path, now.text); S.texts.set(copy, text); S.files.push({ path: copy, kind: 'text' });
  if (path === S.path) { editor.replace(now.text); S.stamp = now.stamp; S.saved = now.text; S.dirty = false; }
  shareTexts([path, copy]); send();
  toast(`This talk was also changed on another device. That version is open now, and yours is saved as "${basename(copy)}".`, { ms: 0, action: 'Open mine', run: () => openTalk(copy), level: 'warn' });
}
async function lookOutside() { // picks up edits that OneDrive brought from the phone or the PC
  if (!S.store || !S.path || document.hidden || S.looking) return;
  S.looking = true;
  try {
    if (S.store.kind === 'onedrive') await syncCloud();
    if (!S.dirty && await S.store.changed(S.path, S.stamp)) {
      const before = editor.text(), path = S.path, now = await S.store.readText(path);
      if (path === S.path && editor.text() === before && !S.dirty) { S.stamp = now.stamp; if (now.text !== before) { editor.replace(now.text); S.saved = now.text; S.texts.set(path, now.text); send(); toast('Updated with changes from another device.', { ms: 3000 }); } }
    }
    for (const p of S.files.filter((f) => f.kind === 'text' && f.path !== S.path && /\.(bib|ya?ml)$/i.test(f.path)).slice(0, 12).map((f) => f.path)) {
      if (S.store.kind !== 'folder') break;
      const r = await S.store.readText(p); if (r.text !== S.texts.get(p)) { S.texts.set(p, r.text); shareTexts([p]); send(); }
    }
  } catch { /* offline or a file in motion: look again next time */ } finally { S.looking = false; }
}
async function syncCloud() {
  if (!S.store.waiting || !navigator.onLine) return;
  for (const r of await S.store.sync()) {
    if (r.conflict) await conflict(r.path, r.path === S.path ? editor.text() : r.text);
    else if (r.path === S.path) S.stamp = r.stamp;
  }
  status();
}
setInterval(lookOutside, 4000);
addEventListener('focus', lookOutside); addEventListener('online', lookOutside);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else lookOutside(); });
addEventListener('beforeunload', (e) => { if (S.dirty) { save(); e.preventDefault(); } });

const shareTexts = (paths) => typst.postMessage({ t: 'files', texts: paths.map((p) => [p, S.texts.get(p)]) });

// ---- folders and talks ----------------------------------------------------
async function openStore(store, path) {
  await save();
  S.store = store; S.path = null; S.deck = null;
  fill(document.querySelector('#app'), shell); busy('Reading the folder');
  try { S.files = await store.list(); } catch (e) { busy(''); start(); return toast(e instanceof od.SignedOut ? e.message : `The folder could not be read: ${e.message}`, { level: 'error' }); }
  S.texts.clear(); S.sizes.clear(); S.asked.clear(); S.urls.clear(); S.light.clear();
  const texts = S.files.filter((f) => f.kind === 'text').sort((a, b) => a.path.split('/').length - b.path.split('/').length).slice(0, 400);
  await Promise.all(texts.map(async (f) => { try { S.texts.set(f.path, (await store.readText(f.path)).text); } catch { /* unreadable files are simply not offered */ } }));
  for (const f of S.files) if (f.kind === 'image' && f.w && f.h) S.sizes.set(f.path, { w: f.w, h: f.h });
  typst.postMessage({ t: 'files', clear: true, texts: [...S.texts], images: S.files.filter((f) => f.kind === 'image').map((f) => [f.path, S.sizes.get(f.path) ?? null]) });
  busy('');
  await kv.set('last-store', store.kind === 'folder' ? { kind: 'folder', root: store.root } : store.kind === 'onedrive' ? { kind: 'onedrive', id: store.root, name: store.label } : { kind: 'browser' });
  if (store.kind === 'onedrive') { store.waiting = true; syncCloud().catch(() => {}); if (store.offline) toast('You are offline. This is the copy kept on this device; edits are sent later.'); }
  const talks = [...S.texts.keys()].filter(isMd);
  const last = path ?? await kv.get(`last-talk:${store.kind}:${store.label}`);
  if (talks.includes(last)) openTalk(last); else if (talks.length === 1) openTalk(talks[0]); else talkList();
}
async function openTalk(path) {
  await save();
  const r = await S.store.readText(path);
  S.path = path; S.stamp = r.stamp; S.saved = r.text; S.dirty = false; S.version = ''; S.format = null; S.deck = null;
  S.texts.set(path, r.text);
  editor.open(r.text); shareTexts([path]); preview.focus = 0; away = 0; send(performance.now()); top(); setTab('slides');
  kv.set(`last-talk:${S.store.kind}:${S.store.label}`, path);
  editor.view.focus();
}
function talkList() {
  const talks = [...S.texts.keys()].filter(isMd).sort((a, b) => a.localeCompare(b));
  const q = h('input', { type: 'search', placeholder: 'Find a talk', 'aria-label': 'Find a talk' });
  const list = h('div.talks');
  const show = () => fill(list, talks.filter((t) => t.toLowerCase().includes(q.value.toLowerCase())).map((t) => h('button.talk', { onclick: () => { d.close(); openTalk(t); } }, h('b', {}, title(t)), h('small', {}, t))), !talks.length && h('p.dimmed', {}, 'No talks here yet.'));
  q.oninput = show; show();
  const d = dialog(`Talks in ${S.store.label}`, [h('div.row', {}, h('button.primary', { onclick: () => { d.close(); newTalk(); } }, 'New talk'), h('button', { onclick: () => { d.close(); start(true); } }, 'Other folder')), talks.length > 6 && q, list]);
}
const title = (p) => String(parseFrontMatter((S.texts.get(p) ?? '').split('\n')).meta.title ?? stem(p));
function newTalk() {
  const name = h('input', { type: 'text', placeholder: 'AGU 2026 talk', required: true }), who = h('input', { type: 'text', placeholder: 'Your name' }); let tpl = 'quiet', pal = '', made = 'laptop';
  const pick = h('div.templates'), colours = h('div.field'); const show = () => (fill(pick, Object.entries(THEMES).map(([k, t]) => swatch(k, t, k === tpl, () => { tpl = k; pal = ''; show(); }))), fill(colours, palettes(tpl, THEMES[tpl].defaultMode, pal, (k) => { pal = k; show(); })), pick); show();
  const shape = h('div.seg'), showShape = () => fill(shape, formatButtons(made, (f) => { made = f; showShape(); }, true)); showShape();
  kv.get('author').then((a) => { if (a) who.value = a; });
  const d = dialog('New talk', h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    const n = name.value.replace(/[\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim(), path = `${n}.md`;
    if (!n) return; if (S.texts.has(path) || await S.store.exists(path)) return toast('A talk with this name is already here.');
    kv.set('author', who.value.trim());
    const q = (s) => (/[:#"'\[\]{}]/.test(s) ? JSON.stringify(s) : s);
    const text = `---\ntitle: ${q(name.value.trim())}\nauthor: ${q(who.value.trim())}\ntemplate: ${tpl}\n${pal ? `palette: ${pal}\n` : ''}mode: ${THEMES[tpl].defaultMode}\nnumbers: total\nprogress: false\nminutes: 12\n${made === 'phone' ? 'format: phone\n' : ''}---\n/title\n\nWhat you say goes here, in plain paragraphs.\n\n---\n## One idea per slide\n> - A line with > in front shows on the slide\n\nType / at the start of a line for figures, big numbers and more.\n`;
    await S.store.writeText(path, text); if (S.store.kind === 'onedrive') await S.store.list().catch(() => {});
    S.texts.set(path, text); S.files.push({ path, kind: 'text' }); d.close(); openTalk(path);
  } }, h('label.field', {}, h('span', {}, 'Name of the talk'), name), h('label.field', {}, h('span', {}, 'Speaker'), who), h('div.field', {}, h('span', {}, 'Made for'), shape), h('div.field', {}, h('span', {}, 'Template'), pick, colours), h('div.row.end', {}, h('button.primary', {}, 'Create'))));
  name.focus();
}
const NS = 'http://www.w3.org/2000/svg', ICON = { laptop: 'M5 5.5h14v9.5H5zM2.5 18.5h19', phone: 'M7.5 3h9v18h-9zM11 18.2h2', grid: 'M4 5h7v5.5H4zM13 5h7v5.5h-7zM4 13.5h7V19H4zM13 13.5h7V19h-7z' };
const icon = (k) => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[k]); s.append(p); return s; };
/** The two shapes a talk can have, as two icons. */
const formatButtons = (on, pick, words) => ['laptop', 'phone'].map((k) => { const l = k === 'laptop' ? 'Laptop' : 'Phone'; return h('button.shape' + (k === on ? '.on' : ''), { type: 'button', title: `${l} slides`, 'aria-label': `${l} slides`, 'aria-pressed': String(k === on), onclick: () => pick(k) }, icon(k), words && l); });
const swatch = (k, t, on, run) => { const c = t[t.defaultMode]; return h('button.swatch' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), onclick: run }, h('span.card', { style: `background:${c.bg};color:${c.ink};font-family:'${t.head}';font-weight:${t.headWeight}` }, 'Ice', h('i', { style: `background:${c.accent}` })), h('b', {}, t.label), h('small', {}, t.about)); };

/** First screen: where are the talks? */
async function start(fresh) {
  const last = await kv.get('last-store');
  const go = (f) => async () => { try { await f(); } catch (e) { if (e.name !== 'AbortError') toast(e.message, { level: 'error' }); } };
  const again = last?.kind === 'folder' && !fresh;
  const folder = go(async () => openStore(await LocalStore.pick()));
  fill(document.querySelector('#app'), h('main.start', {},
    h('h1', {}, 'Sastrugi'), h('p.lead', {}, 'Write a scientific talk as plain text. The slides follow as you type.'),
    h('div.choices', {},
      again && h('button.choice.primary', { onclick: go(async () => { const s = new LocalStore(last.root); if (await s.allowed(true)) await openStore(s); }) }, h('b', {}, `Continue in "${last.root.name}"`), h('small', {}, 'Your browser asks once more for permission')),
      !framed && canUseFolders() && h('button.choice', { onclick: folder }, h('b', {}, 'Open a folder on this device'), h('small', {}, 'For example a folder inside your OneDrive')),
      !framed && h('button.choice', { onclick: go(cloud) }, h('b', {}, 'Connect to OneDrive'), h('small', {}, 'Best on a phone. Works offline after the first time')),
      h('button.choice', { onclick: go(example) }, h('b', {}, 'Try the example'), h('small', {}, 'Kept in this browser, nothing is sent anywhere'))),
    framed ? h('p.dimmed', {}, 'This is a preview. Opening your own folder, OneDrive and saving PDFs need the app at its own address.') : !canUseFolders() && h('p.dimmed', {}, 'This browser cannot open folders. Chrome or Edge can.')));
}
async function example() {
  const s = new BrowserStore();
  if (!await s.exists('Welcome.md')) {
    const get = async (f) => { const r = await fetch(`./sample/${f}`); if (!r.ok) throw new Error('The example could not be loaded.'); return r; };
    const all = await Promise.all((await (await get('index.json')).json()).map(async (f) => [f.replace(/\.txt$/, ''), await (await get(f)).blob()])); // some hosts refuse .yml and .bib, so those end in .txt
    for (const [n, b] of all) if (/\.(md|yml|bib)$/.test(n)) await s.writeText(n, await b.text()); else await s.writeBlob(n, b);
  }
  await openStore(s, 'Welcome.md');
}
async function cloud() {
  if (!await od.signedIn()) {
    const id = h('input', { type: 'text', placeholder: '00000000-0000-0000-0000-000000000000', value: await kv.get('od-client') ?? '', required: true, pattern: '[0-9a-fA-F\\-]{36}' });
    dialog('Connect to OneDrive', h('form.stack', { onsubmit: async (e) => { e.preventDefault(); await kv.set('od-client', id.value.trim()); await od.signIn(id.value.trim()); } },
      h('p', {}, 'The app talks to OneDrive directly from this device. For that, Microsoft wants the app registered once, which is free:'),
      h('ol', {}, h('li', {}, 'Open entra.microsoft.com, then App registrations, then New registration.'), h('li', {}, 'Choose accounts in any organisation and personal Microsoft accounts.'), h('li', {}, 'As redirect address choose "Single-page application" and paste: ', h('code', {}, od.redirectUri())), h('li', {}, 'Copy the Application (client) ID into the box below.')),
      h('label.field', {}, h('span', {}, 'Application (client) ID'), id), h('div.row.end', {}, h('button.primary', {}, 'Sign in with Microsoft'))));
    return;
  }
  const trail = [{ id: null, name: 'OneDrive' }], box = h('div.talks');
  const d = dialog('Choose the folder with your talks', box);
  const show = async () => {
    const here = trail.at(-1); fill(box, h('p.dimmed', {}, 'Loading'));
    let kids; try { kids = await od.folders(here.id); } catch (e) { d.close(); if (e instanceof od.SignedOut) { await od.signOut(); return cloud(); } return toast(`OneDrive could not be reached: ${e.message}`, { level: 'error' }); }
    fill(box, h('p.crumbs', {}, trail.map((t) => t.name).join(' / ')), h('div.row', {}, trail.length > 1 && h('button', { onclick: () => { trail.pop(); show(); } }, 'Back'), here.id && h('button.primary', { onclick: () => { d.close(); openStore(new od.OneDriveStore(here)); } }, `Use "${here.name}"`)), kids.map((k) => h('button.talk', { onclick: () => { trail.push(k); show(); } }, h('b', {}, k.name))));
  };
  await show();
}

// ---- figures --------------------------------------------------------------
const defs = () => { const out = new Map(), parts = dirname(S.path ?? '').split('/').filter(Boolean); for (let i = 0; i <= parts.length; i++) { const t = S.texts.get(join(parts.slice(0, i).join('/'), 'figures.yml')); if (t) parseFigures(t).forEach((v, k) => out.set(k, v)); } return out; };
function figures() {
  const D = defs(), paths = S.files.filter((f) => f.kind === 'image').map((f) => f.path);
  const short = (p) => { const d = [...D.values()].find((x) => x.file && basename(x.file) === basename(p)); if (d) return d.name; const s = stem(p), a = /^((?:fig(?:ure)?)[\s_-]?s?\d+[a-z]?)[ _.-]/i.exec(s)?.[1]; return a && paths.filter((q) => stem(q).toLowerCase().startsWith(a.toLowerCase())).length === 1 ? a : s; };
  const used = new Set((S.deck?.pages ?? []).flatMap((p) => p.imgs.map((i) => i.path)));
  return paths.map((path) => { const name = short(path), d = D.get(name.toLowerCase()); return { path, name, detail: basename(path), credit: d?.credit, panels: Object.keys(d?.panels ?? {}), used: used.has(path) }; }).sort((a, b) => b.used - a.used || a.name.localeCompare(b.name, undefined, { numeric: true }));
}
async function editFigures(change) { // figures.yml beside the talk, or the nearest one above it
  const parts = dirname(S.path).split('/').filter(Boolean); let path = join(dirname(S.path), 'figures.yml');
  for (let i = parts.length; i >= 0; i--) { const p = join(parts.slice(0, i).join('/'), 'figures.yml'); if (S.texts.has(p)) { path = p; break; } }
  const D = parseFigures(S.texts.get(path) ?? ''); if (D.error) return toast(`${path} could not be read, so nothing was changed: ${D.error}`, { level: 'error' });
  change(D); const text = writeFigures(D); await S.store.writeText(path, text); S.texts.set(path, text); if (!S.files.some((f) => f.path === path)) S.files.push({ path, kind: 'text' });
  shareTexts([path]); send(); if (S.tab === 'figures') panel();
}
async function openFigure(f) {
  if (!S.urls.has(f.path)) { const file = await (S.store.readLight ?? S.store.readFile).call(S.store, f.path); S.urls.set(f.path, URL.createObjectURL(file)); }
  const d = defs().get(f.name.toLowerCase());
  figureTool({ name: f.name, url: S.urls.get(f.path), def: { credit: d?.credit, panels: d?.panels ?? {} }, onInsert: (t) => { editor.insertLine(t); show('write'); editor.view.focus(); }, onSave: (v) => editFigures((D) => D.set(f.name.toLowerCase(), { ...d, name: f.name, file: d?.file ?? basename(f.path), ...v })) });
}
async function addImages(list) {
  const together = list.filter((f) => /\.jpe?g$/i.test(f.name)).length > 1, album = []; // several photos at once make a collage
  for (const file of list) {
    if (/\.(bib|ya?ml|md)$/i.test(file.name)) { const text = await file.text(), p = join(dirname(S.path), file.name); if (S.texts.has(p)) { toast(`${file.name} is already here, so it was not replaced.`); continue; } await S.store.writeText(p, text); S.texts.set(p, text); S.files.push({ path: p, kind: 'text' }); shareTexts([p]); send(); continue; }
    if (!/\.(png|jpe?g|webp|gif|svg)$/i.test(file.name) && !file.type.startsWith('image/')) { toast(`${file.name} is not a figure this app can use. PNG, JPEG, SVG and WebP work.`); continue; }
    let name = /^image\.(png|jpe?g)$/i.test(file.name) ? `pasted-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.png` : file.name, p = join(join(dirname(S.path), 'figures'), name);
    for (let n = 2; await S.store.exists(p); n++) p = join(join(dirname(S.path), 'figures'), `${stem(name)}-${n}.${name.split('.').pop()}`);
    await S.store.writeBlob(p, file); S.files.push({ path: p, kind: 'image' }); typst.postMessage({ t: 'files', images: [[p, null]] });
    const s = stem(p), q = /\s/.test(s) ? `"${s}"` : s; if (together && /\.jpe?g$/i.test(name)) album.push(q); else editor.insertLine(`/fig ${q}`);
  }
  if (album.length) editor.insertLine(`/photos ${album.join(' ')} `);
  if (S.tab === 'figures') panel();
}

// ---- side panels ----------------------------------------------------------
let issues = [];
function check() {
  const d = S.deck; if (!d) return;
  issues = checkTalk(d, d.pages.map((p) => S.metas.get(p.key)), d.pages.map((p) => S.errors.get(p.key)));
  const n = issues.filter((x) => x.level !== 'info').length;
  tabs.check.replaceChildren('Check', n ? h('span.count' + (issues.some((x) => x.level === 'error') ? '.bad' : ''), {}, String(n)) : '');
  if (S.tab === 'check') panel();
}
const KINDS = { writing: 'Writing', text: 'Text size', words: 'Words', figure: 'Figures', source: 'Sources', contrast: 'Contrast', time: 'Time' };
function setTab(t) { S.tab = t; for (const [k, b] of Object.entries(tabs)) { b.classList.toggle('on', k === t); b.setAttribute('aria-selected', String(k === t)); } slidesEl.hidden = t !== 'slides'; panelEl.hidden = t === 'slides'; gridBtn.hidden = shapeEl.hidden = t !== 'slides'; if (t !== 'slides') panel(); else preview.setFocus(preview.focus); }
function panel() {
  const d = S.deck; if (!d) return fill(panelEl);
  if (S.tab === 'check') {
    fill(panelEl, d.format !== d.main && h('p.sum', {}, `This is the ${d.format} version, arranged from your ${d.main} slides.`), h('p.sum', {}, issues.length ? `${issues.length} thing${issues.length === 1 ? '' : 's'} to look at` : 'Nothing to fix. Good talk.'),
      issues.map((x) => h('button.issue.' + x.level, { onclick: () => { editor.goto(x.line); show('write'); } }, h('span.k', {}, KINDS[x.kind] ?? x.kind), h('span', {}, x.text), h('small', {}, x.page !== undefined ? (d.pages[x.page].n ? `Slide ${d.pages[x.page].n}` : 'Backup') : x.line ? `Line ${x.line + 1}` : 'Whole talk'))));
  } else if (S.tab === 'figures') {
    const list = figures();
    fill(panelEl, h('div.row.sum', {}, h('span', {}, 'Open a figure to mark panels, zoom, circle or add a credit.'), h('span.gap'), h('button', { onclick: () => adder.click() }, 'Add photos or figures')), h('div.figs', {}, list.slice(0, 200).map((f) => {
      return h('button.fig', { onclick: () => openFigure(f).catch((e) => toast(e.message)) }, h('span.pic', {}, thumb(f.path)), h('b', {}, f.name), h('small', {}, [f.used && 'used', f.panels.length && `${f.panels.length} panels`, f.credit ? 'credit set' : 'no credit'].filter(Boolean).join(', ')));
    })), !list.length && h('p.dimmed', {}, 'No figures in this folder yet. Drop one onto the text.'));
  } else if (S.tab === 'library') {
    const talks = [...S.texts.keys()].filter((p) => isMd(p) && p !== S.path).sort();
    const sel = h('select', { 'aria-label': 'Talk', onchange: () => { S.libPath = sel.value; loadLibrary(); } }, talks.map((p) => h('option', { value: p, selected: p === S.libPath }, title(p) + (title(p) === stem(p) ? '' : ` (${stem(p)})`))));
    libBox = h('div.lib'); fill(panelEl, h('p.sum', {}, 'Use a slide from another talk. It stays linked: change it there and it changes here.'), talks.length ? sel : h('p.dimmed', {}, 'No other talks in this folder.'), libBox);
    if (talks.length) { S.libPath = talks.includes(S.libPath) ? S.libPath : talks[0]; sel.value = S.libPath; loadLibrary(); }
  }
}
// figure thumbnails are read only when scrolled into view
const look = new IntersectionObserver((es) => es.forEach(async (e) => { if (!e.isIntersecting) return; look.unobserve(e.target); const p = e.target.dataset.path; if (S.urls.has(p)) e.target.src = S.urls.get(p); else if (S.sizes.get(p) && S.store.readLight) wantLight(p); else if (!S.asked.has(p)) need([p]); }));
const thumb = (path) => { const img = h('img', { alt: '', loading: 'lazy', 'data-path': path }); if (S.urls.has(path)) img.src = S.urls.get(path); else look.observe(img); return img; };
const adder = h('input', { type: 'file', multiple: true, accept: '.jpg,.jpeg,.png,.webp,.gif,.svg,image/*', onchange: async () => { const f = [...adder.files]; adder.value = ''; await addImages(f).catch((e) => toast(e.message, { level: 'error' })); if (f.length) toast(f.length > 1 ? `${f.length} files added on this slide.` : `${f[0].name} added on this slide.`, { ms: 3000 }); } });
let libBox, libJob = 0, libPapers = [];
function loadLibrary() { libPapers = []; typst.postMessage({ t: 'library', id: ++libJob, path: S.libPath }); }
function libraryDeck(m) {
  if (m.id !== libJob || !libBox) return;
  for (const [p, i] of m.imgIds) S.ids.set(p, i);
  need(m.needs); const talk = stem(m.path); libPapers = [];
  fill(libBox, m.pages.map((p, i) => {
    const el = paper(); el.style.aspectRatio = `${m.size.w} / ${m.size.h}`; libPapers[i] = el;
    if (p.isBuild || p.step || p.from) { return h('div.libitem.sub', {}, el); }
    const ref = p.name || String(i + 1);
    return h('div.libitem', {}, el, h('div.row', {}, h('span', {}, p.title || ref), h('button', { onclick: () => { newSlide()(editor.view); const l = editor.view.state.doc.lineAt(editor.view.state.selection.main.head); editor.view.dispatch({ changes: { from: l.from, to: l.to, insert: `/include ${talk}#${ref}` } }); toast(`Added "${p.title || ref}" as a new slide.`, { ms: 2500 }); } }, 'Use')));
  }), !m.pages.length && h('p.dimmed', {}, m.error ?? 'This file has no slides.'));
}
function librarySvg(m) { if (m.id === libJob && libPapers[m.i] && m.svg) drawSvg(libPapers[m.i], m.svg, urlOf); }
function libImage(n, url) { for (const p of libPapers) p?.shadowRoot.querySelectorAll(`image[data-img="${n}"]`).forEach((i) => i.setAttribute('href', url)); }

// ---- PDF ------------------------------------------------------------------
let pdfJob = 0;
/** Really cuts a picture, so that what was cropped away is not hidden inside the PDF. */
async function cutOut(b, r, png) {
  const x = Math.round((r.x / 100) * b.width), y = Math.round((r.y / 100) * b.height), w = Math.max(1, Math.min(b.width - x, Math.round((r.w / 100) * b.width))), hh = Math.max(1, Math.min(b.height - y, Math.round((r.h / 100) * b.height)));
  const c = new OffscreenCanvas(w, hh); c.getContext('2d').drawImage(b, x, y, w, hh, 0, 0, w, hh);
  return { blob: await c.convertToBlob(png ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 }), w, h: hh };
}
async function exportPdf(what, small, format) { // format: laptop or phone, else the one the talk is made for
  if (S.exporting) return toast('A PDF is already being made.');
  if (!S.deck) return;
  const shape = what === 'pocket' ? 'laptop' : format ?? S.deck.main;
  await save(); S.exporting = true;
  const note = toast(small ? 'Making the PDF' : 'Making the PDF with full-size figures', { ms: 0 });
  const w = newTypst();
  try {
    const paths = [...new Set([...S.deck.pages.flatMap((p) => p.imgs.map((i) => i.path)), ...S.deck.logos])];
    const bytes = async (f) => new Uint8Array(await f.arrayBuffer()), used = S.deck.pages.flatMap((p) => p.imgs), whole = new Set([...used.filter((i) => !i.cut).map((i) => i.path), ...S.deck.logos]);
    const cuts = [], files = (await Promise.all(paths.map(async (p) => {
      const f = small && S.urls.has(p) ? await (await fetch(S.urls.get(p))).blob() : await S.store.readFile(p), out = whole.has(p) ? [[p, await bytes(f)]] : [];
      const parts = new Map(used.filter((i) => i.path === p && i.cut).map((i) => [i.cut.key, i.cut]));
      if (parts.size) { const b = await createImageBitmap(f); for (const c of parts.values()) { const q = await cutOut(b, c, /\.png$/i.test(p)); cuts.push([c.key, q.w, q.h]); out.push([c.key, await bytes(q.blob)]); } b.close(); }
      return out;
    }))).flat();
    const t0 = performance.now(), id = ++pdfJob;
    const data = await new Promise((ok, no) => {
      w.onmessage = ({ data: m }) => { if (m.t === 'pdf') m.error ? no(new Error(m.error)) : ok(m.data); if (m.t === 'dead') no(new Error(m.text)); };
      w.onerror = (e) => no(new Error(e.message || 'the PDF writer stopped, perhaps for lack of memory'));
      w.postMessage({ t: 'files', texts: [...S.texts], images: S.files.filter((f) => f.kind === 'image').map((f) => [f.path, S.sizes.get(f.path) ?? null]) });
      w.postMessage({ t: 'export', id, what, files, text: editor.text(), path: S.path, version: S.version, format: shape, cuts }, files.map(([, b]) => b.buffer));
    });
    S.pdfMs = performance.now() - t0; S.pdf = data;
    const tail = [S.version, what === 'slides' && shape !== S.deck.main ? shape : '', small && what === 'slides' ? 'small' : '', what === 'handout' ? 'handout' : '', what === 'pocket' ? 'notes for phone' : ''].filter(Boolean).join(' '), path = S.path.replace(/\.md$/, `${tail ? ` (${tail})` : ''}.pdf`);
    const blob = new Blob([data], { type: 'application/pdf' }), url = URL.createObjectURL(blob);
    const open = () => window.open(url, '_blank');
    const size = data.length > 1e6 ? `${(data.length / 1e6).toFixed(1)} MB` : `${Math.round(data.length / 1e3)} KB`;
    if (framed) toast(`The PDF is ready (${size}), but this preview cannot save files. The app at its own address can.`, { ms: 12000 }); else if (S.store.kind === 'browser') { h('a', { href: url, download: basename(path) }).click(); toast(`${basename(path)} downloaded, ${size}.`, { action: 'Open', run: open, ms: 12000 }); } else {
      const mine = S.made ??= new Set();
      if (!mine.has(path) && await S.store.exists(path) && !confirm(`"${basename(path)}" is already in this folder. Replace it?`)) { h('a', { href: url, download: basename(path) }).click(); toast('Downloaded instead. The file in the folder was left alone.', { action: 'Open', run: open }); return; }
      await S.store.writeBlob(path, blob); mine.add(path);
      toast(`${basename(path)} saved beside the talk, ${size}.`, { action: 'Open', run: open, ms: 12000 });
    }
  } catch (e) { toast(`The PDF could not be made: ${e.message}`, { ms: 0, level: 'error' }); } finally { note.remove(); w.terminate(); S.exporting = false; }
}

// ---- the frame ------------------------------------------------------------
const btn = (label, title2, onclick, extra = '') => h('button' + extra, { title: title2, 'aria-label': title2, onclick }, label);
const talkBtn = h('button.name', { title: 'Open another talk', onclick: () => talkList() });
const stateEl = h('span.state', { role: 'status' }), timeEl = h('span.clock'), verBtn = h('button.version', { title: 'Short and long versions of this talk' }), styleBtn = h('button', { title: 'Template and colours' }, 'Style'), pdfBtn = h('button.primary', {}, 'PDF');
pdfBtn.onclick = () => { const main = S.deck?.main ?? 'laptop', other = main === 'phone' ? 'laptop' : 'phone'; menu(pdfBtn, [{ label: 'Slides', note: `For ${main === 'phone' ? 'a phone' : 'a laptop or projector'}, full-size figures`, run: () => exportPdf('slides') }, { label: 'Slides, small file', note: 'Lighter figures, for email', run: () => exportPdf('slides', true) }, { label: `Slides for ${other === 'phone' ? 'a phone' : 'a laptop'}`, note: other === 'phone' ? 'The same talk on tall pages' : 'The same talk on wide pages', run: () => exportPdf('slides', other === 'phone', other) }, '-', { label: 'Notes on your phone', note: 'Slide on top, what you say below in large type', run: () => exportPdf('pocket', true) }, { label: 'Handout', note: 'Slides with your notes, A4', run: () => exportPdf('handout', true) }]); };
verBtn.onclick = () => menu(verBtn, [{ label: 'All slides', run: () => { S.version = ''; send(); } }, ...(S.deck?.tags ?? []).map((t) => ({ label: t, note: `Slides without a tag, and those tagged ${t}`, run: () => { S.version = t; send(); } }))]);
/** The template's own colours and its palettes, each as a small slide. */
const palettes = (id, mode, now, pick) => [h('div.palettes', { role: 'group', 'aria-label': 'Palette' }, [['', { ...THEMES[id], label: 'Original' }], ...Object.entries(PALETTES[id].list)].map(([k, p]) => {
  const c = p[mode], t = THEMES[id], on = (now ?? '') === k, full = t.solid.includes('title') || t.solid.includes('section');
  return h('button.pal' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), title: p.label, onclick: () => pick(k) }, h('span.card', { style: `background:${c.bg};color:${full ? contrast('#ffffff', c.accent) >= contrast('#111111', c.accent) ? '#fff' : '#111' : c.accent};font-family:'${t.head}';font-weight:${t.headWeight};${full ? `box-shadow:inset 0 -32px ${c.accent}` : ''}` }, 'Ice', !full && h('i', { style: `background:${c.accent}` }), h('i', { style: `background:${c.second ?? c.muted}` })), h('small', {}, p.label));
})), h('p.dimmed.from', {}, `After ${PALETTES[id].from}. Made darker or lighter where needed, so that words stay readable.`)];
/** Changes show on the slides at once, so the dialog stays open and stands to the side on a wide window. */
styleBtn.onclick = () => {
  const settings = () => parseFrontMatter(editor.text().split('\n')).meta, body = h('div.stack');
  const set = (k, v) => { if (v) editor.setMeta(k, v); else editor.dropMeta(k); draw(); };
  const draw = () => {
    const m = settings(), now = pickTheme(m), choice = (label, key, list) => h('label.field', {}, h('span', {}, label), h('select', { onchange: (e) => set(key, e.target.value) }, list.map(([k, l]) => h('option', { value: k, selected: k === (m[key] ?? '') }, l))));
    fill(body, h('div.templates', {}, Object.entries(THEMES).map(([k, t]) => swatch(k, t, now.id === k, () => { if (k !== now.id) { editor.dropMeta('palette'); editor.setMeta('template', k); editor.setMeta('mode', t.defaultMode); } draw(); }))),
      h('div.field', {}, h('span', {}, `Palettes of ${THEMES[now.id].label}`), palettes(now.id, now.mode, now.palette, (k) => set('palette', k)), (m.accent || m['accent-dark']) && h('p.dimmed', {}, 'This talk also sets its own "accent" at the top, which goes before the palette.')),
      h('div.row', {}, h('span', {}, 'Colours'), h('div.seg', {}, ['light', 'dark'].map((x) => h('button' + (now.mode === x ? '.on' : ''), { onclick: () => set('mode', x) }, x === 'light' ? 'Light' : 'Dark'))), h('span.gap'), h('button', { onclick: () => { d.close(); pickBackground(preview.focus, 'talk'); } }, 'Background')),
      h('div.row', {}, h('span', {}, 'Made for'), h('div.seg', {}, formatButtons(S.deck?.main ?? 'laptop', (f) => { S.format = null; if (f === 'phone') editor.setMeta('format', f); else editor.dropMeta('format'); d.close(); }, true))),
      h('div.two', {}, choice('Behind the words', 'text', [['', 'As the template: nothing'], ['dark', 'A dark background'], ['light', 'A light background'], ['none', 'Words only, also on photos']]),
        choice('Captions on photos', 'captions', [['', `As the template: ${CAPTIONS[THEMES[now.id].captions].toLowerCase()}`], ...Object.entries(CAPTIONS)])),
      h('p.dimmed', {}, 'Institute names, colours and logos come from institutes.yml in your folder. Then write "institute: name" at the top of the talk.'));
  };
  const d = dialog('Style', [body]); d.classList.add('aside'); draw();
};
const helpBtn = btn('Guide', 'Show or hide the writing guide', () => toggleGuide(), '.guider');
const tabs = Object.fromEntries([['slides', 'Slides'], ['check', 'Check'], ['figures', 'Figures'], ['library', 'Library']].map(([k, l]) => [k, h('button.tab', { role: 'tab', onclick: () => setTab(k) }, l)]));
const gridBtn = btn([icon('grid'), h('span', {}, 'Overview')], 'See all slides at once', () => { slidesEl.classList.toggle('grid'); gridBtn.classList.toggle('on'); preview.setFocus(preview.focus); }, '.quiet');
const shapeEl = h('div.seg.shapes', { role: 'group', 'aria-label': 'Shape of the slides' });
const slidesEl = h('div.slides', { 'aria-label': 'Slides' }), panelEl = h('div.panel', { hidden: true }), editEl = h('div.edit');
const keys = h('div.keys', {}, btn('+ Slide', 'New slide', () => newSlide()(editor.view)), btn('Build', 'Repeat this slide with a change', () => newSlide('build')(editor.view)), btn('Show', 'Show or hide this line on the slide', () => { toggleShow(editor.view); editor.view.focus(); }), btn('/', 'Commands', () => { const l = editor.view.state.doc.lineAt(editor.view.state.selection.main.head); if (l.text.trim()) editor.insertLine('/'); else editor.view.dispatch({ changes: { from: l.from, to: l.to, insert: '/' }, selection: { anchor: l.from + 1 } }); editor.complete(); }), btn('Undo', 'Undo', async () => { (await import('@codemirror/commands')).undo(editor.view); editor.view.focus(); }));
const nav = h('nav.views', {}, h('button.on', { 'data-v': 'write', onclick: () => show('write') }, 'Write'), h('button', { 'data-v': 'slides', onclick: () => show('slides') }, 'Slides'));
const wide = () => innerWidth >= 1200;
const guide = new Guide({ onUse: (how) => { if (!wide()) toggleGuide(false); show('write'); editor.use(how); }, onClose: () => toggleGuide(false) });
const shell = h('div.shell', {}, h('header.top', {}, talkBtn, stateEl, h('span.gap'), timeEl, verBtn, styleBtn, helpBtn, pdfBtn), h('div.main', {}, h('section.left', {}, editEl, keys), h('section.right', {}, h('div.tabs', { role: 'tablist' }, Object.values(tabs), h('span.gap'), shapeEl, gridBtn), slidesEl, panelEl), guide.el), nav);
function show(v) { S.view = v; shell.dataset.view = v; nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); if (v === 'slides') preview.setFocus(preview.focus); }
const busy = (t) => { S.busy = t; status(); };
function status() {
  const s = S.loading && S.path ? `Getting ready, ${S.loading} of 28 MB, first time only` : S.busy ? S.busy : S.saveError ? 'Not saved' : S.store?.waiting && !navigator.onLine ? 'Saved here, sent when online' : S.dirty ? 'Saving' : S.path ? 'Saved' : '';
  stateEl.textContent = s; stateEl.classList.toggle('bad', !!S.saveError); stateEl.classList.toggle('wait', !!S.loading); stateEl.title = [S.saveError, S.lastMs && `Last slide update: ${Math.round(S.lastMs)} ms`, S.ready && `Compiler started in ${S.ready} ms`].filter(Boolean).join('\n');
}
function top() {
  const d = S.deck; talkBtn.replaceChildren(h('b', {}, S.path ? stem(S.path) : 'Open a talk'), h('small', {}, S.store?.label ?? ''));
  document.title = S.path ? `${stem(S.path)} · Sastrugi` : 'Sastrugi';
  if (d) fill(shapeEl, formatButtons(d.format, (f) => { S.format = f === d.main ? null : f; send(); }));
  timeEl.hidden = !d; if (d) { timeEl.textContent = d.minutes ? `${clock(d.seconds)} of ${d.minutes} min` : clock(d.seconds); timeEl.classList.toggle('over', !!d.minutes && d.seconds > d.minutes * 63); timeEl.title = 'Estimated from your notes'; }
  verBtn.hidden = !d?.tags.length; verBtn.textContent = d?.version ? `Version: ${d.version}` : 'All slides'; status();
}
// The guide stands beside the slides on a wide window, slides over them on a narrower one, and is a sheet on a phone.
function toggleGuide(on = !shell.classList.contains('guided')) { shell.classList.toggle('guided', on); helpBtn.classList.toggle('on', on); helpBtn.setAttribute('aria-expanded', String(on)); if (wide()) kv.set('guide', on); if (S.deck) requestAnimationFrame(() => preview.setFocus(preview.focus)); }

// ---- words and crops ---------------------------------------------------------
/** The "A" button: template, no background, dark, light. Where nothing lies behind the words, "no background" would change nothing, so it is passed over. */
function nextLook(name, i) {
  const p = S.deck.pages[i], now = name === 'text' ? p.look.words : p.look.captions, meta = parseFrontMatter(editor.text().split('\n')).meta;
  const round = p.look.overPhoto ? ['none', 'dark', 'light', 'normal'] : ['dark', 'light', 'normal'], next = round[(round.indexOf(round.includes(now) ? now : 'normal') + 1) % round.length];
  const needed = next !== 'normal' || p.isBuild || (name === 'text' && !!meta.text) || (name === 'captions' && ['none', 'dark', 'light'].includes(meta.captions));
  editor.setCommand(name, needed ? `/${name} ${name === 'captions' && next === 'normal' && !p.isBuild && meta.captions ? THEMES[S.deck.theme.id].captions : next}` : '', p.line, p.end);
}
async function crop(i) {
  const p = S.deck.pages[i], text = editor.text().split('\n');
  const list = p.imgs.filter((x) => x.canCrop && (x.talk || /^\/(fig|photos?|background)\b/i.test(text[x.line] ?? '')));
  if (!list.length) return toast('Write the picture as /fig or /photos to crop it.');
  if (list.some((x) => !S.urls.has(x.path))) return toast('The picture is still loading. Try again in a moment.');
  cropTool(list.map((x) => ({ name: x.ref, url: S.urls.get(x.path), crop: x.crop, shape: x.shape, ratio: x.w / x.h })), (k, r) => {
    const x = list[k];
    if (x.talk) { const b = parseBackground(String(parseFrontMatter(editor.text().split('\n')).meta.background ?? '')); editor.setMeta('background', backgroundText({ ...b, crop: r, at: null })); } else editor.setLine(x.line, (t) => withCrop(t, x.n, r));
  });
}

// ---- backgrounds ------------------------------------------------------------
let paintFor = 'slide';
/** Colours and photos for the background of one slide, of all from here on, or of the talk. */
function pickBackground(i, scope = paintFor) {
  const p = S.deck.pages[i], id = S.deck.theme.id, mode = S.deck.theme.mode; paintFor = p ? scope : 'talk';
  const choose = (what) => {
    d.close();
    if (paintFor === 'talk') { if (what) editor.setMeta('background', what); else editor.dropMeta('background'); return; }
    const own = editor.text().split('\n').slice(p.line, p.end + 1).find((l) => /^\/background\b/i.test(l)), next = S.deck.pages.find((q) => q.line > p.line);
    if (paintFor === 'slide' && /from here/i.test(own ?? '') && next && !next.bg) editor.setCommand('background', own, next.line, next.end); // the run goes on without this slide
    const later = paintFor === 'later', under = p.run || p.isBuild || !!parseFrontMatter(editor.text().split('\n')).meta.background;
    editor.setCommand('background', what ? `/background ${what}${later ? ' from here' : ''}` : under ? `/background normal${later ? ' from here' : ''}` : '', p.line, p.end);
  };
  const dot = (what, bg, label) => h('button.dot', { type: 'button', title: label, 'aria-label': label, onclick: () => choose(what) }, h('i', { style: `background:${bg}` }), h('small', {}, label));
  const row = (m) => h('div.dots', {}, dot(m === mode ? '' : m, coloursOf(id, S.deck.theme.palette)[m].bg, m === mode ? 'Normal' : m === 'dark' ? 'Dark' : 'Light'), TINTS.map((t) => dot(m === mode ? t : `${m} ${t}`, tintOf(id, t, m, S.deck.theme.palette), (m === mode ? '' : m === 'dark' ? 'Dark ' : 'Light ') + (m === mode ? t[0].toUpperCase() + t.slice(1) : t))));
  const any = h('input', { type: 'color', value: '#0a2540', 'aria-label': 'Any colour' });
  const seg = h('div.seg', {}, [p && ['slide', 'This slide'], p && ['later', 'From here on'], ['talk', 'Whole talk']].filter(Boolean).map(([k, l]) => h('button' + (paintFor === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(paintFor === k), onclick: (e) => { paintFor = k; for (const b of seg.children) { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); } } }, l)));
  const pics = figures().filter((f) => /\.(jpe?g|webp)$/i.test(f.path));
  const d = dialog('Background', [seg, row(mode), row(mode === 'dark' ? 'light' : 'dark'), h('div.row', {}, any, h('button', { type: 'button', onclick: () => choose(any.value) }, 'Use this colour'), h('button', { type: 'button', onclick: () => choose('accent') }, 'Accent colour')),
    pics.length > 0 && h('div.field', {}, h('span', {}, 'A photo behind the text, darkened so the words stay readable'), h('div.figs.small', {}, pics.slice(0, 60).map((f) => h('button.fig', { type: 'button', onclick: () => choose(/\s/.test(f.name) ? `"${f.name}"` : f.name) }, h('span.pic', {}, thumb(f.path)), h('small', {}, f.name)))))]);
}

const editor = createEditor(editEl, {
  onChange: () => { send(performance.now()); changed(); },
  onCursor: (line, text) => { guide.follow(text); if (!S.deck) return; const i = pageAt(line, S.deck.pages); if (i !== preview.focus) { preview.setFocus(i); typst.postMessage({ t: 'view', focus: i }); } },
  onFiles: (f) => addImages(f).catch((e) => toast(e.message, { level: 'error' })),
  ctx: () => ({ figures: figures(), bib: S.deck?.bib ?? [], tags: S.deck?.tags ?? [], template: S.deck?.theme.id ?? 'quiet', talks: [...S.texts.keys()].filter((p) => isMd(p) && p !== S.path).map(stem), slidesOf: (n) => { const p = [...S.texts.keys()].find((q) => stem(q).toLowerCase() === n.trim().toLowerCase()); return p ? [...new Set(parseDeck(S.texts.get(p)).slides.map(slideName).filter(Boolean))] : []; } }),
});
const preview = new Preview(slidesEl, { urlOf, onAct: (what, i) => (what === 'paint' ? pickBackground(i) : what === 'crop' ? crop(i) : nextLook(what, i)), onPick: (i) => { const p = S.deck.pages[i]; preview.setFocus(i, false); const f = preview.focus; editor.goto(p.line, matchMedia('(min-width: 800px)').matches); preview.setFocus(f, false); }, onView: (v) => typst.postMessage({ t: 'view', visible: v.slice(0, 12) }) });
S.editor = editor; S.preview = preview; S.openStore = openStore; S.exportPdf = exportPdf; S.issues = () => issues; S.save = save;
timeEl.hidden = verBtn.hidden = true; kv.get('guide').then((on) => { if (wide()) toggleGuide(on ?? true); }); setTab('slides'); show('write');

(async () => {
  try { if (await od.finishSignIn()) { await start(true); return cloud(); } } catch (e) { toast(e.message, { level: 'error' }); }
  const last = await kv.get('last-store');
  if (last?.kind === 'folder' && canUseFolders()) { const s = new LocalStore(last.root); if (await s.allowed(false)) return openStore(s); }
  if (last?.kind === 'onedrive' && await od.signedIn()) return openStore(new od.OneDriveStore({ id: last.id, name: last.name }));
  if (last?.kind === 'browser') return openStore(new BrowserStore());
  start();
})();

// Starts once the compiler is here, so a first visit does not download it twice at the same time.
function keepOffline() {
  if (framed || !('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  navigator.serviceWorker.register('./sw.js').then((r) => r?.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('A new version of the app is ready.', { ms: 0, action: 'Restart', run: async () => { await save(); location.reload(); } }); }); }));
  navigator.storage?.persist?.();
}
