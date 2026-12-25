// Finding figures by short name, and the geometry of panels, zooms and marks.
import * as yaml from 'js-yaml';
import { parseRect } from './parse.js';

export const dirname = (p) => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
export const basename = (p) => p.slice(p.lastIndexOf('/') + 1);
export const stem = (p) => basename(p).replace(/\.[^.]+$/, '');
export function join(dir, rel) {
  const out = [];
  for (const s of `${rel.startsWith('/') ? '' : dir}/${rel}`.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }
  return out.join('/');
}

/** figures.yml -> Map(lower-case name -> {name, file, credit, panels}) */
export function parseFigures(text) {
  const out = new Map();
  let y;
  try { y = yaml.load(text, { schema: yaml.CORE_SCHEMA }) ?? {}; } catch (e) { return Object.assign(out, { error: e.reason || e.message }); }
  for (const [name, v] of Object.entries(typeof y === 'object' ? y : {})) {
    if (!v || typeof v !== 'object') continue;
    const panels = {};
    for (const [k, r] of Object.entries(v.panels ?? {})) { const q = parseRect(r); if (q) panels[k.toLowerCase()] = q; }
    out.set(name.toLowerCase(), { name, file: v.file, credit: v.credit, panels });
  }
  return out;
}
export function writeFigures(defs) {
  const o = {};
  for (const d of defs.values()) {
    o[d.name] = {};
    if (d.file) o[d.name].file = d.file;
    if (d.credit) o[d.name].credit = d.credit;
    if (Object.keys(d.panels ?? {}).length) o[d.name].panels = Object.fromEntries(Object.entries(d.panels).map(([k, r]) => [k, `${r.x},${r.y} ${r.w}x${r.h}`]));
  }
  return '# Figure credits and panels, shared by every talk in this folder.\n# Panels are "left,top widthxheight" in percent of the figure.\n' + yaml.dump(o, { lineWidth: -1 });
}

/** images: Map(path -> {w,h}); defsFor(dir) -> merged figures.yml definitions */
export function findFigure(ref, dir, images, defs) {
  const low = ref.toLowerCase();
  let def = defs.get(low);
  const near = [...images.keys()].sort((a, b) => dist(a, dir) - dist(b, dir) || a.length - b.length);
  const by = (f) => near.find(f);
  let path = null;
  const want = def?.file ?? ref;
  const exact = join(dir, want).toLowerCase();
  path = by((p) => p.toLowerCase() === exact) ?? by((p) => basename(p).toLowerCase() === basename(want).toLowerCase())
    ?? by((p) => stem(p).toLowerCase() === low) ?? by((p) => new RegExp(`^${esc(low)}[ _.-]`).test(stem(p).toLowerCase()));
  if (!path) return null;
  def ??= [...defs.values()].find((d) => d.file && basename(d.file).toLowerCase() === basename(path).toLowerCase());
  const { w, h, tone } = images.get(path) ?? {}; // null until the size has been read
  return { path, tone, w: w || 1600, h: h || 1000, unsized: !w, name: def?.name ?? ref, credit: def?.credit, panels: def?.panels ?? {} };
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const dist = (p, dir) => { const d = dirname(p); return d === dir ? 0 : d.startsWith(dir ? dir + '/' : '') ? 1 : 2; };

const clampRect = (r) => { const x = Math.max(0, r.x), y = Math.max(0, r.y); return { x, y, w: Math.max(1, Math.min(100, r.x + r.w) - x), h: Math.max(1, Math.min(100, r.y + r.h) - y) }; };
export function union(rs) {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}
const inside = (r, p) => (p ? { x: p.x + (r.x * p.w) / 100, y: p.y + (r.y * p.h) / 100, w: (r.w * p.w) / 100, h: (r.h * p.h) / 100 } : r);
const round = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 100) / 100]));

