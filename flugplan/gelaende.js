/* IM-Flugplan – Geländefolge für «Im Feld bleiben» (v1.6, Auftrag 29.12.2026): Wegpunktrouten kennen kein «In Echtzeit folgen»,
   darum bekommt jeder Wegpunkt eine eigene Höhe ab Startpunkt: Flughöhe + Gelände am Punkt − Gelände am Startpunkt.
   Gelände: Höhenmodell von swisstopo (api3.geo.admin.ch, Dienst «profile») als Gitter über das Feld samt GEL_RAND m, einmal geladen und
   mit dem Feld bzw. der geplanten Route gespeichert (geht danach ohne Internet). Bäume, Leitungen und Gebäude sind darin nicht enthalten.
   Gitter: { e, n = Ecke Südwest in LV95, s = Schritt m, nx, ny, z0 = tiefster Punkt in dm, z = [dm über z0], zeilenweise von Süden }. Namen beginnen mit gel. */
'use strict';
const GEL_RAND = 50, GEL_MAX = 2000, GEL_URL = 'https://api3.geo.admin.ch/rest/services/profile.json';
// WGS84 → LV95, Näherungsformel swisstopo (rund 1 m genau)
function gelLv95([lon, lat]) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  return [2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3, 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3];
}
const gelPunkte = geo => (geo.type === 'MultiPolygon' ? geo.coordinates : [geo.coordinates]).flatMap(p => p[0]).map(gelLv95);
// Lage und Schritt des Gitters: 10 m, bei grossen Feldern weiter, damit es höchstens GEL_MAX Punkte sind
function gelGitter(geo) {
  const P = gelPunkte(geo), E = P.map(p => p[0]), N = P.map(p => p[1]), e = Math.floor(Math.min(...E) - GEL_RAND), n = Math.floor(Math.min(...N) - GEL_RAND), b = Math.max(...E) + GEL_RAND - e, h = Math.max(...N) + GEL_RAND - n;
  let s = 10; while ((Math.ceil(b / s) + 1) * (Math.ceil(h / s) + 1) > GEL_MAX) s++;
  if (s > 25) throw new Error('das Gebiet ist zu gross'); // Gitter würde zu grob
  return { e, n, s, nx: Math.ceil(b / s) + 1, ny: Math.ceil(h / s) + 1 };
}
// Höhe in m ü. M. zwischen den Gitterpunkten; ausserhalb NaN
function gelHoehe(G, pos) {
  const [e, n] = gelLv95(pos), x = (e - G.e) / G.s, y = (n - G.n) / G.s; if (!(x >= 0 && y >= 0 && x <= G.nx - 1 && y <= G.ny - 1)) return NaN;
  const i = Math.min(Math.floor(x), G.nx - 2), j = Math.min(Math.floor(y), G.ny - 2), a = x - i, b = y - j, z = (k, m) => G.z[(j + m) * G.nx + i + k];
  return (G.z0 + (1 - b) * ((1 - a) * z(0, 0) + a * z(1, 0)) + b * ((1 - a) * z(0, 1) + a * z(1, 1))) / 10;
}
const gelBereich = (G, L) => { const z = L.map(p => gelHoehe(G, p)); return [Math.min(...z), Math.max(...z)]; };
const gelPasst = (G, geo) => !!(G && G.z && gelPunkte(geo).every(([e, n]) => e >= G.e && n >= G.n && e <= G.e + (G.nx - 1) * G.s && n <= G.n + (G.ny - 1) * G.s));
// Antwort des Dienstes ins Gitter einordnen (nach Koordinaten, Zwischenpunkte des Dienstes werden übergangen)
function gelEinordnen(G, antwort) {
  const z = new Array(G.nx * G.ny).fill(null);
  for (const p of antwort) {
    const x = (p.easting - G.e) / G.s, y = (p.northing - G.n) / G.s, i = Math.round(x), j = Math.round(y), h = p.alts && (p.alts.COMB ?? p.alts.DTM2 ?? p.alts.DTM25);
    if (i >= 0 && j >= 0 && i < G.nx && j < G.ny && Math.hypot(x - i, y - j) * G.s < 0.3 && h > 0) z[j * G.nx + i] = Math.round(h * 10);
  }
  if (z.includes(null)) throw new Error('swisstopo liefert für dieses Gebiet nicht alle Höhen');
  const z0 = Math.min(...z); return { ...G, z0, z: z.map(v => v - z0) };
}
async function gelLaden(geo) {
  const G = gelGitter(geo), L = []; // Schlangenlinie durch alle Gitterpunkte
  for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) L.push([G.e + (j % 2 ? G.nx - 1 - i : i) * G.s, G.n + j * G.s]);
  const r = await fetch(`${GEL_URL}?sr=2056&distinct_points=true&offset=0&nb_points=${L.length}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'LineString', coordinates: L }) });
  if (!r.ok) throw new Error('swisstopo antwortet mit ' + r.status);
  return gelEinordnen(G, await r.json());
}
// Strecke P (Netz mit zurueck → lon/lat) mit Höhen ab Start. Zwischenpunkte dort, wo die gerade Verbindung sonst mehr als tol m von der Flughöhe über Boden abweicht
const gelTol = h => Math.max(1.5, h * 0.05);
function gelStrecke(P, zurueck, G, start, h) {
  const z0 = gelHoehe(G, start), boden = p => gelHoehe(G, zurueck(p)), tol = gelTol(h), aus = [], H = [], ue = [Infinity, -Infinity];
  if (isNaN(z0)) throw new Error('Startpunkt ausserhalb');
  const dazu = (p, z) => { aus.push(p); H.push(Math.round((h + z - z0) * 10) / 10); };
  dazu(P[0], boden(P[0]));
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)), Q = [];
    for (let k = 0; k <= n; k++) { const p = k === n ? b : [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; Q.push([p, boden(p)]); }
    const teil = (v, w) => {
      let m = 0, x = -1; for (let k = v + 1; k < w; k++) { const d = Math.abs(Q[v][1] + (Q[w][1] - Q[v][1]) * (k - v) / (w - v) - Q[k][1]); if (d > m) { m = d; x = k; } }
      if (m > tol) { teil(v, x); teil(x, w); return; }
      for (let k = v; k <= w; k++) { const u = h + Q[v][1] + (Q[w][1] - Q[v][1]) * (k - v) / (w - v) - Q[k][1]; ue[0] = Math.min(ue[0], u); ue[1] = Math.max(ue[1], u); }
      dazu(...Q[w]);
    };
    teil(0, n);
  }
  if (H.some(isNaN) || !(ue[0] >= h - tol - 0.01)) throw new Error('Geländehöhe fehlt'); // lieber keine Route als eine mit falscher Höhe
  return { P: aus, H, ueber: ue };
}
