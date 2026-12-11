/* Solo almacena una pantalla genérica sin datos privados. */
const CACHE='ct-salidas-shell-r113';const OFFLINE='/control-salidas/offline.html';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.add(OFFLINE)));self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ct-salidas-shell-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'&&e.request.method==='GET'&&new URL(e.request.url).origin===self.location.origin)e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>caches.match(OFFLINE)));});
