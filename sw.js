// Service Worker: App offline verfügbar machen (Netz zuerst, sonst Zwischenspeicher)
const CACHE = 'lohnarbeit-v167';
const FILES = ['./', 'index.html', 'gemeinsam/im-basis.js?v=4', 'styles.css', 'app.js', 'imv/faktura.js', 'imv/spritzen.js', 'imv/auftragsliste.js', 'imv/myjohndeere.js', 'imv/abrechnung.js', 'imv/vorbestellung.js', 'imv/kalenderabo.js', 'imv/ruebensamen.js', 'imv/start.js', 'kulturen.js', 'betrieb.js', 'config.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'logo.jpg'];
// einzeln laden: fehlt eine Datei, wird der Rest trotzdem offline verfügbar
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => null))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.searchParams.has('code')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
