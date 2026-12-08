/* Offline cache. Bump VERSION on every deploy so phones pick up the new files. */
const VERSION = 'tpa-2.0.3';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'vocab.js', 'manifest.webmanifest', 'NotoSansThai.woff2', 'NotoSansThaiLooped.woff2',
  'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tpa-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // Child web apps own their caches and navigations, even before they install a worker.
  const path = new URL(r.url).pathname;
  if (['spanish-arena', 'chinese-arena'].some(app => {
    const base = new URL(app, self.registration.scope).pathname;
    return path === base || path.startsWith(base + '/');
  })) return;
  e.respondWith(
    caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => (r.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
