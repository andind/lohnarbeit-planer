'use strict';
/* Flugeinstellungen DJI Mavic 3M (IM-Applikationskarten v1.41): Auflösung, Tempo, Sonnenfenster.
   Sollwerte: an DJI Pilot 2 abgelesen (60 m → 2.77 cm, höchstens 5.3 m/s) bzw. von Hand gerechnet. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { ROOT } = require('./umgebung.js');
const html = fs.readFileSync(path.join(ROOT, 'applikationskarte/index.html'), 'utf8');
const block = html.match(/\/\* M3M-RECHNEN-ANFANG[\s\S]*?\/\* M3M-RECHNEN-ENDE \*\//)[0];
const M = vm.runInNewContext(block + ';({ m3Rechnen, m3SonnenHoehe, m3Fenster, M3_STD })');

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
