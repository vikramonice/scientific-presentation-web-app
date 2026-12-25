import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeck, parseFig, parseMark, parseTime, parsePhotos, photoList, parseBackground, withCrop, TINTS } from '../src/core/parse.js';
import { buildPages, wordCount } from '../src/core/expand.js';
import { parseBib, shortCite, footCite, fullCite } from '../src/core/bib.js';
import { inline, block, math } from '../src/core/inline.js';
import { parseFigures, writeFigures, findFigure, figureView, detectPanels } from '../src/core/figures.js';
import { compose } from '../src/core/emit.js';
import { THEMES, pickTheme, contrast, tintOf, backgroundLook } from '../src/core/themes.js';
import { PALETTES } from '../src/core/palettes.js';
import { arrange } from '../src/core/collage.js';
import { inkOver, GRID } from '../src/core/tone.js';
import { jpegSize, withoutTraces } from '../src/core/jpeg.js';

const cx = { cite: (k, n) => (n ? `<${k}>` : `^${k}^`), problem() {}, mathLang: 'latex' };
const kinds = (md) => parseDeck(md).slides.map((s) => s.items.map((i) => i.k).join(','));
const files = (t = {}, im = {}) => ({ texts: new Map(Object.entries(t)), images: new Map(Object.entries(im)) });

test('plain paragraphs are notes, marked lines show', () => {
  const s = parseDeck('# Head\n\nspoken\n\n> shown\n\ttabbed\n\n- a spoken list\n').slides[0];
  assert.deepEqual(s.items.map((i) => i.k), ['h', 'text']);
  assert.equal(s.items[1].md, 'shown\ntabbed');
  assert.match(s.notes.join('\n'), /spoken[\s\S]*- a spoken list/);
});
test('front matter, and a deck that merely opens with a separator', () => {
  assert.equal(parseDeck('---\ntitle: A\n---\n# x').meta.title, 'A');
  assert.equal(parseDeck('---\n# one\n---\n# two').slides.length, 2);
  assert.equal(parseDeck('---\ntitle: [a\n---\n# x').problems.length, 1);
  assert.equal(parseDeck('# x\r\n---\r\n# y\r\n').slides.length, 2);
});
test('maths, tables and code are visible without a marker', () => {
  assert.deepEqual(kinds('$$ a = b $$\n---\n$$\na\n$$\n---\n| a | b |\n|---|---|\n| 1 | 2 |\n---\n```py\nx\n---\n```'), ['eq', 'eq', 'text', 'code']);
});
test('unclosed maths does not swallow the talk', () => {
  const d = parseDeck('$$\na\n---\n# next');
  assert.equal(d.slides.length, 2); assert.equal(d.slides[0].problems.length, 1);
});
test('figure lines', () => {
  assert.deepEqual(parseFig('Fig2 panel b "Cap"').item, { k: 'fig', ref: 'Fig2', marks: [], panel: ['b'], caption: 'Cap' });
  assert.deepEqual(parseFig('Fig2 reveal a b c').item.reveal, ['a', 'b', 'c']);
  assert.deepEqual(parseFig('Fig2 zoom 60,50 3x').item.zoom.w, 100 / 3);
  assert.equal(parseFig('Fig2 sideways').bad.length, 1);
  assert.equal(parseDeck('![A cap](my fig.png){width 50%}').slides[0].items[0].ref, 'my fig.png');
});
test('marks', () => {
  assert.equal(parseMark('arrow', '1,2 > 3,4 "x y" red').item.pts.length, 2);
  assert.equal(parseMark('circle', '5,5 "614 m"').item.text, '614 m');
  assert.ok(parseMark('circle', 'here').bad);
  assert.deepEqual(parseMark('dim', 'except a,b').item.panels, ['a', 'b']);
  assert.equal(parseTime('1m30s'), 90); assert.equal(parseTime('30s'), 30); assert.equal(parseTime('soon'), null);
});
test('a path or an unknown command in the notes stays in the notes', () => {
  const s = parseDeck('/data/raw/x is where it lives\n/unknown thing').slides[0];
  assert.equal(s.notes.length, 2); assert.equal(s.problems.length, 1);
});

