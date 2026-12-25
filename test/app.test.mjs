// Drives the built app in Chromium: npm run build && node --test test/app.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { serve } from './serve.mjs';
let chromium; try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/')('playwright')); }

let site, browser;
before(async () => { site = await serve(); browser = await chromium.launch(); });
after(async () => { await browser.close(); site.close(); });

async function open(opt = {}, setup) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, acceptDownloads: true, serviceWorkers: 'block', ...opt }), page = await ctx.newPage();
  page.problems = []; page.on('pageerror', (e) => page.problems.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET/.test(m.text())) page.problems.push(m.text()); });
  await setup?.(ctx, page);
  await page.goto(site.url);
  return page;
}
const settled = (p) => p.waitForFunction(() => sastrugi.done === sastrugi.seq && sastrugi.deck?.seq === sastrugi.seq, null, { timeout: 20000 });
async function example(opt) { const p = await open(opt); await p.getByText('Try the example').click(); await settled(p); return p; }
const setText = (p, t) => p.evaluate((t) => { const v = sastrugi.editor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } }); }, t);
const goto = (p, words) => p.evaluate((w) => { const v = sastrugi.editor.view, at = v.state.doc.toString().indexOf(w); v.dispatch({ selection: { anchor: at + w.length }, scrollIntoView: true }); v.focus(); }, words);
const slideText = (p, i) => p.evaluate((i) => { const f = sastrugi.preview.frames[i]; return [...f.paper.shadowRoot.querySelectorAll('.tsel')].map((x) => x.textContent).join(' ').replace(/\s+/g, ' '); }, i);
const fine = (p) => assert.deepEqual(p.problems, []);
/** A folder in the browser's private file system behaves like one the user picked. */
const folder = (p, files) => p.evaluate(async (files) => {
  const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('Talks', { create: true });
  window.put = async (path, data) => { const parts = path.split('/'), n = parts.pop(); let d = dir; for (const x of parts) d = await d.getDirectoryHandle(x, { create: true }); const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  window.get = async (path) => { const parts = path.split('/'), n = parts.pop(); let d = dir; for (const x of parts) d = await d.getDirectoryHandle(x); return (await (await d.getFileHandle(n)).getFile()).text(); };
  window.names = async () => { const o = []; for await (const n of dir.keys()) o.push(n); return o.sort(); };
  for (const [n, t] of Object.entries(files)) await put(n, t.startsWith('b64:') ? Uint8Array.from(atob(t.slice(4)), (c) => c.charCodeAt(0)) : t);
  dir.queryPermission ??= async () => 'granted'; window.showDirectoryPicker = async () => dir;
}, files);
async function until(p, f, arg, ms = 9000) { for (const end = Date.now() + ms; ;) { if (await p.evaluate(f, arg)) return; if (Date.now() > end) throw new Error(`Never happened: ${f}`); await p.waitForTimeout(60); } }
const png = (f) => 'b64:' + fs.readFileSync(f).toString('base64');

test('typing changes the slide, and the talk is kept', async () => {
  const p = await example();
  await goto(p, '# One idea per slide');
  await p.keyboard.type(' and it moves');
  await settled(p);
  assert.match(await slideText(p, 1), /it moves/);
  assert.equal(await p.evaluate(() => sastrugi.preview.focus), 1);
  await p.keyboard.press('Control+Enter'); await p.keyboard.type('## Fresh slide'); await settled(p);
  assert.equal(await p.evaluate(() => sastrugi.deck.pages.length), 17);
  await p.waitForFunction(() => document.querySelector('.state').textContent === 'Saved');
  await p.reload(); await settled(p);
  assert.match(await p.evaluate(() => sastrugi.editor.text()), /it moves[\s\S]*## Fresh slide/);
  fine(p); await p.context().close();
});

test('a mistake leaves the last good slide and says what is wrong', async () => {
  const p = await example();
  await goto(p, 'd = v t / 2'); await p.keyboard.type(' + \\badcommand'); await settled(p);
  const i = await p.evaluate(() => sastrugi.preview.focus);
  assert.ok(await p.evaluate(() => sastrugi.issues().some((x) => x.level === 'error')));
  assert.ok(await p.evaluate((i) => sastrugi.preview.frames[i].paper.shadowRoot.childElementCount > 0, i));
  fine(p); await p.context().close();
});

test('commands complete, tab shows a line, check, figures, library and style open', async () => {
  const p = await example();
  await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.type('/fi');
  await p.waitForSelector('.cm-tooltip-autocomplete'); await p.keyboard.press('Escape');
  await p.getByRole('tab', { name: /Check/ }).click(); await p.waitForSelector('.issue');
  await p.getByRole('tab', { name: 'Figures' }).click(); await p.waitForFunction(() => [...document.querySelectorAll('.fig img')].every((i) => i.naturalWidth > 0));
  await p.locator('.fig', { hasText: 'Radargram' }).click(); await p.waitForSelector('dialog .fit svg');
  await p.getByRole('button', { name: 'Circle', exact: true }).click();
  await p.waitForFunction(() => document.querySelector('.fit img').naturalWidth > 0);
  const b = await p.locator('.fit svg').boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.6, b.y + b.height / 2, { steps: 4 }); await p.mouse.up();
  assert.match(await p.locator('.out code').textContent(), /^\/circle 50(\.\d)?,50(\.\d)? (10|9\.9|10\.1)$/);
  await p.getByRole('button', { name: 'Insert', exact: true }).click();
  assert.match(await p.evaluate(() => sastrugi.editor.text()), /\/circle 50/);
  await p.getByRole('button', { name: 'Style', exact: true }).click(); await p.locator('.swatch', { hasText: 'Poster' }).click(); await settled(p);
  assert.equal(await p.evaluate(() => sastrugi.deck.theme.id), 'poster');
  fine(p); await p.context().close();
});

const TALK = '---\ntitle: Local\nminutes: 3\n---\n/title\n\n---\n## One\n/fig Panels reveal a b\n/tags long\n\nWords.\n\n---\n/include Other#depth\n';
const OTHER = '---\ntitle: Other\n---\n## Depth\n/name depth\n> 614 metres\n\n---\n## Last\n';
const FILES = () => ({ 'My talk.md': TALK, 'Other.md': OTHER, 'figures/Panels_four.png': png('test/fixtures/Panels_four.png'), 'figures.yml': 'Panels:\n  file: Panels_four.png\n  credit: Someone (2026)\n  panels:\n    a: 0,0 50x50\n    b: 50,0 50x50\n' });

test('a local folder: saves in place, sees outside edits, never overwrites them', async () => {
  const p = await open(); await folder(p, FILES());
  await p.getByText('Open a folder on this device').click(); await p.locator('.talk', { hasText: 'Local' }).click(); await settled(p);
  assert.equal(await p.evaluate(() => sastrugi.deck.pages.length), 4);
  assert.match(await slideText(p, 3), /614 metres/);
  await goto(p, '## One'); await p.keyboard.type(' more');
  await until(p, async () => (await get('My talk.md')).includes('## One more'));
  // the same file changed on the phone while nothing is typed here
  await p.waitForTimeout(30);
  await p.evaluate(async (t) => put('My talk.md', t.replace('## One', '## From the phone')), TALK);
  await p.waitForFunction(() => sastrugi.editor.text().includes('From the phone'), null, { timeout: 9000 });
  // and once more, this time while typing here
  await p.waitForTimeout(30);
  await p.evaluate(async (t) => { await put('My talk.md', t.replace('## One', '## Phone again')); const v = sastrugi.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: '\nMy own words.\n' } }); }, TALK);
  await until(p, async () => (await names()).some((n) => n.includes('(my copy')));
  assert.match(await p.evaluate(() => get('My talk.md')), /Phone again/);
  const copy = await p.evaluate(async () => get((await names()).find((n) => n.includes('(my copy'))));
  assert.match(copy, /My own words/); assert.match(copy, /From the phone/);
  await settled(p); fine(p);
  // library
  await p.getByRole('tab', { name: 'Library' }).click(); await p.waitForSelector('.libitem');
  await p.getByRole('combobox').selectOption('Other.md'); await p.locator('.libitem', { hasText: 'Depth' }).getByRole('button', { name: 'Use' }).click();
  assert.match(await p.evaluate(() => sastrugi.editor.text()), /\/include Other#depth[\s\S]*\/include Other#depth/);
  fine(p); await p.context().close();
});

