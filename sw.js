// Service worker : réseau d'abord (les mises à jour arrivent dès qu'on est en
// ligne), cache en secours (le jeu reste jouable hors ligne).
// tests/hors-ligne.mjs vérifie que rien ne manque à la liste.
const CACHE = 'sky-soccer-v5.1';
const CORE = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './logo.webp',
  './icon-192.png',
  './icon-512.png',
  './vendor/three.module.min.js',
  './vendor/fonts/fredoka-latin.woff2',
  './src/aim.js',
  './src/ambiance.js',
  './src/assets.js',
  './src/audio.js',
  './src/balls.js',
  './src/camera.js',
  './src/challenges.js',
  './src/city.js',
  './src/course.js',
  './src/figure.js',
  './src/fx.js',
  './src/game.js',
  './src/geometry.js',
  './src/i18n.js',
  './src/icons.js',
  './src/main.js',
  './src/meta.js',
  './src/nations.js',
  './src/native.js',
  './src/obstacles.js',
  './src/players.js',
  './src/records.js',
  './src/render.js',
  './src/sky.js',
  './src/stadium.js',
  './src/synth.js',
  './src/ui.js',
  './src/world.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))))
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

// Toujours revalider : GitHub Pages laisse le navigateur garder chaque fichier
// dix minutes, ce qui mélangerait deux versions juste après une mise en ligne.
const fresh = (url) => fetch(url, { cache: 'no-cache' })
  // une réponse redirigée est refusée pour l'ouverture d'une page
  .then((res) => (res.redirected ? new Response(res.body, { status: res.status, headers: res.headers }) : res));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fresh(request.url)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })
        .then((hit) => hit || (request.mode === 'navigate' ? caches.match('./index.html') : undefined))),
  );
});
