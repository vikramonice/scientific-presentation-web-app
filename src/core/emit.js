// Pages -> Typst source. One short document per slide for the preview, one long one for export.
import * as yaml from 'js-yaml';
import qrcode from 'qrcode-generator';
import { buildPages, pageSeconds } from './expand.js';
import { inline, block, math, str } from './inline.js';
import { parseBib, shortCite, footCite, fullCite } from './bib.js';
import { talkTheme, backgroundLook, contrast } from './themes.js';
import { arrange } from './collage.js';
import { findFigure, figureView, parseFigures, join, dirname, basename, stem } from './figures.js';
import { parseDeck, photoList, TINTS, slug } from './parse.js';

const REFS_PER_PAGE = 7;
const lit = (v) => {
  if (v === null || v === undefined) return 'none';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'string') return /^#[0-9a-f]{6}$/i.test(v) ? `rgb("${v}")` : str(v);
  if (Array.isArray(v)) return v.length ? `(${v.map(lit).join(', ')},)` : '()';
  if (v.raw !== undefined) return v.raw;
  const e = Object.entries(v);
  return e.length ? `(${e.map(([k, x]) => `${/^[a-z][\w-]*$/i.test(k) ? k : str(k)}: ${lit(x)}`).join(', ')})` : '(:)';
};
const raw = (s) => ({ raw: s });
const content = (s) => raw(`[${s}]`);
const plain = (md) => md.replace(/\[@[^\]]*\]/g, '').replace(/[*_`=$]/g, '').trim();

/**
 * files: { texts: Map(path -> string), images: Map(path -> {w,h}) }
 * Returns pages with `src` (Typst), plus everything the interface shows.
 */
export function compose(text, files, { path = '', version, imgPath = (p) => p } = {}) {
  const { texts, images } = files;
  const cache = new Map();
  const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const near = (dir, name) => { // files called `name` from the top folder down to the talk, nearest last
    const parts = dir ? dir.split('/') : [], out = [];
    for (let i = 0; i <= parts.length; i++) { const p = join(parts.slice(0, i).join('/'), name); if (texts.has(p)) out.push(p); }
    return out;
  };
  const fileProblems = [];
  const defsFor = (dir) => memo(`defs:${dir}`, () => {
    const all = new Map();
    for (const p of near(dir, 'figures.yml')) { const d = parseFigures(texts.get(p)); if (d.error) fileProblems.push({ line: 0, level: 'error', text: `${p} could not be read: ${d.error}` }); d.forEach((v, k) => all.set(k, v)); }
    return all;
  });
  const bibFor = (dir, meta) => memo(`bib:${dir}:${meta?.bibliography ?? ''}`, () => {
    const named = [meta?.bibliography ?? []].flat().map((b) => join(dir, String(b)));
    for (const n of named) if (!texts.has(n)) fileProblems.push({ line: 0, level: 'warn', text: `Bibliography "${n}" was not found` });
    const use = named.filter((n) => texts.has(n));
    const list = use.length ? use : [...texts.keys()].filter((p) => p.endsWith('.bib') && (dirname(p) === dir || dirname(p) === '' || dir.startsWith(dirname(p))));
    const out = new Map();
    for (const p of list) parseBib(texts.get(p)).forEach((v, k) => out.set(k, v));
    return out;
  });
  const load = (name, from) => {
    const low = name.toLowerCase().replace(/\.md$/, '');
    const md = [...texts.keys()].filter((p) => p.endsWith('.md'));
    const p = md.find((q) => q.toLowerCase() === join(dirname(from), low + '.md').toLowerCase()) ?? md.find((q) => stem(q).toLowerCase() === low) ?? md.find((q) => q.toLowerCase() === low + '.md');
    return p ? { path: p, text: texts.get(p) } : null;
  };
  const needs = new Set(); // figures whose size has not been read yet
  const fig = (ref, from) => { const dir = dirname(from), f = findFigure(ref, dir, images, defsFor(dir)); if (f?.unsized) needs.add(f.path); return f; };
  const dirOf = (p) => dirname(p.from?.path ?? path);

  const first = parseDeck(text);
  const keysIn = (items) => items.flatMap((i) => [i.md, i.label, i.caption, ...(i.toks ?? []).map((t) => t.q)].filter(Boolean).flatMap((s) => [...s.matchAll(/(?<![\w.])@([\w:.+/-]*\w)/g)].map((m) => m[1])));
  const cited = new Map();
  const R = buildPages(text, {
    path, load, version, panelsOf: (ref, from) => Object.keys(fig(ref, from)?.panels ?? {}),
  });
  const { pages, deck } = R;
  const meta = deck.meta;
  for (const p of pages) { const bib = bibFor(dirOf(p), p.from?.meta ?? meta); for (const k of keysIn(p.items)) if (bib.has(k)) cited.set(k, bib.get(k)); }

  // the references slide grows to as many pages as it needs
  const refs = [...cited.values()].sort((a, b) => (a.authors[0]?.last ?? a.key).localeCompare(b.authors[0]?.last ?? b.key) || a.year.localeCompare(b.year));
  for (let i = 0; i < pages.length; i++) {
    if (!pages[i].items.some((x) => x.k === 'references') || pages[i].refs) continue;
    const parts = Math.max(1, Math.ceil(refs.length / REFS_PER_PAGE));
    const made = Array.from({ length: parts }, (_, n) => ({ ...pages[i], refs: refs.slice(n * REFS_PER_PAGE, (n + 1) * REFS_PER_PAGE), step: n, steps: parts, notes: n ? [] : pages[i].notes, extra: n ? 0 : pages[i].extra }));
    pages.splice(i, 1, ...made); i += parts - 1;
  }

  const inst = institute(meta, texts, path, near);
  const { theme, back: backAll } = talkTheme(meta, inst);
  if (!theme.known) fileProblems.push({ line: 0, level: 'warn', text: `There is no template called "${meta.template}". Use quiet, editorial, field, plain or poster.` });
  const logoList = [meta.logo ?? inst?.logo ?? []].flat(), logoDark = [meta['logo-dark'] ?? inst?.['logo-dark'] ?? []].flat();
  const logosFor = (mode) => memo(`logos:${mode}`, () => (mode === 'dark' && logoDark.length ? logoDark : logoList).flatMap((l) => {
    const f = findFigure(String(l), inst?.dir ?? dirname(path), images, new Map());
    if (f?.unsized) needs.add(f.path);
    if (!f) { fileProblems.push({ line: 0, level: 'warn', text: `Logo "${l}" was not found` }); return []; }
    return [{ src: imgPath(f.path), iw: f.w, ih: f.h, path: f.path }];
  }));
  const bare = (list) => list.map(({ path: _, ...l }) => l), logos = [...logosFor(theme.mode)];
  const wide = String(meta.aspect ?? '16:9') !== '4:3';
  const size = { w: wide ? 960 : 720, h: 540 };
  const { label, known, ...tt } = theme;
  const T = lit({ ...tt, ...size, logos: bare(logos), 'logo-every': meta['logo-every'] === true, lang: String(meta.lang ?? 'en') });
  const prelude = `#import "/lib.typ": *\n#let t = ${T}\n`;
  const mathLang = String(meta.math ?? 'latex').toLowerCase() === 'typst' ? 'typst' : 'latex';
  const numbers = String(meta.numbers ?? 'total').toLowerCase();

  for (const p of pages) emitPage(p);

  function emitPage(p) {
    const own = [];
    const from = p.from?.path ?? path;
    const bib = bibFor(dirname(from), p.from?.meta ?? meta);
    const problem = (t, line = p.line) => { if (!own.some((o) => o.text === t)) own.push({ line, level: 'warn', text: t }); };
    const nums = new Map(); let citeErr = false;
    const cite = (k, narrative) => {
      const e = bib.get(k);
      if (!e) { problem(`Citation @${k} is not in the bibliography`); citeErr = true; return `#miss(${str('@' + k)});`; }
      if (narrative) return `#str(${str(shortCite(e))});`;
      if (!nums.has(k)) nums.set(k, nums.size + 1);
      return `#super[${nums.get(k)}];`;
    };
    const cx = { cite, problem, mathLang };
    const I = (md) => content(inline(md, cx));
    const credits = [];
    const imgs = [];
    const texts4check = [];

    const drawFig = (it, f, marks, cap) => {
      const v = figureView(it, f, marks, (t) => problem(t, it.line));
      const fc = (p.from?.credits ?? deck.credits), cr = fc[it.ref.toLowerCase()] ?? fc[f.name.toLowerCase()] ?? f.credit;
      if (cr && !credits.some((c) => c.md === cr)) credits.push({ md: cr, word: it.photo ? `Photo${it.nth ? ` ${it.nth}` : ''}` : 'Figure' });
      imgs.push({ path: f.path, ref: it.ref, w: f.w, h: f.h, credit: !!cr, line: it.line, photo: !!it.photo, behind: !!it.behind });
      return {
        k: 'fig', src: imgPath(f.path), id: imgs.length - 1, iw: f.w, ih: f.h, v: box(v.view), inset: v.inset && box(v.inset), hide: v.hide.map(box), fade: v.fade.map(box), keep: v.keep.map(box),
        marks: v.marks.map((m) => ({ m: m.mark, p: m.pts.map((q) => [q.x, q.y]), r: m.r, w: m.w, h: m.h, text: m.text ? I(m.text) : null, c: m.color && m.color !== 'accent' ? m.color : null })),
        side: it.side ?? null, width: it.width ?? null, cap: cap ? I(cap) : null, focus: it.focus ? [it.focus.x, it.focus.y] : it.photo ? [50, 42] : null,
      };
    };
    // One photo is a figure that fills the slide, so marks, builds and credits work on it. Several become a collage.
    p.items = p.items.flatMap((i) => {
      if (i.k !== 'photos') return [i];
      const { list, caption } = photoList(i, (q) => !!fig(q, from));
      if (i.side2) return list.map((x) => ({ k: 'fig', ref: x.ref, marks: [], caption: x.caption ?? caption, line: i.line, side2: i.side2, photo: true }));
      if (list.length > 1) return [{ ...i, list, caption }];
      return [{ k: 'fig', ref: list[0].ref, marks: [], focus: list[0].at, caption, line: i.line, photo: true, full: true, half: i.side, at: i.at, whole: i.whole }];
    });
    const parts = (items) => {
      const out = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.k === 'text') { out.push({ k: 'text', body: content(block(it.md, cx)) }); texts4check.push(it.md); }
        else if (it.k === 'eq') {
          let body;
          try { body = `$ ${math(it.tex, mathLang)} $`; } catch (e) { problem(`Equation not understood: ${e.message}`, it.line); body = `#raw(${str(it.tex)}, block: true)`; }
          out.push({ k: 'eq', body: content(body) });
        } else if (it.k === 'code') out.push({ k: 'code', body: content(`#raw(${str(it.text)}, block: true, lang: ${it.lang ? str(it.lang) : 'none'})`) });
        else if (it.k === 'big') { out.push({ k: 'big', body: I(it.md), label: it.label ? I(it.label) : null }); texts4check.push(it.md, it.label); }
        else if (it.k === 'qr') out.push(qr(it, problem));
        else if (it.k === 'fig') {
          const f = fig(it.ref, from);
          if (!f) { problem(`Figure "${it.ref}" was not found in this folder`, it.line); out.push({ k: 'missing', name: it.ref }); continue; }
          const marks = []; let cap = it.caption;
          for (let j = i + 1; j < items.length && items[j].k !== 'fig'; j++) { if (items[j].k === 'mark') marks.push(items[j]); if (items[j].k === 'caption') cap = items[j].md; }
          out.push(drawFig(it, f, marks, cap));
        }
      }
      return out;
    };

    const get = (k) => p.items.find((i) => i.k === k);
    const heads = p.items.filter((i) => i.k === 'h' && !i.side2);
    texts4check.push(...heads.map((h) => h.md));
    let vis = p.items.filter((i) => !i.side2 && !['h', 'source', 'side', 'drop', 'replace', 'include'].includes(i.k));
    const a = { kind: 'content' };

    // background: this slide's own, else one that runs on from an earlier slide, else the talk's
    let bg = p.bg ?? p.carry ?? backAll; if (bg?.normal) bg = null;
    const opening = get('title') || get('section');
    let photos = vis.find((i) => i.k === 'photos' || (i.k === 'fig' && (i.full || i.half || p.layout === 'full')));
    if (opening && photos && !photos.half && !photos.side) { // a title never competes with a photo: one goes behind it, several beside it
      if (photos.k === 'fig') { bg = { mode: 'dark', ...bg, photo: photos.ref, at: photos.focus, line: photos.line }; vis = vis.filter((i) => i !== photos); photos = null; } else photos.side = 'right';
    }
    if (bg) {
      const bf = bg.photo ? fig(bg.photo, from) : null;
      if (bg.photo && !bf) problem(`Background "${bg.photo}" is not a photo in this folder, nor a colour. Colours: ${TINTS.join(', ')}, dark, light, accent, or like #0a2540`, bg.line ?? p.line);
      else {
        const { veil, ...look } = backgroundLook(meta, inst, theme, bg, vis.some((i) => ['text', 'eq', 'code'].includes(i.k)));
        if (look.mode !== theme.mode && logoDark.length) { const l = logosFor(look.mode); look.logos = bare(l); for (const x of l) if (!logos.some((y) => y.path === x.path)) logos.push(x); }
        a.look = { ...look, solid: [] };
        if (bf) a.back = { fig: drawFig({ ref: bg.photo, focus: bg.at, photo: true, behind: true, line: bg.line ?? p.line }, bf, [], null), veil };
      }
    }
    // photos that run to the edges, over the whole slide or one half of it
    if (photos) {
      const end = vis.indexOf(photos), rest = vis.filter((i, n) => i !== photos && !(n > end && ['caption', 'mark'].includes(i.k))), side = photos.half ?? photos.side ?? null;
      const cap = vis.findLast((i, n) => n > end && i.k === 'caption')?.md ?? photos.caption;
      const list = photos.k === 'fig' ? [{ ...photos, caption: null }] : photos.list.map((x, n) => ({ nth: n + 1, k: 'fig', ref: x.ref, marks: [], focus: x.at, caption: x.caption, line: photos.line, photo: true }));
      const figs = list.flatMap((it) => {
        const f = fig(it.ref, from); if (!f) { problem(`Photo "${it.ref}" was not found in this folder`, it.line); return []; }
        return [drawFig(it, f, photos.k === 'fig' ? vis.filter((i, n) => n > end && i.k === 'mark') : [], it.caption)];
      });
      if (figs.length) {
        const area = (size.w * (side ? 0.5 : 1)) / size.h, shape = (f) => (f.v[2] * f.iw) / (f.v[3] * f.ih);
        if (figs.length === 1 && !photos.whole && !photos.focus) { const s = shape(figs[0]) / area, seen = Math.min(s, 1 / s); if (seen < 0.5) problem(`Only ${Math.round(seen * 100)}% of ${photos.ref ?? figs[0].src} fits here. ${side || s > 1 ? 'Add "whole" to show all of it.' : 'Add "right" to put it beside the text, or "whole" to show all of it.'}`, photos.line); }
        a.plate = { figs, cells: arrange(figs.map(shape), area), side, cap: cap ? I(cap) : null, top: photos.at === 'top', photo: photos.k === 'photos' || !!photos.photo, whole: !!photos.whole };
        if (!side && rest.length) problem('Other content does not fit beside photos that fill the slide. Add "left" or "right" to /photos.', photos.line);
        vis = rest;
      } else { vis = vis.filter((i) => i !== photos); vis.push({ k: 'fig', ref: photos.ref ?? list[0].ref, marks: [], line: photos.line }); }
    }
    const full = a.plate && !a.plate.side;
    if (get('title')) {
      a.kind = 'title';
      const m = (k) => (meta[k] ? I([meta[k]].flat().join(k === 'author' ? ', ' : ' ')) : null);
      Object.assign(a, { head: heads[0] ? I(heads[0].md) : get('title').md ? I(get('title').md) : m('title') ?? content('Untitled'), sub: heads[1] ? I(heads[1].md) : m('subtitle'), who: m('author'), inst: inst?.name ? I(inst.name) : m('institute'), event: m('event'), date: m('date') });
      a.parts = parts(vis.filter((i) => i.k !== 'title'));
    } else if (get('section')) Object.assign(a, { kind: 'section', head: I(get('section').md), no: p.section, all: R.sections.map((s) => I(s.md)) });
    else if (get('outline')) {
      const list = R.sections.length ? R.sections : headings(pages);
      if (!list.length) problem('The outline is empty. Add /section slides, or headings.');
      Object.assign(a, { kind: 'outline', head: I(heads[0]?.md ?? (get('outline').md || 'Outline')), all: list.map((s) => ({ md: I(s.md), n: s.n })), no: R.sections.length ? p.section : 0 });
    } else if (get('references')) {
      if (!refs.length) problem('No citations yet, so the references slide is empty');
      Object.assign(a, { kind: 'references', head: I(heads[0]?.md ?? (get('references').md || 'References')), all: (p.refs ?? []).map((e) => content(inline(fullCite(e), cx))) });
    } else {
      if (heads[0]) a.head = I(heads[0].md);
      if (heads[1]) a.sub = I(heads[1].md);
      a.level = heads[0]?.level ?? 2;
      if (p.items.some((i) => i.k === 'side')) {
        a.kind = 'compare';
        for (const s of ['left', 'right']) {
          const its = p.items.filter((i) => i.side2 === s);
          const t = its.find((i) => i.k === 'side');
          a[s] = { head: t?.md ? I(t.md) : its.find((i) => i.k === 'h') ? I(its.find((i) => i.k === 'h').md) : null, parts: parts(its) };
        }
        a.parts = parts(vis);
      } else {
        a.parts = parts(vis);
        if (full) a.kind = 'full';
        else if (!a.parts.length) a.kind = 'statement';
        else if (a.parts.every((x) => x.k === 'big')) a.kind = 'big';
      }
      if (p.layout === 'full' && !full) problem('/layout full needs a figure or a photo.'); else if (['statement', 'content', 'full', 'big'].includes(p.layout)) a.kind = p.layout; else if (p.layout) problem(`"${p.layout}" is not a layout. Use statement, content, full or big.`);
    }
    const foot = [...nums].map(([k, n]) => content(`#super[${n}] #str(${str(footCite(bib.get(k)))})`));
    const src = get('source');
    if (src) foot.push(content('Source: ' + inline(src.md, cx)));
    for (const c of credits) foot.push(content(`${c.word}: ` + inline(c.md, { ...cx, cite: (k) => (bib.get(k) ? `#str(${str(shortCite(bib.get(k)))});` : cite(k, true)) })));
    a.foot = foot;
    a.n = numbers === 'off' || numbers === 'none' || numbers === 'false' || p.n === null ? null : numbers === 'plain' ? String(p.n) : `${p.n} / ${R.total}`;
    a.progress = meta.progress === true && !p.backup ? Math.round(p.progress * 1000) / 1000 : null;
    p.args = Object.entries(a).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${lit(v)}`).join(', ');
    p.src = `${prelude}#show: setup.with(t)\n#slide-page(t, ${p.args})\n`;
    p.kind = a.kind; p.imgs = imgs; p.own = own; p.hasSource = !!src || nums.size > 0 || credits.length > 0; p.citeErr = citeErr;
    p.words = texts4check.filter(Boolean).join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    p.seconds = pageSeconds(p, +meta.wpm || 130);
    const h = heads[0]?.md ?? get('section')?.md ?? (get('title') ? String(meta.title ?? 'Title') : get('outline') ? 'Outline' : get('references') ? 'References' : p.items.find((i) => i.k === 'big')?.md ?? p.items.find((i) => i.k === 'fig')?.ref ?? '');
    p.title = plain(h);
  }

  const notesCx = { mathLang, cite: (k, nar) => { const e = cited.get(k) ?? bibFor(dirname(path), meta).get(k); return e ? `#str(${str(nar ? shortCite(e) : `(${shortCite(e, true)})`)});` : escMiss(k); } };
  const escMiss = (k) => `#miss(${str('@' + k)});`;
  const slidesDoc = () => `${prelude}#show: setup.with(t)\n#set document(title: ${str(plain(String(meta.title ?? stem(path))))}, author: ${lit([meta.author ?? []].flat().map(String))})\n` + pages.map((p) => `#slide-page(t, ${p.args})`).join('\n');
  const handoutDoc = () => {
    // reveals and builds collapse to their last step, with all their notes together
    const groups = [];
    for (const p of pages) { const g = groups.at(-1); if (g && g.key === p.group) { g.p = p; g.notes.push(...p.notes, ''); } else groups.push({ key: p.group, p, notes: [...p.notes, ''] }); }
    const note = (ls) => ls.join('\n').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => `#par[${inline(x.replace(/\n/g, ' '), notesCx)}]`).join('\n');
    return `${prelude}#show: handout-setup.with(t, title: ${str(plain(String(meta.title ?? stem(path))))}, who: ${str(plain([meta.author ?? ''].flat().join(', ')))})\n`
      + groups.map((g) => `#handout-item(t, (${g.p.args}), [${note(g.notes)}])`).join('\n');
  };
  const minutes = +meta.minutes || null;
  const seconds = pages.filter((p) => !p.backup).reduce((s, p) => s + p.seconds, 0);
  const problems = [...R.problems, ...fileProblems, ...pages.flatMap((p) => p.own)];
  return { meta, theme, inst, size, pages, total: R.total, sections: R.sections, tags: R.tags, version: R.version, problems, seconds, minutes, refs, slidesDoc, handoutDoc, logos, needs: [...needs], bib: bibFor(dirname(path), meta) };
}

