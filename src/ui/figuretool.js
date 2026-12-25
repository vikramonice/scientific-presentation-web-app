// Point at a figure instead of typing numbers. Draws on the figure and writes the line for you.
import { h, fill, dialog, toast } from './dom.js';
import { detectPanels } from '../core/figures.js';

const r1 = (x) => Math.round(x * 10) / 10;
const TOOLS = [['panels', 'Panels'], ['zoom', 'Zoom'], ['inset', 'Inset'], ['circle', 'Circle'], ['arrow', 'Arrow'], ['box', 'Box'], ['label', 'Label'], ['dim', 'Dim']];
const HELP = {
  panels: 'Drag a box around each panel, or let the app find them. Panels are saved for every talk in this folder.',
  zoom: 'Drag over the part to enlarge.', inset: 'Drag over the detail to show beside the whole figure.', circle: 'Drag from the centre outwards.',
  arrow: 'Drag from the tail to the tip.', box: 'Drag over the part to outline.', label: 'Click where the text goes.', dim: 'Drag over the part to keep. The rest fades.',
};

export function figureTool({ name, url, def, onSave, onInsert }) {
  let tool = Object.keys(def.panels).length ? 'zoom' : 'panels', drag = null, last = null, panels = structuredClone(def.panels);
  const img = h('img', { src: url, alt: name, draggable: 'false' });
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none');
  const stage = h('div.stage', {}, h('div.fit', {}, img, svg)), help = h('p.help'), bar = h('div.seg'), out = h('div.out'), list = h('div.plist');
  const text = h('input', { type: 'text', placeholder: 'Text (optional)', 'aria-label': 'Text on the mark' }), credit = h('input', { type: 'text', value: def.credit ?? '', placeholder: 'For example: Author et al. (2024)', 'aria-label': 'Credit' });
  text.oninput = () => draw();
  let saved = JSON.stringify([def.credit ?? '', def.panels]);
  const save = async () => { const now = JSON.stringify([credit.value.trim(), panels]); if (now === saved) return; await onSave({ credit: credit.value.trim(), panels }); saved = now; };
  credit.onchange = save;

  const el = (tag, a) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); e.setAttribute('vector-effect', 'non-scaling-stroke'); return e; };
  const at = (e) => { const b = svg.getBoundingClientRect(); return { x: Math.max(0, Math.min(100, ((e.clientX - b.left) / b.width) * 100)), y: Math.max(0, Math.min(100, ((e.clientY - b.top) / b.height) * 100)) }; };
  const ratio = () => { const b = svg.getBoundingClientRect(); return b.width / b.height; };
  const rect = (d) => ({ x: r1(Math.min(d.a.x, d.b.x)), y: r1(Math.min(d.a.y, d.b.y)), w: r1(Math.abs(d.a.x - d.b.x)), h: r1(Math.abs(d.a.y - d.b.y)) });

  function command() {
    const d = last; if (!d) return '';
    const r = rect(d), mid = `${r1(r.x + r.w / 2)},${r1(r.y + r.h / 2)}`, t = text.value.trim() ? ` "${text.value.trim().replaceAll('"', "'")}"` : '', n = /\s/.test(name) ? `"${name}"` : name;
    const moved = r.w > 0.7 || r.h > 0.7;
    if (tool === 'label') return `/label ${r1(d.b.x)},${r1(d.b.y)} "${text.value.trim() || 'text'}"`;
    if (!moved) return tool === 'arrow' ? `/arrow ${r1(d.a.x)},${r1(d.a.y)}${t}` : tool === 'circle' ? `/circle ${r1(d.a.x)},${r1(d.a.y)} 5${t}` : '';
    if (tool === 'zoom' || tool === 'inset') return `/fig ${n} ${tool} ${mid} ${r.w}x${r.h}`;
    if (tool === 'circle') return `/circle ${r1(d.a.x)},${r1(d.a.y)} ${r1(radius(d))}${t}`;
    if (tool === 'arrow') return `/arrow ${r1(d.a.x)},${r1(d.a.y)} > ${r1(d.b.x)},${r1(d.b.y)}${t}`;
    if (tool === 'box') return `/box ${mid} ${r.w}x${r.h}${t}`;
    if (tool === 'dim') return `/dim except ${mid} ${r.w}x${r.h}`;
    return '';
  }
  const radius = (d) => Math.hypot(d.b.x - d.a.x, (d.b.y - d.a.y) / ratio());
  function draw() {
    const kids = [];
    for (const [k, r] of Object.entries(panels)) kids.push(el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: tool === 'panels' ? 'panel' : 'panel faint' }));
    const d = drag ?? (tool === 'panels' ? null : last);
    if (d) {
      const r = rect(d);
      if (tool === 'arrow') kids.push(el('line', { x1: d.a.x, y1: d.a.y, x2: d.b.x, y2: d.b.y, class: 'mark' }), el('circle', { cx: d.b.x, cy: d.b.y, r: 1, class: 'tip' }));
      else if (tool === 'circle') { const q = radius(d) || 5; kids.push(el('ellipse', { cx: d.a.x, cy: d.a.y, rx: q, ry: q * ratio(), class: 'mark' })); } else if (tool === 'label') kids.push(el('circle', { cx: d.b.x, cy: d.b.y, r: 1, class: 'tip' }));
      else kids.push(el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'mark' }));
    }
    svg.replaceChildren(...kids);
    const cmd = command();
    fill(out, tool === 'panels' ? [
      h('button', { onclick: find }, 'Find panels'), Object.keys(panels).length > 0 && h('button.primary', { onclick: async () => { await save(); onInsert(`/fig ${/\s/.test(name) ? `"${name}"` : name} reveal ${Object.keys(panels).join(' ')}`); d0.close(); } }, 'Insert reveal'),
    ] : [cmd ? h('code', {}, cmd) : h('span.dimmed', {}, 'Draw on the figure'), h('button.primary', { disabled: !cmd, onclick: () => { onInsert(command()); d0.close(); } }, 'Insert')]);
    fill(list, tool === 'panels' && Object.entries(panels).map(([k, r]) => h('span.chip', {}, `(${k})`, h('button.x', { 'aria-label': `Remove panel ${k}`, onclick: () => { delete panels[k]; draw(); save(); } }, '×'))));
    text.hidden = !['circle', 'arrow', 'box', 'label'].includes(tool);
  }
  function find() {
    const k = 500 / Math.max(img.naturalWidth, img.naturalHeight), w = Math.round(img.naturalWidth * k), hh = Math.round(img.naturalHeight * k);
    const c = new OffscreenCanvas(w, hh), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); g.drawImage(img, 0, 0, w, hh);
    const px = g.getImageData(0, 0, w, hh).data;
    const found = detectPanels(w, hh, (x, y) => { const i = (y * w + x) * 4; return px[i] + px[i + 1] + px[i + 2] < 690; });
    if (found.length < 2) return toast('No clear gaps between panels here. Drag a box around each one instead.');
    panels = Object.fromEntries(found.slice(0, 26).map((r, i) => [String.fromCharCode(97 + i), { x: Math.max(0, r1(r.x - 0.6)), y: Math.max(0, r1(r.y - 0.6)), w: r1(Math.min(100, r.w + 1.2)), h: r1(Math.min(100, r.h + 1.2)) }]));
    draw(); save();
  }
  const setTool = (t) => { tool = t; last = null; fill(bar, TOOLS.map(([k, l]) => h('button' + (k === tool ? '.on' : ''), { 'aria-pressed': String(k === tool), onclick: () => setTool(k) }, l))); help.textContent = HELP[t]; draw(); };
  svg.addEventListener('pointerdown', (e) => { e.preventDefault(); svg.setPointerCapture(e.pointerId); const p = at(e); drag = { a: p, b: p }; draw(); });
  svg.addEventListener('pointermove', (e) => { if (drag) { drag.b = at(e); draw(); } });
  svg.addEventListener('pointerup', () => {
    if (!drag) return; last = drag; drag = null;
    if (tool === 'panels') { const r = rect(last); if (r.w > 3 && r.h > 3) { let i = 0; while (panels[String.fromCharCode(97 + i)]) i++; panels[String.fromCharCode(97 + i)] = r; save(); } }
    draw();
  });
  const d0 = dialog(name, [bar, help, stage, list, h('div.row', {}, text, out), h('label.field', {}, h('span', {}, 'Credit, shown wherever this figure is used'), credit)], { wide: true, onclose: save });
  setTool(tool);
  return d0;
}
