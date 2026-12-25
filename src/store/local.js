// A real folder on this computer, through the File System Access API (Chrome and Edge).
import { Conflict, kindOf, skipDir } from './common.js';

export const canUseFolders = () => 'showDirectoryPicker' in window;

export class LocalStore {
  constructor(root) { this.root = root; this.kind = 'folder'; this.label = root.name; this.saveDelay = 700; this.handles = new Map(); }
  static async pick() { return new LocalStore(await window.showDirectoryPicker({ id: 'talks', mode: 'readwrite' })); }
  /** Chrome asks again after a restart; that needs a click, so `ask` is only true from one. */
  async allowed(ask) {
    const o = { mode: 'readwrite' };
    if ((await this.root.queryPermission(o)) === 'granted') return true;
    return ask ? (await this.root.requestPermission(o)) === 'granted' : false;
  }
  async list() {
    const out = [], handles = new Map();
    const walk = async (dir, at, depth) => {
      const subs = [];
      for await (const [name, h] of dir.entries()) {
        const path = at + name;
        if (h.kind === 'directory') { if (!skipDir(name) && depth < 6) subs.push([h, path]); } else { const kind = kindOf(name); if (kind) { handles.set(path, h); out.push({ path, kind }); } }
      }
      await Promise.all(subs.map(([h, p]) => walk(h, p + '/', depth + 1)));
    };
    await walk(this.root, '', 0);
    this.handles = handles;
    return out;
  }
  async #handle(path, create = false) {
    if (this.handles.has(path)) return this.handles.get(path);
    const parts = path.split('/'), name = parts.pop();
    let d = this.root;
    for (const p of parts) d = await d.getDirectoryHandle(p, { create });
    const h = await d.getFileHandle(name, { create });
    this.handles.set(path, h);
    return h;
  }
  async readFile(path) { return (await this.#handle(path)).getFile(); }
  async readText(path) { const f = await this.readFile(path); return { text: await f.text(), stamp: f.lastModified }; }
  async writeText(path, text, stamp) {
    if (stamp !== undefined && await this.changed(path, stamp)) {
      const now = await this.readText(path);
      if (now.text !== text) throw new Conflict(path);
      return now.stamp;
    }
    return this.writeBlob(path, new Blob([text]));
  }
  async writeBlob(path, blob) {
    const h = await this.#handle(path, true);
    const w = await h.createWritable(); // written beside the file and swapped in, so a crash cannot truncate it
    await w.write(blob); await w.close();
    return (await h.getFile()).lastModified;
  }
  async exists(path) { try { await (await this.#handle(path)).getFile(); return true; } catch { this.handles.delete(path); return false; } }
  async changed(path, stamp) { try { return (await this.readFile(path)).lastModified !== stamp; } catch { return false; } }
}
