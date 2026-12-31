'use strict';
/* Flugeinstellungen DJI Mavic 3M (gemeinsam/flugroute.js, vorher IM-Applikationskarten v1.41): Auflösung, Tempo, Sonnenfenster.
   Sollwerte: an DJI Pilot 2 abgelesen (60 m → 2.77 cm, höchstens 5.3 m/s) bzw. von Hand gerechnet. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { ROOT } = require('./umgebung.js');
const lies = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const M = vm.runInNewContext(lies('gemeinsam/flugroute.js') + ';({ m3Rechnen, m3SonnenHoehe, m3Fenster, m3Kurs, m3Linien, m3Netz, m3Wpml, M3_STD })');

gruppe('IM-Flugplan · Flugeinstellungen M3M');

pruefe('60 m, 70/80 %: Auflösung und Tempo wie in DJI Pilot 2', () => {
  const r = M.m3Rechnen(60, 70, 80); wahr(Math.abs(r.ms - 2.77) < 0.006, 'GSD ' + r.ms); gleich(r.v, 5.3);
});

pruefe('Vorgabe Düngung 80 m: 3.69 cm, RGB 2.15 cm, 7.1 m/s, Linienabstand 28.7 m', () => {
  const s = M.M3_STD.duengung, r = M.m3Rechnen(s.h, s.q, s.l);
  gleich([s.h, r.ms.toFixed(2), r.rgb.toFixed(2), r.v, r.abstand.toFixed(1)], [80, '3.69', '2.15', 7.1, '28.7']);
});

pruefe('Geschwindigkeit 80 % bei 80 m: höchstens 7.1, davon 5.7 m/s; Datei mit 5.734 m/s, Takt 2.5 s, gleicher Bildabstand (14.34 m)', () => {
  // von Hand: 80/21.7 = 3.6866 cm × 1944 × 20 % = 14.334 m; / 2 s = 7.167 m/s; × 80 % = 5.734 m/s; 14.334 / 5.734 = 2.5 s
  const r = M.m3Rechnen(80, 70, 80, 80); gleich([r.vmax, r.v], [7.1, 5.7]);
  const a = route({ h: 80, p: 80 }), b = route({ h: 80, p: 100 }), z = (x, k) => +wert(x, k)[0];
  for (const x of [z(a.vorlage, 'autoFlightSpeed'), z(a.ablauf, 'autoFlightSpeed'), z(a.ablauf, 'waypointSpeed')]) wahr(Math.abs(x - 5.734) < 0.001, 'Tempo ' + x);
  wahr(Math.abs(z(a.ablauf, 'minShootInterval') - 2.5) < 1e-6 && Math.abs(z(b.ablauf, 'minShootInterval') - 2) < 1e-6, 'Takt');
  gleich(a.linien, b.linien); wahr(Math.abs(z(a.ablauf, 'duration') / z(b.ablauf, 'duration') - 1.25) < 1e-6, 'Flugzeit');
  gleich(route({ h: 80 }).ablauf, b.ablauf);
});

pruefe('Sonne: 28.12. nie über 30° (Mittag 90 − 47.04 − 23.3 = 19.7°), 1.3. rund 10.50 bis 14.30 Uhr', () => {
  const w = M.m3Fenster(Date.UTC(2026, 11, 27, 23), 47.04, 7.38); gleich(w.von, null); wahr(Math.abs(w.max - 19.7) < 0.3, 'max ' + w.max);
  const m = M.m3Fenster(Date.UTC(2027, 1, 28, 23), 47.04, 7.38), h = t => (t - Date.UTC(2027, 1, 28, 23)) / 3600000;
  wahr(Math.abs(h(m.von) - 10.85) < 0.25 && Math.abs(h(m.bis) - 14.55) < 0.25, h(m.von) + ' bis ' + h(m.bis));
});

// erfundenes Rechteck 300 × 150 m, lange Seite Ost–West
const N = M.m3Netz(7.4, 47, 90), rechteck = [[0, 0], [300, 0], [300, 150], [0, 150]].map(N.zurueck);
const route = o => M.m3Wpml(Object.assign({ h: 60, r: 0, q: 70, l: 80, m: 'agl', s: 50, az: 90, zeit: 1, ring: rechteck, flug: rechteck }, o));
const wert = (x, k) => [...x.matchAll(new RegExp('<wpml:' + k + '>([^<]*)<', 'g'))].map(m => m[1]);

pruefe('Fluglinien: 150 m / 21.5 m = 6 Linien, mittig, hin und her; Kurs entlang der langen Seite', () => {
  const az = M.m3Kurs(rechteck); wahr(Math.abs(az - 90) <= 1, 'Kurs ' + az);
  const uw = M.m3Linien(rechteck, 90, M.m3Rechnen(60, 70, 80).abstand).uw; gleich(uw.length, 12);
  wahr(Math.abs(uw[0][1] + uw[11][1] - 150) < 0.01, 'nicht mittig');
  gleich(uw.slice(0, 5).map(p => Math.round(p[0])), [0, 300, 300, 0, 0]);
  wahr(Math.abs(route({}).weg - (6 * 300 + 5 * 21.5)) < 0.5, 'Weg ' + route({}).weg);
});

pruefe('Routendatei AGL: Echtzeit-Geländefolge, 60 m in Vorlage und Ausführung, M3M RGB+MS, wohlgeformt', () => {
  const r = route({});
  gleich([wert(r.vorlage, 'heightMode'), wert(r.vorlage, 'isRealtimeSurfaceFollow'), wert(r.vorlage, 'surfaceRelativeHeight'), wert(r.ablauf, 'executeHeightMode')], [['realTimeFollowSurface'], ['1'], ['60'], ['realTimeFollowSurface']]);
  gleich([...new Set(wert(r.ablauf, 'executeHeight'))], ['60']); gleich(wert(r.ablauf, 'index').length, 12);
  gleich([wert(r.vorlage, 'payloadEnumValue'), wert(r.vorlage, 'imageFormat'), wert(r.vorlage, 'takeOffSecurityHeight')], [['68'], ['visable,narrow_band'], ['50']]);
  gleich(wert(r.ablauf, 'actionActuatorFunc').filter(f => /TimeLapse/.test(f)), ['startTimeLapse', 'stopTimeLapse']);
  for (const x of [r.vorlage, r.ablauf]) { const st = []; for (const m of x.matchAll(/<(\/?)([A-Za-z:0-9]+)[^>]*>/g)) { if (m[1]) gleich(st.pop(), m[2]); else st.push(m[2]); } gleich(st, []); wahr(!/NaN|undefined|Infinity/.test(x), 'ungültiger Wert'); }
});

pruefe('Routendatei relativ: keine Geländefolge, nie WGS84- oder Meereshöhen', () => {
  const r = route({ m: 'rel', h: 25 });
  gleich([wert(r.vorlage, 'heightMode'), wert(r.vorlage, 'surfaceFollowModeEnable'), wert(r.ablauf, 'executeHeightMode'), [...new Set(wert(r.ablauf, 'executeHeight'))]], [['relativeToStartPoint'], ['0'], ['relativeToStartPoint'], ['25']]);
});

pruefe('Routendatei: Eckpunkte einzeln auf eingerückten Zeilen, Lage unverändert (v1.43)', () => {
  const r = route({}), block = r.vorlage.match(/<coordinates>\n([\s\S]*?)\n *<\/coordinates>/)[1].split('\n');
  gleich(block.length, 4); wahr(block.every(z => /^ {2,}7\.\d{9},4[67]\.\d{9},0$/.test(z)), block.join('|'));
  gleich(block.map(z => z.trim().split(',').slice(0, 2).map(Number)), rechteck.map(p => p.map(x => +x.toFixed(9))));
  gleich((r.ablauf.match(/<coordinates>\n +7\.\d{9},4[67]\.\d{9}\n +<\/coordinates>/g) || []).length, 12);
});

gruppe('IM-Flugplan (v1.0) · Gebiete, Dateinamen, Entfernung');
// mit der echten Bibliothek turf (Rand rund um das Feld)
const c = vm.createContext({ console }); c.window = c.self = c;
for (const f of ['applikationskarte/lib/turf.min.js', 'gemeinsam/flugroute.js']) vm.runInContext(lies(f), c);
const app = lies('flugplan/app.js');
vm.runInContext(app.slice(app.indexOf('function abstandZu'), app.indexOf('/* ---------- Karte ---------- */')), c);
const F = vm.runInContext('({ m3Rechnen, m3GebietRouten, m3Dateiname, m3Fehler, abstandZu, M3_STD })', c), zu = r => [...r, r[0]];

