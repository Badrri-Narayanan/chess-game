// Offline support: the app's own files are fetched fresh when online and served from the
// cache when offline; the pinned CDN libraries never change, so they come from the cache first.
const CACHE = 'chess-v1';

const APP_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './css/styles.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/main.js',
  './js/vendor.js',
  './js/util.js',
  './js/engine.js',
  './js/storage.js',
  './js/themes.js',
  './js/coach.js',
  './js/review.js',
  './js/stats.js',
  './js/scene.js',
  './js/game.js',
  './js/ui.js',
  './js/pwa.js'
];

const CDN_FILES = [
  'https://cdn.jsdelivr.net/npm/phaser@4.2.1/dist/phaser.esm.min.js',
  'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([...APP_FILES, ...CDN_FILES])).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  } else if (CDN_FILES.includes(request.url)) {
    event.respondWith(cacheFirst(request));
  }
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') return cache.match('./index.html');
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}
