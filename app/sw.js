/* Guarda la app para que «En este teléfono» funcione sin internet. */
const CACHE = 'aea-movil-v2';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'motor.js', 'oido.js', 'campanas.js', 'cerebro.json', 'Anton-Regular.ttf', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // primero la red (para tener siempre la última versión); si no hay internet, lo guardado
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
