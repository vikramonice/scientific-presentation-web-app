// Keeps the app, compiler, fonts and example on the device. An update downloads only what changed.
const FILES = /*FILES*/{};
const CACHE = 'sastrugi', at = (f) => new URL(f, self.registration.scope).href;
const tagged = (f) => `${at(f)}?v=${FILES[f]}`;

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await Promise.all(Object.keys(FILES).map(async (f) => {
    if (await c.match(tagged(f))) return;
    const r = await fetch(at(f), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    await c.put(tagged(f), r);
  }));
  self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE), keep = new Set(Object.keys(FILES).map(tagged));
  for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), scope = self.registration.scope;
  if (e.request.method !== 'GET' || !u.href.startsWith(scope)) return;
  let f = decodeURIComponent(u.pathname.slice(new URL(scope).pathname.length));
  if (e.request.mode === 'navigate' && !(f in FILES)) f = 'index.html';
  if (!(f in FILES)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(tagged(f))).then((r) => r ?? fetch(e.request)));
});
