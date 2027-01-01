/* IM-Wetter – Rechenkern (ohne Bildschirm, in tests/wetter.test.js geprüft)
   Quellen je Tag und Messgrösse, Vorrang: Korrektur → Meteoplug → Excel-Import → WeatherLink (nur Lücken, abschaltbar).
   Meteoplug ist die durchgehende Reihe ab Dezember 2013; WeatherLink rechnet der NAS-Dienst aus den Minutenwerten der Station. */
'use strict';

// Messgrössen in der Reihenfolge der Meteoplug-Tabelle (gleiche Reihenfolge in /wetter-daten.json, Excel und Korrekturen)
const FELDER = [
  { k: 'tMit', n: 'Temperatur Ø', u: '°C', d: 1, mp: 'TempØ' },
  { k: 'tMax', n: 'Temperatur Max', u: '°C', d: 1, mp: 'TempMax' },
  { k: 'tMin', n: 'Temperatur Min', u: '°C', d: 1, mp: 'TempMin' },
  { k: 'feuchte', n: 'Luftfeuchtigkeit', u: '%', d: 0, mp: 'Feucht%' },
  { k: 'regenRate', n: 'Regenrate max', u: 'mm/h', d: 1, mp: 'maxRegenrate' },
  { k: 'regen', n: 'Regen', u: 'mm', d: 1, mp: 'Regenmm' },
  { k: 'windMit', n: 'Wind Ø', u: 'km/h', d: 1, mp: 'WindØ' },
  { k: 'windMax', n: 'Windspitze', u: 'km/h', d: 1, mp: 'WindMax' },
  { k: 'druck', n: 'Luftdruck', u: 'hPa', d: 1, mp: 'DruckhPa' },
  { k: 'blattMin', n: 'Blatttemp. min', u: '°C', d: 1, mp: 'minBlatttemperatur' },
  { k: 'blattFeuchte', n: 'Blattfeuchte', u: '', d: 1, mp: 'Blattfeuchtigkeit' },
  { k: 'boden', n: 'Bodentemperatur', u: '°C', d: 1, mp: 'Bodentemperatur' },
  { k: 'saug', n: 'Saugspannung', u: 'cbar', d: 0, mp: 'Saugspannung' },
  { k: 'sonne', n: 'Sonneneinstrahlung', u: 'W/m²', d: 0, mp: 'Sonneneinstrahlung' }
];
const FI = Object.fromEntries(FELDER.map((f, i) => [f.k, i]));
const QUELLE = { K: 'Korrektur', M: 'Meteoplug', X: 'Excel-Import', W: 'WeatherLink' };

// Auswertungsgrössen (Blatt «Monate» der früheren Excel-Mappe); krit: Schwelle aus den Einstellungen
const PARAMS = [
  { id: 'tMit', n: 'Temperatur Ø', f: 'tMit', agg: 'mit', u: '°C', d: 1 },
  { id: 'tMaxMit', n: 'Tageshöchst Ø', f: 'tMax', agg: 'mit', u: '°C', d: 1 },
  { id: 'tMinMit', n: 'Tagestiefst Ø', f: 'tMin', agg: 'mit', u: '°C', d: 1 },
  { id: 'tMax', n: 'Höchsttemperatur', f: 'tMax', agg: 'max', u: '°C', d: 1 },
  { id: 'tMin', n: 'Tiefsttemperatur', f: 'tMin', agg: 'min', u: '°C', d: 1 },
  { id: 'regen', n: 'Regensumme', f: 'regen', agg: 'sum', u: 'mm', d: 0 },
  { id: 'regentage', n: 'Regentage', f: 'regen', agg: 'anz', krit: c => v => v >= c.regentag, u: 'Tage', d: 0 },
  { id: 'frost', n: 'Frosttage', f: 'tMin', agg: 'anz', krit: c => v => v < c.frost, u: 'Tage', d: 0 },
  { id: 'eis', n: 'Eistage', f: 'tMax', agg: 'anz', krit: c => v => v < c.eis, u: 'Tage', d: 0 },
  { id: 'sommer', n: 'Sommertage', f: 'tMax', agg: 'anz', krit: c => v => v >= c.sommer, u: 'Tage', d: 0 },
  { id: 'hitze', n: 'Hitzetage', f: 'tMax', agg: 'anz', krit: c => v => v >= c.hitze, u: 'Tage', d: 0 },
  { id: 'sonne', n: 'Sonneneinstrahlung Ø', f: 'sonne', agg: 'mit', u: 'W/m²', d: 0 },
  { id: 'boden', n: 'Bodentemperatur Ø', f: 'boden', agg: 'mit', u: '°C', d: 1 },
  { id: 'saug', n: 'Saugspannung Ø', f: 'saug', agg: 'mit', u: 'cbar', d: 0 },
  { id: 'feuchte', n: 'Luftfeuchtigkeit Ø', f: 'feuchte', agg: 'mit', u: '%', d: 0 },
  { id: 'windMit', n: 'Wind Ø', f: 'windMit', agg: 'mit', u: 'km/h', d: 1 },
  { id: 'windMax', n: 'Windspitze', f: 'windMax', agg: 'max', u: 'km/h', d: 0 },
  { id: 'druck', n: 'Luftdruck Ø', f: 'druck', agg: 'mit', u: 'hPa', d: 1 }
];
const PI = Object.fromEntries(PARAMS.map(p => [p.id, p]));

