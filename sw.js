// IEEE CDC 2026 PWA Service Worker (v2: single-download offline cache + 2.5s Lie-Fi timeout)
const CACHE_NAME = 'ieee-cdc-2026-v2';
const APP_SHELL = './index.html';
const CORE_ASSETS = [
  APP_SHELL,
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isNav = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  if (isNav) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cachedShell = await cache.match(APP_SHELL);
      const netPromise = fetch(req).then(res => {
        if (res && res.ok) {
          cache.put(APP_SHELL, res.clone()).catch(() => {});
          return res;
        }
        return cachedShell || res;
      });
      event.waitUntil(netPromise.catch(() => {}));

      if (!cachedShell) {
        return netPromise;
      }

      let timer;
      const timeoutPromise = new Promise(resolve => {
        timer = setTimeout(() => resolve(cachedShell), 2500);
      });

      try {
        const winner = await Promise.race([netPromise, timeoutPromise]);
        clearTimeout(timer);
        return winner || cachedShell;
      } catch (e) {
        clearTimeout(timer);
        return cachedShell;
      }
    })());
    return;
  }

  // Static same-origin assets (manifest, icons): cache-first with background refresh
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    const netPromise = fetch(req).then(res => {
      if (res && res.ok) {
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    });
    if (cached) {
      event.waitUntil(netPromise.catch(() => {}));
      return cached;
    }
    return netPromise.catch(() => new Response('', { status: 504 }));
  })());
});