pruefe('Zwei Teilflächen = zwei Routen; Rand 10 m verlängert das Gebiet von 150 auf 170 m = 5 Linien zu 28.7 m', () => {
  const w = Object.assign({}, F.M3_STD.duengung, { k: 90 });
  const r = F.m3GebietRouten({ type: 'MultiPolygon', coordinates: [[zu(rechteck)], [zu(rechteck)]] }, w, 1);
  gleich([r.length, r[0].linien.length, r[1].linien.length], [2, 10, 10]);
  const ohne = F.m3GebietRouten({ type: 'Polygon', coordinates: [zu(rechteck)] }, Object.assign({}, w, { r: 0 }), 1); gleich(ohne[0].linien.length, 10);
  wahr(r[0].weg > ohne[0].weg + 5 * 15, 'Rand fehlt: ' + r[0].weg + ' / ' + ohne[0].weg);
});

pruefe('Vorgaben gültig für Pilot 2 (AGL erst ab 30 m), Dateiname ohne Umlaute', () => {
  gleich([F.m3Fehler(F.M3_STD.duengung), F.m3Fehler(F.M3_STD.unkraut)], ['', '']);
  wahr(F.m3Fehler({ m: 'agl', h: 25 }) !== '' && F.m3Fehler({ m: 'agl', h: 30 }) === '');
  gleich([F.m3Dateiname('Längmatt 2 / Süd', 80), F.m3Dateiname('', 25)], ['Laengmatt_2_Sued_80m', 'Feld_25m']);
});

