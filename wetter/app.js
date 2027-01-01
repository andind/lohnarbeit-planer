/* IM-Wetter – Auswertung der eigenen Wetterstation (Davis, Schüpfen) ab Dezember 2013
   Eigenständige Web-App (ohne Fremdbibliotheken). Eigene Daten (Korrekturen, Einstellungen) lokal + Abgleich mit Dropbox (/wetter.json).
   Messwerte liest das Programm nur: /wetter-daten.json (Meteoplug + WeatherLink, schreibt der NAS-Dienst jd-sync ab v81),
   /wetter-intervall/JJJJ-MM.json (10-Minuten-Werte), /wetter-import.json (Tageswerte aus der früheren Excel-Mappe).
   Rechnen: rechnen.js, Diagramme/Bild: grafik.js, Excel lesen: excel-lesen.js, gemeinsamer Code: ../gemeinsam/im-basis.js */
'use strict';

const APP_VERSION = '1.2', APP_STAND = '01.01.2027';
const CFG = Object.assign({ appKey: '', dataPath: '/wetter.json' }, window.APP_CONFIG || {});
const COLL = ['korrekturen', 'einstellungen'];
const P_DATEN = '/wetter-daten.json', P_IMPORT = '/wetter-import.json', P_IV = '/wetter-intervall/', P_ANFRAGE = '/wetter-anfrage.json';

