import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeck, parseFig, parseMark, parseTime } from '../src/core/parse.js';
import { buildPages, wordCount } from '../src/core/expand.js';
import { parseBib, shortCite, footCite, fullCite } from '../src/core/bib.js';
import { inline, block, math } from '../src/core/inline.js';
import { parseFigures, writeFigures, findFigure, figureView, detectPanels } from '../src/core/figures.js';
import { compose } from '../src/core/emit.js';
import { THEMES, pickTheme, contrast } from '../src/core/themes.js';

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
test('every template is readable in both modes', () => {
  for (const [id, t] of Object.entries(THEMES)) for (const mode of ['light', 'dark']) {
    const c = pickTheme({ template: id, mode });
    assert.ok(contrast(c.ink, c.bg) >= 10, id); assert.ok(contrast(c.muted, c.bg) >= 4.5, id + mode + 'muted');
    assert.ok(contrast(c.accent, c.bg) >= 4.5, id + mode + 'accent'); assert.ok(contrast(c.onAccent, c.accent) >= 4.5, id + mode + 'solid');
    assert.ok(contrast(c.mark, c.card) >= 3, id + mode + 'mark');
  }
});
test('words are counted without markup', () => assert.equal(wordCount(['Hello **big** world [@x2020].', '- 5 m']), 5));
