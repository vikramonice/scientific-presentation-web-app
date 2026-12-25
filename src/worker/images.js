// Reads figure sizes and makes light copies for the preview, away from both the page and the compiler.
// Copies are kept in IndexedDB, so a folder opens quickly the second time.
import { openDB } from '../store/idb.js';

export const LIGHT = 1600; // longest side of a preview copy, in pixels
const db = openDB();

async function sizeOf(file) {
  const b = new Uint8Array(await file.slice(0, 65536).arrayBuffer()), v = new DataView(b.buffer);
  if (b[0] === 0x89 && b[1] === 0x50) return { w: v.getUint32(16), h: v.getUint32(20) };
  if (b[0] === 0x47 && b[1] === 0x49) return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    const all = file.size > 65536 ? new Uint8Array(await file.slice(0, 1 << 21).arrayBuffer()) : b, d = new DataView(all.buffer);
    for (let i = 2; i + 9 < all.length;) {
      if (all[i] !== 0xff) { i++; continue; }
      const m = all[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: d.getUint16(i + 7), h: d.getUint16(i + 5) };
      i += 2 + d.getUint16(i + 2);
    }
  }
  if (/\.svg$/i.test(file.name)) {
    const s = new TextDecoder().decode(b), vb = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s);
    if (vb) return { w: +vb[1], h: +vb[2] };
    const w = /\bwidth=["']([\d.]+)/.exec(s), h = /\bheight=["']([\d.]+)/.exec(s);
    if (w && h) return { w: +w[1], h: +h[1] };
  }
  const bmp = await createImageBitmap(file); const r = { w: bmp.width, h: bmp.height }; bmp.close(); return r;
}

async function lightCopy(file, { w, h }) {
  if (/\.svg$/i.test(file.name) || (Math.max(w, h) <= LIGHT && file.size < 1.5e6)) return null; // light enough already
  const k = Math.min(1, LIGHT / Math.max(w, h));
  const bmp = await createImageBitmap(file, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'high' });
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
  g.fillStyle = '#fff'; if (!/\.png$/i.test(file.name)) g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0); bmp.close();
  // WebP keeps line art crisp at a fraction of the size, and transparency too
  return c.convertToBlob({ type: 'image/webp', quality: 0.9 });
}

const queue = []; let busy = false;
async function work() {
  if (busy) return; busy = true;
  while (queue.length) {
    const { path, file, size, key } = queue.shift();
    try {
      const store = await db;
      let blob = (await store.get('light', key))?.blob;
      if (blob === undefined) { blob = await lightCopy(file, size); await store.put('light', { blob, at: Date.now() }, key); }
      self.postMessage({ t: 'light', path, blob });
    } catch (e) { self.postMessage({ t: 'light', path, blob: null, error: String(e?.message ?? e) }); }
  }
  busy = false;
}

self.onmessage = async ({ data: m }) => {
  if (m.t === 'sizes') {
    const out = [];
    await Promise.all(m.files.map(async ([path, file]) => {
      try { const size = await sizeOf(file); if (size.w > 0 && size.h > 0) { out.push([path, size]); queue.push({ path, file, size, key: `${path}|${file.size}|${file.lastModified}|${LIGHT}` }); } } catch (e) { self.postMessage({ t: 'bad', path, error: String(e?.message ?? e) }); }
    }));
    self.postMessage({ t: 'sizes', id: m.id, sizes: out });
    work();
  }
};