/* ================= Hilfsfunktionen ================= */
const pad = n => String(n).padStart(2, '0');
const heuteIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const fmtKurz = s => s ? `${+s.slice(8)}.${+s.slice(5, 7)}.` : '';
const fmtN = (n, k = 0) => n == null || !isFinite(n) ? '' : Number(n).toLocaleString('de-CH', { minimumFractionDigits: k, maximumFractionDigits: k });
const fmtD = (n, k = 1) => { if (n == null || !isFinite(n)) return ''; const r = Math.round(n * 10 ** k) / 10 ** k; return (r > 0 ? '+' : r < 0 ? '−' : '±') + fmtN(Math.abs(r), k); };
const num = v => { const s = String(v ?? '').replace(/['’\s]/g, '').replace(',', '.').replace('−', '-'); return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? +s : null; };
const lsJson = (key, val) => { if (val === undefined) { try { return JSON.parse(ls(key) || 'null'); } catch { return null; } } ls(key, val === null ? null : JSON.stringify(val)); };
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONLANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const fw = (f, v) => fmtN(v, FELDER[FI[f]].d);

/* ================= Eigene Daten (Korrekturen, Einstellungen) – Abgleich wie die anderen IM-Programme ================= */
const Store = {
  data: null, rev: 0,
  load() {
    this.data = lsJson('wx_data');
    if (!this.data || typeof this.data !== 'object') this.data = { v: 1 };
    COLL.forEach(c => { if (!Array.isArray(this.data[c])) this.data[c] = []; });
    this.rev++;
  },
  save() { this.rev++; ls('wx_data', JSON.stringify(this.data)); },
  all(c) { return this.data[c].filter(x => !x.del); },
  get(c, id) { return id ? this.data[c].find(x => x.id === id && !x.del) : null; },
  putMany(c, list, { silent } = {}) {
    const now = Date.now();
    list.forEach(obj => { obj.upd = now; const i = this.data[c].findIndex(x => x.id === obj.id); if (i >= 0) this.data[c][i] = obj; else this.data[c].push(obj); });
    this.save(); Sync.schedule(); if (!silent) App.render();
  },
  put(c, obj, o) { this.putMany(c, [obj], o); return obj; },
  remove(c, id, o) { this.put(c, { id, del: true }, o); },
  cfg() { const c = Object.assign({}, CFG_VORGABE, this.get('einstellungen', 'cfg') || {}); delete c.id; delete c.upd; return c; },
  setCfg(patch) { return this.put('einstellungen', Object.assign({ id: 'cfg' }, this.get('einstellungen', 'cfg') || {}, patch), { silent: true }); }
};
function mergeData(a, b) {
  const out = { v: 1 };
  COLL.forEach(c => {
    const m = new Map();
    (a[c] || []).forEach(x => m.set(x.id, x));
    (b[c] || []).forEach(x => { const y = m.get(x.id); if (!y || (x.upd || 0) > (y.upd || 0)) m.set(x.id, x); });
    out[c] = [...m.values()];
  });
  return out;
}
function sameData(a, b) {
  return COLL.every(c => {
    const A = a[c] || [], B = b[c] || [];
    if (A.length !== B.length) return false;
    const m = new Map(B.map(x => [x.id, x.upd || 0]));
    return A.every(x => m.get(x.id) === (x.upd || 0));
  });
}
const { Auth, Drive } = imDropbox({
  pre: 'wx', datei: '/wetter.json',
  nachAbmelden: () => { ls('wx_tok', null); Sync.setState('login'); App.render(); } // wx_tok steht nicht in IM_TOK_KEYS (im-basis.js) → hier selbst entfernen
});
const Sync = imSync({
  pre: 'wx', Auth, Drive,
  daten: () => Store.data,
  uebernehmen(merged, changed) { Store.data = merged; Store.save(); if (changed && !App.busy()) App.render(); },
  danach: () => Quellen.laden()
});

/* ================= Messwerte (nur lesen; Zwischenspeicher im Browser: IndexedDB, weil zu gross für localStorage) ================= */
const IDB = {
  db: undefined,
  open() {
    if (this.db !== undefined) return Promise.resolve(this.db);
    return new Promise(ok => {
      const fertig = d => { this.db = d; ok(d); };
      try { const r = indexedDB.open('im-wetter', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => fertig(r.result); r.onerror = () => fertig(null); }
      catch { fertig(null); }
    });
  },
  async get(k) { const db = await this.open(); if (!db) return null; return new Promise(ok => { try { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => ok(null); } catch { ok(null); } }); },
  async set(k, v) { const db = await this.open(); if (!db) return; return new Promise(ok => { try { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => ok(); } catch { ok(); } }); }
};
const Quellen = {
  daten: null, imp: null, iv: {}, ivAt: {}, laeuft: false, fehler: '',
  async start() {
    const [d, x] = await Promise.all([IDB.get('daten'), IDB.get('import')]);
    if (d) this.daten = d; if (x) this.imp = x;
    if (d || x) { Calc.neu(); App.render(); }
  },
  async datei(pfad, key) { // nur neu laden, wenn sich die Dropbox-Datei geändert hat
    const r = await Drive.rpc('files/get_metadata', { path: pfad });
    if (r.status === 409) return undefined;
    if (!r.ok) throw new Error('Dropbox ' + r.status);
    const m = await r.json(); if (ls('wx_rev_' + key) === m.rev && this[key]) return null;
    const d = await Drive.loadPath(pfad); if (d) { await IDB.set(key === 'daten' ? 'daten' : 'import', d); ls('wx_rev_' + key, m.rev); }
    return d;
  },
  async laden() {
    if (this.laeuft || !Auth.hasSession() || !navigator.onLine) return;
    this.laeuft = true; this.fehler = '';
    try {
      let neu = false;
      const d = await this.datei(P_DATEN, 'daten'); if (d) { this.daten = d; neu = true; }
      const x = await this.datei(P_IMPORT, 'imp'); if (x) { this.imp = x; neu = true; }
      if (neu) { Calc.neu(); if (!App.busy()) App.render(); }
    } catch (e) { this.fehler = e.message; }
    finally { this.laeuft = false; }
  },
  async monat(mon, neuLaden) { // 10-Minuten-Werte eines Monats
    const k = 'iv-' + mon, alt = Date.now() - (this.ivAt[mon] || 0) > 10 * 60000;
    if (!this.iv[mon]) { const c = await IDB.get(k); if (c) { this.iv[mon] = c; this.ivAt[mon] = 0; } }
    if (Auth.hasSession() && navigator.onLine && (neuLaden || !this.iv[mon] || (alt && mon >= heuteIso().slice(0, 7)))) {
      try { const d = await Drive.loadPath(P_IV + mon + '.json'); this.ivAt[mon] = Date.now(); if (d) { this.iv[mon] = d; await IDB.set(k, d); } } catch (e) { this.fehler = e.message; }
    }
    return this.iv[mon] || null;
  },
  status() { return (this.daten && this.daten.status) || {}; }
};
// berechnete Tageswerte (neu, sobald sich Messwerte, Korrekturen oder Einstellungen ändern)
const Calc = {
  _k: '', _T: null,
  neu() { this._k = ''; },
  T() {
    const c = Store.cfg(), k = `${Store.rev}|${c.wlErsatz}|${Quellen.daten?.stand || ''}|${Quellen.imp?.stand || ''}|${!!Quellen.daten}|${!!Quellen.imp}`;
    if (k !== this._k) { this._T = tageBauen(Quellen.daten, Quellen.imp, Store.all('korrekturen'), c); this._k = k; this._H = null; }
    return this._T;
  },
  letzterImport() { const s = Quellen.status().mp || {}; return s.letzter || this.T().letzter; },
  hinweise() { // Prüfhinweise aller Tage (einmal je Datenstand)
    const T = this.T(); if (this._H) return this._H;
    const c = Store.cfg(), li = this.letzterImport(), H = new Map();
    for (const t of T.tage) { const h = hinweise(T, t, c, li); if (h.length) H.set(t, h); }
    for (const t of luecken(T)) H.set(t, ['keine Daten']);
    return (this._H = H);
  }
};

/* ================= App ================= */
const App = {
  view: 'uebersicht', laedt: false,
  f: { jahr: 0, a: 0, b: 0, param: 'tMit', modus: 'regen', sFeld: 'boden', sStart: '09-01', sTage: 61, tJahr: 0, tMon: 0, tFilter: 'alle', spTag: '', spNacht: false, qZeit: 90 },
  busy() { return $('#dlg').open || this.laedt; },
  init() { const ui = lsJson('wx_ui') || {}; this.view = ui.view || 'uebersicht'; Object.assign(this.f, ui.f || {}); },
  saveUi() { lsJson('wx_ui', { view: this.view, f: this.f }); },
  go(v) { this.view = v; this.saveUi(); this.render(); $('#content').scrollTop = 0; },
  render() {
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === this.view)); $('#tip').hidden = true;
    const V = { uebersicht: viewUebersicht, monate: viewMonate, jahre: viewJahre, verlauf: viewVerlauf, tage: viewTage, spritzen: viewSpritzen, quellen: viewQuellen, mehr: viewMehr }[this.view] || viewUebersicht;
    const sc = $('#content').scrollTop, D = [...$$('#content .dscroll')].map(d => [d.scrollTop, d.scrollLeft]), { tb, html } = V();
    $('#toolbar').innerHTML = tb; $('#content').innerHTML = html; $('#content').scrollTop = sc; [...$$('#content .dscroll')].forEach((d, i) => { if (D[i]) [d.scrollTop, d.scrollLeft] = D[i]; });
  }
};
const chip = (t, c = '') => `<span class="chip ${c}">${esc(t)}</span>`;
const kpi = (l, v, s = '', cls = '') => `<div class="kpi ${cls}"><span>${esc(l)}</span><b>${v || '–'}</b><small>${s}</small></div>`;
const sel = (key, opts, akt, label) => `<select class="input" data-in="f" data-k="${key}" aria-label="${esc(label || key)}" style="width:auto">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(akt) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const leer = () => `<div class="empty"><p><b>Noch keine Wetterdaten.</b></p><p>Die Tageswerte kommen vom NAS-Dienst (jd-sync ab v81: Meteoplug-Adresse und IP der WeatherLink Live eintragen) –<br>oder sofort aus der früheren Excel-Mappe: <button class="link" data-act="go" data-v="mehr">Mehr › Excel-Mappe übernehmen</button>.</p></div>`;
const jahreMitDaten = () => jahreListe(Calc.T()).reverse();
const jahrWahl = (key, label, mitLeer) => { const J = jahreMitDaten(); if (!J.includes(+App.f[key]) && !mitLeer) App.f[key] = J[0] || 0; return sel(key, [...(mitLeer ? [[0, '– kein –']] : []), ...J.map(j => [j, j])], App.f[key], label); };
const refText = () => { const c = Store.cfg(), T = Calc.T(); return `${c.refVon}–${refBis(c, T)}`; };
const bisTag = (T, j) => (T.letzter && +T.letzter.slice(0, 4) === j ? tagImJahr(T.letzter) : 366);

/* ---------- Übersicht ---------- */
function datenHinweise(T) {
  const s = Quellen.status(), mp = s.mp || {}, wl = s.wl || {}, H = [], gestern = tagPlus(heuteIso(), -1);
  if (!Quellen.daten) H.push(['info', 'NAS-Dienst', Quellen.imp ? 'Werte aus der Excel-Mappe. Neue Tage kommen, sobald der NAS-Dienst jd-sync (ab v81) die Datei /wetter-daten.json schreibt.' : 'Noch keine Datei /wetter-daten.json vom NAS-Dienst.']);
  else {
    if (mp.ok === false) H.push(['bad', 'Meteoplug', `Abruf fehlgeschlagen (${esc(fmtDate((mp.abruf || '').slice(0, 10)))}): ${esc(mp.fehler || '')}`]);
    else if (mp.letzterVoll && mp.letzterVoll < gestern) H.push(['warn', 'Meteoplug', `Letzter ganzer Tag ${fmtDate(mp.letzterVoll)} – weatherBox (Meteobridge) prüfen. Lücken füllt WeatherLink (markiert).`]);
    if (wl.ok === false) H.push(['warn', 'Station', `WeatherLink Live antwortet nicht: ${esc(wl.fehler || '')}`]);
  }
  const W = T.tage.filter(t => T.q.get(t).includes('W')).length; if (W) H.push(['info', 'Ersatzwerte', `${W} Tage mit Werten von WeatherLink statt Meteoplug. <button class="link" data-act="tfilter" data-v="wl">Anzeigen</button>`]);
  const Hn = [...Calc.hinweise().entries()].filter(([t, h]) => !(Store.get('korrekturen', t)?.ok) && !h.every(x => x.startsWith('letzter'))); if (Hn.length) H.push(['warn', 'Prüfen', `${Hn.length} Tage mit Prüfhinweis (mögliche Messfehler oder Lücken). <button class="link" data-act="tfilter" data-v="hinweis">Anzeigen</button>`]);
  return H;
}
const RANG_MAX = 100; // so viele Tage zeigt die Rangliste höchstens
const pruefChip = t => Calc.hinweise().has(t) && !Store.get('korrekturen', t)?.ok ? ' ' + chip('prüfen', 'warn') : '';
function rangDlg(f, j) {
  const T = Calc.T(), r = REKORDE.find(x => x.f === f); if (!r) return;
  const L = rangliste(T, r, j), F = FELDER[FI[f]];
  openDlg(`${r.n}: Rangliste ${j || 'seit Beginn'}`, `<p class="muted">${L.length > RANG_MAX ? `Die ersten ${RANG_MAX} von ${fmtN(L.length)} Tagen` : `${fmtN(L.length)} Tage`}, ${r.art === 'min' ? 'tiefster' : 'höchster'} Wert zuerst. Gleiche Werte haben den gleichen Rang. Datum anklicken = Tag ansehen und korrigieren.</p>
    <table class="dtab rang"><thead><tr><th class="n">Rang</th><th>Datum</th><th class="n">${esc(F.u || 'Wert')}</th></tr></thead><tbody>${L.slice(0, RANG_MAX).map(x => `<tr><td class="n">${x.rang}.</td><td><button type="button" class="link" data-act="korr" data-id="${x.t}">${fmtDate(x.t)}</button>${pruefChip(x.t)}</td><td class="n"><b class="${QK[T.q.get(x.t)[FI[f]]] || ''}">${fw(f, x.v)}</b></td></tr>`).join('')}</tbody></table>`,
  '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Schliessen</button>');
  $('#dlgForm .db').scrollTop = 0;
}
function rekordeHtml(T, j) {
  const zelle = (r, x, jahr) => x.t ? `<td class="n"><button class="link rw" data-act="rang" data-id="${r.f}" data-v="${jahr}" title="Rangliste öffnen"><b class="${QK[T.q.get(x.t)[FI[r.f]]] || ''}">${fw(r.f, x.v)}</b> ${esc(FELDER[FI[r.f]].u)}</button><div class="nr"><button class="link" data-act="korr" data-id="${x.t}" title="Tageswerte ansehen und korrigieren">${fmtDate(x.t)}</button>${x.n > 1 ? ` (${fmtN(x.n)} Tage)` : ''}${pruefChip(x.t)}</div></td>` : '<td class="n">–</td>';
  return `<div class="panel"><h2>Höchstwerte seit Beginn der Aufzeichnung (${fmtDate(T.erster)})</h2><p>Grundlage sind die Tageswerte. Wert anklicken = Rangliste der Tage. Datum anklicken = Tag ansehen und Messfehler korrigieren. Bei mehreren Tagen mit dem gleichen Wert steht der erste.</p>
    <div class="tw"><table class="dtab rek"><thead><tr><th>Messgrösse</th><th class="n">Seit Beginn</th><th class="n">${j}</th></tr></thead><tbody>${rekorde(T, j).map(r => `<tr><td>${esc(r.n)}</td>${zelle(r, r.alle, 0)}${zelle(r, r.jahr, j)}</tr>`).join('')}</tbody></table></div></div>`;
}
function viewUebersicht() {
  const T = Calc.T(); if (!T.tage.length) return { tb: '<h1>Übersicht</h1>', html: leer() };
  const c = Store.cfg(), jw = jahrWahl('jahr', 'Jahr'), j = +App.f.jahr, bt = bisTag(T, j), J = jahresWerte(T, c, j, bt), R = refWerte(T, c, bt), lauf = bt < 366;
  const bisText = lauf ? `bis ${fmtKurz(T.letzter)}` : 'ganzes Jahr', vgl = `ggü. Ø ${refText()}${lauf ? ', gleicher Zeitraum' : ''}`;
  const rang = regenRang(T, j, Math.min(bt, 365), jahreListe(T).filter(x => x >= c.refVon || x === j)), ts = trockenstesSeit(T, j, jahreListe(T).filter(x => x >= c.refVon));
  const mt = p => monatsTabelle(T, PI[p], c), mT = mt('tMit'), mR = mt('regen'), mS = mt('sonne'), xL = i => MON[i];
  const L30 = []; for (let i = 29; i >= 0; i--) L30.push(tagPlus(T.letzter, -i));
  const H = datenHinweise(T);
  return { tb: `<h1>Übersicht</h1>${jw}<span class="muted small">${esc(bisText)} · ${esc(vgl)}</span>`, html: `<div class="kpis">
    ${kpi('Temperatur Ø', J.tMit != null ? fmtN(J.tMit, 1) + ' °C' : '', R.tMit != null && J.tMit != null ? `${fmtD(J.tMit - R.tMit)} °C ggü. Ø` : '', 'rot')}
    ${kpi('Regen', J.regen != null ? fmtN(J.regen) + ' mm' : '', R.regen ? `${fmtN(J.regen / R.regen * 100)} % des Ø (${fmtN(R.regen)} mm)` : '', 'blau')}
    ${kpi('Rang Regen', rang.rang ? `${rang.rang}. von ${rang.von}` : '', rang.rang ? `1 = trockenstes Jahr${ts.tage > 0 && j === +T.letzter.slice(0, 4) ? `, seit ${fmtKurz(ts.seit)} das trockenste` : ''}` : '', 'blau')}
    ${kpi('Sonneneinstrahlung Ø', J.sonne != null ? fmtN(J.sonne) + ' W/m²' : '', R.sonne != null && J.sonne != null ? `${fmtD(J.sonne - R.sonne, 0)} W/m² ggü. Ø` : '', 'gelb')}
    ${kpi('Längste Trockenperiode', J.trocken.tage ? J.trocken.tage + ' Tage' : '', J.trocken.tage ? `${fmtKurz(J.trocken.von)} bis ${fmtKurz(J.trocken.bis)}` : '', 'braun')}
    ${kpi('Höchsttemperatur', J.tMax.v != null ? fmtN(J.tMax.v, 1) + ' °C' : '', J.tMax.t ? 'am ' + fmtDate(J.tMax.t) : '', 'rot')}
    ${kpi('Tiefsttemperatur', J.tMin.v != null ? fmtN(J.tMin.v, 1) + ' °C' : '', J.tMin.t ? 'am ' + fmtDate(J.tMin.t) : '', 'blau')}
    ${kpi(`Sommertage (≥ ${c.sommer} °C)`, fmtN(J.sommer), `davon ${fmtN(J.hitze)} Hitzetage · Ø ${fmtN(R.sommer)}`, 'rot')}
    ${kpi(`Frosttage (Min < ${c.frost} °C)`, fmtN(J.frost), `${fmtN(J.eis)} Eistage · Ø ${fmtN(R.frost)}`, 'blau')}
    ${kpi(`Regentage (≥ ${c.regentag} mm)`, fmtN(J.regentage), J.nasstag.t ? `nassester Tag ${fmtN(J.nasstag.v, 1)} mm am ${fmtKurz(J.nasstag.t)}` : '', 'blau')}
    ${kpi('Windspitze', J.wind.v != null ? fmtN(J.wind.v) + ' km/h' : '', J.wind.t ? 'am ' + fmtDate(J.wind.t) : '', 'grau')}
    ${kpi('Bodentemperatur Ø', J.boden != null ? fmtN(J.boden, 1) + ' °C' : '', R.boden != null && J.boden != null ? `${fmtD(J.boden - R.boden)} °C ggü. Ø` : '', 'braun')}</div>
    ${H.length ? `<div class="panel"><h2>Hinweise zu den Daten</h2><ul class="hinw">${H.map(([k, t, x]) => `<li>${chip(t, k)} ${x}</li>`).join('')}</ul></div>` : ''}
    ${rekordeHtml(T, j)}
    <div class="cols"><div class="panel"><h2>Temperatur Ø je Monat (°C)</h2>${diagramm({ n: 12, xLabel: xL, xTip: i => MONLANG[i], fmt: v => fmtN(v, 1), serien: [{ name: 'Ø ' + refText(), v: mT.ref.slice(1), cls: 'ref' }, { name: String(j), v: (mT[j] || []).slice(1), cls: 'a', punkte: true }] })}</div>
    <div class="panel"><h2>Regen je Monat (mm)</h2>${diagramm({ n: 12, xLabel: xL, xTip: i => MONLANG[i], serien: [{ name: 'Ø ' + refText(), v: mR.ref.slice(1), art: 'saeule', cls: 'ref' }, { name: String(j), v: (mR[j] || []).slice(1), art: 'saeule', cls: 'a' }] })}</div>
    <div class="panel"><h2>Sonneneinstrahlung Ø je Monat (W/m²)</h2>${diagramm({ n: 12, xLabel: xL, xTip: i => MONLANG[i], serien: [{ name: 'Ø ' + refText(), v: mS.ref.slice(1), art: 'saeule', cls: 'ref' }, { name: String(j), v: (mS[j] || []).slice(1), art: 'saeule', cls: 'gelb' }] })}</div>
    <div class="panel"><h2>Letzte 30 Tage</h2>${diagramm({ n: 30, xLabel: i => i % 5 === 4 ? fmtKurz(L30[i]) : '', xTip: i => fmtDate(L30[i]), fmt: v => fmtN(v, 1), serien: [{ name: 'Regen mm', v: L30.map(t => wert(T, t, 'regen')), art: 'saeule', cls: 'a' }, { name: 'Max °C', v: L30.map(t => wert(T, t, 'tMax')), cls: 'rot' }, { name: 'Min °C', v: L30.map(t => wert(T, t, 'tMin')), cls: 'blau' }] })}</div></div>` };
}

/* ---------- Monate ---------- */
function heat(v, mn, mx) { if (v == null || mx === mn) return ''; const a = 0.08 + 0.72 * (v - mn) / (mx - mn); return `style="background:hsla(172,55%,32%,${a.toFixed(2)});${a > 0.5 ? 'color:#fff' : ''}"`; }
function viewMonate() {
  const T = Calc.T(); if (!T.tage.length) return { tb: '<h1>Monate</h1>', html: leer() };
  const c = Store.cfg(), p = PI[App.f.param] || PARAMS[0], M = monatsTabelle(T, p, c), J = jahreListe(T), d = p.agg === 'anz' || (p.agg === 'sum' && p.u === 'mm') ? 0 : p.d;
  if (!App.f.a || !J.includes(+App.f.a)) App.f.a = J[J.length - 1]; if (App.f.b && !J.includes(+App.f.b)) App.f.b = 0;
  const zellen = J.flatMap(j => M[j].slice(1)).filter(v => v != null), mn = Math.min(...zellen), mx = Math.max(...zellen);
  const tb = `<h1>Monate</h1>${sel('param', PARAMS.map(x => [x.id, x.n]), p.id, 'Auswertung')}<span class="muted small">Jahr A</span>${jahrWahl('a', 'Jahr A')}<span class="muted small">Jahr B</span>${jahrWahl('b', 'Jahr B', true)}`;
  const zeile = (j, R, cls = '') => `<tr class="${cls}"><td class="c"><b>${j}</b></td>${R.slice(1).map(v => `<td class="n" ${cls ? '' : heat(v, mn, mx)}>${fmtN(v, d)}</td>`).join('')}<td class="n jahr">${fmtN(R[0], d)}</td></tr>`;
  const S = [{ name: 'Ø ' + refText(), v: M.ref.slice(1), cls: 'ref', art: p.agg === 'sum' || p.agg === 'anz' ? 'saeule' : 'linie' }, App.f.b ? { name: String(App.f.b), v: M[App.f.b].slice(1), cls: 'b', punkte: true } : null, { name: String(App.f.a), v: M[App.f.a].slice(1), cls: 'a', punkte: true }];
  return { tb, html: `<p class="erkl">${esc(p.n)} in ${esc(p.u)} · Farbe hell = tief, dunkel = hoch · Ø = Mittel der Jahre ${refText()}${p.krit ? ' · Schwellen unter Mehr › Einstellungen' : ''}</p>
    <div class="dscroll"><table class="dtab heat"><thead><tr><th>Jahr</th>${MON.map(m => `<th class="n">${m}</th>`).join('')}<th class="n">Jahr</th></tr></thead>
    <tbody>${[...J].reverse().map(j => zeile(j, M[j])).join('')}</tbody><tfoot>${zeile('Ø ' + refText(), M.ref, 'ref')}</tfoot></table></div>
    <div class="panel" style="margin-top:14px"><h2>${esc(p.n)} je Monat (${esc(p.u)})</h2>${diagramm({ n: 12, xLabel: i => MON[i], xTip: i => MONLANG[i], fmt: v => fmtN(v, d), serien: S })}</div>` };
}

/* ---------- Jahre ---------- */
function viewJahre() {
  const T = Calc.T(); if (!T.tage.length) return { tb: '<h1>Jahre</h1>', html: leer() };
  const c = Store.cfg(), J = jahreListe(T), W = J.map(j => jahresWerte(T, c, j)), RJ = refJahre(c, T), RW = W.filter(w => RJ.includes(w.jahr));
  const m = f => aggregieren(RW.map(f), 'mit');
  const S = [['Jahr', w => `<b>${w.jahr}</b>${w.tage < 360 ? ' <span class="nr">Teiljahr</span>' : ''}`, null], ['Tage', w => w.tage, w => w.tage, 0], ['Temp. Ø °C', w => fmtN(w.tMit, 1), w => w.tMit, 1], ['Höchst °C', w => `${fmtN(w.tMax.v, 1)}<div class="nr">${fmtKurz(w.tMax.t)}</div>`, w => w.tMax.v, 1], ['Tiefst °C', w => `${fmtN(w.tMin.v, 1)}<div class="nr">${fmtKurz(w.tMin.t)}</div>`, w => w.tMin.v, 1],
    ['Regen mm', w => fmtN(w.regen), w => w.regen, 0], ['Regentage', w => fmtN(w.regentage), w => w.regentage, 0], ['Trocken­periode', w => w.trocken.tage ? `${w.trocken.tage}<div class="nr">bis ${fmtKurz(w.trocken.bis)}</div>` : '', w => w.trocken.tage, 0], ['Frost', w => fmtN(w.frost), w => w.frost, 0], ['Eis', w => fmtN(w.eis), w => w.eis, 0], ['Sommer', w => fmtN(w.sommer), w => w.sommer, 0], ['Hitze', w => fmtN(w.hitze), w => w.hitze, 0],
    ['Sonne Ø W/m²', w => fmtN(w.sonne), w => w.sonne, 0], ['Boden Ø °C', w => fmtN(w.boden, 1), w => w.boden, 1], ['Windspitze km/h', w => `${fmtN(w.wind.v)}<div class="nr">${fmtKurz(w.wind.t)}</div>`, w => w.wind.v, 0]];
  const L13 = J.slice(-13), byJ = Object.fromEntries(W.map(w => [w.jahr, w]));
  return { tb: '<h1>Jahre</h1>', html: `<p class="erkl">Ø = Mittel der Jahre ${refText()} (Teiljahre zählen nicht). Trockenperiode = meiste Tage in Folge mit höchstens ${fmtN(c.trocken, 1)} mm Regen.</p>
    <div class="dscroll"><table class="dtab"><thead><tr>${S.map(s => `<th class="${s[2] ? 'n' : ''}">${s[0]}</th>`).join('')}</tr></thead><tbody>${[...W].reverse().map(w => `<tr>${S.map(s => `<td class="${s[2] ? 'n' : ''}">${s[1](w) ?? ''}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr>${S.map((s, i) => `<td class="${s[2] ? 'n' : ''}">${i === 0 ? 'Ø ' + refText() : s[2] ? fmtN(m(s[2]), s[3]) : ''}</td>`).join('')}</tr></tfoot></table></div>
    <div class="cols" style="margin-top:14px"><div class="panel"><h2>Temperatur Ø je Jahr (°C)</h2>${diagramm({ n: L13.length, xLabel: i => String(L13[i]), fmt: v => fmtN(v, 1), serien: [{ name: 'Ø ' + refText(), v: L13.map(() => m(w => w.tMit)), cls: 'ref' }, { name: 'Temperatur Ø', v: L13.map(j => byJ[j].tage >= 360 ? byJ[j].tMit : null), cls: 'rot', punkte: true }] })}<p>Nur ganze Jahre.</p></div>
    <div class="panel"><h2>Regen je Jahr (mm)</h2>${diagramm({ n: L13.length, xLabel: i => String(L13[i]), serien: [{ name: 'Regen', v: L13.map(j => byJ[j].regen), art: 'saeule', cls: 'a' }, { name: 'Ø ' + refText(), v: L13.map(() => m(w => w.regen)), cls: 'ref' }] })}<p>Laufendes und erstes Jahr nur teilweise.</p></div></div>` };
}

/* ---------- Verlauf: Regensumme seit 1. Januar und Saisonvergleich ---------- */
function verlaufDaten() {
  const T = Calc.T(), c = Store.cfg(), RJ = refJahre(c, T).filter(j => jahreListe(T).includes(j));
  if (App.f.modus === 'regen') {
    const R = j => regenKumuliert(T, j), B = band(RJ.map(R));
    return { T, c, n: 366, xLabel: i => { const d = achsenDatum(i); return d.endsWith('-01') ? MON[+d.slice(5, 7) - 1] : ''; }, xTip: i => fmtKurz(achsenDatum(i)), reihe: R, B, u: 'mm', d: 0, titel: 'Regensumme seit 1. Januar (mm)' };
  }
  const f = App.f.sFeld, n = +App.f.sTage || 61, st = App.f.sStart || '09-01', R = j => saison(T, j, f, st, n), B = band(RJ.map(R)), F = FELDER[FI[f]];
  return { T, c, n, xLabel: i => { const d = tagPlus(`2024-${st}`, i); return d.endsWith('-01') || d.endsWith('-15') ? fmtKurz(d) : ''; }, xTip: i => fmtKurz(tagPlus(`2024-${st}`, i)), reihe: R, B, u: F.u, d: F.d, titel: `${F.n} ab ${fmtKurz('2024-' + st)} (${F.u})` };
}
function viewVerlauf() {
  const T = Calc.T(); if (!T.tage.length) return { tb: '<h1>Verlauf</h1>', html: leer() };
  const J = jahreListe(T); if (!App.f.a || !J.includes(+App.f.a)) App.f.a = J[J.length - 1];
  const V = verlaufDaten(), a = +App.f.a, b = +App.f.b, A = V.reihe(a), fmt = v => fmtN(v, V.d), regen = App.f.modus === 'regen';
  const S = [{ name: `Spannweite ${refText()}`, art: 'band', v: V.B.min, v2: V.B.max, cls: 'ref' }, { name: `Ø ${refText()}`, v: V.B.mit, cls: 'ref' }, b ? { name: String(b), v: V.reihe(b), cls: 'b' } : null, { name: String(a), v: A, cls: 'a' }];
  const tb = `<h1>Verlauf</h1><span class="seg"><button class="${regen ? 'on' : ''}" data-act="modus" data-v="regen">Regensumme</button><button class="${regen ? '' : 'on'}" data-act="modus" data-v="saison">Saisonvergleich</button></span>`;
  const wahl = `<div class="filters">${regen ? '' : `${sel('sFeld', FELDER.map(f => [f.k, f.n]), App.f.sFeld, 'Messgrösse')}<span class="lbl">ab</span><input class="input" type="date" data-in="sStart" value="${esc((a || 2024) + '-' + App.f.sStart)}" aria-label="Start (Tag und Monat)">${sel('sTage', [[31, '31 Tage'], [61, '61 Tage'], [92, '92 Tage'], [122, '122 Tage'], [183, '183 Tage']], App.f.sTage, 'Dauer')}`}
    <span class="lbl">Jahr A</span>${jahrWahl('a', 'Jahr A')}<span class="lbl">Jahr B</span>${jahrWahl('b', 'Jahr B', true)}${regen ? '<button class="btn" data-act="bild">🖼 Bild für Social Media</button>' : ''}</div>`;
  let info = '';
  if (regen) {
    let li = A.length - 1; while (li >= 0 && A[li] == null) li--;
    if (li >= 0) {
      const rr = regenRang(T, a, li + 1, J.filter(x => x >= V.c.refVon || x === a)), ts = trockenstesSeit(T, a, J.filter(x => x >= V.c.refVon)), m = V.B.mit[li];
      info = `<div class="kpis">${kpi(`Regen bis ${fmtKurz(achsenDatum(li))}`, fmtN(A[li]) + ' mm', m ? `${fmtN(A[li] / m * 100)} % des Ø (${fmtN(m)} mm)` : '', 'blau')}${kpi('Rang', rr.rang ? `${rr.rang}. von ${rr.von}` : '', '1 = trockenstes Jahr bis zu diesem Tag', 'blau')}${kpi('Trockenstes Jahr', ts.tage ? `seit ${ts.tage} Tagen` : 'nein', ts.tage ? `ununterbrochen seit ${fmtKurz(ts.seit)}` : `trockener: ${esc(rr.liste.filter(x => x.v < A[li]).map(x => x.j).join(', '))}`, 'braun')}</div>`;
    }
  }
  return { tb, html: `${wahl}${info}<div class="panel"><h2>${esc(V.titel)}</h2>${diagramm({ n: V.n, h: 340, xLabel: V.xLabel, xTip: V.xTip, fmt, serien: S })}</div>` };
}
async function bildDlg() {
  const T = Calc.T(), a = +App.f.a, V = verlaufDaten(), A = V.reihe(a), c = Store.cfg(), J = jahreListe(T).filter(x => x >= c.refVon);
  let li = A.length - 1; while (li >= 0 && A[li] == null) li--; if (li < 0) return;
  const m = V.B.mit[li], rr = regenRang(T, a, li + 1, J.includes(a) ? J : [...J, a]), ts = trockenstesSeit(T, a, J), d = achsenDatum(li), dText = `${+d.slice(8)}. ${MONLANG[+d.slice(5, 7) - 1]}`;
  const vorschlag = ts.tage ? `${a}: seit ${ts.tage} Tagen das trockenste Jahr` : rr.rang ? `Regen ${a}: Rang ${rr.rang} von ${rr.von}` : `Regen ${a}`;
  openDlg('Bild für Social Media', `<p class="muted">Regenverlauf ${a} im Vergleich zum Mittel und zur Spannweite ${refText()}. Den Titel kann man anpassen (Zeilenumbruch mit |).</p>
    <label class="fld"><span>Titel</span><input class="input" name="titel" value="${esc(vorschlag.length > 26 ? vorschlag.replace(/^(.{10,26}) /, '$1|') : vorschlag)}"></label>
    <div class="two"><label class="fld"><span>Format</span><select class="input" name="format"><option value="1080x1350">Hochformat 4:5 (Instagram, Facebook)</option><option value="1080x1080">Quadratisch 1:1</option><option value="1080x1920">Story 9:16</option></select></label>
    <label class="fld"><span>Zeitraum markieren</span><select class="input" name="mark"><option value="">nein</option>${ts.tage ? `<option value="1" selected>seit ${fmtKurz(ts.seit)} trockenstes Jahr (${ts.tage} Tage)</option>` : ''}</select></label></div>
    <div id="bildVorschau" class="bildvor"></div>`,
  '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Schliessen</button><button type="button" class="btn" data-act="bildZeigen">Vorschau</button><button class="btn primary">⬇ PNG speichern</button>', { wide: true, onSubmit: async fd => { await bildMachen(fd, true); return false; } });
  App.bild = { a, A, V, li, m, dText, ts };
  await bildMachen(new FormData($('#dlgForm')), false);
}
async function bildMachen(fd, speichern) {
  const B = App.bild; if (!B) return;
  const [br, ho] = String(fd.get('format') || '1080x1350').split('x').map(Number), titel = String(fd.get('titel') || '').split('|').map(s => s.trim()).filter(Boolean).slice(0, 3);
  const svg = bildSvg({ breite: br, hoehe: ho, kopf: 'WETTERSTATION SCHÜPFEN · REGEN ' + B.a, titel: titel.length ? titel : ['Regen ' + B.a], gross: fmtN(B.A[B.li]) + ' mm', zeile1: `Regen bis ${B.dText}`, zeile2: B.m ? `${fmtN(B.A[B.li] / B.m * 100)} % des Mittels (${fmtN(B.m)} mm)` : '',
    n: 366, a: B.A, aName: String(B.a), mit: B.V.B.mit, min: B.V.B.min, max: B.V.B.max, refName: `Mittel ${refText()}`, fuss: 'Kumulierte Tagessummen ab 1. Januar · Wetterstation Schüpfen BE',
    markierung: fd.get('mark') && B.ts.tage ? { von: tageZw('2024-01-01', '2024-' + B.ts.seit.slice(5)), text: `${B.ts.tage} Tage trockenstes Jahr`, vonText: fmtKurz(B.ts.seit).replace(/\.$/, '') } : null });
  const v = $('#bildVorschau'); if (v) v.innerHTML = `<img alt="Vorschau" src="${URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))}">`;
  if (speichern) { try { download(`Regenverlauf_${B.a}_${br}x${ho}.png`, await svgZuPng(svg, br, ho), 'image/png'); } catch (e) { toast(e.message); } }
}

/* ---------- Tage (Tageswerte, Quellen, Korrekturen) ---------- */
const QK = { K: 'qk', W: 'qw', X: 'qx', M: '' };
function viewTage() {
  const T = Calc.T(), H = Calc.hinweise(), f = App.f, J = jahreListe(T);
  if (!f.tJahr || !J.includes(+f.tJahr)) { f.tJahr = T.letzter ? +T.letzter.slice(0, 4) : new Date().getFullYear(); f.tMon = T.letzter ? +T.letzter.slice(5, 7) : 1; }
  let L;
  if (f.tFilter === 'alle') { L = []; const a = `${f.tJahr}-${pad(f.tMon)}-01`; for (let t = a; t.slice(0, 7) === a.slice(0, 7); t = tagPlus(t, 1)) if (T.w.has(t) || (t >= T.erster && t <= T.letzter)) L.push(t); }
  else if (f.tFilter === 'hinweis') L = [...H.keys()].filter(t => !(Store.get('korrekturen', t)?.ok));
  else if (f.tFilter === 'korr') L = Store.all('korrekturen').map(k => k.id);
  else L = T.tage.filter(t => T.q.get(t).includes('W'));
  L = [...new Set(L)].sort().reverse().slice(0, 1000);
  const tb = `<h1>Tage</h1><span class="seg">${[['alle', 'Monat'], ['hinweis', 'Prüfhinweise'], ['korr', 'Korrigiert'], ['wl', 'WeatherLink']].map(([k, l]) => `<button class="${f.tFilter === k ? 'on' : ''}" data-act="tfilter" data-v="${k}">${l}</button>`).join('')}</span><button class="btn" data-act="korrNeu">＋ Tag korrigieren</button>`;
  const nav = f.tFilter === 'alle' ? `<div class="filters"><button class="btn small" data-act="mon" data-v="-1" aria-label="Monat zurück">‹</button>${sel('tMon', MONLANG.map((m, i) => [i + 1, m]), f.tMon, 'Monat')}${sel('tJahr', [...J].reverse().map(j => [j, j]), f.tJahr, 'Jahr')}<button class="btn small" data-act="mon" data-v="1" aria-label="Monat vor">›</button></div>` : '';
  const zelle = (t, i) => { const r = T.w.get(t), q = T.q.get(t); return `<td class="n ${r ? QK[q[i]] || '' : ''}">${r ? fmtN(r[i], FELDER[i].d) : ''}</td>`; };
  return { tb, html: `${nav}<p class="erkl">Zeile anklicken = Werte prüfen und korrigieren. <span class="qk">Orange</span> = Korrektur · <span class="qw">Blau</span> = WeatherLink (Lücke in Meteoplug) · <span class="qx">Grau</span> = aus der Excel-Mappe.</p>
    ${L.length ? `<div class="dscroll"><table class="dtab tage"><thead><tr><th>Datum</th>${FELDER.map(x => `<th class="n">${esc(x.n)}<div class="nr">${esc(x.u)}</div></th>`).join('')}<th>Prüfhinweis</th></tr></thead>
    <tbody>${L.map(t => `<tr class="click${H.has(t) ? ' hw' : ''}" data-act="korr" data-id="${t}"><td class="nowrap">${fmtDate(t)}</td>${FELDER.map((x, i) => zelle(t, i)).join('')}<td class="hwt">${esc((H.get(t) || []).join(', '))}${Store.get('korrekturen', t)?.bem ? `<div class="nr">${esc(Store.get('korrekturen', t).bem)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Keine Tage für diese Auswahl.</p>'}` };
}
function korrDlg(tag) {
  if (!tag) return;
  const T = Calc.T(), D = Quellen.daten || {}, mp = (D.mp || {})[tag], wl = (D.wl || {})[tag], x = ((Quellen.imp || {}).mp || {})[tag], k = Store.get('korrekturen', tag) || {}, kw = k.w || {}, r = T.w.get(tag), q = T.q.get(tag) || '';
  const H = hinweise(T, tag, Store.cfg(), Calc.letzterImport());
  openDlg(`Tag ${fmtDate(tag)}`, `${H.length ? `<div class="box warn">${esc(H.join(' · '))}</div>` : ''}
    <p class="muted">Eine Korrektur ersetzt den Wert aus Meteoplug dauerhaft (auch nach jedem neuen Import). Zahl = Ersatzwert · «-» = Messwert ungültig · leer = Wert der Quelle.</p>
    <div class="tw"><table class="dtab korr"><thead><tr><th>Messgrösse</th><th class="n">Meteoplug</th>${x ? '<th class="n">Excel</th>' : ''}<th class="n">WeatherLink${wl ? (wl.voll ? '' : ' (unvollst.)') : ''}</th><th>Korrektur</th><th class="n">Ergebnis</th></tr></thead><tbody>
    ${FELDER.map((f, i) => `<tr><td>${esc(f.n)} <span class="nr">${esc(f.u)}</span></td><td class="n">${mp ? fmtN(mp[i], f.d) : ''}</td>${x ? `<td class="n">${fmtN(x[i], f.d)}</td>` : ''}<td class="n">${wl ? fmtN(wl.w[i], f.d) : ''}</td>
      <td><input class="input" name="k_${f.k}" inputmode="decimal" value="${esc(f.k in kw ? (kw[f.k] === '-' ? '-' : String(kw[f.k])) : '')}" placeholder="${esc(mp ? fmtN(mp[i], f.d) : '')}" style="width:110px"></td><td class="n ${QK[q[i]] || ''}">${r ? fmtN(r[i], f.d) : ''}</td></tr>`).join('')}</tbody></table></div>
    <label class="fld" style="margin-top:12px"><span>Bemerkung</span><input class="input" name="bem" value="${esc(k.bem || '')}" placeholder="z. B. Regenmesser verstopft, Werte von MeteoSchweiz Bern"></label>
    ${H.length ? `<label class="tog"><input type="checkbox" name="ok" ${k.ok ? 'checked' : ''}> Geprüft – Prüfhinweis ausblenden</label>` : ''}`,
  `${k.id ? '<button type="button" class="btn danger" data-act="korrDel" data-id="' + tag + '">Korrektur aufheben</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Speichern</button>`, { wide: true, onSubmit: async fd => {
    const w = {}; let falsch = '';
    for (const f of FELDER) { const s = String(fd.get('k_' + f.k) || '').trim(); if (!s) continue; if (s === '-') { w[f.k] = '-'; continue; } const v = num(s); if (v == null) { falsch = `${f.n}: «${s}»`; break; } w[f.k] = v; }
    if (falsch) { await meldung(`Keine gültige Zahl – ${falsch}. Zahl, «-» (ungültig) oder leer.`); return false; }
    const bem = String(fd.get('bem') || '').trim(), ok = fd.get('ok') === 'on';
    if (!Object.keys(w).length && !bem && !ok) { if (k.id) Store.remove('korrekturen', tag); return; }
    Store.put('korrekturen', { id: tag, w, bem, ok });
    toast(Object.keys(w).length ? `${Object.keys(w).length} Werte korrigiert` : 'Gespeichert', 2500);
  } });
}

/* ---------- Spritzwetter (10-Minuten-Werte) ---------- */
function viewSpritzen() {
  const c = Store.cfg(), tag = App.f.spTag || heuteIso(), mon = tag.slice(0, 7), iv = Quellen.iv[mon];
  if (!iv && !App.ivLaedt) { App.ivLaedt = true; Quellen.monat(mon).then(() => { App.ivLaedt = false; if (App.view === 'spritzen') App.render(); }); }
  const tb = `<h1>Spritzwetter</h1><button class="btn small" data-act="tag" data-v="-1" aria-label="Tag zurück">‹</button><input class="input" type="date" data-in="spTag" value="${tag}" style="width:auto" aria-label="Tag"><button class="btn small" data-act="tag" data-v="1" aria-label="Tag vor">›</button><button class="btn" data-act="tag" data-v="0">Heute</button><button class="btn" data-act="ivNeu">↻</button>`;
  const grenz = `Grenzen: Wind Ø höchstens ${fmtN(c.spWind)} km/h, Böen höchstens ${fmtN(c.spBoe)} km/h, Temperatur höchstens ${fmtN(c.spTmax)} °C (änderbar unter Mehr)`;
  if (!iv) return { tb, html: `<p class="erkl">${esc(grenz)}</p><p class="empty">${App.ivLaedt ? '<span class="spin"></span> Lädt …' : 'Für diesen Monat gibt es keine 10-Minuten-Werte. Sie kommen vom NAS-Dienst (jd-sync ab v81, IP der WeatherLink Live eintragen) und erst ab dem Tag, an dem er läuft.'}</p>` };
  const S = spritzTag(iv.iv, tag, c), L = App.f.spNacht ? S.L : S.L.filter(x => x.z >= '05:00' && x.z < '22:00');
  if (!S.L.length) return { tb, html: `<p class="erkl">${esc(grenz)}</p><p class="empty">Keine Werte für ${fmtDate(tag)}.</p>` };
  return { tb, html: `<p class="erkl">${esc(grenz)}. Werte direkt von der Station, je 10 Minuten.</p>
    <div class="kpis">${kpi('Gutes Spritzwetter', S.okMin ? `${Math.floor(S.okMin / 60)} h ${pad(S.okMin % 60)}` : 'keines', `an ${fmtDate(tag)}`, 'gruen')}${kpi('Längstes Zeitfenster', S.fenster.length ? (() => { const f = S.fenster.reduce((a, b) => b.min > a.min ? b : a); return `${f.von}–${f.bis}`; })() : '–', S.fenster.length ? `${S.fenster.length} Fenster` : '', 'gruen')}${kpi('Wind Ø max', fmtN(Math.max(...S.L.map(x => x.w ?? 0)), 1) + ' km/h', '', 'grau')}${kpi('Böen max', fmtN(Math.max(...S.L.map(x => x.b ?? 0)), 1) + ' km/h', '', 'grau')}${kpi('Regen', fmtN(S.L.reduce((s, x) => s + (x.r || 0), 0), 1) + ' mm', '', 'blau')}</div>
    ${S.fenster.length ? `<div class="panel"><h2>Zeitfenster</h2><div class="fenster">${S.fenster.map(f => `<span class="chip ok">${f.von}–${f.bis} (${[f.min >= 60 ? Math.floor(f.min / 60) + ' h' : '', f.min % 60 ? (f.min % 60) + ' min' : ''].filter(Boolean).join(' ')})</span>`).join(' ')}</div></div>` : ''}
    <div class="panel"><h2>Wind und Böen (km/h)</h2>${diagramm({ n: L.length, xLabel: i => L[i].z.endsWith(':00') && +L[i].z.slice(0, 2) % 2 === 0 ? L[i].z : '', xTip: i => `${L[i].z}${L[i].ok ? ' ✓' : ' – ' + L[i].grund}`, fmt: v => fmtN(v, 1), grenzen: [{ y: c.spWind, text: 'Wind ' + c.spWind }, { y: c.spBoe, text: 'Böen ' + c.spBoe }], serien: [{ name: 'Wind Ø', v: L.map(x => x.w), cls: 'a' }, { name: 'Böen', v: L.map(x => x.b), cls: 'b' }] })}
    ${diagramm({ n: L.length, h: 180, xLabel: i => L[i].z.endsWith(':00') && +L[i].z.slice(0, 2) % 2 === 0 ? L[i].z : '', fmt: v => fmtN(v, 1), grenzen: [{ y: c.spTmax, text: c.spTmax + ' °C' }], serien: [{ name: 'Temperatur °C', v: L.map(x => x.t), cls: 'rot' }, { name: 'Regen mm', v: L.map(x => x.r || null), art: 'saeule', cls: 'blau' }] })}</div>
    <div class="filters"><label class="tog"><input type="checkbox" data-in="spNacht" ${App.f.spNacht ? 'checked' : ''}> auch Nacht (22–5 Uhr)</label></div>
    <div class="dscroll"><table class="dtab"><thead><tr><th>Zeit</th><th class="n">Temp. °C</th><th class="n">Feuchte %</th><th class="n">Wind Ø</th><th class="n">Böen</th><th class="n">Regen mm</th><th>Spritzen</th></tr></thead>
    <tbody>${L.map(x => `<tr class="${x.ok ? 'spok' : ''}"><td>${x.z}</td><td class="n">${fmtN(x.t, 1)}</td><td class="n">${fmtN(x.h)}</td><td class="n">${fmtN(x.w, 1)}</td><td class="n">${fmtN(x.b, 1)}</td><td class="n">${x.r ? fmtN(x.r, 1) : ''}</td><td>${x.ok ? chip('gut', 'ok') : `<span class="muted small">${esc(x.grund)}</span>`}</td></tr>`).join('')}</tbody></table></div>` };
}

/* ---------- Quellen: Meteoplug ↔ WeatherLink ---------- */
function viewQuellen() {
  const s = Quellen.status(), mp = s.mp || {}, wl = s.wl || {}, D = Quellen.daten, von = App.f.qZeit ? tagPlus(heuteIso(), -App.f.qZeit) : null, V = vergleich(D, von);
  const zt = x => x ? new Date(x).toLocaleString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';
  const anz = D ? Object.keys(D.wl || {}).filter(t => D.wl[t].voll).length : 0, n = Math.max(0, ...V.map(v => v.n));
  const L = D ? Object.keys(D.wl || {}).filter(t => D.wl[t].voll && (D.mp || {})[t]).sort().reverse().slice(0, 30) : [], K = ['tMit', 'tMax', 'tMin', 'regen', 'windMit', 'windMax', 'sonne'];
  return { tb: `<h1>Quellen</h1>${sel('qZeit', [[30, 'letzte 30 Tage'], [90, 'letzte 90 Tage'], [365, 'letztes Jahr'], [0, 'alle Tage']], App.f.qZeit, 'Zeitraum')}<button class="btn" data-act="holen">↻ Meteoplug jetzt holen</button>`, html: `
    <div class="cols"><div class="panel"><h2>Meteoplug (Hauptquelle)</h2><p>Station → WeatherLink Live → weatherBox (Meteobridge) → Meteoplug. Die Tageswerte sind seit Dezember 2013 gleich gerechnet und darum über die Jahre vergleichbar.</p>
      <p>${mp.abruf ? `Letzter Abruf ${zt(mp.abruf)} ${mp.ok === false ? chip('Fehler', 'bad') + ' ' + esc(mp.fehler || '') : chip('ok', 'ok')}` : 'Noch kein Abruf durch den NAS-Dienst.'}</p>${mp.tage ? `<p>${fmtN(mp.tage)} Tage von ${fmtDate(mp.erster)} bis ${fmtDate(mp.letzter)}, letzter ganzer Tag ${fmtDate(mp.letzterVoll)}</p>` : ''}</div>
    <div class="panel"><h2>WeatherLink Live (direkt)</h2><p>Der NAS-Dienst fragt die Station jede Minute ab und rechnet daraus 10-Minuten-Werte (Spritzwetter) und eigene Tageswerte: Mittel aller Minutenwerte, Höchst-/Tiefstwerte der Minutenwerte, Regen aus dem Tageszähler.</p>
      <p>${wl.letzte ? `Letzter Wert ${zt(wl.letzte)} ${wl.ok === false ? chip('antwortet nicht', 'bad') + ' ' + esc(wl.fehler || '') : chip('ok', 'ok')}` : 'Noch keine Werte.'}</p><p>${anz} ganze Tage aufgezeichnet.${Store.cfg().wlErsatz ? ' Fehlt ein Wert bei Meteoplug, wird der Wert von WeatherLink genommen (blau markiert).' : ' Ersatzwerte sind ausgeschaltet.'}</p></div></div>
    <div class="panel"><h2>Vergleich je Messgrösse (WeatherLink − Meteoplug)</h2>${n ? `<p>Nur ganze Tage (mind. 90 % der Minutenwerte). Kleine, gleichbleibende Abweichungen kommen von der anderen Rechenart; grosse Ausreisser zeigen Messfehler oder Lücken.</p>
      <div class="tw"><table class="dtab"><thead><tr><th>Messgrösse</th><th class="n">Tage</th><th class="n">Ø Abweichung</th><th class="n">Ø Betrag</th><th class="n">Grösste</th><th>am</th></tr></thead><tbody>${V.map(v => { const f = FELDER[FI[v.k]]; return `<tr><td>${esc(f.n)} <span class="nr">${esc(f.u)}</span></td><td class="n">${v.n || ''}</td><td class="n">${v.n ? fmtD(v.mit, f.d + 1) : ''}</td><td class="n">${v.n ? fmtN(v.abs, f.d + 1) : ''}</td><td class="n">${v.n ? fmtD(v.max, f.d) : ''}</td><td>${v.n ? `<button class="link" data-act="korr" data-id="${v.maxTag}">${fmtDate(v.maxTag)}</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<p class="empty">Noch keine Tage mit Werten aus beiden Quellen. Sobald der NAS-Dienst ein paar ganze Tage aufgezeichnet hat, steht hier der Vergleich.</p>'}</div>
    ${L.length ? `<div class="panel"><h2>Letzte Tage im Vergleich</h2><div class="tw"><table class="dtab"><thead><tr><th>Datum</th>${K.map(k => `<th class="n" colspan="2">${esc(FELDER[FI[k]].n)}</th>`).join('')}</tr><tr><th></th>${K.map(() => '<th class="n">MP</th><th class="n">WL</th>').join('')}</tr></thead>
      <tbody>${L.map(t => `<tr class="click" data-act="korr" data-id="${t}"><td>${fmtDate(t)}</td>${K.map(k => { const i = FI[k], a = D.mp[t][i], b = D.wl[t].w[i], gross = a != null && b != null && Math.abs(a - b) > ({ regen: 1, windMax: 8, sonne: 15 }[k] || 1); return `<td class="n">${fmtN(a, FELDER[i].d)}</td><td class="n ${gross ? 'abw' : ''}">${fmtN(b, FELDER[i].d)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}` };
}

/* ---------- Mehr ---------- */
function viewMehr() {
  const c = Store.cfg(), T = Calc.T(), user = ls('wx_user'), I = (f, l, v, h = '') => `<label class="fld"><span>${l}</span><input class="input" inputmode="decimal" data-in="cfg" data-f="${f}" value="${esc(v)}">${h ? `<div class="hint">${h}</div>` : ''}</label>`;
  const conn = Auth.hasSession() ? `<p>Verbunden${user ? ' als <b>' + esc(user) + '</b>' : ''}. Eigene Daten: Dropbox › Apps › (Dropbox-App) › <b>${esc(Drive.path().slice(1))}</b>; Messwerte aus ${P_DATEN.slice(1)}, ${P_IV.slice(1)} und ${P_IMPORT.slice(1)}.</p><div class="btns"><button class="btn" data-act="sync">Jetzt synchronisieren</button><button class="btn danger" data-act="logout">Abmelden</button></div>`
    : '<p>Noch nicht angemeldet. Ist auf diesem Gerät schon ein anderes IM-Programm mit der Dropbox verbunden, wird diese Anmeldung übernommen.</p><div class="btns"><button class="btn primary" data-act="login">Mit Dropbox anmelden</button></div>';
  const imp = Quellen.imp, ik = imp ? Object.keys(imp.mp || {}).sort() : [];
  return { tb: '<h1>Mehr</h1>', html: `<div class="cols"><div>
    <div class="panel"><h2>Referenzperiode (Ø-Werte)</h2><div class="two">${I('refVon', 'Von Jahr', c.refVon)}${I('refBis', 'Bis Jahr (leer = letztes ganzes Jahr)', c.refBis || '', `jetzt ${refBis(c, T) || ''}`)}</div></div>
    <div class="panel"><h2>Schwellenwerte</h2><div class="two">${I('trocken', 'Regenfreier Tag: höchstens mm', c.trocken)}${I('regentag', 'Regentag: mindestens mm', c.regentag)}${I('frost', 'Frosttag: Tiefst unter °C', c.frost)}${I('eis', 'Eistag: Höchst unter °C', c.eis)}${I('sommer', 'Sommertag: Höchst ab °C', c.sommer)}${I('hitze', 'Hitzetag: Höchst ab °C', c.hitze)}</div></div>
    <div class="panel"><h2>Spritzwetter</h2><div class="three">${I('spWind', 'Wind Ø höchstens km/h', c.spWind)}${I('spBoe', 'Böen höchstens km/h', c.spBoe)}${I('spTmax', 'Temperatur höchstens °C', c.spTmax)}</div><p>Zu wenig Wind ist kein Kriterium.</p></div>
    <div class="panel"><h2>Prüfhinweise (mögliche Messfehler)</h2><div class="two">${I('plSpanne', 'Tagesschwankung kleiner als °C', c.plSpanne)}${I('plTmax', 'Temperatur höher als °C', c.plTmax)}${I('plTmin', 'Temperatur tiefer als °C', c.plTmin)}${I('plRegen', 'Tagesregen mehr als mm', c.plRegen)}${I('plWind', 'Windspitze mehr als km/h', c.plWind)}</div>
      <label class="tog"><input type="checkbox" data-in="wlErsatz" ${c.wlErsatz ? 'checked' : ''}> Fehlende Meteoplug-Werte mit WeatherLink füllen (blau markiert)</label></div>
  </div><div>
    <div class="panel"><h2>Daten</h2><p>${fmtN(T.tage.length)} Tage${T.erster ? ` von ${fmtDate(T.erster)} bis ${fmtDate(T.letzter)}` : ''} · ${Store.all('korrekturen').length} Korrekturen${Quellen.fehler ? ` · <span class="warn">${esc(Quellen.fehler)}</span>` : ''}</p>
      <div class="btns"><button class="btn" data-act="holen">↻ Meteoplug jetzt holen</button><button class="btn" data-act="excel">⬇ Tageswerte als Excel</button><button class="btn" data-act="backup">⬇ Datensicherung (.json)</button><label class="btn">Wiederherstellen…<input type="file" accept=".json" data-in="restore" hidden></label></div>
      ${(Auth.hasSession() && sichLoad(p => Drive.loadPath(p), () => { if (App.view === 'mehr' && !App.busy()) App.render(); }), sichHtml('IM-Wetter'))}</div>
    <div class="panel"><h2>Excel-Mappe übernehmen</h2><p>Tageswerte aus der früheren Mappe «Daten Wetterstation» (.xlsm) oder «Wetterstation Schüpfen Auswertung» (.xlsx), samt deren Korrekturliste. Sie gelten nur dort, wo Meteoplug keinen Wert hat (grau markiert).</p>
      ${ik.length ? `<p>Übernommen: ${fmtN(ik.length)} Tage von ${fmtDate(ik[0])} bis ${fmtDate(ik[ik.length - 1])} (${esc(imp.quelle || '')}).</p>` : ''}<div class="btns"><label class="btn primary">Excel-Mappe wählen…<input type="file" accept=".xlsx,.xlsm" data-in="excel" hidden></label></div></div>
    <div class="panel"><h2>Dropbox</h2>${conn}<p style="margin-top:12px">Für die Anmeldung direkt in diesem Programm muss diese Adresse in der Dropbox-App (App Console › Settings › Redirect URIs) eingetragen sein:</p><code class="mono">${esc(Auth.redirectUri())}</code></div>
    <div class="panel"><h2>Über</h2><p>IM-Wetter v${APP_VERSION} (${APP_STAND}): Wetterstation Schüpfen ab Dezember 2013. Tageswerte von Meteoplug, Minutenwerte direkt von der WeatherLink Live über den NAS-Dienst jd-sync.</p><div class="btns"><button class="btn" data-act="reload">App neu laden</button></div></div>
  </div></div>` };
}
async function excelUebernehmen(file) {
  App.laedt = true; toast('Excel-Mappe wird gelesen …', 3000);
  let r; try { r = await excelLesen(await file.arrayBuffer()); } catch (e) { App.laedt = false; await meldung('Nicht gelesen: ' + e.message); return; }
  App.laedt = false;
  const K = Object.keys(r.tage).sort(); if (!K.length) { await meldung('In dieser Mappe wurde kein Blatt mit Tageswerten (Kopfzeile Date, TempØ, TempMax …) gefunden.'); return; }
  const mp = (Quellen.daten || {}).mp || {}, ohne = K.filter(t => !mp[t]).length, neuK = r.korrekturen.filter(k => !Store.get('korrekturen', k.id));
  if (!await frage(`Blatt «${r.blatt}»: ${fmtN(K.length)} Tage von ${fmtDate(K[0])} bis ${fmtDate(K[K.length - 1])}${Quellen.daten ? `, davon ${fmtN(ohne)} ohne Meteoplug-Wert` : ''}.${r.korrekturen.length ? `\n${r.korrekturen.length} Korrekturen in der Mappe, ${neuK.length} davon neu.` : ''}\n\nÜbernehmen?`, { ok: 'Übernehmen' })) return;
  const d = { format: 'im-wetter-import', v: 1, stand: new Date().toISOString(), quelle: `${file.name}, Blatt ${r.blatt}`, mp: r.tage };
  Quellen.imp = d; await IDB.set('import', d); Calc.neu();
  if (neuK.length) Store.putMany('korrekturen', neuK, { silent: true });
  if (Auth.hasSession()) { try { await Drive.writeJson(P_IMPORT, d); ls('wx_rev_imp', null); } catch (e) { toast('Nur auf diesem Gerät gespeichert – Dropbox: ' + e.message, 7000); } }
  App.render(); toast(`${fmtN(K.length)} Tage übernommen`);
}
function excelBlaetter() {
  const T = Calc.T(), H = Calc.hinweise(), r = (v, k) => v == null ? '' : +Number(v).toFixed(k);
  return [
    { name: 'Tageswerte', rows: [['Datum', ...FELDER.map(f => `${f.n}${f.u ? ' ' + f.u : ''}`), 'Quellen (M Meteoplug, K Korrektur, W WeatherLink, X Excel)', 'Prüfhinweis'], ...T.tage.map(t => [fmtDate(t), ...T.w.get(t).map((v, i) => r(v, FELDER[i].d + 1)), T.q.get(t), (H.get(t) || []).join(', ')])] },
    { name: 'Korrekturen', rows: [['Datum', ...FELDER.map(f => f.n), 'Bemerkung', 'Geprüft'], ...Store.all('korrekturen').sort((a, b) => a.id.localeCompare(b.id)).map(k => [fmtDate(k.id), ...FELDER.map(f => k.w?.[f.k] ?? ''), k.bem || '', k.ok ? 'ja' : ''])] },
    { name: 'Jahre', rows: [['Jahr', 'Tage', 'Temp. Ø', 'Höchst', 'am', 'Tiefst', 'am', 'Regen mm', 'Regentage', 'Trockenperiode', 'Frost', 'Eis', 'Sommer', 'Hitze', 'Sonne Ø', 'Boden Ø'],
      ...jahreListe(T).map(j => { const w = jahresWerte(T, Store.cfg(), j); return [j, w.tage, r(w.tMit, 2), w.tMax.v, fmtDate(w.tMax.t), w.tMin.v, fmtDate(w.tMin.t), r(w.regen, 1), w.regentage, w.trocken.tage, w.frost, w.eis, w.sommer, w.hitze, r(w.sonne, 0), r(w.boden, 2)]; })] }
  ];
}
async function restore(file) {
  try {
    const d = JSON.parse(await file.text());
    if (!d || !COLL.some(c => Array.isArray(d[c]))) throw new Error('Keine Sicherung von IM-Wetter');
    if (!await frage(`Sicherung mit ${(d.korrekturen || []).length} Korrekturen einlesen? Sie wird mit den vorhandenen Daten zusammengeführt (neuere Änderung gewinnt).`, { ok: 'Einlesen' })) return;
    Store.data = mergeData(Store.data, d); Store.save(); Sync.schedule(); App.render(); toast('Sicherung eingelesen');
  } catch (e) { meldung('Nicht lesbar: ' + e.message); }
}

/* ================= Dialog ================= */
function openDlg(title, body, foot, { wide = false, onSubmit = null } = {}) {
  const d = $('#dlg'); d.classList.toggle('wide', wide);
  $('#dlgForm').innerHTML = `<div class="dh"><h2>${esc(title)}</h2><button type="button" class="x" data-act="dlgClose" aria-label="Schliessen">×</button></div><div class="db">${body}</div><div class="df">${foot}</div>`;
  $('#dlgForm').onsubmit = async ev => { ev.preventDefault(); if (!onSubmit || await onSubmit(new FormData($('#dlgForm'))) !== false) closeDlg(); };
  if (!d.open) d.showModal();
}
function closeDlg() { const d = $('#dlg'); if (d.open) d.close(); App.render(); }

/* ================= Ereignisse ================= */
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, id = b.dataset.id, v = b.dataset.v;
  switch (act) {
    case 'sync': Sync.run(); break;
    case 'login': Auth.login(); break;
    case 'logout': if (await frage('Von Dropbox abmelden? Das gilt für alle IM-Programme auf diesem Gerät.', { ok: 'Abmelden' })) Auth.logout(); break;
    case 'reload': location.reload(); break;
    case 'dlgClose': closeDlg(); break;
    case 'go': App.go(v); break;
    case 'modus': App.f.modus = v; App.saveUi(); App.render(); break;
    case 'tfilter': App.f.tFilter = v; App.saveUi(); if (App.view !== 'tage') App.go('tage'); else App.render(); break;
    case 'mon': { let m = +App.f.tMon + +v, j = +App.f.tJahr; if (m < 1) { m = 12; j--; } if (m > 12) { m = 1; j++; } App.f.tMon = m; App.f.tJahr = j; App.saveUi(); App.render(); break; }
    case 'korr': korrDlg(id); break;
    case 'rang': rangDlg(id, +v); break;
    case 'korrNeu': { const t = await neuerTag(); if (t) korrDlg(t); break; }
    case 'korrDel': if (await frage(`Korrektur vom ${fmtDate(id)} aufheben? Danach gilt wieder der Wert aus Meteoplug.`, { ok: 'Ja, aufheben', gefahr: true })) { Store.remove('korrekturen', id, { silent: true }); closeDlg(); } break;
    case 'tag': { const t = +v ? tagPlus(App.f.spTag || heuteIso(), +v) : heuteIso(); App.f.spTag = t; App.saveUi(); App.render(); break; }
    case 'ivNeu': { const mon = (App.f.spTag || heuteIso()).slice(0, 7); await Quellen.monat(mon, true); App.render(); break; }
    case 'holen':
      if (!Auth.hasSession()) { toast('Zuerst bei Dropbox anmelden'); break; }
      try { await Drive.writeJson(P_ANFRAGE, { von: 'IM-Wetter ' + APP_VERSION, at: new Date().toISOString() }); toast('Anfrage an den NAS-Dienst gesendet – neue Werte in etwa 2 bis 3 Minuten.'); setTimeout(() => Quellen.laden(), 180000); } catch (e) { toast('Dropbox: ' + e.message); }
      break;
    case 'bild': bildDlg(); break;
    case 'bildZeigen': bildMachen(new FormData($('#dlgForm')), false); break;
    case 'excel': download(`IM-Wetter_Tageswerte_${heuteIso()}.xlsx`, xlsxBlob(excelBlaetter())); break;
    case 'backup': download(`IM-Wetter-Sicherung_${heuteIso()}.json`, JSON.stringify(Store.data), 'application/json'); break;
  }
});
function neuerTag() {
  return new Promise(ok => {
    openDlg('Tag korrigieren', `<label class="fld"><span>Datum</span><input class="input" type="date" name="tag" value="${tagPlus(heuteIso(), -1)}" required></label><p class="muted">Auch Tage ohne Messwerte lassen sich so ergänzen (z. B. der 23.05.2014).</p>`,
      '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Weiter</button>', { onSubmit: async fd => { const t = String(fd.get('tag') || ''); setTimeout(() => ok(/^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null), 0); } });
  });
}
document.addEventListener('change', async ev => {
  const t = ev.target;
  switch (t.dataset?.in) {
    case 'f': App.f[t.dataset.k] = /^\d+$/.test(t.value) ? +t.value : t.value; App.saveUi(); App.render(); break;
    case 'sStart': if (/^\d{4}-\d{2}-\d{2}$/.test(t.value)) { App.f.sStart = t.value.slice(5); App.saveUi(); App.render(); } break;
    case 'spTag': if (t.value) { App.f.spTag = t.value; App.saveUi(); App.render(); } break;
    case 'spNacht': App.f.spNacht = t.checked; App.saveUi(); App.render(); break;
    case 'wlErsatz': Store.setCfg({ wlErsatz: t.checked }); App.render(); break;
    case 'cfg': {
      const f = t.dataset.f, leerOk = f === 'refBis', v = t.value.trim() === '' && leerOk ? 0 : num(t.value);
      if (v == null || ((f === 'refVon' || (f === 'refBis' && v)) && (v < 2000 || v > 2100))) { toast('Das ist keine gültige Zahl'); App.render(); break; }
      Store.setCfg({ [f]: v }); toast('Gespeichert', 2000); break;
    }
    case 'excel': { const f = t.files[0]; t.value = ''; if (f) excelUebernehmen(f); break; }
    case 'restore': { const f = t.files[0]; t.value = ''; if (f) restore(f); break; }
  }
});
// Werte beim Darüberfahren (Diagramme)
const tipZeigen = ev => {
  const e = ev.target.closest?.('[data-tip]'), d = $('#tip'); if (!e) { d.hidden = true; return; }
  if (d.parentElement !== ($('dialog[open]') || document.body)) ($('dialog[open]') || document.body).append(d);
  d.textContent = e.dataset.tip; d.hidden = false;
  d.style.left = Math.min(ev.clientX + 14, innerWidth - d.offsetWidth - 8) + 'px'; d.style.top = Math.max(8, ev.clientY - d.offsetHeight - 12) + 'px';
};
document.addEventListener('pointermove', tipZeigen); document.addEventListener('pointerdown', tipZeigen);
$('#tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-view]'); if (b) App.go(b.dataset.view); });
window.addEventListener('online', () => Sync.run());
window.addEventListener('offline', () => Sync.setState('offline'));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Sync.run(); });
window.addEventListener('storage', ev => { if (ev.key === 'wx_data') { Store.load(); if (!App.busy()) App.render(); } });

/* ================= Ansichtszoom wie IM-Verwaltung: nur die Daten (--vz), nie das ganze Fenster ================= */
const Zoom = {
  def() { return innerWidth >= 700 ? 1.15 : 1; },
  get() { const z = parseFloat(ls('wx_vz')); return z >= 0.5 && z <= 2.5 ? z : this.def(); },
  set(z) { z = Math.round(Math.min(2.5, Math.max(0.5, z)) * 100) / 100; ls('wx_vz', Math.abs(z - this.def()) < 0.001 ? null : String(z)); this.apply(); },
  by(f) { this.set(this.get() * f); },
  apply() {
    const r = document.documentElement, z = this.get();
    r.style.setProperty('--vz', z); r.style.setProperty('--appH', innerHeight + 'px');
    r.style.setProperty('--toph', $('.top').offsetHeight + 'px'); $('#zoomTxt').textContent = Math.round(z * 100) + ' %';
  }
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'zoomIn') Zoom.by(1.15); else if (b.dataset.act === 'zoomOut') Zoom.by(1 / 1.15); else if (b.dataset.act === 'zoomReset') Zoom.set(Zoom.def()); });
window.addEventListener('resize', () => Zoom.apply());
document.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); if (e.target.closest?.('dialog')) return; Zoom.by(Math.exp(-e.deltaY / 500)); }, { passive: false });
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || $('dialog[open]')) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); Zoom.by(1.15); }
  else if (e.key === '-') { e.preventDefault(); Zoom.by(1 / 1.15); }
  else if (e.key === '0') { e.preventDefault(); Zoom.set(Zoom.def()); }
});

/* ================= Start ================= */
(async function boot() {
  $('#appVer').textContent = 'v' + APP_VERSION; Zoom.apply();
  const tk = lsJson('wx_tok'); if (tk && tk.access === 'nas' && !IM_NAS.aktiv) ls('wx_tok', null); // Ersatz-Anmeldung aus dem Notbetrieb nicht weiterverwenden
  Store.load(); App.init();
  try { await Auth.handleRedirect(); } catch (e) { toast('Anmeldung fehlgeschlagen: ' + e.message, 6000); }
  App.render(); Sync.setState(); Sync.run();
  Quellen.start().then(() => Quellen.laden());
  setInterval(() => { if (document.visibilityState === 'visible') { Sync.run(); if (App.view === 'spritzen' && (App.f.spTag || heuteIso()) === heuteIso()) Quellen.monat(heuteIso().slice(0, 7)).then(() => { if (App.view === 'spritzen' && !App.busy()) App.render(); }); } }, 5 * 60 * 1000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
