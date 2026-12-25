// node test/pdf.mjs <folder> <talk.md> <out.pdf> [slides|handout] [version] [key=value ...]
import fs from 'node:fs';
import { start, composeFolder } from './engine.mjs';
const [dir, file, out, what = 'slides', version = '', ...over] = process.argv.slice(2);
const e = await start();
const { files, deck: d0 } = composeFolder(dir, file, { version });
let deck = d0;
if (over.length) { const t = files.texts.get(file).replace(/^---\n/, '---\n' + over.map((o) => o.replace('=', ': ')).join('\n') + '\n'); const { compose } = await import('../src/core/emit.js'); deck = compose(over.reduce((s, o) => { const k = o.split('=')[0]; let seen = 0; return s.replace(new RegExp(`^${k}:.*\n`, 'gm'), (m) => (seen++ ? '' : m)); }, t), files, { path: file, version, imgPath: (p) => '/img/' + p }); }
e.images(files.bytes);
for (const p of deck.problems) console.log(p.level, p.line + 1, p.text);
console.log(deck.pages.length, 'pages,', deck.total, 'numbered,', deck.seconds, 's');
fs.writeFileSync(out, e.pdf(what === 'handout' ? deck.handoutDoc() : deck.slidesDoc()));