// Einstellungen (Vorgaben wie in der Excel-Mappe; Spritzwetter nach eigenen Grenzen)
const CFG_VORGABE = {
  refVon: 2014, refBis: 0,        // 0 = letztes ganzes Jahr
  trocken: 0.2, regentag: 1, frost: 0, eis: 0, sommer: 25, hitze: 30,
  plSpanne: 0.5, plTmax: 40, plTmin: -30, plRegen: 100, plWind: 150,
  spWind: 10, spBoe: 15, spTmax: 20,
  wlErsatz: true                  // Lücken in Meteoplug mit WeatherLink füllen (markiert)
};

/* ---------- Datum (immer als Text JJJJ-MM-TT, gerechnet in UTC) ---------- */
const tagMs = s => Date.parse(s + 'T00:00:00Z');
const isoAus = ms => new Date(ms).toISOString().slice(0, 10);
const tagPlus = (s, n) => isoAus(tagMs(s) + n * 864e5);
const tageZw = (a, b) => Math.round((tagMs(b) - tagMs(a)) / 864e5);
const tagImJahr = s => tageZw(s.slice(0, 4) + '-01-01', s) + 1;
const schaltjahr = j => (j % 4 === 0 && j % 100 !== 0) || j % 400 === 0;
const excelDatum = n => isoAus(Math.round((n - 25569) * 864e5)); // Excel-Seriennummer → ISO

/* ---------- Tageswerte aus allen Quellen ----------
   D: Inhalt von /wetter-daten.json { mp: {tag: [14]}, wl: {tag: {w: [14], n, voll}} }, X: /wetter-import.json { mp: {tag: [14]} }
   korr: Korrekturen [{ id: tag, w: { feld: Zahl | '-' } }]
   Ergebnis: { tage: [ISO…], w: Map(tag → [14]), q: Map(tag → 'MMMK…'), erster, letzter } */
function tageBauen(D, X, korr, c = CFG_VORGABE) {
  const mp = (D && D.mp) || {}, wl = (D && D.wl) || {}, xm = (X && X.mp) || {}, K = new Map((korr || []).filter(k => k && !k.del && k.w).map(k => [k.id, k.w]));
  const alle = new Set([...Object.keys(mp), ...Object.keys(xm), ...K.keys(), ...(c.wlErsatz ? Object.keys(wl) : [])].filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t)));
  const w = new Map(), q = new Map();
  for (const t of alle) {
    const a = mp[t], b = xm[t], l = c.wlErsatz && wl[t] ? wl[t].w : null, k = K.get(t) || {}, v = [], s = [];
    for (let i = 0; i < FELDER.length; i++) {
      const f = FELDER[i].k;
      if (f in k) { v.push(k[f] === '-' || k[f] == null ? null : +k[f]); s.push('K'); continue; }
      const kand = [[a, 'M'], [b, 'X'], [l, 'W']].find(([r]) => r && r[i] != null && isFinite(r[i]));
      if (kand) { v.push(+kand[0][i]); s.push(kand[1]); } else { v.push(null); s.push('-'); }
    }
    if (v.some(x => x != null) || K.has(t)) { w.set(t, v); q.set(t, s.join('')); }
  }
  const tage = [...w.keys()].sort();
  return { tage, w, q, erster: tage[0] || null, letzter: tage[tage.length - 1] || null };
}
const wert = (T, t, f) => { const r = T.w.get(t); return r ? r[FI[f]] : null; };

