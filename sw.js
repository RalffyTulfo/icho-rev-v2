/* ==========================================================================
   IChO Trap-First Trainer — Offline Service Worker (v2.0.1)
   - Static shell (HTML/CSS/JS/vendor KaTeX): cache-first with background refresh
   - Card bank JSON (./data/*.json): network-first with cache fallback
   - Never caches external cross-origin requests (e.g. api.github.com)
   ========================================================================== */

const CACHE_NAME = 'icho-trainer-v2.0.1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './css/builders.css',
  './css/motion.css',
  './vendor/katex/katex.inline.css',
  './vendor/katex/katex.min.js',
  './vendor/katex/contrib/mhchem.min.js',
  './data/icho-cards.json',
  './data/sample-interactions.json',
  './js/app.js',
  './js/utils.js',
  './js/math.js',
  './js/storage.js',
  './js/data.js',
  './js/router.js',
  './js/sound.js',
  './js/motion.js',
  './js/orbital3d.js',
  './js/labs.js',
  './js/views/landing.js',
  './js/views/lessons.js',
  './js/views/trainer.js',
  './js/views/deck.js',
  './js/views/labs.js',
  './js/builders/shared.js',
  './js/builders/checker.js',
  './js/builders/index.js',
  './js/builders/orbital.js',
  './js/builders/structure.js',
  './js/builders/isomer.js',
  './js/builders/balance.js',
  './js/builders/calculation.js',
  './js/builders/ranking.js',
  './js/builders/reason_chain.js',
  './js/builders/compare_table.js',
  './js/builders/placement.js',
  './js/builders/process_flow.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('icho-trainer-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/admin.html') || url.pathname.endsWith('/admin.js')) {
    return;
  }

  // Network-first for JSON card data and HTML navigations
  const isDataJson = url.pathname.includes('/data/') && url.pathname.endsWith('.json');
  const isNav = req.mode === 'navigate' || url.pathname.endsWith('.html');

  if (isDataJson || isNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || (isNav ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Cache-first for static assets (JS, CSS, KaTeX vendor, manifest)
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
