// Service worker: uygulama kabugu ve CDN kutuphaneleri onbellekte. AI istekleri onbelleklenmez.
const SURUM = 'ar-mobilya-v1';
const KABUK = [
  './', 'index.html', 'style.css', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/db.js', 'js/ai-analiz.js', 'js/ai-3d.js', 'js/arkaplan.js', 'js/perspektif.js', 'js/olcek.js',
  'js/olcu-cizgi.js', 'js/model-hizli.js', 'js/duvar-duzeni.js', 'js/crop.js', 'js/ar.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SURUM).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== SURUM).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // Ag once, olmazsa onbellek (guncellemeler hemen gelsin)
    e.respondWith(fetch(e.request).then((r) => {
      const k = r.clone(); caches.open(SURUM).then((c) => c.put(e.request, k)); return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  if (u.hostname === 'cdn.jsdelivr.net') {
    // Sabit surumlu kutuphaneler: onbellek once
    e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => {
      if (r.ok) { const k = r.clone(); caches.open(SURUM).then((c) => c.put(e.request, k)); }
      return r;
    })));
  }
});