/* ---------- Statistik ---------- */
const zahl = x => x != null && isFinite(x);
function aggregieren(werte, agg, krit) {
  const v = werte.filter(zahl);
  if (!v.length) return null;
  switch (agg) {
    case 'mit': return v.reduce((s, x) => s + x, 0) / v.length;
    case 'sum': return v.reduce((s, x) => s + x, 0);
    case 'max': return Math.max(...v);
    case 'min': return Math.min(...v);
    case 'anz': return v.filter(krit).length;
  }
  return null;
}
// Wert einer Auswertungsgrösse über die Tage, die filt(t) erfüllen
function paramWert(T, p, c, filt) {
  const i = FI[p.f], W = [];
  for (const t of T.tage) if (filt(t)) W.push(T.w.get(t)[i]);
  return aggregieren(W, p.agg, p.krit ? p.krit(c) : null);
}
const refBis = (c, T) => c.refBis || (T.letzter ? +T.letzter.slice(0, 4) - 1 : new Date().getFullYear() - 1);
const refJahre = (c, T) => { const L = []; for (let j = c.refVon; j <= refBis(c, T); j++) L.push(j); return L; };
const jahreListe = T => { if (!T.erster) return []; const L = []; for (let j = +T.erster.slice(0, 4); j <= +T.letzter.slice(0, 4); j++) L.push(j); return L; };
// Jahr × Monat (0 = ganzes Jahr)
function monatsTabelle(T, p, c) {
  const M = new Map(); // `${j}-${m}` → Werte
  const i = FI[p.f];
  for (const t of T.tage) {
    const v = T.w.get(t)[i]; if (!zahl(v)) continue;
    for (const k of [t.slice(0, 4) + '-' + +t.slice(5, 7), t.slice(0, 4) + '-0']) { if (!M.has(k)) M.set(k, []); M.get(k).push(v); }
  }
  const kr = p.krit ? p.krit(c) : null, J = jahreListe(T), R = {};
  for (const j of J) R[j] = Array.from({ length: 13 }, (_, m) => M.has(j + '-' + m) ? aggregieren(M.get(j + '-' + m), p.agg, kr) : null);
  const RJ = refJahre(c, T);
  R.ref = Array.from({ length: 13 }, (_, m) => aggregieren(RJ.map(j => R[j] ? R[j][m] : null), 'mit'));
  return R;
}
// Längste Folge regenfreier Tage (Regen ≤ Schwelle) innerhalb der gefilterten Tage; fehlender Wert unterbricht die Folge
function trockenFolge(T, c, filt) {
  let best = 0, lauf = 0, ende = null, bestEnde = null, vor = null;
  for (const t of T.tage) {
    if (!filt(t)) continue;
    const v = wert(T, t, 'regen');
    if (vor && tageZw(vor, t) !== 1) lauf = 0;
    vor = t;
    if (zahl(v) && v <= c.trocken) { lauf++; ende = t; if (lauf > best) { best = lauf; bestEnde = ende; } } else lauf = 0;
  }
  return { tage: best, bis: bestEnde, von: bestEnde ? tagPlus(bestEnde, 1 - best) : null };
}
// Extremwert mit Datum (erster Tag mit diesem Wert)
function extrem(T, f, art, filt) {
  let best = null, tag = null;
  for (const t of T.tage) { if (!filt(t)) continue; const v = wert(T, t, f); if (!zahl(v)) continue; if (best == null || (art === 'max' ? v > best : v < best)) { best = v; tag = t; } }
  return { v: best, t: tag };
}
// Höchstwerte der ganzen Aufzeichnung (bei Temperatur Min und Blatttemperatur der tiefste Wert); Grundlage sind die Tageswerte
const REKORDE = [
  { n: 'Höchsttemperatur', f: 'tMax' }, { n: 'Tiefsttemperatur', f: 'tMin', art: 'min' }, { n: 'Wärmster Tag (Ø)', f: 'tMit' },
  { n: 'Nassester Tag', f: 'regen' }, { n: 'Stärkste Regenrate', f: 'regenRate' }, { n: 'Windspitze', f: 'windMax' }, { n: 'Windigster Tag (Ø)', f: 'windMit' },
  { n: 'Sonneneinstrahlung (Ø des Tages)', f: 'sonne' }, { n: 'Bodentemperatur (Ø des Tages)', f: 'boden' }, { n: 'Saugspannung (Ø des Tages)', f: 'saug' }, { n: 'Luftdruck (Ø des Tages)', f: 'druck' },
  { n: 'Luftfeuchtigkeit (Ø des Tages)', f: 'feuchte' }, { n: 'Blattfeuchte (Ø des Tages)', f: 'blattFeuchte' }, { n: 'Tiefste Blatttemperatur', f: 'blattMin', art: 'min' }
];
// je Messgrösse Wert, erster Tag und Anzahl Tage mit diesem Wert: alle = ganze Aufzeichnung, jahr = Jahr j; Messgrössen ohne Werte fehlen
function rekorde(T, j) {
  const mit = (r, filt) => { const e = extrem(T, r.f, r.art || 'max', filt); return { ...e, n: e.t ? T.tage.filter(t => filt(t) && wert(T, t, r.f) === e.v).length : 0 }; };
  return REKORDE.map(r => ({ ...r, alle: mit(r, () => true), jahr: mit(r, t => +t.slice(0, 4) === j) })).filter(r => r.alle.t);
}
// Rangliste der Tage zu einer Messgrösse aus REKORDE (j = Jahr, 0 = ganze Aufzeichnung); gleiche Werte = gleicher Rang, älterer Tag zuerst
function rangliste(T, r, j = 0) {
  const L = T.tage.filter(t => (!j || +t.slice(0, 4) === j) && zahl(wert(T, t, r.f))).map(t => ({ t, v: wert(T, t, r.f) }));
  L.sort((a, b) => (r.art === 'min' ? a.v - b.v : b.v - a.v) || (a.t < b.t ? -1 : 1));
  L.forEach((x, i) => { x.rang = i && L[i - 1].v === x.v ? L[i - 1].rang : i + 1; });
  return L;
}
// Jahreskennzahlen
function jahresWerte(T, c, j, bisTdj = 366) {
  const filt = t => +t.slice(0, 4) === j && tagImJahr(t) <= bisTdj;
  const P = id => paramWert(T, PI[id], c, filt);
  return {
    jahr: j, tage: T.tage.filter(t => filt(t) && zahl(wert(T, t, 'tMit'))).length,
    tMit: P('tMit'), tMax: extrem(T, 'tMax', 'max', filt), tMin: extrem(T, 'tMin', 'min', filt), regen: P('regen'), regentage: P('regentage'),
    trocken: trockenFolge(T, c, filt), frost: P('frost'), eis: P('eis'), sommer: P('sommer'), hitze: P('hitze'),
    sonne: P('sonne'), boden: P('boden'), wind: extrem(T, 'windMax', 'max', filt), nasstag: extrem(T, 'regen', 'max', filt)
  };
}
// Mittel der Referenzjahre für den gleichen Zeitraum (1. Januar bis Tag im Jahr bisTdj)
function refWerte(T, c, bisTdj = 366) {
  const L = refJahre(c, T).map(j => jahresWerte(T, c, j, bisTdj)).filter(x => x.tage > 0);
  const m = k => aggregieren(L.map(x => typeof x[k] === 'object' && x[k] ? x[k].v ?? x[k].tage : x[k]), 'mit');
  return { n: L.length, tMit: m('tMit'), regen: m('regen'), regentage: m('regentage'), sonne: m('sonne'), boden: m('boden'), frost: m('frost'), sommer: m('sommer'), hitze: m('hitze'), eis: m('eis'), trocken: m('trocken') };
}