test('versions and PDFs: slides, small file, handout', async () => {
  const p = await open(); await folder(p, FILES());
  await p.getByText('Open a folder on this device').click(); await p.locator('.talk', { hasText: 'Local' }).click(); await settled(p);
  for (const [item, file, n] of [['Slides For a laptop', 'My talk.pdf', 4], ['Slides for a phone', 'My talk (phone small).pdf', 4], ['Notes on your phone', 'My talk (notes for phone).pdf', 4], ['Slides, small', 'My talk (small).pdf', 4], ['Handout', 'My talk (handout).pdf', 1]]) {
    await p.getByRole('button', { name: 'PDF', exact: true }).click(); await p.getByRole('menuitem', { name: item }).click();
    await until(p, async (f) => (await names()).includes(f), file);
    const s = await p.evaluate(() => { const t = new TextDecoder('latin1').decode(sastrugi.pdf); return { head: t.slice(0, 5), pages: +(/\/Count (\d+)/.exec(t)?.[1] ?? 0) }; });
    assert.deepEqual(s, { head: '%PDF-', pages: n }, file);
    await p.waitForFunction(() => !sastrugi.exporting);
  }
  await p.getByRole('button', { name: /All slides|versions/ }).click(); await p.getByRole('menuitem', { name: 'long' }).click(); await settled(p);
  assert.equal(await p.evaluate(() => sastrugi.deck.version), 'long');
  fine(p); await p.context().close();
});

