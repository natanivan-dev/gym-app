// Dropbox sync, limited to the app's own folder. data.json holds every record; photos are separate files.
import { SCHEMA, migrate } from './model.js';
import * as store from './store.js';
import { DROPBOX_KEY } from './config.js';

const ls = { get: k => { try { return JSON.parse(localStorage.getItem('gym.' + k)); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('gym.' + k) : localStorage.setItem('gym.' + k, JSON.stringify(v)); } catch {} } };
export const key = () => DROPBOX_KEY || ls.get('dbx.key') || '';
export const setKey = k => ls.set('dbx.key', k.trim());
export const connected = () => !!ls.get('dbx.refresh');
export const state = { status: connected() ? 'idle' : 'off', last: ls.get('dbx.last') }; // off | idle | busy | offline | error | expired | newer | full
let notify = () => {};
export const onState = f => { notify = f; };
const set = s => { state.status = s; notify(); };

/* sign in: Dropbox shows a code and the person pastes it, so no redirect has to find its way back into a Home Screen app */
const b64url = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function authUrl() {
  let v = ls.get('dbx.verifier');
  if (!v) { v = b64url(crypto.getRandomValues(new Uint8Array(48))); ls.set('dbx.verifier', v); }
  const c = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  return 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: key(), response_type: 'code', code_challenge: c, code_challenge_method: 'S256', token_access_type: 'offline' });
}
let token = null, tokenEnd = 0;
async function tokenCall(body) {
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: key(), ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('auth'), { auth: r.status === 400 || r.status === 401 });
  token = j.access_token; tokenEnd = Date.now() + (j.expires_in - 120) * 1000;
  return j;
}
export async function connect(code) {
  const j = await tokenCall({ grant_type: 'authorization_code', code: code.trim(), code_verifier: ls.get('dbx.verifier') || '' });
  ls.set('dbx.refresh', j.refresh_token); ls.set('dbx.verifier', null);
  return sync();
}
export function disconnect() { token = null; ['dbx.refresh', 'dbx.last', 'dbx.backup'].forEach(k => ls.set(k, null)); state.last = null; set('off'); }

async function call(path, arg, body, retry = true) {
  if (!token || Date.now() > tokenEnd) await tokenCall({ grant_type: 'refresh_token', refresh_token: ls.get('dbx.refresh') });
  const r = await fetch('https://content.dropboxapi.com/2/files/' + path, { method: 'POST', body, headers: { Authorization: 'Bearer ' + token, 'Dropbox-API-Arg': JSON.stringify(arg), ...(body !== undefined && { 'Content-Type': 'application/octet-stream' }) } });
  if (r.status === 401 && retry) { token = null; return call(path, arg, body, false); }
  if (r.ok) return r;
  const why = (await r.text()).slice(0, 300);
  throw Object.assign(new Error('dropbox ' + r.status), { http: r.status, why, wait: Number(r.headers.get('Retry-After')) || 0 });
}
const upload = (path, body, mode = 'overwrite') => call('upload', { path, mode, mute: true }, body);

let running = false, again = false, timer;
export function soon(ms = 2500) { if (!connected()) return; clearTimeout(timer); timer = setTimeout(sync, ms); }
export async function sync() {
  if (!connected()) return;
  if (running) { again = true; return; }
  running = true; again = false; clearTimeout(timer); set('busy');
  let wait = 0, least = 500;
  try {
    for (let tries = 0; ; tries++) {
      let rev = null, push = true;
      try {
        const r = await call('download', { path: '/data.json' });
        rev = JSON.parse(r.headers.get('Dropbox-API-Result')).rev;
        // A file that cannot be read is never overwritten: this throws first.
        push = await store.applyRemote(migrate(await r.json()).docs);
      } catch (e) { if (!(e.http === 409 && /not_found/.test(e.why))) throw e; }
      if (!push) break;
      const body = JSON.stringify({ app: 'gym', v: SCHEMA, docs: store.docs });
      try { await upload('/data.json', body, rev ? { '.tag': 'update', update: rev } : 'add'); }
      catch (e) { if (e.http === 409 && /conflict/.test(e.why) && tries < 3) continue; throw e; }
      const week = new Date().toISOString().slice(0, 8) + String(Math.ceil(new Date().getDate() / 7)).padStart(2, '0');
      if (ls.get('dbx.backup') !== week) { await upload(`/backups/${week}.json`, body); ls.set('dbx.backup', week); }
      break;
    }
    const have = new Set(await store.photoIds());
    for (const id of store.neededPhotos()) {
      if (!have.has(id)) {
        try { const buf = await (await call('download', { path: `/photos/${id}.jpg` })).arrayBuffer(); await store.putPhoto(id, { buf, up: true }); }
        catch (e) { if (e.http !== 409) throw e; }
      } else { const p = await store.photo(id); if (!p.up) { await upload(`/photos/${id}.jpg`, p.buf); await store.putPhoto(id, { ...p, up: true }); } }
    }
    state.last = Date.now(); ls.set('dbx.last', state.last); set('idle');
  } catch (e) {
    if (e.auth) set('expired');
    else if (e.message === 'newer-version') set('newer');
    else if (e.http === 409 && /insufficient_space/.test(e.why)) set('full');
    else if (e.http === 429 || e.http >= 500) { set('offline'); wait = least = Math.max(30, e.wait) * 1000; }
    else if (e instanceof TypeError) { set('offline'); wait = 60000; }
    else { console.error(e); set('error'); }
  }
  running = false;
  // Asked again meanwhile (a change, or the connection came back): retry soon, unless Dropbox itself asked to wait.
  if (again) soon(least); else if (wait) soon(wait);
}
