// The slides beside the text. Only slides near the visible part of the column are in the page.
import { h } from './dom.js';
import { clock } from '../core/check.js';

const sheet = new CSSStyleSheet();
sheet.replaceSync(`:host{display:block}svg{display:block;width:100%;height:100%;fill:none}.outline_glyph path,path.outline_glyph{fill:var(--glyph_fill);stroke:var(--glyph_stroke)}.typst-text,.pseudo-link,foreignObject{pointer-events:none}.tsel,foreignObject{display:none}`);

export function paper() { const el = h('div.paper'); el.attachShadow({ mode: 'open' }).adoptedStyleSheets = [sheet]; return el; }
export function drawSvg(el, svg, urlOf) {
  el.shadowRoot.innerHTML = svg.replace(/xlink:href="sastrugi-img-(\d+)"/g, (_, n) => { const u = urlOf(+n); return `data-img="${n}"${u ? ` href="${u}"` : ''}`; });
}
export const refreshImage = (el, n, url) => el.shadowRoot.querySelectorAll(`image[data-img="${n}"]`).forEach((i) => i.setAttribute('href', url));

const SAID = { dark: 'on dark', light: 'on light', none: 'no background' };
/** The "A" button: shows how words stand on the slide now, and a tap takes the next way. */
const letter = (act, now, name) => { const s = `${name}: ${SAID[now] ?? 'as the template'}`; return h('button.act.letter', { type: 'button', 'data-act': act, title: `${s}. Tap to change`, 'aria-label': `${s}. Tap to change` }, h('i.' + (SAID[now] ? now : 'plain'), {}, 'A'), name); };

export class Preview {
  constructor(root, { onPick, onView, urlOf, onAct }) {
    Object.assign(this, { root, onView, urlOf });
    this.frames = []; this.svgs = new Map(); this.focus = -1; this.visible = new Set();
    this.watch = new IntersectionObserver((es) => {
      for (const e of es) { const f = e.target.frame; if (!f) continue; f.near = e.isIntersecting; if (f.near) this.visible.add(f); else this.visible.delete(f); this.#show(f); }
      this.onView(this.visibleList());
    }, { root, rootMargin: '500px 0px' });
    root.addEventListener('click', (e) => { const f = e.target.closest('.frame')?.frame; if (f) { onPick(f.i); const act = e.target.closest('[data-act]')?.dataset.act; if (act) onAct(act, this.focus); } });
    root.addEventListener('keydown', (e) => { const f = e.target.closest('.frame')?.frame; if (f && e.target === f.el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(f.i); } });
  }
  visibleList() { return [...this.visible].map((f) => f.i).sort((a, b) => Math.abs(a - this.focus) - Math.abs(b - this.focus)); }

  setDeck(pages, size) {
    this.root.style.setProperty('--ratio', `${size.w} / ${size.h}`); this.root.classList.toggle('tall', size.h > size.w);
    const byKey = new Map(), now = new Set(pages.map((p) => p.key));
    for (const f of this.frames) if (!byKey.has(f.key)) byKey.set(f.key, f);
    const spare = this.frames.filter((f) => !now.has(f.key) || byKey.get(f.key) !== f), used = new Set();
    const next = pages.map((p, i) => {
      let f = byKey.get(p.key);
      if (f && !used.has(f)) { used.add(f); } else { // an edited slide keeps its frame, and its old picture until the new one is ready
        const k = spare.findIndex((x) => x.i === i); f = spare.splice(k < 0 ? 0 : k, 1)[0];
        if (!f || used.has(f)) f = this.#make(); used.add(f);
      }
      f.i = i; f.key = p.key; f.page = p;
      return f;
    });
    for (const f of this.frames) if (!used.has(f)) { this.watch.unobserve(f.el); this.visible.delete(f); f.el.remove(); }
    this.frames = next;
    next.forEach((f, i) => { if (this.root.children[i] !== f.el) this.root.insertBefore(f.el, this.root.children[i] ?? null); this.#caption(f); if (f.near) this.#show(f); });
    for (const k of this.svgs.keys()) if (!now.has(k) && this.svgs.size > pages.length + 40) this.svgs.delete(k);
    this.setFocus(Math.min(this.focus, pages.length - 1), false);
  }
  #make() {
    const el = h('div.frame', { tabindex: '0', role: 'button' });
    const f = { el, paper: paper(), cap: h('div.cap'), key: '', shown: '', near: false };
    el.frame = f; el.append(f.paper, f.cap); this.watch.observe(el);
    return f;
  }
  #caption(f) {
    const p = f.page, part = p.isBuild ? 'build' : p.steps > 1 ? `${p.step + 1} of ${p.steps}` : p.repeat ? 'again' : '';
    f.el.classList.toggle('sub', p.isBuild || p.step > 0); f.el.classList.toggle('backup', p.backup);
    f.el.setAttribute('aria-label', `Slide ${p.n ?? 'backup'}: ${p.title}`);
    f.cap.replaceChildren(h('b', {}, p.backup ? 'Backup' : String(p.n)), part && h('span', {}, part), p.tags.length ? h('span.tag', {}, p.tags.join(', ')) : '', p.from ? h('span.tag', {}, 'from ' + p.from) : '', h('span.acts', {}, p.look?.hasWords && letter('text', p.look.words, 'Text'), p.look?.hasCaptions && letter('captions', p.look.captions, 'Caption'), !p.from && p.imgs.some((i) => i.canCrop) && h('button.act', { type: 'button', 'data-act': 'crop', title: 'Crop a picture of this slide' }, 'Crop'), h('button.act', { type: 'button', 'data-act': 'paint', title: 'Change the background of this slide' }, 'Background')), h('span.time', {}, clock(p.seconds)));
  }
  #show(f) {
    if (!f.near) { if (f.shown) { f.paper.shadowRoot.replaceChildren(); f.shown = ''; } return false; }
    const s = this.svgs.get(f.key);
    if (s === undefined || f.shown === f.key) return false;
    if (s) drawSvg(f.paper, s, this.urlOf); // a slide that failed keeps its last good picture
    f.el.classList.toggle('broken', !s); f.shown = f.key;
    return true;
  }
  setSvg(key, svg) { if (this.svgs.has(key)) return false; this.svgs.set(key, svg); let any = false; for (const f of this.frames) if (f.key === key) any = this.#show(f) || any; return any; }
  image(n, url) { for (const f of this.visible) if (f.shown) refreshImage(f.paper, n, url); }
  setFocus(i, scroll = true) {
    this.frames[this.focus]?.el.classList.remove('now');
    for (const f of this.frames) f.el.classList.remove('now');
    this.focus = i; const f = this.frames[i]; if (!f) return;
    f.el.classList.add('now');
    if (scroll && this.root.offsetParent) {
      const r = f.el.getBoundingClientRect(), R = this.root.getBoundingClientRect();
      if (r.top < R.top || r.bottom > R.bottom) this.root.scrollTop += r.top - R.top - Math.max(12, (R.height - r.height) / 3);
    }
  }
}
