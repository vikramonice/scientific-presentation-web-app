// A small BibTeX reader: enough for Zotero and Better BibTeX exports.
const ACC = { '"': '\u0308', "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030c', H: '\u030b', c: '\u0327', k: '\u0328', r: '\u030a' };
const SYM = { ss: 'ß', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', o: 'ø', O: 'Ø', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', textendash: '–', textemdash: ', ', textquoteright: '’', '&': '&', '%': '%', _: '_', '#': '#', $: '$' };

export function detex(s) {
  return s
    .replace(/\\(["'`^~=.])\s*\{?\\?([A-Za-z])\}?/g, (_, a, c) => (c + ACC[a]).normalize('NFC'))
    .replace(/\\([uvHckr])(?:\s+|\s*\{)\\?([A-Za-z])\}?/g, (_, a, c) => (c + ACC[a]).normalize('NFC'))
    .replace(/\\([A-Za-z]+|[&%_#$])(?:\{\}|\s+|(?![A-Za-z]))/g, (m, w) => (SYM[w] ?? '') + (/\w/.test(w) ? '' : /\s$/.exec(m)?.[0] ?? ''))
    .replace(/[{}]/g, '').replace(/---/g, ', ').replace(/--/g, '–').replace(/~/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseBib(src) {
  const out = new Map();
  let i = 0;
  while ((i = src.indexOf('@', i)) >= 0) {
    const head = /^@(\w+)\s*\{\s*([^,\s}]+)\s*,/.exec(src.slice(i, i + 400));
    if (!head) { i++; continue; }
    i += head[0].length;
    if (/^(comment|string|preamble)$/i.test(head[1])) continue;
    const e = { key: head[2], type: head[1].toLowerCase() };
    for (;;) {
      const f = /^[\s,]*([\w-]+)\s*=\s*/.exec(src.slice(i, i + 200));
      if (!f) break;
      i += f[0].length;
      let val = '';
      if (src[i] === '{' || src[i] === '"') {
        const q = src[i] === '"';
        let depth = q ? 0 : 1; const st = ++i;
        for (; i < src.length; i++) {
          if (src[i] === '\\') { i++; continue; }
          if (src[i] === '{') depth++;
          else if (src[i] === '}') { if (--depth === 0 && !q) break; }
          else if (q && src[i] === '"' && depth === 0) break;
        }
        val = src.slice(st, i++);
      } else { const m = /^[^,}\s]+/.exec(src.slice(i, i + 100)); val = m ? m[0] : ''; i += val.length; }
      e[f[1].toLowerCase()] = /^(url|doi|file)$/i.test(f[1]) ? val.replace(/\\([_%&#])/g, '$1').replace(/[{}]/g, '') : f[1].toLowerCase() === 'author' ? val : detex(val);
    }
    e.authors = people(e.author ?? e.editor ?? '');
    e.year = (/\d{4}/.exec(e.year ?? e.date ?? '') ?? [''])[0];
    e.doi = e.doi?.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
    e.venue = e.journal ?? e.journaltitle ?? e.booktitle ?? e.publisher ?? e.institution ?? e.howpublished ?? '';
    out.set(e.key, e);
  }
  return out;
}

function people(s) {
  if (!s.trim()) return [];
  return s.split(/\s+and\s+/).map((p) => {
    if (/^\{.*\}$/.test(p.trim())) return { last: detex(p), first: '' };
    const t = detex(p);
    if (t.includes(',')) { const [last, first = ''] = t.split(/,\s*/); return { last, first }; }
    const w = t.split(' '); return { last: w.pop(), first: w.join(' ') };
  });
}

export function shortCite(e, paren = false) {
  const a = e.authors.filter((x) => x.last !== 'others');
  const more = a.length > 2 || a.length < e.authors.length;
  const who = !a.length ? e.title ?? e.key : more ? `${a[0].last} et al.` : a.map((x) => x.last).join(paren ? ' & ' : ' and ');
  const y = e.year || 'n.d.';
  return paren ? `${who}, ${y}` : `${who} (${y})`;
}
export function footCite(e) { return shortCite(e) + (e.venue ? `, ${e.venue}` : ''); }

export function fullCite(e) { // markdown
  const init = (f) => f.split(/[\s.]+/).filter(Boolean).map((w) => w.split('-').map((x) => x[0] + '.').join('-')).join(' ');
  const a = e.authors.map((x) => (x.last === 'others' ? 'et al.' : x.last + (x.first ? ` ${init(x.first)}` : '')));
  const who = a.length > 6 ? a.slice(0, 5).join(', ') + ' et al.' : a.join(', ');
  const esc = (s) => String(s).replace(/([*_`$[\]~^=@\\])/g, '\\$1');
  const bits = [`**${esc(who || e.key)}** (${e.year || 'n.d.'})`, e.title && esc(e.title.replace(/\.$/, ''))];
  if (e.venue) bits.push(`*${esc(e.venue)}*${e.volume ? ` ${esc(e.volume)}` : ''}${e.pages ? `, ${esc(e.pages)}` : ''}`);
  if (e.doi) bits.push(`[${esc(e.doi)}](https://doi.org/${e.doi})`);
  return bits.filter(Boolean).join('. ') + (e.doi ? '' : '.');
}
