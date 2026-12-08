/* Hanzi 3D service worker: its own scope (/thai-arena/hanzi-3d/) and its own caches (prefix "h3d-"). */
const VERSION = 'h3d-1.1.0';
const CORE = ['./', 'index.html', 'app.css', 'app.js', 'glyph.js', 'vocab.js', 'manifest.webmanifest',
  'vendor/three.module.min.js', 'vendor/OrbitControls.js', 'vendor/RoomEnvironment.js', 'vendor/opentype.min.js', 'vendor/clipper.js',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'LICENSES.txt', 'fonts/NotoSansSC-Bold.otf'];
const LATER = ['fonts/NotoSansTC-Bold.otf'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE).then(() => c.addAll(LATER).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('h3d-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const scope = new URL('./', self.registration.scope).pathname;
  const big = /\/(fonts|vendor)\/|\.png$/.test(u.pathname);
  e.respondWith(caches.open(VERSION).then(async c => {
    if (big) {   // fonts, libraries, icons: cache first
      const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
      const r = await fetch(e.request); if (r.ok && u.pathname.startsWith(scope)) c.put(e.request, r.clone()); return r;
    }
    // app code and vocabulary: network first (updates appear on the next open), cache when offline
    try {
      const r = await Promise.race([fetch(e.request, { cache: 'no-cache' }), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))]);
      if (r.ok && u.pathname.startsWith(scope)) c.put(e.request, r.clone());
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; throw err;
    }
  }));
});