pruefe('Entfernung zum Feld: im Feld 0 m, 40 m neben der langen Seite 40 m, über Eck 30/40 m = 50 m', () => {
  const mp = [[zu(rechteck)]], ab = (u, w) => F.abstandZu(N.zurueck([u, w]), mp);
  gleich(ab(150, 75), 0); wahr(Math.abs(ab(150, 190) - 40) < 0.1, 'Seite ' + ab(150, 190)); wahr(Math.abs(ab(330, 190) - 50) < 0.1, 'Ecke ' + ab(330, 190));
});

gruppe('IM-Flugplan (v1.5) · Geplante Routen');
vm.runInContext(app.slice(app.indexOf('const geometrie'), app.indexOf('// Abstand in m von')), c);
const abl = lies('flugplan/ablage.js'); vm.runInContext(abl.slice(0, abl.indexOf('const Plaene')), c);
const P = vm.runInContext('({ mergeData, sameData, planKern, grenzeGeaendert })', c), J = x => JSON.parse(JSON.stringify(x));

pruefe('Abgleich: neuere Änderung gilt, Löschen bleibt gelöscht, neue Routen beider Geräte bleiben', () => {
  const pc = { routen: [{ id: 'a', upd: 10, name: 'alt' }, { id: 'b', upd: 5, name: 'b' }, { id: 'c', upd: 7 }] }, rc = { routen: [{ id: 'a', upd: 12, name: 'neu' }, { id: 'b', upd: 6, del: true }, { id: 'd', upd: 1 }] };
  for (const [x, y] of [[pc, rc], [rc, pc]]) {
    const m = J(P.mergeData(x, y)); gleich(m.format, 'im-flugplan');
    gleich(m.routen.sort((p, q) => p.id.localeCompare(q.id)), [{ id: 'a', upd: 12, name: 'neu' }, { id: 'b', upd: 6, del: true }, { id: 'c', upd: 7 }, { id: 'd', upd: 1 }]);
  }
  gleich([P.sameData(pc, pc), P.sameData(pc, rc), P.sameData(P.mergeData(null, null), { routen: [] })], [true, false, true]);
});

