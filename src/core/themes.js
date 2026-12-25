import { parseBackground } from './parse.js';
import { PALETTES } from './palettes.js';

// The five templates. Typst receives these values as they are, so the checker,
// the interface and the slides all share one source for colours and sizes.
// Sizes are in points on a 960 x 540 slide (the same scale as a 13.3 inch PowerPoint slide).
export const THEMES = {
  quiet: {
    label: 'Quiet', about: 'IBM Plex Sans and Plex Mono. Calm, left-aligned, lots of space.',
    head: 'IBM Plex Sans', body: 'IBM Plex Sans', mono: 'IBM Plex Mono', small: 'IBM Plex Mono',
    headWeight: 600, boldWeight: 600, headSize: 34, bodySize: 25, footSize: 12, pad: 56, captions: 'shade', capSize: 19, gap: 4, tint: [0.13, 0.3], statement: 'left', titleAt: 'bottom', solid: [], tracking: -0.01, defaultMode: 'light',
    light: { bg: '#ffffff', ink: '#17191e', muted: '#5d6470', accent: '#1f5fbf', line: '#dfe3e8', card: '#ffffff', hl: '#fff0a8' },
    dark: { bg: '#14161a', ink: '#eceef1', muted: '#9aa2ae', accent: '#7fb0ff', line: '#30353d', card: '#ffffff', hl: '#5a4a00' },
  },
  editorial: {
    label: 'Editorial', about: 'Source Serif 4 and Inter. Reads like a good journal.',
    head: 'Source Serif 4', body: 'Inter', mono: 'IBM Plex Mono', small: 'Inter',
    headWeight: 600, boldWeight: 600, headSize: 38, bodySize: 23, footSize: 12, pad: 64, captions: 'plate', capSize: 18, gap: 10, tint: [0.17, 0.26], statement: 'center', titleAt: 'center', solid: [], tracking: -0.012, defaultMode: 'light',
    light: { bg: '#fbf9f4', ink: '#211d1a', muted: '#6b635b', accent: '#9b2d20', line: '#e3ddd2', card: '#ffffff', hl: '#f7e3a1' },
    dark: { bg: '#1c1917', ink: '#f1ece4', muted: '#aba196', accent: '#f0917f', line: '#3b3531', card: '#ffffff', hl: '#5b4513' },
  },
  field: {
    label: 'Field', about: 'Space Grotesk on dark. Made for maps and radargrams.',
    head: 'Space Grotesk', body: 'Space Grotesk', mono: 'IBM Plex Mono', small: 'Space Grotesk',
    headWeight: 700, boldWeight: 700, headSize: 32, bodySize: 24, footSize: 12, pad: 40, captions: 'label', capSize: 17, gap: 2, tint: [0.2, 0.32], statement: 'bottom', titleAt: 'bottom', solid: [], tracking: -0.02, defaultMode: 'dark',
    light: { bg: '#ffffff', ink: '#0a0a0a', muted: '#5b5b5b', accent: '#0b7a4b', line: '#dcdcdc', card: '#ffffff', hl: '#b8f5d0' },
    dark: { bg: '#0b0d0e', ink: '#f1f3f2', muted: '#9ba5a1', accent: '#b8f5d0', line: '#272c2a', card: '#ffffff', hl: '#1f5a3c' },
  },
  plain: {
    label: 'Plain talk', about: 'Atkinson Hyperlegible, large. For big rooms and mixed audiences.',
    head: 'Atkinson Hyperlegible', body: 'Atkinson Hyperlegible', mono: 'IBM Plex Mono', small: 'Atkinson Hyperlegible',
    headWeight: 700, boldWeight: 700, headSize: 42, bodySize: 30, footSize: 14, pad: 52, captions: 'band', capSize: 24, gap: 6, tint: [0.18, 0.4], statement: 'left', titleAt: 'middle', solid: ['section'], tracking: 0, defaultMode: 'light',
    light: { bg: '#ffffff', ink: '#111111', muted: '#555555', accent: '#0047ab', line: '#d8d8d8', card: '#ffffff', hl: '#ffe96b' },
    dark: { bg: '#101418', ink: '#ffffff', muted: '#b4bcc4', accent: '#ffd23f', line: '#333a42', card: '#ffffff', hl: '#665200' },
  },
  poster: {
    label: 'Poster-style', about: 'Fraunces with a strong accent. For short talks that must stick.',
    head: 'Fraunces', body: 'Inter', mono: 'IBM Plex Mono', small: 'Inter',
    headWeight: 800, boldWeight: 600, headSize: 44, bodySize: 24, footSize: 12, pad: 48, captions: 'block', capSize: 21, gap: 0, tint: [0.4, 0.55], statement: 'bottom', titleAt: 'bottom', solid: ['title', 'section', 'big'], tracking: 0, defaultMode: 'light',
    light: { bg: '#fffaf2', ink: '#1b1512', muted: '#6d6058', accent: '#c8350c', line: '#eadfd0', card: '#ffffff', hl: '#ffd9a8' },
    dark: { bg: '#191310', ink: '#fff3e6', muted: '#b9a89b', accent: '#ff8a5c', line: '#3a2f29', card: '#ffffff', hl: '#6b3512' },
  },
};
// Hues for backgrounds, mixed into each template's own paper, so they stay part of the family.
const HUES = { ice: '#2b7fc0', moss: '#4c8c57', sand: '#c8983a', clay: '#c25a3c', plum: '#7d4c95', slate: '#56697f' };
const ALIAS = { 'plain-talk': 'plain', plaintalk: 'plain', 'poster-style': 'poster', 'plain talk': 'plain' };

