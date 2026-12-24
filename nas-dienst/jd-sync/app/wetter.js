/* jd-sync – Modul Wetterstation (seit v81, 24.12.2026) für das Programm IM-Wetter
   1) Meteoplug: holt die gespeicherte Tabelle (gleiche Adresse wie früher die Excel-Abfrage) stündlich → Tageswerte ab Dezember 2013.
      Meteoplug ist die Hauptquelle: die Reihe ist seit 2013 gleich gerechnet (Station → WeatherLink Live → weatherBox/Meteobridge → Meteoplug).
   2) WeatherLink Live direkt (lokale Schnittstelle /v1/current_conditions, jede Minute): Minutenwerte auf dem NAS (data/wetter/min/),
      daraus 10-Minuten-Werte (Spritzwetter) und eigene Tageswerte (Reserve und Vergleich mit Meteoplug).
   3) Überwachung: fehlen Tageswerte von Meteoplug oder antwortet die Station nicht → Meldung über Telegram (wie Sicherung).
   Dropbox (gleicher App-Ordner): /wetter-daten.json (nur dieser Dienst schreibt), /wetter-intervall/JJJJ-MM.json, Anfrage /wetter-anfrage.json.
   Keine Zugangsdaten im Repository: Meteoplug-Adresse und Stations-IP stehen nur in data/config.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Reihenfolge = Meteoplug-Tabelle = IM-Wetter (FELDER in wetter/rechnen.js)
const MP_KOPF = ['TempØ', 'TempMax', 'TempMin', 'Feucht%', 'maxRegenrate', 'Regenmm', 'WindØ', 'WindMax', 'DruckhPa', 'minBlatttemperatur', 'Blattfeuchtigkeit', 'Bodentemperatur', 'Saugspannung', 'Sonneneinstrahlung'];
const STELLEN = [1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0];
const TZ = process.env.TZ || 'Europe/Zurich';

/* ---------- Meteoplug-Tabelle lesen (HTML-Tabelle oder Text mit Trennzeichen) ---------- */
const kopfNorm = s => String(s ?? '').toLowerCase().replace(/&#216;|&oslash;/gi, 'ø').replace(/&[a-z#0-9]+;/gi, '').replace(/[^a-z0-9ø%]/g, '');
const zellText = s => String(s).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').replace(/&#216;|&Oslash;/g, 'Ø').replace(/&deg;/gi, '°').replace(/&amp;/gi, '&').trim();
function datumLesen(s) {
  s = String(s || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); if (m) { const a = +m[1], b = +m[2], [mo, d] = a > 12 ? [b, a] : [a, b]; return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  return null;
}
const zahlLesen = s => { const t = String(s ?? '').trim().replace(/\s/g, ''); if (!/^-?\d+(?:[.,]\d+)?$/.test(t)) return null; return +t.replace(',', '.'); };
function meteoplugLesen(text) {
  let Z = [...String(text).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => [...m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => zellText(c[1])));
  if (!Z.some(r => r.some(x => kopfNorm(x) === 'tempmax'))) // keine HTML-Tabelle: Text mit ; Tab oder ,
    Z = String(text).replace(/<[^>]+>/g, '\n').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.split(l.includes(';') ? ';' : l.includes('\t') ? '\t' : ',').map(x => x.trim()));
  const hi = Z.findIndex(r => r.some(x => kopfNorm(x) === 'tempmax'));
  if (hi < 0) throw new Error('Meteoplug: Tabelle ohne Kopfzeile (TempMax) – ist die Adresse richtig?');
  const K = Z[hi].map(kopfNorm), dc = K.findIndex(k => k === 'date' || k === 'datum'), cols = MP_KOPF.map(h => K.indexOf(kopfNorm(h)));
  const tage = {};
  for (const r of Z.slice(hi + 1)) {
    const t = datumLesen(r[dc >= 0 ? dc : 0]); if (!t) continue;
    const w = cols.map(c => (c >= 0 ? zahlLesen(r[c]) : null));
    if (w.some(x => x != null)) tage[t] = w;
  }
  return { tage, spalten: cols.filter(c => c >= 0).length };
}

/* ---------- WeatherLink Live: aktueller Zustand → Minutenwert ----------
   Einheiten der Station: °F, mph, inHg; Regen in Kippungen (rain_size 1 = 0.01 in, 2 = 0.2 mm, 3 = 0.1 mm, 4 = 0.001 in).
   Minutenwert: [Zeit (s), Temp °C, Feuchte %, Wind km/h, Böe km/h (2 min), Regen heute mm, Regenrate mm/h, Druck hPa, Sonne W/m², Boden °C, Saugspannung cbar, Blatttemp. °C, Blattfeuchte] */
const S = { ts: 0, t: 1, h: 2, w: 3, b: 4, rd: 5, rr: 6, p: 7, s: 8, bo: 9, sa: 10, bt: 11, bf: 12 };
const fzuC = f => (f == null ? null : Math.round(((f - 32) * 5 / 9) * 100) / 100);
const mphKmh = v => (v == null ? null : Math.round(v * 1.609344 * 100) / 100);
const kipp = n => ({ 1: 0.254, 2: 0.2, 3: 0.1, 4: 0.0254 }[n] || 0.2);
function wllLesen(j, zuordnung = {}) {
  const C = (j && j.data && j.data.conditions) || [];
  if (!C.length) throw new Error('WeatherLink Live: keine Messwerte' + (j && j.error ? ' – ' + JSON.stringify(j.error).slice(0, 120) : ''));
  const iss = C.find(c => c.data_structure_type === 1 && c.temp != null) || C.find(c => c.data_structure_type === 1) || {};
  const ls = C.filter(c => c.data_structure_type === 2), bar = C.find(c => c.data_structure_type === 3) || {};
  const sensoren = {}; // Boden-/Blattsensoren mit Wert (für die Zuordnung auf der Statusseite)
  ls.forEach(c => Object.entries(c).forEach(([k, v]) => { if (/^(temp|moist_soil|wet_leaf)_\d$/.test(k) && v != null) sensoren[k] = k.startsWith('temp') ? fzuC(v) : v; }));
  const sens = k => (k && k in sensoren ? sensoren[k] : null), r = kipp(iss.rain_size);
  const ts = (j.data && j.data.ts) || Math.floor(Date.now() / 1000);
  return {
    probe: [ts, fzuC(iss.temp), iss.hum ?? null, mphKmh(iss.wind_speed_last), mphKmh(iss.wind_speed_hi_last_2_min), iss.rainfall_daily != null ? Math.round(iss.rainfall_daily * r * 100) / 100 : null,
      iss.rain_rate_last != null ? Math.round(iss.rain_rate_last * r * 10) / 10 : null, bar.bar_sea_level != null ? Math.round(bar.bar_sea_level * 33.8639 * 10) / 10 : null, iss.solar_rad ?? null,
      sens(zuordnung.boden), sens(zuordnung.saug), sens(zuordnung.blattT), sens(zuordnung.blattF)],
    sensoren
  };
}
const lokal = ts => { const d = new Date(ts * 1000); return { tag: d.toLocaleDateString('sv-SE', { timeZone: TZ }), zeit: d.toLocaleTimeString('de-CH', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }) }; };
const rund = (v, k) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** k) / 10 ** k);
const mit = L => { const v = L.filter(x => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const mx = L => { const v = L.filter(x => x != null && isFinite(x)); return v.length ? Math.max(...v) : null; };
const mn = L => { const v = L.filter(x => x != null && isFinite(x)); return v.length ? Math.min(...v) : null; };
// Regen aus dem Tageszähler der Station (springt um Mitternacht auf 0): Summe der Zunahmen, jeweils dem späteren Wert zugeordnet
function regenZunahmen(P) {
  let vor = 0; return P.map(p => { const v = p[S.rd]; if (v == null) return 0; const d = v >= vor ? v - vor : v; vor = v; return d; });
}
// Tageswerte aus den Minutenwerten eines Tages (Methode: Mittel aller Minutenwerte, Extreme der Minutenwerte)
function tagAgg(P, sek = 60) {
  P = [...P].sort((a, b) => a[S.ts] - b[S.ts]);
  const col = i => P.map(p => p[i]), Z = regenZunahmen(P);
  const w = [mit(col(S.t)), mx(col(S.t)), mn(col(S.t)), mit(col(S.h)), mx(col(S.rr)), Z.reduce((s, x) => s + x, 0), mit(col(S.w)), mx(col(S.b)), mit(col(S.p)), mn(col(S.bt)), mit(col(S.bf)), mit(col(S.bo)), mit(col(S.sa)), mit(col(S.s))].map((v, i) => rund(v, STELLEN[i]));
  return { w, n: P.length, voll: P.length >= 0.9 * 86400 / sek };
}
// 10-Minuten-Werte: { 'JJJJ-MM-TTThh:m0': [Temp, Feuchte, Wind Ø, Böe max, Regen mm] }
function ivAgg(P) {
  P = [...P].sort((a, b) => a[S.ts] - b[S.ts]);
  const Z = regenZunahmen(P), G = new Map();
  P.forEach((p, i) => { const l = lokal(p[S.ts]), k = `${l.tag}T${l.zeit.slice(0, 4)}0`; if (!G.has(k)) G.set(k, { P: [], r: 0 }); const g = G.get(k); g.P.push(p); g.r += Z[i]; });
  const out = {};
  for (const [k, g] of G) out[k] = [rund(mit(g.P.map(p => p[S.t])), 1), rund(mit(g.P.map(p => p[S.h])), 0), rund(mit(g.P.map(p => p[S.w])), 1), rund(mx(g.P.map(p => p[S.b])), 1), rund(g.r, 1)];
  return out;
}

/* ---------- Dienst ---------- */
function wetterDienst(X) {
  const { cfg, st, log, saveCfg, saveSt, dbxUpload, dbxDownload, dbxDelete, tgMelden, esc, DATA } = X;
  const C = () => Object.assign({ wxMpAktiv: true, wxMpUrl: '', wxMpMinuten: 60, wxWllAktiv: true, wxWllIp: '', wxWllSek: 60, wxBoden: 'temp_1', wxSaug: 'moist_soil_1', wxBlattT: '', wxBlattF: 'wet_leaf_1',
    wxDatei: '/wetter-daten.json', wxIvPfad: '/wetter-intervall', wxAnfrage: '/wetter-anfrage.json', wxMelden: true }, cfg());
  const DIR = path.join(DATA, 'wetter'), MIN = path.join(DIR, 'min');
  fs.mkdirSync(MIN, { recursive: true });
  const lies = (n, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8')); } catch { return d; } };
  const schreib = (n, v) => { fs.writeFileSync(path.join(DIR, n) + '.tmp', JSON.stringify(v)); fs.renameSync(path.join(DIR, n) + '.tmp', path.join(DIR, n)); };
  const D = Object.assign({ format: 'im-wetter-daten', v: 1, mp: {}, wl: {}, status: { mp: {}, wl: {} } }, lies('daten.json', {}));
  st.wx = st.wx || {};
  let heute = null, proben = [], dirty = false, ivDirty = new Set(), hashDbx = st.wx.hash || '', start = Date.now(), mpLauf = false;
  // Minutenwerte des laufenden Tages nach einem Neustart wieder laden
  const minDatei = tag => path.join(MIN, tag + '.jsonl');
  const ladeTag = tag => { try { return fs.readFileSync(minDatei(tag), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };
  { const t = lokal(Date.now() / 1000).tag; heute = t; proben = ladeTag(t); }
  // Tage, die während eines Unterbruchs (Neustart über Mitternacht) nicht abgeschlossen wurden
  setTimeout(() => { try { for (const f of fs.readdirSync(MIN).filter(n => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) { const tag = f.slice(0, 10); if (tag < heute && (!D.wl[tag] || D.wl[tag].laufend)) tagAbschliessen(tag, ladeTag(tag)); } } catch (e) { log('Wetter: ' + e.message); } }, 3000);

  function speichern() { D.stand = new Date().toISOString(); schreib('daten.json', D); dirty = true; }
  async function hochladen(force) {
    if (!st.dbx) return;
    if (dirty || force) {
      const text = JSON.stringify(D), h = crypto.createHash('sha1').update(JSON.stringify({ mp: D.mp, wl: D.wl, s: D.status })).digest('hex');
      if (h !== hashDbx || force) { await dbxUpload(C().wxDatei, text); hashDbx = h; st.wx.hash = h; st.wx.hoch = new Date().toISOString(); saveSt(); }
      dirty = false;
    }
    for (const mon of [...ivDirty]) {
      const iv = lies(`iv-${mon}.json`, {});
      await dbxUpload(`${C().wxIvPfad.replace(/\/+$/, '')}/${mon}.json`, JSON.stringify({ format: 'im-wetter-intervall', v: 1, felder: ['t', 'feuchte', 'wind', 'boe', 'regen'], monat: mon, iv }));
      ivDirty.delete(mon);
    }
  }
  function ivSpeichern(tag, P) {
    const mon = tag.slice(0, 7), iv = lies(`iv-${mon}.json`, {}); Object.assign(iv, ivAgg(P)); schreib(`iv-${mon}.json`, iv); ivDirty.add(mon);
  }
  function tagAbschliessen(tag, P) {
    if (!P.length) return;
    D.wl[tag] = tagAgg(P, +C().wxWllSek || 60); ivSpeichern(tag, P); speichern();
    log(`Wetter: WeatherLink-Tag ${tag} abgeschlossen (${P.length} Minutenwerte${D.wl[tag].voll ? '' : ', unvollständig'})`);
  }

  async function meteoplugHolen(grund) {
    const c = C(); if (!c.wxMpUrl || mpLauf) return;
    mpLauf = true; const s = D.status.mp = D.status.mp || {};
    try {
      const r = await fetch(c.wxMpUrl, { signal: AbortSignal.timeout(120000), headers: { 'User-Agent': 'jd-sync IM-Wetter' } });
      if (!r.ok) throw new Error('Meteoplug antwortet mit Status ' + r.status);
      const { tage, spalten } = meteoplugLesen(await r.text()), T = Object.keys(tage).sort();
      if (!T.length) throw new Error('Meteoplug: Tabelle ohne Tageswerte');
      let neu = 0, geaendert = 0;
      for (const t of T) { const a = D.mp[t]; if (!a) neu++; else if (JSON.stringify(a) !== JSON.stringify(tage[t])) geaendert++; D.mp[t] = tage[t]; }
      const hTag = lokal(Date.now() / 1000).tag, voll = T.filter(t => t < hTag && tage[t][0] != null);
      Object.assign(s, { abruf: new Date().toISOString(), ok: true, fehler: null, fehlerFolge: 0, tage: T.length, spalten, erster: T[0], letzter: T[T.length - 1], letzterVoll: voll[voll.length - 1] || null });
      if (neu || geaendert || grund !== 'stündlich') log(`Wetter: Meteoplug (${grund}) ${T.length} Tage ${T[0]} bis ${T[T.length - 1]}, ${neu} neu, ${geaendert} geändert`);
      speichern(); await hochladen();
    } catch (e) {
      Object.assign(s, { abruf: new Date().toISOString(), ok: false, fehler: e.message, fehlerFolge: (s.fehlerFolge || 0) + 1 }); speichern();
      log('Wetter: Meteoplug FEHLER: ' + e.message);
    } finally { mpLauf = false; }
  }

  async function stationAbfragen() {
    const c = C(); if (!c.wxWllAktiv || !c.wxWllIp) return;
    const s = D.status.wl = D.status.wl || {};
    try {
      const r = await fetch(`http://${c.wxWllIp}/v1/current_conditions`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error('Status ' + r.status);
      const { probe, sensoren } = wllLesen(await r.json(), { boden: c.wxBoden, saug: c.wxSaug, blattT: c.wxBlattT, blattF: c.wxBlattF });
      const l = lokal(probe[S.ts]);
      if (l.tag !== heute) { const alt = heute, P = proben.length ? proben : ladeTag(alt); tagAbschliessen(alt, P); heute = l.tag; proben = []; }
      if (proben.length && proben[proben.length - 1][S.ts] === probe[S.ts]) return; // Station hat seit der letzten Abfrage nichts Neues
      proben.push(probe); fs.appendFileSync(minDatei(l.tag), JSON.stringify(probe) + '\n');
      Object.assign(s, { letzte: new Date(probe[S.ts] * 1000).toISOString(), ok: true, fehler: null, ip: c.wxWllIp, probe, sensoren, heuteN: proben.length });
      if (+l.zeit.slice(3) % 10 === 0 || !D.wl[l.tag]) { D.wl[l.tag] = Object.assign(tagAgg(proben, +c.wxWllSek || 60), { voll: false, laufend: true }); ivSpeichern(l.tag, proben); speichern(); }
    } catch (e) {
      if (s.ok !== false) log(`Wetter: WeatherLink Live ${c.wxWllIp} nicht erreichbar – ${e.message}`);
      Object.assign(s, { ok: false, fehler: e.message, fehlerSeit: s.ok === false ? s.fehlerSeit : new Date().toISOString() });
    }
  }

  async function ueberwachen() {
    const c = C(); if (!c.wxMelden || Date.now() - start < 15 * 60000) return;
    const P = [], n = new Date(), hTag = lokal(n / 1000).tag, gestern = new Date(Date.parse(hTag + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), std = +lokal(n / 1000).zeit.slice(0, 2);
    const mp = D.status.mp || {}, wl = D.status.wl || {};
    if (c.wxMpAktiv && c.wxMpUrl) {
      if ((mp.fehlerFolge || 0) >= 3) P.push(`Meteoplug nicht abrufbar (${mp.fehlerFolge}× nacheinander): ${mp.fehler}`);
      else if (std >= 9 && mp.letzterVoll && mp.letzterVoll < gestern) P.push(`Meteoplug liefert seit ${mp.letzterVoll.split('-').reverse().join('.')} keine Tageswerte – weatherBox (Meteobridge) und Internet prüfen. WeatherLink füllt die Lücke markiert.`);
    }
    if (c.wxWllAktiv && c.wxWllIp && wl.ok === false && wl.fehlerSeit && n - Date.parse(wl.fehlerSeit) > 30 * 60000)
      P.push(`WeatherLink Live (${c.wxWllIp}) antwortet seit ${new Date(wl.fehlerSeit).toLocaleString('de-CH', { timeZone: TZ })} nicht: ${wl.fehler}`);
    await tgMelden('wetter', P, 'Wetterstation');
  }

  let letzteMp = 0, letzteAnfrage = 0, letzteUeb = 0, letzterUpload = 0;
  async function minute() {
    const c = C();
    if (c.wxMpAktiv && c.wxMpUrl && Date.now() - letzteMp > Math.max(15, +c.wxMpMinuten || 60) * 60000) { letzteMp = Date.now(); await meteoplugHolen('stündlich'); }
    if (st.dbx && Date.now() - letzteAnfrage > 2 * 60000) { // «Jetzt holen» aus IM-Wetter
      letzteAnfrage = Date.now();
      try { if ((await dbxDownload(c.wxAnfrage)) != null) { await dbxDelete(c.wxAnfrage); letzteMp = Date.now(); await meteoplugHolen('Anfrage aus IM-Wetter'); await hochladen(true); } } catch (e) { log('Wetter: Anfrage – ' + e.message); }
    }
    if (Date.now() - letzterUpload > 30 * 60000) { letzterUpload = Date.now(); try { await hochladen(); } catch (e) { log('Wetter: Hochladen – ' + e.message); } }
    if (Date.now() - letzteUeb > 10 * 60000) { letzteUeb = Date.now(); await ueberwachen(); }
  }
  let wllTimer = null;
  const wllStarten = () => { clearInterval(wllTimer); wllTimer = setInterval(() => stationAbfragen().catch(() => { }), Math.max(10, +C().wxWllSek || 60) * 1000); };
  wllStarten(); setTimeout(() => stationAbfragen().catch(() => { }), 5000);
  setInterval(() => minute().catch(e => log('Wetter: ' + e.message)), 60000); setTimeout(() => minute().catch(() => { }), 20000);

  const zeitText = s => (s ? new Date(s).toLocaleString('de-CH', { timeZone: TZ }) : '–');
  const datText = s => (s ? s.split('-').reverse().join('.') : '–');
  function html() {
    const c = C(), mp = D.status.mp || {}, wl = D.status.wl || {}, p = wl.probe, sens = Object.keys(wl.sensoren || {});
    const ok = (b, t) => `<span class="${b ? 'ok' : 'no'}">${b ? '✓' : '○'} ${t}</span>`;
    const wahl = (n, v) => `<select name="${n}"><option value="">– keiner –</option>${[...new Set([...sens, v].filter(Boolean))].map(k => `<option ${k === v ? 'selected' : ''} value="${esc(k)}">${esc(k)}${k in (wl.sensoren || {}) ? ' (jetzt ' + esc(wl.sensoren[k]) + ')' : ''}</option>`).join('')}</select>`;
    const wlTage = Object.keys(D.wl).filter(t => D.wl[t].voll).length;
    return `<section><h2>Wetterstation (IM-Wetter)</h2><p><small>Tageswerte von Meteoplug (Hauptquelle, ab 2013) und direkt von der WeatherLink Live im Heimnetz (Minutenwerte → 10-Minuten-Werte für das Spritzwetter, eigene Tageswerte als Reserve und zum Vergleich). Dropbox: ${esc(c.wxDatei)}, ${esc(c.wxIvPfad)}/. Telegram meldet, wenn Meteoplug keine Tageswerte mehr liefert oder die Station nicht antwortet.</small></p>
<div class="row"><div>${ok(c.wxMpUrl && mp.ok, 'Meteoplug')}<br><small>${c.wxMpUrl ? `Abruf ${esc(zeitText(mp.abruf))} ${mp.ok === false ? `<span class="no">Fehler: ${esc(mp.fehler)}</span>` : ''}<br>${mp.tage ? `${mp.tage} Tage ${datText(mp.erster)} bis ${datText(mp.letzter)}, letzter ganzer Tag ${datText(mp.letzterVoll)}` : ''}` : 'Adresse noch nicht eingetragen'}</small></div>
<div>${ok(c.wxWllIp && wl.ok, 'WeatherLink Live')}<br><small>${c.wxWllIp ? `Letzter Wert ${esc(zeitText(wl.letzte))}${wl.ok === false ? ` <span class="no">${esc(wl.fehler)}</span>` : ''}<br>${p ? `${esc(p[1])} °C · ${esc(p[2])} % · Wind ${esc(p[3])} km/h · Böe ${esc(p[4])} km/h · Regen heute ${esc(p[5])} mm · ${esc(p[7])} hPa · Sonne ${esc(p[8])} W/m²` : ''}<br>${wlTage} ganze Tage aufgezeichnet` : 'Adresse noch nicht eingetragen'}</small></div></div>
<form method="post" action="/wetter"><div class="row"><div><label>Meteoplug-Adresse (aus der Excel-Abfrage: https://www.meteoplug.com/cgi-bin/meteochart.cgi?draw=…)</label><input name="wxMpUrl" value="${esc(c.wxMpUrl)}" placeholder="https://www.meteoplug.com/cgi-bin/meteochart.cgi?draw=…"></div>
<div><label>Meteoplug abrufen alle … Minuten</label><select name="wxMpMinuten">${[15, 30, 60, 120, 360].map(m => `<option ${+c.wxMpMinuten === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
<div class="row"><div><label>IP-Adresse der WeatherLink Live (feste Adresse im Router)</label><input name="wxWllIp" value="${esc(c.wxWllIp)}" placeholder="z.B. 192.168.1.104"></div><div><label>Station abfragen alle … Sekunden</label><select name="wxWllSek">${[30, 60, 120].map(m => `<option ${+c.wxWllSek === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
<div class="row"><div><label>Bodentemperatur = Sensor</label>${wahl('wxBoden', c.wxBoden)}</div><div><label>Saugspannung = Sensor</label>${wahl('wxSaug', c.wxSaug)}</div></div>
<div class="row"><div><label>Blatttemperatur = Sensor</label>${wahl('wxBlattT', c.wxBlattT)}</div><div><label>Blattfeuchte = Sensor</label>${wahl('wxBlattF', c.wxBlattF)}</div></div>
<div class="row"><div><label>Meteoplug abrufen</label><select name="wxMpAktiv"><option value="1" ${c.wxMpAktiv ? 'selected' : ''}>Ja</option><option value="0" ${c.wxMpAktiv ? '' : 'selected'}>Nein</option></select></div><div><label>Station direkt abfragen</label><select name="wxWllAktiv"><option value="1" ${c.wxWllAktiv ? 'selected' : ''}>Ja</option><option value="0" ${c.wxWllAktiv ? '' : 'selected'}>Nein</option></select></div><div><label>Telegram bei Ausfall</label><select name="wxMelden"><option value="1" ${c.wxMelden ? 'selected' : ''}>Ja</option><option value="0" ${c.wxMelden ? '' : 'selected'}>Nein</option></select></div></div>
<button>Speichern</button></form><form method="post" action="/wetter/jetzt"><button class="sec" ${st.dbx ? '' : 'disabled'}>Meteoplug jetzt holen</button></form></section>`;
  }
  async function route(req, res, u, body, send, page) {
    if (req.method === 'POST' && u.pathname === '/wetter') {
      const f = await body(req), c = cfg();
      const url = (f.get('wxMpUrl') || '').trim(), ip = (f.get('wxWllIp') || '').trim();
      if (url && !/^https:\/\/(www\.)?meteoplug\.com\//i.test(url)) return send(res, 200, page('Die Meteoplug-Adresse muss mit https://www.meteoplug.com/ beginnen.', true));
      if (ip && !/^[\w.-]+(:\d+)?$/.test(ip)) return send(res, 200, page('Ungültige IP-Adresse der Station.', true));
      c.wxMpUrl = url; c.wxWllIp = ip; ['wxBoden', 'wxSaug', 'wxBlattT', 'wxBlattF'].forEach(k => { c[k] = (f.get(k) || '').trim(); });
      c.wxMpMinuten = +f.get('wxMpMinuten') || 60; c.wxWllSek = +f.get('wxWllSek') || 60;
      ['wxMpAktiv', 'wxWllAktiv', 'wxMelden'].forEach(k => { c[k] = f.get(k) !== '0'; });
      saveCfg(); wllStarten(); letzteMp = 0;
      return send(res, 200, page('Wetterstation gespeichert.'));
    }
    if (req.method === 'POST' && u.pathname === '/wetter/jetzt') { letzteMp = Date.now(); meteoplugHolen('manuell').then(() => hochladen(true)).catch(e => log('Wetter: ' + e.message)); await new Promise(r => setTimeout(r, 1500)); return send(res, 200, page('Meteoplug wird geholt – Ergebnis siehe Wetterstation bzw. Protokoll.')); }
    return false;
  }
  return { html, route, status: () => ({ mp: D.status.mp, wl: Object.assign({}, D.status.wl, { probe: undefined }) }) };
}

module.exports = { wetterDienst, meteoplugLesen, wllLesen, tagAgg, ivAgg, datumLesen, MP_KOPF };