pruefe('Abgelegte Route gibt nach dem Speichern als JSON genau die gleichen Fluglinien', () => {
  const geo = { type: 'Polygon', coordinates: [zu(rechteck)] }, w = Object.assign({}, F.M3_STD.duengung, { h: 60, p: 70, i: false, a: 5 }), k = J(P.planKern('duengung', w, { id: 'f1', fid: 'f1', gid: 'g1', name: 'Hinter Hof', ha: 4.5, geo }));
  gleich(k.w, { h: 60, q: 70, l: 80, p: 70, r: 10, a: 5, s: 50, k: '', m: 'agl', i: false, g: false });
  gleich(J(F.m3GebietRouten(k.feld.geo, k.w, 1)), J(F.m3GebietRouten(geo, w, 1)));
});

pruefe('Hinweis bei geänderter, gelöschter oder nicht mehr aktiver Feldgrenze', () => {
  const g = (id, r, aktiv) => ({ id, aktiv, geo: [[zu(r)]] }), eng = rechteck.map(([x, y], i) => (i ? [x, y] : [x + 0.0001, y])), feld = { fid: 'f1', gid: 'g1', aktiv: true, geo: { type: 'Polygon', coordinates: [zu(rechteck)] } };
  const an = (f, G) => { const x = P.grenzeGeaendert(f, G); return x && (x.g ? x.g.id : 'keine'); };
  gleich([an(feld, [g('g1', rechteck, true)]), an(feld, [g('g1', eng, true)]), an(feld, [g('g2', eng, true)]), an(feld, [g('g2', eng, true), g('g1', rechteck, false)]), an(feld, []), an({ geo: feld.geo }, [])], [null, 'g1', 'g2', 'g2', 'keine', null]);
  gleich(an({ ...feld, aktiv: false }, [g('g2', eng, true), g('g1', rechteck, false)]), null); // bewusst eine nicht aktive gewählt
});

gruppe('IM-Flugplan (v1.9) · Eigene Felder, Parzellen');
const parz = lies('flugplan/parzellen.js'); vm.runInContext(parz.slice(parz.indexOf('const PARZ_AGRI'), parz.indexOf('async function parzHolen')), c);
const V = vm.runInContext('({ parzVerbinden, parzSchneiden })', c), kasten = (x, y, b, h) => ({ type: 'Polygon', coordinates: [zu([[x, y], [x + b, y], [x + b, y + h], [x, y + h]].map(N.zurueck))] }), flaeche = g => vm.runInContext('turf', c).area(g);