test('again repeats and gets a new number, build shares it', () => {
  const r = buildPages('# A\n> one\n--- build\n> two\n--- again\n---\n# B');
  assert.deepEqual(r.pages.map((p) => p.n), [1, 1, 2, 3]);
  assert.equal(r.total, 3);
  assert.equal(r.pages[1].items.filter((i) => i.k === 'text').length, 2);
  assert.equal(r.pages[0].items.length, 2, 'the first slide is untouched');
});
test('build replaces a heading or figure, keeps marks on the same figure, can drop and replace', () => {
  const p = buildPages('# A\n/fig F\n/circle 1,1\n--- build\n# B\n/fig F zoom 1,1 5x5\n--- build\n/fig G\n--- build\n/drop fig\n> old\n--- build\n/replace "old" "new"').pages;
  assert.equal(p[1].items.filter((i) => i.k === 'h')[0].md, 'B');
  assert.equal(p[1].items.filter((i) => i.k === 'mark').length, 1);
  assert.equal(p[2].items.filter((i) => i.k === 'mark').length, 0);
  assert.equal(p[3].items.some((i) => i.k === 'fig'), false);
  assert.equal(p[4].items.find((i) => i.k === 'text').md, 'new');
});
test('repeating a named slide', () => {
  const p = buildPages('# One\n---\n# Two\n--- again one\n--- again nowhere').pages;
  assert.equal(p[2].items[0].md, 'One');
  assert.ok(p[3].problems.length || buildPages('# One\n--- again nowhere').problems.length);
});
test('reveal gives one page per panel, one number, notes once; a build after it is complete', () => {
  const p = buildPages('# A\n/fig F reveal a b c\nsay\n--- build\n/dim except b').pages;
  assert.deepEqual(p.map((x) => x.n), [1, 1, 1, 1]);
  assert.deepEqual(p.map((x) => x.items[1].shown?.upto), [1, 2, 3, undefined]);
  assert.equal(p[1].notes.length, 0);
});
test('backup slides have no number and do not count', () => {
  const r = buildPages('# A\n---\n# B\n--- backup\n# C\n---\n# D');
  assert.deepEqual(r.pages.map((p) => p.n), [1, 2, null, null]); assert.equal(r.total, 2);
});
test('versions keep untagged slides', () => {
  const md = '# A\n---\n# B\n/tags long\n--- build\n> x\n---\n# C\n/tags short long';
  assert.equal(buildPages(md, { version: 'short' }).pages.length, 2);
  assert.equal(buildPages(md, { version: 'long' }).pages.length, 4);
  assert.deepEqual(buildPages(md).tags, ['long', 'short']);
});
test('include by name, whole, with builds, and without endless loops', () => {
  const load = (n) => ({ lib: { path: 'x/lib.md', text: '# P\n---\n# Q\nhi\n--- build\n> q2\n---\n/include self' }, self: { path: 'self.md', text: '/include self' } })[n.toLowerCase()] ?? null;
  assert.deepEqual(buildPages('/include Lib#q', { load }).pages.map((p) => [p.n, p.from.path]), [[1, 'x/lib.md'], [1, 'x/lib.md']]);
  assert.equal(buildPages('/include Nope', { load }).problems[0].level, 'error');
  assert.ok(buildPages('/include self', { load }).pages.length >= 1);
});

test('BibTeX: accents, braces, dates, many authors', () => {
  const b = parseBib('@comment{x}\n@article{a, author = {M{\\"u}ller, Bj{\\o}rn and {The Team} and C. Lee}, title={On {ICE} \\& snow}, journal="TC", date={2021-05}, doi={https://doi.org/10.1/x_y}}\n@book{b, author={One, A. and Two, B.}, year=1999}\n@misc{c, author={Solo, A. and others}, year={2001}}');
  assert.equal(shortCite(b.get('a')), 'Müller et al. (2021)');
  assert.equal(b.get('a').title, 'On ICE & snow'); assert.equal(b.get('a').doi, '10.1/x_y');
  assert.equal(shortCite(b.get('b'), true), 'One & Two, 1999');
  assert.equal(shortCite(b.get('c')), 'Solo et al. (2001)');
  assert.equal(footCite(b.get('a')), 'Müller et al. (2021), TC');
  assert.match(fullCite(b.get('b')), /One A\., Two B\./);
});

