// Vite injects the exact asset names and revision into the production worker.
const CACHE_NAME = 'crimesafe-shell-REVISION';
const OFFLINE_ASSETS = ['/index.html', '/manifest.json', '/icon.svg' /* BUILD_ASSETS */];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(OFFLINE_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('crimesafe-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && /^\/(?:index\.html|safe-route|heatmap|predict|emergency|analytics|ncrb|about|journey)?\/?$/.test(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
  } else if (OFFLINE_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE_NAME, ignoreVary: true }).then(hit => hit || fetch(request)));
  }
});