pruefe('Parzellen: Nachbarn mit 20 cm Spalt werden ein Gebiet, mit 6 m Strasse dazwischen bleiben es zwei', () => {
  const a = V.parzVerbinden([kasten(0, 0, 100, 80), kasten(100.2, 0, 50, 80)]), b = V.parzVerbinden([kasten(0, 0, 100, 80), kasten(106, 0, 50, 80)]);
  gleich([a.type, a.coordinates.length, b.type, b.coordinates.length], ['Polygon', 1, 'MultiPolygon', 2]); // 150.2 x 80 = 12016 m2
  wahr(Math.abs(flaeche(a) - 12016) < 60, 'Fläche ' + flaeche(a)); wahr(Math.abs(flaeche(b) - 12000) < 60, 'Fläche ' + flaeche(b)); gleich(V.parzVerbinden([]), null);
});
pruefe('Parzellen: nur Acker/Wiese/Weide und Reben zählen, Reste unter 100 m² fallen weg, ohne Kulturland null', () => {
  const art = (Art, g) => ({ properties: { Art }, geometry: g }), p = kasten(0, 0, 100, 80);
  const g = V.parzSchneiden(p, [art('Acker_Wiese_Weide', kasten(-20, -20, 80, 200)), art('Strasse_Weg', kasten(60, -20, 5, 200)), art('Reben', kasten(65, -20, 5, 28)), art('geschlossener_Wald', kasten(70, -20, 100, 200))]);
  gleich(g.type, 'Polygon'); wahr(Math.abs(flaeche(g) - 4800) < 30, 'Fläche ' + flaeche(g)); // 60 x 80 m; Reben 5 x 8 = 40 m2 fällt weg
  gleich(V.parzSchneiden(p, [art('Gebaeude', p)]), null);
});
pruefe('Eigene Felder überstehen den Abgleich mit einem Gerät, das nur Routen kennt', () => {
  const f = { id: 'f-1', art: 'flaeche', upd: 3, name: 'Rain', kunde: 'Muster Hans' }; gleich(J(P.mergeData({ routen: [{ id: 'r-1', upd: 1 }] }, { routen: [f] })).routen, [{ id: 'r-1', upd: 1 }, f]);
});