/* ---------- Verlauf: Regensumme seit 1. Januar und Saisonvergleich ----------
   Achse = Tag im Jahr eines Schaltjahrs (1–366); der 29. Februar fehlt in anderen Jahren und übernimmt den Vortag. */
const achsenDatum = i => tagPlus('2024-01-01', i); // i = 0 … 365
function regenKumuliert(T, j) {
  const out = new Array(366).fill(null); let s = 0, hat = false;
  for (let i = 0; i < 366; i++) {
    const md = achsenDatum(i).slice(5);
    if (md === '02-29' && !schaltjahr(j)) { out[i] = out[i - 1]; continue; } // gleicher Wert wie am 28. Februar
    const t = `${j}-${md}`; if (!T.w.has(t)) { out[i] = hat && t <= T.letzter ? s : null; continue; }
    const v = wert(T, t, 'regen'); if (zahl(v)) s += v; hat = true; out[i] = s;
  }
  return out;
}
// Saison: n Tage ab Tag/Monat start (Jahr egal), Werte einer Messgrösse
function saison(T, j, f, startMd, n) {
  const a = `${j}-${startMd}`, out = [];
  for (let i = 0; i < n; i++) { const t = tagPlus(a, i), v = wert(T, t, f); out.push(zahl(v) ? v : null); }
  return out;
}
// Band der Referenzjahre: Mittel, Min, Max je Achsenpunkt
function band(reihen) {
  const n = Math.max(0, ...reihen.map(r => r.length)), mit = [], min = [], max = [];
  for (let i = 0; i < n; i++) { const v = reihen.map(r => r[i]).filter(zahl); mit.push(v.length ? v.reduce((s, x) => s + x, 0) / v.length : null); min.push(v.length ? Math.min(...v) : null); max.push(v.length ? Math.max(...v) : null); }
  return { mit, min, max };
}
// Rang eines Jahres beim Regen bis zum gleichen Tag (1 = trockenstes) unter allen Jahren mit Werten an diesem Tag
function regenRang(T, j, bisTdj, jahre) {
  const W = jahre.map(x => ({ j: x, v: regenKumuliert(T, x)[bisTdj - 1] })).filter(x => zahl(x.v)).sort((a, b) => a.v - b.v);
  return { rang: W.findIndex(x => x.j === j) + 1, von: W.length, liste: W };
}
// Seit wie vielen Tagen ist das Jahr ununterbrochen das trockenste (bis zum letzten Tag mit Werten)?
function trockenstesSeit(T, j, jahre) {
  const R = regenKumuliert(T, j), A = jahre.filter(x => x !== j).map(x => regenKumuliert(T, x));
  let ende = R.length - 1; while (ende >= 0 && !zahl(R[ende])) ende--;
  const ist = i => zahl(R[i]) && A.every(a => !zahl(a[i]) || R[i] <= a[i]);
  let i = ende; while (i >= 0 && ist(i)) i--;
  const md = k => { const m = achsenDatum(k).slice(5); return m === '02-29' && !schaltjahr(j) ? '03-01' : m; }; // im Nicht-Schaltjahr gibt es den 29. Februar nicht
  if (ende - i <= 0) return { tage: 0, seit: null, bis: ende >= 0 ? `${j}-${md(ende)}` : null };
  const seit = `${j}-${md(i + 1)}`, bis = `${j}-${md(ende)}`;
  return { tage: tageZw(seit, bis) + 1, seit, bis };
}

