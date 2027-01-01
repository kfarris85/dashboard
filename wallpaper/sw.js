// Wallpaper only: keeps the page and its fonts so it opens when the PC starts before the internet does. Scores are never saved here.
// Old versions are cleared by name; the dashboard's (gc-*) and War Room's (mr-*) saved copies share this address and are left alone.
const CACHE='wp-v2';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.add(new Request('./',{cache:'reload'}))).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(/^wp-v/.test(k)&&k!==CACHE)await caches.delete(k);await self.clients.claim()})())});
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
  if(/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){e.respondWith(caches.match(q).then(m=>m||fetch(q).then(r=>{if(r.ok||r.type==='opaque'){const c=r.clone();caches.open(CACHE).then(x=>x.put(q,c)).catch(()=>{})}return r})));return}
  if(q.mode!=='navigate')return;
  const net=fetch(q).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put('./',c)).catch(()=>{})}return r}),late=new Promise(z=>setTimeout(z,4000)).then(()=>caches.match('./')).then(m=>m||net);
  e.respondWith(Promise.race([net,late]).catch(()=>caches.match('./').then(m=>m||Response.error())))});