gruppe('IM-Flugplan (v1.4) · Im Feld bleiben');
vm.runInContext(lies('flugplan/infeld.js'), c); vm.runInContext(lies('flugplan/gelaende.js'), c);
const I = vm.runInContext('({ inFeldRechnen, inFeldRouten, inFeldAbstand, inFeldKanten, inFeldSicht, inFeldWege, inFeldBahnen })', c);
const W = o => Object.assign({}, F.M3_STD.unkraut, { p: 80, a: 5, i: true, k: 90 }, o);
const poly = (...ringe) => ({ type: 'Polygon', coordinates: ringe.map(r => zu(r.map(N.zurueck))) });
// unabhängig nachgemessen: Punkte alle 0.5 m auf der Route, Abstand zu den Kanten in Metern, innen/aussen nach Strahlverfahren
const messen = (r, ringe) => {
  const P = r.linien.map(N.hin), E = ringe.flatMap(x => x.map((a, i) => [a, x[(i + 1) % x.length]])); let min = Infinity, aussen = 0;
  for (let i = 1; i < P.length; i++) {
    const [a, b] = [P[i - 1], P[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5) || 1;
    for (let k = 0; k <= n; k++) {
      const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; let drin = false;
      for (const [[ax, ay], [bx, by]] of E) {
        const l2 = (bx - ax) ** 2 + (by - ay) ** 2, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
        min = Math.min(min, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
        if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) drin = !drin;
      }
      if (!drin) aussen++;
    }
  }
  return { min, aussen };
};

pruefe('Auslösung in ganzen Metern, höchstens ein Bild alle 2 s (25 m, 80 %: 4.48 → 4 m, 100 % = 2 m/s, 80 % = 1.6 m/s)', () => {
  const r = I.inFeldRechnen(W()), voll = I.inFeldRechnen(W({ p: 100 })); gleich([r.bild, r.v, r.vmax, voll.v], [4, 1.6, 2, 2]);
  for (const h of [12, 25, 30, 60, 80, 120]) for (const l of [50, 80, 90]) { const x = I.inFeldRechnen(W({ h, l, p: 100 })), g = F.m3Rechnen(h, 70, l, 100); wahr(Number.isInteger(x.bild) && x.bild >= 1 && x.bild <= g.bild && x.vGenau <= 15 && x.bild / x.vGenau >= 2 - 1e-9, `${h} m, ${l} %: ${x.bild}`); }
  const k = I.inFeldRouten(poly([[0, 0], [300, 0], [300, 150], [0, 150]]), W(), 1).routen[0]; for (const t of [k.vorlage, k.ablauf]) wahr(t.includes('<wpml:actionTriggerParam>4<') && /<wpml:autoFlightSpeed>1\.6</.test(t), 'Datei');
});

pruefe('Rechteck 300 × 150 m, 25 m Höhe: Runde rund 5.5 m innen (Umfang 856 m), dann 15 Bahnen zu 289 m', () => {
  // von Hand: 25/21.7 = 1.152 cm × 2592 × 30 % = 8.96 m; innen 289 × 139 m (5 m + 0.55 Reserve), 139 / 8.96 = 15 Bahnen
  const ring = [[0, 0], [300, 0], [300, 150], [0, 150]], { routen: [r], fehlt } = I.inFeldRouten(poly(ring), W(), 1), m = messen(r, [ring]);
  gleich([fehlt, m.aussen], [false, 0]); wahr(m.min >= 4.95 && m.min < 6, 'Abstand ' + m.min);
  const L = r.linien.map(N.hin), len = (a, b) => L.slice(a, b).reduce((x, p, i) => x + (i ? Math.hypot(p[0] - L[a + i - 1][0], p[1] - L[a + i - 1][1]) : 0), 0);
  wahr(Math.abs(len(0, r.runde) - 2 * (288.9 + 138.9)) < 3, 'Runde ' + len(0, r.runde)); wahr(Math.hypot(L[0][0] - L[r.runde - 1][0], L[0][1] - L[r.runde - 1][1]) < 0.01, 'Runde nicht geschlossen');
  let bahnen = 0; for (let i = r.runde; i < L.length; i++) if (Math.abs(Math.abs(L[i][0] - L[i - 1][0]) - 288.9) < 1) bahnen++; gleich(bahnen, 15);
});

pruefe('Einbuchtung (Waldecke) und Aussparung werden umflogen, alle Bahnen erreicht; ohne den Schalter fliegt die Route hinaus', () => {
  const ring = [[0, 0], [300, 0], [300, 150], [180, 150], [180, 50], [120, 50], [120, 150], [0, 150]], loch = [[40, 60], [40, 90], [70, 90], [70, 60]];
  for (const k of ['', 0, 45, 90, 137]) for (const a of [2, 5, 12]) {
    const { routen, fehlt } = I.inFeldRouten(poly(ring, loch), W({ k, a }), 1); gleich([routen.length, fehlt], [1, false]);
    const m = messen(routen[0], [ring, loch]); wahr(m.aussen === 0 && m.min >= a - 0.05, `Kurs ${k}, Abstand ${a}: ${m.aussen} Punkte aussen, min ${m.min}`);
  }
  wahr(messen(F.m3GebietRouten(poly(ring, loch), W({ r: 0 }), 1)[0], [ring, loch]).aussen > 0, 'Messung erkennt die alte Route nicht als ausserhalb');
});

pruefe('200 zufällige Felder (Sternform, bis 40 Ecken): nie ausserhalb, nie näher als der Abstand', () => {
  let s = 7; const z = () => (s = s * 16807 % 2147483647) / 2147483647; let gerechnet = 0;
  for (let n = 0; n < 200; n++) {
    const e = 5 + Math.floor(z() * 36), ring = Array.from({ length: e }, (_, i) => { const r = 40 + z() * 110, w = 2 * Math.PI * i / e; return [200 + r * Math.cos(w), 200 + r * Math.sin(w)]; }), a = 2 + Math.floor(z() * 9);
    for (const r of I.inFeldRouten(poly(ring), W({ a, k: '', h: z() < 0.5 ? 25 : 60 }), 1).routen) { gerechnet++; const m = messen(r, [ring]); wahr(m.aussen === 0 && m.min >= a - 0.05, `Feld ${n}: ${m.aussen} aussen, min ${m.min} statt ${a}`); }
  }
  wahr(gerechnet >= 180, 'nur ' + gerechnet + ' Routen');
});

pruefe('Zu schmal für den Abstand: keine Route bzw. Hinweis; Engstelle gibt zwei Dateien', () => {
  const s = I.inFeldRouten(poly([[0, 0], [300, 0], [300, 8], [0, 8]]), W(), 1); gleich([s.routen.length, s.fehlt], [0, true]);
  const eng = I.inFeldRouten(poly([[0, 0], [100, 0], [100, 46], [200, 46], [200, 0], [300, 0], [300, 100], [200, 100], [200, 54], [100, 54], [100, 100], [0, 100]]), W(), 1); gleich([eng.routen.length, eng.fehlt], [2, false]);
});

pruefe('Routendatei: Wegpunktroute, relativ zum Startpunkt, überall anhalten, Auslösung alle 4 m, wohlgeformt', () => {
  // von Hand: 1.152 cm × 1944 × 20 % = 4.479 m, ganze Meter 4; Tempo 4 / 2 × 80 % = 1.6 m/s
  const r = I.inFeldRouten(poly([[0, 0], [300, 0], [300, 150], [0, 150]]), W(), 1).routen[0], n = r.linien.length;
  gleich([wert(r.vorlage, 'templateType'), wert(r.vorlage, 'heightMode'), wert(r.ablauf, 'executeHeightMode'), wert(r.vorlage, 'globalHeight')], [['waypoint'], ['relativeToStartPoint'], ['relativeToStartPoint'], ['25']]);
  for (const x of [r.vorlage, r.ablauf]) {
    gleich(wert(x, 'index').map(Number), Array.from({ length: n }, (_, i) => i)); gleich(wert(x, 'actionGroupEndIndex').map(Number), [0, n - 1]); gleich(wert(x, 'actionTriggerType'), ['reachPoint', 'multipleDistance']);
    wahr(Math.abs(+wert(x, 'actionTriggerParam')[0] - 4) < 0.001 && Math.abs(+wert(x, 'autoFlightSpeed')[0] - 1.6) < 0.001, 'Takt oder Tempo'); gleich(wert(x, 'payloadLensIndex'), ['visable,narrow_band']);
    const st = []; for (const m of x.matchAll(/<(\/?)([A-Za-z:0-9]+)[^>]*>/g)) { if (m[1]) gleich(st.pop(), m[2]); else st.push(m[2]); } gleich(st, []); wahr(!/NaN|undefined|Infinity/.test(x), 'ungültiger Wert');
  }
  gleich([...new Set(wert(r.ablauf, 'waypointTurnMode'))], ['toPointAndStopWithDiscontinuityCurvature']); gleich([...new Set(wert(r.ablauf, 'executeHeight'))], ['25']);
});

gruppe('IM-Flugplan (v1.6) · Geländefolge');
const Ge = vm.runInContext('({ gelLv95, gelGitter, gelHoehe, gelEinordnen, gelPasst, gelStrecke })', c);
// erfundenes Gelände: Höhe aus LV95-Koordinaten, Antwort im Format des Dienstes «profile» (mit fremden Zwischenpunkten)
const gitter = (geo, z) => { const G = Ge.gelGitter(geo), A = []; for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) for (const d of [0, 0.4]) { const e = G.e + (i + d) * G.s, n = G.n + j * G.s; A.push({ easting: e, northing: n, alts: { COMB: d ? 9999 : z(e, n) } }); } return Ge.gelEinordnen(G, A.reverse()); };
const feldG = () => poly([[0, 0], [300, 0], [300, 150], [0, 150]]);