/** Everything the drawing step needs, in percent of the whole figure. */
export function figureView(item, fig, marks, problem) {
  const P = fig.panels;
  const panel = (k) => { if (!P[k]) problem(`${item.ref} has no panel "${k}"${Object.keys(P).length ? ` (it has ${Object.keys(P).join(', ')})` : '. Mark its panels in the Figures tab'}`); return P[k]; };
  let view = { x: 0, y: 0, w: 100, h: 100 }, base = null;
  if (item.panel?.length) { const rs = item.panel.map(panel).filter(Boolean); if (rs.length) base = view = union(rs); }
  else if (item.shown && item.shown.of.length < Object.keys(P).length) { const rs = item.shown.of.map(panel).filter(Boolean); if (rs.length) base = view = union(rs); }
  if (item.crop) view = clampRect(inside(item.crop, base));
  const centred = (z) => { const r = inside({ x: z.x - z.w / 2, y: z.y - z.h / 2, w: z.w, h: z.h }, z.panel ? panel(z.panel) : null); return clampRect(r); };
  if (item.zoom) view = centred(item.zoom);
  const inset = item.inset ? centred(item.inset) : null;
  const hide = item.shown ? item.shown.of.slice(item.shown.upto).map(panel).filter(Boolean) : [];
  const at = (p) => { const r = p.panel ? panel(p.panel) : null; return r ? { x: r.x + (p.x * r.w) / 100, y: r.y + (p.y * r.h) / 100 } : { x: p.x, y: p.y }; };
  const out = [], fade = [], keep = [];
  for (const m of marks) {
    if (m.mark === 'dim') {
      const rs = m.panels ? m.panels.map(panel).filter(Boolean) : m.pts.map((p) => { const c = at(p); return clampRect({ x: c.x - m.w / 2, y: c.y - m.h / 2, w: m.w, h: m.h }); });
      if (rs.length) (m.except ? keep : fade).push(...rs.map(round));
    } else out.push({ mark: m.mark, pts: m.pts.map(at).map(round), r: m.r, w: m.w, h: m.h, text: m.text, color: m.color });
  }
  return { view: round(view), inset: inset && round(inset), hide: hide.map(round), marks: out, fade, keep };
}

/** Finds panels from the empty gutters between them. `ink(x,y)` is true where something is drawn. */
export function detectPanels(w, h, ink) {
  const boxes = [];
  const rowInk = (y, a, b) => { for (let x = a; x < b; x++) if (ink(x, y)) return true; return false; };
  const colInk = (x, a, b) => { for (let y = a; y < b; y++) if (ink(x, y)) return true; return false; };
  const gaps = (n0, n1, test, min) => {
    const out = []; let s = -1;
    for (let i = n0; i <= n1; i++) { const empty = i < n1 && !test(i); if (empty && s < 0) s = i; if (!empty && s >= 0) { if (i - s >= min) out.push([s, i]); s = -1; } }
    return out;
  };
  const cut = (x0, y0, x1, y1, depth) => {
    while (y0 < y1 && !rowInk(y0, x0, x1)) y0++; while (y1 > y0 && !rowInk(y1 - 1, x0, x1)) y1--;
    while (x0 < x1 && !colInk(x0, y0, y1)) x0++; while (x1 > x0 && !colInk(x1 - 1, y0, y1)) x1--;
    if (x1 - x0 < w * 0.04 || y1 - y0 < h * 0.04) return;
    const ys = gaps(y0, y1, (y) => rowInk(y, x0, x1), h * 0.018), xs = gaps(x0, x1, (x) => colInk(x, y0, y1), w * 0.018);
    const best = [...ys.map((g) => ['y', g]), ...xs.map((g) => ['x', g])].sort((a, b) => (b[1][1] - b[1][0]) / (b[0] === 'y' ? h : w) - (a[1][1] - a[1][0]) / (a[0] === 'y' ? h : w))[0];
    if (!best || depth > 5) { boxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); return; }
    const m = (best[1][0] + best[1][1]) >> 1;
    if (best[0] === 'y') { cut(x0, y0, x1, m, depth + 1); cut(x0, m, x1, y1, depth + 1); } else { cut(x0, y0, m, y1, depth + 1); cut(m, y0, x1, y1, depth + 1); }
  };
  cut(0, 0, w, h, 0);
  const big = boxes.filter((b) => (b.w * b.h) / (w * h) > 0.03).sort((a, b) => (Math.abs(a.y - b.y) > h * 0.08 ? a.y - b.y : a.x - b.x));
  return big.map((b) => round({ x: (b.x / w) * 100, y: (b.y / h) * 100, w: (b.w / w) * 100, h: (b.h / h) * 100 }));
}
