// A few lines around IndexedDB: named stores of key -> value.
const STORES = ['kv', 'light', 'files', 'cloud'];
let opened;
export function openDB() {
  return opened ??= new Promise((ok, no) => {
    const r = indexedDB.open('sastrugi', 1);
    r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s));
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const run = (store, mode, f) => new Promise((ok2, no2) => {
        const t = r.result.transaction(store, mode), q = f(t.objectStore(store));
        t.oncomplete = () => ok2(q?.result); t.onerror = t.onabort = () => no2(t.error);
      });
      ok({
        get: (s, k) => run(s, 'readonly', (o) => o.get(k)),
        put: (s, v, k) => run(s, 'readwrite', (o) => o.put(v, k)),
        del: (s, k) => run(s, 'readwrite', (o) => o.delete(k)),
        keys: (s) => run(s, 'readonly', (o) => o.getAllKeys()),
      });
    };
  });
}
export const kv = {
  get: async (k) => (await openDB()).get('kv', k),
  set: async (k, v) => (await openDB()).put('kv', v, k),
  del: async (k) => (await openDB()).del('kv', k),
};
