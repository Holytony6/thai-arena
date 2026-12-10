/* Offline cache. Bump VERSION on every deploy so phones pick up the new files. */
const VERSION = 'ca-2.6.0';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'vocab.js', 'public-vocab.js', 'verb-forms.js', 'vocabulary-sources.html', 'private-data.js', 'manifest.webmanifest', 'NotoSansThai.woff2', 'NotoSansThaiLooped.woff2',
  'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ca-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    caches.open(VERSION).then(c => c.match(r, { ignoreSearch: true })).then(hit => hit || fetch(r).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => (r.mode === 'navigate' ? caches.open(VERSION).then(c => c.match('index.html')) : Response.error())))
  );
});
