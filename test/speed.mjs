// Speed test: a 40-slide talk, every figure a full-size PNG, typing on slide 20.
//   npm run speed            as fast as this machine goes
//   npm run speed -- 4       with the processor slowed down 4 times (the page only; the worker keeps its speed)
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import { serve } from './serve.mjs';
let chromium; try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/')('playwright')); }
const slow = +(process.argv[2] ?? 1), dir = 'test/out/big', N = 12;
if (!fs.existsSync(`${dir}/Fig${N}.png`)) { fs.mkdirSync(dir, { recursive: true }); execFileSync('python3', ['test/bigfigures.py', dir, String(N)], { stdio: 'inherit' }); }
const mb = fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(`${dir}/${f}`).size, 0) / 1e6;
let md = '---\ntitle: Speed test\nauthor: Nobody\nnumbers: total\nprogress: true\nminutes: 15\n---\n/title\n\nWelcome.\n';
for (let i = 2; i <= 40; i++) {
  const f = ((i * 7) % 12 + Math.floor(i / 12)) % N + 1; // every figure is used
  md += `\n---\n## Slide ${i} has a heading\n` + [`/fig Fig${f}\n/circle 40,40 8 "here"\n`, `/fig Fig${f} zoom 50,50 40x40\n> - A point beside the figure\n> - And $v_i = 3500$ m/s\n`, `/fig Fig${f}\n/caption What the figure shows\n`, `$$\nz = \\frac{v}{2} \\left( t - \\frac{2H}{v_i} \\right)\n$$\n> An equation\n`][i % 4] + '\nSome words to say about this slide, enough for half a minute or so of talking.\n';
}
const site = await serve(), b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 860 }, serviceWorkers: 'block' }), p = await ctx.newPage();
p.on('pageerror', (e) => console.log('ERROR', e.message));
await ctx.route(/\/big\//, (r) => r.fulfill({ path: `${dir}/${r.request().url().split('/').pop()}` }));
await p.goto(site.url);
await p.evaluate(async ({ md, N }) => {
  const root = await navigator.storage.getDirectory(), d = await root.getDirectoryHandle('Speed', { create: true });
  const put = async (n, x) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(x); await w.close(); };
  for (let i = 1; i <= N; i++) await put(`Fig${i}.png`, await (await fetch(`big/Fig${i}.png`)).blob());
  await put('Speed.md', md); d.queryPermission = async () => 'granted'; window.showDirectoryPicker = async () => d;
}, { md, N });
const cdp = await ctx.newCDPSession(p); if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); // slows the page, not the compiler's worker
const settled = () => p.waitForFunction(() => sastrugi.done === sastrugi.seq && sastrugi.deck?.seq === sastrugi.seq, null, { timeout: 60000 });
let t = Date.now(); await p.getByText('Open a folder on this device').click();
await p.waitForFunction(() => sastrugi.preview.frames[0]?.shown); console.log(`first slide after opening   ${Date.now() - t} ms`);
await settled(); console.log(`all 40 slides laid out      ${Date.now() - t} ms`);
await p.waitForFunction((n) => sastrugi.urls.size >= n, N, { timeout: 20000 }); console.log(`light copies of ${N} figures  ${Date.now() - t} ms (first time only)`);
await settled(); await p.waitForTimeout(500);
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const run = async (name, at, text, delay) => {
  await p.evaluate((w) => { const v = sastrugi.editor.view, i = v.state.doc.toString().indexOf(w) + w.length; v.dispatch({ selection: { anchor: i }, scrollIntoView: true }); v.focus(); sastrugi.timing.length = 0;
    window.keyed = []; window.ob?.disconnect(); window.ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.name === 'keydown') keyed.push(e.duration); })); ob.observe({ type: 'event', durationThreshold: 16 }); }, at);
  await p.waitForTimeout(250); await p.keyboard.type(text, { delay }); await settled(); await p.waitForTimeout(150);
  const r = await p.evaluate(() => ({ t: sastrugi.timing, k: keyed })), a = r.t; if (!a.length) { console.log(`${name.padEnd(27)} no slide changes, slowest key to screen ${Math.max(16, ...r.k).toFixed(0)} ms`); return a; }
  console.log(`${name.padEnd(27)} median ${pct(a, .5).toFixed(0)} ms, 95% ${pct(a, .95).toFixed(0)} ms, worst ${Math.max(...a).toFixed(0)} ms, ${a.length} updates; slowest key to screen ${Math.max(16, ...r.k).toFixed(0)} ms`); return a;
};
console.log(`\n${N} figures, ${mb.toFixed(0)} MB in all${slow > 1 ? `, page slowed ${slow} times` : ''}. Key press to updated slide on screen:`);
const words = 'and the seafloor drops towards the south east here ';
const all = [...await run('typing in a heading', '## Slide 20 has a heading', ' ' + words, 90), ...await run('typing beside a figure', 'A point beside the figure', ' ' + words, 90), ...await run('typing very fast', '## Slide 24 has a heading', ' ' + words, 25)];
const heap0 = await p.evaluate(() => performance.memory.usedJSHeapSize);
await run('typing notes', 'Some words to say', ' ' + words, 40);
t = Date.now(); await p.evaluate(() => sastrugi.editor.setMeta('template', 'editorial')); await settled(); console.log(`change the template         ${Date.now() - t} ms for all 40 slides`);
const size = await p.evaluate(() => sastrugi.exportPdf('slides').then(() => [sastrugi.pdfMs, sastrugi.pdf.length])); console.log(`PDF with full-size figures  ${(size[0] / 1000).toFixed(1)} s, ${(size[1] / 1e6).toFixed(0)} MB`);
console.log(`page memory                 ${(heap0 / 1e6).toFixed(0)} MB`);
const worst = pct(all, .95); console.log(worst < 200 ? `\nPASS: 95% of updates within ${worst.toFixed(0)} ms, target 200 ms` : `\nFAIL: 95% within ${worst.toFixed(0)} ms, target 200 ms`);
await b.close(); site.close(); process.exit(worst < 200 ? 0 : 1);
