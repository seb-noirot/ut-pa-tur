const version = 'ut-pa-tur-v4';
const shell = ['/', '/style.css', '/app.js', '/forecast.js', '/icons.js', '/weather-trend.js', '/i18n.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(shell)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('ut-pa-tur-') && key !== version) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !shell.includes(url.pathname)) return;
  event.respondWith(caches.open(version).then(async cache => (await cache.match(url.pathname)) || fetch(event.request)));
});
