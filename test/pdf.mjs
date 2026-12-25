// node test/pdf.mjs <folder> <talk.md> <out.pdf> [slides|handout|pocket] [version] [key=value ...]
import fs from 'node:fs';
import { start, composeFolder } from './engine.mjs';
const [dir, file, out, what = 'slides', version = '', ...rest] = process.argv.slice(2);
const opt = { version }, over = rest.filter((o) => (o.startsWith('shown=') ? ((opt.format = o.slice(6)), false) : true)); // shown=phone makes the other format
const e = await start();
const { files, deck: d0 } = composeFolder(dir, file, opt);
let deck = d0;
if (over.length) { const t = files.texts.get(file).replace(/^---\n/, '---\n' + over.map((o) => o.replace('=', ': ')).join('\n') + '\n'); const { compose } = await import('../src/core/emit.js'); deck = compose(over.reduce((s, o) => { const k = o.split('=')[0]; let seen = 0; return s.replace(new RegExp(`^${k}:.*\n`, 'gm'), (m) => (seen++ ? '' : m)); }, t), files, { path: file, ...opt, imgPath: (p) => '/img/' + p }); }
e.images(files.bytes);
for (const p of deck.problems) console.log(p.level, p.line + 1, p.text);
console.log(deck.pages.length, 'pages,', deck.total, 'numbered,', deck.seconds, 's');
fs.writeFileSync(out, e.pdf(what === 'handout' ? deck.handoutDoc() : what === 'pocket' ? deck.pocketDoc() : deck.slidesDoc()));