const HEX = /^#?([0-9a-f]{6})$/i;
export const hex = (c) => { const m = HEX.exec(String(c ?? '').trim()); return m ? `#${m[1].toLowerCase()}` : null; };
export function luminance(c) {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
export function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
/** Text colours that can be read on `bg`: each one moves towards the ink only as far as it must. */
function readable(c, bg, ink) {
  const out = { ...c, bg }, top = ink ?? (contrast('#ffffff', bg) > contrast('#111111', bg) ? '#ffffff' : '#111111');
  if (ink || contrast(out.ink, bg) < 7) out.ink = top;
  for (const k of ['muted', 'accent']) for (let i = 1; i <= 10 && contrast(out[k], bg) < 4.6; i++) out[k] = mix(c[k], out.ink, i / 10);
  out.onAccent = contrast('#ffffff', out.accent) >= contrast('#111111', out.accent) ? '#ffffff' : '#111111';
  return out;
}
/** Colours of a template in light and dark, with one of its palettes or its own. */
export const coloursOf = (id, palette) => PALETTES[id]?.list[palette] ?? THEMES[id];
const paletteIn = (id, meta) => { const k = String(meta.palette ?? '').toLowerCase().trim(); return PALETTES[id]?.list[k] ? k : null; };
export const tintOf = (id, name, mode, palette) => mix(coloursOf(id, palette)[mode].bg, HUES[name], THEMES[id].tint[mode === 'dark' ? 1 : 0]);
/** What a slide with its own background changes in the theme, from parseBackground. A photo gets a veil of `bg` at strength `veil`. */
export function backgroundLook(meta, inst, theme, b, words = false) {
  const { background, text, muted, ...rest } = meta;
  const as = (mode) => pickTheme({ ...rest, mode }, inst);
  let mode = b.mode ?? theme.mode, veil = null, bg;
  if (b.photo) {
    // small text needs a calmer photo than a title
    mode = b.mode ?? 'dark'; veil = b.shade ?? (mode === 'dark' ? (words ? 0.66 : 0.55) : words ? 0.8 : 0.66); bg = as(mode).bg;
    const worst = mix(mode === 'dark' ? '#ffffff' : '#000000', bg, veil);
    return { ...pick(readable(as(mode), worst, mode === 'dark' ? '#ffffff' : '#111111')), bg, mode, veil };
  }
  if (b.color) { bg = b.color; mode = contrast('#ffffff', bg) > contrast('#111111', bg) ? 'dark' : 'light'; }
  else if (b.accent) { bg = as(mode).accent; mode = contrast('#ffffff', bg) > contrast('#111111', bg) ? 'dark' : 'light'; }
  else bg = b.tint ? tintOf(theme.id, b.tint, mode, theme.palette) : as(mode).bg;
  const c = as(mode); if (b.tint) c.accent = HUES[b.tint]; // a tinted slide stays within its own colour
  return { ...pick(readable(c, bg)), mode };
}
/** The theme of a whole talk, with "background:" from its settings. A photo is returned as `back`, for every slide. */
export function talkTheme(meta, inst) {
  const theme = pickTheme(meta, inst), b = meta.background ? parseBackground(/^[0-9a-f]{6}$/i.test(meta.background) ? '#' + meta.background : meta.background) : null;
  if (!b || b.normal) return { theme, back: null };
  if (b.photo) return { theme, back: b };
  const own = Object.fromEntries([['ink', hex(meta.text)], ['muted', hex(meta.muted)]].filter(([, v]) => v));
  return { theme: { ...theme, ...backgroundLook(meta, inst, theme, b), ...own, ...(b.accent ? { solid: [] } : {}) }, back: null };
}
const pick = ({ bg, ink, muted, accent, onAccent, line, hl }) => ({ bg, ink, muted, accent, onAccent, line, hl });

export const CAPTIONS = { shade: 'White on a soft shadow', plate: 'Framed, caption below', label: 'Small label in the corner', band: 'Large, in a band below', block: 'Bold block of colour', none: 'Words only, white or black to suit the photo', dark: 'On a dark background', light: 'On a light background' };
/** Paper and inks for words with their own background. */
export const boxOf = (id, mode, palette) => { const { bg, ink, muted } = coloursOf(id, palette)[mode]; return { bg, ink, muted }; };
export const captionLook = (id, captions, palette) => ({ captions, capbox: captions === 'dark' || captions === 'light' ? boxOf(id, captions, palette) : null });
/** The same for all other words of a slide on background `on`: the box stays visible on a paper of its own colour. */
export function wordsLook(meta, inst, mode, on) {
  const { text, muted, background, ...rest } = meta, c = pickTheme({ ...rest, mode }, inst), same = on && contrast(on, c.bg) < 1.2;
  const box = same ? mix(c.bg, c.ink, mode === 'dark' ? 0.14 : 0.08) : c.bg, r = readable(c, box);
  return { box, ink: r.ink, muted: r.muted, accent: r.accent, onAccent: r.onAccent, line: r.line, hl: r.hl };
}
/** Settings -> one flat theme. `inst` is an entry of institutes.yml, or null. */
export function pickTheme(meta = {}, inst = null) {
  const want = String(meta.template ?? 'quiet').toLowerCase().trim();
  const id = THEMES[want] ? want : ALIAS[want] ?? 'quiet';
  const base = THEMES[id];
  const mode = ['light', 'dark'].includes(String(meta.mode).toLowerCase()) ? String(meta.mode).toLowerCase() : base.defaultMode;
  const palette = paletteIn(id, meta), set = coloursOf(id, palette), c = { second: null, card: base[mode].card, ...set[mode] };
  const accent = hex((mode === 'dark' ? meta['accent-dark'] : null) ?? meta.accent ?? (palette ? null : (mode === 'dark' ? inst?.['accent-dark'] : null) ?? inst?.accent)); // a palette is chosen for this talk, so it goes before the institute
  if (accent) c.accent = accent;
  for (const k of ['ink', 'muted']) { const v = hex(meta[k === 'ink' ? 'text' : k]); if (v) c[k] = v; }
  c.onAccent = contrast('#ffffff', c.accent) >= contrast('#111111', c.accent) ? '#ffffff' : '#111111';
  // marks sit on the figure card, which is white, so they need a colour that shows there
  c.mark = contrast(c.accent, c.card) >= 3 ? c.accent : set.light.accent;
  const { light, dark, about, ...rest } = base;
  const captions = String(meta.captions ?? '').toLowerCase(); if (CAPTIONS[captions]) rest.captions = captions; rest.capbox = captionLook(id, rest.captions, palette).capbox;
  return { ...rest, id, mode, palette, ...c, known: want in THEMES || want in ALIAS, oddPalette: meta.palette && !palette ? String(meta.palette) : null };
}
