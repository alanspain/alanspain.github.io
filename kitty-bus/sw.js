// Service worker: o app abre sem internet; mapa, linhas, horários e lugares ficam guardados no aparelho.
const VERSION = 'kb-v11';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/characters.js', 'js/figures.js', 'js/data.js', 'js/map3d.js', 'js/install.js', 'js/planner.js', 'js/guide.js', 'js/offline.js', 'js/fx.js',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/three.module.js', 'vendor/gsap.min.js', 'vendor/lenis.min.js',
  'img/kitty-van.jpg', 'img/chars/badtzmaru-art.webp','img/chars/badtzmaru-face.webp','img/chars/cinnamoroll-art.webp','img/chars/cinnamoroll-face.webp','img/chars/gudetama-art.webp','img/chars/gudetama-face.webp','img/chars/hangyodon-art.webp','img/chars/hangyodon-face.webp','img/chars/keroppi-art.webp','img/chars/keroppi-face.webp','img/chars/kitty-art.webp','img/chars/kitty-face.webp','img/chars/kuromi-art.webp','img/chars/kuromi-face.webp','img/chars/littletwinstars-art.webp','img/chars/littletwinstars-face.webp','img/chars/melody-art.webp','img/chars/melody-face.webp','img/chars/pochacco-art.webp','img/chars/pochacco-face.webp','img/chars/pompompurin-art.webp','img/chars/pompompurin-face.webp','img/chars/tuxedosam-art.webp','img/chars/tuxedosam-face.webp', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-48.png'
];
const KEEP = [VERSION, 'kb-tiles', 'kb-data', 'kb-offline', 'kb-net'];
const TILE_LIMIT = 1500, NET_LIMIT = 300;

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(cache, limit) { const keys = await cache.keys(); for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]); }

// usa o que já tem guardado na hora e atualiza em segundo plano
async function staleWhileRevalidate(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = (await cache.match(req, { ignoreVary: true })) || (await caches.match(req, { ignoreVary: true })); // inclui o mapa baixado (kb-offline)
  const net = fetch(req).then(async (res) => {
    if (res.ok) { await cache.put(req, res.clone()); if (limit) trim(cache, limit); }
    return res;
  }).catch(() => hit || Response.error());
  return hit || net;
}
// tenta a internet; sem conexão, usa a última resposta guardada
async function networkFirst(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) { await cache.put(req, res.clone()); trim(cache, limit); }
    return res;
  } catch { return (await cache.match(req, { ignoreVary: true })) || Response.error(); }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) { e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req))); return; }
  if (url.hostname === 'tiles.openfreemap.org') { e.respondWith(staleWhileRevalidate(req, 'kb-tiles', TILE_LIMIT)); return; }
  if (/\/data\/(rede|lugares)\.json$/.test(url.pathname)) { e.respondWith(staleWhileRevalidate(req, 'kb-data')); return; }
  if (url.hostname === 'routing.openstreetmap.de' || url.hostname === 'photon.komoot.io') { e.respondWith(networkFirst(req, 'kb-net', NET_LIMIT)); return; }
});