// ---- a small stand-in for Microsoft Graph --------------------------------
function cloud(files) {
  let n = 0; const items = new Map(), id = () => `i${++n}`, C = { items, log: [], down: false };
  const add = (name, parent, x = {}) => { const i = { id: id(), name, parent, v: 1, ...x }; items.set(i.id, i); return i; };
  const root = add('Talks', 'root', { folder: true });
  for (const [path, data] of Object.entries(files)) { const s = path.split('/'); let at = root; for (const d of s.slice(0, -1)) at = [...items.values()].find((i) => i.parent === at.id && i.name === d) ?? add(d, at.id, { folder: true }); add(s.at(-1), at.id, { data: data.startsWith('b64:') ? Buffer.from(data.slice(4), 'base64') : Buffer.from(data) }); }
  C.byName = (name) => [...items.values()].find((i) => i.name === name);
  C.edit = (name, text) => { const i = C.byName(name); i.data = Buffer.from(text); i.v++; };
  const show = (i) => ({ id: i.id, name: i.name, eTag: `"${i.id},${i.v}"`, cTag: `"c:${i.id},${i.v}"`, size: i.data?.length, ...(i.folder ? { folder: {} } : { file: {} }), ...(i.name.endsWith('.png') ? { image: { width: 1000, height: 800 } } : {}), '@microsoft.graph.downloadUrl': `https://files.example/${i.id}` });
  C.route = async (ctx) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const answer = (r, status, body, type = 'application/json') => r.fulfill({ status, headers: { ...cors, 'content-type': type }, body: Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body) });
    await ctx.route(/login\.microsoftonline\.com/, (r) => { const u = new URL(r.request().url()); C.log.push('login ' + u.pathname.split('/').pop());
      if (u.pathname.endsWith('/authorize')) { C.auth = Object.fromEntries(u.searchParams); return r.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}` } }); }
      C.token = Object.fromEntries(new URLSearchParams(r.request().postData())); return answer(r, 200, { access_token: 'A', refresh_token: 'R', expires_in: 3600 }); });
    await ctx.route(/files\.example/, (r) => { assert.equal(r.request().headers().authorization, undefined); const i = items.get(new URL(r.request().url()).pathname.slice(1)); C.log.push('get ' + i.name); return answer(r, 200, i.data, 'application/octet-stream'); });
    await ctx.route(/graph\.microsoft\.com/, async (r) => {
      const q = r.request(), u = new URL(q.url()), path = decodeURIComponent(u.pathname.replace('/v1.0/me/drive', '')); let m;
      if (q.method() === 'OPTIONS') return answer(r, 204, '');
      assert.equal(q.headers().authorization, 'Bearer A');
      if (path === '/root/children') return answer(r, 200, { value: [show(root)] });
      if ((m = /^\/items\/(\w+)\/children$/.exec(path))) { if (q.method() === 'POST') return answer(r, 201, show(add(JSON.parse(q.postData()).name, m[1], { folder: true }))); return answer(r, 200, { value: [...items.values()].filter((i) => i.parent === m[1]).map(show) }); }
      if ((m = /^\/items\/(\w+)\/thumbnails$/.exec(path))) { C.log.push('thumb'); return answer(r, 200, { value: [{ c1600x1600: { url: `https://files.example/${m[1]}` } }] }); }
      if ((m = /^\/items\/(\w+)\/content$/.exec(path))) { const i = items.get(m[1]), want = q.headers()['if-match']; if (want && want !== show(i).eTag) return answer(r, 412, { error: {} }); i.data = q.postDataBuffer(); i.v++; C.log.push('put ' + i.name); return answer(r, 200, show(i)); }
      if ((m = /^\/items\/(\w+):\/(.+):\/content$/.exec(path))) { if ([...items.values()].some((i) => i.parent === m[1] && i.name === m[2]) && u.searchParams.get('@microsoft.graph.conflictBehavior') === 'fail') return answer(r, 409, {}); C.log.push('new ' + m[2]); return answer(r, 201, show(add(m[2], m[1], { data: q.postDataBuffer() }))); }
      if ((m = /^\/items\/(\w+)$/.exec(path))) return answer(r, 200, show(items.get(m[1])));
      return answer(r, 404, {});
    });
  };
  return C;
}

