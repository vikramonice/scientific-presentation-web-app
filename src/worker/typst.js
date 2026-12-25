// The background worker that owns the compiler. The page talks to it with small messages:
//   files    texts and image sizes of the open folder
//   compose  the text of the talk; answers with "deck" at once, then "svg" per slide, most visible first
//   export   makes a PDF from full-size files
// A newer "compose" always wins: work for an older one stops between two slides.
import init, { TypstCompilerBuilder } from '@myriaddreamin/typst-ts-web-compiler';
import initRenderer, { TypstRendererBuilder } from '@myriaddreamin/typst-ts-renderer';
import compilerWasm from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import rendererWasm from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url';
import lib from '../core/lib.typ?raw';
import { compose } from '../core/emit.js';
import { slideName } from '../core/expand.js';
import { shortCite } from '../core/bib.js';
import { withoutTraces } from '../core/jpeg.js';

const texts = new Map(), images = new Map(), ids = new Map();
const cache = new Map(); // source -> {svg, metas, errors}
let compiler, renderer, job = 0, want = { seq: 0, focus: 0, visible: [] }, deck = null, edits = 0;
const base = self.name; // the page passes its own address, so the app works from any folder

/** Downloads a file, trying again when the connection breaks or goes silent. */
async function get(path, tell) {
  for (let n = 0; ; n++) {
    const stop = new AbortController(); let quiet;
    const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), 20000); };
    try {
      alive();
      const r = await fetch(new URL(path, base), { signal: stop.signal });
      if (!r.ok) throw new Error(`${path.split('/').pop()} answered ${r.status}`);
      const parts = []; let size = 0, told = 0;
      for (const reader = r.body.getReader(); ;) {
        const { done, value } = await reader.read(); if (done) break;
        alive(); parts.push(value); size += value.length;
        if (tell && size - told > 1e6) post({ t: 'loading', mb: Math.round((told = size) / 1e6) });
      }
      return new Uint8Array(await new Blob(parts).arrayBuffer());
    } catch (e) {
      if (n === 3) throw new Error('the download did not finish. Check the connection and open the app again.', { cause: e });
      await new Promise((ok) => setTimeout(ok, 1000 * 2 ** n));
    } finally { clearTimeout(quiet); }
  }
}

const ready = (async () => {
  const t0 = performance.now();
  const fontList = get('fonts/fonts.json').then((b) => JSON.parse(new TextDecoder().decode(b))).then((l) => Promise.all(l.map((f) => get(`fonts/${f}`))));
  const big = [get(compilerWasm, true), get(rendererWasm)];
  await Promise.all([big[0].then((b) => init({ module_or_path: b })), big[1].then((b) => initRenderer({ module_or_path: b })), fontList]);
  const b = new TypstCompilerBuilder();
  b.set_dummy_access_model();
  for (const f of await fontList) await b.add_raw_font(f);
  compiler = await b.build();
  renderer = await new TypstRendererBuilder().build();
  compiler.add_source('/lib.typ', lib);
  post({ t: 'ready', ms: Math.round(performance.now() - t0) });
})().catch((e) => post({ t: 'dead', text: String(e?.message ?? e) }));

const post = (m, transfer) => self.postMessage(m, transfer ?? []);
// lets waiting messages in between two slides, without the 4 ms a timer costs
const chan = new MessageChannel();
const breathe = () => new Promise((r) => { chan.port1.onmessage = r; chan.port2.postMessage(0); });

