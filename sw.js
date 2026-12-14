// Service worker : réseau d'abord (les mises à jour arrivent dès qu'on est en
// ligne), cache en secours (le jeu reste jouable hors-ligne).
const CACHE = 'sky-soccer-v4';
const CORE = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './vendor/three.module.min.js',
  './src/main.js',
  './src/game.js',
  './src/course.js',
  './src/obstacles.js',
  './src/challenges.js',
  './src/i18n.js',
  './src/icons.js',
  './src/world.js',
  './src/players.js',
  './src/ui.js',
  './src/fx.js',
  './src/audio.js',
  './src/native.js',
  './src/assets.js',
  './src/nations.js',
  './src/records.js',
  './icon-192.png',
  './icon-512.png',
  './logo.webp',
  './vendor/fonts/baloo-2-latin-600-normal.woff2',
  './vendor/fonts/baloo-2-latin-700-normal.woff2',
  './vendor/fonts/baloo-2-latin-800-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
        return res;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })
        .then((hit) => hit || (request.mode === 'navigate' ? caches.match('./index.html') : undefined))),
  );
});