pruefe('LV95: Beispiel aus der swisstopo-Anleitung (8°43′49.79″ / 46°02′38.87″ = 2 699 999.76 / 1 099 999.97)', () => {
  const [e, n] = Ge.gelLv95([8 + 43 / 60 + 49.79 / 3600, 46 + 2 / 60 + 38.87 / 3600]); wahr(Math.abs(e - 2699999.76) < 0.05 && Math.abs(n - 1099999.97) < 0.05, e + ' / ' + n);
});

pruefe('Gleichmässiger Hang 10 % nach Osten: 100 m östlich des Starts 10 m höher, keine Zwischenpunkte', () => {
  const geo = feldG(), [e0] = Ge.gelLv95(geo.coordinates[0][0]), G = gitter(geo, e => 500 + (e - e0) / 10), start = geo.coordinates[0][0];
  wahr(G.nx * G.ny <= 2000 && G.z.length === G.nx * G.ny && Ge.gelPasst(G, geo));
  const ohne = I.inFeldRouten(geo, W(), 1).routen[0], r = I.inFeldRouten(geo, W(), 1, { G, start }).routen[0]; gleich(r.linien.length, ohne.linien.length);
  r.linien.forEach((p, i) => { const soll = 25 + (Ge.gelLv95(p)[0] - e0) / 10; wahr(Math.abs(r.H[i] - soll) < 0.15, `Punkt ${i}: ${r.H[i]} statt ${soll}`); });
  const x = [...r.ablauf.matchAll(/<wpml:executeHeight>([-\d.]+)</g)].map(m => +m[1]), y = [...r.vorlage.matchAll(/<wpml:height>([-\d.]+)</g)].map(m => +m[1]); gleich(x, r.H); gleich(y, r.H);
  wahr(r.vorlage.includes('<wpml:useGlobalHeight>0<') && !r.vorlage.includes('<wpml:useGlobalHeight>1<') && ohne.vorlage.includes('<wpml:useGlobalHeight>1<'), 'useGlobalHeight');
});

