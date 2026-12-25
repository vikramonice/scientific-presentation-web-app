import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** Lists every built file for the service worker, so the whole app is there offline. */
function offline() {
  return { name: 'offline', apply: 'build', closeBundle() {
    const out = path.resolve('dist'), files = {};
    for (const f of fs.readdirSync(out, { recursive: true })) {
      const p = path.join(out, f), rel = f.split(path.sep).join('/');
      if (fs.statSync(p).isDirectory() || rel === 'sw.js' || rel.includes('licenses/')) continue;
      files[rel] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 12);
    }
    const sw = fs.readFileSync('src/sw.js', 'utf8').replace('/*FILES*/{}', JSON.stringify(files));
    fs.writeFileSync(path.join(out, 'sw.js'), sw);
  } };
}
export default defineConfig({ base: './', worker: { format: 'es' }, build: { target: 'es2023', chunkSizeWarningLimit: 3000, assetsInlineLimit: 0 }, plugins: [offline()] });
