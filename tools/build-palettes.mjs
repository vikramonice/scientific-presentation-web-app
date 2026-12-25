// Makes src/core/palettes.js: node tools/build-palettes.mjs
// Every palette starts from published colours. Only their lightness is moved, and only as far as reading them on a slide needs; the hue stays.
import fs from 'node:fs';
import { THEMES, contrast } from '../src/core/themes.js';

// [name, label, reference of the light accent, of the second colour, of the light paper, of the dark accent, of the dark paper]
const BOOKS = {
  quiet: { from: "Werner's Nomenclature of Colours, the naturalist's colour book that Darwin used on the Beagle", light: 0.045, dark: 0.02, list: [
    ['china', 'China blue', '#383867', '#cd6d57', '#7994b5', '#7994b5', '#383867'],
    ['verdigris', 'Verdigris', '#61ac86', '#dfa837', '#a4b6a7', '#61ac86', '#33431e'],
    ['arterial', 'Arterial red', '#711518', '#719ba2', '#eecfbf', '#cd6d57', '#3f3033'],
    ['sap', 'Sap green', '#7c8635', '#533552', '#f0d696', '#c8c76f', '#33431e'],
    ['imperial', 'Imperial purple', '#584c77', '#ab924b', '#bfbac0', '#8590ae', '#3a2f52'],
    ['orpiment', 'Orpiment', '#d17c3f', '#5c6b8f', '#f3daa7', '#ebbc71', '#4d3635'],
  ] },
  editorial: { from: 'The colours of the geological time chart, set by the Commission for the Geological Map of the World', light: 0.09, dark: 0.025, list: [
    ['cambrian', 'Cambrian', '#7fa056', '#812b92', '#7fa056', '#7fa056', '#7fa056'],
    ['ordovician', 'Ordovician', '#009270', '#cb8c37', '#67a599', '#67a599', '#009270'],
    ['devonian', 'Devonian', '#cb8c37', '#67a599', '#fd9a52', '#cb8c37', '#cb8c37'],
    ['triassic', 'Triassic', '#812b92', '#ffe619', '#812b92', '#812b92', '#812b92'],
    ['jurassic', 'Jurassic', '#34b2c9', '#fd9a52', '#34b2c9', '#34b2c9', '#34b2c9'],
    ['proterozoic', 'Proterozoic', '#f73563', '#34b2c9', '#f73563', '#f73563', '#f73563'],
  ] },
  field: { from: "Fabio Crameri's scientific colour maps, used for maps and sections across the geosciences", light: 0.05, dark: 0.045, list: [
    ['batlow', 'Batlow', '#2b655e', '#e69858', '#2b655e', '#fdb0a9', '#011959'],
    ['lajolla', 'Lajolla', '#c04d49', '#eaa253', '#f5d167', '#eaa253', '#3c2614'],
    ['hawaii', 'Hawaii', '#8a0079', '#9cdd7f', '#aee6fc', '#8bebd2', '#8a0079'],
    ['imola', 'Imola', '#1a33b3', '#ade469', '#5ccb80', '#ade469', '#1a33b3'],
    ['acton', 'Acton', '#8e648e', '#443766', '#d995b8', '#d995b8', '#260d40'],
    ['oslo', 'Oslo', '#184f7f', '#b0a8c2', '#7c97cc', '#7c97cc', '#184f7f'],
  ] },
  plain: { from: "Paul Tol's colour schemes, made with colour-blind readers in mind", light: 0.03, dark: 0.03, list: [
    ['indigo', 'Indigo', '#332288', '#ddcc77', '#88ccee', '#88ccee', '#332288'],
    ['teal', 'Teal', '#009988', '#ee7733', '#44aa99', '#44aa99', '#009988'],
    ['wine', 'Wine', '#882255', '#88ccee', '#cc6677', '#cc6677', '#882255'],
    ['green', 'Green', '#117733', '#ddaa33', '#999933', '#ddcc77', '#117733'],
    ['orange', 'Orange', '#ee7733', '#0077bb', '#ee7733', '#ee7733', '#0077bb'],
    ['purple', 'Purple', '#aa4499', '#44aa99', '#aa4499', '#aa4499', '#332288'],
  ] },
  poster: { from: "Sanzo Wada's colour combinations, Japan, 1933 and 1934. He also won the Oscar for the costumes of Gate of Hell", light: 0.3, dark: 0.05, list: [
    ['lyons', 'Lyons blue, ochre, ivory', '#1c4286', '#e2b540', '#ebd3a2', '#e2b540', '#1c4286'], // 126
    ['pansy', 'Pansy purple, olive ochre', '#7d133a', '#d6b43e', '#fdd4bd', '#d6b43e', '#7d133a'], // 157
    ['benzol', 'Benzol green, jasper red', '#00978d', '#eb5324', '#b5decc', '#eb5324', '#051230'], // 155
    ['dusky', 'Dusky green, chromium green', '#004f46', '#eb5324', '#b4cdc2', '#719470', '#004f46'], // 219
    ['violet', 'Red violet, eosine pink', '#59256a', '#f37f94', '#f9c1ce', '#f37f94', '#59256a'], // 134
    ['russet', "Hay's russet, cameo pink", '#793327', '#5a82b3', '#e0b3b6', '#e0b3b6', '#793327'], // 231
  ] },
};