test('OneDrive on a phone: sign in, edit, offline, back online, conflict', async () => {
  const C = cloud(FILES()), phone = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
  const p = await open(phone, (ctx) => C.route(ctx));
  await p.getByText('Connect to OneDrive').click(); await p.locator('dialog input').fill('11111111-2222-3333-4444-555555555555'); await p.getByText('Sign in with Microsoft').click();
  await p.locator('dialog .talk, dialog button', { hasText: 'Talks' }).first().click();
  assert.equal(C.auth.code_challenge_method, 'S256'); assert.ok(C.token.code_verifier.length > 42);
  await p.getByRole('button', { name: 'Use "Talks"' }).click();
  await p.locator('.talk', { hasText: 'Local' }).click(); await settled(p);
  await p.waitForFunction(() => sastrugi.urls.size === 1); assert.ok(C.log.includes('thumb'), 'the light copy comes from OneDrive');
  await goto(p, '## One'); await p.keyboard.type(' on the phone');
  await p.waitForFunction(() => document.querySelector('.state').textContent === 'Saved');
  assert.match(C.byName('My talk.md').data.toString(), /One on the phone/);
  // no connection
  await p.context().setOffline(true); await p.context().route(/microsoft|files\.example/, (r) => r.abort('internetdisconnected'));
  await p.keyboard.type(' and offline'); await p.waitForTimeout(3200);
  assert.doesNotMatch(C.byName('My talk.md').data.toString(), /offline/);
  assert.match(await p.locator('.state').textContent(), /sent when online/);
  await p.context().unroute(/microsoft|files\.example/); await p.context().setOffline(false);
  await p.waitForFunction(() => document.querySelector('.state').textContent === 'Saved', null, { timeout: 9000 });
  assert.match(C.byName('My talk.md').data.toString(), /and offline/);
  // the PC saves while the phone is typing
  C.edit('My talk.md', TALK.replace('## One', '## From the PC'));
  await p.evaluate(() => { const v = sastrugi.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: '\nPhone words.\n' } }); });
  await p.waitForFunction(() => sastrugi.editor.text().includes('From the PC'), null, { timeout: 9000 });
  assert.match(C.byName('My talk.md').data.toString(), /From the PC/);
  assert.match([...C.items.values()].find((i) => i.name.includes('(my copy')).data.toString(), /Phone words/);
  // slides view
  await p.getByRole('button', { name: 'Slides', exact: true }).last().click(); await p.waitForSelector('.slides .frame.now');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side');
  fine(p); await p.context().close();
});

test('works without a connection after the first visit', async () => {
  const s2 = await serve(), ctx = await browser.newContext(), p = await ctx.newPage();
  await p.goto(s2.url); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller);
  s2.close(); await ctx.setOffline(true);
  await p.reload(); await p.getByText('Try the example').click(); await settled(p);
  assert.equal(await p.evaluate(() => sastrugi.deck.pages.length), 16); await ctx.close();
});

