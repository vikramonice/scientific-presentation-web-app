// Markdown text -> front matter + raw slides. Pure functions, no DOM.
import * as yaml from 'js-yaml';

const SEP = /^-{3,}[ \t]*(again|build|backup)?[ \t]*(?:#?([\w-]+))?[ \t]*$/i;
const COLORS = ['accent', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'black'];

export const DIRECTIVES = {
  title: 'Title slide, filled from the settings at the top of the file',
  section: 'Section divider: /section Results',
  fig: 'Figure: /fig Fig2 panel b, or reveal a b c, or zoom 60,50 30x30',
  photos: 'Photos that fill the slide: /photos camp "Our camp", or several for a collage',
  background: 'Background of this slide: /background ice, or a photo, or add "from here"',
  caption: 'Caption of the figure or photos',
  text: 'Background behind the words: /text dark, light or none',
  captions: 'Background behind the captions: /captions dark, light or none',
  circle: 'Circle on the figure: /circle 62,70 6 "614 m"',
  arrow: 'Arrow on the figure: /arrow 40,30 > 62,70 "deepest point"',
  box: 'Box on the figure: /box 50,50 20x10',
  label: 'Text on the figure: /label 50,20 "ice base"',
  dim: 'Fade part of the figure: /dim except b',
  big: 'Big number: /big 614 m | deepest seafloor on line T',
  left: 'Left side of a comparison: /left Model',
  right: 'Right side of a comparison: /right Seismic',
  source: 'Source footnote for this slide',
  credit: 'Credit for a figure, shown wherever it is used: /credit Fig2 Name (2026)',
  qr: 'QR code to a DOI or link: /qr 10.5194/tc-15-1',
  outline: 'Outline slide, built from the sections',
  references: 'References slide, built from the citations',
  include: 'Slides from another talk: /include OtherTalk#slide-name',
  tags: 'Versions this slide belongs to: /tags long',
  name: 'Name this slide, so it can be repeated or included',
  time: 'Extra time on this slide: /time 30s',
  layout: 'Override the automatic layout: /layout statement',
  drop: 'In a build step, remove something: /drop marks',
  replace: 'In a build step, change words: /replace "old" "new"',
  skip: 'Leave this slide out',
};

export const isCommand = (w) => Object.hasOwn(DIRECTIVES, w.toLowerCase()) || w.toLowerCase() === 'photo';

export function slug(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function parseFrontMatter(lines) {
  if (!/^---\s*$/.test(lines[0] ?? '')) return { meta: {}, start: 0, problems: [] };
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (/^(---|\.\.\.)\s*$/.test(lines[i])) { end = i; break; }
  if (end < 0) return { meta: {}, start: 0, problems: [] };
  const src = lines.slice(1, end).join('\n');
  // A deck may simply open with a slide separator; only "key:" lines make it front matter.
  if (src.trim() && !/^[\w-]+\s*:/m.test(src)) return { meta: {}, start: 0, problems: [] };
  try {
    const meta = yaml.load(src, { schema: yaml.CORE_SCHEMA }) ?? {};
    if (typeof meta !== 'object' || Array.isArray(meta)) throw new Error('expected "key: value" lines');
    return { meta, start: end + 1, problems: [] };
  } catch (e) {
    return { meta: {}, start: end + 1, problems: [{ line: 0, level: 'error', text: `Settings at the top could not be read: ${e.reason || e.message}` }] };
  }
}

// ---- one-line arguments -------------------------------------------------

export function tokens(s) {
  const out = [];
  const re = /"([^"]*)"|\u201c([^\u201d]*)\u201d|(\S+)/g;
  let m;
  while ((m = re.exec(s))) out.push(m[3] !== undefined ? { t: m[3] } : { q: m[1] ?? m[2] });
  return out;
}
const PT = /^(?:([a-z]\w*):)?(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/i;
const SIZE = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i;
const pt = (t) => { const m = PT.exec(t ?? ''); return m && { panel: m[1]?.toLowerCase(), x: +m[2], y: +m[3] }; };
const size = (t) => { const m = SIZE.exec(t ?? ''); return m && { w: +m[1], h: +m[2] }; };

export function parseRect(s) { // "x,y wxh", top-left corner
  const [a, b] = String(s).trim().split(/\s+/);
  const p = pt(a), z = size(b);
  return p && z ? { x: p.x, y: p.y, w: z.w, h: z.h } : null;
}

export function parseFig(arg) {
  const tk = tokens(arg);
  const f = { k: 'fig', ref: tk[0]?.t ?? tk[0]?.q ?? '', marks: [] };
  const bad = [];
  const names = (i) => { const r = []; while (tk[i + 1]?.t && /^[a-z]\d?(,[a-z]\d?)*,?$/i.test(tk[i + 1].t)) r.push(...tk[++i].t.toLowerCase().split(',').filter(Boolean)); return [r, i]; };
  for (let i = 1; i < tk.length; i++) {
    if (tk[i].q !== undefined) { f.caption = tk[i].q; continue; }
    const w = tk[i].t.toLowerCase();
    if (w === 'panel' || w === 'panels') [f.panel, i] = names(i);
    else if (w === 'reveal') { [f.reveal, i] = names(i); }
    else if (w === 'step' || w === 'steps') { [f.step, i] = names(i); }
    else if (w === 'zoom' || w === 'inset') {
      const p = pt(tk[i + 1]?.t);
      if (!p) { bad.push(`${w} needs a centre, like "${w} 60,50 30x30"`); continue; }
      i++;
      let z = size(tk[i + 1]?.t);
      const times = /^(\d+(?:\.\d+)?)x$/i.exec(tk[i + 1]?.t ?? '');
      if (z) i++; else if (times) { z = { w: 100 / +times[1], h: 100 / +times[1] }; i++; } else z = { w: 33, h: 33 };
      f[w] = { ...p, ...z };
    } else if (w === 'crop') {
      const p = pt(tk[i + 1]?.t), z = size(tk[i + 2]?.t);
      if (p && z) { f.crop = { x: p.x, y: p.y, w: z.w, h: z.h }; i += 2; } else bad.push('crop needs a corner and a size, like "crop 0,0 50x50"');
    } else if (w === 'left' || w === 'right' || w === 'top' || w === 'bottom') f.side = w;
    else if (w === 'full') f.full = true;
    else if (w === 'whole') f.whole = true;
    else if (w === 'width') { const m = /^(\d+)%?$/.exec(tk[++i]?.t ?? ''); if (m) f.width = Math.min(100, +m[1]); else bad.push('width needs a percentage, like "width 60%"'); }
    else bad.push(`"${tk[i].t}" is not a figure option`);
  }
  if (!f.ref) bad.push('which figure? Write its name, like /fig Fig2');
  return { item: f, bad };
}

const cropAt = (tk, i) => { const p = pt(tk[i + 1]?.t), z = size(tk[i + 2]?.t); return p && z ? { x: p.x, y: p.y, w: z.w, h: z.h } : null; };
const cropText = (r) => (r ? ` crop ${r.x},${r.y} ${r.w}x${r.h}` : '');
const quoted = (s) => (/\s/.test(s) ? `"${s}"` : s);
/** The same command line with another crop, or none. `n` counts the words of /photos, see photoList. */
export function withCrop(line, n, r) {
  const m = /^\/(\w+)\s*(.*?)\s*$/.exec(line); if (!m) return line;
  const what = m[1].toLowerCase();
  if (what === 'background') return `/background ${backgroundText({ ...parseBackground(m[2]), crop: r, at: null })}`;
  if (what !== 'photos' && what !== 'photo') return line.trimEnd().replace(/\s+crop\s+\S+\s+\S+/i, '') + cropText(r);
  const p = parsePhotos(m[2]); Object.assign(p.toks[n], { crop: r, at: null });
  return `/${what} ` + p.toks.map((k) => (k.q !== undefined ? `"${k.q}"` : k.t) + (k.at ? ` ${k.at.x},${k.at.y}` : '') + cropText(k.crop)).join(' ') + (p.side ? ` ${p.side}` : '') + (p.at ? ` ${p.at}` : '') + (p.whole ? ' whole' : '');
}
export const backgroundText = (b) => [b.mode, b.tint, b.accent && 'accent', b.color, b.photo && (parseBackground(quoted(b.photo)).photo === b.photo && !/\s/.test(b.photo) ? b.photo : `"${b.photo}"`), b.crop && cropText(b.crop).trim(), b.at && `${b.at.x},${b.at.y}`, b.shade !== undefined && `${Math.round(b.shade * 100)}%`, b.normal && 'normal', b.run && 'from here'].filter(Boolean).join(' ');

/** Photos by name. A text in quotes is the caption of the photo before it, or of all when there is only one. */
export function parsePhotos(arg) {
  const p = { k: 'photos', toks: [] };
  const tk = tokens(arg);
  for (let i = 0; i < tk.length; i++) {
    const { t, q } = tk[i];
    if (q !== undefined) { p.toks.push({ q }); continue; }
    const low = t.toLowerCase(), at = pt(t);
    if (low === 'left' || low === 'right') p.side = low;
    else if (low === 'top' || low === 'bottom') p.at = low;
    else if (low === 'whole') p.whole = true;
    else if (low === 'crop' && p.toks.length && cropAt(tk, i)) { p.toks.at(-1).crop = cropAt(tk, i); i += 2; }
    else if (at && p.toks.length) p.toks.at(-1).at = { x: at.x, y: at.y };
    else p.toks.push({ t: t.replace(/,$/, '') });
  }
  return p;
}
/** `has(name)` tells file names in quotes from captions. */
export function photoList(p, has) {
  const list = []; let said = 0;
  for (const [n, k] of p.toks.entries()) {
    if (k.t !== undefined || !list.length || has(k.q)) list.push({ ref: k.t ?? k.q, at: k.at ?? undefined, crop: k.crop ?? undefined, n });
    else { list.at(-1).caption = k.q; if (k.at) list.at(-1).at = k.at; said++; }
  }
  const last = list.at(-1); let caption;
  if (said === 1 && last.caption) { caption = last.caption; delete last.caption; }
  return { list, caption };
}

export const TINTS = ['ice', 'moss', 'sand', 'clay', 'plum', 'slate'];
const ALSO = { blue: 'ice', green: 'moss', yellow: 'sand', beige: 'sand', brown: 'sand', red: 'clay', orange: 'clay', pink: 'clay', purple: 'plum', violet: 'plum', grey: 'slate', gray: 'slate' };
/** "dark ice from here", "#0a2540", "camp light", "normal" -> what to draw behind a slide */
export function parseBackground(arg) {
  const b = {}, s = String(arg ?? '').replace(/\bfrom here( on)?\b/i, () => { b.run = true; return ''; });
  const tk = tokens(s);
  for (let i = 0; i < tk.length; i++) {
    const { t, q } = tk[i];
    if (q !== undefined) { b.photo = q; continue; }
    const low = t.toLowerCase(), tint = TINTS.includes(low) ? low : ALSO[low], at = pt(t), pc = /^(\d+)%$/.exec(t);
    if (low === 'crop' && b.photo && cropAt(tk, i)) { b.crop = cropAt(tk, i); i += 2; continue; }
    if (['normal', 'none', 'off'].includes(low)) b.normal = true;
    else if (low === 'dark' || low === 'light') b.mode = low;
    else if (/^#[0-9a-f]{6}$/i.test(t)) b.color = low; else if (/^#[0-9a-f]{3}$/i.test(t)) b.color = '#' + [...low.slice(1)].map((c) => c + c).join('');
    else if (low === 'white' || low === 'black') b.color = low === 'white' ? '#ffffff' : '#000000';
    else if (low === 'accent') b.accent = true;
    else if (tint) b.tint = tint;
    else if (at) b.at = { x: at.x, y: at.y };
    else if (pc) b.shade = Math.min(100, +pc[1]) / 100;
    else b.photo = t;
  }
  return b;
}

export function parseMark(kind, arg) {
  const tk = tokens(arg);
  const m = { k: 'mark', mark: kind };
  const pts = [];
  for (const { t, q } of tk) {
    if (q !== undefined) { m.text = q; continue; }
    const p = pt(t), z = size(t), low = t.toLowerCase();
    if (p) pts.push(p);
    else if (z) Object.assign(m, { w: z.w, h: z.h });
    else if (/^\d+(\.\d+)?$/.test(t)) m.r = +t;
    else if (COLORS.includes(low) || /^#[0-9a-f]{6}$/i.test(t)) m.color = low;
    else if (low === '>' || low === '->' || low === 'to' || low === '\u2192') continue;
    else if (low === 'except') m.except = true;
    else if (kind === 'dim' && /^[a-z]\d?(,[a-z]\d?)*$/i.test(t)) (m.panels ??= []).push(...low.split(','));
    else return { bad: `"${t}" was not understood in /${kind}` };
  }
  m.pts = pts;
  const need = { circle: 'a centre, like /circle 62,70 6', arrow: 'a point, like /arrow 40,30 > 62,70', box: 'a centre and size, like /box 50,50 20x10', label: 'a point and text, like /label 50,20 "ice base"' };
  if (kind !== 'dim' && !pts.length) return { bad: `/${kind} needs ${need[kind]}` };
  if (kind === 'box' && !m.w) return { bad: `/box needs ${need.box}` };
  if (kind === 'label' && !m.text) return { bad: `/label needs ${need.label}` };
  if (kind === 'dim' && !m.panels && !(pts.length && m.w)) return { bad: '/dim needs a panel or an area, like /dim except b or /dim except 50,50 30x20' };
  return { item: m };
}

export function parseTime(s) {
  const m = /^\s*(?:(\d+(?:\.\d+)?)\s*(?:m|min))?\s*(?:(\d+(?:\.\d+)?)\s*(?:s|sec)?)?\s*$/i.exec(s);
  return m && (m[1] || m[2]) ? Math.round((+m[1] || 0) * 60 + (+m[2] || 0)) : null;
}

// ---- slides -------------------------------------------------------------

const newSlide = (line, sep = 'new', ref = '') => ({ line, end: line, sep, ref, items: [], notes: [], tags: null, problems: [] });

export function parseDeck(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const { meta, start, problems } = parseFrontMatter(lines);
  const slides = [];
  const credits = {};
  let cur = newSlide(start), backup = false, side = null, vis = null, any = false;

  const push = (item) => { any = true; if (side) item.side2 = side; cur.items.push(item); };
  const closeVis = () => { if (vis) { push({ k: 'text', md: dedent(vis.lines), line: vis.line }); vis = null; } };
  const warn = (line, t) => cur.problems.push({ line, level: 'warn', text: t });
  const finish = (line) => {
    closeVis();
    cur.end = line;
    cur.backup = backup;
    if (any || cur.sep !== 'new' || cur.notes.some((n) => n.trim())) slides.push(cur);
  };

  for (let i = start; i < lines.length; i++) {
    const L = lines[i];
    const sep = SEP.exec(L);
    if (sep) {
      finish(i - 1);
      const kind = (sep[1] ?? 'new').toLowerCase();
      if (kind === 'backup') backup = true;
      cur = newSlide(i, kind === 'backup' ? 'new' : kind, sep[2] ?? '');
      if (!sep[1] && sep[2]) warn(i, `"${sep[2]}" after --- was not understood. Use again, build or backup.`);
      side = null; any = false;
      continue;
    }
    if (/^\/\/(\s|$)/.test(L)) continue; // comment

    // fenced code and display maths are visible as they stand, with or without a marker
    const body = L.replace(/^(?:>[ ]?|\t| {4})/, '');
    const fence = /^\s*(```|\$\$)/.exec(body);
    if (fence) {
      closeVis();
      const mark = fence[1], first = body.trim().slice(mark.length), at = i;
      const buf = [];
      if (mark === '$$' && first.endsWith('$$') && first.length > 2) buf.push(first.slice(0, -2));
      else {
        const lang = mark === '```' ? first.trim() : '';
        if (mark === '$$' && first.trim()) buf.push(first);
        let closed = false;
        while (++i < lines.length) {
          if (SEP.test(lines[i]) && mark === '$$') { i--; break; }
          const b = lines[i].replace(/^(?:>[ ]?|\t| {4})/, '');
          const at2 = b.trimEnd().endsWith(mark);
          if (at2) { const rest = b.trimEnd().slice(0, -mark.length); if (rest.trim()) buf.push(rest); closed = true; break; }
          buf.push(b);
        }
        if (!closed) warn(at, `${mark} opened here is never closed`);
        if (mark === '```') { push({ k: 'code', lang, text: buf.join('\n'), line: at }); continue; }
      }
      push({ k: 'eq', tex: buf.join('\n').trim(), line: at });
      continue;
    }

    const shown = /^(?:>[ ]?|\t| {4})(.*)$/.exec(L);
    if (shown) {
      if (/^\s*$/.test(shown[1]) && !vis) continue;
      vis ??= { line: i, lines: [] };
      vis.lines.push(shown[1]);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(L)) { // table rows are visible
      if (vis && !vis.table) closeVis();
      vis ??= { line: i, lines: [], table: true };
      vis.lines.push(L.trim());
      continue;
    }
    closeVis();

    const h = /^(#{1,3})\s+(.*?)\s*#*\s*$/.exec(L);
    if (h) { push({ k: 'h', level: h[1].length, md: h[2], line: i }); continue; }

    const img = /^\s*!\[([^\]]*)\]\(<?([^)>]+?)>?\)\s*(?:\{([^}]*)\})?\s*$/.exec(L);
    if (img) {
      const { item, bad } = parseFig(`"${img[2]}" ${img[3] ?? ''}`);
      if (img[1]) item.caption = img[1];
      item.line = i; push(item); bad.forEach((b) => warn(i, b));
      continue;
    }

    const d = /^\/([a-z]+)\b[ \t]*(.*?)\s*$/i.exec(L);
    if (d && isCommand(d[1])) { directive(d[1].toLowerCase(), d[2], i); continue; }
    if (d && !/^\/\w+\//.test(L)) warn(i, `/${d[1]} is not a command, so this line stays in the notes`);
    cur.notes.push(L);
  }
  finish(lines.length - 1);
  return { meta, slides, credits, problems, lineCount: lines.length };

  function directive(name, arg, line) {
    switch (name) {
      case 'photos': case 'photo': { const item = parsePhotos(arg); if (!item.toks.length) { warn(line, '/photos needs a photo, like /photos camp "Our camp"'); break; } item.line = line; push(item); break; }
      case 'background': { any = true; const b = parseBackground(arg); if (!arg.trim()) warn(line, `/background needs a colour or a photo. Colours: ${TINTS.join(', ')}, dark, light, accent, or like #0a2540`); else cur.bg = { ...b, line }; break; }
      case 'fig': { const { item, bad } = parseFig(arg); item.line = line; push(item); bad.forEach((b) => warn(line, b)); break; }
      case 'circle': case 'arrow': case 'box': case 'label': case 'dim': {
        const { item, bad } = parseMark(name, arg);
        if (bad) warn(line, bad); else { item.line = line; push(item); }
        break;
      }
      case 'big': { const [v, ...l] = arg.split('|'); push({ k: 'big', md: v.trim(), label: l.join('|').trim(), line }); break; }
      case 'left': case 'right': side = name; push({ k: 'side', md: arg, line }); break;
      case 'source': push({ k: 'source', md: arg, line }); break;
      case 'caption': push({ k: 'caption', md: arg, line }); break;
      case 'credit': { const m = /^(\S+)\s+(.+)$/.exec(arg); if (m) credits[m[1].toLowerCase()] = m[2]; else warn(line, '/credit needs a figure and its credit, like /credit Fig2 Name (2026)'); break; }
      case 'qr': { const [v, ...l] = arg.split('|'); push({ k: 'qr', data: v.trim(), label: l.join('|').trim(), line }); if (!v.trim()) warn(line, '/qr needs a DOI or a link'); break; }
      case 'title': case 'outline': case 'references': push({ k: name, md: arg, line }); break;
      case 'section': push({ k: 'section', md: arg, line }); break;
      case 'include': push({ k: 'include', ref: arg, line }); break;
      case 'tags': cur.tags = arg.toLowerCase().split(/[\s,]+/).filter(Boolean); break;
      case 'name': cur.name = slug(arg); break;
      case 'time': { const t = parseTime(arg); if (t === null) warn(line, '/time needs a length, like /time 30s'); else cur.extra = t; break; }
      case 'text': case 'captions': {
        const v = arg.trim().toLowerCase(), ok = ['dark', 'light', 'none', 'normal', ...(name === 'captions' ? ['shade', 'plate', 'label', 'band', 'block'] : [])];
        if (ok.includes(v)) { any = true; cur[name] = v; } else warn(line, `/${name} needs one of: ${ok.join(', ')}`); break;
      }
      case 'layout': cur.layout = arg.trim().toLowerCase(); break;
      case 'drop': push({ k: 'drop', what: arg.trim().toLowerCase(), line }); break;
      case 'replace': { const [a, b] = tokens(arg).map((t) => t.q ?? t.t); push({ k: 'replace', from: a ?? '', to: b ?? '', line }); break; }
      case 'skip': cur.skip = true; any = true; break;
    }
  }
}

function dedent(ls) {
  while (ls.length && !ls[ls.length - 1].trim()) ls.pop();
  const ind = Math.min(...ls.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
  return ls.map((l) => l.slice(Number.isFinite(ind) ? ind : 0)).join('\n');
}
