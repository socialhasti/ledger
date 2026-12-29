/**
 * StockOut Ledger V5 — Offline App Shell Service Worker
 * Security rule: ONLY caches versioned static app shell & pinned local dependencies.
 * NEVER caches /api/* responses or any private user/workspace data.
 */

const CACHE_NAME = 'stockout-ledger-v5-shell-3';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/vendor/tailwindcss.js',
  '/vendor/xlsx.full.min.js',
  '/js/v5-storage.js',
  '/js/v5-sync.js',
  '/js/v5-cloud-ui.js',
  '/js/v5-stock-export.js',
  '/js/v5-stock-baseline.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('stockout-ledger-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // NEVER cache API requests or non-GET requests
  if (req.method !== 'GET' || url.pathname.startsWith('/api/')) {
    return;
  }

  // Only handle same-origin static shell requests
  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((resp) => {
          if (resp && resp.ok && resp.type === 'basic') {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return resp;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
