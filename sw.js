// VERSION and FILES are written by tools/stamp.mjs. Run `npm run stamp` before every release.
const VERSION = 'c0855a345b';
const FILES = ["index.html","manifest.webmanifest","css/app.css","js/app.js","js/config.js","js/model.js","js/store.js","js/sync.js","js/themes.js","fonts/heebo-hebrew-wght-normal.woff2","fonts/heebo-latin-wght-normal.woff2","icons/180.png","icons/192.png","icons/512.png"];
self.addEventListener('install', e => e.waitUntil(caches.open('gym-' + VERSION).then(c => c.addAll(['./', ...FILES].map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gym-') && k !== 'gym-' + VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open('gym-' + VERSION).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
