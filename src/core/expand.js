// Raw slides -> the pages that are drawn: repeats, builds, reveals, includes, versions, numbers.
import { parseDeck, slug } from './parse.js';

const clone = (x) => structuredClone(x);
const isMeta = (k) => k === 'drop' || k === 'replace';

export function slideName(s) {
  if (s.name) return s.name;
  const h = s.items.find((i) => i.k === 'h' || i.k === 'section');
  return h ? slug(h.md) : '';
}

function applyBuild(base, step) {
  const out = clone(base);
  out.line = step.line; out.end = step.end; out.notes = step.notes;
  out.tags = step.tags ?? base.tags; out.name = step.name; out.extra = step.extra;
  out.problems = step.problems; out.skip = step.skip || base.skip; out.backup = step.backup;
  if (step.layout) out.layout = step.layout;
  out.bg = step.bg ?? base.bg; out.carry = step.carry; out.text = step.text ?? base.text; out.captions = step.captions ?? base.captions;
  for (const f of out.items) if (f.k === 'fig') { // a finished reveal stays finished
    if (f.step) f.panel = f.step.slice(-1);
    delete f.reveal; delete f.step;
  }
  for (const it of clone(step.items)) {
    if (it.k === 'drop') {
      const w = it.what.replace(/^the\s+/, '');
      const same = { marks: 'mark', mark: 'mark', text: 'text', heading: 'h', figure: 'fig', fig: 'fig', source: 'source', number: 'big', big: 'big', equation: 'eq', caption: 'caption', photos: 'photos', photo: 'photos', collage: 'photos', table: 'text', code: 'code' }[w];
      const before = out.items.length;
      if (w === 'last') out.items.pop();
      else if (same) out.items = out.items.filter((i) => i.k !== same);
      else if (['circle', 'arrow', 'box', 'label', 'dim'].includes(w)) out.items = out.items.filter((i) => !(i.k === 'mark' && i.mark === w));
      if (out.items.length === before) out.problems.push({ line: it.line, level: 'warn', text: `/drop ${it.what} removed nothing. Try marks, text, heading, fig, source or last.` });
      continue;
    }
    if (it.k === 'replace') {
      let hit = false;
      for (const i of out.items) for (const f of ['md', 'label', 'tex', 'text', 'caption'])
        if (typeof i[f] === 'string' && it.from && i[f].includes(it.from)) { i[f] = i[f].split(it.from).join(it.to); hit = true; }
      for (const i of out.items) for (const t of i.toks ?? []) if (it.from && t.q?.includes(it.from)) { t.q = t.q.split(it.from).join(it.to); hit = true; }
      if (!hit) out.problems.push({ line: it.line, level: 'warn', text: `"${it.from}" is not on the slide being changed` });
      continue;
    }
    const here = (i) => i.side2 === it.side2;
    let at = -1;
    if (it.k === 'h') at = out.items.findIndex((i) => i.k === 'h' && i.level === it.level && here(i));
    else if (['source', 'caption', 'title', 'section', 'side', 'photos'].includes(it.k)) at = out.items.findIndex((i) => i.k === it.k && here(i));
    else if (it.k === 'big') { const b = out.items.filter((i) => i.k === 'big' && here(i)); at = b.length === 1 ? out.items.indexOf(b[0]) : -1; }
    else if (it.k === 'fig') {
      at = out.items.findIndex((i) => i.k === 'fig' && here(i));
      if (at >= 0 && out.items[at].ref.toLowerCase() !== it.ref.toLowerCase())
        out.items = out.items.filter((i, n) => n === at || !(i.k === 'mark' && here(i)));
      at = out.items.findIndex((i) => i.k === 'fig' && here(i));
    } else if (it.k === 'mark' && it.mark === 'dim') at = out.items.findIndex((i) => i.k === 'mark' && i.mark === 'dim' && here(i));
    if (at >= 0) out.items[at] = it; else out.items.push(it);
  }
  return out;
}

