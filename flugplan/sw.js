// Service Worker IM-Flugplan. Programm: Netz zuerst (höchstens 4 s warten), sonst Zwischenspeicher – auf dem Feld ist das Netz oft schwach.
// Luftbild und Landeskarte (swisstopo): zuerst Zwischenspeicher, damit angesehene Felder auch ohne Internet ein Bild haben. Parzellengrenzen nicht: sie sollen aktuell sein und den Platz nicht belegen.
const CACHE = 'flugplan-v1.10', KARTE = 'flugplankarte', KARTE_MAX = 1500;
const LIB = ['../applikationskarte/lib/leaflet.css', '../applikationskarte/lib/leaflet.js', '../applikationskarte/lib/turf.min.js', '../applikationskarte/lib/jszip.min.js'];
const FILES = ['./', 'index.html', '../gemeinsam/im-basis.js?v=4', '../gemeinsam/flugroute.js?v=2', 'styles.css', 'infeld.js', 'gelaende.js', 'ablage.js', 'parzellen.js', 'app.js', 'config.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', ...LIB];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => null))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('flugplan-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
let neu = 0;
async function kachel(req) {
  const c = await caches.open(KARTE), hit = await c.match(req); if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) {
    await c.put(req, r.clone()).catch(() => null);
    if (++neu % 50 === 0) { const ks = await c.keys(); await Promise.all(ks.slice(0, Math.max(0, ks.length - KARTE_MAX)).map(k => c.delete(k))); } // älteste zuerst weg
  }
  return r;
}
async function programm(req) {
  const c = await caches.open(CACHE), alt = () => c.match(req, { ignoreSearch: true });
  if (/\/applikationskarte\/lib\//.test(req.url)) { const hit = await alt(); if (hit) return hit; }
  const netz = fetch(req).then(async r => { if (r.ok) await c.put(req, r.clone()).catch(() => null); return r; });
  const erster = await Promise.race([netz.catch(() => null), new Promise(r => setTimeout(r, 4000, null))]);
  if (erster) return erster;
  return (await alt()) || (req.mode === 'navigate' && await c.match('index.html')) || netz;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'wmts.geo.admin.ch' && !u.pathname.includes('cadastralwebmap')) e.respondWith(kachel(e.request));
  else if (u.origin === location.origin && !u.searchParams.has('code')) e.respondWith(programm(e.request));
});