const box = (r) => [r.x, r.y, r.w, r.h];
function headings(pages) {
  const seen = new Set(), out = [];
  for (const p of pages) { const h = p.items.find((i) => i.k === 'h'); if (h && !p.backup && p.items.length > 1 && !p.items.some((i) => ['title', 'outline', 'references'].includes(i.k)) && !seen.has(h.md)) { seen.add(h.md); out.push({ md: h.md, n: p.n }); } }
  return out.slice(0, 10);
}
function institute(meta, texts, path, near) {
  if (!meta.institute) return null;
  for (const p of near(dirname(path), 'institutes.yml').reverse()) {
    try {
      const y = yaml.load(texts.get(p), { schema: yaml.CORE_SCHEMA }) ?? {};
      const k = Object.keys(y).find((x) => slug(x) === slug(meta.institute));
      if (k) return { name: k, ...y[k], dir: dirname(p) };
    } catch { /* reported as a plain name below */ }
  }
  return { name: String(meta.institute) };
}
function qr(it, problem) {
  let d = it.data.trim();
  if (/^10\.\d{4,}\//.test(d)) d = 'https://doi.org/' + d; else if (/^doi:/i.test(d)) d = 'https://doi.org/' + d.slice(4).trim();
  else if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(d)) d = 'https://' + d;
  const q = qrcode(0, 'M');
  try { q.addData(d); q.make(); } catch { problem('This link is too long for a QR code', it.line); return { k: 'text', body: content(inline(d, { cite: () => '' })) }; }
  const n = q.getModuleCount(), rows = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (q.isDark(y, x) ? '1' : '0')).join(''));
  return { k: 'qr', rows, url: d, label: content(inline(it.label || d.replace(/^https?:\/\//, ''), { cite: () => '', mathLang: 'latex' })) };
}
export { contrast, basename };
