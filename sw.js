const CACHE = 'tahoe-cocktails-v2.15';
const FILES = ['./index.html', './manifest.json', './icon-180.png', './icon-192.png',
  './icon-512.png', './recipes.js', './config.js', './v2.js?v=2.15', './v2.css?v=2.15'];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map(url => new Request(url, { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('tahoe-cocktails-') && key !== CACHE) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (event.request.mode === 'navigate' && [new URL(self.registration.scope).pathname, new URL('./index.html', self.registration.scope).pathname].includes(url.pathname)) {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html', { cacheName: CACHE })));
    return;
  }
  if (FILES.some(file => new URL(file, self.registration.scope).href === url.href)) {
    event.respondWith(caches.match(event.request, { cacheName: CACHE }).then(hit => hit || fetch(event.request)));
  }
});
