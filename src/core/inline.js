// Inline and block Markdown -> Typst markup.
import { tex2typst } from 'tex2typst';

export const str = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
const escText = (s) => s.replace(/[\\#$*_`<>@[\]~/^=]/g, '\\$&').replace(/---+/g, (m) => m.replace(/-/g, '\\-'));

const mathCache = new Map();
/** LaTeX (default) or Typst maths -> Typst maths. Throws on input that cannot be read. */
export function math(src, lang = 'latex') {
  if (lang === 'typst') return src;
  let out = mathCache.get(src);
  if (out === undefined) {
    try { out = tex2typst(src, { nonStrict: true }); } catch (e) { out = { error: String(e.message ?? e) }; }
    if (mathCache.size > 2000) mathCache.clear();
    mathCache.set(src, out);
  }
  if (typeof out !== 'string') throw new Error(out.error);
  return out;
}

/** cx: { cite(key, narrative) -> typst string, problem(text), mathLang } */
export function inline(md, cx) {
  let out = '', i = 0, buf = '';
  const flush = () => { out += escText(buf); buf = ''; };
  const wrap = (open, fn) => {
    const end = findClose(md, i + open.length, open);
    if (end < 0) return false;
    flush(); out += `${fn}[${inline(md.slice(i + open.length, end), cx)}];`; i = end + open.length; return true;
  };
  while (i < md.length) {
    const c = md[i], two = md.slice(i, i + 2), prev = md[i - 1] ?? ' ';
    if (c === '\\' && i + 1 < md.length) { buf += md[i + 1]; i += 2; continue; }
    if (c === '`') { const e = md.indexOf('`', i + 1); if (e > 0) { flush(); out += `#raw(${str(md.slice(i + 1, e))});`; i = e + 1; continue; } }
    if (c === '$' && /\S/.test(md[i + 1] ?? ' ')) {
      const m = /^\$((?:\\.|[^$\\])+?)\$(?!\d)/.exec(md.slice(i));
      if (m && !/\s$/.test(m[1])) {
        flush(); i += m[0].length;
        try { out += `#box[$${math(m[1], cx.mathLang)}$];`; } catch (e) { cx.problem?.(`Equation not understood: ${m[1]}`); out += `#raw(${str(m[1])});`; }
        continue;
      }
    }
    if (two === '**' && wrap('**', '#strong')) continue;
    if (two === '__' && wrap('__', '#strong')) continue;
    if (two === '~~' && wrap('~~', '#strike')) continue;
    if (two === '==' && wrap('==', '#hl')) continue;
    if (c === '*' && /\S/.test(md[i + 1] ?? ' ') && wrap('*', '#emph')) continue;
    if (c === '_' && !/[\p{L}\p{N}]/u.test(prev) && /\S/.test(md[i + 1] ?? ' ') && wrap('_', '#emph')) continue;
    if ((c === '~' || c === '^') && two !== '~~') {
      const m = /^([~^])([^\s~^]{1,20})\1/.exec(md.slice(i));
      if (m) { flush(); out += `#${c === '~' ? 'sub' : 'super'}[${escText(m[2])}];`; i += m[0].length; continue; }
    }
    if (c === '[') {
      const cite = /^\[((?:[^\]@]*@[\w:.+/-]+[^\]@]*)+)\]/.exec(md.slice(i));
      if (cite) {
        flush();
        const keys = [...cite[1].matchAll(/@([\w:.+/-]*\w)/g)].map((m) => m[1]);
        out += keys.map((k) => cx.cite(k, false)).join('#super[,];'); i += cite[0].length; continue;
      }
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(md.slice(i));
      if (link) { flush(); out += `#link(${str(link[2])})[${inline(link[1], cx)}];`; i += link[0].length; continue; }
    }
    if (c === '@' && !/[\w.]/.test(prev)) {
      const m = /^@([\w:.+/-]*\w)/.exec(md.slice(i));
      if (m) { flush(); out += cx.cite(m[1], true); i += m[0].length; continue; }
    }
    const url = c === 'h' && !/\w/.test(prev) && /^https?:\/\/[^\s)<>]+[^\s)<>.,;]/.exec(md.slice(i));
    if (url) { flush(); out += `#link(${str(url[0])})[${escText(url[0].replace(/^https?:\/\//, ''))}];`; i += url[0].length; continue; }
    buf += c; i++;
  }
  flush();
  // a leading list or heading sign would start a Typst list
  return out.replace(/^(\s*)([-+]|\d+\.)(?=\s)/, '$1#str("$2");');
}
function findClose(s, from, tok) {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '`') { const e = s.indexOf('`', i + 1); if (e > 0) { i = e; continue; } }
    if (s.startsWith(tok, i) && /\S/.test(s[i - 1] ?? ' ') && i > from) {
      if (tok.length === 1 && s[i + 1] === tok) { i++; continue; }
      return i;
    }
  }
  return -1;
}

/** Visible text block: paragraphs, lists, tables. */
export function block(md, cx) {
  const lines = md.split('\n');
  let out = '', i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(lines[i])) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++].trim().slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim()));
      out += table(rows, cx); continue;
    }
    if (item(lines[i])) {
      const list = [];
      while (i < lines.length && lines[i].trim()) {
        const m = item(lines[i]);
        if (m) list.push(m); else list[list.length - 1].md += ' ' + lines[i].trim();
        i++;
      }
      out += nest(list, 0, list.length, cx); continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !item(lines[i]) && !/^\s*\|.*\|\s*$/.test(lines[i])) para.push(lines[i++]);
    // each marked line stands on its own line, as typed
    out += `#par[${para.map((l) => inline(l.trim(), cx)).join(' \\\n')}]\n`;
  }
  return out;
}
function item(l) {
  const m = /^(\s*)(?:([-*+•])|(\d+)[.)])\s+(.*)$/.exec(l);
  return m && { ind: m[1].replace(/\t/g, '  ').length, num: m[3], md: m[4] };
}
function nest(list, from, to, cx) {
  const base = list[from].ind, kids = [];
  let i = from;
  while (i < to) {
    let j = i + 1;
    while (j < to && list[j].ind > base) j++;
    kids.push(`[${inline(list[i].md, cx)}${j > i + 1 ? '\n' + nest(list, i + 1, j, cx) : ''}]`);
    i = j;
  }
  const n = list[from].num;
  return n ? `#enum(start: ${+n}, ${kids.join(', ')})\n` : `#list(${kids.join(', ')})\n`;
}
function table(rows, cx) {
  const sep = rows[1]?.every((c) => /^:?-{2,}:?$/.test(c));
  const n = Math.max(...rows.map((r) => r.length));
  const num = (c) => /^[-+−±≥≤~<>\d.,%°\s]*\d[-+−±\d.,%°\s]*[a-zA-Zµ%°]{0,3}$/.test(c);
  const data = sep ? rows.slice(2) : rows;
  const align = Array.from({ length: n }, (_, k) => {
    const a = sep ? rows[1][k] ?? '' : '';
    if (a.endsWith(':')) return a.startsWith(':') ? 'center' : 'right';
    return !a.startsWith(':') && data.length && data.every((r) => num(r[k] ?? '')) ? 'right' : 'left';
  });
  const cells = (r) => Array.from({ length: n }, (_, k) => `[${inline(r[k] ?? '', cx)}]`).join(', ');
  return `#tbl(${n}, (${align.join(', ')},), ${sep ? `(${cells(rows[0])},)` : '()'}, (${data.map(cells).join(', ')},))\n`;
}
