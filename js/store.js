// Everything lives in IndexedDB on the phone. `docs` is an in-memory copy, and every change is written straight through.
import { SCHEMA, migrate, cleanAll, clean, merge, seed } from './model.js';

let db;
export let docs = {};
const listeners = new Set();
export const onChange = f => listeners.add(f);
const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = (stores, mode, f) => new Promise((ok, no) => {
  const t = db.transaction(stores, mode); let out;
  t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error || new Error('aborted'));
  out = f(...[].concat(stores).map(s => t.objectStore(s)));
});
export let writeError = null;
const fail = e => { writeError = e; listeners.forEach(f => f('error')); };

export async function open() {
  const r = indexedDB.open('gym', 1);
  r.onupgradeneeded = () => { for (const s of ['docs', 'photos', 'local']) r.result.createObjectStore(s); };
  db = await ask(r);
  const rows = await ask(db.transaction('docs').objectStore('docs').getAll());
  const v = await local('schema');
  let snap = { v: v || SCHEMA, docs: Object.fromEntries(rows.map(d => [d.id, d])) };
  if (snap.v < SCHEMA) { await setLocal('before-v' + SCHEMA, snap); snap = migrate(snap); await replace(snap.docs); }
  else if (snap.v > SCHEMA) throw new Error('newer-version');
  if (v !== SCHEMA) await setLocal('schema', SCHEMA);
  docs = snap.docs;
  const missing = Object.values(seed()).filter(d => !docs[d.id]);
  if (missing.length) { for (const d of missing) docs[d.id] = d; await write(missing); }
  navigator.storage?.persist?.().catch(() => {});
}
const write = ds => tx('docs', 'readwrite', s => { for (const d of ds) s.put(d, d.id); });
const replace = all => tx('docs', 'readwrite', s => { s.clear(); for (const d of Object.values(all)) s.put(d, d.id); });

export const all = type => Object.values(docs).filter(d => d.type === type && !d.del);
export const get = id => docs[id] && !docs[id].del ? docs[id] : null;
// Later than any earlier stamp of the same record, even if the phone's clock moved back.
const stamp = id => Math.max(Date.now(), (docs[id]?.t || 0) + 1);
export function save(...items) {
  const ds = items.map(d => structuredClone({ ...d, t: stamp(d.id) }));
  for (const d of ds) docs[d.id] = d;
  listeners.forEach(f => f('local'));
  return write(ds).catch(fail);
}
export const remove = id => docs[id] ? save({ id, type: docs[id].type, del: true }) : Promise.resolve();

export async function applyRemote(remote) {
  const m = merge(docs, cleanAll(remote));
  if (m.changed.length) { docs = m.docs; await write(m.changed.map(id => docs[id])); listeners.forEach(f => f('remote')); }
  return m.push;
}

export const local = k => ask(db.transaction('local').objectStore('local').get(k));
export const setLocal = (k, v) => tx('local', 'readwrite', s => { v === undefined ? s.delete(k) : s.put(v, k); });

/* photos: bytes rather than Blobs, which older iOS versions could lose */
export const photo = id => ask(db.transaction('photos').objectStore('photos').get(id));
export const photoIds = () => ask(db.transaction('photos').objectStore('photos').getAllKeys());
export const putPhoto = (id, p) => tx('photos', 'readwrite', s => { s.put(p, id); });
export const dropPhoto = id => tx('photos', 'readwrite', s => { s.delete(id); });
export const neededPhotos = () => [...new Set(all('exercise').flatMap(x => x.photos))];

/* backup file: all records and photos in one JSON */
const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export async function exportAll() {
  const photos = {};
  for (const id of neededPhotos()) { const p = await photo(id); if (p) photos[id] = b64(p.buf); }
  return JSON.stringify({ app: 'gym', v: SCHEMA, at: new Date().toISOString(), docs, photos });
}
// Brings back everything in the file, deleted items included. Records that are not in the file stay.
export async function importAll(text) {
  let f; try { f = JSON.parse(text); } catch { throw new Error('bad-data'); }
  if (f?.app !== 'gym') throw new Error('bad-data');
  const snap = migrate(f), back = Object.values(snap.docs).map(clean).filter(d => d && !d.del);
  await setLocal('before-restore', { v: SCHEMA, docs });
  for (const [id, s] of Object.entries(f.photos || {})) if (/^[\w-]{1,80}$/.test(id) && !(await photo(id))) await putPhoto(id, { buf: unb64(s), up: false });
  const live = all('workout').find(w => w.status === 'active');
  await save(...back.filter(d => !(d.status === 'active' && live && live.id !== d.id)));
  listeners.forEach(f => f('remote'));
  return back.filter(d => d.type === 'workout').length;
}