test('a new talk, and what the checker catches', async () => {
  const p = await open(); await folder(p, { ...FILES(), 'figures/Bare.png': png('test/fixtures/Panels_four.png'), 'logos/mine.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"><rect width="200" height="60" fill="#c00"/></svg>', 'institutes.yml': 'mine:\n  name: My institute\n  accent: "#c0251c"\n  logo: logos/mine.svg\n' });
  await p.getByText('Open a folder on this device').click(); await p.getByRole('button', { name: 'New talk' }).click();
  await p.getByLabel('Name of the talk').fill('Fresh: a "test"'); await p.locator('.swatch', { hasText: 'Editorial' }).click(); await p.getByRole('button', { name: 'Create' }).click(); await settled(p);
  assert.ok((await p.evaluate(() => names())).includes('Fresh a test.md')); assert.equal(await p.evaluate(() => sastrugi.deck.title), 'Fresh: a "test"');
  await setText(p, `---\ntitle: T\ntemplate: quiet\ninstitute: mine\nmuted: "#dddddd"\nminutes: 1\n---\n/title\n\n---\n## Bare\n/fig Bare\n\n---\n## Full\n${'> - many words go on this one slide and do not stop\n'.repeat(14)}\n${'word '.repeat(300)}\n\n---\n## Lost\n/fig Nothing\n> Cited [@nobody]\n`);
  await settled(p); await p.waitForTimeout(400); await settled(p);
  const found = await p.evaluate(() => sastrugi.issues().map((x) => `${x.kind}: ${x.text}`).join('\n'));
  for (const want of [/source: Bare has no source/, /text: Small text/, /words: \d+ words/, /contrast: Weak contrast: footnotes/, /time: The talk runs/, /Nothing/, /nobody/]) assert.match(found, want);
  assert.equal(await p.evaluate(() => sastrugi.deck.inst), 'My institute');
  assert.ok(await p.evaluate(() => sastrugi.preview.frames[0].paper.shadowRoot.querySelector('image[href^="blob:"]')), 'the logo shows');
  fine(p); await p.context().close();
});

test('a broken first download is tried again, and the wait is shown', async () => {
  let broke = 0; const p = await open({}, (ctx) => ctx.route(/web_compiler.*wasm/, (r) => (broke++ ? r.continue() : r.abort('connectionreset'))));
  await p.getByText('Try the example').click(); await settled(p);
  assert.equal(broke, 2); assert.equal(await p.evaluate(() => sastrugi.deck.pages.length), 16);
  fine(p); await p.context().close();
});

test('the writing guide puts lines in, follows the cursor and stays hidden', async () => {
  const p = await example(), g = p.locator('.guide'); assert.ok(await g.isVisible());
  await goto(p, 'A photo fills the slide.'); await p.waitForFunction(() => document.querySelector('.grow.now')?.textContent.startsWith('Just type'));
  await p.keyboard.press('End'); await p.locator('.grow', { hasText: '/background ice from here' }).click(); await settled(p);
  assert.match(await p.evaluate(() => sastrugi.editor.text()), /drawn, not real\.\n\/background ice from here\n/);
  await goto(p, 'Several photos become'); await p.evaluate(() => { const v = sastrugi.editor.view, i = v.state.doc.toString().indexOf('collage. You'); v.dispatch({ selection: { anchor: i, head: i + 7 } }); });
  await p.locator('.grow', { hasText: '**bold**' }).evaluate((b) => { b.closest('details').open = true; b.click(); });
  assert.match(await p.evaluate(() => sastrugi.editor.text()), /become a \*\*collage\*\*/);
  await p.getByRole('button', { name: 'Hide the guide' }).click(); assert.equal(await g.isVisible(), false);
  await p.reload(); await settled(p); await p.waitForTimeout(200); assert.equal(await g.isVisible(), false);
  fine(p); await p.context().close();
});

