/* PWA: no se almacenan datos privados, sesiones ni respuestas de Supabase. */
const CACHE = 'control-transportes-pwa-shell-v10-links1';
const OFFLINE = '/offline.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(OFFLINE)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('control-transportes-pwa-shell-') && k !== CACHE).map(k => caches.delete(k)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(fetch(event.request,{cache:"no-store"}).catch(() => caches.match(OFFLINE)));
});
self.addEventListener('push',event=>{event.waitUntil(self.registration.showNotification('FURIA NOTIFY · CD GIRARDOTA',{body:'Tu resumen diario está disponible. Ingresa con tu PIN para consultar la información.',icon:'/icons/icon-192.png',badge:'/icons/icon-192.png',tag:'furia-daily',data:{url:'/?furia_notify=daily'}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const target='/?furia_notify=daily';const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});const c=cs.find(x=>{const u=new URL(x.url);return u.origin===self.location.origin&&['/','/index.html'].includes(u.pathname)&&!u.searchParams.has('ct_panel')&&!u.searchParams.has('ct_modulo');});if(c){await c.focus();c.postMessage({type:'FURIA_OPEN_DAILY'});return;}return self.clients.openWindow(target);})());});
