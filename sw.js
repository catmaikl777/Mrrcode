const CACHE_NAME = 'mrrcode-studio-v75';
const APP_SHELL = [
  './', './studio-ui.css', './studio-ui.js', './manifest.webmanifest',
  './mrrcode-icon-192.png', './mrrcode-icon-512.png',
  './ai/ai-studio.css',
  './ai/core/engine-knowledge.js', './ai/core/project-brain.js',
  './ai/core/transactions.js', './ai/core/runtime-intelligence.js',
  './ai/core/sprite-generator.js', './ai/core/gateway.js',
  './ai/core/bridge.js', './ai/core/tool-registry.js',
  './ai/core/testing.js', './ai/core/orchestrator.js',
  './ai/ui/ai-studio.js'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;

  // HTML, JS и CSS всегда сначала из сети: обновления AI Studio не должны залипать в кеше.
  const fresh = req.mode === 'navigate' || /\.(?:html|js|mjs|css)$/i.test(url.pathname);
  if (fresh) {
    event.respondWith(fetch(req).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
      }
      return response;
    }).catch(() => caches.match(req).then(cached => cached || (req.mode === 'navigate' ? caches.match('./') : undefined))));
    return;
  }

  event.respondWith(caches.match(req).then(cached => cached || fetch(req).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(req, response.clone()));
    return response;
  })));
});
