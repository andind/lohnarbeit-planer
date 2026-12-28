/* IM-Applikationskarten – Service Worker v1.37
   Programm und Bibliotheken werden für den Offline-Start zwischengespeichert.
   Karten, Parzellen, Satelliten- und AV-Daten kommen immer frisch aus dem Netz. */
const CACHE = "appkarte-v1.45";
const APP = ["./", "./index.html", "./manifest.webmanifest", "./config.js", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png"];
const LIBS = [ // seit v1.37 lokal (vorher unpkg.com) – siehe lib/LIZENZEN.txt
  "./lib/leaflet.css", "./lib/leaflet.js", "./lib/leaflet-geoman.css", "./lib/leaflet-geoman.min.js", "./lib/turf.min.js",
  "./lib/shp.min.js", "./lib/jszip.min.js", "./lib/geotiff.js", "./lib/proj4.js", "../gemeinsam/flugroute.js?v=2",
  "./lib/images/layers.png", "./lib/images/layers-2x.png", "./lib/images/marker-icon.png", "./lib/images/marker-icon-2x.png", "./lib/images/marker-shadow.png",
  "../gemeinsam/schriften/schriften.css", "../gemeinsam/schriften/barlow-latin-400-normal.woff2", "../gemeinsam/schriften/barlow-latin-500-normal.woff2",
  "../gemeinsam/schriften/barlow-latin-600-normal.woff2", "../gemeinsam/schriften/barlow-condensed-latin-500-normal.woff2",
  "../gemeinsam/schriften/barlow-condensed-latin-600-normal.woff2", "../gemeinsam/schriften/barlow-condensed-latin-700-normal.woff2"
];
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(APP);
    await Promise.all(LIBS.map(u => c.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("appkarte-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Programmseite: zuerst Netz (für Updates), sonst Zwischenspeicher
  if (req.mode === "navigate" || (url.origin === location.origin && /\/(index\.html)?$/.test(url.pathname))) {
    e.respondWith(fetch(req.url, { cache:"no-cache", credentials:"same-origin" }).then(r => { if (r.ok){ const cp = r.clone(); caches.open(CACHE).then(c => c.put("./index.html", cp)); } return r; })
      .catch(async () => (await caches.match("./index.html")) || (await caches.match("./"))));
    return;
  }
  // Eigene Dateien, Bibliotheken (lib/) und Schriften: zuerst Zwischenspeicher
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === "opaque") { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
      return r;
    })));
  }
  // alles andere (Kartenkacheln, geo.admin, geodienste, Sentinel) normal übers Netz
});
