'use strict';
/* Flugeinstellungen DJI Mavic 3M (IM-Applikationskarten v1.41): Auflösung, Tempo, Sonnenfenster.
   Sollwerte: an DJI Pilot 2 abgelesen (60 m → 2.77 cm, höchstens 5.3 m/s) bzw. von Hand gerechnet. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { ROOT } = require('./umgebung.js');
const html = fs.readFileSync(path.join(ROOT, 'applikationskarte/index.html'), 'utf8');
const block = html.match(/\/\* M3M-RECHNEN-ANFANG[\s\S]*?\/\* M3M-RECHNEN-ENDE \*\//)[0];
const M = vm.runInNewContext(block + ';({ m3Rechnen, m3SonnenHoehe, m3Fenster, m3Kurs, m3Linien, m3Netz, m3Wpml, M3_STD })');

gruppe('IM-Applikationskarten · Flugeinstellungen M3M');

pruefe('60 m, 70/80 %: Auflösung und Tempo wie in DJI Pilot 2', () => {
  const r = M.m3Rechnen(60, 70, 80); wahr(Math.abs(r.ms - 2.77) < 0.006, 'GSD ' + r.ms); gleich(r.v, 5.3);
});

pruefe('Vorgabe Düngung 80 m: 3.69 cm, RGB 2.15 cm, 7.1 m/s, Linienabstand 28.7 m', () => {
  const s = M.M3_STD.duengung, r = M.m3Rechnen(s.h, s.q, s.l);
  gleich([s.h, r.ms.toFixed(2), r.rgb.toFixed(2), r.v, r.abstand.toFixed(1)], [80, '3.69', '2.15', 7.1, '28.7']);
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
