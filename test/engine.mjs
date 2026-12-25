// Runs the real compiler in Node, for tests and for making PDFs from the command line.
import fs from 'node:fs';
import path from 'node:path';
import init, { TypstCompilerBuilder } from '@myriaddreamin/typst-ts-web-compiler';
import initR, { TypstRendererBuilder } from '@myriaddreamin/typst-ts-renderer';
import { compose } from '../src/core/emit.js';

const root = path.resolve(import.meta.dirname, '..');
export function pngSize(b) {
  if (b[0] === 0x89) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  for (let i = 2; i < b.length;) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }; i += 2 + l; }
}
export function readFolder(dir) {
  const texts = new Map(), images = new Map(), bytes = new Map();
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    const p = path.join(dir, f), rel = f.split(path.sep).join('/');
    if (/\.(md|bib|yml)$/.test(f)) texts.set(rel, fs.readFileSync(p, 'utf8'));
    if (/\.(png|jpe?g)$/i.test(f)) { const b = fs.readFileSync(p); images.set(rel, pngSize(b)); bytes.set(rel, b); }
  }
  return { texts, images, bytes };
}
let engine;
export async function start() {
  if (engine) return engine;
  const w = (p) => fs.readFileSync(path.join(root, 'node_modules/@myriaddreamin', p));
  await init({ module_or_path: w('typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm') });
  await initR({ module_or_path: w('typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm') });
  const b = new TypstCompilerBuilder(); b.set_dummy_access_model();
  for (const f of JSON.parse(fs.readFileSync(path.join(root, 'public/fonts/fonts.json')))) await b.add_raw_font(new Uint8Array(fs.readFileSync(path.join(root, 'public/fonts', f))));
  const c = await b.build(), r = await new TypstRendererBuilder().build();
  c.add_source('/lib.typ', fs.readFileSync(path.join(root, 'src/core/lib.typ'), 'utf8'));
  engine = {
    c, r,
    images(bytes) { for (const [p, b2] of bytes) c.map_shadow('/img/' + p, new Uint8Array(b2)); },
    make(src, fmt) { c.add_source('/m.typ', src); const wd = c.snapshot('/', '/m.typ', undefined); const o = wd.get_artifact(fmt, 2); return { ...o, world: wd }; },
    svg(src) { const o = this.make(src, 0); if (!o.result) throw new Error(JSON.stringify(o.diagnostics)); return r.svg_data(r.session_from_artifact(o.result, 'vector')); },
    pdf(src) { const o = this.make(src, 1); if (!o.result) throw new Error(JSON.stringify(o.diagnostics)); return o.result; },
  };
  return engine;
}
export const composeFolder = (dir, file, opt = {}) => { const f = readFolder(dir); return { files: f, deck: compose(f.texts.get(file), f, { path: file, imgPath: (p) => '/img/' + p, ...opt }) }; };
