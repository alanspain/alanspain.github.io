// Service worker: app abre offline; mapa e linhas ficam em cache.
const VERSION = 'kb-v6';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/characters.js', 'js/figures.js', 'js/data.js', 'js/map3d.js', 'js/install.js', 'js/planner.js', 'js/guide.js',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/three.module.js',
  'img/kitty-van.jpg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-48.png'
];
const TILE_LIMIT = 600;

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'kb-tiles' && k !== 'kb-data').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function staleWhileRevalidate(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const net = fetch(req).then(async (res) => {
    if (res.ok || res.type === 'opaque') {
      await cache.put(req, res.clone());
      if (limit) { const keys = await cache.keys(); for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]); }
    }
    return res;
  }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) { e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request))); return; }
  if (url.hostname === 'tiles.openfreemap.org') { e.respondWith(staleWhileRevalidate(e.request, 'kb-tiles', TILE_LIMIT)); return; }
  if (url.pathname.endsWith('/data/rede.json')) { e.respondWith(staleWhileRevalidate(e.request, 'kb-data')); return; }
});
