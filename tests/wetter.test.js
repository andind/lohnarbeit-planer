'use strict';
/* IM-Wetter (v1.0) und NAS-Modul Wetterstation (jd-sync v81): Quellen zusammenführen, Korrekturen, Kennzahlen, Regenverlauf,
   Spritzwetter, Excel-Mappe lesen, Meteoplug-Tabelle und WeatherLink-Werte lesen. Alle Werte frei erfunden, Sollwerte von Hand gerechnet. */
const path = require('path');
const { lade, ROOT } = require('./umgebung.js');
const DATEIEN = ['wetter/config.js', 'gemeinsam/im-basis.js', 'wetter/rechnen.js', 'wetter/grafik.js', 'wetter/excel-lesen.js', 'wetter/app.js'];
const ladeWetter = () => { const U = lade(DATEIEN, { dom: true, stumm: true }); Object.assign(U.ctx, { DecompressionStream, Response }); return U; };
const NAS = require(path.join(ROOT, 'nas-dienst/jd-sync/app/wetter.js'));
const W = (o = {}) => { const v = new Array(14).fill(null); Object.entries(o).forEach(([k, x]) => { v[['tMit', 'tMax', 'tMin', 'feuchte', 'regenRate', 'regen', 'windMit', 'windMax', 'druck', 'blattMin', 'blattFeuchte', 'boden', 'saug', 'sonne'].indexOf(k)] = x; }); return v; };