pruefe('Kuppe 15 m im Feld: überall auf der Route höchstens 1.5 m Abweichung von 25 m, Route bleibt im Feld', () => {
  const ring = [[0, 0], [300, 0], [300, 150], [0, 150]], geo = feldG(), [em, nm] = Ge.gelLv95(N.zurueck([150, 75])), z = (e, n) => 600 + 15 * Math.exp(-((e - em) ** 2 + (n - nm) ** 2) / 2 / 50 ** 2), G = gitter(geo, z), start = geo.coordinates[0][0];
  const r = I.inFeldRouten(geo, W(), 1, { G, start }).routen[0], z0 = Ge.gelHoehe(G, start), m = messen(r, [ring]); wahr(m.aussen === 0 && m.min >= 4.95, 'Abstand ' + m.min);
  let lo = 99, hi = 0; for (let i = 1; i < r.linien.length; i++) for (let k = 0; k <= 20; k++) { const t = k / 20, p = [0, 1].map(d => r.linien[i - 1][d] + (r.linien[i][d] - r.linien[i - 1][d]) * t), u = r.H[i - 1] + (r.H[i] - r.H[i - 1]) * t + z0 - z(...Ge.gelLv95(p)); lo = Math.min(lo, u); hi = Math.max(hi, u); }
  wahr(lo > 23.2 && hi < 26.8, `über Boden ${lo} bis ${hi}`); wahr(hi - lo > 1, 'Kuppe nicht wirksam');
});

pruefe('Fehlende Höhen oder Startpunkt ausserhalb geben einen Fehler statt einer falschen Route', () => {
  const geo = feldG(), G = Ge.gelGitter(geo); wirft(() => Ge.gelEinordnen(G, [{ easting: G.e, northing: G.n, alts: { COMB: 500 } }]));
  wirft(() => I.inFeldRouten(geo, W(), 1, { G: gitter(geo, () => 500), start: N.zurueck([900, 75]) }));
});