/* ---------- Prüfhinweise (wie Spalte «Prüfhinweis» der Excel-Mappe) ---------- */
function hinweise(T, t, c, letzterImport) {
  const r = T.w.get(t), H = [], g = f => r ? r[FI[f]] : null;
  if (!r || r.every(x => x == null)) return ['keine Daten'];
  if (t === letzterImport) H.push('letzter Tag (evtl. unvollständig)');
  if (!zahl(g('tMit'))) H.push('Temperatur fehlt');
  if (zahl(g('tMax')) && zahl(g('tMin')) && g('tMax') - g('tMin') < c.plSpanne) H.push('kaum Tagesschwankung');
  if (zahl(g('tMit')) && zahl(g('tMax')) && zahl(g('tMin')) && (g('tMit') > g('tMax') || g('tMit') < g('tMin'))) H.push('Ø nicht zwischen Min/Max');
  if (zahl(g('tMax')) && g('tMax') > c.plTmax) H.push('Temperatur sehr hoch');
  if (zahl(g('tMin')) && g('tMin') < c.plTmin) H.push('Temperatur sehr tief');
  if (zahl(g('regen')) && (g('regen') < 0 || g('regen') > c.plRegen)) H.push('Regenwert unplausibel');
  if (zahl(g('windMax')) && g('windMax') > c.plWind) H.push('Windspitze unplausibel');
  if (zahl(g('feuchte')) && (g('feuchte') < 1 || g('feuchte') > 100)) H.push('Feuchte unplausibel');
  return H;
}
// fehlende Tage zwischen erstem und letztem Tag
function luecken(T) {
  const L = []; if (!T.erster) return L;
  for (let t = T.erster; t <= T.letzter; t = tagPlus(t, 1)) if (!T.w.has(t)) L.push(t);
  return L;
}

