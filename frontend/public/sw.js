// Vite injects the exact asset names and revision into the production worker.
const BASE = new URL(self.registration.scope).pathname;
const PREFIX = BASE === '/' ? 'crimesafe-shell-' : `crimesafe:${BASE}:`;
const CACHE_NAME = PREFIX + 'REVISION';
const OFFLINE_ASSETS = ['index.html', 'manifest.json', 'icon.svg' /* BUILD_ASSETS */].map(path => BASE + path);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(OFFLINE_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  const route = url.pathname.slice(BASE.length);
  if (request.mode === 'navigate' && /^(?:index\.html|safe-route|heatmap|predict|emergency|contacts|account|privacy|delete-account|analytics|ncrb|about|journey)?\/?$/.test(route)) {
    event.respondWith(fetch(request).catch(() => caches.match(BASE + 'index.html', { cacheName: CACHE_NAME })));
  } else if (OFFLINE_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE_NAME, ignoreVary: true }).then(hit => hit || fetch(request)));
  }
});