test('inline text is safe in Typst', () => {
  assert.equal(inline('a # $5 and $6 [x] <y> // z', cx), 'a \\# \\$5 and \\$6 \\[x\\] \\<y\\> \\/\\/ z');
  assert.equal(inline('**b** *i* `c"` H~2~O', cx), '#strong[b]; #emph[i]; #raw("c\\""); H#sub[2];O');
  assert.equal(inline('[@a; @b] and @c', cx), '^a^#super[,];^b^ and <c>');
  assert.equal(inline('me@x.org', cx), 'me\\@x.org');
  assert.equal(inline('- not a list', cx), '#str("-"); not a list');
  assert.equal(inline('snake_case_name', cx).includes('emph'), false);
});
test('blocks', () => {
  assert.equal(block('- a\n  - b\n- c', cx), '#list([a\n#list([b])\n], [c])\n');
  assert.match(block('3. x', cx), /enum\(start: 3/);
  assert.match(block('| a | b |\n|---|---|\n| T | −614 |', cx), /\(left, right,\)/);
});
test('LaTeX maths', () => {
  assert.equal(math('\\frac{a}{b}'), 'a/b');
  assert.equal(math('x^2', 'typst'), 'x^2');
});

const imgs = new Map([['talks/figures/Fig2_trough.png', { w: 1000, h: 500 }], ['Fig2_trough.png', { w: 9, h: 9 }], ['talks/Fig20.png', { w: 5, h: 5 }]]);
test('figures are found by short name, nearest first', () => {
  assert.equal(findFigure('Fig2', 'talks', imgs, new Map()).path, 'talks/figures/Fig2_trough.png');
  assert.equal(findFigure('fig20', 'talks', imgs, new Map()).path, 'talks/Fig20.png');
  assert.equal(findFigure('Fig3', 'talks', imgs, new Map()), null);
});
test('figures.yml survives a round trip', () => {
  const a = parseFigures('Fig2:\n  file: x.png\n  credit: "A: b"\n  panels: {a: "0,0 50x50"}\n');
  assert.deepEqual(parseFigures(writeFigures(a)), a);
  assert.ok(parseFigures('a: [').error);
});
test('views: panel, zoom inside a panel, dim', () => {
  const fig = { panels: { a: { x: 0, y: 0, w: 50, h: 100 }, b: { x: 50, y: 0, w: 50, h: 100 } } };
  assert.deepEqual(figureView({ panel: ['b'] }, fig, [], assert.fail).view, fig.panels.b);
  assert.deepEqual(figureView({ zoom: { panel: 'b', x: 50, y: 50, w: 20, h: 20 } }, fig, [], assert.fail).view, { x: 70, y: 40, w: 10, h: 20 });
  assert.deepEqual(figureView({}, fig, [parseMark('dim', 'except b').item], assert.fail).keep, [fig.panels.b]);
  let said = ''; figureView({ ref: 'F', panel: ['z'] }, fig, [], (t) => { said = t; }); assert.match(said, /no panel "z"/);
});
test('panel detection on a 2 x 2 grid', () => {
  const ink = (x, y) => (x % 100 > 8 && x % 100 < 92) && (y % 100 > 8 && y % 100 < 92);
  const r = detectPanels(200, 200, ink);
  assert.equal(r.length, 4); assert.ok(r[0].x < 10 && r[1].x > 50 && r[2].y > 50);
});

test('compose: credits follow the figure, references collect, missing things are reported', () => {
  const md = '# A\n/credit F Me (2020)\n/fig F\n---\n# B\n> cite [@k] [@nope]\n/fig Missing\n---\n/references';
  const d = compose(md, files({ 'r.bib': '@article{k, author={Ab, C.}, year={2001}, title={T}}' }, { 'F.png': { w: 10, h: 10 } }), { path: 't.md' });
  assert.match(d.pages[0].src, /Figure: Me \(2020\)/);
  assert.equal(d.refs.length, 1);
  assert.deepEqual(d.problems.map((p) => p.text), ['Citation @nope is not in the bibliography', 'Figure "Missing" was not found in this folder']);
});
test('long reference lists continue on more pages under one number', () => {
  const bib = Array.from({ length: 10 }, (_, i) => `@article{k${i}, author={A${i}, B}, year={2001}, title={T}}`).join('\n');
  const d = compose('# A\n> ' + Array.from({ length: 10 }, (_, i) => `[@k${i}]`).join(' ') + '\n---\n/references', files({ 'r.bib': bib }), { path: 't.md' });
  assert.deepEqual(d.pages.map((p) => p.n), [1, 2, 2]);
});
test('an edit changes only its own slide', () => {
  const md = Array.from({ length: 5 }, (_, i) => `# S${i}\n> text ${i}`).join('\n---\n');
  const a = compose(md, files(), { path: 't.md' }), b = compose(md.replace('text 3', 'texts 3'), files(), { path: 't.md' });
  assert.deepEqual(a.pages.map((p, i) => p.src === b.pages[i].src), [true, true, true, false, true]);
});
test('institutes give name and colour', () => {
  const d = compose('---\ninstitute: npc\n---\n/title', files({ 'institutes.yml': 'npc:\n  name: Polar Centre\n  accent: "#123456"\n' }), { path: 'a/t.md' });
  assert.equal(d.theme.accent, '#123456'); assert.match(d.pages[0].src, /Polar Centre/);
});
const LOOKS = (id) => [undefined, ...Object.keys(PALETTES[id].list)];
test('every template and palette is readable in both modes', () => {
  for (const id of Object.keys(THEMES)) for (const palette of LOOKS(id)) for (const mode of ['light', 'dark']) {
    const c = pickTheme({ template: id, mode, palette }), at = `${id} ${palette} ${mode}`; assert.equal(c.palette ?? undefined, palette);
    assert.ok(contrast(c.ink, c.bg) >= 10, at); assert.ok(contrast(c.ink, c.hl) >= 5.5, at + ' highlight'); if (c.second) assert.ok(contrast(c.second, c.bg) >= 3, at + ' second'); assert.ok(contrast(c.muted, c.bg) >= 4.5, id + mode + 'muted');
    assert.ok(contrast(c.accent, c.bg) >= 4.5, id + mode + 'accent'); assert.ok(contrast(c.onAccent, c.accent) >= 4.5, id + mode + 'solid');
    assert.ok(contrast(c.mark, c.card) >= 3, id + mode + 'mark');
  }
});
test('a palette goes before the institute, an own accent before both, and an odd name is reported', () => {
  const inst = { accent: '#123456' }, own = PALETTES.quiet.list.verdigris.light.accent;
  assert.equal(pickTheme({}, inst).accent, '#123456'); assert.equal(pickTheme({ palette: 'Verdigris' }, inst).accent, own);
  assert.equal(pickTheme({ palette: 'verdigris', accent: '#654321' }, inst).accent, '#654321');
  const d = compose('---\ntemplate: quiet\npalette: lajolla\n---\n## A\n> - b\n', files(), { path: 't.md' }); assert.match(d.problems.map((x) => x.text).join(), /no palette "lajolla".*verdigris/);
});
test('words are counted without markup', () => assert.equal(wordCount(['Hello **big** world [@x2020].', '- 5 m']), 5));

// ---- photos and backgrounds ----
const PIX = { 'camp.jpg': { w: 1500, h: 1000 }, 'drill.jpg': { w: 800, h: 1000 }, 'my ship.jpg': { w: 1600, h: 900 } };
const one = (md, i = 0, meta = '') => { const d = compose(`---\ntemplate: quiet\n${meta}---\n${md}`, files({}, PIX), { path: 't.md' }); return { ...d, p: d.pages[i], src: d.pages[i].src }; };
test('photos: names, captions, quotes and options', () => {
  const has = (n) => ['my ship'].includes(n), list = (s) => photoList(parsePhotos(s), has);
  assert.deepEqual(list('camp "Our camp"'), { list: [{ ref: 'camp', at: undefined, crop: undefined, n: 0 }], caption: 'Our camp' });
  assert.deepEqual(list('camp, "my ship" drill "All"').list.map((x) => x.ref), ['camp', 'my ship', 'drill']);
  assert.equal(list('camp drill "All"').caption, 'All');
  const each = list('camp "A" drill "B"'); assert.deepEqual(each.list.map((x) => x.caption), ['A', 'B']); assert.equal(each.caption, undefined);
  assert.deepEqual(list('camp 30,60 drill').list[0].at, { x: 30, y: 60 });
  const p = parsePhotos('camp right top whole'); assert.deepEqual([p.side, p.at, p.whole, p.toks.length], ['right', 'top', true, 1]);
});
test('a photo or full figure keeps its caption, credit and marks', () => {
  const a = one('/photos camp "Our camp"\n/credit camp Ann (2024)\n/circle 50,50 5');
  assert.equal(a.p.kind, 'full'); assert.match(a.src, /plate: .*cap: \[Our camp\]/); assert.match(a.src, /Photo: Ann \(2024\)/); assert.match(a.src, /m: "circle"/); assert.deepEqual(a.problems, []);
  assert.match(one('/fig camp full "Words"').src, /cap: \[Words\]/);
  assert.match(one('/photos camp drill\n/caption Both').src, /cap: \[Both\]/);
  assert.match(one('/photos camp nope').problems[0].text, /"nope" was not found/);
  assert.match(one('/photos camp\n> more').problems[0].text, /left/);
});
test('photos beside text, behind a title, and changed in a build', () => {
  const a = one('## Hi\n/photos drill right\n> text'); assert.equal(a.p.kind, 'content'); assert.match(a.src, /side: "right"/); assert.deepEqual(a.problems, []);
  const b = one('/title\n/photos camp'); assert.equal(b.p.kind, 'title'); assert.match(b.src, /back: \(fig:/); assert.doesNotMatch(b.src, /plate:/);
  const c = one('/photos camp "A"\n--- build\n/photos camp drill "B"\n--- build\n/drop photos', 1); assert.match(c.src, /cap: \[B\]/); assert.doesNotMatch(c.pages[2].src, /plate:/);
});
test('a collage fills its area in order, without overlap or tiny photos', () => {
  for (const n of [2, 3, 4, 5, 6, 8]) {
    const cells = arrange(Array.from({ length: n }, (_, i) => [1.5, 0.75, 1.78][i % 3]), 16 / 9);
    assert.equal(cells.length, n); assert.ok(Math.abs(cells.reduce((s, c) => s + c[2] * c[3], 0) - 1) < 0.01);
    assert.ok(Math.min(...cells.map((c) => c[2] * c[3])) > 0.2 / n, `${n} photos`); assert.ok(cells.every((c) => c[0] + c[2] < 1.001 && c[1] + c[3] < 1.001));
  }
});
test('backgrounds: one slide, from here on, builds, whole talk', () => {
  const md = '# A\n---\n# B\n/background ice from here\n---\n# C\n---\n# D\n/background clay\n--- build\n> more\n---\n# E\n---\n# F\n/background normal from here\n---\n# G';
  const bg = one(md).pages.map((p) => /look: \(bg: rgb\("(#\w+)"\)/.exec(p.src)?.[1] ?? '');
  assert.equal(bg[0], ''); assert.ok(bg[1] && bg[1] === bg[2] && bg[2] === bg[5]); assert.ok(bg[3] && bg[3] === bg[4] && bg[3] !== bg[2]); assert.deepEqual(bg.slice(6), ['', '']);
  assert.equal(one('# A', 0, 'background: "#0a2540"\n').theme.mode, 'dark');
  assert.equal(one('# A', 0, 'background: sand\n').theme.bg, tintOf('quiet', 'sand', 'light'));
  assert.match(one('# A', 0, 'background: camp\n').src, /back: \(fig:/);
  assert.match(one('# A\n/background bleu').problems[0].text, /not a photo in this folder, nor a colour/);
});
test('words stay readable on every background, in every template and palette', () => {
  for (const template of Object.keys(THEMES)) for (const palette of LOOKS(template)) for (const mode of ['light', 'dark']) {
    const meta = { template, mode, palette }, theme = pickTheme(meta);
    for (const b of [...TINTS.flatMap((t) => [t, `dark ${t}`, `light ${t}`]), 'dark', 'light', 'accent', '#888888', '#ffcc00', '#0a2540']) {
      const l = backgroundLook(meta, null, theme, parseBackground(b)), at = `${template} ${palette} ${mode} ${b}`;
      assert.ok(contrast(l.ink, l.bg) >= (b === '#888888' || b === 'accent' ? 4.5 : 6), at + ' ink'); if (b !== '#888888') assert.ok(contrast(l.muted, l.bg) >= 4.5 && contrast(l.accent, l.bg) >= 4.5, at);
    }
  }
});
test('phone photos: turned upright, and freed of place and device', () => {
  // a 40 x 20 picture with orientation 6, a camera name and a comment
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 2, 0, 0x0f, 1, 2, 0, 4, 0, 0, 0, 0x43, 0x41, 0x4d, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0];
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2, ...exif, 0xff, 0xfe, 0, 5, 1, 2, 3, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 40, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 9, 9, 0xff, 0xd9]);
  assert.deepEqual(jpegSize(jpg), { w: 20, h: 40, turned: true });
  const bare = withoutTraces(jpg); assert.deepEqual(jpegSize(bare), { w: 20, h: 40, turned: true });
  assert.doesNotMatch(String.fromCharCode(...bare), /CAM/); assert.deepEqual([...bare.slice(-17)], [...jpg.slice(-17)]); assert.equal(withoutTraces(bare).length, bare.length);
});
test('a caption may lie on a photo, never on a figure', () => { assert.match(one('/fig camp full "W"').src, /photo: false/); assert.match(one('/photos camp "W"').src, /photo: true/); });

// ---- words with a background, crops, laptop and phone ----
test('words and captions get their own background, one slide or the whole talk', () => {
  const a = one('## Hi\n/background camp\n/text dark\n> more'); assert.match(a.src, /words: \(box: /); assert.match(a.src, /veil: 0[,)]/); assert.deepEqual(a.problems, []);
  assert.doesNotMatch(one('## Hi\n/background camp\n> more').src, /veil: 0[,)]/);
  const c = one('/photos camp "W"\n/captions light'); assert.match(c.src, /captions: "light", capbox: \(bg:/); assert.equal(c.p.look.captions, 'light');
  assert.match(one('/photos camp "W"\n/captions dark\n--- build\n/caption More', 1).src, /captions: "dark"/);
  const t = 'text: dark\ncaptions: light\n', w = one('## Hi\n> a\n---\n## Ho\n/text normal\n> b', 0, t); assert.match(w.src, /words: \(box/); assert.doesNotMatch(w.pages[1].src, /words: \(box/);
  assert.match(one('# A\n/text blue').problems[0].text, /needs one of: dark, light, none, normal/);
  for (const template of Object.keys(THEMES)) for (const on of ['dark', 'light']) { const m = /words: \(box: rgb\("(#\w+)"\), ink: rgb\("(#\w+)"\), muted: rgb\("(#\w+)"\)/.exec(one(`## Hi\n/text ${on}\n> x`, 0, `template: ${template}\n`).src); assert.ok(contrast(m[1], m[2]) > 7 && contrast(m[1], m[3]) > 4.4, `${template} ${on}`); }
});
test('words without a background are white or black, whichever the photo allows', () => {
  const snow = Array(GRID * GRID).fill(0.9), night = Array(GRID * GRID).fill(0.02), half = snow.map((v, i) => (i < 32 ? 0.02 : 0.9));
  assert.equal(inkOver(snow, { x: 0, y: 0, w: 100, h: 100 }).ink, '#111111'); assert.equal(inkOver(night, { x: 0, y: 0, w: 100, h: 100 }).ink, '#ffffff'); assert.ok(inkOver(half, { x: 0, y: 0, w: 100, h: 100 }).worst < 3);
  assert.equal(inkOver(half, { x: 0, y: 85, w: 60, h: 15 }).ink, '#111111'); assert.equal(inkOver(null, { x: 0, y: 0, w: 1, h: 1 }).ink, '#ffffff');
  const d = compose('/photos camp "W"\n/captions none\n---\n# A\n/background camp\n/text none', files({}, { 'camp.jpg': { w: 1500, h: 1000, tone: half } }), { path: 't.md' });
  assert.match(d.pages[0].src, /ink: "?(rgb\(")?#111111/); assert.match(d.problems.map((p) => p.text).join(), /hard to read/);
});
test('a crop is written into the line and read back', () => {
  const r = { x: 10, y: 20, w: 60, h: 50 };
  assert.equal(withCrop('/photos camp "Our camp"', 0, r), '/photos camp crop 10,20 60x50 "Our camp"');
  assert.equal(withCrop('/photos camp 30,60 drill "B" right', 1, r), '/photos camp 30,60 drill crop 10,20 60x50 "B" right');
  assert.equal(withCrop('/photos camp crop 1,2 30x40 "A" whole', 0, null), '/photos camp "A" whole');
  assert.equal(withCrop('/background dark "my ship" 40% from here', 0, r), '/background dark "my ship" crop 10,20 60x50 40% from here');
  assert.equal(withCrop(withCrop('/fig camp left', 0, r), 0, { ...r, x: 0 }), '/fig camp left crop 0,20 60x50');
  for (const md of ['/photos camp crop 10,20 60x50 "W"', '# A\n/background camp crop 10,20 60x50', '## A\n/fig camp crop 10,20 60x50\n/source x']) { const p = one(md); assert.match(p.src, /v: \(10, 20, 60, 50/); assert.deepEqual(p.p.imgs[0].cut, { key: 'camp.jpg|10,20,60,50', ...r }); assert.deepEqual(p.problems, []); }
  assert.equal(one('/fig camp crop 10,20 60x50\n/circle 30,40 5').p.imgs[0].cut, null); // marks count from the whole picture
});
test('one text, two shapes: the other one never changes the main one', () => {
  const md = '## Hi\n/photos camp right\n> text\n---\n/photos camp "W"\n---\n## Two\n/left A\n> - a\n/right B\n> - b', get = (o, meta = '') => compose(`---\ntemplate: quiet\n${meta}---\n${md}`, files({}, PIX), { path: 't.md', ...o });
  const a = get({}), b = get({ format: 'phone' }), c = get({}, 'format: phone\n');
  assert.deepEqual([a.main, a.format, a.size.w], ['laptop', 'laptop', 960]); assert.deepEqual([b.main, b.format, b.size.w, b.size.h], ['laptop', 'phone', 540, 960]); assert.deepEqual([c.main, c.format], ['phone', 'phone']);
  assert.match(b.pages[1].src, /whole: true/); assert.match(a.pages[1].src, /whole: false/); assert.match(c.pages[1].src, /whole: false/); assert.equal(get({ format: 'laptop' }, 'format: phone\n').size.w, 960);
  assert.equal(get({}).pages[0].src, a.pages[0].src);
});
test('notes for the phone: one page a click, a step keeps the words being said', () => {
  const s = one('# A\nSay this.\n--- build\n> more\n---\n# B').pocketDoc(), pages = s.split('#pocket-page(').slice(1);
  assert.equal(pages.length, 3); assert.match(pages[0], /Say this[\s\S]*old: false[\s\S]*next: "Next step"/); assert.match(pages[1], /Say this[\s\S]*old: true[\s\S]*next: "Next: B"/); assert.doesNotMatch(pages[2], /Say this/); assert.match(pages[2], /next: none/);
});
