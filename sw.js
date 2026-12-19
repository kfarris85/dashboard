// Model Game Center service worker: makes the dashboard installable and lets it open with the last
// data it saw when signal is bad. Network first for everything on this site (always fresh when online);
// the cached copy is only a fallback. ESPN and other outside sites are never touched.
const CACHE = 'gc-v1199';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png'];   // Dec 15 2026: page split into index.html + app.css + app.js (arena.js is cached the first time the Arena opens)   // history.js/picks.js (Nov 5 snapshots) dropped Dec 11 2026
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
});
