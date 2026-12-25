// OneDrive through Microsoft Graph, for the phone (and any browser without folder access).
// Everything read is kept in the browser, so a talk opens and can be edited offline;
// edits wait there and are sent when the connection is back. The server's eTag guards every
// save, so a version written on another device is never overwritten.
import { openDB, kv } from './idb.js';
import { Conflict, kindOf, skipDir } from './common.js';

const API = { graph: 'https://graph.microsoft.com/v1.0', login: 'https://login.microsoftonline.com/common/oauth2/v2.0' };
export const setApi = (o) => Object.assign(API, o); // tests point this at a stand-in server
const SCOPE = 'Files.ReadWrite offline_access';
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const redirectUri = () => new URL('.', location.href.split(/[?#]/)[0]).href;

// ---- sign-in (authorization code with PKCE, no secret and no server) ----
export async function signIn(clientId) {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(12)));
  await kv.set('od-login', { clientId, verifier, state });
  const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query', scope: SCOPE, state, code_challenge_method: 'S256', code_challenge: b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))) });
  location.assign(`${API.login}/authorize?${q}`);
}
/** Call at start-up; true when this page load is the return from Microsoft's sign-in. */
export async function finishSignIn() {
  const q = new URLSearchParams(location.search);
  if (!q.has('state') || !(q.has('code') || q.has('error'))) return false;
  history.replaceState(null, '', redirectUri());
  const login = await kv.get('od-login');
  await kv.del('od-login');
  if (!login || login.state !== q.get('state')) return false;
  if (q.has('error')) throw new Error(q.get('error_description')?.split('\n')[0] ?? 'Sign-in was cancelled');
  await token({ client_id: login.clientId, grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: login.verifier });
  return true;
}
async function token(body) {
  const r = await fetch(`${API.login}/token`, { method: 'POST', body: new URLSearchParams({ ...body, scope: SCOPE }) });
  const j = await r.json();
  if (!r.ok) { if (j.error === 'invalid_grant') await kv.del('od-token'); throw new SignedOut(j.error_description?.split('\n')[0]); }
  const t = { clientId: body.client_id, access: j.access_token, refresh: j.refresh_token ?? body.refresh_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  await kv.set('od-token', t);
  return t;
}
export class SignedOut extends Error { constructor(m) { super(m ?? 'Please sign in to OneDrive again'); } }
export const signedIn = async () => !!(await kv.get('od-token'));
export const signOut = () => kv.del('od-token');

let refreshing;
async function access() {
  const t = await kv.get('od-token');
  if (!t) throw new SignedOut();
  if (Date.now() < t.until) return t.access;
  refreshing ??= token({ client_id: t.clientId, grant_type: 'refresh_token', refresh_token: t.refresh }).finally(() => { refreshing = null; });
  return (await refreshing).access;
}
async function graph(path, opt = {}, again = true) {
  const r = await fetch(path.startsWith('http') ? path : API.graph + path, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${await access()}` } });
  if (r.status === 429 && again) { await new Promise((ok) => setTimeout(ok, 1000 * Math.min(20, +r.headers.get('Retry-After') || 2))); return graph(path, opt, false); }
  if (r.status === 401) throw new SignedOut();
  return r;
}
async function json(path, opt) {
  const r = await graph(path, opt);
  if (!r.ok) throw Object.assign(new Error(`OneDrive answered ${r.status}`), { status: r.status });
  return r.json();
}
const FIELDS = '$select=id,name,size,eTag,cTag,file,folder,image,parentReference&$top=200';
async function children(id) {
  const out = [];
  let url = id ? `/me/drive/items/${id}/children?${FIELDS}` : `/me/drive/root/children?${FIELDS}`;
  while (url) { const j = await json(url); out.push(...j.value); url = j['@odata.nextLink']; }
  return out;
}
export const folders = async (id) => (await children(id)).filter((x) => x.folder && !skipDir(x.name)).map((x) => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name));

// ---- the store ----
const offline = (e) => e instanceof TypeError || !navigator.onLine; // fetch throws TypeError without a connection

export class OneDriveStore {
  constructor({ id, name }) { this.root = id; this.kind = 'onedrive'; this.label = name; this.saveDelay = 2500; this.items = new Map(); this.dirs = new Map([['', id]]); }
  #key(p) { return `${this.root}|${p}`; }
  async #saved(p) { return (await openDB()).get('cloud', this.#key(p)); }
  async #save(p, v) { return (await openDB()).put('cloud', v, this.#key(p)); }

  async list() {
    try {
      const items = new Map(), dirs = new Map([['', this.root]]);
      const walk = async (id, at, depth) => {
        const kids = await children(id);
        await Promise.all(kids.map(async (x) => {
          const path = at + x.name;
          if (x.folder) { if (!skipDir(x.name) && depth < 6) { dirs.set(path, x.id); await walk(x.id, path + '/', depth + 1); } } else if (kindOf(x.name)) items.set(path, { id: x.id, etag: x.eTag, ctag: x.cTag, size: x.size, w: x.image?.width, h: x.image?.height });
        }));
      };
      await walk(this.root, '', 0);
      this.items = items; this.dirs = dirs; this.offline = false;
      await this.#save('', { items, dirs });
    } catch (e) {
      const last = await this.#saved('');
      if (!last || !(offline(e) || e instanceof SignedOut)) throw e;
      this.items = last.items; this.dirs = last.dirs; this.offline = true;
    }
    return [...this.items].map(([path, i]) => ({ path, kind: kindOf(path), w: i.w, h: i.h }));
  }
  async #download(path) {
    const it = this.items.get(path);
    if (!it) throw new Error(`${path} was not found`);
    const meta = await json(`/me/drive/items/${it.id}`);
    const r = await fetch(meta['@microsoft.graph.downloadUrl']); // already signed; adding our token would break it
    if (!r.ok) throw new Error(`OneDrive answered ${r.status}`);
    Object.assign(it, { etag: meta.eTag, ctag: meta.cTag });
    return { blob: await r.blob(), etag: meta.eTag, ctag: meta.cTag };
  }
  async readFile(path) {
    const have = await this.#saved(path), it = this.items.get(path);
    if (have?.blob && (!it || have.ctag === it.ctag || this.offline)) return named(have.blob, path);
    try { const d = await this.#download(path); await this.#save(path, d); return named(d.blob, path); } catch (e) { if (have?.blob && offline(e)) return named(have.blob, path); throw e; }
  }
  /** Microsoft's own scaled copy: saves phone data, and needs no decoding of the full figure. */
  async readLight(path) {
    const it = this.items.get(path);
    if (!it || /\.svg$/i.test(path)) return this.readFile(path);
    const key = `light:${path}`, have = await this.#saved(key);
    if (have && (have.ctag === it.ctag || this.offline)) return have.blob;
    try {
      const j = await json(`/me/drive/items/${it.id}/thumbnails?select=c1600x1600`);
      const url = j.value?.[0]?.c1600x1600?.url;
      const r = url && await fetch(url);
      if (!r?.ok) throw new Error('no thumbnail');
      const blob = await r.blob(); await this.#save(key, { blob, ctag: it.ctag });
      return blob;
    } catch (e) { if (have) return have.blob; return this.readFile(path); }
  }
  async readText(path) {
    const have = await this.#saved(path);
    if (have?.dirty !== undefined) return { text: have.dirty, stamp: have.etag, waiting: true };
    const it = this.items.get(path);
    if (have?.blob && (this.offline || (it && have.etag === it.etag))) return { text: await have.blob.text(), stamp: have.etag };
    try { const d = await this.#download(path); await this.#save(path, d); return { text: await d.blob.text(), stamp: d.etag }; } catch (e) {
      if (have?.blob && (offline(e) || e instanceof SignedOut)) return { text: await have.blob.text(), stamp: have.etag };
      throw e;
    }
  }
  async writeText(path, text, stamp) {
    const have = await this.#saved(path) ?? {};
    // keep it here first: whatever happens to the connection, the words are safe
    await this.#save(path, { ...have, etag: stamp ?? have.etag, dirty: text });
    try { return await this.#push(path, text, stamp); } catch (e) {
      if (offline(e) || e instanceof SignedOut) { this.waiting = true; return stamp; }
      if (e instanceof Conflict) await this.#save(path, { ...have, etag: undefined, blob: undefined, dirty: undefined });
      throw e;
    }
  }
  async #push(path, text, stamp) {
    const blob = new Blob([text], { type: 'text/plain' });
    const it = await this.#put(path, blob, stamp);
    await this.#save(path, { blob, etag: it.eTag, ctag: it.cTag });
    return it.eTag;
  }
  async #put(path, blob, stamp) {
    const known = this.items.get(path), cut = path.lastIndexOf('/');
    const type = { 'Content-Type': blob.type || 'application/octet-stream' };
    let r;
    if (blob.size > 3.9e6) return this.#putLarge(path, blob);
    if (known) r = await graph(`/me/drive/items/${known.id}/content`, { method: 'PUT', body: blob, headers: { ...type, ...(stamp ? { 'If-Match': stamp } : {}) } });
    else r = await graph(`/me/drive/items/${await this.#dir(cut < 0 ? '' : path.slice(0, cut))}:/${encodeURIComponent(path.slice(cut + 1))}:/content?@microsoft.graph.conflictBehavior=${stamp === null ? 'replace' : 'fail'}`, { method: 'PUT', body: blob, headers: type });
    if (r.status === 412 || r.status === 409) throw new Conflict(path);
    if (!r.ok) throw Object.assign(new Error(`OneDrive could not save (${r.status})`), { status: r.status });
    const x = await r.json();
    this.items.set(path, { ...known, id: x.id, etag: x.eTag, ctag: x.cTag });
    return x;
  }
  async #putLarge(path, blob) {
    const cut = path.lastIndexOf('/'), dir = await this.#dir(cut < 0 ? '' : path.slice(0, cut));
    const s = await json(`/me/drive/items/${dir}:/${encodeURIComponent(path.slice(cut + 1))}:/createUploadSession`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }) });
    const step = 320 * 1024 * 16;
    for (let at = 0; ; at += step) {
      const part = blob.slice(at, at + step);
      const r = await fetch(s.uploadUrl, { method: 'PUT', body: part, headers: { 'Content-Range': `bytes ${at}-${at + part.size - 1}/${blob.size}` } });
      if (!r.ok) throw new Error(`OneDrive could not save (${r.status})`);
      if (r.status !== 202) { const x = await r.json(); this.items.set(path, { id: x.id, etag: x.eTag, ctag: x.cTag }); return x; }
    }
  }
  async #dir(path) {
    if (this.dirs.has(path)) return this.dirs.get(path);
    const cut = path.lastIndexOf('/'), up = await this.#dir(cut < 0 ? '' : path.slice(0, cut));
    const x = await json(`/me/drive/items/${up}/children`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: path.slice(cut + 1), folder: {}, '@microsoft.graph.conflictBehavior': 'replace' }) });
    this.dirs.set(path, x.id);
    return x.id;
  }
  async writeBlob(path, blob) { return (await this.#put(path, blob, null)).eTag; }
  async exists(path) { return this.items.has(path); }
  async changed(path, stamp) {
    const it = this.items.get(path);
    if (!it || !navigator.onLine) return false;
    try { const x = await json(`/me/drive/items/${it.id}?$select=id,eTag,cTag`); it.etag = x.eTag; return x.eTag !== stamp; } catch { return false; }
  }
  /** Sends edits made offline. Returns what happened to each: {path, stamp} or {path, conflict, text}. */
  async sync() {
    const out = [], db = await openDB(), pre = `${this.root}|`;
    for (const k of await db.keys('cloud')) {
      if (!k.startsWith(pre)) continue;
      const v = await db.get('cloud', k), path = k.slice(pre.length);
      if (v?.dirty === undefined) continue;
      try { out.push({ path, stamp: await this.#push(path, v.dirty, v.etag) }); } catch (e) {
        if (!(e instanceof Conflict)) return out; // still offline, or signed out: try again later
        await db.put('cloud', {}, k);
        out.push({ path, conflict: true, text: v.dirty });
      }
    }
    this.waiting = false;
    return out;
  }
}
const named = (blob, path) => (blob instanceof File ? blob : new File([blob], path.split('/').pop(), { type: blob.type }));
