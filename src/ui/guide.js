// The writing guide beside the slides: what to type, and a click puts it in.
import { h, fill } from './dom.js';
import { DIRECTIVES } from '../core/parse.js';

// [what it looks like, what it does, how to put it in, which lines are of this kind, shortcut]
const line = (text) => ({ line: text }), start = (prefix) => ({ prefix }), wrap = (a, b = a) => ({ wrap: [a, b] });
const cmd = (k, sample = `/${k}`, about = DIRECTIVES[k].split(':')[0]) => [sample, about, line(/^\/(title|outline|references|skip)$/.test('/' + k) ? `/${k}` : `/${k} `), new RegExp(`^/${k}\\b`, 'i')];
const SECTIONS = [
  ['For you to say', [
    ['Just type', 'Your notes. They never show on a slide', null, /^(?![#>/\t|]|-{3}| {4})\S/],
    ['// text', 'A comment, for you alone', start('// '), /^\/\/(\s|$)/],
  ], 'say'],
  ['On the slide', [
    ['# Title', 'Large heading', start('# '), /^#\s/], ['## Heading', 'Heading', start('## '), /^##\s/],
    ['> Text', 'Text on the slide', start('> '), /^(> ?|\t| {4})(?!\s*([-*+]|\d+\.)\s)/, 'Tab'], ['> - Point', 'List. Two spaces before the dash for a level below', start('> - '), /^(> ?|\t| {4})\s*([-*+]|\d+\.)\s/],
    ['/big 614 m | label', 'Big number', line('/big '), /^\/big\b/i], ['$$ E = mc^2 $$', 'Equation, as in LaTeX', line('$$  $$'), /^\$\$/], ['| a | b |', 'Table', line('| Site | Depth |\n|---|---|\n| A | 614 m |'), /^\s*\|/],
    cmd('left', '/left and /right', 'Two sides to compare'),
  ], 'show'],
  ['Slides', [
    ['---', 'New slide', { slide: '' }, /^-{3,}\s*$/, 'Ctrl Enter'], ['--- build', 'Same slide with one change', { slide: 'build' }, /^-{3,}\s*build/i, 'Ctrl Shift Enter'], ['--- again', 'Same slide once more', { slide: 'again' }, /^-{3,}\s*again/i], ['--- backup', 'Backup slides from here on', { slide: 'backup' }, /^-{3,}\s*backup/i],
    cmd('title', '/title', 'Title slide'), cmd('section', '/section Results', 'Section divider'), cmd('outline', '/outline', 'Outline, from the sections'),
  ]],
  ['Photos', [
    ['/photos camp "Caption"', 'One photo over the whole slide', line('/photos '), /^\/photos?\b/i], ['/photos camp drill ship', 'Several become a collage', line('/photos ')],
    ['/photos camp "A" drill "B"', 'A caption for each', line('/photos ')], ['/photos camp right', 'Photo to the edge, text beside it', line('/photos ')], ['/photos camp 30,60', 'Keep this spot in view when trimmed', line('/photos ')], ['/photos camp whole', 'Show all of it, untrimmed', line('/photos ')], ['/photos camp crop 10,20 60x50', 'Only this part. The Crop button writes it', line('/photos ')],
    ['/caption text', 'Caption for all of them', line('/caption '), /^\/caption\b/i],
  ]],
  ['Background', [
    ['/background ice', 'Also moss, sand, clay, plum, slate', line('/background '), /^\/background\b/i], ['/background dark ice', 'Dark, or light', line('/background dark ')], ['/background #0a2540', 'Any colour', line('/background #')], ['/background camp', 'A photo behind the text', line('/background ')],
    ['/background ice from here', 'This slide and all after it', line('/background ice from here')], ['/background normal', 'Back to the template', line('/background normal')],
  ]],
  ['Colours of the talk', [
    ['palette: name', 'At the top of the talk. Each template has six: tap Style'], ['mode: dark', 'At the top. Or light'],
  ]],
  ['Behind the words', [
    ['/text dark', 'Words on a dark box. Also light, none, normal', line('/text dark'), /^\/text\b/i], ['/captions light', 'The same for the captions', line('/captions light'), /^\/captions\b/i],
  ]],
  ['Figures', [
    ['/fig Fig2', 'Place and fit a figure', line('/fig '), /^\/fig\b/i], ['/fig Fig2 panel b', 'One panel of it', line('/fig ')], ['/fig Fig2 reveal a b c', 'Panels one after another', line('/fig ')], ['/fig Fig2 zoom 60,50 30x30', 'Enlarge a part', line('/fig ')], ['/fig Fig2 inset 60,50 30x30', 'The whole, with a part enlarged', line('/fig ')],
    ['/circle 62,70 6 "text"', 'Circle, from the left and top in percent', line('/circle '), /^\/circle\b/i], ['/arrow 40,30 > 62,70', 'Arrow', line('/arrow '), /^\/arrow\b/i], cmd('box', '/box 50,50 20x10', 'Box'), cmd('label', '/label 50,20 "text"', 'Words on the figure'), cmd('dim', '/dim except b', 'Fade the rest'),
  ]],
  ['Words', [['**bold**', 'Bold', wrap('**')], ['*italic*', 'Italic', wrap('*')], ['==marked==', 'Highlight', wrap('==')], ['H~2~O  m^2^', 'Below and above the line', wrap('~')], ['$v_i$', 'Maths inside a line', wrap('$')]]],
  ['Sources', [['[@key]', 'Citation from your .bib file', wrap('[@', ']')], cmd('source', '/source text', 'Source, for this slide'), cmd('credit', '/credit Fig2 Name', 'Credit, wherever it is used'), cmd('references', '/references', 'Reference list'), cmd('qr', '/qr 10.5194/tc-15-1', 'Code to scan')]],
  ['More', [cmd('time', '/time 30s', 'Extra time on this slide'), cmd('tags', '/tags long', 'Only in this version of the talk'), cmd('name', '/name trough', 'A name, to use the slide again'), cmd('include', '/include Talk#slide', 'A slide from another talk'), cmd('drop', '/drop marks', 'In a build: remove something'), cmd('replace', '/replace "a" "b"', 'In a build: change words'), cmd('layout', '/layout statement', 'Choose the layout yourself'), cmd('skip', '/skip', 'Leave this slide out')]],
];

export class Guide {
  /** onUse(how) puts an entry into the text; onClose hides the panel */
  constructor({ onUse, onClose }) {
    this.rows = [];
    this.list = h('div.glist', {}, SECTIONS.map(([name, items, look], i) => h('details', { open: i < 6 }, h('summary', {}, name), items.map(([sample, about, how, is, key]) => {
      const el = h('button.grow' + (look ? '.' + look : ''), { type: 'button', disabled: !how, onclick: () => onUse(how) }, h('code', {}, sample), key && h('kbd', {}, key), h('span', {}, about));
      if (is) this.rows.push({ is, el }); return el;
    }))));
    this.el = h('aside.guide', { 'aria-label': 'Writing guide' }, h('header', {}, h('b', {}, 'Writing guide'), h('button.x', { 'aria-label': 'Hide the guide', title: 'Hide the guide', onclick: onClose }, '×')), this.list);
  }
  /** Marks the entry that the line under the cursor belongs to. */
  follow(text) { const hit = text.trim() ? this.rows.find((r) => r.is.test(text)) : null; if (hit === this.hit) return; this.hit?.el.classList.remove('now'); this.hit = hit; hit?.el.classList.add('now'); }
}
