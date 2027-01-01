// Model Game Center service worker: makes the dashboard installable and lets it open with the last
// data it saw when signal is bad. Network first for everything on this site (always fresh when online);
// the cached copy is the fallback when a request fails or stalls (Dec 19 2026: a stalled signal used to leave a blank page forever). ESPN and other outside sites are never touched.
const CACHE = 'gc-v1291';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png'];   // Dec 15 2026: page split into index.html + app.css + app.js (arena.js is cached the first time the Arena opens)   // history.js/picks.js (Nov 5 snapshots) dropped Dec 11 2026
// the page asks for its files as app.js?v=BUILD, and the browser may serve those from memory without asking here, so save them by that exact name at install
self.addEventListener('install', e => { e.waitUntil((async () => {
  const c = await caches.open(CACHE), add = u => c.add(new Request(u, { cache: 'reload' })).catch(() => {});
  await Promise.all(SHELL.map(add));
  const page = await c.match('index.html'), vs = page ? [...(await page.text()).matchAll(/(?:href|src)="([^":]+\?v=[^"]+)"/g)].map(m => m[1]) : [];
  await Promise.all(vs.map(add));
})()); self.skipWaiting(); });
// only this app's old shells go: War Room's offline copy (mr-*) and the saved scores (gc-sb-backup) share this address and must survive a release
self.addEventListener('activate', e => { e.waitUntil((async () => {
  const now = await caches.open(CACHE);
  for (const k of (await caches.keys()).filter(k => /^gc-v1291\d/.test(k) && k !== CACHE)) {
    const old = await caches.open(k);   // keep the last picks, lines and ranks through a release, until fresh ones land
    for (const q of await old.keys()) if (/\/data\/[^/]+\.json$/.test(q.url) && !(await now.match(q))) { const r = await old.match(q); if (r) await now.put(q, r).catch(() => {}); }
    await caches.delete(k);
  }
  await self.clients.claim();
})()); });
let slowAt = 0;   // once the page itself stalls, its files stop waiting too
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== self.location.origin) return;
  const data = u.pathname.includes('/data/');
  const exact = () => caches.match(q), any = () => exact().then(m => m || caches.match(q, { ignoreSearch: true }));
  const net = fetch(q).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(q, cp)).catch(() => {}); } return r; });
  const late = new Promise(ok => setTimeout(ok, !data && Date.now() - slowAt < 15000 ? 500 : 4000))
    .then(() => q.mode!=='navigate'&&u.searchParams.has('v') ? exact() : any())   // never pair a new page with old code just because it is slow
    .then(m => { if (m && q.mode === 'navigate') slowAt = Date.now(); return m || net; });
  e.respondWith(Promise.race([net, late]).catch(() => any().then(m => m || caches.match('index.html'))));
});
