// The talk checker. Works on what the compiler reported, so sizes are the real drawn ones.
import { contrast, hex } from './themes.js';

export const LIMITS = { textPt: 18, words: 40, slideSeconds: 150, screenPx: 1920, phoneTextPt: 16, phonePx: 1080 };

/** pages from the worker, metas[i] = [{k:'text',size,over}|{k:'fig',id,w,v}], errors[i] = [text] */
export function checkTalk({ pages, theme, size, problems, seconds, minutes }, metas, errors) {
  const out = problems.map((p) => ({ ...p, kind: 'writing' }));
  const add = (i, level, kind, text) => out.push({ page: i, line: pages[i].line, level, kind, text });
  const at = (i) => pages[i];
  const seen = new Set(), tall = size.h > size.w, least = tall ? LIMITS.phoneTextPt : LIMITS.textPt, px = tall ? LIMITS.phonePx : LIMITS.screenPx, screen = tall ? 'a phone' : 'a full-HD projector';
  pages.forEach((p, i) => {
    for (const e of errors[i] ?? []) add(i, 'error', 'writing', `This slide could not be drawn: ${e}`);
    const last = i === pages.length - 1 || pages[i + 1].group !== p.group; // judge a build by its last step
    const m = metas[i] ?? [];
    const texts = m.filter((x) => x.k === 'text');
    if (last && texts.some((x) => x.over)) add(i, 'error', 'text', 'The text does not fit on this slide, even at the smallest size');
    else if (last && p.kind !== 'references') {
      const small = Math.min(...texts.map((x) => x.size));
      if (small < least) add(i, 'warn', 'text', `Small text: ${Math.round(small)} pt after fitting. Aim for ${least} pt or more.`);
    }
    if (last && !['references', 'outline', 'title'].includes(p.kind) && p.words > LIMITS.words) add(i, 'warn', 'words', `${p.words} words on this slide. People read or listen, not both: aim for under ${LIMITS.words}.`);
    for (const f of m.filter((x) => x.k === 'fig')) {
      const img = p.imgs[f.id];
      if (!img) continue;
      const key = `${img.path}|${f.v}|${p.group}`;
      if (seen.has(key)) continue; seen.add(key);
      if (!/\.svg$/i.test(img.path) && !img.behind) {
        const have = Math.round((img.w * f.v[2]) / 100), need = Math.round((f.w / size.w) * px), part = f.v[2] < 99 ? 'This part of ' : '';
        if (have < need * 0.5) add(i, 'error', 'figure', `${part}${img.ref} will look blurred: ${have} pixels wide where ${screen} shows ${need}`);
        else if (have < need * 0.8) add(i, 'warn', 'figure', `${part}${img.ref} will look soft: ${have} pixels wide where ${screen} shows ${need}`);
      }
      if (!img.credit && !img.photo && !p.hasSource) add(i, 'warn', 'source', `${img.ref} has no source. Add /credit ${img.ref} once, or /source on this slide.`);
    }
    if (!p.backup && last && p.seconds > LIMITS.slideSeconds) add(i, 'info', 'time', `About ${Math.round(p.seconds / 6) / 10} minutes on one slide. Could it be two?`);
  });
  const pair = (a, b, what, min) => { const c = contrast(a, b); if (c < min) out.push({ line: 0, level: c < min * 0.7 ? 'error' : 'warn', kind: 'contrast', text: `Weak contrast: ${what} (${c.toFixed(1)} to 1, should be ${min} or more)` }); };
  pair(theme.ink, theme.bg, 'text on the background', 7);
  pair(theme.muted, theme.bg, 'footnotes on the background', 4.5);
  pair(theme.accent, theme.bg, 'the accent colour on the background', 3);
  if (minutes && seconds > minutes * 60 * 1.05) out.push({ line: 0, level: 'warn', kind: 'time', text: `The talk runs about ${clock(seconds)}, and you have ${minutes} minutes` });
  const said = new Set(), once = out.filter((x) => { const k = `${x.page === undefined ? '' : pages[x.page].group}|${x.line}|${x.text}`; return !said.has(k) && said.add(k); }); // steps of one slide say it once
  const rank = { error: 0, warn: 1, info: 2 };
  return once.sort((a, b) => rank[a.level] - rank[b.level] || a.line - b.line);
}
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export { hex };
