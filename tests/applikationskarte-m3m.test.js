'use strict';
/* Flugeinstellungen DJI Mavic 3M (gemeinsam/flugroute.js, vorher IM-Applikationskarten v1.41): Auflösung, Tempo, Sonnenfenster.
   Sollwerte: an DJI Pilot 2 abgelesen (60 m → 2.77 cm, höchstens 5.3 m/s) bzw. von Hand gerechnet. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { ROOT } = require('./umgebung.js');
const lies = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const M = vm.runInNewContext(lies('gemeinsam/flugroute.js') + ';({ m3Rechnen, m3SonnenHoehe, m3Fenster, m3Kurs, m3Linien, m3Netz, m3Wpml, M3_STD })');

gruppe('IM-Applikationskarten und IM-Flugplan · Flugeinstellungen M3M');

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
const F = vm.runInContext('({ m3GebietRouten, m3Dateiname, m3Fehler, abstandZu, M3_STD })', c), zu = r => [...r, r[0]];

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
