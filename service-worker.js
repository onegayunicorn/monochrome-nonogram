const CACHE_NAME = 'monochrome-nonogram-shell-v3';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './main.js',
  './nonogram-engine.js',
  './puzzle-validator.js',
  './statistics-engine.js',
  './gameplay.js',
  './workspace-views.js',
  './puzzle-creator.js',
  './settings-feature.js',
  './github-publishing-ui.js',
  './github-publisher.js',
  './offline-support.js',
  './background-engine.js',
  './screensaver.js',
  './adult-content.js',
  './offline-ai.js',
  './locales/en.json',
  './manifest.json',
  './app-icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  const shellPaths = new Set(APP_SHELL.map((asset) => new URL(asset, self.registration.scope).pathname));
  if (request.method !== 'GET' || requestUrl.origin !== self.location.origin || requestUrl.pathname.includes('/api/')) return;
  if (request.mode !== 'navigate' && !shellPaths.has(requestUrl.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const refreshFirst = request.mode === 'navigate'
      || ['document', 'script', 'style', 'manifest'].includes(request.destination)
      || new URL(request.url).pathname.endsWith('/locales/en.json');

    if (cached && !refreshFirst) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type !== 'opaque') {
        try { await cache.put(request, response.clone()); } catch { /* Keep the network response usable if quota is full. */ }
      }
      return response;
    } catch {
      if (cached) return cached;
      if (request.mode === 'navigate') {
        return (await cache.match(new URL('./index.html', self.registration.scope).href))
          || (await cache.match(new URL('./', self.registration.scope).href))
          || Response.error();
      }
      return Response.error();
    }
  })());
});