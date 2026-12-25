// The five templates. Typst receives these values as they are, so the checker,
// the interface and the slides all share one source for colours and sizes.
// Sizes are in points on a 960 x 540 slide (the same scale as a 13.3 inch PowerPoint slide).
export const THEMES = {
  quiet: {
    label: 'Quiet', about: 'IBM Plex Sans and Plex Mono. Calm, left-aligned, lots of space.',
    head: 'IBM Plex Sans', body: 'IBM Plex Sans', mono: 'IBM Plex Mono', small: 'IBM Plex Mono',
    headWeight: 600, boldWeight: 600, headSize: 34, bodySize: 25, footSize: 12, pad: 56, statement: 'left', titleAt: 'bottom', solid: [], tracking: -0.01, defaultMode: 'light',
    light: { bg: '#ffffff', ink: '#17191e', muted: '#5d6470', accent: '#1f5fbf', line: '#dfe3e8', card: '#ffffff', hl: '#fff0a8' },
    dark: { bg: '#14161a', ink: '#eceef1', muted: '#9aa2ae', accent: '#7fb0ff', line: '#30353d', card: '#ffffff', hl: '#5a4a00' },
  },
  editorial: {
    label: 'Editorial', about: 'Source Serif 4 and Inter. Reads like a good journal.',
    head: 'Source Serif 4', body: 'Inter', mono: 'IBM Plex Mono', small: 'Inter',
    headWeight: 600, boldWeight: 600, headSize: 38, bodySize: 23, footSize: 12, pad: 64, statement: 'center', titleAt: 'center', solid: [], tracking: -0.012, defaultMode: 'light',
    light: { bg: '#fbf9f4', ink: '#211d1a', muted: '#6b635b', accent: '#9b2d20', line: '#e3ddd2', card: '#ffffff', hl: '#f7e3a1' },
    dark: { bg: '#1c1917', ink: '#f1ece4', muted: '#aba196', accent: '#f0917f', line: '#3b3531', card: '#ffffff', hl: '#5b4513' },
  },
  field: {
    label: 'Field', about: 'Space Grotesk on dark. Made for maps and radargrams.',
    head: 'Space Grotesk', body: 'Space Grotesk', mono: 'IBM Plex Mono', small: 'Space Grotesk',
    headWeight: 700, boldWeight: 700, headSize: 32, bodySize: 24, footSize: 12, pad: 40, statement: 'bottom', titleAt: 'bottom', solid: [], tracking: -0.02, defaultMode: 'dark',
    light: { bg: '#ffffff', ink: '#0a0a0a', muted: '#5b5b5b', accent: '#0b7a4b', line: '#dcdcdc', card: '#ffffff', hl: '#b8f5d0' },
    dark: { bg: '#0b0d0e', ink: '#f1f3f2', muted: '#9ba5a1', accent: '#b8f5d0', line: '#272c2a', card: '#ffffff', hl: '#1f5a3c' },
  },
  plain: {
    label: 'Plain talk', about: 'Atkinson Hyperlegible, large. For big rooms and mixed audiences.',
    head: 'Atkinson Hyperlegible', body: 'Atkinson Hyperlegible', mono: 'IBM Plex Mono', small: 'Atkinson Hyperlegible',
    headWeight: 700, boldWeight: 700, headSize: 42, bodySize: 30, footSize: 14, pad: 52, statement: 'left', titleAt: 'middle', solid: ['section'], tracking: 0, defaultMode: 'light',
    light: { bg: '#ffffff', ink: '#111111', muted: '#555555', accent: '#0047ab', line: '#d8d8d8', card: '#ffffff', hl: '#ffe96b' },
    dark: { bg: '#101418', ink: '#ffffff', muted: '#b4bcc4', accent: '#ffd23f', line: '#333a42', card: '#ffffff', hl: '#665200' },
  },
  poster: {
    label: 'Poster-style', about: 'Fraunces with a strong accent. For short talks that must stick.',
    head: 'Fraunces', body: 'Inter', mono: 'IBM Plex Mono', small: 'Inter',
    headWeight: 800, boldWeight: 600, headSize: 44, bodySize: 24, footSize: 12, pad: 48, statement: 'bottom', titleAt: 'bottom', solid: ['title', 'section', 'big'], tracking: 0, defaultMode: 'light',
    light: { bg: '#fffaf2', ink: '#1b1512', muted: '#6d6058', accent: '#c8350c', line: '#eadfd0', card: '#ffffff', hl: '#ffd9a8' },
    dark: { bg: '#191310', ink: '#fff3e6', muted: '#b9a89b', accent: '#ff8a5c', line: '#3a2f29', card: '#ffffff', hl: '#6b3512' },
  },
};
const ALIAS = { 'plain-talk': 'plain', plaintalk: 'plain', 'poster-style': 'poster', 'plain talk': 'plain' };

const HEX = /^#?([0-9a-f]{6})$/i;
export const hex = (c) => { const m = HEX.exec(String(c ?? '').trim()); return m ? `#${m[1].toLowerCase()}` : null; };
export function luminance(c) {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
export function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

/** Settings -> one flat theme. `inst` is an entry of institutes.yml, or null. */
export function pickTheme(meta = {}, inst = null) {
  const want = String(meta.template ?? 'quiet').toLowerCase().trim();
  const id = THEMES[want] ? want : ALIAS[want] ?? 'quiet';
  const base = THEMES[id];
  const mode = ['light', 'dark'].includes(String(meta.mode).toLowerCase()) ? String(meta.mode).toLowerCase() : base.defaultMode;
  const c = { ...base[mode] };
  const accent = hex(mode === 'dark' ? meta['accent-dark'] ?? inst?.['accent-dark'] ?? meta.accent ?? inst?.accent : meta.accent ?? inst?.accent);
  if (accent) c.accent = accent;
  for (const k of ['bg', 'ink', 'muted']) { const v = hex(meta[k === 'bg' ? 'background' : k === 'ink' ? 'text' : k]); if (v) c[k] = v; }
  c.onAccent = contrast('#ffffff', c.accent) >= contrast('#111111', c.accent) ? '#ffffff' : '#111111';
  // marks sit on the figure card, which is white, so they need a colour that shows there
  c.mark = contrast(c.accent, c.card) >= 3 ? c.accent : base.light.accent;
  const { light, dark, about, ...rest } = base;
  return { ...rest, id, mode, ...c, known: want in THEMES || want in ALIAS };
}
