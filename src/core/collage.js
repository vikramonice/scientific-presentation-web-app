// Arranges photos so that together they fill an area, trimming each one as little as possible.

function* splits(n, most) { // every way to cut n photos into groups, keeping their order
  if (n === 0) { yield []; return; }
  for (let k = 1; k <= Math.min(n, most); k++) for (const rest of splits(n - k, most)) yield [k, ...rest];
}
/** shapes: width / height of each photo. Returns [x, y, w, h] per photo, as parts of the area. */
export function arrange(shapes, area) {
  const n = shapes.length;
  if (n === 1) return [[0, 0, 1, 1]];
  let best = null;
  const attempt = (sh, ar, turned) => { // in rows; columns are the same thing lying down
    for (const cut of splits(n, n > 6 ? 4 : n)) {
      let i = 0; const rows = cut.map((k) => sh.slice(i, i += k)), wide = rows.map((r) => r.reduce((a, b) => a + b, 0));
      const tall = wide.map((w) => ar / w), sum = tall.reduce((a, b) => a + b, 0); // heights, where the area is 1 high and `ar` wide
      const cells = []; let y = 0;
      rows.forEach((r, k) => { let x = 0; for (const s of r) { const c = [x, y, s / wide[k], tall[k] / sum]; cells.push(turned ? [c[1], c[0], c[3], c[2]] : c); x += c[2]; } y += tall[k] / sum; });
      const sizes = cells.map((c) => c[2] * c[3]);
      const cost = Math.abs(Math.log(sum)) * 1.2 + 0.8 * Math.log((1 / n) / Math.min(...sizes)); // trimmed parts, and photos left tiny
      if (!best || cost < best.cost - 1e-9) best = { cost, cells };
    }
  };
  attempt(shapes, area, false);
  attempt(shapes.map((s) => 1 / s), 1 / area, true);
  return best.cells.map((c) => c.map((v) => Math.round(v * 1e4) / 1e4));
}
