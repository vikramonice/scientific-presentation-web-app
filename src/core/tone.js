// How bright a photo is, in 8 x 8 fields: enough to choose white or black words on it.
export const GRID = 8;
export function toneOf(bitmap) {
  const c = new OffscreenCanvas(GRID, GRID), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, GRID, GRID); g.drawImage(bitmap, 0, 0, GRID, GRID);
  const d = g.getImageData(0, 0, GRID, GRID).data, lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return Array.from({ length: GRID * GRID }, (_, i) => Math.round((0.2126 * lin(d[i * 4]) + 0.7152 * lin(d[i * 4 + 1]) + 0.0722 * lin(d[i * 4 + 2])) * 1000) / 1000);
}
/** White or black for words over part of a photo (in percent of it), and how well the hardest spot reads. */
export function inkOver(tones, r) {
  const seen = (tones ?? []).filter((_, i) => { const x = ((i % GRID) + 0.5) * (100 / GRID), y = (Math.floor(i / GRID) + 0.5) * (100 / GRID); return x > r.x - 6 && x < r.x + r.w + 6 && y > r.y - 6 && y < r.y + r.h + 6; });
  if (!seen.length) return { ink: '#ffffff', worst: 21 };
  const white = Math.min(...seen.map((l) => 1.05 / (l + 0.05))), black = Math.min(...seen.map((l) => (l + 0.05) / 0.056));
  return white >= black ? { ink: '#ffffff', worst: white } : { ink: '#111111', worst: black };
}