// ---- OKLCH, so that a colour can get darker or lighter without changing its hue
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function toLch(h) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C: Math.hypot(a, B), H: Math.atan2(B, a) };
}
function rgb({ L, C, H }) {
  const a = C * Math.cos(H), b = C * Math.sin(H), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
function hexOf(c) { let q = { ...c }; while (rgb(q).some((v) => v < -0.0005 || v > 1.0005) && q.C > 0) q.C -= 0.002; return '#' + rgb(q).map((v) => Math.round(Math.min(1, Math.max(0, gam(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, '0')).join(''); }
/** Moves the lightness of `ref` until `ok` holds. */
function until(ref, step, ok) { const c = toLch(ref); for (let i = 0; i < 200; i++) { const h = i ? hexOf(c) : ref; if (ok(h)) return h; c.L += step; if (c.L < 0 || c.L > 1) break; } throw new Error(`no readable version of ${ref}`); }
const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const solid = (c) => Math.max(contrast('#ffffff', c), contrast('#111111', c));

const out = {};
for (const [id, { from, light, dark, list }] of Object.entries(BOOKS)) {
  out[id] = { from, list: {} };
  for (const [name, label, accent, second, paper, accentD, paperD] of list) {
    const t = THEMES[id], hue = toLch(accent).H, ph = toLch(paperD);
    const L = { bg: mix(t.light.bg, hexOf({ ...toLch(paper), L: Math.max(0.8, toLch(paper).L) }), light * (id === 'poster' ? 1 : 1.6)) };
    L.ink = hexOf({ L: 0.215, C: 0.022, H: hue }); L.accent = until(accent, -0.005, (c) => contrast(c, L.bg) >= 4.8 && solid(c) >= 4.7);
    L.muted = until(hexOf({ L: 0.54, C: 0.022, H: hue }), -0.005, (c) => contrast(c, L.bg) >= 5); L.second = until(second, -0.005, (c) => contrast(c, L.bg) >= 3);
    L.line = mix(L.bg, L.ink, 0.13); L.hl = mix(L.bg, hexOf({ ...toLch(second), L: 0.86 }), 0.75);
    const base = toLch(t.dark.bg).L, D = { bg: hexOf({ L: base + (id === 'poster' ? 0.02 : 0.012), C: Math.min(ph.C, dark), H: ph.H }) };
    D.ink = hexOf({ L: 0.955, C: 0.012, H: toLch(accentD).H }); D.accent = until(accentD, 0.005, (c) => contrast(c, D.bg) >= 6 && solid(c) >= 4.7);
    D.muted = until(hexOf({ L: 0.7, C: 0.022, H: ph.H }), 0.005, (c) => contrast(c, D.bg) >= 6); D.second = until(second, 0.005, (c) => contrast(c, D.bg) >= 4);
    D.line = mix(D.bg, D.ink, 0.15); D.hl = until(hexOf({ ...toLch(second), L: 0.45, C: Math.min(0.09, toLch(second).C) }), -0.005, (c) => contrast(c, D.ink) >= 6);
    out[id].list[name] = { label, light: L, dark: D };
  }
}
const js = Object.entries(out).map(([id, b]) => `  ${id}: {\n    from: ${JSON.stringify(b.from)},\n    list: {\n${Object.entries(b.list).map(([n, p]) => `      ${n}: { label: ${JSON.stringify(p.label)},\n        light: ${JSON.stringify(p.light)},\n        dark: ${JSON.stringify(p.dark)} },`).join('\n')}\n    },\n  },`).join('\n');
fs.writeFileSync(new URL('../src/core/palettes.js', import.meta.url), `// Made by tools/build-palettes.mjs from published colours. Change them there.\nexport const PALETTES = {\n${js}\n};\n`);