// The preview never decodes a figure. Typst lays out an empty stand-in of the right shape,
// and the page swaps in a light copy by its id.
function stub(p, d) {
  const { w, h } = d ?? { w: 1600, h: 1000 };
  let id = ids.get(p);
  if (id === undefined) ids.set(p, id = ids.size);
  compiler.map_shadow(`/img/${id}.svg`, new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><desc>img:${id}:</desc></svg>`));
  return id;
}
const withIds = (svg) => svg
  .replace(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g, (m, b) => { const id = /img:(\d+):/.exec(atob(b)); return id ? `sastrugi-img-${id[1]}` : m; })
  .replace(/<(script|style)[\s\S]*?<\/\1>/g, '');

function render(src) {
  const main = '/slide.typ';
  compiler.add_source(main, src);
  const world = compiler.snapshot('/', main, undefined);
  try {
    const out = world.get_artifact(0, 2);
    if (!out.result) return { svg: null, metas: [], errors: (out.diagnostics ?? []).filter((d) => /error/.test(d)).map((d) => d.replace(/^.*?error: /, '').replace(/, hints?: [\s\S]*/, '')) };
    const session = renderer.session_from_artifact(out.result, 'vector');
    const svg = withIds(renderer.svg_data(session));
    session.free();
    return { svg, metas: JSON.parse(world.query(0, '<m>', 'value')), errors: [] };
  } finally { world.free(); }
}

async function run(m) {
  const mine = ++job;
  const t0 = performance.now();
  deck = compose(m.text, { texts, images }, { path: m.path, version: m.version, format: m.format, imgPath: (p) => `/img/${ids.get(p)}.svg` });
  const pages = deck.pages;
  post({
    t: 'deck', seq: m.seq, parseMs: performance.now() - t0,
    pages: pages.map((p) => ({
      key: p.src, line: p.line, end: p.end, n: p.n, kind: p.kind, title: p.title, words: p.words, seconds: p.seconds, step: p.step, steps: p.steps, group: p.group, sep: p.sep, isBuild: !!p.isBuild, repeat: !!p.repeat,
      backup: !!p.backup, tags: p.tags ?? [], imgs: p.imgs, hasSource: p.hasSource, notes: p.notes.join('\n').trim(), hasText: p.items.some((i) => i.k === 'text' || i.k === 'big'), from: p.from?.name ?? null, name: p.name ?? null, bg: p.bg ? !p.bg.normal : false, run: !!p.carry, look: p.look,
    })),
    total: deck.total, sections: deck.sections.map((s) => s.md), tags: deck.tags, version: deck.version, problems: deck.problems, seconds: deck.seconds, minutes: deck.minutes, theme: deck.theme, size: deck.size, format: deck.format, main: deck.main,
    title: String(deck.meta.title ?? ''), inst: deck.inst?.name ?? null, imgIds: [...ids], needs: deck.needs, logos: deck.logos.map((l) => l.path),
    bib: [...deck.bib.values()].map((e) => [e.key, shortCite(e), e.title ?? '']),
  });
  await drain(mine, m.seq);
}
async function drain(mine, seq) {
  const pages = deck.pages, left = new Set(pages.map((_, i) => i));
  let first = true;
  while (left.size) {
    const i = [want.focus, ...want.visible].find((k) => left.has(k)) ?? near(left, want.focus);
    left.delete(i);
    const src = pages[i].src;
    let hit = cache.get(src), ms = 0;
    if (!hit) {
      if (!first) { await breathe(); if (mine !== job) return; }
      const t = performance.now();
      try { hit = render(src); } catch (e) { hit = { svg: null, metas: [], errors: [String(e?.message ?? e)] }; }
      ms = performance.now() - t; first = false;
      cache.set(src, hit);
    }
    post({ t: 'svg', seq, i, key: src, ms, ...hit });
  }
  // forget slides that are gone, and let the compiler drop old results now and then
  if (cache.size > pages.length * 3 + 60) { const live = new Set(pages.map((p) => p.src)); for (const k of cache.keys()) if (!live.has(k)) cache.delete(k); }
  if (++edits % 400 === 0) compiler.reset();
  post({ t: 'done', seq });
}
const near = (set, f) => { let best = -1; for (const i of set) if (best < 0 || Math.abs(i - f) < Math.abs(best - f)) best = i; return best; };

/** Pictures of another talk's slides, for the library. Gives way to typing between any two slides. */
async function library(m) {
  const d = compose(texts.get(m.path) ?? '', { texts, images }, { path: m.path, imgPath: (p) => `/img/${ids.get(p)}.svg` });
  post({ t: 'library', id: m.id, path: m.path, needs: d.needs, imgIds: [...ids], size: d.size, pages: d.pages.map((p) => ({ title: p.title, name: slideName(p), n: p.n, step: p.step, isBuild: !!p.isBuild, from: !!p.from })) });
  for (let i = 0; i < d.pages.length; i++) {
    await breathe2();
    if (m.id !== libraryJob) return;
    let r; try { r = render(d.pages[i].src); } catch { r = { svg: null }; }
    post({ t: 'libsvg', id: m.id, i, svg: r.svg });
  }
}
let libraryJob = 0;
const breathe2 = () => new Promise((r) => setTimeout(r, 0));

async function makePdf(m) { // m.files: [path, Uint8Array], already the right copies
  const ext = new Map(m.files.map(([p, b]) => [p, sniff(b) ?? p.split('.').pop().toLowerCase()]));
  const at = (p) => `/full/${[...ext.keys()].indexOf(p)}.${ext.get(p)}`;
  for (const [p, b] of m.files) compiler.map_shadow(at(p), withoutTraces(b)); // a shared PDF should not tell where and when a photo was taken
  const cuts = new Map((m.cuts ?? []).map(([key, w, h]) => [key, { src: at(key), w, h }]));
  const d = compose(m.text, { texts, images }, { path: m.path, version: m.version, format: m.format, cuts, imgPath: at });
  compiler.add_source('/export.typ', m.what === 'handout' ? d.handoutDoc() : m.what === 'pocket' ? d.pocketDoc() : d.slidesDoc());
  const world = compiler.snapshot('/', '/export.typ', undefined);
  const out = world.get_artifact(1, 2);
  world.free();
  if (!out.result) throw new Error((out.diagnostics ?? []).join('\n'));
  post({ t: 'pdf', id: m.id, data: out.result }, [out.result.buffer]);
}
function sniff(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'png'; if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'; if (b[0] === 0x47 && b[1] === 0x49) return 'gif';
  if (b[0] === 0x52 && b[8] === 0x57) return 'webp'; return null;
}

self.onmessage = async ({ data: m }) => {
  if (m.t === 'view') { want = { ...want, ...m }; return; }
  if (m.t === 'compose') { want = { seq: m.seq, focus: m.focus ?? want.focus, visible: m.visible ?? want.visible }; }
  await ready;
  if (!compiler) return;
  if (m.t === 'files') {
    if (m.clear) { texts.clear(); images.clear(); }
    for (const p of m.gone ?? []) { texts.delete(p); images.delete(p); }
    for (const [p, s] of m.texts ?? []) texts.set(p, s);
    for (const [p, d] of m.images ?? []) { images.set(p, d); stub(p, d); }
  } else if (m.t === 'compose') {
    if (m.seq < want.seq) return; // a newer text is already waiting
    try { await run(m); } catch (e) { post({ t: 'failed', seq: m.seq, text: String(e?.message ?? e), stack: e?.stack }); }
  } else if (m.t === 'library') {
    libraryJob = m.id;
    try { await library(m); } catch (e) { post({ t: 'library', id: m.id, path: m.path, pages: [], needs: [], imgIds: [], error: String(e?.message ?? e) }); }
  } else if (m.t === 'export') {
    try { await makePdf(m); } catch (e) { post({ t: 'pdf', id: m.id, error: String(e?.message ?? e) }); }
  }
};
