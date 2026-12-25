// Crops a photo or figure: drag the frame, or its corners. Only the line in the text changes, never the file.
import { h, fill, dialog } from './dom.js';

const r1 = (x) => Math.round(x * 10) / 10, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), MIN = 6;

/** pics: [{ name, url, crop, shape, ratio }], shape = width / height of the place it fills (or null), ratio = that of the photo. onDone(i, crop or null) */
export function cropTool(pics, onDone) {
  let i = 0, r, lock = null;
  const img = h('img', { alt: '', draggable: 'false' }), frame = h('div.crop', { tabindex: '0', role: 'group', 'aria-label': 'Part to keep. Arrow keys move it, with Shift they resize it.' }, ['nw', 'ne', 'sw', 'se'].map((c) => h('i.' + c, { 'data-c': c })));
  const fit = h('div.fit.cropping', {}, img, frame), seg = h('div.seg'), which = h('div.figs.small.pickone');
  const pic = () => pics[i], k = () => (lock ? lock / pic().ratio : 0); // width / height in percent of the photo
  const draw = () => Object.assign(frame.style, { left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` });
  const largest = (c) => { let w = 100, hh = 100 / k(); if (hh > 100) { hh = 100; w = 100 * k(); } return { x: clamp(c.x + c.w / 2 - w / 2, 0, 100 - w), y: clamp(c.y + c.h / 2 - hh / 2, 0, 100 - hh), w, h: hh }; };
  const shape = (on) => { lock = on ? pic().shape : null; if (on && Math.abs(r.w / r.h / k() - 1) > 0.02) { const a = largest(r), s = Math.min(1, r.w / a.w, r.h / a.h) || 1; const w = Math.max(a.w * s, MIN), hh = w / k(); r = { x: clamp(r.x + r.w / 2 - w / 2, 0, 100 - w), y: clamp(r.y + r.h / 2 - hh / 2, 0, 100 - hh), w, h: hh }; } draw(); buttons(); };
  const buttons = () => { seg.hidden = !pic().shape; fill(seg, [['Free', false], ['Shape of the slide', true]].map(([l, on]) => h('button' + (!!lock === on ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!lock === on), onclick: () => shape(on) }, l))); };
  function open(n) {
    i = n; lock = null; r = { x: 0, y: 0, w: 100, h: 100, ...pic().crop }; r.w = Math.min(r.w, 100 - r.x); r.h = Math.min(r.h, 100 - r.y);
    img.src = pic().url; img.alt = pic().name; draw(); buttons(); if (pic().shape && !pic().crop) shape(true);
    [...which.children].forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', String(j === i)); });
  }
  const move = (o, dx, dy) => { r = { ...o, x: clamp(o.x + dx, 0, 100 - o.w), y: clamp(o.y + dy, 0, 100 - o.h) }; draw(); };
  function size(o, c, dx, dy) { // the opposite corner stays where it is
    const W = c.includes('w'), N = c.includes('n'), roomW = W ? o.x + o.w : 100 - o.x, roomH = N ? o.y + o.h : 100 - o.y;
    let w = clamp(o.w + (W ? -dx : dx), MIN, roomW), hh = clamp(o.h + (N ? -dy : dy), MIN, roomH);
    if (lock) { w = clamp(Math.max(w, hh * k()), MIN * Math.max(1, k()), Math.min(roomW, roomH * k())); hh = w / k(); }
    r = { x: W ? o.x + o.w - w : o.x, y: N ? o.y + o.h - hh : o.y, w, h: hh }; draw();
  }
  let drag = null;
  frame.addEventListener('pointerdown', (e) => { e.preventDefault(); frame.focus({ preventScroll: true }); frame.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, o: r, c: e.target.dataset.c }; });
  frame.addEventListener('pointermove', (e) => { if (!drag) return; const b = fit.getBoundingClientRect(), dx = ((e.clientX - drag.x) / b.width) * 100, dy = ((e.clientY - drag.y) / b.height) * 100; if (drag.c) size(drag.o, drag.c, dx, dy); else move(drag.o, dx, dy); });
  for (const t of ['pointerup', 'pointercancel']) frame.addEventListener(t, () => { drag = null; });
  frame.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); if (e.shiftKey) size(r, 'se', ...d); else move(r, ...d); });
  const done = (all) => { d.close(); const c = { x: r1(r.x), y: r1(r.y), w: r1(r.w), h: r1(r.h) }; onDone(i, all || (c.w > 99 && c.h > 99) ? null : c); };
  if (pics.length > 1) fill(which, pics.map((p, j) => h('button.fig', { type: 'button', title: p.name, onclick: () => open(j) }, h('span.pic', {}, h('img', { src: p.url, alt: '' })), h('small', {}, p.name))));
  const d = dialog('Crop', [pics.length > 1 && which, h('div.stage', {}, fit), h('div.row', {}, seg, h('span.gap'), h('button', { type: 'button', onclick: () => done(true) }, 'Show all of it'), h('button.primary', { type: 'button', onclick: () => done(false) }, 'Crop')), h('p.dimmed', {}, 'Your photo file stays as it is. What you crop away is also left out of the PDF.')], { wide: true });
  open(0);
  return d;
}
