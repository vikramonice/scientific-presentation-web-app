// The writing side: CodeMirror with a light touch of colour for what shows on the slide,
// and completion for commands, figures, citations and slide names.
import { EditorView, keymap, drawSelection, highlightActiveLine, ViewPlugin, Decoration, WidgetType, placeholder } from '@codemirror/view';
import { EditorState, StateEffect, StateField, RangeSetBuilder, Transaction } from '@codemirror/state';
import { history, historyKeymap, defaultKeymap } from '@codemirror/commands';
import { autocompletion, completionKeymap, acceptCompletion, startCompletion } from '@codemirror/autocomplete';
import { search, searchKeymap } from '@codemirror/search';
import { DIRECTIVES, TINTS, isCommand } from '../core/parse.js';
import { THEMES } from '../core/themes.js';
import { PALETTES } from '../core/palettes.js';

const cls = (n) => Decoration.line({ class: 'l-' + n });
const L = Object.fromEntries(['meta', 'sep', 'h1', 'h2', 'show', 'cmd', 'off', 'note'].map((n) => [n, cls(n)]));

function classify(doc) {
  const out = new Array(doc.lines);
  let i = 1, fence = null;
  if (/^---\s*$/.test(doc.line(1).text)) {
    for (let j = 2; j <= Math.min(doc.lines, 80); j++) if (/^(---|\.\.\.)\s*$/.test(doc.line(j).text)) { if (/^[\w-]+\s*:/.test(doc.line(2).text)) { for (; i <= j; i++) out[i - 1] = 'meta'; } break; }
  }
  for (; i <= doc.lines; i++) {
    const t = doc.line(i).text, b = t.replace(/^(?:> ?|\t| {4})/, '').trim();
    if (fence && !(fence === '$$' && /^-{3,}/.test(t))) { out[i - 1] = 'show'; if (b.endsWith(fence)) fence = null; continue; }
    fence = null;
    if (/^-{3,}[ \t]*(again|build|backup)?[ \t]*#?[\w-]*[ \t]*$/i.test(t)) out[i - 1] = 'sep';
    else if (/^\/\/(\s|$)/.test(t)) out[i - 1] = 'off';
    else if (/^(```|\$\$)/.test(b)) { out[i - 1] = 'show'; const m = b.slice(0, b[0] === '$' ? 2 : 3); if (b.length === m.length || !b.endsWith(m)) fence = m; } else if (/^#\s/.test(t)) out[i - 1] = 'h1';
    else if (/^#{2,3}\s/.test(t)) out[i - 1] = 'h2';
    else if (/^(>|\t| {4})/.test(t) || /^\s*\|.*\|\s*$/.test(t) || /^\s*!\[/.test(t)) out[i - 1] = 'show';
    else { const m = /^\/([a-z]+)\b/i.exec(t); out[i - 1] = m && isCommand(m[1]) ? 'cmd' : 'note'; }
  }
  return out;
}

const setLabels = StateEffect.define();
class Label extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(o) { return o.text === this.text; }
  toDOM() { const s = document.createElement('span'); s.className = 'sep-label'; s.textContent = this.text; return s; }
  ignoreEvent() { return true; }
}
const labels = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    v = v.map(tr.changes);
    for (const e of tr.effects) if (e.is(setLabels)) {
      const b = new RangeSetBuilder();
      for (const [line, text] of e.value) if (line < tr.state.doc.lines) { const l = tr.state.doc.line(line + 1); if (/^-{3,}/.test(l.text)) b.add(l.to, l.to, Decoration.widget({ widget: new Label(text), side: 1 })); }
      v = b.finish();
    }
    return v;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const paint = ViewPlugin.fromClass(class {
  constructor(v) { this.kinds = classify(v.state.doc); this.decorations = this.build(v); }
  update(u) { if (u.docChanged) this.kinds = classify(u.state.doc); if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(v) {
    const b = new RangeSetBuilder();
    for (const { from, to } of v.visibleRanges) for (let p = from; p <= to;) { const l = v.state.doc.lineAt(p); b.add(l.from, l.from, L[this.kinds[l.number - 1]] ?? L.note); p = l.to + 1; }
    return b.finish();
  }
}, { decorations: (x) => x.decorations });

/** ctx(): { figures: [{name, detail, panels}], bib: [[key, short, title]], talks: [name], slidesOf(name) -> [name], tags } */
function completions(ctx) {
  return (c) => {
    const line = c.state.doc.lineAt(c.pos), before = line.text.slice(0, c.pos - line.from);
    const word = (re) => c.matchBefore(re);
    const opt = (label, detail, info) => ({ label, detail, info, apply: label });
    let m;
    if ((m = /^\/([a-z]*)$/i.exec(before))) {
      return { from: line.from, options: Object.entries(DIRECTIVES).map(([k, v]) => ({ label: '/' + k, detail: v.split(':')[0], apply: `/${k}${['title', 'outline', 'references', 'skip'].includes(k) ? '' : ' '}`, type: 'keyword' })), validFor: /^\/[a-z]*$/i };
    }
    if (/@[\w:.+/-]*$/.test(before) && !/\w@[\w:.+/-]*$/.test(before)) {
      const w = word(/@[\w:.+/-]*/); const inside = before[w.from - line.from - 1] === '[';
      return { from: w.from, options: ctx().bib.map(([k, s, t]) => ({ label: '@' + k, detail: s, info: t, apply: inside || /\[[^\]]*$/.test(before) ? '@' + k : '@' + k, type: 'text' })), validFor: /^@[\w:.+/-]*$/ };
    }
    if (/^\/(fig|credit)\s+\S*$/i.test(before)) { const w = word(/\S*/); return { from: w.from, options: ctx().figures.map((f) => ({ ...opt(f.name, f.detail), type: 'class', apply: /\s/.test(f.name) ? `"${f.name}"` : f.name })), validFor: /^\S*$/ }; }
    if ((m = /^\/fig\s+(\S+)\s+(.*)$/i.exec(before))) {
      const f = ctx().figures.find((x) => x.name.toLowerCase() === m[1].toLowerCase()), panels = f?.panels ?? [], w = word(/\S*/), prev = /(\S+)\s+\S*$/.exec(before)?.[1];
      if (['panel', 'reveal', 'step'].includes(prev) || (/(panel|reveal|step)(\s+[a-z]\d?)+\s+\S*$/.test(before) && panels.length)) return panels.length ? { from: w.from, options: panels.map((p) => opt(p, 'panel')) } : null;
      return { from: w.from, options: [opt('panel', 'show one panel'), { ...opt('reveal', 'panels one after another'), apply: `reveal${panels.map((p) => ' ' + p).join('')}` }, { ...opt('step', 'one panel at a time'), apply: `step${panels.map((p) => ' ' + p).join('')}` }, opt('zoom', 'enlarge a detail: zoom 50,50 30x30'), opt('inset', 'whole figure with a detail beside it'), opt('crop', 'crop 0,0 50x50'), opt('full', 'fill the slide'), opt('left', 'figure on the left'), opt('right', 'figure on the right'), opt('width', 'width 60%')] };
    }
    if ((m = /^\/photos?\s+(?:.*\s)?"?(\S*)$/i.exec(before)) && (before.match(/"/g)?.length ?? 0) % 2 === 0) { const w = word(/\S*/), any = /^\/photos?\s+\S+\s/i.test(before); return { from: w.from, options: [...ctx().figures.map((f) => ({ ...opt(f.name, f.detail), type: 'class', apply: /\s/.test(f.name) ? `"${f.name}"` : f.name })), ...(any ? [opt('right', 'photo on the right half'), opt('left', 'photo on the left half'), opt('whole', 'show all of it, untrimmed'), opt('top', 'caption at the top')] : [])], validFor: /^\S*$/ }; }
    if (/^\/background\s+\S*$/i.test(before) || /^\/background\s+(dark|light)\s+\S*$/i.test(before)) return { from: word(/\S*/).from, options: [...TINTS.map((t) => opt(t, 'colour')), ...(/(dark|light)\s+\S*$/i.test(before) ? [] : [opt('dark', 'dark version'), opt('light', 'light version'), opt('accent', 'accent colour'), opt('normal', 'as the template')]), ...ctx().figures.map((f) => ({ ...opt(f.name, 'photo'), apply: /\s/.test(f.name) ? `"${f.name}"` : f.name }))] };
    if (/^\/background\s+.*\s\S*$/i.test(before) && !/from here/i.test(before)) return { from: word(/\S*/).from, options: [opt('from here', 'this slide and all after it')] };
    if ((m = /^\/include\s+(.*)$/i.exec(before))) {
      const [talk, rest] = m[1].split('#'), from = line.from + before.length - (rest ?? talk).length;
      return { from, options: rest === undefined ? ctx().talks.map((t) => opt(t, 'talk')) : ctx().slidesOf(talk).map((s) => opt(s, 'slide')) };
    }
    if (/^\/dim\s+(except\s+)?\S*$/i.test(before)) return { from: word(/\S*/).from, options: [opt('except', 'fade everything else'), ...ctx().figures.flatMap((f) => f.panels).filter((x, i, a) => a.indexOf(x) === i).map((p) => opt(p, 'panel'))] };
    if (/^\/drop\s+\S*$/i.test(before)) return { from: word(/\S*/).from, options: ['marks', 'text', 'heading', 'fig', 'photos', 'source', 'last', 'circle', 'arrow', 'dim'].map((x) => opt(x)) };
    if (/^\/layout\s+\S*$/i.test(before)) return { from: word(/\S*/).from, options: ['statement', 'content', 'full', 'big'].map((x) => opt(x)) };
    if (/^\/(text|captions)\s+\S*$/i.test(before)) return { from: word(/\S*/).from, options: [opt('dark', 'on a dark background'), opt('light', 'on a light background'), opt('none', 'no background'), opt('normal', 'as the template')] };
    if (/^\/tags\s+/i.test(before)) return { from: word(/\S*/).from, options: ctx().tags.map((x) => opt(x, 'version')) };
    if (/^-{3,}\s+\S*$/.test(before)) return { from: word(/\S*/).from, options: [opt('again', 'repeat the slide before'), opt('build', 'repeat it with the change below'), opt('backup', 'from here on: backup slides, no numbers')] };
    if (/^template:\s*\S*$/.test(before)) return { from: word(/\S*/).from, options: Object.entries(THEMES).map(([k, t]) => opt(k, t.label)) };
    if (/^palette:\s*\S*$/.test(before)) return { from: word(/\S*/).from, options: Object.entries(PALETTES[ctx().template]?.list ?? {}).map(([k, p]) => opt(k, p.label)) };
    if (/^mode:\s*\S*$/.test(before)) return { from: word(/\S*/).from, options: [opt('light'), opt('dark')] };
    return null;
  };
}

const lineEdit = (view, f) => {
  const { state } = view, seen = new Set(), changes = [];
  for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) {
    if (seen.has(n)) continue; seen.add(n);
    const l = state.doc.line(n), c = f(l.text); if (c) changes.push({ from: l.from + c.from, to: l.from + (c.to ?? c.from), insert: c.insert ?? '' });
  }
  if (changes.length) view.dispatch({ changes, userEvent: 'input' });
  return true;
};
const marked = (t) => /^(> ?|\t| {4})/.exec(t);
/** Shows or hides the selected lines on the slide. */
export const toggleShow = (view) => {
  const { state } = view, a = state.doc.lineAt(state.selection.main.from).text;
  return marked(a) ? lineEdit(view, (t) => { const m = marked(t); return m && { from: 0, to: m[0].length }; }) : lineEdit(view, (t) => (t.trim() || state.selection.main.empty) && !marked(t) ? { from: 0, insert: '> ' } : null);
};
const tab = (view) => { // Tab nests a shown list, otherwise shows the line, as in iA Presenter
  const { state } = view, l = state.doc.lineAt(state.selection.main.head);
  if (/^> ?\s*([-*]|\d+\.)\s/.test(l.text)) return lineEdit(view, (t) => { const m = /^> ?/.exec(t); return m && { from: m[0].length, insert: '  ' }; });
  return lineEdit(view, (t) => ({ from: 0, insert: '\t' }));
};
const untab = (view) => lineEdit(view, (t) => { const n = /^(> ?) {2}/.exec(t); if (n) return { from: n[1].length, to: n[0].length }; const m = marked(t); return m && { from: 0, to: m[0].length }; });
const enter = (view) => { // continue a shown line or list
  const { state } = view, r = state.selection.main, l = state.doc.lineAt(r.head);
  const m = /^((?:>\s?|\t)\s*)(?:([-*+])\s|(\d+)\.\s)?/.exec(l.text);
  if (!r.empty || !m || r.head !== l.to) return false;
  if (l.text.length === m[0].length) { view.dispatch({ changes: { from: l.from, to: l.to }, userEvent: 'delete' }); return true; }
  const next = m[1] + (m[2] ? `${m[2]} ` : m[3] ? `${+m[3] + 1}. ` : '');
  view.dispatch({ changes: { from: r.head, insert: '\n' + next }, selection: { anchor: r.head + 1 + next.length }, scrollIntoView: true, userEvent: 'input' });
  return true;
};
export const newSlide = (kind = '') => (view) => {
  const { state } = view; let l = state.doc.lineAt(state.selection.main.head);
  while (l.number < state.doc.lines && !/^-{3,}/.test(state.doc.line(l.number + 1).text)) l = state.doc.line(l.number + 1);
  const text = `${l.text.trim() ? '\n' : ''}\n---${kind ? ' ' + kind : ''}\n${kind ? '' : '## '}`;
  view.dispatch({ changes: { from: l.to, insert: text }, selection: { anchor: l.to + text.length }, scrollIntoView: true, userEvent: 'input' });
  view.focus(); return true;
};

export function createEditor(parent, { onChange, onCursor, onFiles, ctx }) {
  const view = new EditorView({ parent });
  const extensions = [
    history(), drawSelection(), highlightActiveLine(), EditorView.lineWrapping, search({ top: true }),
    paint, labels, autocompletion({ override: [completions(ctx)], icons: false, maxRenderedOptions: 60 }),
    placeholder('Write your talk. Lines starting with > show on the slide, everything else is for you to say.'),
    keymap.of([
      { key: 'Tab', run: acceptCompletion }, { key: 'Tab', run: tab }, { key: 'Shift-Tab', run: untab }, { key: 'Enter', run: enter },
      { key: 'Mod-Enter', run: newSlide() }, { key: 'Mod-Shift-Enter', run: newSlide('build') }, { key: 'Mod-.', run: toggleShow },
      ...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap,
    ]),
    EditorView.contentAttributes.of({ spellcheck: 'true', autocapitalize: 'sentences', autocorrect: 'on', 'aria-label': 'Talk text' }),
    EditorView.domEventHandlers({
      paste: (e) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (!f.length) return false; e.preventDefault(); onFiles(f); return true; },
      drop: (e) => { const f = [...(e.dataTransfer?.files ?? [])]; if (!f.length) return false; e.preventDefault(); onFiles(f); return true; },
    }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged && !u.transactions.some((t) => t.annotation(Transaction.remote))) onChange();
      if (u.selectionSet || u.docChanged) { const l = u.state.doc.lineAt(u.state.selection.main.head); onCursor(l.number - 1, l.text); }
    }),
  ];
  return {
    view,
    text: () => view.state.doc.toString(),
    line: () => view.state.doc.lineAt(view.state.selection.main.head).number - 1,
    /** Opens another text, with a fresh undo history. */
    open(text) { view.setState(EditorState.create({ doc: text, extensions })); },
    /** Takes in a version from outside, keeping the cursor. */
    replace(text) {
      const old = view.state.doc.toString(); let a = 0; while (a < old.length && old[a] === text[a]) a++;
      let b = 0; while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
      view.dispatch({ changes: { from: a, to: old.length - b, insert: text.slice(a, text.length - b) }, annotations: Transaction.remote.of(true) });
    },
    labels(list) { view.dispatch({ effects: setLabels.of(list) }); },
    goto(line, focus = true) {
      const l = view.state.doc.line(Math.min(view.state.doc.lines, line + 1));
      view.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 40 }) });
      if (focus) view.focus();
    },
    insertLine(text) { // after the current line, or on it when it is empty
      const l = view.state.doc.lineAt(view.state.selection.main.head), at = l.text.trim() ? l.to : l.from, ins = l.text.trim() ? '\n' + text : text;
      view.dispatch({ changes: { from: at, insert: ins }, selection: { anchor: at + ins.length }, scrollIntoView: true, userEvent: 'input' });
    },
    /** Puts an entry of the guide into the text. */
    use(how) {
      const { state } = view, r = state.selection.main, l = state.doc.lineAt(r.head);
      if (how.slide !== undefined) return newSlide(how.slide)(view);
      if (how.wrap) { const [a, b] = how.wrap; view.dispatch({ changes: [{ from: r.from, insert: a }, { from: r.to, insert: b }], selection: { anchor: r.from + a.length, head: r.to + a.length }, userEvent: 'input' }); }
      else if (how.prefix) { const old = /^(#{1,3}\s+|\/\/\s?|>\s?(?:[-*+]\s)?|\t|\s{4})?/.exec(l.text)[0]; view.dispatch({ changes: { from: l.from, to: l.from + old.length, insert: how.prefix }, selection: { anchor: Math.max(l.from + how.prefix.length, r.head + how.prefix.length - old.length) }, userEvent: 'input' }); }
      else { this.insertLine(how.line); const at = view.state.selection.main.head; if (how.line === '$$  $$') view.dispatch({ selection: { anchor: at - 3 } }); if (/^\/\w+ $/.test(how.line)) setTimeout(() => startCompletion(view), 30); }
      view.focus();
    },
    /** Writes, changes or removes one command line of the slide on lines `from` to `to`. */
    setCommand(name, text, from, to) {
      const doc = view.state.doc, is = new RegExp(`^/${name}\\b`, 'i');
      for (let n = from + 1; n <= Math.min(to + 1, doc.lines); n++) {
        const l = doc.line(n); if (!is.test(l.text)) continue;
        view.dispatch({ changes: text ? { from: l.from, to: l.to, insert: text } : { from: l.from, to: Math.min(doc.length, l.to + 1) }, userEvent: 'input' }); return;
      }
      if (!text) return;
      const l = doc.line(from + 1), sep = /^-{3,}/.test(l.text); // below the line that starts the slide; the first slide has none
      view.dispatch({ changes: sep ? { from: l.to, insert: '\n' + text } : { from: l.from, insert: text + '\n' }, userEvent: 'input' });
    },
    setLine(line, f) { const l = view.state.doc.line(line + 1), t = f(l.text); if (t !== l.text) view.dispatch({ changes: { from: l.from, to: l.to, insert: t }, userEvent: 'input' }); },
    dropMeta(key) { const doc = view.state.doc; for (let n = 2; n <= doc.lines && !/^---\s*$/.test(doc.line(n).text); n++) { const l = doc.line(n); if (l.text.startsWith(key + ':')) { view.dispatch({ changes: { from: l.from, to: l.to + 1 }, userEvent: 'input' }); return; } } },
    setMeta(key, value) { // changes one line of the settings at the top
      const lines = view.state.doc.toString().split('\n'); let end = -1;
      if (/^---\s*$/.test(lines[0])) end = lines.findIndex((l, i) => i > 0 && /^---\s*$/.test(l));
      const line = `${key}: ${/^#|"/.test(value) ? JSON.stringify(value) : value}`;
      if (end < 0 || !/^[\w-]+\s*:/.test(lines[1] ?? '')) { view.dispatch({ changes: { from: 0, insert: `---\n${line}\n---\n` }, userEvent: 'input' }); return; }
      const at = lines.findIndex((l, i) => i > 0 && i < end && l.startsWith(key + ':'));
      const doc = view.state.doc;
      if (at > 0) { const l = doc.line(at + 1); view.dispatch({ changes: { from: l.from, to: l.to, insert: line }, userEvent: 'input' }); } else view.dispatch({ changes: { from: doc.line(end + 1).from, insert: line + '\n' }, userEvent: 'input' });
    },
    complete: () => { view.focus(); startCompletion(view); },
  };
}