test('backgrounds: one slide, from here on, back to normal, whole talk', async () => {
  const p = await example(), text = () => p.evaluate(() => sastrugi.editor.text()), bg = (i) => p.evaluate((i) => /look: \(bg: rgb\("(#\w+)"/.exec(sastrugi.deck.pages[i].key)?.[1] ?? '', i);
  const pick = async (scope, what) => { await p.locator('.frame.now [data-act=paint]').click(); await p.getByRole('button', { name: scope, exact: true }).click(); await p.getByRole('button', { name: what, exact: true }).click(); await settled(p); };
  await goto(p, '# One idea per slide'); await pick('From here on', 'Moss');
  assert.match(await text(), /---\n\/background moss from here\n# One idea/); assert.ok(await bg(1) && await bg(1) === await bg(4));
  await goto(p, '# One idea per slide'); await pick('This slide', 'Light sand'); // the run goes on after it
  assert.match(await text(), /\/background light sand\n# One idea/); assert.notEqual(await bg(1), await bg(2)); assert.equal(await bg(2), await bg(4)); assert.ok(await bg(2));
  await goto(p, '## A bright line'); await pick('This slide', 'Normal'); assert.match(await text(), /\/background normal\n## A bright/);
  await goto(p, '## Read more'); await pick('Whole talk', 'Plum'); assert.match(await text(), /\nbackground: plum\n---/);
  assert.deepEqual(await p.evaluate(() => sastrugi.issues().filter((x) => x.kind === 'contrast')), []);
  fine(p); await p.context().close();
});

test('photos from a phone: added together, upright, and without their place in the PDF', async () => {
  const p = await open(); await folder(p, FILES());
  await p.getByText('Open a folder on this device').click(); await p.locator('.talk', { hasText: 'Local' }).click(); await settled(p);
  const side = fs.readFileSync('test/fixtures/phone.jpg'); assert.ok(side.includes('SECRETCAM'));
  await p.keyboard.press('Control+End'); await p.keyboard.press('Control+Enter'); await p.getByRole('tab', { name: 'Figures' }).click();
  const [pick] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Add photos or figures' }).click()]);
  await pick.setFiles([{ name: 'IMG 1.jpg', mimeType: 'image/jpeg', buffer: side }, { name: 'IMG_2.jpg', mimeType: 'image/jpeg', buffer: side }]);
  await until(p, () => /\/photos "IMG 1" IMG_2/.test(sastrugi.editor.text())); await until(p, () => sastrugi.sizes.get('figures/IMG_2.jpg')?.h === 400); await settled(p);
  assert.equal(await p.evaluate(() => sastrugi.sizes.get('figures/IMG_2.jpg').w), 200);
  await until(p, () => sastrugi.deck.pages.at(-1).kind === 'full');
  await p.getByRole('button', { name: 'PDF', exact: true }).click(); await p.getByRole('menuitem', { name: 'Slides For a laptop' }).click(); await until(p, () => sastrugi.pdf);
  assert.equal(await p.evaluate(() => new TextDecoder('latin1').decode(sastrugi.pdf).includes('SECRETCAM')), false);
  fine(p); await p.context().close();
});

test('the A buttons go round, for words and for captions', async () => {
  const p = await example(), text = () => p.evaluate(() => sastrugi.editor.text()), tap = async (what) => { await p.locator(`.frame.now [data-act=${what}]`).click(); await settled(p); };
  await goto(p, '/photos Camp "Main');
  await tap('captions'); assert.match(await text(), /\/captions none\n\/photos Camp "Main/); await tap('captions'); assert.match(await text(), /\/captions dark\n/); await tap('captions'); assert.match(await text(), /\/captions light\n/);
  await tap('captions'); assert.doesNotMatch(await text(), /\/captions/);
  await goto(p, '# One idea per slide'); await tap('text'); assert.match(await text(), /\/text dark\n# One idea/); await tap('text'); await tap('text'); assert.doesNotMatch(await text(), /\/text/);
  assert.ok(await p.evaluate(() => sastrugi.sizes.get('figures/Camp.jpg').tone.length === 64));
  fine(p); await p.context().close();
});

test('crop: a photo, a background, and nothing of the rest in the PDF', async () => {
  const p = await example(), text = () => p.evaluate(() => sastrugi.editor.text());
  await setText(p, '---\ntitle: T\n---\n/photos Camp "W"\n---\n# A\n/background dark Aurora\n'); await settled(p); await goto(p, '/photos Camp'); await settled(p);
  const open = () => p.locator('.frame.now [data-act=crop]').click(), drag = async (sel, dx, dy) => { const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 4 }); await p.mouse.up(); };
  await open(); const box = await p.locator('.crop').boundingBox(); assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.02, 'starts in the shape of the slide');
  await drag('.crop .se', -200, -60); const b2 = await p.locator('.crop').boundingBox(); assert.ok(Math.abs(b2.width / b2.height - 16 / 9) < 0.02); assert.ok(b2.width < box.width - 80);
  await p.getByRole('button', { name: 'Crop', exact: true }).last().click(); await settled(p);
  assert.match(await text(), /\/photos Camp crop [\d.]+,[\d.]+ [\d.]+x[\d.]+ "W"/);
  await goto(p, '# A'); await open(); await p.getByRole('button', { name: 'Free' }).click(); await drag('.crop .nw', 120, 80); await p.getByRole('button', { name: 'Crop', exact: true }).last().click(); await settled(p);
  assert.match(await text(), /\/background dark Aurora crop /);
  const sent = await p.evaluate(async () => { const post = Worker.prototype.postMessage; let got; Worker.prototype.postMessage = function (m, ...a) { if (m.t === 'export') got = { files: m.files.map((f) => f[0]), cuts: m.cuts.length }; return post.call(this, m, ...a); }; await sastrugi.exportPdf('slides'); Worker.prototype.postMessage = post; return got; });
  assert.equal(sent.cuts, 2); assert.ok(sent.files.every((f) => f.includes('|')), sent.files.join()); assert.ok(await p.evaluate(() => sastrugi.pdf?.length > 1000));
  await open(); await p.locator('dialog').getByRole('button', { name: 'Show all of it' }).click(); await settled(p); assert.match(await text(), /\/background dark Aurora\n/);
  fine(p); await p.context().close();
});

test('laptop and phone: two icons, one text, and a talk made for the phone', async () => {
  const p = await example(), ratio = () => p.evaluate(() => { const b = sastrugi.preview.frames[1].paper.getBoundingClientRect(); return b.width / b.height; }), before = await p.evaluate(() => sastrugi.editor.text());
  assert.ok(Math.abs(await ratio() - 16 / 9) < 0.02);
  await p.getByRole('button', { name: 'Phone slides' }).click(); await settled(p); assert.ok(Math.abs(await ratio() - 9 / 16) < 0.02); assert.deepEqual(await p.evaluate(() => sastrugi.issues().filter((x) => x.level === 'error').map((x) => x.text)), []);
  await p.getByRole('button', { name: 'Laptop slides' }).click(); await settled(p); assert.ok(Math.abs(await ratio() - 16 / 9) < 0.02); assert.equal(await p.evaluate(() => sastrugi.editor.text()), before);
  await p.locator('.name').click(); await p.getByRole('button', { name: 'New talk' }).click(); await p.getByLabel('Name of the talk').fill('Tall'); await p.locator('dialog').getByRole('button', { name: 'Phone slides' }).click(); await p.getByRole('button', { name: 'Create' }).click(); await until(p, () => sastrugi.deck?.title === 'Tall'); await settled(p);
  assert.deepEqual(await p.evaluate(() => [sastrugi.deck.main, sastrugi.deck.size.h]), ['phone', 960]);
  fine(p); await p.context().close();
});

test('palettes: picked per template, shown at once, in a new talk too', async () => {
  const p = await example(); const theme = () => p.evaluate(() => { const t = sastrugi.deck.theme; return [t.id, t.palette, t.bg]; });
  await p.getByRole('button', { name: 'Style', exact: true }).click(); const box = p.locator('dialog'); assert.equal(await box.locator('.pal').count(), 7);
  await box.locator('.swatch', { hasText: 'Poster' }).click(); await box.locator('.pal', { hasText: 'Pansy' }).click(); await settled(p);
  const [id, pal, bg] = await theme(); assert.deepEqual([id, pal], ['poster', 'pansy']); assert.match(await p.evaluate(() => sastrugi.editor.text()), /^palette: pansy$/m); assert.equal(await box.locator('.pal.on').textContent(), 'IcePansy purple, olive ochre');
  await box.getByRole('button', { name: 'Dark', exact: true }).click(); await settled(p); assert.notEqual((await theme())[2], bg);
  await box.locator('.swatch', { hasText: 'Field' }).click(); await settled(p); assert.deepEqual((await theme()).slice(0, 2), ['field', null]); assert.doesNotMatch(await p.evaluate(() => sastrugi.editor.text()), /^palette:/m);
  await box.locator('.pal', { hasText: 'Lajolla' }).click(); await box.locator('.pal', { hasText: 'Original' }).click(); await settled(p); assert.equal((await theme())[1], null); await p.keyboard.press('Escape');
  await p.locator('.name').click(); await p.getByRole('button', { name: 'New talk' }).click(); await p.getByLabel('Name of the talk').fill('Old rocks');
  await p.locator('dialog .swatch', { hasText: 'Editorial' }).click(); await p.locator('dialog .pal', { hasText: 'Devonian' }).click(); await p.getByRole('button', { name: 'Create' }).click();
  await p.waitForFunction(() => sastrugi.deck?.theme.palette === 'devonian'); await settled(p); assert.equal((await theme())[0], 'editorial');
  fine(p); await p.context().close();
});
