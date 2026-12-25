// Files kept inside the browser: for trying the app, and for browsers without folder access.
import { openDB } from './idb.js';
import { kindOf } from './common.js';

export class BrowserStore {
  constructor() { this.kind = 'browser'; this.label = 'This browser'; this.saveDelay = 500; }
  async list() { return (await (await openDB()).keys('files')).map((path) => ({ path, kind: kindOf(path) })).filter((f) => f.kind); }
  async #get(path) { const r = await (await openDB()).get('files', path); if (!r) throw new Error(`${path} was not found`); return r; }
  async readFile(path) { const r = await this.#get(path); return new File([r.data], path.split('/').pop(), { lastModified: r.at }); }
  async readText(path) { const r = await this.#get(path); return { text: typeof r.data === 'string' ? r.data : await r.data.text(), stamp: r.at }; }
  async writeText(path, text) { const at = Date.now(); await (await openDB()).put('files', { data: text, at }, path); return at; }
  async writeBlob(path, blob) { const at = Date.now(); await (await openDB()).put('files', { data: blob, at }, path); return at; }
  async remove(path) { await (await openDB()).del('files', path); }
  async exists(path) { return !!(await (await openDB()).get('files', path)); }
  async changed(path, stamp) { try { return (await this.#get(path)).at !== stamp; } catch { return false; } }
}