/** Repeats, builds and includes. `load(name)` returns {text, path} of another talk, or null. */
export function resolveSlides(deck, load, path = '', trail = []) {
  const out = [];
  let prev = null;
  let run = null; // a background that goes on until another one says "from here"
  for (const s of deck.slides) { if (s.bg?.run) run = s.bg.normal ? null : s.bg; if (run && run !== s.bg) s.carry = run; }
  const find = (r) => out.findLast((s) => slideName(s) === slug(r));
  for (const raw of deck.slides) {
    let s = raw;
    if (raw.sep === 'again' || raw.sep === 'build') {
      let base = prev;
      if (raw.ref) {
        base = find(raw.ref) ?? null;
        if (!base) raw.problems.push({ line: raw.line, level: 'warn', text: `No earlier slide is called "${raw.ref}"` });
      }
      if (base) { s = applyBuild(base, raw); s.group = raw.sep === 'build' ? base.group : undefined; s.from = base.from; s.isBuild = raw.sep === 'build'; s.repeat = true; }
      else if (!raw.ref) raw.problems.push({ line: raw.line, level: 'warn', text: 'There is no slide before this one to repeat' });
    }
    const inc = s === raw && raw.items.find((i) => i.k === 'include');
    if (inc) {
      const [file, which] = inc.ref.split('#').map((x) => x.trim());
      const other = trail.length > 5 || trail.includes(file.toLowerCase()) ? null : load?.(file, path);
      const picked = [];
      if (other) {
        const d = parseDeck(other.text);
        const all = resolveSlides(d, load, other.path, [...trail, file.toLowerCase()]);
        const hits = which ? all.filter((x, n) => slideName(x) === slug(which) || String(n + 1) === which || (x.isBuild && picked.groups?.has(x.group)) || remember(x, which, picked)) : all;
        picked.push(...hits.map((x) => ({ ...x, from: x.from ?? { path: other.path, name: file, meta: d.meta, credits: d.credits } })));
      }
      if (!picked.length) {
        raw.problems.push({ line: inc.line, level: 'error', text: other ? `"${file}" has no slide called "${which}"` : `No talk called "${file}" in this folder` });
        out.push(prev = { ...raw, group: raw.line, items: [{ k: 'h', level: 2, md: `Missing: ${inc.ref}` }] });
        continue;
      }
      const own = raw.notes.some((n) => n.trim());
      picked.forEach((x, n) => out.push(prev = {
        ...x, line: raw.line, end: raw.end, group: `${raw.line}:${x.group}`, tags: raw.tags ?? null, backup: raw.backup, bg: raw.bg ?? x.bg ?? x.carry, carry: raw.carry, text: raw.text ?? x.text, captions: raw.captions ?? x.captions,
        notes: own ? (n === 0 ? raw.notes : []) : x.notes, problems: n ? [] : raw.problems, skip: raw.skip,
      }));
      continue;
    }
    s.group ??= raw.line;
    out.push(prev = s);
  }
  return out;
}
function remember(x, which, picked) { // keeps the build steps of an included slide together
  if (slideName(x) === slug(which)) { (picked.groups ??= new Set()).add(x.group); return true; }
  return false;
}

/** Figures with reveal/step become one page per panel. */
function reveal(s) {
  const f = s.items.find((i) => i.k === 'fig' && (i.reveal || i.step));
  if (!f) return [s];
  const mode = f.reveal ? 'reveal' : 'step';
  const names = f[mode].length ? f[mode] : null;
  return { f, mode, names };
}

export function buildPages(text, { path = '', load, panelsOf, version } = {}) {
  const deck = parseDeck(text);
  const all = resolveSlides(deck, load, path);
  const want = String(version ?? deck.meta.version ?? '').toLowerCase();
  const allTags = [...new Set(all.flatMap((s) => s.tags ?? []))].sort();
  const kept = all.filter((s) => !s.skip && (!want || !s.tags?.length || s.tags.includes(want)));

  const pages = [];
  for (const s of kept) {
    const r = reveal(s);
    if (Array.isArray(r)) { pages.push({ ...s, step: 0, steps: 1 }); continue; }
    const names = r.names ?? panelsOf?.(r.f.ref, s.from?.path ?? path) ?? [];
    if (!names.length) {
      s.problems.push({ line: r.f.line, level: 'warn', text: `${r.f.ref} has no panels set. Mark them in the Figures tab first.` });
      pages.push({ ...s, step: 0, steps: 1 }); continue;
    }
    names.forEach((_, n) => {
      const c = clone(s);
      const f = c.items.find((i) => i.k === 'fig' && i[r.mode]);
      if (r.mode === 'reveal') f.shown = { of: names, upto: n + 1 }; else f.panel = [names[n]];
      delete f.reveal; delete f.step;
      if (n < names.length - 1 && r.mode === 'reveal') c.items = c.items.filter((i) => i.k !== 'mark');
      pages.push({ ...c, step: n, steps: names.length, notes: n ? [] : s.notes, extra: n ? 0 : s.extra, problems: n ? [] : s.problems });
    });
  }

  // numbers: build steps and reveals share one; backup slides have none
  const countBuilds = deck.meta['count-builds'] === true;
  let n = 0, last = null;
  for (const p of pages) {
    if (p.backup) { p.n = null; continue; }
    if (countBuilds || p.group !== last) n++;
    last = p.group; p.n = n;
  }
  const main = pages.filter((p) => !p.backup);
  main.forEach((p, i) => { p.progress = main.length > 1 ? i / (main.length - 1) : 1; });
  let sec = 0;
  const sections = [];
  const seen = new Set();
  for (const p of pages) {
    const it = p.items.find((i) => i.k === 'section');
    if (it && !p.backup && !seen.has(p.group)) { seen.add(p.group); sections.push({ md: it.md, n: p.n }); sec++; }
    p.section = sec;
  }
  const problems = [...deck.problems, ...new Set(all.flatMap((s) => s.problems))];
  return { deck, pages, total: n, sections, tags: allTags, version: want, problems };
}

// ---- time ---------------------------------------------------------------

export function wordCount(lines) {
  return lines.join(' ').replace(/\[@[^\]]*\]/g, ' ').replace(/[#*_`>$|]/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
/** Seconds for one page: notes at speaking speed, a breath per new page, plus /time. */
export function pageSeconds(p, wpm = 130) {
  const w = wordCount(p.notes);
  return Math.round((w / wpm) * 60) + (w ? 2 : p.repeat || p.step ? 2 : 8) + (p.extra ?? 0);
}
