/* PWA: no se almacenan datos privados, sesiones ni respuestas de Supabase. */
const CACHE = 'control-transportes-pwa-shell-v10';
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
self.addEventListener('push',event=>{event.waitUntil(self.registration.showNotification('FURIA NOTIFY · CD GIRARDOTA',{body:'Tu resumen diario está disponible. Ingresa con tu PIN para consultar la información.',icon:'/icons/icon-192.png',badge:'/icons/icon-192.png',tag:'furia-daily',data:{url:'/'}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async cs=>{const c=cs.find(x=>new URL(x.url).origin===self.location.origin);if(c){await c.focus();return;}return self.clients.openWindow('/');}));});
