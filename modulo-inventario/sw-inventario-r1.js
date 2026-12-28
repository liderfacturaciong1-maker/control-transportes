/* PWA exclusiva de Inventario: sólo archivos de aplicación, no respuestas privadas. */
const VERSION='ct-inventario-offline-r3';
const ROOT='/modulo-inventario/';
const SHELL=[ROOT+'index.html',ROOT+'conteo.html',ROOT+'inventario-offline-r1.js?v=1',ROOT+'inventario-busqueda-r1.js?v=1',ROOT+'inventario-busqueda-r1.css?v=1',ROOT+'temas-inventario-v3.css?v=3.1',ROOT+'temas-inventario-v3.css?v=3',ROOT+'temas-inventario-v3.js?v=3','/config.js','/vendor/xlsx.min.js','/ct-session.js','/ct-acceso-tactil.css?v=1','/ct-acceso-tactil.js?v=1'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(VERSION);await c.addAll(SHELL.map(url=>new Request(url,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('ct-inventario-offline-')&&key!==VERSION)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;const u=new URL(event.request.url);if(u.origin!==location.origin)return;
 if(event.request.mode==='navigate'&&[ROOT,ROOT+'index.html',ROOT+'conteo.html'].includes(u.pathname)){
  event.respondWith((async()=>{try{const response=await fetch(event.request,{cache:'no-store'});if(response.ok)return response;throw Error('Navigation unavailable')}catch(_){return (await caches.match(u.pathname===ROOT?ROOT+'index.html':u.pathname,{cacheName:VERSION}))||Response.error()}})());return;
 }
 if(SHELL.includes(u.pathname+u.search))event.respondWith((async()=>{const c=await caches.open(VERSION),cached=await c.match(event.request);return cached||fetch(event.request)})());
});
