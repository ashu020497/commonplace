const CACHE = 'commonplace-36c6e58f39d5', PICTURES = 'commonplace-pictures';
const SHELL = ['./', 'app.js', 'world.js', 'kit.js', 'land.js', 'vault.js', 'style.css', 'fonts/text.woff2', 'fonts/head.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-180.png', 'library.enc.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('commonplace-') && k !== CACHE && k !== PICTURES).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // A picture never changes under its name, so the saved copy is used first.
  if (/\/m\/[a-f0-9]+$/.test(url.pathname)) return e.respondWith(caches.open(PICTURES).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) e.waitUntil(c.put(e.request, r.clone()).catch(() => {})); return r; })));
  // Everything else: newest first, saved copy when offline.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