gruppe('IM-Wetter · Quellen und Korrekturen');
pruefe('Vorrang Korrektur → Meteoplug → Excel → WeatherLink, «-» = ungültig, WeatherLink abschaltbar', () => {
  const U = ladeWetter(), tb = U.get('tageBauen'), c = U.get('CFG_VORGABE');
  const D = { mp: { '2025-01-01': W({ tMit: 1, regen: 2 }) }, wl: { '2025-01-01': { w: W({ tMit: 9, regen: 9, boden: 4 }), voll: true }, '2025-01-03': { w: W({ tMit: 3 }), voll: true } } };
  const X = { mp: { '2025-01-01': W({ tMit: 8, windMax: 30 }), '2025-01-02': W({ tMit: 2 }) } };
  const K = [{ id: '2025-01-01', w: { regen: '-', tMax: 5 } }, { id: '2025-01-04', w: { tMit: 7 } }];
  const T = tb(D, X, K, c);
  gleich(T.tage, ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04']);
  const r = T.w.get('2025-01-01');
  gleich([r[0], r[1], r[5], r[7], r[11]], [1, 5, null, 30, 4]); // Temp Meteoplug, Max Korrektur, Regen ungültig, Wind aus Excel, Boden WeatherLink
  gleich(T.q.get('2025-01-01'), 'MK---K-X---W--');
  gleich(T.q.get('2025-01-03')[0], 'W');
  const T2 = tb(D, X, K, Object.assign({}, c, { wlErsatz: false }));
  gleich(T2.tage, ['2025-01-01', '2025-01-02', '2025-01-04']);
  gleich(T2.w.get('2025-01-01')[11], null);
});

gruppe('IM-Wetter · Kennzahlen');
const reihe = U => { // 2024 (Schaltjahr) und 2025, je 1.–5. Januar plus 28.2.–2.3.
  const mp = {};
  const add = (t, o) => { mp[t] = W(o); };
  add('2024-01-01', { tMit: 1, tMax: 4, tMin: -2, regen: 0 }); add('2024-01-02', { tMit: 3, tMax: 6, tMin: 0.5, regen: 0.2 }); add('2024-01-03', { tMit: 5, tMax: 26, tMin: 1, regen: 4 });
  add('2024-01-04', { tMit: 2, tMax: 3, tMin: -1, regen: 0 }); add('2024-01-05', { tMit: 4, tMax: 31, tMin: 2, regen: 0.1 });
  add('2024-02-28', { regen: 1 }); add('2024-02-29', { regen: 2 }); add('2024-03-01', { regen: 3 });
  add('2025-01-01', { tMit: -1, tMax: -0.5, tMin: -4, regen: 0 }); add('2025-01-02', { tMit: 0, tMax: 2, tMin: -3, regen: 10 }); add('2025-01-03', { tMit: 1, tMax: 1.2, tMin: 1, regen: 0 });
  add('2025-02-28', { regen: 5 }); add('2025-03-01', { regen: 1 });
  return U.get('tageBauen')({ mp }, null, [], U.get('CFG_VORGABE'));
};
pruefe('Jahreskennzahlen (Mittel, Extreme mit Datum, Schwellentage, Trockenperiode)', () => {
  const U = ladeWetter(), T = reihe(U), c = U.get('CFG_VORGABE'), J = U.get('jahresWerte')(T, c, 2024);
  ungefaehr(J.tMit, 3); // (1+3+5+2+4)/5
  gleich([J.tMax.v, J.tMax.t, J.tMin.v, J.tMin.t], [31, '2024-01-05', -2, '2024-01-01']);
  ungefaehr(J.regen, 0.2 + 4 + 0.1 + 1 + 2 + 3);
  gleich([J.regentage, J.frost, J.eis, J.sommer, J.hitze], [4, 2, 0, 2, 1]); // Regentage ≥ 1 mm: 4, 1, 2, 3 · Frost Min < 0: −2, −1 · Sommer ≥ 25: 26, 31 · Hitze ≥ 30: 31
  gleich([J.trocken.tage, J.trocken.von, J.trocken.bis], [2, '2024-01-01', '2024-01-02']); // 0, 0.2 (= Schwelle) · dann 4 mm
  const J5 = U.get('jahresWerte')(T, c, 2025);
  gleich([J5.eis, J5.frost], [1, 2]);
});
pruefe('Höchstwerte der ganzen Aufzeichnung und des Jahres (erster Tag, Anzahl Tage, leere Messgrössen fehlen)', () => {
  const U = ladeWetter(), R = Object.fromEntries(U.get('rekorde')(reihe(U), 2025).map(r => [r.f, r]));
  gleich(Object.keys(R), ['tMax', 'tMin', 'tMit', 'regen']);
  gleich([R.tMax.alle, R.tMax.jahr], [{ v: 31, t: '2024-01-05', n: 1 }, { v: 2, t: '2025-01-02', n: 1 }]);
  gleich([R.tMin.alle, R.regen.alle], [{ v: -4, t: '2025-01-01', n: 1 }, { v: 10, t: '2025-01-02', n: 1 }]); // tiefster Wert bzw. nassester Tag
  const T = U.get('tageBauen')({ mp: { '2024-05-01': W({ feuchte: 100 }), '2024-05-02': W({ feuchte: 90 }), '2024-05-03': W({ feuchte: 100 }) } }, null, [{ id: '2024-05-01', w: { feuchte: '-' } }], U.get('CFG_VORGABE'));
  gleich(U.get('rekorde')(T, 2025).map(r => [r.f, r.alle, r.jahr]), [['feuchte', { v: 100, t: '2024-05-03', n: 1 }, { v: null, t: null, n: 0 }]]); // ungültiger Wert zählt nicht
});
pruefe('Rangliste: höchster bzw. tiefster Wert zuerst, gleiche Werte gleicher Rang, nur gewähltes Jahr', () => {
  const U = ladeWetter(), T = reihe(U), L = (f, j, art) => U.get('rangliste')(T, { f, art }, j).map(x => [x.rang, x.t, x.v]);
  gleich(L('tMit', 0).slice(0, 5), [[1, '2024-01-03', 5], [2, '2024-01-05', 4], [3, '2024-01-02', 3], [4, '2024-01-04', 2], [5, '2024-01-01', 1]]);
  gleich(L('tMit', 0).slice(5), [[5, '2025-01-03', 1], [7, '2025-01-02', 0], [8, '2025-01-01', -1]]); // zweimal 1 °C = zweimal Rang 5, dann 7
  gleich(L('tMin', 2025, 'min'), [[1, '2025-01-01', -4], [2, '2025-01-02', -3], [3, '2025-01-03', 1]]);
});
pruefe('Monatstabelle und Mittel der Referenzjahre', () => {
  const U = ladeWetter(), T = reihe(U), c = Object.assign({}, U.get('CFG_VORGABE'), { refVon: 2024, refBis: 2025 }), M = U.get('monatsTabelle')(T, U.get('PI').regen, c);
  ungefaehr(M[2024][1], 4.3); ungefaehr(M[2024][2], 3); ungefaehr(M[2025][1], 10); ungefaehr(M[2025][2], 5);
  ungefaehr(M.ref[1], 7.15); ungefaehr(M.ref[3], 2); // (3+1)/2
  ungefaehr(M[2024][0], 10.3); ungefaehr(M.ref[0], (10.3 + 16) / 2);
});
pruefe('Regensumme seit 1. Januar: 29. Februar nur im Schaltjahr, sonst Wert des Vortags', () => {
  const U = ladeWetter(), T = reihe(U), R4 = U.get('regenKumuliert')(T, 2024), R5 = U.get('regenKumuliert')(T, 2025);
  ungefaehr(R4[58], 4.3 + 1); ungefaehr(R4[59], 4.3 + 1 + 2); ungefaehr(R4[60], 4.3 + 6);
  ungefaehr(R5[58], 15); ungefaehr(R5[59], 15); ungefaehr(R5[60], 16);
  gleich(R5[5], 10); // fehlender Tag innerhalb der Daten: Summe läuft weiter
});
pruefe('Rang und «trockenstes Jahr seit …»', () => {
  const U = ladeWetter(), mp = {}, add = (t, r) => { mp[t] = W({ tMit: 5, regen: r }); };
  [['2023', [5, 0, 0, 0]], ['2024', [0, 2, 0, 0]], ['2025', [1, 0, 0, 3]]].forEach(([j, R]) => R.forEach((r, i) => add(`${j}-01-0${i + 1}`, r)));
  // Summen 2025: 1, 1, 1, 4 · 2024: 0, 2, 2, 2 · 2023: 5, 5, 5, 5 → 2025 am 2. und 3. Januar das trockenste, am 4. nicht mehr
  const T = U.get('tageBauen')({ mp }, null, [], U.get('CFG_VORGABE'));
  gleich(U.get('trockenstesSeit')(T, 2025, [2023, 2024, 2025]).tage, 0);
  delete mp['2025-01-04'];
  const T3 = U.get('tageBauen')({ mp }, null, [], U.get('CFG_VORGABE')), s = U.get('trockenstesSeit')(T3, 2025, [2023, 2024, 2025]);
  gleich([s.tage, s.seit, s.bis], [2, '2025-01-02', '2025-01-03']);
  const r = U.get('regenRang')(T3, 2025, 3, [2023, 2024, 2025]); gleich([r.rang, r.von], [1, 3]);
});
pruefe('Prüfhinweise wie in der Excel-Mappe', () => {
  const U = ladeWetter(), c = U.get('CFG_VORGABE');
  const T = U.get('tageBauen')({ mp: { '2025-05-01': W({ tMit: 5, tMax: 5.2, tMin: 4.9, regen: 120, feuchte: 0 }), '2025-05-03': W({ tMit: 9, tMax: 8, tMin: 1 }) } }, null, [], c);
  gleich(U.get('hinweise')(T, '2025-05-01', c, '2025-05-03'), ['kaum Tagesschwankung', 'Regenwert unplausibel', 'Feuchte unplausibel']);
  gleich(U.get('hinweise')(T, '2025-05-03', c, '2025-05-03'), ['letzter Tag (evtl. unvollständig)', 'Ø nicht zwischen Min/Max']);
  gleich(U.get('luecken')(T), ['2025-05-02']);
});
pruefe('Vergleich Meteoplug ↔ WeatherLink nur mit ganzen Tagen', () => {
  const U = ladeWetter(), D = { mp: { '2025-06-01': W({ tMit: 15, regen: 2 }), '2025-06-02': W({ tMit: 16, regen: 0 }), '2025-06-03': W({ tMit: 10 }) },
    wl: { '2025-06-01': { w: W({ tMit: 15.4, regen: 2.2 }), voll: true }, '2025-06-02': { w: W({ tMit: 15.8, regen: 0 }), voll: true }, '2025-06-03': { w: W({ tMit: 30 }), voll: false } } };
  const V = U.get('vergleich')(D), t = V.find(v => v.k === 'tMit'), r = V.find(v => v.k === 'regen');
  gleich(t.n, 2); ungefaehr(t.mit, 0.1); ungefaehr(t.abs, 0.3); ungefaehr(t.max, 0.4); gleich(t.maxTag, '2025-06-01');
  gleich(r.n, 2); ungefaehr(r.mit, 0.1);
});
pruefe('Spritzwetter: Grenzen und zusammenhängende Zeitfenster', () => {
  const U = ladeWetter(), c = U.get('CFG_VORGABE'), iv = {
    '2025-04-10T08:00': [12, 80, 4, 9, 0], '2025-04-10T08:10': [12.5, 78, 6, 12, 0], '2025-04-10T08:20': [13, 75, 11, 14, 0],
    '2025-04-10T08:30': [14, 70, 8, 16, 0], '2025-04-10T08:40': [15, 70, 5, 10, 0], '2025-04-10T08:50': [21, 60, 3, 6, 0], '2025-04-11T08:00': [9, 90, 2, 4, 0]
  };
  const S = U.get('spritzTag')(iv, '2025-04-10', c);
  gleich(S.L.map(x => x.ok), [true, true, false, false, true, false]);
  gleich(S.L[2].grund, 'Wind'); gleich(S.L[3].grund, 'Böen'); gleich(S.L[5].grund, 'Temperatur');
  gleich(S.fenster.map(f => [f.von, f.bis, f.min]), [['08:00', '08:20', 20], ['08:40', '08:50', 10]]);
  gleich(S.okMin, 30);
});
pruefe('Excel-Mappe lesen: Blatt Rohdaten mit Meteoplug-Kopfzeile und Korrekturliste', async () => {
  const U = ladeWetter(), K = ['Date', 'TempØ', 'TempMax', 'TempMin', 'Feucht%', 'maxRegenrate', 'Regenmm', 'WindØ', 'WindMax', 'DruckhPa', 'minBlatttemperatur', 'Blattfeuchtigkeit', 'Bodentemperatur', 'Saugspannung', 'Sonneneinstrahlung'];
  const blob = U.get('xlsxBlob')([{ name: 'Übersicht', rows: [['nichts']] }, { name: 'Korrekturen', rows: [['Tag prüfen:'], ['Datum', 'Temperatur Ø', 'Regen', 'Bemerkung'], [45659, 3.5, '-', 'Sensor']] },
    { name: 'Rohdaten', rows: [K, [45658, -3.8, -3.2, -4.3, 93, 0, 8.4, 1.4, 4.7, 1028.4], [45659, 0, 3.9, -2.9, 93, 0, 0.3, 1.7, 22.7, 1029.1, '', '', 10.6, 125, 12]] }]);
  const r = await U.get('excelLesen')(await blob.arrayBuffer());
  gleich(r.blatt, 'Rohdaten');
  gleich(Object.keys(r.tage), ['2025-01-01', '2025-01-02']);
  gleich(r.tage['2025-01-01'].slice(0, 9), [-3.8, -3.2, -4.3, 93, 0, 8.4, 1.4, 4.7, 1028.4]);
  gleich(r.tage['2025-01-02'].slice(11), [10.6, 125, 12]);
  gleich(r.korrekturen, [{ id: '2025-01-02', w: { tMit: 3.5, regen: '-' }, bem: 'Sensor' }]);
});
pruefe('Bild für Social Media: gültiges SVG in der gewählten Grösse', () => {
  const U = ladeWetter(), n = 366, a = Array.from({ length: n }, (_, i) => i < 300 ? i * 2 : null), mit = a.map((_, i) => i * 2.5);
  const svg = U.get('bildSvg')({ breite: 1080, hoehe: 1350, kopf: 'K', titel: ['Titel'], gross: '600 mm', zeile1: 'a', zeile2: 'b', n, a, aName: '2026', mit, min: mit.map(v => v * 0.7), max: mit.map(v => v * 1.3), refName: 'Mittel 2014–2025', fuss: 'f', markierung: { von: 200, text: '99 Tage', vonText: '20.7' } });
  wahr(svg.startsWith('<svg') && svg.includes('width="1080" height="1350"') && svg.endsWith('</svg>'), 'SVG unvollständig');
  wahr(!/NaN|undefined/.test(svg), 'SVG enthält NaN/undefined');
});

gruppe('jd-sync · Modul Wetterstation');
pruefe('Meteoplug-Tabelle (HTML mit Ø als Zeichenreferenz, zwei Datumsformate, fehlende Werte)', () => {
  const html = `<html><body><p>Daten</p><table><tr><th>Date</th><th>Temp&#216;</th><th>TempMax</th><th>TempMin</th><th>Feucht%</th><th>maxRegenrate</th><th>Regenmm</th><th>Wind&Oslash;</th><th>WindMax</th><th>DruckhPa</th><th>minBlatttemperatur</th><th>Blattfeuchtigkeit</th><th>Bodentemperatur</th><th>Saugspannung</th><th>Sonneneinstrahlung</th></tr>
    <tr><td>03.12.2013</td><td>-3.8</td><td>-3.2</td><td>-4.3</td><td>93</td><td>0</td><td>0</td><td>1.4</td><td>4.7</td><td>1028.4</td><td>-</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>2026-11-22</td><td>4,5</td><td>8.1</td><td>1</td><td>88</td><td>2.4</td><td>22.4</td><td>3</td><td>41.8</td><td>1001.2</td><td>0.5</td><td>7</td><td>6.1</td><td>3</td><td>35</td></tr><tr><td>Summe</td><td>1</td></tr></table></body></html>`;
  const r = NAS.meteoplugLesen(html);
  gleich(Object.keys(r.tage), ['2013-12-03', '2026-11-22']); gleich(r.spalten, 14);
  gleich(r.tage['2013-12-03'], [-3.8, -3.2, -4.3, 93, 0, 0, 1.4, 4.7, 1028.4, null, null, null, null, null]);
  gleich(r.tage['2026-11-22'][0], 4.5); gleich(r.tage['2026-11-22'][13], 35);
  wirft(() => NAS.meteoplugLesen('<html>Bitte anmelden</html>'), 'Seite ohne Tabelle');
  gleich(NAS.meteoplugLesen('Date;TempMax;Regenmm\n2025-02-01;3.5;1.2').tage['2025-02-01'].slice(0, 6), [null, 3.5, null, null, null, 1.2]);
});
pruefe('WeatherLink Live: Einheiten umrechnen (°F, mph, inHg, Regen-Kippungen), Sensoren zuordnen', () => {
  const j = { data: { ts: 1764000000, conditions: [
    { data_structure_type: 1, temp: 68, hum: 55, wind_speed_last: 10, wind_speed_hi_last_2_min: 20, rain_size: 2, rainfall_daily: 5, rain_rate_last: 12, solar_rad: 400 },
    { data_structure_type: 2, temp_1: 50, temp_2: 41, moist_soil_1: 18, wet_leaf_1: 3, temp_3: null },
    { data_structure_type: 3, bar_sea_level: 29.92 }, { data_structure_type: 4, temp_in: 70 }] }, error: null };
  const r = NAS.wllLesen(j, { boden: 'temp_1', saug: 'moist_soil_1', blattT: 'temp_2', blattF: 'wet_leaf_1' });
  gleich(r.probe, [1764000000, 20, 55, 16.09, 32.19, 1, 2.4, 1013.2, 400, 10, 18, 5, 3]);
  gleich(Object.keys(r.sensoren).sort(), ['moist_soil_1', 'temp_1', 'temp_2', 'wet_leaf_1']);
  wirft(() => NAS.wllLesen({ data: null, error: { code: 409 } }), 'Antwort ohne Messwerte');
});
pruefe('Tageswerte aus Minutenwerten: Mittel, Extreme, Regen aus dem Tageszähler (Rücksprung um Mitternacht)', () => {
  // [Zeit, Temp, Feuchte, Wind, Böe, Regen heute, Regenrate, Druck, Sonne, Boden, Saug, Blatttemp, Blattfeuchte]
  const P = [[100, 2, 90, 0, 3, 1.4, 0, 1010, 0, 5, 10, 1, 2], [160, 4, 80, 2, 8, 0, 0, 1012, 100, 5, 10, -1, 4], [220, 6, 70, 4, 6, 0.4, 3.2, 1014, 200, 6, 12, 0, 6], [280, 8, 60, 6, 12, 1.0, 1.0, 1016, 300, 6, 12, 2, 8]];
  const t = NAS.tagAgg(P, 60);
  gleich(t.w, [5, 8, 2, 75, 3.2, 2.4, 3, 12, 1013, -1, 5, 5.5, 11, 150]); // Regen: 1.4 + (Rücksprung) 0 + 0.4 + 0.6 = 2.4
  gleich([t.n, t.voll], [4, false]);
});
pruefe('10-Minuten-Werte (Lokalzeit Zürich): Mittel, höchste Böe, Regen der Zeitspanne', () => {
  const ts = Date.UTC(2025, 3, 10, 6, 0, 0) / 1000; // 08:00 Sommerzeit
  const P = [[ts, 10, 80, 2, 5, 0.2, 0, 1010, 0], [ts + 300, 12, 70, 4, 9, 0.4, 0, 1010, 0], [ts + 600, 14, 60, 6, 7, 0.4, 0, 1010, 0]];
  const iv = NAS.ivAgg(P);
  gleich(iv, { '2025-04-10T08:00': [11, 75, 3, 9, 0.4], '2025-04-10T08:10': [14, 60, 6, 7, 0] });
});
