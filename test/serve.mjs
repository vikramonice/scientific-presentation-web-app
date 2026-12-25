// Serves dist/ on a free port, for the browser tests.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
export const serve = (root = 'dist') => new Promise((ok) => {
  const s = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(b); }); });
  s.listen(0, () => ok({ url: `http://localhost:${s.address().port}/`, close: () => s.close() }));
});
