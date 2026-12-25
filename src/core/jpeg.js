// The little this app needs to know about JPEG files from cameras and phones.

function* segments(b) { // [marker, start, end] of every part before the picture data
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 0xff) return;
    const m = b[i + 1]; if (m === 0xff) { i++; continue; }
    if (m === 0xda || m === 0xd9) return;
    const end = i + 2 + (b[i + 2] << 8 | b[i + 3]);
    yield [m, i, end]; i = end;
  }
}
function turnIn(b, i, end) { // the orientation tag of an Exif part, 1 to 8
  if (String.fromCharCode(...b.subarray(i + 4, i + 8)) !== 'Exif' || end > b.length) return 0;
  const v = new DataView(b.buffer, b.byteOffset + i + 10, end - i - 10), le = v.getUint16(0) === 0x4949;
  try { const at = v.getUint32(4, le); for (let k = 0, n = v.getUint16(at, le); k < n; k++) if (v.getUint16(at + 2 + k * 12, le) === 0x0112) return v.getUint16(at + 10 + k * 12, le); } catch { /* damaged tag: as it is */ }
  return 0;
}
/** Size as people see it: phones store upright photos lying down, with a note to turn them. */
export function jpegSize(b) {
  let turn = 1;
  for (const [m, i, end] of segments(b)) {
    if (m === 0xe1) turn = turnIn(b, i, end) || turn;
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { if (i + 9 > b.length) return null; const h = b[i + 5] << 8 | b[i + 6], w = b[i + 7] << 8 | b[i + 8]; return turn >= 5 && turn <= 8 ? { w: h, h: w, turned: true } : { w, h }; }
  }
  return null;
}
/** The same picture without what the camera wrote about place, time and device. */
export function withoutTraces(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return b;
  const keep = [b.subarray(0, 2)]; let turn = 1, at = 2, cut = false;
  for (const [m, i, end] of segments(b)) {
    if (m === 0xe1 || m === 0xed || m === 0xfe) { if (m === 0xe1) turn = turnIn(b, i, end) || turn; keep.push(b.subarray(at, i)); at = end; cut = true; }
  }
  if (!cut) return b;
  if (turn > 1) keep.splice(1, 0, new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]));
  keep.push(b.subarray(at));
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0)); let o = 0;
  for (const k of keep) { out.set(k, o); o += k.length; }
  return out;
}