/* ---------- Quellenvergleich Meteoplug ↔ WeatherLink ----------
   Nur volle WeatherLink-Tage (voll = mind. 90 % der Minutenwerte). Abweichung = WeatherLink − Meteoplug. */
function vergleich(D, von) {
  const mp = (D && D.mp) || {}, wl = (D && D.wl) || {};
  const tage = Object.keys(wl).filter(t => wl[t] && wl[t].voll && mp[t] && (!von || t >= von)).sort();
  return FELDER.map((f, i) => {
    const d = tage.map(t => ({ t, a: mp[t][i], b: wl[t].w[i] })).filter(x => zahl(x.a) && zahl(x.b)).map(x => ({ ...x, d: x.b - x.a }));
    if (!d.length) return { k: f.k, n: 0 };
    const mx = d.reduce((m, x) => Math.abs(x.d) > Math.abs(m.d) ? x : m, d[0]);
    return { k: f.k, n: d.length, mit: d.reduce((s, x) => s + x.d, 0) / d.length, abs: d.reduce((s, x) => s + Math.abs(x.d), 0) / d.length, max: mx.d, maxTag: mx.t };
  });
}

/* ---------- Spritzwetter aus 10-Minuten-Werten ----------
   iv: { 'JJJJ-MM-TTThh:mm': [Temperatur, Feuchte, Wind Ø, Böe, Regen mm] }; Grenzen: Wind Ø ≤ spWind, Böe ≤ spBoe, Temperatur ≤ spTmax */
const IV = ['t', 'feuchte', 'wind', 'boe', 'regen'];
function spritzTag(iv, tag, c) {
  const L = Object.keys(iv || {}).filter(k => k.startsWith(tag)).sort().map(k => {
    const [t, h, w, b, r] = iv[k], ok = zahl(w) && zahl(b) && zahl(t) && w <= c.spWind && b <= c.spBoe && t <= c.spTmax;
    return { z: k.slice(11, 16), t, h, w, b, r, ok, grund: ok ? '' : [zahl(w) && w > c.spWind ? 'Wind' : '', zahl(b) && b > c.spBoe ? 'Böen' : '', zahl(t) && t > c.spTmax ? 'Temperatur' : '', !zahl(w) || !zahl(b) || !zahl(t) ? 'keine Werte' : ''].filter(Boolean).join(', ') };
  });
  const F = []; let a = null;   // zusammenhängende gute Zeitfenster (bis Mitternacht = «24:00»)
  L.forEach((x, i) => { if (x.ok && !a) a = { von: x.z, n: 0 }; if (x.ok) { a.n++; a.bis = x.z; } if (a && (!x.ok || i === L.length - 1)) { F.push(a); a = null; } });
  F.forEach(f => { const [h, m] = f.bis.split(':').map(Number), e = h * 60 + m + 10; f.bis = `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; f.min = f.n * 10; });
  return { L, fenster: F, okMin: L.filter(x => x.ok).length * 10 };
}
