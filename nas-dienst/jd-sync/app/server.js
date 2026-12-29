/* jd-sync – Abgleich MyJohnDeere → IM-Verwaltung
   Läuft als Container auf dem NAS. Liest Mandanten (Clients), Betriebe (Farms) und Felder mit Fläche (Kunden = Mandanten oder Betriebe, automatisch erkannt)
   aus dem John Deere Operations Center und schreibt sie als «jd-sync.json» in den Dropbox-App-Ordner der IM-Verwaltung.
   Zusätzlich (unabhängig davon) die Arbeitsgänge (Field Operations) mit Messwerten als «jd-arbeiten.json» –
   für das Modul Bericht in der IM-Verwaltung.
   Dazu: Sicherungsplan für alle IM-Programme (IM-Verwaltung, IM-Vermietung, IM-Faktura, IM-Applikationskarten, IM-Feldbereinigung,
   Eingang IM-Faktura, MyJohnDeere-Daten) täglich auf NAS und Dropbox, wöchentliche Excel-Exporte und Prüfung der Datenbeziehungen.
   Keine externen Abhängigkeiten (Node 18+). */
'use strict';
const VERSION = '82', STAND = '29.12.2026'; // v82: Datensicherung neu auch für IM-Flugplan (Dropbox /flugplan.json – geplante Flugrouten) · v81: Wetterstation für das neue Programm IM-Wetter (wetter.js) – Tageswerte von Meteoplug stündlich, Minutenwerte direkt von der WeatherLink Live (10-Minuten-Werte, eigene Tageswerte), Telegram bei Ausfall, Sicherung von /wetter.json und /wetter-daten.json · v80: Datensicherung neu auch für IM-Rindermast (Dropbox /mast.json – Zukauf, Wägungen, Schlachtungen) · v79: Datensicherung neu auch für IM-Teile (Dropbox /teile.json – Teilebestellungen und Abrechnungen, Jahressicherungen mind. 10 Jahre) · v78: Dropbox-Zugriffe (Herunterladen, Hochladen, Ordner lesen) bei Netzfehlern und 429/5xx bis 3× wiederholt (nach 15 s und 45 s), Zeitlimit 5 min, Fehlermeldung mit Ursache statt nur «fetch failed» (Sicherung IM-Verwaltung 16.12.2026) · v77: Sicherheit – Formulare nur von der eigenen Seite (Schutz gegen fremde Webseiten, CSRF), John-Deere-Rückleitung nur mit passendem state, Sperre 15 min nach 10 falschen Passwörtern, Warnung bei kurzem Passwort (< 16 Zeichen), Seite nicht in fremde Rahmen einbettbar, Node 24 · v76: Datensicherung neu auch für die Tablet-App IM-Vermessung (Dropbox /vermessung.json – mit RTK aufgezeichnete Linien und Flächen) · v75: Listen mit Seitengrösse 100 statt 10 (?itemLimit=100, Empfehlung John Deere für den Production-Antrag; bei Ablehnung ohne wiederholt, cfg.itemLimit = 0 schaltet ab) · v74: Bedeckungs-/Ertragsberechnung mit wenig Speicher (dbf beim Entpacken spaltenweise gelesen, Shapefile-Index und Punkte in Typed Arrays, Export nur einmal entpackt) · v73: Absturz bei einer Bedeckungskarte erkannt (bedeckung-aktiv.json) – Arbeitsgang danach zuletzt, nach 2 Abstürzen übersprungen; Ertragskarten sofort gespeichert · v72: Ertrags-Kunden geändert → Felder ohne eTag ganz holen, archivierte Felder dieser Kunden mit, Speichern startet Abgleich · v71: Ertragskarten – Ernten der ausgewählten Kunden zuerst exportieren, Übersicht je Kunde und Jahr auf der Statusseite (gefunden, mit Ertragskarte, wartend, ohne Ertragsdaten, früheste Arbeit bei John Deere) · v70: Meldungen aufs Handy über Telegram (Sicherung, Datenprüfung, Abgleich 3× fehlgeschlagen, Aufträge an MyJohnDeere), alte Excel-Namen einmalig umbenannt statt dauernd mitgeprüft · v69: Sicherungsplan für alle IM-Programme (neu IM-Faktura mit Jahressicherungen 10 Jahre + Excel, IM-Applikationskarten, IM-Feldbereinigung, Eingang IM-Faktura, MyJohnDeere-Daten wöchentlich als ZIP), unveränderte Dateien nicht doppelt, neueste Sicherung bleibt immer, Warnung bei stark weniger Einträgen, Prüfung der Datenbeziehungen zwischen den Programmen, /Sicherungen/status.json für alle Programme · v68: Arbeitsgänge mit bedeckter Fläche, aber ohne virtuelle Feldgrenze werden einmal neu berechnet (cov.gz) · v67: Feld archivieren/wiederherstellen (v66, art feld-status) wieder entfernt – Felder werden nur angelegt, nie geändert; Feldgrenzen-Aufträge (grenze-status) auch aus IM-Feldbereinigung · v65: Ertragskarten nur für ausgewählte Kunden (cfg.ertragKunden), dafür Ernten ab cfg.ertragSeit (längere Historie, nur für Ertragskarten, nicht in jd-arbeiten.json) · v64: Felder anlegen (art feld), Grenzen aktiv/archiviert setzen (art grenze-status), Grenz-IDs in jd-sync/jd-feldgrenzen, Ertragskarten (Raster 5 m je Ernte → /jd-ertrag), nach Aufträgen nur Stammdaten abgleichen · v63: zweiter Versuch ohne Schlusspunkt nur bei Geometrie-Fehler (nicht bei doppeltem Grenznamen) · v62: Feldgrenzen als gültiges GeoJSON (geschlossene Ringe, Umlaufsinn nach RFC 7946, doppelte Punkte entfernt; Rückfall ohne Schlusspunkt) · v61: Hochladen aus IM-Applikationskarten (Applikationskarten → Files-API, Feldgrenzen → Boundaries), Schreibrechte ag3/files · v60: Programmname IM-Verwaltung (Excel-Sicherung IM-Verwaltung-Daten_…xlsx, alte Namen werden weiter aufgeräumt) · v59: Geometrie der Vermessungen als eigene Datei jd-feldgrenzen.json (für IM-Applikationskarten) · v58: eTags (nur Änderungen abholen) · v57: Sicherung und wöchentlicher Excel-Export auch für die IM-Vermietung · v53: Bedeckung ohne Überlappungen, virtuelle Feldgrenzen, neue Operations-Data-Export-API · v54: WGS84-Ellipsoid statt Kugel · v55: virtuelle Feldgrenze ohne Randzuschlag · v56: Lücken < 10 m² innerhalb der Grenze zählen als bearbeitet // gleiche Nummer wie die IM-Verwaltung (APP_VERSION)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const DATA = process.env.DATA_DIR || '/data';
const PORT = +(process.env.PORT || 8787);
const UI_PASSWORD = process.env.UI_PASSWORD || '';
// Endpunkte (für Tests überschreibbar)
const JD_WELLKNOWN = process.env.JD_WELLKNOWN || 'https://signin.johndeere.com/oauth2/aus78tnlaysMraFhC1t7/.well-known/oauth-authorization-server';
const DBX_AUTH = process.env.DBX_AUTH || 'https://www.dropbox.com/oauth2/authorize';
const DBX_API = process.env.DBX_API || 'https://api.dropboxapi.com';
const DBX_CONTENT = process.env.DBX_CONTENT || 'https://content.dropboxapi.com';
const ACCEPT = 'application/vnd.deere.axiom.v3+json';
const SCOPES = 'ag1 ag2 eq1 offline_access'; // ag2 = Arbeitsdaten (Field Operations), eq1 = Maschinenliste (Namen)
// v61: Schreibrechte für IM-Applikationskarten – ag3 = Feldgrenzen speichern, files = Dateien hochladen/Status lesen (abschaltbar: cfg.schreibrechte = false)
const scopes = () => SCOPES + (cfg.schreibrechte === false ? '' : ' ag3 files');
const SCOPES_OLD = 'ag1 offline_access';

/* ---------- Speicher ---------- */
const file = n => path.join(DATA, n);
const load = (n, def) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return def; } };
const save = (n, v) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(file(n) + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(file(n) + '.tmp', file(n)); };
const cfgFile = load('config.json', {});
let cfg = Object.assign({ syncMode: 'zeiten', syncZeiten: '05:00', syncIntervall: 3, syncVon: '06:00', syncBis: '20:00',
  sicherungAktiv: true, sicherungZeit: '00:00', sicherungNas: true, sicherungDbx: true, sicherungDbxPfad: '/Sicherungen', datenPfad: '/planung.json', behaltTage: 30, behaltMonate: 24, behaltJahre: 10, fkAktiv: true, fkDatenPfad: '/faktura.json', fkDbxPfad: '/Sicherungen/Faktura', akAktiv: true, fbAktiv: true, vsAktiv: true, jdBackupAktiv: true, jdBackupWochen: 8, tgAktiv: true, tgToken: '', tgChat: '',
  excelAktiv: true, excelTag: 1, excelPfad: '/Sicherungen/Excel', excelBehalt: 26,
  vmAktiv: true, vmDatenPfad: '/vermietung.json', vmDbxPfad: '/Sicherungen/Vermietung', apiBase: 'https://partnerapi.deere.com/platform', redirectUri: 'http://localhost:9090/callback', syncHour: 5, pollMinutes: 5, clientId: '', clientSecret: '', dbxAppKey: '', orgId: '', orgName: '', kundenEbene: 'auto', syncPath: '/jd-sync.json', requestPath: '/jd-sync-request.json', arbeitenAktiv: true, arbeitenSeit: (new Date().getFullYear() - 1) + '-01-01', arbeitenPath: '/jd-arbeiten.json' }, load('config.json', {}));
// frühere Einstellung «täglich um Stunde» übernehmen
if (cfgFile.syncZeiten === undefined && cfgFile.syncHour != null) cfg.syncZeiten = String(cfgFile.syncHour).padStart(2, '0') + ':00';
let st = Object.assign({ jd: null, dbx: null, last: null, lastOk: null, running: false, log: [], orgs: [], pending: {} }, load('state.json', {}));
st.arbProgress = null; // nach einem Neustart läuft nichts mehr
process.on('unhandledRejection', e => { try { log('Unerwarteter Fehler: ' + (e && e.message || e)); } catch { } });
st.running = false;
// v73: Absturz während einer Bedeckungskarte erkennen (z. B. zu wenig Speicher bei sehr grossen Ernte-Exporten) – derselbe Arbeitsgang
// blockierte sonst jeden Lauf, weil er immer wieder zuerst drankam und der Dienst neu startete, bevor etwas gespeichert war
const COV_AKTIV = 'bedeckung-aktiv.json';
let covAbsturz = load('bedeckung-absturz.json', {});
{ const a = load(COV_AKTIV, null);
  if (a && a.id) { const x = covAbsturz[a.id] && covAbsturz[a.id].mod === a.mod ? covAbsturz[a.id] : { mod: a.mod, n: 0 };
    x.n++; x.at = new Date().toISOString(); x.name = a.name; x.datum = a.datum; x.mb = a.mb; covAbsturz[a.id] = x; save('bedeckung-absturz.json', covAbsturz);
    setTimeout(() => log(`Bedeckungskarte: letzter Lauf abgebrochen bei «${a.name}» ${a.datum || ''}${a.mb ? ` (Export ${a.mb} MB)` : ''} – ${x.n}. Mal${x.n >= 2 ? ', wird ab jetzt übersprungen' : ', kommt beim nächsten Lauf zuletzt'}`), 0); }
  try { fs.unlinkSync(file(COV_AKTIV)); } catch { } }
const saveCfg = () => save('config.json', cfg);
const saveSt = () => save('state.json', st);
function log(msg) {
  const line = `${new Date().toLocaleString('de-CH', { timeZone: process.env.TZ || 'Europe/Zurich' })}  ${msg}`;
  console.log(line); st.log.unshift(line); st.log = st.log.slice(0, 300); saveSt();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- John Deere: Anmeldung ---------- */
let wk = null;
async function wellknown() { if (!wk) { const r = await fetch(JD_WELLKNOWN); if (!r.ok) throw new Error('John Deere Anmeldedienst nicht erreichbar (' + r.status + ')'); wk = await r.json(); } return wk; }
async function jdAuthUrl() {
  const w = await wellknown(), state = crypto.randomBytes(12).toString('hex');
  st.pending.jdState = state; saveSt();
  const p = new URLSearchParams({ response_type: 'code', client_id: cfg.clientId, redirect_uri: cfg.redirectUri, scope: scopes(), state });
  return `${w.authorization_endpoint}?${p}`;
}
async function jdToken(params) {
  const w = await wellknown();
  const r = await fetch(w.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
      Authorization: 'Basic ' + Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64') },
    body: new URLSearchParams(params)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('John Deere: ' + (j.error_description || j.error || r.status));
  st.jd = { access: j.access_token, refresh: j.refresh_token || st.jd?.refresh, exp: Date.now() + (j.expires_in || 3600) * 1000,
    scope: j.scope || (params.grant_type === 'authorization_code' ? scopes() : (st.jd?.scope || SCOPES_OLD)) };
  saveSt();
}
async function jdCodeFromUrl(input, { streng } = {}) {
  let code = input.trim(), state = null;
  if (/^https?:/i.test(code) || code.includes('code=')) {
    const u = new URL(code.includes('://') ? code : 'http://x/?' + code.replace(/^\?/, ''));
    code = u.searchParams.get('code'); state = u.searchParams.get('state');
    if (u.searchParams.get('error')) throw new Error('John Deere: ' + (u.searchParams.get('error_description') || u.searchParams.get('error')));
  }
  if (!code) throw new Error('Kein Code gefunden – bitte die ganze Adresse aus der Browserzeile einfügen.');
  if (streng && (!state || !st.pending.jdState)) throw new Error('Anmeldung nicht über diese Seite gestartet – bitte «Bei John Deere anmelden» wählen.');
  if (state && st.pending.jdState && state !== st.pending.jdState) throw new Error('Anmeldung veraltet – bitte nochmals «Bei John Deere anmelden» wählen.');
  await jdToken({ grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri });
  delete st.pending.jdState; saveSt();
  log('John Deere: angemeldet');
  await loadOrgs();
}
async function jdAccess() {
  if (!st.jd) throw new Error('Nicht bei John Deere angemeldet');
  if (st.jd.access && st.jd.exp - 120000 > Date.now()) return st.jd.access;
  if (!st.jd.refresh) throw new Error('John Deere: Anmeldung abgelaufen – bitte neu anmelden');
  await jdToken({ grant_type: 'refresh_token', refresh_token: st.jd.refresh, scope: st.jd.scope || SCOPES_OLD, redirect_uri: cfg.redirectUri });
  return st.jd.access;
}
/* ---------- John Deere: Abfragen ---------- */
let reqCount = 0;
async function jdGet(url, tries = 0, quiet400 = false) {
  const full = /^https?:/.test(url) ? url : cfg.apiBase.replace(/\/$/, '') + url;
  const r = await fetch(full, { headers: { Authorization: 'Bearer ' + await jdAccess(), Accept: ACCEPT } });
  reqCount++;
  if (r.status === 401 && tries < 1) { st.jd.exp = 0; return jdGet(url, tries + 1, quiet400); }
  if ((r.status === 429 || r.status >= 500) && tries < 5) { await sleep((+r.headers.get('retry-after') || 3 * (tries + 1)) * 1000); return jdGet(url, tries + 1, quiet400); }
  if (quiet400 && r.status === 400) throw Object.assign(new Error('400'), { status: 400 });
  if (r.status === 403) { const t = await r.text(); throw Object.assign(new Error('Kein Zugriff (403) auf ' + full + ' – Organisation freigegeben? ' + t.slice(0, 200)), { status: 403 }); }
  if (!r.ok) throw Object.assign(new Error(`John Deere ${r.status} bei ${full}`), { status: r.status });
  return r.json();
}
const link = (o, rel) => ((o && o.links) || []).find(l => l.rel === rel)?.uri;
// v61: schreibende Aufrufe (POST/PUT) – Fehlermeldung von John Deere lesbar zurückgeben
const jdMsg = t => { try { const j = JSON.parse(t); const e = (j.errors || [])[0]; return (e && (e.message || e.description)) || j.message || j.error_description || t.slice(0, 300); } catch { return String(t || '').slice(0, 300); } };
async function jdSend(method, url, body, contentType, tries = 0) {
  const full = /^https?:/.test(url) ? url : cfg.apiBase.replace(/\/$/, '') + url;
  const r = await fetch(full, { method, headers: { Authorization: 'Bearer ' + await jdAccess(), Accept: ACCEPT, 'Content-Type': contentType }, body });
  reqCount++;
  if (r.status === 401 && tries < 1) { st.jd.exp = 0; return jdSend(method, url, body, contentType, tries + 1); }
  if ((r.status === 429 || r.status >= 500) && tries < 3) { await sleep((+r.headers.get('retry-after') || 3 * (tries + 1)) * 1000); return jdSend(method, url, body, contentType, tries + 1); }
  const text = await r.text().catch(() => '');
  if (!r.ok) throw Object.assign(new Error(`John Deere ${r.status}: ${jdMsg(text)}`), { status: r.status });
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { }
  return { status: r.status, location: r.headers.get('location') || '', json };
}
const hasFiles = () => !!st.jd?.scope && /\bfiles\b/.test(st.jd.scope);
const hasAg3 = () => !!st.jd?.scope && /\bag3\b/.test(st.jd.scope);
/* v75: Seitengrösse – John Deere liefert ohne Angabe nur 10 Einträge pro Seite. Listen werden mit ?itemLimit=100 abgefragt
   (Empfehlung John Deere für den Production-Antrag, spart viele Abrufe). Die nextPage-Links von John Deere übernehmen den Wert.
   Lehnt eine Schnittstelle den Parameter ab (400), wird ohne wiederholt und das Pfadmuster bis zum Neustart gemerkt.
   cfg.itemLimit = 0 schaltet es ab. */
const LIMIT = () => (cfg.itemLimit === 0 ? 0 : Math.min(100, +cfg.itemLimit || 100));
const NO_LIM = new Set();
const limMuster = u => String(u || '').split('?')[0].replace(/^https?:\/\/[^/]+/, '').replace(/\/[^/]*\d[^/]*(?=\/|$)/g, '/*');
function mitLimit(u) {
  const n = LIMIT();
  if (!n || !u || /[?&](itemLimit|pageOffset)=/.test(u) || NO_LIM.has(limMuster(u))) return u;
  return u + (u.includes('?') ? '&' : '?') + 'itemLimit=' + n;
}
function ohneLimitMerken(url, e) {
  const m = limMuster(url); if (NO_LIM.has(m)) return;
  NO_LIM.add(m); log(`itemLimit bei ${m} abgelehnt (${e.status}) – ohne Seitengrösse wiederholt`);
}
async function jdAll(url, quiet400) { // alle Seiten einer Liste
  const out = []; let next = mitLimit(url), guard = 0, erste = true;
  while (next && guard++ < 500) {
    let j;
    try { j = await jdGet(next, 0, quiet400); }
    catch (e) { if (erste && next !== url && e.status === 400) { ohneLimitMerken(url, e); next = url; continue; } throw e; }
    erste = false; out.push(...(j.values || [])); next = link(j, 'nextPage');
  }
  return out;
}
/* ---------- eTags (v58): nur Änderungen abholen ----------
   John Deere: Header x-deere-signature (erster Abruf leer) → Antwort enthält einen Stempel. Mit dem Stempel: 304 = nichts geändert,
   sonst nur die geänderten Einträge (ohne Seiten) + neuer Stempel. Stempel gelten 45 Tage; unbekannter Stempel = ganze Liste.
   Pro Liste werden Stempel und Einträge in data/etags.json gemerkt. Alle 7 Tage ganz neu (gelöschte Einträge verschwinden),
   bei Fehlern mit Stempel Rückfall auf den normalen Abruf. cfg.etags = false schaltet es ab. */
let ETAGS = load('etags.json', {}), etagStat = { neu: 0, gleich: 0, geaendert: 0, fehler: 0 };
const ETAG_VOLL_MS = 7 * 864e5;
async function jdGetSig(url, sig) {
  const full = /^https?:/.test(url) ? url : cfg.apiBase.replace(/\/$/, '') + url;
  for (let t = 0; t < 6; t++) {
    const r = await fetch(full, { headers: { Authorization: 'Bearer ' + await jdAccess(), Accept: ACCEPT, 'x-deere-signature': sig || '' } });
    reqCount++;
    if (r.status === 401 && t === 0) { st.jd.exp = 0; continue; }
    if ((r.status === 429 || r.status >= 500) && t < 5) { await sleep((+r.headers.get('retry-after') || 3 * (t + 1)) * 1000); continue; }
    if (r.status === 304) return { status: 304, sig: r.headers.get('x-deere-signature') || sig };
    if (r.status === 403) { const tx = await r.text(); throw Object.assign(new Error('Kein Zugriff (403) auf ' + full + ' – Organisation freigegeben? ' + tx.slice(0, 200)), { status: 403 }); }
    if (!r.ok) throw Object.assign(new Error(`John Deere ${r.status} bei ${full}`), { status: r.status });
    return { status: r.status, sig: r.headers.get('x-deere-signature') || '', json: await r.json() };
  }
  throw Object.assign(new Error('John Deere: keine Antwort bei ' + full), { status: 0 });
}
// Liste mit eTag: liefert alle bekannten Einträge (gemerkte + geänderte); key = eindeutiger Name der Liste
async function jdAllE(key, url, quiet400) {
  if (cfg.etags === false) return jdAll(url, quiet400);
  const e = ETAGS[key], voll = !e || !e.sig || !e.full || Date.now() - Date.parse(e.full) > ETAG_VOLL_MS;
  try {
    const lu = mitLimit(url);
    let r;
    try { r = await jdGetSig(lu, voll ? '' : e.sig); }
    catch (err) { if (lu !== url && err.status === 400) { ohneLimitMerken(url, err); r = await jdGetSig(url, voll ? '' : e.sig); } else throw err; }
    if (r.status === 304) { etagStat.gleich++; e.at = new Date().toISOString(); return Object.values(e.items); }
    let vals = (r.json && r.json.values) || [], next = link(r.json, 'nextPage'), guard = 0;
    while (next && guard++ < 500) { const j = await jdGet(next, 0, quiet400); vals.push(...(j.values || [])); next = link(j, 'nextPage'); } // falls doch Seiten kommen
    const items = voll ? {} : { ...e.items };
    for (const v of vals) { const id = idOf(v.id) || JSON.stringify(v).slice(0, 80); items[id] = v; }
    const now = new Date().toISOString();
    if (r.sig) ETAGS[key] = { sig: r.sig, at: now, full: voll ? now : e.full, items }; else delete ETAGS[key]; // ohne Stempel: nächstes Mal wieder ganz
    voll ? etagStat.neu++ : etagStat.geaendert++;
    return Object.values(items);
  } catch (err) {
    if (err.status === 403) throw err;
    if (quiet400 && err.status === 400) throw err;
    etagStat.fehler++; delete ETAGS[key];
    return jdAll(url, quiet400);
  }
}
const etagSave = () => { try { const alt = Date.now() - 60 * 864e5; for (const k of Object.keys(ETAGS)) if (!ETAGS[k].at || Date.parse(ETAGS[k].at) < alt) delete ETAGS[k]; save('etags.json', ETAGS); } catch (e) { log('eTags speichern: ' + e.message); } };
const etagTxt = () => { const s = etagStat; return `eTags: ${s.gleich} unverändert, ${s.geaendert} mit Änderungen, ${s.neu} ganz geholt${s.fehler ? `, ${s.fehler} Rückfall` : ''}`; };
async function loadOrgs() {
  const orgs = await jdAll('/organizations');
  st.orgs = orgs.map(o => ({ id: String(o.id), name: o.name, connect: link(o, 'connections') || '' }));
  saveSt();
  const usable = st.orgs.filter(o => !o.connect);
  if (!cfg.orgId && usable.length === 1) { cfg.orgId = usable[0].id; cfg.orgName = usable[0].name; saveCfg(); log(`Organisation «${cfg.orgName}» gewählt`); }
  log(`John Deere: ${st.orgs.length} Organisation(en) gefunden`);
}
const idOf = v => v == null ? '' : String(typeof v === 'object' ? (v.id ?? '') : v);
const lastId = uri => (uri || '').split('?')[0].replace(/\/+$/, '').split('/').pop();
const embedded = (o, key) => { const v = o && o[key]; if (!v) return []; return Array.isArray(v) ? v : (Array.isArray(v.values) ? v.values : [v]); };
function areaHa(a) {
  if (!a) return null;
  const v = a.valueAsDouble ?? a.value; if (v == null || isNaN(+v)) return null;
  const u = String(a.unit || 'ha').toLowerCase();
  const ha = u === 'ha' ? +v : u === 'ac' ? +v * 0.40468564 : (u === 'm2' || u === 'sqm') ? +v / 10000 : +v;
  return Math.round(ha * 100) / 100;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }

// Rohdaten-Ausschnitt für die Diagnose (Links nur als rel → uri)
const sample = o => o && JSON.parse(JSON.stringify(o, (k, v) => k === 'links' && Array.isArray(v) ? v.map(l => `${l.rel} → ${l.uri}`) : v));
async function readJohnDeere() {
  const org = cfg.orgId; if (!org) throw new Error('Keine Organisation gewählt');
  reqCount = 0; etagStat = { neu: 0, gleich: 0, geaendert: 0, fehler: 0 };
  const diag = { at: new Date().toISOString(), org };
  // 1) Mandanten
  const rawClients = await jdAllE(`clients:${org}`, `/organizations/${org}/clients`);
  diag.clients = { count: rawClients.length, sample: rawClients.slice(0, 3).map(sample) };
  const clientsById = new Map(rawClients.map(c => [idOf(c.id), { id: idOf(c.id), name: (c.name || '').trim(), archived: !!c.archived, raw: c }]));
  // 2) Betriebe je Mandant (Mandant › Betrieb › Feld)
  const farmsById = new Map();
  const addFarm = (fa, client) => { const id = idOf(fa.id); if (!id) return; const old = farmsById.get(id); farmsById.set(id, { id, name: (fa.name || '').trim() || old?.name || '', client: client || old?.client || '', archived: !!fa.archived, raw: fa }); };
  await pool([...clientsById.values()], 4, async c => {
    try { (await jdAllE(`farms:${org}:${c.id}`, link(c.raw, 'farms') || `/organizations/${org}/clients/${encodeURIComponent(c.id)}/farms`)).forEach(fa => addFarm(fa, c.id)); }
    catch (e) { if (e.status === 403) throw e; log(`Betriebe von «${c.name}»: ${e.message}`); }
  });
  try { // Betriebe der Organisation (erfasst auch Betriebe, die oben fehlen)
    for (const fa of await jdAllE(`farms:${org}`, `/organizations/${org}/farms`)) { const cl = embedded(fa, 'clients')[0] || embedded(fa, 'client')[0]; addFarm(fa, idOf(cl)); }
  } catch (e) { if (e.status === 403) throw e; log('Betriebe der Organisation: ' + e.message); }
  diag.farms = { count: farmsById.size, sample: [...farmsById.values()].slice(0, 3).map(f => sample(f.raw)) };
  // 3) Felder der Organisation (Name, Archiv, Grenzen)
  const raw = await jdAllE(`fields:${org}`, `/organizations/${org}/fields?embed=clients,farms`);
  diag.fields = { count: raw.length, sample: raw.slice(0, 3).map(sample) };
  const fields = raw.map(f => {
    const cl = embedded(f, 'clients')[0], fa = embedded(f, 'farms')[0];
    if (fa) addFarm(fa, idOf(cl));
    return { raw: f, id: idOf(f.id), name: (f.name || '').trim(), client: idOf(cl), farm: idOf(fa), archived: !!f.archived };
  });
  const byId = new Map(fields.map(f => [f.id, f]));
  // 4) Zuordnung Feld → Betrieb → Mandant über die Felder je Betrieb
  if (fields.some(f => !f.farm || !f.client)) {
    await pool([...farmsById.values()], 4, async fa => {
      let list; try { list = await jdAll(link(fa.raw, 'fields') || `/organizations/${org}/farms/${encodeURIComponent(fa.id)}/fields`); }
      catch (e) { if (e.status === 403) throw e; log(`Felder von Betrieb «${fa.name}»: ${e.message}`); return; }
      for (const x of list) { const f = byId.get(idOf(x.id)); if (!f) continue; f.farm = f.farm || fa.id; f.client = f.client || fa.client; }
    });
  }
  // 5) Restliche Felder über ihre eigenen Verknüpfungen
  const missing = fields.filter(f => !f.client || !f.farm);
  if (missing.length) {
    log(`Zuordnung über Verknüpfungen für ${missing.length} Felder`);
    await pool(missing, 4, async f => {
      try {
        const fu = link(f.raw, 'farms') || link(f.raw, 'farm');
        if (fu && !f.farm) { const j = await jdGet(fu); const fa = (j.values || [j])[0]; if (fa) { addFarm(fa); f.farm = idOf(fa.id); } }
        const cu = link(f.raw, 'clients') || link(f.raw, 'client');
        if (cu && !f.client) { const j = await jdGet(cu); const c = (j.values || [j])[0]; f.client = idOf(c && c.id) || lastId(cu); }
        if (!f.client && f.farm) f.client = farmsById.get(f.farm)?.client || '';
      } catch (e) { if (e.status === 403) throw e; }
    });
  }
  // Mandanten, die nur über Felder/Betriebe bekannt sind, nachladen
  const unknown = [...new Set([...fields.map(f => f.client), ...[...farmsById.values()].map(f => f.client)].filter(id => id && !clientsById.has(id)))];
  await pool(unknown, 4, async id => {
    try { const c = await jdGet(`/organizations/${org}/clients/${encodeURIComponent(id)}`); clientsById.set(id, { id, name: (c.name || '').trim(), archived: !!c.archived, raw: c }); }
    catch (e) { clientsById.set(id, { id, name: 'Mandant ' + id, archived: false }); }
  });
  // 6) Feldgrenzen (Vermessungen): alle mit Name und Fläche; Fläche des Feldes = aktive Grenze.
  //    Die Liste wird pro Feld zwischengespeichert (data/grenzen.json) und höchstens alle 3 Tage neu geholt.
  const gCache = load('grenzen.json', {}), gAlt = 3 * 864e5, now = Date.now(); let gNeu = 0;
  // v59: Geometrie (multipolygons → GeoJSON-MultiPolygon-Koordinaten [lon, lat], 7 Stellen) für IM-Applikationskarten
  const pt = q => { const lon = q.lon ?? q.longitude, lat = q.lat ?? q.latitude; return lon != null && lat != null ? [Math.round(+lon * 1e7) / 1e7, Math.round(+lat * 1e7) / 1e7] : null; };
  const gGeo = b => {
    const out = [];
    for (const poly of embedded(b, 'multipolygons')) {
      const rings = embedded(poly, 'rings').map(r => ({ ext: String(r.type || 'exterior').toLowerCase() !== 'interior', c: embedded(r, 'points').map(pt).filter(Boolean) })).filter(r => r.c.length >= 3);
      rings.forEach(r => { const a = r.c[0], z = r.c[r.c.length - 1]; if (a[0] !== z[0] || a[1] !== z[1]) r.c.push([a[0], a[1]]); });
      const ext = rings.filter(r => r.ext), int = rings.filter(r => !r.ext);
      if (ext.length === 1) out.push([ext[0].c, ...int.map(r => r.c)]);
      else ext.forEach(e => out.push([e.c]));   // mehrere Aussenringe: Löcher lassen sich nicht sicher zuordnen
    }
    return out.length ? out : null;
  };
  const gOf = b => ({ id: idOf(b.id), name: String(b.name || '').trim(), ha: areaHa(b.area), bha: areaHa(b.workableArea), aktiv: !!b.active, archiviert: !!b.archived, geo: gGeo(b),
    quelle: b.sourceType || b.source || '', signal: b.signalType || (b.signal && (b.signal.type || b.signal)) || '', erstellt: b.createdTime || b.creationTime || b.createdDate || b.dateCreated || '',
    geaendert: b.modifiedTime || b.lastModifiedTime || b.lastModified || b.createdTime || '' });
  await pool(fields, 4, async f => {
    let b = null, list = null;
    const c = gCache[f.id];
    if (c && c.v >= 6 && now - Date.parse(c.at) < gAlt) list = c.list; // v4: alle Grenzen (recordFilter=all), mit Erstellungsdatum und Signaltyp · v5: mit Geometrie
    else {
      const bu = link(f.raw, 'boundaries') || `/organizations/${org}/fields/${encodeURIComponent(f.id)}/boundaries`;
      // recordFilter=all: auch nicht aktive / archivierte Grenzen (Standard bei John Deere wäre nur «active»)
      const buAll = bu + (bu.includes('?') ? '&' : '?') + 'recordFilter=all';
      try { let bs; try { bs = await jdAll(buAll, true); } catch (e) { if (e.status !== 400) throw e; bs = await jdAll(bu); }
        // Fehlt in der Liste die Geometrie, die einzelne Grenze nachladen
        for (let i = 0; i < bs.length; i++) if (!embedded(bs[i], 'multipolygons').length && link(bs[i], 'self')) { try { bs[i] = Object.assign({}, bs[i], await jdGet(link(bs[i], 'self'))); } catch (e) { if (e.status === 403) throw e; } }
        list = bs.map(gOf); gCache[f.id] = { v: 6, at: new Date().toISOString(), list }; gNeu++; diag.boundary = diag.boundary || sample(bs[0]); }
      catch (e) { if (e.status !== 403 && e.status !== 404) throw e; list = c ? c.list : null; }
    }
    const emb = f.raw.activeBoundary || embedded(f.raw, 'boundaries').find(x => x.active);
    if (emb) b = gOf(emb); else if (list) b = list.find(x => x.aktiv) || (list.length === 1 ? list[0] : null);
    f.flaeche = b ? (b.ha ?? b.bha ?? null) : null;
    f.grenzen = list || (b ? [b] : []);
  });
  save('grenzen.json', gCache);
  if (gNeu) log(`Feldgrenzen: ${gNeu} Felder neu abgefragt`);
  // 7) Welche Ebene entspricht den Kunden? Mandanten (üblich) oder Betriebe (wenn alle Kunden als Betriebe unter wenigen Mandanten liegen)
  const cAct = [...clientsById.values()].filter(c => !c.archived), fAct = [...farmsById.values()].filter(f => !f.archived);
  const cUsed = new Set(fields.map(f => f.client).filter(Boolean)).size, faUsed = new Set(fields.map(f => f.farm).filter(Boolean)).size;
  let ebene = cfg.kundenEbene === 'farms' || cfg.kundenEbene === 'clients' ? cfg.kundenEbene : (cUsed <= 3 && faUsed >= 3 * Math.max(1, cUsed) ? 'farms' : 'clients');
  const ohne = fields.filter(f => !(ebene === 'farms' ? f.farm : f.client)).length;
  st.jdStruktur = { mandanten: cAct.length, betriebe: fAct.length, felder: fields.length, mandantenMitFeldern: cUsed, betriebeMitFeldern: faUsed, ohneZuordnung: ohne, ebene };
  log(`Aufbau MyJohnDeere: ${cAct.length} Mandanten (${cUsed} mit Feldern), ${fAct.length} Betriebe (${faUsed} mit Feldern), ${fields.length} Felder, ${ohne} ohne Zuordnung → Kunden = ${ebene === 'farms' ? 'Betriebe' : 'Mandanten'}${cfg.kundenEbene === ebene ? ' (fest eingestellt)' : ''}`);
  diag.struktur = st.jdStruktur;
  diag.unassigned = fields.filter(f => !f.client && !f.farm).slice(0, 3).map(f => sample(f.raw));
  save('diagnose.json', diag);
  const outF = f => ({ id: f.id, name: f.name, client: ebene === 'farms' ? f.farm : f.client, farm: ebene === 'farms' ? '' : f.farm, flaeche: f.flaeche, archived: f.archived,
    grenzen: (f.grenzen || []).map(g => ({ id: g.id || '', name: g.name, ha: g.ha != null ? Math.round(g.ha * 100) / 100 : null, bha: g.bha != null ? Math.round(g.bha * 100) / 100 : null, aktiv: g.aktiv, archiviert: g.archiviert, quelle: g.quelle, signal: typeof g.signal === 'string' ? g.signal : '', erstellt: g.erstellt || '', geaendert: g.geaendert })) });
  const out = ebene === 'farms'
    ? { clients: fAct.map(f => ({ id: f.id, name: f.name, archived: false, mandant: clientsById.get(f.client)?.name || '' })), farms: [] }
    : { clients: cAct.map(c => ({ id: c.id, name: c.name, archived: false })), farms: [...farmsById.values()].map(f => ({ id: f.id, name: f.name, client: f.client })) };
  const known = new Set(out.clients.map(c => c.id));
  return {
    format: 'jd-sync', v: 1, dienst: VERSION, stand: new Date().toISOString(), org: { id: org, name: cfg.orgName }, kundenEbene: ebene,
    ...out,
    fields: fields.filter(f => known.has(outF(f).client)).map(outF),
    _geo: Object.fromEntries(fields.filter(f => known.has(outF(f).client)).map(f => [f.id, (f.grenzen || []).filter(g => g.geo)
      .map(g => ({ id: g.id || '', name: g.name, aktiv: g.aktiv, archiviert: g.archiviert, ha: g.ha != null ? Math.round(g.ha * 100) / 100 : null, geaendert: g.geaendert || '', geo: g.geo }))]).filter(([, l]) => l.length)),
    _requests: reqCount
  };
}

/* ---------- Arbeitsdaten (Field Operations) ---------- */
// Vorrat auf dem NAS: data/arbeiten.json { seit, ops: { id: {...} } } – wird bei jedem Lauf ergänzt (inkrementell).
const stripLinks = o => Array.isArray(o) ? o.map(stripLinks) : (o && typeof o === 'object')
  ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'links').map(([k, v]) => [k, stripLinks(v)])) : o;
const isoDay = d => new Date(d).toISOString().slice(0, 10);
const EXTRA_REL = /machine|equipment|implement|operator|product|variet|tankmix|crop/i;
const hasAg2 = () => !st.jd?.scope || /\bag2\b/.test(st.jd.scope);
/* ---------- Fläche je Arbeitsgang (wie JD_Arbeitsbericht 1.14) ----------
   1. «Maschine»: Messwert von John Deere (bevorzugt Ergebnis-Messungen …Result, sonst grösste Produkt-/Sortensumme)
   2. «Bedeckungskarte»: aus dem Punkt-Shapefile der Bedeckungskarte (Arbeitsbreite × Distanz je Messpunkt, Überlappungen nur einmal)
   Ohne beides bleibt die Fläche leer (keine Feldgrenze als Ersatz). */
const AREA_HA = { ha: 1, ac: 0.40468564224, m2: 0.0001, 'm^2': 0.0001, sqm: 0.0001, a: 0.01, km2: 100 };
const haOf = a => { if (!a || typeof a !== 'object') return null; const v = a.valueAsDouble ?? a.value; if (v == null || isNaN(+v)) return null; const f = AREA_HA[String(a.unitId || a.unit || 'ha').trim().toLowerCase()]; return f == null ? null : +v * f; };
function measArea(m) {
  const a = haOf(m.area); if (a != null) return a;
  const nested = [];
  for (const k of ['applicationProductTotals', 'productTotals', 'varietyTotals']) for (const t of (m[k] || [])) { const x = t && (haOf(t.area) || haOf(t.appliedArea)); if (x != null) nested.push(x); }
  return nested.length ? Math.max(...nested) : null;
}
function areaFromMeas(meas) {
  let best = null;
  for (const m of meas || []) { if (!m || typeof m !== 'object') continue; const a = measArea(m); if (a == null) continue; const prio = String(m.measurementName || '').endsWith('Result') ? 0 : 1; if (!best || prio < best[0] || (prio === best[0] && a > best[1])) best = [prio, a]; }
  return best ? Math.round(best[1] * 10000) / 10000 : null;
}
const AREA_LINKS = ['applicationRateResult', 'seedingRateResult', 'harvestYieldResult', 'tillageDepthResult', 'applicationSpeedResult', 'seedingSpeedResult', 'harvestSpeedResult', 'tillageSpeedResult', 'harvestMoistureResult', 'seedingVarietiesResult', 'fuelRateResult', 'elevationResult'];
async function areaFallback(lk) { // measurementTypes ohne Fläche: einzelne Ergebnis-Messungen abfragen
  for (const rel of AREA_LINKS) {
    if (!lk[rel]) continue;
    let j; try { j = await jdGet(lk[rel]); } catch { continue; }
    if (!j) continue;
    const items = Array.isArray(j.values) ? j.values : [j];
    if (areaFromMeas(items)) return stripLinks(items);
  }
  return [];
}
// Maschinenliste der Organisation (Seriennummer/ID → Name im Operations Center)
let eqIndex = null;
async function loadEquipment(org) {
  eqIndex = { serial: new Map(), id: new Map(), suffix: new Map() };
  const host = cfg.apiBase.replace(/\/$/, '').replace(/\/platform$/, '');
  let items = [];
  try { items = await jdAll(`${host}/isg/equipment?organizationIds=${encodeURIComponent(org)}`); }
  catch (e) { log(`Hinweis: Maschinenliste nicht abrufbar (${e.status === 403 ? 'keine Berechtigung – für Maschinennamen in jd-sync neu bei John Deere anmelden' : e.message})`); return 0; }
  for (const e of items) {
    const name = String(e.name || e.model?.name || '').trim(); if (!name) continue;
    const sn = String(e.serialNumber || '').trim().toUpperCase();
    if (sn) { eqIndex.serial.set(sn, name); const s = sn.slice(-6); if (!eqIndex.suffix.has(s)) eqIndex.suffix.set(s, new Set()); eqIndex.suffix.get(s).add(name); }
    for (const k of ['id', 'principalId']) if (e[k]) eqIndex.id.set(String(e[k]), name);
  }
  return items.length;
}
function eqLookup(m) {
  if (!eqIndex || !m) return null;
  if (m.machineId && eqIndex.id.has(String(m.machineId))) return eqIndex.id.get(String(m.machineId));
  const vin = String(m.vin || m.serialNumber || '').trim().toUpperCase();
  if (vin) { if (eqIndex.serial.has(vin)) return eqIndex.serial.get(vin); const c = eqIndex.suffix.get(vin.slice(-6)); if (c && c.size === 1) return [...c][0]; }
  return null;
}
const eqName = m => m && typeof m === 'object' ? String(m.name || m.displayName || m.title || m.serialNumber || m.vin || '').trim() : '';
function machinesOf(op, extra) {
  const names = [];
  for (const m of op.fieldOperationMachines || []) { const n = eqLookup(m) || eqName(m); if (n) names.push(n); }
  if (!names.length) for (const [rel, list] of Object.entries(extra || {})) if (/machine|equipment/i.test(rel)) for (const m of (Array.isArray(list) ? list : [list])) { const n = eqLookup(m) || eqName(m); if (n) names.push(n); }
  return [...new Set(names)];
}
/* --- ZIP, Shapefile, dBase (ohne Zusatzpakete) --- */
// Meter pro Grad auf dem WGS84-Ellipsoid (wie GPS und Display) – die Kugel (EARTH_R) macht Ost-West-Abstände bei 47° um ~0.3 % zu kurz
function geoK(lat) { const a = 6378137, e2 = 0.00669437999014, s2 = Math.sin(lat * RAD) ** 2, w = Math.sqrt(1 - e2 * s2);
  return { kx: RAD * a / w * Math.cos(lat * RAD), ky: RAD * a * (1 - e2) / (w * w * w) }; }
function unzip(buf, only, raw) { // v74: only = RegExp → nur passende Dateien entpacken (spart Speicher)
  const zlib = require('zlib'), out = {};
  let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return out;
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('latin1'); p += 46 + nl + el + cl;
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), data = buf.slice(ds, ds + csize);
    if (only && !only.test(name)) continue;
    if (raw) { out[name] = { data, method }; continue; }
    try { out[name] = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null; } catch { out[name] = null; }
  }
  return out;
}
function readDbf(b) {
  const nrec = b.readUInt32LE(4), hlen = b.readUInt16LE(8), rlen = b.readUInt16LE(10), cols = [];
  for (let p = 32; p < hlen - 1 && b[p] !== 0x0d; p += 32) cols.push([b.slice(p, p + 11).toString('latin1').split('\0')[0].toUpperCase(), String.fromCharCode(b[p + 11]), b[p + 16]]);
  const rows = [];
  for (let i = 0; i < nrec; i++) {
    const s = hlen + i * rlen; if (s >= b.length || b[s] === 0x2a) { rows.push(null); continue; }
    let off = s + 1; const r = {};
    for (const [name, t, len] of cols) { const raw = b.slice(off, off + len).toString('latin1').trim(); off += len; r[name] = 'NF'.includes(t) ? (raw === '' || isNaN(+raw) ? null : +raw) : raw; }
    rows.push(r);
  }
  return rows;
}
// Vereinigungsfläche von Polygonen (lokale Meter) über ein Raster: jede Zelle wird nur einmal gezählt (Überlappungen einmal).
// Speicherbedarf fest begrenzt (höchstens ~20 Mio. Zellen = 20 MB), unabhängig von der Anzahl Messpunkte.
function unionArea(polys, step) { const G = unionGrid(polys, step); return G ? G.filled * G.cell * G.cell : 0; }
function unionGrid(polys, step) {
  if (!polys.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const pl of polys) for (const r of pl) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const W0 = x1 - x0, H0 = y1 - y0; if (!(W0 > 0 && H0 > 0)) return null;
  const cell = Math.max(step, Math.sqrt(W0 * H0 / 2e7));
  const nx = Math.ceil(W0 / cell) + 1, ny = Math.ceil(H0 / cell) + 1, grid = new Uint8Array(nx * ny);
  let filled = 0;
  for (const pl of polys) {
    let ymin = Infinity, ymax = -Infinity; const edges = [];
    for (const ring of pl) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if (a[1] !== b[1]) edges.push([a[0], a[1], b[0], b[1]]); if (a[1] < ymin) ymin = a[1]; if (a[1] > ymax) ymax = a[1]; }
    if (!edges.length) continue;
    const r0 = Math.max(0, Math.floor((ymin - y0) / cell)), r1 = Math.min(ny - 1, Math.ceil((ymax - y0) / cell));
    for (let row = r0; row <= r1; row++) {
      const y = y0 + (row + 0.5) * cell, xs = [];
      for (const [xa, ya, xb, yb] of edges) if ((ya <= y && y < yb) || (yb <= y && y < ya)) xs.push(xa + (y - ya) * (xb - xa) / (yb - ya));
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)), c1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / cell - 0.5));
        const base = row * nx; for (let c = c0; c <= c1; c++) if (!grid[base + c]) { grid[base + c] = 1; filled++; }
      }
    }
  }
  return { grid, nx, ny, cell, x0, y0, filled };
}
const EARTH_R = 6371008.8, RAD = Math.PI / 180;
// Fläche (ha) aus einer Bedeckungskarte (ZIP mit Shapefile): Polygone direkt, Punkte über Arbeitsbreite × Distanz
// v74: Datensätze eines Shapefiles als Index (Anfang/Länge in Typed Arrays statt je Punkt ein Buffer-Objekt – bei grossen Ernte-Exporten
// mit über einer Million Punkten brauchte das allein mehrere hundert MB und brachte den Dienst auf dem NAS zum Absturz)
function shpIndex(shp) {
  let n = 0; for (let p = 100; p + 8 <= shp.length; p += 8 + shp.readInt32BE(p + 4) * 2) n++;
  const off = new Int32Array(n), len = new Int32Array(n); let k = 0;
  for (let p = 100; p + 8 <= shp.length && k < n; k++) { const l = shp.readInt32BE(p + 4) * 2; off[k] = p + 8; len[k] = Math.max(0, Math.min(l, shp.length - p - 8)); p += 8 + l; }
  return { shp, off, len, n };
}
const ZIP_SHP = /\.(shp|dbf|prj|json)$/i;
const shpFiles = x => Buffer.isBuffer(x) ? unzip(x, ZIP_SHP) : x;
// v74: .dbf nicht ganz entpacken (bei grossen Ernten mehrere hundert MB), sondern beim Entpacken nur die benötigten Spalten lesen
const DBF_WANT = ['SWATHWIDTH', 'DISTANCE', 'HEADING', 'VRYIELDMAS', 'VRYIELDVOL', 'MOISTURE'];
function dbfStream(data, method) {
  return new Promise((resolve, reject) => {
    if (method === 0) return resolve(dbfAll(dbfCols(data, DBF_WANT)));
    if (method !== 8) return resolve(null);
    const z = require('zlib').createInflateRaw();
    let carry = Buffer.alloc(0), out = null, cols = null, hlen = 0, rlen = 0, nrec = 0, row = 0, skip = 0;
    const take = buf => {
      let b = carry.length ? Buffer.concat([carry, buf]) : buf, p = 0;
      if (!out) {
        if (b.length < 32) { carry = b; return; }
        nrec = b.readUInt32LE(4); hlen = b.readUInt16LE(8); rlen = b.readUInt16LE(10);
        if (b.length < hlen) { carry = b; return; }
        cols = {}; let off = 1;
        for (let q = 32; q < hlen - 1 && b[q] !== 0x0d; q += 32) { const name = b.slice(q, q + 11).toString('latin1').split('\0')[0].toUpperCase(), len = b[q + 16]; if (DBF_WANT.includes(name)) cols[name] = [off, len]; off += len; }
        out = { __dbf: true, n: nrec, del: new Uint8Array(nrec) }; for (const w of DBF_WANT) out[w] = new Float64Array(nrec).fill(NaN);
        p = hlen;
      }
      if (rlen <= 0) { carry = Buffer.alloc(0); return; }
      while (row < nrec && p + rlen <= b.length) {
        if (b[p] === 0x2a) out.del[row] = 1;
        else for (const w in cols) { const c = cols[w], v = parseFloat(b.toString('latin1', p + c[0], p + c[0] + c[1])); if (!isNaN(v)) out[w][row] = v; }
        row++; p += rlen;
      }
      carry = row < nrec ? Buffer.from(b.subarray(p)) : Buffer.alloc(0);
    };
    z.on('data', take); z.on('error', reject);
    z.on('end', () => { if (out) for (let r = row; r < nrec; r++) out.del[r] = 1; resolve(out); });
    for (let i = 0; i < data.length; i += 1 << 20) z.write(data.subarray(i, Math.min(data.length, i + (1 << 20))));
    z.end();
  });
}
const dbfAll = A => Object.assign(A, { __dbf: true });
async function covFiles(zipBuf) { // Shapefile-Teile wie unzip(), die .dbf aber als gelesene Spalten
  const files = unzip(zipBuf, /\.(shp|prj|json)$/i), raw = unzip(zipBuf, /\.dbf$/i, true);
  for (const [n, e] of Object.entries(raw)) files[n] = e ? await dbfStream(e.data, e.method) : null;
  return files;
}
function coverageCalc(zipBuf) {
  const files = shpFiles(zipBuf), names = Object.keys(files);
  const shpN = names.find(n => /\.shp$/i.test(n)), dbfN = names.find(n => /\.dbf$/i.test(n)), prjN = names.find(n => /\.prj$/i.test(n));
  if (!shpN || !files[shpN]) return null;
  const shp = files[shpN], geo = !(prjN && files[prjN] && /^PROJCS/i.test(files[prjN].toString('latin1').trim()));
  const I = shpIndex(shp);
  const type = c => c.length >= 4 ? c.readInt32LE(0) : 0;
  const polysGeo = [];
  for (let r = 0; r < I.n; r++) {
    if (I.len[r] < 4 || ![5, 15, 25].includes(shp.readInt32LE(I.off[r]))) continue;
    const c = shp.subarray(I.off[r], I.off[r] + I.len[r]);
    if (![5, 15, 25].includes(type(c)) || c.length < 44) continue;
    const np = c.readInt32LE(36), npt = c.readInt32LE(40), parts = []; for (let i = 0; i < np; i++) parts.push(c.readInt32LE(44 + 4 * i));
    const off = 44 + 4 * np, xy = []; for (let i = 0; i < npt; i++) xy.push([c.readDoubleLE(off + 16 * i), c.readDoubleLE(off + 16 * i + 8)]);
    parts.push(npt); const rings = []; for (let i = 0; i < np; i++) { const r = xy.slice(parts[i], parts[i + 1]); if (r.length >= 3) rings.push(r); }
    if (rings.length) polysGeo.push(rings);
  }
  if (polysGeo.length) {
    let polys = polysGeo, inv = null;
    if (geo) {
      const pts = polysGeo.flat(2), lat0 = pts.reduce((s, q) => s + q[1], 0) / pts.length, lon0 = pts.reduce((s, q) => s + q[0], 0) / pts.length, { kx, ky } = geoK(lat0);
      polys = polysGeo.map(pl => pl.map(r => r.map(q => [(q[0] - lon0) * kx, (q[1] - lat0) * ky]))); inv = { lon0, lat0, kx, ky };
    }
    return covResult(unionGrid(polys, 0.1), inv); // projizierte Shapefiles: Fläche ja, Grenze nur mit Längen/Breiten
  }
  if (!dbfN || !files[dbfN]) return null;
  return covResult(pointsGrid(I, files[dbfN]));
}
function coverageHa(zipBuf) { const r = coverageCalc(zipBuf); return r ? r.ha : null; }
// Ergebnis einer Bedeckungskarte: Fläche ohne Überlappungen (jede Rasterzelle einmal) + virtuelle Feldgrenze
function covResult(G, inv) {
  if (!G || !G.filled) return null;
  const a = G.filled * G.cell * G.cell / 10000, ha = a > 0 ? Math.round(a * 10000) / 10000 : null;
  if (!ha) return null;
  let grz = null, ha2 = ha, luecken = 0; const P = inv || (G.kx ? G : null);
  try {
    const M = boundaryMask(G);
    if (M) {
      // unbearbeitete Stellen unter 10 m² innerhalb der virtuellen Feldgrenze zählen als bearbeitet (Wunsch Andreas, v56)
      luecken = fillSmallGaps(G, M, 10);
      if (luecken) { const a2 = G.filled * G.cell * G.cell / 10000; ha2 = Math.round(a2 * 10000) / 10000; }
      if (P) grz = gridBoundary(G, P, M);
    }
  } catch (e) { log('Virtuelle Feldgrenze: ' + e.message); }
  return { ha: ha2, grz, luecken: Math.round(luecken * G.cell * G.cell) };
}
/* Virtuelle Feldgrenze aus dem Bedeckungsraster:
   1. auf ein Raster von ca. 1 m vergröbern (Zelle belegt, wenn darin etwas bearbeitet wurde) – schmale Lücken zwischen den Spuren verschwinden
   2. einmal schliessen (ausdehnen + schrumpfen um 1 Zelle) und Löcher unter 50 m² füllen
   3. Umriss verfolgen, vereinfachen (Toleranz 0.5 m), Teile unter 20 m² weglassen → MultiPolygon in Längen/Breitengraden (GeoJSON-Reihenfolge) */
function boundaryMask(G) {
  const f = Math.max(2, Math.round(1 / G.cell)), cs = G.cell * f, nx = Math.ceil(G.nx / f) + 2, ny = Math.ceil(G.ny / f) + 2;
  if (nx * ny > 4e6) return null;
  // grobe Zelle gilt als bearbeitet, wenn mindestens die Hälfte der feinen Zellen bedeckt ist (sonst wird der Rand ~½ Zelle zu weit, v55)
  const cnt = new Uint16Array(nx * ny); let b = new Uint8Array(nx * ny);
  for (let r = 0; r < G.ny; r++) { const rb = (Math.floor(r / f) + 1) * nx, base = r * G.nx; for (let c = 0; c < G.nx; c++) if (G.grid[base + c]) cnt[rb + Math.floor(c / f) + 1]++; }
  const half = f * f / 2; for (let i = 0; i < cnt.length; i++) if (cnt[i] >= half) b[i] = 1;
  const morph = (src, val) => { const o = new Uint8Array(src.length); for (let r = 1; r < ny - 1; r++) for (let c = 1; c < nx - 1; c++) { const i = r * nx + c; let v = !val; for (let dr = -1; dr <= 1 && v !== val; dr++) for (let dc = -1; dc <= 1; dc++) if (!!src[i + dr * nx + dc] === val) { v = val; break; } o[i] = v ? 1 : 0; } return o; };
  b = morph(morph(b, true), false); // schliessen
  // Löcher (leere Flächen ohne Verbindung zum Rand) unter 50 m² füllen
  const seen = new Uint8Array(nx * ny), maxHole = Math.max(1, Math.round(50 / (cs * cs))), stack = [];
  for (let s0 = 0; s0 < nx * ny; s0++) {
    if (b[s0] || seen[s0]) continue;
    const comp = []; let edge = false; stack.push(s0); seen[s0] = 1;
    while (stack.length) { const i = stack.pop(), r = (i / nx) | 0, c = i - r * nx; comp.push(i); if (r === 0 || c === 0 || r === ny - 1 || c === nx - 1) edge = true;
      for (const j of [i - 1, i + 1, i - nx, i + nx]) if (j >= 0 && j < nx * ny && !b[j] && !seen[j] && Math.abs((j % nx) - c) <= 1) { seen[j] = 1; stack.push(j); } }
    if (!edge && comp.length <= maxHole) for (const i of comp) b[i] = 1;
  }
  return { b, f, cs, nx, ny };
}
/* Kleine Lücken im feinen Raster füllen: zusammenhängende unbearbeitete Stellen, die ganz innerhalb der virtuellen Feldgrenze liegen
   (keine Zelle ausserhalb der Grenze oder am Rand) und kleiner als maxM2 sind, gelten als bearbeitet. Gibt die Anzahl gefüllter Zellen zurück. */
function fillSmallGaps(G, M, maxM2) {
  const { b, f, nx: bnx } = M, N = G.nx * G.ny, grid = G.grid, maxCells = Math.floor(maxM2 / (G.cell * G.cell));
  const inside = (r, c) => b[(Math.floor(r / f) + 1) * bnx + Math.floor(c / f) + 1] === 1;
  const seen = new Uint8Array(N), stack = new Int32Array(N), comp = new Int32Array(maxCells + 1); let added = 0;
  for (let s0 = 0; s0 < N; s0++) {
    if (grid[s0] || seen[s0]) continue;
    let sp = 0, n = 0, out = false; stack[sp++] = s0; seen[s0] = 1;
    while (sp) {
      const i = stack[--sp], r = (i / G.nx) | 0, c = i - r * G.nx;
      if (n <= maxCells) comp[n] = i; n++;
      if (!out && (r === 0 || c === 0 || r === G.ny - 1 || c === G.nx - 1 || !inside(r, c))) out = true;
      if (c > 0 && !grid[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[sp++] = i - 1; }
      if (c < G.nx - 1 && !grid[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[sp++] = i + 1; }
      if (r > 0 && !grid[i - G.nx] && !seen[i - G.nx]) { seen[i - G.nx] = 1; stack[sp++] = i - G.nx; }
      if (r < G.ny - 1 && !grid[i + G.nx] && !seen[i + G.nx]) { seen[i + G.nx] = 1; stack[sp++] = i + G.nx; }
    }
    if (!out && n <= maxCells) { for (let q = 0; q < n; q++) grid[comp[q]] = 1; added += n; }
  }
  G.filled += added; return added;
}
function gridBoundary(G, P, M) {
  const { b, f, cs, nx, ny } = M;
  // Umriss: gerichtete Kanten (belegte Zelle links), zu Ringen verbinden
  const nxt = new Map(), key = (x, y) => y * (nx + 1) + x;
  const add = (x1, y1, x2, y2) => { const k = key(x1, y1); const l = nxt.get(k); if (l) l.push(key(x2, y2)); else nxt.set(k, [key(x2, y2)]); };
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    if (!b[r * nx + c]) continue;
    if (r === 0 || !b[(r - 1) * nx + c]) add(c, r, c + 1, r);           // unten: nach rechts
    if (c === nx - 1 || !b[r * nx + c + 1]) add(c + 1, r, c + 1, r + 1); // rechts: nach oben
    if (r === ny - 1 || !b[(r + 1) * nx + c]) add(c + 1, r + 1, c, r + 1); // oben: nach links
    if (c === 0 || !b[r * nx + c - 1]) add(c, r + 1, c, r);             // links: nach unten
  }
  const rings = [];
  for (const [k0, l0] of nxt) {
    while (l0.length) {
      const ring = []; let k = k0;
      do { const l = nxt.get(k); if (!l || !l.length) break; ring.push(k); k = l.pop(); } while (k !== k0 && ring.length < 1e6);
      if (ring.length >= 4) rings.push(ring.map(q => [q % (nx + 1), Math.floor(q / (nx + 1))]));
    }
  }
  // in Meter, vereinfachen, Fläche mit Vorzeichen (positiv = Aussenrand)
  const toM = ([x, y]) => [G.x0 + (x - 1) * cs, G.y0 + (y - 1) * cs];
  const simp = (pts, tol) => { if (pts.length < 4) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st2 = [[0, pts.length - 1]];
    while (st2.length) { const [i0, i1] = st2.pop(); const [ax, ay] = pts[i0], [bx, by] = pts[i1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1; let dm = 0, im = -1;
      for (let i = i0 + 1; i < i1; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > dm) { dm = d; im = i; } }
      if (dm > tol && im > 0) { keep[im] = 1; st2.push([i0, im], [im, i1]); } }
    return pts.filter((_, i) => keep[i]); };
  const sarea = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const outer = [], holes = [];
  for (const r of rings) {
    // geschlossener Ring: am weitest entfernten Punkt teilen, beide Hälften vereinfachen
    const m = r.map(toM); let im = 0, dm = -1; for (let i = 1; i < m.length; i++) { const d = Math.hypot(m[i][0] - m[0][0], m[i][1] - m[0][1]); if (d > dm) { dm = d; im = i; } }
    const s2 = simp(m.slice(0, im + 1), 0.5).concat(simp(m.slice(im).concat([m[0]]), 0.5).slice(1, -1)); if (s2.length < 3) continue;
    const a = sarea(s2); if (Math.abs(a) < 20) continue;
    (a > 0 ? outer : holes).push({ pts: s2, a });
  }
  if (!outer.length) return null;
  const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
  outer.sort((p, q) => p.a - q.a); // kleinste zuerst: Loch gehört zum kleinsten umschliessenden Aussenrand
  const polys = outer.map(o => ({ o, h: [] }));
  for (const h of holes) { const pl = polys.find(p => inside(h.pts[0], p.o.pts)); if (pl) pl.h.push(h.pts); }
  const ll = ([x, y]) => [Math.round((P.lon0 + x / P.kx) * 1e7) / 1e7, Math.round((P.lat0 + y / P.ky) * 1e7) / 1e7];
  const ring = pts => { const r = pts.map(ll); r.push(r[0]); return r; };
  return polys.sort((p, q) => q.o.a - p.o.a).map(p => [ring(p.o.pts), ...p.h.map(h => ring(h.slice().reverse()))]);
}
// nur die benötigten Zahlenspalten aus der dBase-Datei (speichersparend, auch bei Hunderttausenden Punkten)
function dbfCols(b, want) {
  if (b && b.__dbf) { const out = { n: b.n, del: b.del }; for (const w of want) out[w] = b[w] || new Float64Array(b.n).fill(NaN); return out; } // v74: schon beim Entpacken gelesen
  const nrec = b.readUInt32LE(4), hlen = b.readUInt16LE(8), rlen = b.readUInt16LE(10), cols = {}; let off = 1;
  for (let p = 32; p < hlen - 1 && b[p] !== 0x0d; p += 32) { const name = b.slice(p, p + 11).toString('latin1').split('\0')[0].toUpperCase(), len = b[p + 16]; if (want.includes(name)) cols[name] = [off, len]; off += len; }
  const out = { n: nrec, del: new Uint8Array(nrec) }; for (const w of want) out[w] = new Float64Array(nrec).fill(NaN);
  for (let i = 0; i < nrec; i++) {
    const s0 = hlen + i * rlen; if (s0 >= b.length) { out.del[i] = 1; continue; } if (b[s0] === 0x2a) { out.del[i] = 1; continue; }
    for (const w of want) { const c = cols[w]; if (!c) continue; const v = parseFloat(b.toString('latin1', s0 + c[0], s0 + c[0] + c[1])); if (!isNaN(v)) out[w][i] = v; }
  }
  return out;
}
// Punkt-Export: je Messpunkt ein Rechteck (Länge DISTANCE in Fahrtrichtung HEADING, Breite SWATHWIDTH) → Vereinigung über ein Raster
function pointsGrid(I, dbfBuf) {
  const A = dbfCols(dbfBuf, ['SWATHWIDTH', 'DISTANCE', 'HEADING']), S = I.shp;
  let n = 0;
  for (let i = 0; i < I.n; i++) { const o = I.off[i], L = I.len[i], t = L >= 4 ? S.readInt32LE(o) : 0; if ([1, 11, 21].includes(t)) n++; else if ([8, 18, 28].includes(t) && L >= 40) n += S.readInt32LE(o + 36); }
  if (!n) return null;
  const X = new Float64Array(n), Y = new Float64Array(n), R = new Int32Array(n); let k = 0;
  for (let i = 0; i < I.n && i < A.n; i++) {
    if (A.del[i]) continue; const o = I.off[i], L = I.len[i], t = L >= 4 ? S.readInt32LE(o) : 0;
    if ([1, 11, 21].includes(t) && L >= 20) { X[k] = S.readDoubleLE(o + 4); Y[k] = S.readDoubleLE(o + 12); R[k++] = i; }
    else if ([8, 18, 28].includes(t) && L >= 40) { const m = S.readInt32LE(o + 36); for (let q = 0; q < m && 40 + 16 * q + 16 <= L && k < n; q++) { X[k] = S.readDoubleLE(o + 40 + 16 * q); Y[k] = S.readDoubleLE(o + 48 + 16 * q); R[k++] = i; } }
  }
  if (!k) return null;
  let sx = 0, sy = 0; for (let i = 0; i < k; i++) { sx += X[i]; sy += Y[i]; }
  const lon0 = sx / k, lat0 = sy / k, { kx, ky } = geoK(lat0);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, used = 0;
  const ok = new Uint8Array(k);
  for (let i = 0; i < k; i++) {
    const r = R[i], w = A.SWATHWIDTH[r], d = A.DISTANCE[r], h = A.HEADING[r];
    if (!(w > 0) || !(d > 0) || d > 50 || isNaN(h)) continue;
    ok[i] = 1; used++;
    X[i] = (X[i] - lon0) * kx; Y[i] = (Y[i] - lat0) * ky;
    const e = (Math.abs(w) + Math.abs(d)) / 2;
    if (X[i] - e < x0) x0 = X[i] - e; if (X[i] + e > x1) x1 = X[i] + e; if (Y[i] - e < y0) y0 = Y[i] - e; if (Y[i] + e > y1) y1 = Y[i] + e;
  }
  if (!used) return null;
  const cell = Math.max(0.25, Math.sqrt((x1 - x0) * (y1 - y0) / 2e7));
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, grid = new Uint8Array(nx * ny);
  let filled = 0; const cx = [0, 0, 0, 0], cy = [0, 0, 0, 0];
  for (let i = 0; i < k; i++) {
    if (!ok[i]) continue;
    const r = R[i], hw = A.SWATHWIDTH[r] / 2, hl = A.DISTANCE[r] / 2, t = A.HEADING[r] * RAD, ux = Math.sin(t), uy = Math.cos(t), vx = uy, vy = -ux, px = X[i], py = Y[i];
    cx[0] = px - ux * hl - vx * hw; cy[0] = py - uy * hl - vy * hw; cx[1] = px + ux * hl - vx * hw; cy[1] = py + uy * hl - vy * hw;
    cx[2] = px + ux * hl + vx * hw; cy[2] = py + uy * hl + vy * hw; cx[3] = px - ux * hl + vx * hw; cy[3] = py - uy * hl + vy * hw;
    const ymin = Math.min(cy[0], cy[1], cy[2], cy[3]), ymax = Math.max(cy[0], cy[1], cy[2], cy[3]);
    const r0 = Math.max(0, Math.floor((ymin - y0) / cell)), r1 = Math.min(ny - 1, Math.ceil((ymax - y0) / cell));
    for (let row = r0; row <= r1; row++) {
      const y = y0 + (row + 0.5) * cell; let lo = Infinity, hi = -Infinity;
      for (let e = 0; e < 4; e++) { const ya = cy[e], yb = cy[(e + 1) & 3]; if ((ya <= y && y < yb) || (yb <= y && y < ya)) { const x = cx[e] + (y - ya) * (cx[(e + 1) & 3] - cx[e]) / (yb - ya); if (x < lo) lo = x; if (x > hi) hi = x; } }
      if (hi <= lo) continue;
      const c0 = Math.max(0, Math.ceil((lo - x0) / cell - 0.5)), c1 = Math.min(nx - 1, Math.floor((hi - x0) / cell - 0.5)), base = row * nx;
      for (let c = c0; c <= c1; c++) if (!grid[base + c]) { grid[base + c] = 1; filled++; }
    }
  }
  return { grid, nx, ny, cell, x0, y0, filled, lon0, lat0, kx, ky };
}
// Bedeckungskarte anfordern: Buffer = fertig, 'wait' = wird erstellt, { none: Status } = für diesen Arbeitsgang keine Karte
// Ein einzelner Arbeitsgang ohne Karte (404 …) stoppt die übrigen NICHT; abgebrochen wird nur bei wiederholt fehlender Berechtigung.
let covCombo, covDead, covStat, covErr, cov403, covParamFail, covSave = null;
/* ---------- Neue «Operations Data Export»-API (ersetzt GET /fieldOps/{id}, alte API laut John Deere bis Nov. 2027) ----------
   1. POST {isg}/operations/{id}/operationsExportRequests  { exportSettings: { format: 'SHAPEFILE', shapeType: 'Point', resolution: 'EachSection', splitShapeFile: false } }
      Header Accept-UOM-System: METRIC → Request-ID
   2. GET  {isg}/operations/{id}/operationsExportRequests/{requestId} → requestStatus CREATED/PROCESSING/REPROCESS (warten), SUCCESSFUL (files[].presignedUri), FAILURE
   3. Dateien über die vorsignierten Links (ohne Anmeldung) holen.
   Klappt die neue API nicht (kein Zugriff, unbekannte ID …), wird für diesen Arbeitsgang die alte API verwendet. cfg.exportApi = 'alt' schaltet sie ganz ab. */
const isgBase = () => (cfg.isgBase || cfg.apiBase.replace(/\/platform\/?$/, '/isg')).replace(/\/$/, '');
let oxDead = false, ox403 = 0, oxStat = {};
async function oxFetch(url, opt = {}) {
  let r; for (let t = 0; t < 2; t++) { r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + await jdAccess(), Accept: ACCEPT, ...(opt.headers || {}) } }); reqCount++; if (r.status === 401 && t === 0) { st.jd.exp = 0; continue; } break; }
  return r;
}
async function oxRequest(o) {
  if (oxDead || cfg.exportApi === 'alt') return 'alt';
  const u = `${isgBase()}/operations/${encodeURIComponent(o.id)}/operationsExportRequests`;
  const fail = async (r, wo) => { const tx = await r.text().catch(() => ''); oxStat[r.status] = (oxStat[r.status] || 0) + 1;
    if (!covErr['neu ' + r.status]) covErr['neu ' + r.status] = `${o.fieldName || o.id} (${wo}): ${tx.trim().slice(0, 300) || 'ohne Meldung'}`;
    if (r.status === 401 || r.status === 403) { if (++ox403 >= 3) { oxDead = true; log(`Neue Export-API: kein Zugriff (${r.status}) – Freischaltung «Operations Export» der App auf developer.deere.com prüfen. Bis dahin alte Schnittstelle.`); } }
    if (r.status === 429 || r.status >= 500) return 'wait';
    delete o.covReq; return 'alt'; };
  // laufende Anfrage weiterverfolgen (gleicher Bearbeitungsstand, höchstens 2 Tage alt), sonst neu anfordern
  if (!(o.covReq && o.covReq.mod === o.modified && Date.now() - Date.parse(o.covReq.at) < 2 * 864e5)) {
    const yh = isErnte(o) ? { 'Accept-Yield-Preference': 'MASS' } : {};   // v64: Ertrag als Masse (t/ha)
    let r = await oxFetch(u, { method: 'POST', headers: { 'Content-Type': ACCEPT, 'Accept-UOM-System': 'METRIC', ...yh }, body: JSON.stringify({ exportSettings: { format: 'SHAPEFILE', shapeType: 'Point', resolution: 'EachSection', splitShapeFile: false } }) });
    if (r.status === 415) r = await oxFetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept-UOM-System': 'METRIC', ...yh }, body: JSON.stringify({ exportSettings: { format: 'SHAPEFILE', shapeType: 'Point', resolution: 'EachSection', splitShapeFile: false } }) });
    if (r.status >= 300) return fail(r, 'Anfrage');
    ox403 = 0; oxStat[r.status] = (oxStat[r.status] || 0) + 1;
    let js = null; try { js = await r.json(); } catch { }
    const loc = r.headers.get('location') || '';
    const id = (js && (js.id || js.requestId)) || (loc.match(/operationsExportRequests\/([^/?#]+)/) || [])[1];
    if (!id) { if (!covErr['neu id']) covErr['neu id'] = `${o.fieldName}: Antwort ohne Request-ID ${JSON.stringify(js || {}).slice(0, 200)}`; return 'alt'; }
    o.covReq = { id, at: new Date().toISOString(), mod: o.modified };
    return 'wait';
  }
  const r = await oxFetch(`${u}/${encodeURIComponent(o.covReq.id)}`);
  if (r.status >= 300) { if (r.status === 404) { delete o.covReq; return 'wait'; } return fail(r, 'Status'); }
  let js = null; try { js = await r.json(); } catch { }
  const stt = String(js && js.requestStatus || '').toUpperCase();
  oxStat[stt || '?'] = (oxStat[stt || '?'] || 0) + 1;
  if (stt === 'FAILURE') { delete o.covReq; return { none: 'export-fehler' }; }
  if (stt !== 'SUCCESSFUL') return 'wait';
  const bufs = [];
  for (const f of (js.files || [])) {
    if (!f || !f.presignedUri) continue;
    const d = await fetch(f.presignedUri); const b = Buffer.from(await d.arrayBuffer());
    if (d.status === 200 && b[0] === 0x50 && b[1] === 0x4b) bufs.push(b);
    else if (!covErr['neu download']) covErr['neu download'] = `${o.fieldName}: Download ${d.status}`;
  }
  delete o.covReq; st.covApiNeu = (st.covApiNeu || 0) + 1;
  if (!bufs.length) return { none: (js.files || []).length ? 'download' : 'leer' };
  return bufs.length === 1 ? bufs[0] : bufs;
}
async function coverageRequest(o) {
  if (covDead) return { none: 'gestoppt' };
  const nx = await oxRequest(o); if (nx !== 'alt') return nx;
  const base = o.lk?.shapeFileAsync || `/fieldOps/${encodeURIComponent(o.id)}`;
  const full = /^https?:/.test(base) ? base : cfg.apiBase.replace(/\/$/, '') + base;
  const combos = /shapeType/.test(full) ? [null] : covCombo !== undefined ? [covCombo] : [{ shapeType: 'Point' }, {}, { shapeType: 'Point', resolution: 'EachSection' }];
  let r, text = '', paramFail = 0;
  for (const params of combos) {
    const u = new URL(full); if (params) for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    for (let t = 0; t < 2; t++) { r = await fetch(u, { redirect: 'manual', headers: { Authorization: 'Bearer ' + await jdAccess(), Accept: ACCEPT } }); reqCount++; if (r.status === 401 && t === 0) { st.jd.exp = 0; continue; } break; }
    if (r.status === 400) { text = await r.text().catch(() => ''); if (/param/i.test(text) && combos.length > 1) { paramFail++; continue; } }
    if (r.status < 300 || (r.status >= 300 && r.status < 400)) covCombo = params; // diese Abfrage akzeptiert John Deere
    break;
  }
  covStat[r.status] = (covStat[r.status] || 0) + 1;
  if (r.status >= 400 && r.status !== 429 && r.status < 500) {
    if (!text) text = await r.text().catch(() => '');
    if (!covErr[r.status]) covErr[r.status] = `${o.fieldName || o.id} (${String(o.start || '').slice(0, 10)}): ${text.trim().slice(0, 300) || 'ohne Meldung'}`;
    if (r.status === 401 || r.status === 403) { if (++cov403 >= 5) { covDead = true; log(`Bedeckungskarte: kein Zugriff (${r.status}) – ${covErr[r.status]}`); } }
    else cov403 = 0;
    if (paramFail === combos.length && combos.length > 1 && ++covParamFail >= 3) { covDead = true; log(`Bedeckungskarte: John Deere akzeptiert keine der Abfragen – ${covErr[400] || ''}`); }
    return { none: r.status };
  }
  cov403 = 0;
  if (r.status === 202 || r.status === 429 || r.status >= 500) return 'wait';
  const getZip = async (loc, auth) => { const d = await fetch(loc, { headers: auth ? { Authorization: 'Bearer ' + await jdAccess(), Accept: 'application/zip, */*' } : {} }); const b = Buffer.from(await d.arrayBuffer()); if (!(d.status === 200 && b[0] === 0x50 && b[1] === 0x4b) && !covErr['download']) covErr['download'] = `${o.fieldName}: Download ${d.status} ${b.slice(0, 200).toString('utf8')}`; return d.status === 200 && b[0] === 0x50 && b[1] === 0x4b ? b : null; };
  if (r.status >= 300 && r.status < 400) {
    const loc = r.headers.get('location'); if (!loc) return { none: r.status };
    const abs = new URL(loc, full).href; const z = await getZip(abs, /deere\.com$|localhost$/.test(new URL(abs).hostname)); return z || { none: 'download' };
  }
  if (r.status === 200) {
    const b = Buffer.from(await r.arrayBuffer());
    if (b[0] === 0x50 && b[1] === 0x4b) return b;
    const tx = b.toString('utf8'); let js = null; try { js = JSON.parse(tx); } catch { }
    for (const l of (js?.links || [])) if (l.uri && /^(download|file|zip|shapefile|downloadurl|result)$/i.test(l.rel || '')) { const z = await getZip(l.uri, true); if (z) return z; }
    if (/processing|pending|inprogress|in_progress|queued|running/i.test(tx)) return 'wait';
    if (!covErr['json']) covErr['json'] = `${o.fieldName}: ${tx.slice(0, 300)}`;
    return { none: 'json' };
  }
  return { none: r.status };
}
const COV_RETRY_MS = 14 * 864e5; // Arbeitsgänge ohne Karte erst nach 14 Tagen erneut fragen
// COV_G: Stand der Berechnung – Karten aus älteren Versionen (ohne virtuelle Feldgrenze) werden einmal neu geholt
const COV_G = 5; // 3 = v54 (Ellipsoid), 4 = v55 (Grenze genauer), 5 = v56 (kleine Lücken) – Karten werden einmal neu berechnet
const ERTRAG_G = 1; // v64: Ertragskarte je Ernte; Ernten ohne Ertragsraster werden einmal neu exportiert
const isHarvest = o => /harvest/i.test(String(o.type || o.fieldOperationType || o.machineType || o.adaptMachineType || ''));
// v65: Ertragskarten nur für die ausgewählten Kunden (IDs wie in jd-sync.json)
const ertragKunden = () => new Set(Array.isArray(cfg.ertragKunden) ? cfg.ertragKunden : []);
const ertragSeit = () => /^\d{4}-\d{2}-\d{2}$/.test(cfg.ertragSeit || '') ? cfg.ertragSeit : '2015-01-01';
const isErnte = o => isHarvest(o) && ertragKunden().has(o.client);
// v68: Fläche vorhanden, aber keine virtuelle Feldgrenze gespeichert (ältere Berechnung oder verlorener Cache) → einmal neu holen; gz:false = Grenze ging nicht, nicht wiederholen
const covDone = o => o.cov && o.cov.mod === o.modified && (o.cov.ha ? o.cov.g === COV_G && (!isErnte(o) || o.cov.y === ERTRAG_G) && (o.cov.gz === false || !!grenzen[o.id]) : (o.cov.at && Date.now() - Date.parse(o.cov.at) < COV_RETRY_MS));
// virtuelle Feldgrenzen (aus der Bedeckungskarte) getrennt gespeichert und als eigene Datei in die Dropbox – hält jd-arbeiten.json klein
let grenzen = load('bedeckung-grenzen.json', {});
const arbCache = () => { try { return (load('arbeiten.json', null) || {}).ops; } catch { return null; } };
async function coverageAreas(list, maxWaitMs = 20 * 60 * 1000) {
  covCombo = st.covCombo; covDead = false; covStat = {}; covErr = {}; cov403 = 0; covParamFail = 0; oxDead = false; ox403 = 0; oxStat = {};
  // zuerst Arbeitsgänge ohne Maschinenfläche, dann die neuesten
  const yPrio = o => covAbsturz[o.id] && covAbsturz[o.id].mod === o.modified ? 2 : isErnte(o) && !(o.cov && o.cov.y === ERTRAG_G) ? 0 : 1;   // v71: gewünschte Ertragskarten zuerst · v73: nach einem Absturz zuletzt
  let pending = list.slice().sort((a, b) => ((yPrio(a) === 2) - (yPrio(b) === 2) || (areaFromMeas(a.measurements) == null ? 0 : 1) - (areaFromMeas(b.measurements) == null ? 0 : 1)) || (yPrio(a) - yPrio(b)) || String(b.start || '').localeCompare(String(a.start || ''))), first = true, ok = 0, none = 0; const end = Date.now() + maxWaitMs;
  if (pending.length) log(`Bedeckungskarte: ${pending.length} Arbeitsgänge werden abgefragt (Fläche ohne Überlappungen, virtuelle Feldgrenze)`);
  while (pending.length && Date.now() < end && !covDead) {
    if (!first) await sleep(5000); first = false;
    const still = [];
    for (const o of pending) {
      if (covDead || Date.now() > end) { still.push(o); continue; }
      if (st.arbProgress) st.arbProgress.done++;
      const ab = covAbsturz[o.id]; if (ab && ab.mod === o.modified && ab.n >= 2) { covErr.absturz = covErr.absturz || `${o.fieldName}: übersprungen (Dienst ist ${ab.n}× dabei abgestürzt)`; none++; continue; }
      let res = null; try { res = await coverageRequest(o); } catch (e) { covErr.netz = covErr.netz || `${o.fieldName}: ${e.message}`; res = { none: 'netz' }; }
      if (res === 'wait') { still.push(o); continue; }
      if (Array.isArray(res)) { // mehrere Dateien: die mit der grössten Fläche (Export ist ungeteilt angefordert, sollte selten vorkommen)
        let best = null; for (const b of res) { try { const c = coverageCalc(b); if (c && (!best || c.ha > best.c.ha)) best = { b, c }; } catch { } }
        res = best ? best.b : { none: 'leer' };
      }
      if (Buffer.isBuffer(res)) save(COV_AKTIV, { id: o.id, mod: o.modified, name: o.fieldName, datum: String(o.start || '').slice(0, 10), mb: Math.round(res.length / 1048576 * 10) / 10 });
      let ha = null, grz = null, zf = null; if (Buffer.isBuffer(res)) { try { zf = await covFiles(res); } catch (e) { covErr.lesen = covErr.lesen || `${o.fieldName}: ${e.message}`; } } // v74: nur einmal entpacken
      if (zf) { try { const c = coverageCalc(zf); if (c) { ha = c.ha; grz = c.grz; } } catch (e) { covErr.lesen = covErr.lesen || `${o.fieldName}: ${e.message}`; } }
      let yOk = false;
      if (zf && isErnte(o)) { try { const E = ertragCalc(zf); if (E) { ertrag[o.id] = { mod: o.modified, up: false, grid: E }; yOk = true; } else delete ertrag[o.id]; } catch (e) { covErr.ertrag = covErr.ertrag || `${o.fieldName}: ${e.message}`; } }
      zf = null; try { fs.unlinkSync(file(COV_AKTIV)); } catch { }
      if (grz) grenzen[o.id] = { mod: o.modified, grz }; else delete grenzen[o.id];
      const st0 = Buffer.isBuffer(res) ? (ha ? 'ok' : 'leer') : res && res.none;
      // gemerkt werden Karten und eindeutige «keine Karte»-Antworten; Berechtigungs- und Netzfehler werden beim nächsten Lauf neu versucht
      if (Buffer.isBuffer(res) || [404, 410, 204, 'json', 'download', 'leer', 'export-fehler'].includes(st0)) o.cov = { mod: o.modified, ha, at: new Date().toISOString(), st: st0, g: COV_G, gz: !!grz, ...(isErnte(o) ? { y: ERTRAG_G, yOk } : {}) };
      if (ha) ok++; else none++;
      if (((ok + none) % 25 === 0 || yOk) && covSave) covSave(ok + none);
    }
    pending = still;
  }
  if (covCombo !== undefined) st.covCombo = covCombo;
  if (list.length) st.covInfo = { at: new Date().toISOString(), gefragt: list.length, mitFlaeche: ok, ohneKarte: none, offen: pending.length, status: covStat, neueApi: { antworten: oxStat, gestoppt: oxDead, aus: cfg.exportApi === 'alt' }, meldungen: covErr, gestoppt: covDead };
  if (list.length) log(`Bedeckungskarte: ${ok} Flächen berechnet (Speicher ${Math.round(process.memoryUsage().rss / 1048576)} MB), ${none} ohne Karte, ${pending.length} noch in Arbeit · neue API ${Object.entries(oxStat).map(([k, v]) => `${k}×${v}`).join(', ') || '–'}${oxDead ? ' (kein Zugriff)' : ''} · alte API ${Object.entries(covStat).map(([k, v]) => `${k}×${v}`).join(', ') || '–'}`);
  for (const [k, v] of Object.entries(covErr)) log(`  Bedeckungskarte ${k}: ${v}`);
  return ok;
}
// Fläche und Quelle eines Arbeitsgangs festlegen
function setFlaeche(o) { // ohne Messwert und Bedeckungskarte bleibt die Fläche leer (keine Feldgrenze als Ersatz)
  const m = areaFromMeas(o.measurements);
  if (m != null) { o.flaeche = m; o.flaecheQuelle = 'Maschine'; return; }
  if (o.cov && o.cov.mod === o.modified && o.cov.ha) { o.flaeche = o.cov.ha; o.flaecheQuelle = 'Bedeckungskarte'; return; }
  o.flaeche = null; o.flaecheQuelle = '';
}
async function readArbeiten(d) {
  const org = cfg.orgId;
  let arb = load('arbeiten.json', null);
  const seit = /^\d{4}-\d{2}-\d{2}$/.test(cfg.arbeitenSeit) ? cfg.arbeitenSeit : (new Date().getFullYear() - 1) + '-01-01';
  // komplett neu, wenn noch nichts da ist oder der Startzeitpunkt nach vorne verschoben wurde
  if (!arb || !arb.ops || (arb.seit && seit < arb.seit)) arb = { seit, ops: {}, lastOk: null };
  // täglich nur die letzten 14 Tage, alle 7 Tage komplett (erfasst auch nachträglich bearbeitete Arbeitsgänge)
  const voll = !arb.lastFull || Date.now() - Date.parse(arb.lastFull) > 7 * 864e5 || Object.values(arb.ops).some(o => o.v !== 2); // neue Version: einmal alles neu holen
  const from = (!voll && arb.lastOk) ? isoDay(Math.max(Date.parse(seit), Date.parse(arb.lastOk) - 14 * 864e5)) : seit;
  const to = isoDay(Date.now() + 864e5);
  const fieldInfo = new Map(d.fields.map(f => [f.id, f]));
  // v65: Ernten vor «seit» nur für Ertragskarten der ausgewählten Kunden (Flag nurErtrag, nicht in jd-arbeiten.json); abgewählte wieder entfernen
  const yK = ertragKunden(), ySeit = ertragSeit();
  for (const [id, o] of Object.entries(arb.ops)) if (o.nurErtrag && !(yK.has(o.client) && String(o.end || o.start || '').slice(0, 10) >= ySeit)) delete arb.ops[id];
  const clientName = new Map(d.clients.map(c => [c.id, c.name]));
  // v72: Ertrags-Kunden neu gewählt oder «ab»-Datum geändert → ihre Felder einmal ohne eTag ganz holen (eTags liefern sonst nur Änderungen)
  const ySig = [...yK].sort().join(',') + '@' + ySeit, yNeu = st.ertragSigDone !== ySig;
  if (yNeu && yK.size) { let n = 0; for (const f of d.fields) if (yK.has(f.client) && ETAGS[`ops:${org}:${f.id}`]) { delete ETAGS[`ops:${org}:${f.id}`]; n++; } log(`Ertragskarten: Auswahl geändert – ${n} Felder der ausgewählten Kunden werden ganz neu geholt`); }
  // v72: archivierte Felder der Ertrags-Kunden (ältere Ernten liegen oft dort) – nur für Ertragskarten, nicht in jd-arbeiten.json
  let archF = [];
  if (yK.size) {
    try {
      const raw = await jdAll(`/organizations/${org}/fields?recordFilter=archived&embed=clients,farms`, true), known = new Set(d.fields.map(f => f.id));
      for (const f of raw) {
        const id = idOf(f.id); if (!id || known.has(id)) continue;
        const cl = idOf(embedded(f, 'clients')[0]), fa = idOf(embedded(f, 'farms')[0]), k = d.kundenEbene === 'farms' ? fa : cl;
        if (k && yK.has(k)) archF.push({ id, name: (f.name || '').trim() + ' (archiviert)', client: k, farm: d.kundenEbene === 'farms' ? '' : fa, arch: true });
      }
      log(`Ertragskarten: ${archF.length} archivierte Felder der ausgewählten Kunden`);
    } catch (e) { log('Archivierte Felder für Ertragskarten: ' + e.message); }
  }
  const alleF = [...d.fields, ...archF];
  let neu = 0, geaendert = 0, fehler = 0, first403 = null, dateParams = st.arbDateParams !== false;
  reqCount = 0; etagStat = { neu: 0, gleich: 0, geaendert: 0, fehler: 0 };
  const nEq = await loadEquipment(org); if (nEq) log(`Maschinenliste: ${nEq} Maschinen/Geräte`);
  let fDone = 0; st.arbProgress = { phase: 'Arbeitsgänge holen', done: 0, total: alleF.length, at: new Date().toISOString() };
  const yFrueh = {}, yRoh = {};   // v71: je ausgewähltem Kunden früheste gelieferte Arbeit und Anzahl gelieferter Ernten je Jahr (Diagnose)
  await pool(alleF, 4, async f => {
    try {
    const base = `/organizations/${org}/fields/${encodeURIComponent(f.id)}/fieldOperations`;
    let list;
    try {
      if (cfg.etags !== false) list = await jdAllE(`ops:${org}:${f.id}`, base);
      else if (dateParams && !yK.has(f.client)) {
        try { list = await jdAll(`${base}?startDate=${from}T00:00:00.000Z&endDate=${to}T00:00:00.000Z`, true); }
        catch (e) { if (e.status !== 400) throw e; dateParams = st.arbDateParams = false; log('Arbeitsdaten: Datumsfilter nicht unterstützt – filtere selbst'); }
      }
      if (!list) list = await jdAll(base);
    } catch (e) { fehler++; if (e.status === 403) first403 = first403 || e; else log(`Arbeitsdaten Feld «${f.name}»: ${e.message}`); return; }
    for (const op of list) {
      const id = idOf(op.id); if (!id) continue;
      const start = op.startDate || op.startTime || null, end = op.endDate || op.endTime || null;
      if (yK.has(f.client)) { const t = (end || start || '').slice(0, 10); if (t && (!yFrueh[f.client] || t < yFrueh[f.client])) yFrueh[f.client] = t;
        if (t && isHarvest(op)) { const j = t.slice(0, 4), r = yRoh[f.client] = yRoh[f.client] || {}; r[j] = (r[j] || 0) + 1; } }
      const tag = (end || start || '9999').slice(0, 10), nurErtrag = tag < seit || !!f.arch;
      if (nurErtrag && !(yK.has(f.client) && isHarvest(op) && tag >= ySeit)) continue;
      const modified = op.modifiedTime || op.lastModifiedTime || end || '';
      const alt = arb.ops[id];
      if (alt && alt.modified === modified && alt.measurements && alt.v === 2) { if (!!alt.nurErtrag !== nurErtrag) alt.nurErtrag = nurErtrag || undefined; continue; } // unverändert
      // zusätzliche Angaben über die Verknüpfungen: Maschinen, Fahrer, Produkte, Sorten
      const extra = {};
      for (const l of (op.links || [])) {
        if (!EXTRA_REL.test(l.rel || '') || /measurement|self|field|shape|boundar/i.test(l.rel)) continue;
        try { const j = await jdAll(l.uri); extra[l.rel] = stripLinks(j); } catch (e) { if (e.status !== 403 && e.status !== 404) log(`Arbeitsdaten ${l.rel} ${id}: ${e.message}`); } // 404 = für diesen Arbeitsgang nicht vorhanden
      }
      let measurements = null;
      const lk = {}; for (const l of (op.links || [])) if (l.rel === 'shapeFileAsync' || AREA_LINKS.includes(l.rel)) lk[l.rel] = l.uri;
      try {
        const mu = link(op, 'measurementTypes') || `/fieldOperations/${encodeURIComponent(id)}/measurementTypes`;
        measurements = stripLinks(await jdAll(mu));
      } catch (e) { if (e.status !== 403) log(`Arbeitsdaten Messwerte ${id}: ${e.message}`); }
      if (areaFromMeas(measurements) == null) { const fb = await areaFallback(lk); if (fb.length) measurements = [...(measurements || []), ...fb]; }
      arb.ops[id] = { v: 2, nurErtrag: nurErtrag || undefined, lk, machines: machinesOf(op, extra), cov: alt && alt.cov && alt.cov.mod === modified ? alt.cov : undefined,
        id, field: f.id, fieldName: f.name, client: f.client, clientName: clientName.get(f.client) || '', farm: f.farm,
        type: op.fieldOperationType || op.type || '', cropSeason: op.cropSeason ?? null, crop: op.cropName || op.crop || null,
        machineType: op.adaptMachineType || null, start, end, modified,
        measurements, extra, rels: (op.links || []).map(l => l.rel), raw: stripLinks(op)
      };
      alt ? geaendert++ : neu++;
    }
    } finally { fDone++; st.arbProgress.done = fDone; if (fDone % 50 === 0) { log(`Arbeitsdaten: ${fDone} von ${alleF.length} Feldern · ${reqCount} Abfragen`); saveSt(); } }
  });
  if (first403 && fehler === d.fields.length) throw Object.assign(new Error('Keine Berechtigung für Arbeitsdaten (403). In der John-Deere-App die Arbeitsdaten-Schnittstelle (ag2) freischalten und in jd-sync neu bei John Deere anmelden.'), { status: 403 });
  if (first403) log(`Arbeitsdaten: bei ${fehler} Feldern kein Zugriff (403)`);
  etagSave(); st.etagArb = etagTxt(); log(`Arbeitsgänge ${st.etagArb} · ${reqCount} Abfragen`);
  st.ertragRoh = { at: new Date().toISOString(), frueh: yFrueh, ernten: yRoh, archiviert: archF.length }; st.ertragSigDone = ySig;
  // Felder/Mandanten-Namen nachführen (Umbenennungen in MyJohnDeere)
  for (const o of Object.values(arb.ops)) { const fi = fieldInfo.get(o.field); if (fi) { o.fieldName = fi.name; o.client = fi.client; o.clientName = clientName.get(fi.client) || o.clientName; } }
  if (voll) for (const o of Object.values(arb.ops)) o.v = 2; // nicht mehr gelieferte Arbeitsgänge lösen keinen Volllauf mehr aus
  arb.lastOk = new Date().toISOString(); arb.seit = seit; if (voll) arb.lastFull = arb.lastOk;
  const flaechen = () => { const q = { Maschine: 0, Bedeckungskarte: 0, '': 0 }; for (const o of Object.values(arb.ops)) { setFlaeche(o); if (!o.nurErtrag) q[o.flaecheQuelle || '']++; } st.flaechen = { maschine: q.Maschine, bedeckung: q.Bedeckungskarte, ohne: q[''] }; return q; };
  // 1. Zwischenstand sofort speichern und in die Dropbox legen (Maschinenflächen sind damit schon in der IM-Verwaltung)
  let q = flaechen(); save('arbeiten.json', arb);
  log(`Flächen aus Maschinendaten: ${q.Maschine} Arbeitsgänge, ${q['']} ohne – Zwischenstand in die Dropbox`);
  try { await writeArbeiten(arb); } catch (e) { log('Arbeitsdaten Zwischenstand: ' + e.message); }
  // 2. Bedeckungskarte für alle Arbeitsgänge: Fläche ohne Überlappungen («ha bedeckt») und virtuelle Feldgrenze; ersetzt auch fehlende Maschinenfläche
  //    (pro Lauf höchstens 20 Minuten; Rest beim nächsten Abgleich, ohne Maschinenfläche zuerst)
  const ohne = Object.values(arb.ops).filter(o => !covDone(o));
  st.arbProgress = { phase: 'Bedeckungskarten', done: 0, total: ohne.length, at: new Date().toISOString() }; saveSt();
  let lastUp = Date.now();
  covSave = async n => { flaechen(); save('arbeiten.json', arb); save('bedeckung-grenzen.json', grenzen); save('ertrag.json', ertrag); if (Date.now() - lastUp > 5 * 60 * 1000) { lastUp = Date.now(); log(`Bedeckungskarte: ${n} von ${ohne.length} bearbeitet · Speicher ${Math.round(process.memoryUsage().rss / 1048576)} MB – Zwischenstand in die Dropbox`); try { await writeArbeiten(arb); } catch { } } };
  const nCov = cfg.bedeckung === false ? 0 : await coverageAreas(ohne);
  covSave = null;
  q = flaechen();
  log(`Flächen: ${q.Maschine} Maschine, ${q.Bedeckungskarte} Bedeckungskarte${nCov ? ` (${nCov} neu berechnet)` : ''}, ${q['']} ohne Fläche`);
  for (const id of Object.keys(grenzen)) if (!arb.ops[id] || grenzen[id].mod !== arb.ops[id].modified) delete grenzen[id];
  for (const id of Object.keys(ertrag)) if (!arb.ops[id] || ertrag[id].mod !== arb.ops[id].modified || !isErnte(arb.ops[id])) delete ertrag[id];
  save('arbeiten.json', arb); save('bedeckung-grenzen.json', grenzen); save('ertrag.json', ertrag); st.arbProgress = null;
  return { arb, neu, geaendert, fehler, from, voll, requests: reqCount };
}

/* ---------- v64: Ertragskarten ----------
   Aus dem Punkt-Export einer Ernte (gleiche Datei wie die Bedeckungskarte) ein Raster von 5 m: je Zelle flächengewichteter Ø-Ertrag
   (VRYIELDMAS in t/ha, sonst VRYIELDVOL), Ausreisser (Anfahren, Vorgewende, Füllstandswechsel) über Median-Grenzen und 2-%-/98-%-Quantile entfernt.
   Dropbox: /jd-ertrag/<Arbeitsgang>.json (Raster) und /jd-ertrag/index.json (Liste aller Ernten) für IM-Applikationskarten. */
let ertrag = load('ertrag.json', {});
const ertragDir = () => cfg.ertragPfad || '/jd-ertrag';
const YCELL = 5;
function ertragCalc(zipBuf) {
  const files = shpFiles(zipBuf), names = Object.keys(files);
  const shpN = names.find(n => /\.shp$/i.test(n)), dbfN = names.find(n => /\.dbf$/i.test(n)), jsN = names.find(n => /\.json$/i.test(n));
  if (!shpN || !dbfN || !files[shpN] || !files[dbfN]) return null;
  const A = dbfCols(files[dbfN], ['VRYIELDMAS', 'VRYIELDVOL', 'MOISTURE', 'SWATHWIDTH', 'DISTANCE']);
  const has = c => A[c] && A[c].some(v => v > 0);
  const col = has('VRYIELDMAS') ? 'VRYIELDMAS' : has('VRYIELDVOL') ? 'VRYIELDVOL' : null; if (!col) return null;
  // Einheit aus der beigelegten .json (Metadaten), sonst geschätzt
  let unitRaw = '';
  if (jsN && files[jsN]) { const tx = files[jsN].toString('utf8'), i = tx.indexOf(col); if (i >= 0) { const m = /"(?:unit|Unit|unitId|UnitOfMeasure|uom)"\s*:\s*"([^"]+)"/.exec(tx.slice(i, i + 400)); if (m) unitRaw = m[1]; } }
  // v74: Punkte in Typed Arrays (vorher je Punkt ein JS-Array → bei grossen Ernten mehrere hundert MB)
  const I = shpIndex(files[shpN]), SB = I.shp;
  let np = 0;
  for (let i = 0; i < I.n; i++) { const o = I.off[i], L = I.len[i], t = L >= 4 ? SB.readInt32LE(o) : 0; if ([1, 11, 21].includes(t)) np++; else if ([8, 18, 28].includes(t) && L >= 40) np += SB.readInt32LE(o + 36); }
  const PX = new Float64Array(np), PY = new Float64Array(np), PV = new Float64Array(np), PW = new Float64Array(np), PM = new Float64Array(np); let npt = 0;
  const add = (x, y, v, w, m) => { if (npt >= np) return; PX[npt] = x; PY[npt] = y; PV[npt] = v; PW[npt] = w; PM[npt++] = m; };
  for (let i = 0; i < I.n && i < A.n; i++) {
    if (A.del[i]) continue; const o = I.off[i], L = I.len[i], t = L >= 4 ? SB.readInt32LE(o) : 0, v = A[col][i];
    if (!(v > 0)) continue; const w = (A.SWATHWIDTH[i] > 0 ? A.SWATHWIDTH[i] : 1) * (A.DISTANCE[i] > 0 && A.DISTANCE[i] < 50 ? A.DISTANCE[i] : 1);
    if (A.DISTANCE[i] > 50) continue;
    if ([1, 11, 21].includes(t) && L >= 20) add(SB.readDoubleLE(o + 4), SB.readDoubleLE(o + 12), v, w, A.MOISTURE[i]);
    else if ([8, 18, 28].includes(t) && L >= 40) { const m = SB.readInt32LE(o + 36); for (let q = 0; q < m && 40 + 16 * q + 16 <= L; q++) add(SB.readDoubleLE(o + 40 + 16 * q), SB.readDoubleLE(o + 48 + 16 * q), v, w, A.MOISTURE[i]); }
  }
  if (npt < 20) return null;
  const sorted = PV.slice(0, npt).sort(), qn = f => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))];
  const med = qn(0.5), lo = Math.max(qn(0.02), med * 0.3), hi = Math.min(qn(0.98), med * 2.5);
  // Umrechnung in t/ha (Masse); Volumen bleibt in der gelieferten Einheit
  let unit = col === 'VRYIELDMAS' ? 't/ha' : 'l/ha', f = 1; const u = unitRaw.toLowerCase();
  if (col === 'VRYIELDMAS') { if (/^kg1ha-1|kg\/ha/.test(u)) f = 0.001; else if (/^lb1ac-1|lb\/ac/.test(u)) f = 0.00112085; else if (/^(ton|t)1ha-1|t\/ha/.test(u)) f = 1; else if (!u && med > 300) f = 0.001; }
  else { if (/bu1ac-1|bu\/ac/.test(u)) unit = 'bu/ac'; else if (/^l1ha-1|l\/ha/.test(u)) unit = 'l/ha'; else if (u) unit = unitRaw; }
  let sx = 0, sy = 0; for (let i = 0; i < npt; i++) { sx += PX[i]; sy += PY[i]; }
  const lonC = sx / npt, latC = sy / npt, { kx, ky } = geoK(latC);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < npt; i++) { const qx = PX[i], qy = PY[i]; if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy; }
  const dlon = YCELL / kx, dlat = YCELL / ky;
  // Raster an einem festen Gitter ausrichten (gleiche Zellen für alle Ernten eines Feldes)
  const lon0 = Math.floor(x0 / dlon) * dlon, lat1 = Math.ceil(y1 / dlat) * dlat;
  const w = Math.ceil((x1 - lon0) / dlon) + 1, h = Math.ceil((lat1 - y0) / dlat) + 1;
  if (w * h > 400000) return null;
  const S = new Float64Array(w * h), W = new Float64Array(w * h), MS = new Float64Array(w * h), MW = new Float64Array(w * h);
  let n = 0;
  for (let p = 0; p < npt; p++) {
    const qv = PV[p], qw = PW[p], qm = PM[p];
    if (qv < lo || qv > hi) continue;
    const i = Math.floor((PX[p] - lon0) / dlon), j = Math.floor((lat1 - PY[p]) / dlat); if (i < 0 || j < 0 || i >= w || j >= h) continue;
    const k = j * w + i; S[k] += qv * qw; W[k] += qw; n++;
    if (qm > 0 && qm < 60) { MS[k] += qm * qw; MW[k] += qw; }
  }
  const vals = new Array(w * h).fill(null); let tS = 0, tW = 0, tm = 0, tmw = 0, cells = 0;
  for (let k = 0; k < w * h; k++) if (W[k] > 0) { const v = S[k] / W[k] * f; vals[k] = Math.round(v * 100) / 100; tS += S[k] * f; tW += W[k]; cells++; if (MW[k]) { tm += MS[k]; tmw += MW[k]; } }
  if (!cells) return null;
  return { v: 1, cell: YCELL, lon0: +lon0.toFixed(8), lat0: +lat1.toFixed(8), dlon: +dlon.toPrecision(10), dlat: +dlat.toPrecision(10), w, h, vals, unit, spalte: col,
    mittel: Math.round(tS / tW * 100) / 100, feuchte: tmw ? Math.round(tm / tmw * 10) / 10 : null, punkte: n, zellen: cells };
}
async function writeErtrag(arb) {
  const ids = Object.keys(ertrag).filter(id => arb.ops[id] && isErnte(arb.ops[id])); if (!ids.length && !st.ertragIndex) return;
  let neu = 0;
  for (const id of ids) { const e = ertrag[id]; if (e.up) continue; await dbxUpload(`${ertragDir()}/${id}.json`, JSON.stringify({ format: 'jd-ertrag', id, ...e.grid })); e.up = true; neu++; }
  const index = ids.map(id => { const o = arb.ops[id], g = ertrag[id].grid; return { id, field: o.field, fieldName: o.fieldName, client: o.client, clientName: o.clientName,
    crop: o.crop || (o.cropSeason ? '' : ''), cropSeason: o.cropSeason ?? null, start: o.start, end: o.end, ha: o.cov && o.cov.ha || o.flaeche || null, mittel: g.mittel, einheit: g.unit, feuchte: g.feuchte, zellen: g.zellen }; })
    .sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
  await dbxUpload(`${ertragDir()}/index.json`, JSON.stringify({ format: 'jd-ertrag-index', v: 1, dienst: VERSION, stand: new Date().toISOString(), zelle: YCELL, ernten: index }));
  st.ertragIndex = index.length; save('ertrag.json', ertrag);
  // v71: Übersicht je ausgewähltem Kunden
  const diag = {};
  for (const o of Object.values(arb.ops)) {
    if (!isErnte(o)) continue;
    const k = diag[o.client] = diag[o.client] || { name: o.clientName, jahre: {}, total: 0, karte: 0, warten: 0, ohne: 0 };
    const j = String(o.end || o.start || '').slice(0, 4) || '?'; k.jahre[j] = (k.jahre[j] || 0) + 1; k.total++;
    if (ertrag[o.id]) k.karte++; else if (o.cov && o.cov.y === ERTRAG_G) k.ohne++; else k.warten++;
  }
  st.ertragDiag = diag;
  if (neu) log(`Ertragskarten: ${neu} neu in die Dropbox (${index.length} Ernten im Verzeichnis ${ertragDir()})`);
}
/* ---------- Dropbox (App-Ordner der IM-Verwaltung) ---------- */
const b64url = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function dbxAuthUrl() {
  const verifier = b64url(crypto.randomBytes(48)), challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  st.pending.dbxVerifier = verifier; saveSt();
  const p = new URLSearchParams({ client_id: cfg.dbxAppKey, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', token_access_type: 'offline' });
  return `${DBX_AUTH}?${p}`;
}
async function dbxToken(params) {
  const r = await fetch(`${DBX_API}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cfg.dbxAppKey, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('Dropbox: ' + (j.error_description || j.error || r.status)), { status: r.status });
  st.dbx = { access: j.access_token, refresh: j.refresh_token || st.dbx?.refresh, exp: Date.now() + (j.expires_in || 14400) * 1000 }; saveSt();
}
async function dbxCode(code) {
  if (!st.pending.dbxVerifier) throw new Error('Bitte zuerst «Bei Dropbox anmelden» wählen.');
  await dbxToken({ grant_type: 'authorization_code', code: code.trim(), code_verifier: st.pending.dbxVerifier });
  delete st.pending.dbxVerifier; saveSt(); log('Dropbox: verbunden');
}
async function dbxAccess() {
  if (!st.dbx) throw new Error('Nicht mit Dropbox verbunden');
  if (st.dbx.access && st.dbx.exp - 120000 > Date.now()) return st.dbx.access;
  await dbxToken({ grant_type: 'refresh_token', refresh_token: st.dbx.refresh }); return st.dbx.access;
}
const dbxArg = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
/* v78: Dropbox-Zugriffe bei Netzfehlern («fetch failed», Verbindung abgebrochen, Zeitüberschreitung) und 429/5xx bis 3× wiederholen,
   Fehlermeldung mit Ursache (z. B. ECONNRESET, ETIMEDOUT, ENOTFOUND) statt nur «fetch failed» */
const DBX_WARTE = [15000, 45000];
const netzFehler = e => { const c = e && e.cause; const code = c && (c.code || c.name); return (e && e.name === 'TimeoutError') ? 'Zeitüberschreitung' : code ? `${e.message} (${code}${c.message && c.message !== code ? ': ' + c.message : ''})` : (e && e.message) || String(e); };
async function dbxTry(was, fn) { // fn liefert das fertige Ergebnis (inkl. Lesen der Antwort), wirft bei Fehlern
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const nochmals = i < DBX_WARTE.length && (e.wiederholen || !e.status);
      if (!nochmals) throw e.status ? e : new Error(`Dropbox: ${was} fehlgeschlagen – Netzwerk: ${netzFehler(e)}`);
      log(`Dropbox: ${was} – ${e.status ? 'Status ' + e.status : netzFehler(e)}, neuer Versuch in ${DBX_WARTE[i] / 1000} s`);
      await new Promise(r => setTimeout(r, DBX_WARTE[i]));
    }
  }
}
const dbxStatusFehler = (was, r, extra = '') => Object.assign(new Error(`Dropbox: ${was} fehlgeschlagen (${r.status})${extra}`), { status: r.status, wiederholen: r.status === 429 || r.status >= 500 });
async function dbxUpload(p, body) { // Text oder Buffer
  return dbxTry('Hochladen ' + p, async () => {
    const r = await fetch(`${DBX_CONTENT}/2/files/upload`, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxAccess(), 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': dbxArg({ path: p, mode: 'overwrite', mute: true }) }, body, signal: AbortSignal.timeout(300000) });
    if (!r.ok) throw dbxStatusFehler('Hochladen', r, ' ' + (await r.text()).slice(0, 200));
  });
}
async function dbxRequestPending() { // Anfrage «Jetzt abgleichen» aus der IM-Verwaltung?
  const r = await fetch(`${DBX_API}/2/files/get_metadata`, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxAccess(), 'Content-Type': 'application/json' }, body: JSON.stringify({ path: cfg.requestPath }) });
  if (r.status === 409) return false;
  if (!r.ok) throw new Error('Dropbox ' + r.status);
  return true;
}
async function dbxDownloadAls(p, als) { // null = nicht vorhanden; Antwort wird im Versuch ganz gelesen (Abbruch mitten im Herunterladen = neuer Versuch)
  return dbxTry('Herunterladen ' + p, async () => {
    const r = await fetch(`${DBX_CONTENT}/2/files/download`, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxAccess(), 'Dropbox-API-Arg': dbxArg({ path: p }) }, signal: AbortSignal.timeout(300000) });
    if (r.status === 409) return null;
    if (!r.ok) throw dbxStatusFehler('Herunterladen ' + p, r);
    return als === 'buf' ? Buffer.from(await r.arrayBuffer()) : r.text();
  });
}
const dbxDownload = p => dbxDownloadAls(p, 'text'); // Datei als Text
const dbxDownloadBuf = p => dbxDownloadAls(p, 'buf'); // Datei als Buffer
async function dbxList(p) { // Dateinamen in einem Ordner
  const call = (ep, body) => dbxTry('Ordner lesen ' + p, async () => { const r = await fetch(`${DBX_API}/2/files/${ep}`, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxAccess(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); if (r.status === 409) return null; if (!r.ok) throw dbxStatusFehler('Ordner lesen', r); return r.json(); });
  let j = await call('list_folder', { path: p === '/' ? '' : p }); const out = [];
  while (j) { (j.entries || []).forEach(e => e['.tag'] === 'file' && out.push(e.name)); j = j.has_more ? await call('list_folder/continue', { cursor: j.cursor }) : null; }
  return out;
}
async function dbxDelete(p) { await fetch(`${DBX_API}/2/files/delete_v2`, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxAccess(), 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p }) }); }

/* ---------- Abgleich ---------- */
// Schutz vor unvollständigen Antworten von John Deere: wechselt die Kundenebene (Betriebe ↔ Mandanten) oder fehlen plötzlich
// viele Kunden/Felder, wird die Datei NICHT geschrieben. Bleibt das Ergebnis beim nächsten Abgleich gleich, gilt es als gewollt.
function plausibel(d) {
  if (!d.clients.length || !d.fields.length) throw new Error(`Abgleich nicht übernommen: John Deere lieferte ${d.clients.length} Kunden und ${d.fields.length} Felder – die IM-Verwaltung bleibt unverändert.`);
  const L = st.lastOk; if (!L || !L.clients) return;
  const grund = [];
  if (cfg.kundenEbene === 'auto' && L.ebene && d.kundenEbene !== L.ebene) grund.push(`Kundenebene würde von ${L.ebene === 'farms' ? 'Betrieben' : 'Mandanten'} zu ${d.kundenEbene === 'farms' ? 'Betrieben' : 'Mandanten'} wechseln`);
  if (L.clients >= 5 && d.clients.length < L.clients * 0.7) grund.push(`nur noch ${d.clients.length} statt ${L.clients} Kunden`);
  if (L.fields >= 20 && d.fields.length < L.fields * 0.7) grund.push(`nur noch ${d.fields.length} statt ${L.fields} Felder`);
  if (!grund.length) { delete st.verdacht; return; }
  const key = `${d.kundenEbene}:${d.clients.length}:${d.fields.length}`;
  if (st.verdacht === key) { log(`Hinweis: ${grund.join(', ')} – beim zweiten Abgleich gleich, wird übernommen.`); delete st.verdacht; return; }
  st.verdacht = key;
  throw new Error(`Abgleich nicht übernommen: ${grund.join(', ')}. Vermutlich unvollständige Antwort von John Deere – die IM-Verwaltung bleibt unverändert. Ist die Änderung gewollt, wird sie beim nächsten Abgleich übernommen (oder «Kunden entsprechen …» fest einstellen).`);
}
async function runSync(reason, opt = {}) {
  if (st.running) return; st.running = true; saveSt();
  const t0 = Date.now(); log(`Abgleich gestartet (${reason})`);
  try {
    const d = await readJohnDeere();
    const n = d._requests; delete d._requests;
    const geo = d._geo || {}; delete d._geo;
    plausibel(d);
    await dbxUpload(cfg.syncPath, JSON.stringify(d));
    // v59: Geometrie der Vermessungen getrennt (hält jd-sync.json klein; gelesen von IM-Applikationskarten)
    try {
      await dbxUpload(cfg.feldgrenzenPath || '/jd-feldgrenzen.json', JSON.stringify({ format: 'jd-feldgrenzen', v: 1, dienst: VERSION, stand: new Date().toISOString(), kundenEbene: d.kundenEbene,
        info: 'Feldgrenzen (Vermessungen) aus MyJohnDeere je Feld-ID; geo = GeoJSON-MultiPolygon-Koordinaten [lon, lat]', fields: geo }));
      log(`Feldgrenzen mit Geometrie: ${Object.keys(geo).length} Felder → ${cfg.feldgrenzenPath || '/jd-feldgrenzen.json'}`);
    } catch (e) { log('Feldgrenzen (Geometrie) hochladen: ' + e.message); }
    st.kundenListe = d.clients.map(c => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    st.lastOk = { at: new Date().toISOString(), ebene: d.kundenEbene, clients: d.clients.length, fields: d.fields.length, withArea: d.fields.filter(f => f.flaeche != null).length };
    log(`Abgleich fertig: ${d.clients.length} Kunden (${d.kundenEbene === 'farms' ? 'Betriebe' : 'Mandanten'}), ${d.fields.length} Felder (${st.lastOk.withArea} mit Fläche) · ${n} Abfragen · ${Math.round((Date.now() - t0) / 1000)} s`);
    etagSave(); st.etagStamm = etagTxt(); log(`Kunden/Felder ${st.etagStamm}`);
    st.last = { at: new Date().toISOString(), ok: true };
    // Arbeitsdaten separat – ein Fehler hier stört den Abgleich von Mandanten/Feldern nicht
    if (cfg.arbeitenAktiv && !opt.nurStamm) await runArbeiten(d);
  } catch (e) {
    st.last = { at: new Date().toISOString(), ok: false, error: e.message };
    log('FEHLER: ' + e.message);
    st.syncFehlerInFolge = (st.syncFehlerInFolge || 0) + 1;
  } finally { st.running = false; saveSt(); }
  // v70: erst ab 3 Fehlern in Folge melden (einzelne Aussetzer bei John Deere sind normal)
  if (st.last && st.last.ok) { st.syncFehlerInFolge = 0; await tgMelden('sync', [], 'Abgleich mit MyJohnDeere').catch(() => { }); }
  else if (st.syncFehlerInFolge >= 3) await tgMelden('sync', [`mindestens 3× nacheinander fehlgeschlagen: ${st.last.error}`], 'Abgleich mit MyJohnDeere').catch(() => { });
}
async function writeArbeiten(arb) {
  // haB = Fläche aus der Bedeckungskarte ohne Überlappungen (jede Stelle einmal), unabhängig von der Maschinenfläche
  const ops = Object.values(arb.ops).filter(o => !o.nurErtrag).sort((a, b) => String(b.start || '').localeCompare(String(a.start || ''))).map(({ lk, cov, covReq, v, nurErtrag, ...o }) => {
    if (cov && cov.mod === o.modified && cov.ha) o.haB = cov.ha; if (grenzen[o.id]) o.grzB = 1; return o; });
  const gz = {}; for (const o of ops) if (grenzen[o.id]) gz[o.id] = grenzen[o.id].grz;
  try { await dbxUpload(cfg.grenzenPath || '/jd-grenzen.json', JSON.stringify({ format: 'jd-grenzen', v: 1, dienst: VERSION, stand: new Date().toISOString(), info: 'Virtuelle Feldgrenzen aus den Bedeckungskarten (GeoJSON-MultiPolygon-Koordinaten je Arbeitsgang)', ops: gz })); } catch (e) { log('Virtuelle Feldgrenzen hochladen: ' + e.message); }
  try { await writeErtrag(arb); } catch (e) { log('Ertragskarten hochladen: ' + e.message); }
  await dbxUpload(cfg.arbeitenPath, JSON.stringify({ format: 'jd-arbeiten', v: 2, dienst: VERSION, flaechen: st.flaechen || null, bedeckung: st.covInfo ? { at: st.covInfo.at, gefragt: st.covInfo.gefragt, berechnet: st.covInfo.mitFlaeche, ohneKarte: st.covInfo.ohneKarte, offen: st.covInfo.offen, gestoppt: st.covInfo.gestoppt, antworten: st.covInfo.status, meldungen: st.covInfo.meldungen } : null, stand: new Date().toISOString(), org: { id: cfg.orgId, name: cfg.orgName }, seit: arb.seit, operations: ops }));
  return ops;
}
async function runArbeiten(d) {
  const t0 = Date.now();
  try {
    if (!hasAg2()) throw new Error('Anmeldung ohne Berechtigung für Arbeitsdaten – bitte in jd-sync neu bei John Deere anmelden.');
    const r = await readArbeiten(d);
    const ops = await writeArbeiten(r.arb);
    const types = {}; ops.forEach(o => { types[o.type || '?'] = (types[o.type || '?'] || 0) + 1; });
    st.arbOk = { at: new Date().toISOString(), ops: ops.length, neu: r.neu, geaendert: r.geaendert, types, seit: r.arb.seit };
    st.arbLast = { at: new Date().toISOString(), ok: true };
    log(`Arbeitsdaten fertig: ${ops.length} Arbeitsgänge (${r.neu} neu, ${r.geaendert} geändert, ${r.voll ? 'vollständig ab' : 'ab'} ${r.from}) · ${r.requests} Abfragen · ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) {
    st.arbProgress = null;
    st.arbLast = { at: new Date().toISOString(), ok: false, error: e.message };
    log('Arbeitsdaten FEHLER: ' + e.message);
  }
}
/* ---------- Datensicherung und wöchentlicher Excel-Export ---------- */
const BACKUP_DIR = (() => { const d = process.env.BACKUP_DIR || '/backup'; try { fs.mkdirSync(d, { recursive: true }); fs.accessSync(d, fs.constants.W_OK); return d; } catch { return path.join(DATA, 'sicherungen'); } })();
const tzNow = () => { const tz = process.env.TZ || 'Europe/Zurich', n = new Date(); const day = n.toLocaleDateString('sv-SE', { timeZone: tz }); const [h, m] = n.toLocaleTimeString('de-CH', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).split(':').map(Number); const wd = new Date(day + 'T12:00:00Z').getUTCDay(); return { day, min: h * 60 + m, wd, hm: `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}` }; };
const toMinutes = t => { const m = /^(\d{1,2}):?(\d{2})$/.exec(String(t || '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
// welche Sicherungen behalten? je Tag die neueste der letzten N Tage + je Monat die erste der letzten M Monate
// v69: + je Jahr die erste der letzten J Jahre (Aufbewahrung, z.B. Rechnungen 10 Jahre) + immer die neueste (falls die Datei lange unverändert blieb)
function pruneList(names, re, keepDays, keepMonths, keepYears = 0) {
  const items = names.map(n => { const m = re.exec(n); return m ? { n, day: m[1] } : null; }).filter(Boolean).sort((a, b) => b.n.localeCompare(a.n));
  const { day: today } = tzNow(), cutDay = new Date(Date.parse(today) - keepDays * 864e5).toISOString().slice(0, 10);
  const cutMon = (() => { const d = new Date(today + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - keepMonths); return d.toISOString().slice(0, 7); })();
  const cutYear = String(+today.slice(0, 4) - keepYears);
  const keep = new Set(), seenDay = new Set(), firstOfMonth = new Map(), firstOfYear = new Map();
  if (items.length) keep.add(items[0].n);
  items.forEach(it => { if (it.day >= cutDay && !seenDay.has(it.day)) { seenDay.add(it.day); keep.add(it.n); } });
  items.slice().reverse().forEach(it => { const mo = it.day.slice(0, 7), y = it.day.slice(0, 4);
    if (keepMonths > 0 && mo >= cutMon && !firstOfMonth.has(mo)) firstOfMonth.set(mo, it.n);
    if (keepYears > 0 && y > cutYear && !firstOfYear.has(y)) firstOfYear.set(y, it.n); });
  firstOfMonth.forEach(n => keep.add(n)); firstOfYear.forEach(n => keep.add(n));
  return items.filter(it => !keep.has(it.n)).map(it => it.n);
}
const RE_JSON = /^planung_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, RE_XLSX = /^IM-Verwaltung-Daten_(\d{4}-\d{2}-\d{2})\.xlsx$/;
const RE_VM_JSON = /^vermietung_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, RE_VM_XLSX = /^IM-Vermietung-Daten_(\d{4}-\d{2}-\d{2})\.xlsx$/;
const RE_FK_XLSX = /^IM-Faktura-Daten_(\d{4}-\d{2}-\d{2})\.xlsx$/, RE_JD_ZIP = /^jd-daten_(\d{4}-\d{2}-\d{2})\.zip$/;

/* ---------- v69: Sicherungsplan – alle Datendateien der IM-Programme an einem Ort ----------
   Jede Quelle: Datei in Dropbox → täglich mit Datum auf NAS (Ordner sicherungen/<nas>) und in Dropbox (<dbx>).
   Unveränderte Dateien werden nicht nochmals abgelegt (gleicher Inhalt = gleiche Prüfsumme), die neueste bleibt immer.
   Plausibilität: fallen Einträge gegenüber der letzten Sicherung stark weg, erscheint eine Warnung (Sicherung läuft trotzdem). */
const cnt = (d, k) => ((d && d[k]) || []).filter(x => x && !x.del).length;
function sicherungsPlan() {
  const J = +cfg.behaltJahre || 0;
  return [
    { key: 'imv', name: 'IM-Verwaltung', aktiv: true, pfad: cfg.datenPfad, nas: '', dbx: cfg.sicherungDbxPfad, prefix: 'planung', re: RE_JSON, jahre: J,
      zaehl: d => ({ Aufträge: cnt(d, 'auftraege'), Kunden: cnt(d, 'kunden'), Felder: cnt(d, 'felder'), Produkte: cnt(d, 'produkte'), Parzellen: cnt(d, 'parzellen') }), haupt: ['Aufträge', 'Kunden', 'Produkte'] },
    { key: 'vm', name: 'IM-Vermietung', aktiv: !!cfg.vmAktiv, pfad: cfg.vmDatenPfad, nas: 'vermietung', dbx: cfg.vmDbxPfad, prefix: 'vermietung', re: RE_VM_JSON, jahre: J,
      zaehl: d => ({ Einsätze: cnt(d, 'einsaetze'), Kunden: cnt(d, 'kunden'), Maschinen: cnt(d, 'maschinen') }), haupt: ['Einsätze', 'Kunden'] },
    { key: 'fk', name: 'IM-Faktura', aktiv: cfg.fkAktiv !== false, pfad: cfg.fkDatenPfad || '/faktura.json', nas: 'faktura', dbx: cfg.fkDbxPfad || '/Sicherungen/Faktura', prefix: 'faktura', re: /^faktura_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/,
      jahre: Math.max(J, 10), monate: Math.max(+cfg.behaltMonate || 0, 24), // Geschäftsbücher: 10 Jahre (OR 958f)
      zaehl: d => ({ Rechnungen: ((d && d.rechnungen) || []).filter(r => r && !r.del && r.nr).length, Entwürfe: ((d && d.rechnungen) || []).filter(r => r && !r.del && !r.nr && !r.archiv).length, Kunden: cnt(d, 'kunden'), Artikel: cnt(d, 'artikel') }), haupt: ['Rechnungen', 'Kunden', 'Artikel'] },
    { key: 'ak', name: 'IM-Applikationskarten', aktiv: cfg.akAktiv !== false, pfad: cfg.akDatenPfad || '/applikationskarten.json', nas: 'applikationskarten', dbx: '/Sicherungen/Applikationskarten', prefix: 'applikationskarten', re: /^applikationskarten_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: J,
      zaehl: d => ({ Karten: ((d && d.projekte) || []).filter(p => p && !p.del).length }), haupt: ['Karten'], fehltOk: true },
    { key: 'fb', name: 'IM-Feldbereinigung', aktiv: cfg.fbAktiv !== false, pfad: '/feldbereinigung.json', nas: 'feldbereinigung', dbx: '/Sicherungen/Feldbereinigung', prefix: 'feldbereinigung', re: /^feldbereinigung_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: 0,
      zaehl: d => ({ Erledigt: Object.keys((d && d.done) || {}).length, Aufträge: ((d && d.glog) || []).length }), haupt: [], fehltOk: true },
    { key: 'vs', name: 'IM-Vermessung', aktiv: cfg.vsAktiv !== false, pfad: '/vermessung.json', nas: 'vermessung', dbx: '/Sicherungen/Vermessung', prefix: 'vermessung', re: /^vermessung_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: J,
      zaehl: d => { const g = ((d && d.grenzen) || []).filter(x => x && !x.geloescht); return { Flächen: g.filter(x => x.typ === 'flaeche').length, Linien: g.filter(x => x.typ === 'linie').length }; }, haupt: ['Flächen'], fehltOk: true },
    { key: 'tt', name: 'IM-Teile', aktiv: cfg.ttAktiv !== false, pfad: '/teile.json', nas: 'teile', dbx: '/Sicherungen/Teile', prefix: 'teile', re: /^teile_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/,
      jahre: Math.max(J, 10), monate: Math.max(+cfg.behaltMonate || 0, 24), // Abrechnungen: 10 Jahre wie IM-Faktura
      zaehl: d => ({ Bestellungen: cnt(d, 'bestellungen'), Abrechnungen: cnt(d, 'abrechnungen'), Verrechnungen: cnt(d, 'posten') }), haupt: ['Bestellungen', 'Abrechnungen'], fehltOk: true },
    { key: 'rm', name: 'IM-Rindermast', aktiv: cfg.rmAktiv !== false, pfad: '/mast.json', nas: 'mast', dbx: '/Sicherungen/Rindermast', prefix: 'mast', re: /^mast_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: J,
      zaehl: d => ({ Belege: cnt(d, 'belege'), Wägungen: cnt(d, 'waegungen') }), haupt: ['Belege', 'Wägungen'], fehltOk: true },
    { key: 'fp', name: 'IM-Flugplan', aktiv: cfg.fpAktiv !== false, pfad: '/flugplan.json', nas: 'flugplan', dbx: '/Sicherungen/Flugplan', prefix: 'flugplan', re: /^flugplan_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: 0,
      zaehl: d => ({ Routen: cnt(d, 'routen') }), haupt: [], fehltOk: true }, // Routen werden nach der Saison gelöscht: keine Warnung bei weniger
    { key: 'wx', name: 'IM-Wetter', aktiv: cfg.wxSichern !== false, pfad: '/wetter.json', nas: 'wetter', dbx: '/Sicherungen/Wetter', prefix: 'wetter', re: /^wetter_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: J,
      zaehl: d => ({ Korrekturen: cnt(d, 'korrekturen') }), haupt: [], fehltOk: true },
    { key: 'wd', name: 'Wetterdaten', aktiv: cfg.wxSichern !== false, pfad: cfg.wxDatei || '/wetter-daten.json', nas: 'wetter', dbx: '/Sicherungen/Wetter', prefix: 'wetter-daten', re: /^wetter-daten_(\d{4}-\d{2}-\d{2})_\d{4}\.json$/, jahre: J,
      zaehl: d => ({ 'Tage Meteoplug': Object.keys((d && d.mp) || {}).length, 'Tage WeatherLink': Object.keys((d && d.wl) || {}).length }), haupt: ['Tage Meteoplug'], fehltOk: true }
  ];
}
const sha = t => crypto.createHash('sha1').update(t).digest('hex');
async function sichereQuelle(q, reason) {
  const { day, hm } = tzNow(), out = [], now = new Date().toISOString();
  st.sich = st.sich || {};
  const prev = st.sich[q.key] || {};
  try {
    const text = await dbxDownload(q.pfad);
    if (text == null) {
      if (q.fehltOk) { st.sich[q.key] = { ...prev, at: now, ok: true, fehlt: true }; return { q, text: null }; }
      const names = await dbxList('/').catch(() => []);
      throw new Error(`Datei ${q.pfad} nicht gefunden${names.length ? ' – im Ordner liegen: ' + names.slice(0, 8).join(', ') : ''}`);
    }
    let data; try { data = JSON.parse(text); } catch { throw new Error(`${q.pfad} ist kein gültiges JSON – Sicherung der letzten guten Fassung bleibt erhalten`); }
    const z = q.zaehl(data), h = sha(text), warn = [];
    // Plausibilität: deutlich weniger Einträge als bei der letzten Sicherung?
    (q.haupt || []).forEach(k => { const a = (prev.z || {})[k], b = z[k]; if (a >= 5 && b < a * 0.8) warn.push(`${k}: ${a} → ${b}`); });
    if (warn.length) log(`Sicherung ${q.name}: WARNUNG deutlich weniger Einträge (${warn.join(', ')}) – bitte prüfen`);
    const counts = Object.entries(z).map(([k, v]) => `${v} ${k}`).join(' · ');
    if (prev.hash === h && prev.datei && reason !== 'manuell') {
      st.sich[q.key] = { ...prev, at: now, ok: true, unv: true, z, counts, error: null };
      log(`Sicherung ${q.name} (${reason}): unverändert seit ${new Date(prev.geaendert || prev.at).toLocaleDateString('de-CH')}`);
      return { q, text, data };
    }
    const name = `${q.prefix}_${day}_${hm}.json`, monate = q.monate ?? +cfg.behaltMonate;
    if (cfg.sicherungNas) {
      const nd = q.nas ? path.join(BACKUP_DIR, q.nas) : BACKUP_DIR; fs.mkdirSync(nd, { recursive: true }); fs.writeFileSync(path.join(nd, name), text); out.push('NAS');
      pruneList(fs.readdirSync(nd), q.re, +cfg.behaltTage, monate, q.jahre).forEach(n => { try { fs.unlinkSync(path.join(nd, n)); } catch { } });
    }
    if (cfg.sicherungDbx) {
      const dir = q.dbx.replace(/\/+$/, '');
      await dbxUpload(`${dir}/${name}`, text); out.push('Dropbox');
      for (const n of pruneList(await dbxList(dir).catch(() => []), q.re, +cfg.behaltTage, monate, q.jahre)) await dbxDelete(`${dir}/${n}`);
    }
    st.sich[q.key] = { at: now, geaendert: now, ok: true, datei: name, wo: out, kb: Math.round(text.length / 1024), hash: h, z, counts, warn: warn.length ? warn : null };
    log(`Sicherung ${q.name} (${reason}): ${name} · ${st.sich[q.key].kb} KB · ${out.join(' + ')} · ${counts}`);
    return { q, text, data };
  } catch (e) {
    st.sich[q.key] = { ...prev, at: now, ok: false, error: e.message }; log(`Sicherung ${q.name} FEHLER: ${e.message}`);
    return { q, text: null };
  }
}
// noch nicht übernommene Übergaben an IM-Faktura (/faktura-eingang) – klein, aber sonst nirgends gesichert
async function sichereEingang(reason) {
  const { day, hm } = tzNow(), now = new Date().toISOString();
  try {
    const names = (await dbxList('/faktura-eingang').catch(() => [])).filter(n => /\.json$/i.test(n));
    const files = [];
    for (const n of names) { const t = await dbxDownload('/faktura-eingang/' + n).catch(() => null); if (t != null) files.push({ name: n, data: t }); }
    const hE = sha(files.map(f => f.name + ':' + sha(f.data)).join('|')), unv = st.sich.ein && st.sich.ein.hash === hE;
    st.sich.ein = { at: now, ok: true, hash: hE, n: files.length, counts: `${files.length} wartende Übergaben`, alt: files.map(f => { try { return { id: f.name, am: JSON.parse(f.data).am, app: JSON.parse(f.data).app, kunde: (JSON.parse(f.data).kunde || {}).name }; } catch { return { id: f.name }; } }) };
    if (!files.length || (unv && reason !== 'manuell')) return;
    const zip = zipStore(files, true), name = `faktura-eingang_${day}_${hm}.zip`, re = /^faktura-eingang_(\d{4}-\d{2}-\d{2})_\d{4}\.zip$/;
    if (cfg.sicherungNas) { const nd = path.join(BACKUP_DIR, 'faktura'); fs.mkdirSync(nd, { recursive: true }); fs.writeFileSync(path.join(nd, name), zip); pruneList(fs.readdirSync(nd), re, 60, 0).forEach(n => { try { fs.unlinkSync(path.join(nd, n)); } catch { } }); }
    if (cfg.sicherungDbx) { const dir = (cfg.fkDbxPfad || '/Sicherungen/Faktura').replace(/\/+$/, ''); await dbxUpload(`${dir}/${name}`, zip); for (const n of pruneList(await dbxList(dir).catch(() => []), re, 60, 0)) await dbxDelete(`${dir}/${n}`); }
    log(`Sicherung Eingang IM-Faktura (${reason}): ${files.length} wartende Übergaben → ${name}`);
  } catch (e) { st.sich.ein = { at: now, ok: false, error: e.message }; log('Sicherung Eingang IM-Faktura FEHLER: ' + e.message); }
}
// wöchentlich: vom NAS erzeugte MyJohnDeere-Dateien + Rechen-Zwischenspeicher (ohne Zugangsdaten) als ZIP – erspart bei einem Defekt das Neuberechnen aller Bedeckungskarten
const JD_BAK_DATA = ['arbeiten.json', 'bedeckung-grenzen.json', 'grenzen.json', 'ertrag.json'];
async function sichereJd(reason) {
  const { day } = tzNow(), now = new Date().toISOString();
  try {
    const files = [];
    for (const p of [cfg.syncPath, cfg.arbeitenPath, cfg.grenzenPath || '/jd-grenzen.json', cfg.feldgrenzenPath || '/jd-feldgrenzen.json']) { const t = await dbxDownload(p).catch(() => null); if (t != null) files.push({ name: 'dropbox' + p, data: t }); }
    JD_BAK_DATA.forEach(n => { try { files.push({ name: 'nas-data/' + n, data: fs.readFileSync(file(n)) }); } catch { } });
    if (!files.length) throw new Error('keine MyJohnDeere-Dateien gefunden');
    const zip = zipStore(files, true), name = `jd-daten_${day}.zip`, W = +cfg.jdBackupWochen || 8;
    if (cfg.sicherungNas) { const nd = path.join(BACKUP_DIR, 'myjohndeere'); fs.mkdirSync(nd, { recursive: true }); fs.writeFileSync(path.join(nd, name), zip); pruneList(fs.readdirSync(nd), RE_JD_ZIP, 7 * W, 0).forEach(n => { try { fs.unlinkSync(path.join(nd, n)); } catch { } }); }
    if (cfg.sicherungDbx && cfg.jdBackupDbx !== false) { const dir = '/Sicherungen/MyJohnDeere'; await dbxUpload(`${dir}/${name}`, zip); for (const n of pruneList(await dbxList(dir).catch(() => []), RE_JD_ZIP, 7 * W, 0)) await dbxDelete(`${dir}/${n}`); }
    st.sich.jd = { at: now, ok: true, datei: name, kb: Math.round(zip.length / 1024), counts: `${files.length} Dateien` };
    log(`Sicherung MyJohnDeere-Daten (${reason}): ${name} · ${st.sich.jd.kb} KB`);
  } catch (e) { st.sich.jd = { at: now, ok: false, error: e.message }; log('Sicherung MyJohnDeere-Daten FEHLER: ' + e.message); }
}
// v70: Excel-Dateien mit den alten Namen «Lohnarbeit-Daten_…» / «IM-Verwalter-Daten_…» einmalig in «IM-Verwaltung-Daten_…» umbenennen
// (danach räumt die normale Aufbewahrung sie auf; die alten Namen brauchen keine Sonderbehandlung mehr)
const RE_XLSX_ALT = /^(?:Lohnarbeit|IM-Verwalter)-Daten_(\d{4}-\d{2}-\d{2})\.xlsx$/;
async function altExcelUmbenennen() {
  if (st.altExcelUmbenannt) return;
  let n = 0;
  try {
    const nd = path.join(BACKUP_DIR, 'excel');
    if (fs.existsSync(nd)) for (const f of fs.readdirSync(nd)) { const m = RE_XLSX_ALT.exec(f), ziel = m && `IM-Verwaltung-Daten_${m[1]}.xlsx`;
      if (m) { if (fs.existsSync(path.join(nd, ziel))) fs.unlinkSync(path.join(nd, f)); else fs.renameSync(path.join(nd, f), path.join(nd, ziel)); n++; } }
    const dir = cfg.excelPfad.replace(/\/+$/, ''), names = await dbxList(dir).catch(() => []);
    for (const f of names) { const m = RE_XLSX_ALT.exec(f); if (!m) continue; const ziel = `IM-Verwaltung-Daten_${m[1]}.xlsx`;
      if (names.includes(ziel)) await dbxDelete(`${dir}/${f}`);
      else await fetch(`${DBX_API}/2/files/move_v2`, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxAccess(), 'Content-Type': 'application/json' }, body: JSON.stringify({ from_path: `${dir}/${f}`, to_path: `${dir}/${ziel}` }) });
      n++; }
    st.altExcelUmbenannt = true; saveSt(); if (n) log(`Excel-Sicherungen mit altem Namen umbenannt: ${n}`);
  } catch (e) { log('Alte Excel-Namen umbenennen: ' + e.message); }
}
async function runBackup(reason, { excel } = {}) {
  if (st.backupRunning) return; st.backupRunning = true;
  const { day, wd } = tzNow(), wochentag = cfg.excelAktiv && wd === +cfg.excelTag;
  st.sich = st.sich || {};
  try {
    if (!st.dbx) throw new Error('Nicht mit Dropbox verbunden');
    await altExcelUmbenennen();
    const R = {};
    for (const q of sicherungsPlan().filter(q => q.aktiv)) R[q.key] = await sichereQuelle(q, reason);
    // frühere Statusfelder weiter füllen (Statusseite, status.json)
    const imv = st.sich.imv; st.backupLast = imv && imv.ok ? { at: imv.at, ok: true, name: imv.datei, wo: imv.wo, kb: imv.kb, counts: imv.counts, unv: imv.unv } : { at: new Date().toISOString(), ok: false, error: imv ? imv.error : 'nicht gesichert' };
    if (st.sich.vm) st.vmLast = st.sich.vm.ok ? { at: st.sich.vm.at, ok: true, name: st.sich.vm.datei, wo: st.sich.vm.wo, kb: st.sich.vm.kb, counts: st.sich.vm.counts } : { at: st.sich.vm.at, ok: false, error: st.sich.vm.error };
    await sichereEingang(reason);
    if (R.imv && R.imv.data && (excel || (wochentag && st.excelLastDay !== day))) await runExcel(R.imv.data, reason);
    if (R.vm && R.vm.data && (excel || (wochentag && st.vmExcelLastDay !== day))) await runVmExcel(R.vm.data, reason);
    if (R.fk && R.fk.data && (excel || (wochentag && st.fkExcelLastDay !== day))) await runFkExcel(R.fk.data, reason);
    if (cfg.jdBackupAktiv !== false && (excel || (wochentag && st.jdBakLastDay !== day))) { st.jdBakLastDay = day; await sichereJd(reason); }
    try { st.pruefung = pruefeBeziehungen(R); log(`Prüfung Datenbeziehungen: ${st.pruefung.fehler} Fehler · ${st.pruefung.hinweise} Hinweise`); } catch (e) { log('Prüfung Datenbeziehungen FEHLER: ' + e.message); }
    await schreibeStatus();
  } catch (e) {
    st.backupLast = { at: new Date().toISOString(), ok: false, error: e.message }; log('Sicherung FEHLER: ' + e.message);
  } finally { st.backupRunning = false; saveSt(); }
  await tgNachSicherung().catch(() => { });
}
// Zusammenfassung für alle Programme: Dropbox /Sicherungen/status.json (IM-Verwaltung, IM-Vermietung, IM-Faktura zeigen sie unter Mehr an)
async function schreibeStatus() {
  const L = sicherungsPlan().map(q => ({ key: q.key, name: q.name, aktiv: q.aktiv, pfad: q.pfad, ziel: q.dbx, ...pick(st.sich[q.key]) }));
  const S = { format: 'im-sicherung', v: 1, nas: VERSION, stand: new Date().toISOString(), zeit: cfg.sicherungZeit, aktiv: !!cfg.sicherungAktiv,
    plan: `täglich ${cfg.sicherungZeit} Uhr · ${cfg.behaltTage} Tage + je Monat ${cfg.behaltMonate} Monate${+cfg.behaltJahre ? ` + je Jahr ${cfg.behaltJahre} Jahre` : ''} · IM-Faktura je Jahr mind. 10 Jahre · Excel und MyJohnDeere-Daten wöchentlich (${WOCHENTAGE[+cfg.excelTag] || ''})`,
    ablage: [cfg.sicherungNas ? 'NAS' : '', cfg.sicherungDbx ? 'Dropbox' : ''].filter(Boolean),
    quellen: L, eingang: pick(st.sich.ein), jd: pick(st.sich.jd),
    excel: { imv: st.excelLast || null, vm: st.vmExcelLast || null, fk: st.fkExcelLast || null }, pruefung: st.pruefung || null };
  try { await dbxUpload((cfg.sicherungDbxPfad || '/Sicherungen').replace(/\/+$/, '') + '/status.json', JSON.stringify(S, null, 1)); } catch (e) { log('Sicherungsstatus schreiben: ' + e.message); }
}
// Statusseite: Tabelle aller Quellen
function sichTabelle() {
  const S = st.sich || {}, d = x => x ? esc(new Date(x).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })) : '–';
  const zeile = (name, x, ziel, extra = '') => `<tr><td><b>${esc(name)}</b><br><small>${esc(ziel || '')}</small></td><td>${!x || !x.at ? '<small>noch nicht gesichert</small>' : x.ok ? `<span class="ok">ok</span> ${d(x.at)}${x.unv ? `<br><small>unverändert seit ${d(x.geaendert)}</small>` : ''}${x.fehlt ? '<br><small>Datei (noch) nicht vorhanden</small>' : ''}` : `<span class="no">Fehler</span> ${d(x.at)}<br><small>${esc(x.error)}</small>`}</td><td><small>${esc(x && x.counts || '')}${x && x.kb != null ? ` · ${esc(x.kb)} KB` : ''}${x && x.warn ? `<br><span class="no">Weniger Einträge: ${esc(x.warn.join(', '))}</span>` : ''}${extra}</small></td></tr>`;
  const rows = sicherungsPlan().map(q => q.aktiv ? zeile(q.name, S[q.key], `${q.pfad} → ${q.dbx}`) : `<tr><td><b>${esc(q.name)}</b></td><td colspan="2"><small>nicht gesichert (ausgeschaltet)</small></td></tr>`).join('')
    + zeile('Eingang IM-Faktura (wartende Übergaben)', S.ein, '/faktura-eingang → Sicherungen/Faktura')
    + (cfg.jdBackupAktiv !== false ? zeile('MyJohnDeere-Daten (wöchentlich, ZIP)', S.jd, 'jd-*.json + Bedeckungs-Zwischenspeicher → Sicherungen/MyJohnDeere') : '');
  const ex = [['IM-Verwaltung', st.excelLast], ['IM-Vermietung', st.vmExcelLast], ['IM-Faktura', st.fkExcelLast]].filter(([, x]) => x).map(([n, x]) => `${esc(n)}: ${x.ok ? `<span class="ok">ok</span> ${d(x.at)} · ${esc(x.name)}` : `<span class="no">Fehler</span> ${esc(x.error)}`}`).join('<br>');
  return `<table style="width:100%;border-collapse:collapse;font-size:14px" class="sicht"><tr><th style="text-align:left">Daten</th><th style="text-align:left">Letzte Sicherung</th><th style="text-align:left">Inhalt</th></tr>${rows}</table>
<style>.sicht td,.sicht th{border-bottom:1px solid #e5e2da;padding:6px 6px;vertical-align:top}</style>${ex ? `<p><small>Excel (wöchentlich, Ordner ${esc(cfg.excelPfad)}):<br>${ex}</small></p>` : ''}`;
}
function pruefHtml() {
  const P = st.pruefung; if (!P) return '<p><small>Prüfung der Datenbeziehungen: läuft nach der nächsten Sicherung.</small></p>';
  return `<details ${P.fehler ? 'open' : ''}><summary><b>Prüfung der Datenbeziehungen</b> ${new Date(P.at).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}: ${P.fehler ? `<span class="no">${P.fehler} Fehler</span>` : '<span class="ok">keine Fehler</span>'} · ${P.hinweise} Hinweise <small>(${esc(P.geprueft.join(', '))})</small></summary>
${P.punkte.map(x => `<p style="margin:8px 0"><span class="${x.sev === 'fehler' ? 'no' : ''}">${x.sev === 'fehler' ? '⚠' : 'ℹ'} ${esc(x.prog)}: ${esc(x.titel)} (${x.n})</span><br><small>${esc(x.text)}</small><br><small>${x.items.map(esc).join(' · ')}${x.n > x.items.length ? ' …' : ''}</small></p>`).join('') || '<p><small>Alles in Ordnung.</small></p>'}</details>`;
}
function pick(o) { if (!o) return {}; const { hash, ...r } = o; return r; }
/* ---------- v70: Meldungen aufs Handy (Telegram, wie der ETA-Monitor) ----------
   Gemeldet wird nur, was Aufmerksamkeit braucht: Fehler/Warnungen der Sicherung, neue Fehler der Datenprüfung,
   wiederholte Fehler beim Abgleich mit MyJohnDeere und fehlgeschlagene Aufträge an MyJohnDeere – und wenn wieder alles in Ordnung ist.
   Unveränderte Probleme werden höchstens alle 7 Tage wiederholt. Bot-Token/Chat-ID nur in data/config.json (nie ins Repository). */
const tgOn = () => cfg.tgAktiv !== false && !!cfg.tgToken && !!cfg.tgChat;
async function tgSend(text, { force } = {}) {
  if (!force && !tgOn()) return false;
  try {
    const r = await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/bot${cfg.tgToken}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: cfg.tgChat, text: text.slice(0, 3900), disable_web_page_preview: true }) });
    if (!r.ok) throw new Error('Telegram ' + r.status + ' ' + (await r.text()).slice(0, 120));
    st.tgLast = { at: new Date().toISOString(), ok: true }; return true;
  } catch (e) { st.tgLast = { at: new Date().toISOString(), ok: false, error: e.message }; log('Telegram: ' + e.message); return false; }
}
// Meldung je Thema (key): nur bei Änderung, unverändert höchstens alle 7 Tage, «wieder ok» einmal
async function tgMelden(key, probleme, titel) {
  st.tgSig = st.tgSig || {};
  const sig = probleme.join('|'), prev = st.tgSig[key] || {}, jetzt = Date.now();
  if (!probleme.length) {
    if (prev.sig) { st.tgSig[key] = {}; saveSt(); await tgSend(`✅ ${titel}: wieder alles in Ordnung.`); }
    return;
  }
  if (prev.sig === sig && jetzt - (prev.at || 0) < 7 * 864e5) return;
  st.tgSig[key] = { sig, at: jetzt }; saveSt();
  await tgSend(`⚠ ${titel}${prev.sig === sig ? ' (Erinnerung)' : ''}\n\n${probleme.map(p => '• ' + p).join('\n')}\n\nDetails: Statusseite jd-sync bzw. IM-Verwaltung › Mehr › Datenprüfung`);
}
async function tgNachSicherung() {
  if (!tgOn()) return;
  const S = st.sich || {}, P = [];
  sicherungsPlan().filter(q => q.aktiv).forEach(q => { const x = S[q.key]; if (x && x.ok === false) P.push(`Sicherung ${q.name}: ${x.error}`); if (x && x.warn) P.push(`${q.name}: deutlich weniger Einträge (${x.warn.join(', ')})`); });
  [['ein', 'Eingang IM-Faktura'], ['jd', 'MyJohnDeere-Daten']].forEach(([k, n]) => { if (S[k] && S[k].ok === false) P.push(`Sicherung ${n}: ${S[k].error}`); });
  [['IM-Verwaltung', st.excelLast], ['IM-Vermietung', st.vmExcelLast], ['IM-Faktura', st.fkExcelLast]].forEach(([n, x]) => { if (x && x.ok === false) P.push(`Excel ${n}: ${x.error}`); });
  if (st.backupLast && st.backupLast.ok === false && !P.length) P.push('Sicherung: ' + st.backupLast.error);
  await tgMelden('sicherung', P, 'Datensicherung');
  const F = ((st.pruefung && st.pruefung.punkte) || []).filter(x => x.sev === 'fehler').map(x => `${x.prog}: ${x.titel} (${x.n})${x.items[0] ? ' – z. B. ' + x.items[0] : ''}`);
  await tgMelden('pruefung', F, 'Prüfung der Datenbeziehungen');
}

async function runVmExcel(data, reason) {
  const { day } = tzNow();
  try {
    if (!data) { const t = await dbxDownload(cfg.vmDatenPfad); if (t == null) throw new Error(`${cfg.vmDatenPfad} nicht gefunden`); data = JSON.parse(t); }
    const sheets = vmSheets(data), buf = xlsxBuffer(sheets), name = `IM-Vermietung-Daten_${day}.xlsx`, dir = cfg.excelPfad.replace(/\/+$/, '');
    await dbxUpload(`${dir}/${name}`, buf);
    for (const n of pruneList(await dbxList(dir).catch(() => []), RE_VM_XLSX, 7 * +cfg.excelBehalt, 0)) await dbxDelete(`${dir}/${n}`);
    if (cfg.sicherungNas) { const nd = path.join(BACKUP_DIR, 'excel'); fs.mkdirSync(nd, { recursive: true }); fs.writeFileSync(path.join(nd, name), buf); pruneList(fs.readdirSync(nd), RE_VM_XLSX, 7 * +cfg.excelBehalt, 0).forEach(n => { try { fs.unlinkSync(path.join(nd, n)); } catch { } }); }
    st.vmExcelLastDay = day; st.vmExcelLast = { at: new Date().toISOString(), ok: true, name, info: sheets.map(s => `${s.name} ${s.rows.length - 1}`).join(' · ') };
    log(`Excel-Export IM-Vermietung (${reason}): ${dir}/${name} · ${st.vmExcelLast.info}`);
  } catch (e) { st.vmExcelLast = { at: new Date().toISOString(), ok: false, error: e.message }; log('Excel-Export IM-Vermietung FEHLER: ' + e.message); }
  saveSt();
}
// gleiche Blätter wie «Alles als Excel» in der IM-Vermietung (Einsätze, Kunden, Maschinen)
function vmSheets(D) {
  const all = k => (D[k] || []).filter(x => x && !x.del), K = new Map(all('kunden').map(x => [x.id, x])), M = new Map(all('maschinen').map(x => [x.id, x]));
  const r2 = x => Math.round(x * 100) / 100, dt = s => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}.${m}.${y}`; };
  const numOr = v => v === '' || v == null ? '' : (isFinite(+v) ? +v : v);
  const einh = e => e.einheit || (M.get(e.maschine) || {}).einheit || 'ha';
  const preis = e => { if (e.preis != null) return e.preis; const m = M.get(e.maschine); return m && m.preis != null && (m.einheit || 'ha') === einh(e) ? m.preis : null; };
  const status = e => e.status === 'abgerechnet' ? 'abgerechnet' : e.status === 'storniert' ? 'storniert' : 'offen';
  const cnt = f => { const m = new Map(); all('einsaetze').forEach(e => m.set(e[f], (m.get(e[f]) || 0) + 1)); return m; }, uK = cnt('kunde'), uM = cnt('maschine');
  const E = all('einsaetze').sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
  return [
    { name: 'Einsätze', rows: [['Datum', 'Kd-Nr.', 'Kunde', 'Art.-Nr.', 'Maschine', 'Menge', 'Einheit', 'Preis CHF', 'Betrag CHF', 'Bemerkung', 'Quelle', 'Status', 'Abgerechnet/storniert am', 'Nicht im Rapport', 'ID'],
      ...E.map(e => { const k = K.get(e.kunde) || {}, m = M.get(e.maschine) || {}, p = preis(e); return [dt(e.datum), numOr(k.nr), k.name || '', numOr(m.artNr), m.name || '', e.menge ?? '', einh(e), p ?? '', p != null && e.menge != null ? r2(p * e.menge) : '', e.bem || '', e.quelle || '', status(e), dt(e.abgerechnetAm || e.storniertAm), e.ohneRapport ? 'ja' : '', e.id]; })] },
    { name: 'Kunden', rows: [['Kd-Nr.', 'Name', 'Strasse', 'Zusatz', 'PLZ', 'Ort', 'Telefon', 'E-Mail', 'Einsätze', 'Namensvarianten', 'Bemerkung', 'Aktiv', 'ID'],
      ...all('kunden').sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')).map(k => [numOr(k.nr), k.name || '', k.strasse || '', k.zusatz || '', k.plz || '', k.ort || '', k.tel || '', k.mail || '', uK.get(k.id) || 0, (k.aliases || []).join('; '), k.bem || '', k.aktiv === false ? 'nein' : 'ja', k.id])] },
    { name: 'Maschinen', rows: [['Art.-Nr.', 'Bezeichnung', 'Einheit', 'Preis CHF', 'Einsätze', 'Namensvarianten', 'Aktiv', 'ID'],
      ...all('maschinen').sort((a, b) => String(a.artNr).localeCompare(String(b.artNr), 'de', { numeric: true })).map(m => [numOr(m.artNr), m.name || '', m.einheit || '', m.preis ?? '', uM.get(m.id) || 0, (m.aliases || []).join('; '), m.aktiv === false ? 'nein' : 'ja', m.id])] }
  ];
}
/* ---------- v69: IM-Faktura (eigenständige App, Datei /faktura.json): wöchentliches Excel ---------- */
// Rechnungsbetrag wie IM-Faktura calc() (Positionen mit Rabatt, Rabattzeilen auf Block/alle, MWST inkl./exkl., Rundung 5 Rp.) – nur für das Excel
function fkCalc(r) {
  const R2 = n => Math.round((n + Number.EPSILON) * 100) / 100, R5 = n => Math.round((n + Number.EPSILON) * 20) / 20, inkl = !!r.inkl, rows = [], G = new Map();
  let open = 0, closed = null; const sumOf = (a, b) => R2(rows.slice(a, b).reduce((t, x) => t + (x.b || 0), 0));
  (r.pos || []).forEach((p, i) => {
    const typ = p.typ || 'pos';
    if (typ === 'pos') { const b = R2((p.menge ?? 1) * (p.preis || 0) * (1 - (p.rabatt || 0) / 100)); rows.push({ typ, b, parts: [{ satz: +p.mwst || 0, b }] }); return; }
    if (typ === 'zws') { rows.push({ typ, zws: sumOf(open, i) }); closed = [open, i]; open = i + 1; return; }
    if (typ === 'rabatt') {
      const nurText = closed && rows.slice(closed[1] + 1, i).every(x => ['text', 'titel', 'rabatt'].includes(x.typ));
      const [a, b] = p.bereich === 'alle' ? [0, i] : (nurText && !rows.slice(open, i).some(x => x.typ === 'pos') ? closed : [open, i]);
      const M = new Map(); rows.slice(a, b).forEach(x => (x.parts || []).forEach(t => M.set(t.satz, R2((M.get(t.satz) || 0) + t.b))));
      const base = R2([...M.values()].reduce((t, v) => t + v, 0));
      const tot = base ? -R2(p.proz != null && p.proz !== '' ? base * (+p.proz || 0) / 100 : Math.min(Math.abs(+p.betrag || 0), Math.abs(base)) * Math.sign(base)) : 0;
      let rest = tot; const P = [...M.entries()].filter(([, v]) => v).map(([satz, v], k, A) => { const x = k === A.length - 1 ? R2(rest) : R2(tot * v / base); rest = R2(rest - x); return { satz, b: x }; });
      rows.push({ typ, b: tot, parts: P }); return;
    }
    rows.push({ typ });
  });
  rows.forEach(x => (x.parts || []).forEach(t => G.set(t.satz, R2((G.get(t.satz) || 0) + t.b))));
  let netto = 0, mwst = 0;
  [...G.entries()].filter(([, v]) => v).forEach(([satz, sum]) => { const m = satz ? R2(inkl ? sum * satz / (100 + satz) : sum * satz / 100) : 0; mwst += m; netto += inkl ? R2(sum - m) : sum; });
  netto = R2(netto); mwst = R2(mwst); const roh = R2(netto + mwst);
  return { netto, mwst, total: r.runden5 === false ? roh : R5(roh) };
}
function fkSheets(D) {
  const all = k => (D[k] || []).filter(x => x && !x.del), K = new Map(all('kunden').map(x => [x.id, x])), r2 = x => Math.round(x * 100) / 100;
  const numOr = v => v === '' || v == null ? '' : (isFinite(+v) ? +v : v), today = tzNow().day;
  const bez = r => r2((r.zahlungen || []).reduce((t, z) => t + (+z.betrag || 0), 0)), geb = r => r2((r.mahnungen || []).reduce((t, m) => t + (+m.gebuehr || 0), 0));
  const status = (r, c) => { if (r.storno) return 'storniert'; if (!r.nr) return r.archiv ? 'Entwurf archiviert' : 'Entwurf'; const off = r2(c.total + geb(r) - bez(r)); if (off <= 0.004) return 'bezahlt'; const f = (r.mahnungen || []).length ? r.mahnungen[r.mahnungen.length - 1].faellig : r.faellig; return f && f < today ? 'überfällig' : 'offen'; };
  const R = all('rechnungen').sort((a, b) => (+a.nr || 1e9) - (+b.nr || 1e9) || String(a.datum || '').localeCompare(String(b.datum || '')));
  const rRows = R.map(r => { const c = fkCalc(r), k = K.get(r.kunde) || {}; return [numOr(r.nr), r.datum || '', numOr(k.nr), k.name || '', r.betreff || '', c.netto, c.mwst, c.total, geb(r) || '', bez(r) || '', r.nr && !r.storno ? r2(c.total + geb(r) - bez(r)) : '', r.faellig || '', status(r, c), (r.mahnungen || []).length || '', r.ref || '', r.id]; });
  return [
    { name: 'Rechnungen', rows: [['Nr.', 'Datum', 'Kd-Nr.', 'Kunde', 'Betreff (intern)', 'Netto', 'MWST', 'Total CHF', 'Gebühren', 'Bezahlt', 'Offen', 'Fällig', 'Status', 'Mahnstufe', 'QR-Referenz', 'ID'], ...rRows] },
    { name: 'Positionen', rows: [['Nr.', 'Datum Rechnung', 'Kunde', 'Datum', 'Art.-Nr.', 'Bezeichnung', 'Bemerkung', 'Menge', 'Einheit', 'Preis', 'Rabatt %', 'MWST %', 'Betrag', 'Konto', 'MWST-Code'],
      ...R.filter(r => !r.storno).flatMap(r => (r.pos || []).filter(p => (p.typ || 'pos') === 'pos').map(p => [numOr(r.nr) || 'Entwurf', r.datum || '', (K.get(r.kunde) || {}).name || '', p.datum || '', numOr(p.art), p.bez || '', p.bem || '', p.menge ?? '', p.einh || '', p.preis ?? '', p.rabatt || '', p.mwst ?? '', r2((p.menge ?? 1) * (p.preis || 0) * (1 - (p.rabatt || 0) / 100)), numOr(p.konto), p.code || '']))] },
    { name: 'Zahlungen', rows: [['Nr.', 'Kunde', 'Datum', 'Betrag', 'Konto', 'Quelle', 'Bemerkung', 'Export AgroOffice'], ...R.flatMap(r => (r.zahlungen || []).map(z => [numOr(r.nr), (K.get(r.kunde) || {}).name || '', z.datum || '', +z.betrag || 0, numOr(z.konto), z.quelle || '', z.bem || '', z.exp ? 'exportiert' : '']))] },
    { name: 'Kunden', rows: [['Kd-Nr.', 'Name', 'Zusatz', 'Strasse', 'Nr.', 'PLZ', 'Ort', 'Land', 'E-Mail', 'Telefon', 'Aktiv', 'Verknüpft IM-Verwaltung', 'Verknüpft IM-Vermietung', 'ID'],
      ...all('kunden').sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')).map(k => [numOr(k.nr), k.name || '', k.zusatz || '', k.strasse || '', k.hausnr || '', k.plz || '', k.ort || '', k.land || '', k.mail || '', k.tel || '', k.aktiv === false ? 'nein' : 'ja', (k.imvIds || []).length || '', k.vmId ? 'ja' : '', k.id])] },
    { name: 'Artikel', rows: [['Art.-Nr.', 'Bezeichnung', 'Beschreibung', 'Einheit', 'Preis CHF', 'MWST %', 'Konto', 'Aufwandkonto', 'Arbeiten IM-Verwaltung', 'Aktiv'],
      ...all('artikel').sort((a, b) => String(a.artNr).localeCompare(String(b.artNr), 'de', { numeric: true })).map(a => [numOr(a.artNr), a.bez || '', a.beschr || '', a.einheit || '', a.preis ?? '', a.mwst ?? '', numOr(a.konto), numOr(a.kontoAufw), (a.arbeiten || []).join('; '), a.aktiv === false ? 'nein' : 'ja'])] }
  ];
}
async function runFkExcel(data, reason) {
  const { day } = tzNow();
  try {
    const sheets = fkSheets(data), buf = xlsxBuffer(sheets), name = `IM-Faktura-Daten_${day}.xlsx`, dir = cfg.excelPfad.replace(/\/+$/, '');
    await dbxUpload(`${dir}/${name}`, buf);
    for (const n of pruneList(await dbxList(dir).catch(() => []), RE_FK_XLSX, 7 * +cfg.excelBehalt, 0, 10)) await dbxDelete(`${dir}/${n}`); // je Jahr eine Excel-Datei 10 Jahre
    if (cfg.sicherungNas) { const nd = path.join(BACKUP_DIR, 'excel'); fs.mkdirSync(nd, { recursive: true }); fs.writeFileSync(path.join(nd, name), buf); pruneList(fs.readdirSync(nd), RE_FK_XLSX, 7 * +cfg.excelBehalt, 0, 10).forEach(n => { try { fs.unlinkSync(path.join(nd, n)); } catch { } }); }
    st.fkExcelLastDay = day; st.fkExcelLast = { at: new Date().toISOString(), ok: true, name, info: sheets.map(s => `${s.name} ${s.rows.length - 1}`).join(' · ') };
    log(`Excel-Export IM-Faktura (${reason}): ${dir}/${name} · ${st.fkExcelLast.info}`);
  } catch (e) { st.fkExcelLast = { at: new Date().toISOString(), ok: false, error: e.message }; log('Excel-Export IM-Faktura FEHLER: ' + e.message); }
  saveSt();
}

/* ---------- v69: Prüfung der Datenbeziehungen zwischen den Programmen (läuft nach jeder Sicherung) ----------
   Liest nur – ändert nichts. Ergebnis auf der Statusseite und in /Sicherungen/status.json (IM-Verwaltung › Mehr › Datenprüfung). */
function pruefeBeziehungen(R) {
  const D = k => (R[k] && R[k].data) || null, P = D('imv'), V = D('vm'), F = D('fk'), out = [];
  const all = (d, k) => ((d && d[k]) || []).filter(x => x && !x.del), nk = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const add = (prog, sev, titel, text, items) => { if (items.length) out.push({ prog, sev, titel, text, n: items.length, items: items.slice(0, 25) }); };
  const today = tzNow().day, vorTagen = (iso, n) => iso && Date.parse(iso) < Date.now() - n * 864e5;
  const PK = new Map(all(P, 'kunden').map(k => [k.id, k])), VK = new Map(all(V, 'kunden').map(k => [k.id, k])), FKd = all(F, 'kunden'), FK = new Map(FKd.map(k => [k.id, k]));
  const FA = all(F, 'artikel'), artNr = new Map(); FA.forEach(a => { const k = String(a.artNr ?? '').trim(); if (k) artNr.set(k, [...(artNr.get(k) || []), a]); });
  const fcfg = (all(F, 'einstellungen').find(x => x.id === 'cfg') || {});
  if (F) {
    // Kunden IM-Faktura ↔ IM-Verwaltung
    if (P) {
      add('IM-Faktura', 'fehler', 'Verknüpfung zu gelöschtem Kunden der IM-Verwaltung', 'Faktura-Kunde ist mit einer Kunden-ID der IM-Verwaltung (MyJohnDeere) verknüpft, die es nicht mehr gibt – in IM-Faktura › Stammdaten › «IM-Verwaltung verknüpfen» neu zuordnen.',
        FKd.flatMap(k => (k.imvIds || []).filter(i => !PK.has(i)).map(i => `${k.name}${k.nr ? ' (' + k.nr + ')' : ''} → ${i}`)));
      const by = new Map(); FKd.forEach(k => (k.imvIds || []).forEach(i => by.set(i, [...(by.get(i) || []), k])));
      add('IM-Faktura', 'fehler', 'Ein Kunde der IM-Verwaltung bei mehreren Faktura-Kunden', 'Übergaben landen dann zufällig bei einem der beiden – Verknüpfung bei einem lösen.', [...by].filter(([, L]) => L.length > 1).map(([i, L]) => `${(PK.get(i) || {}).name || i}: ${L.map(k => k.name).join(' · ')}`));
      // Kunden, an die schon gesendet wurde, aber ohne Faktura-Kunde
      const linked = new Set([...by.keys()]), gesendet = new Map();
      all(P, 'auftraege').filter(o => o.fakt && o.kunde).forEach(o => gesendet.set(o.kunde, (gesendet.get(o.kunde) || 0) + 1));
      add('IM-Verwaltung', 'hinweis', 'An IM-Faktura gesendet, Kunde aber nicht verknüpft', 'IM-Faktura hat diesen Kunden noch keinem Faktura-Kunden zugeordnet (passiert beim nächsten Eingang automatisch über Nr./Name, sonst «IM-Verwaltung verknüpfen»).',
        [...gesendet].filter(([id]) => !linked.has(id)).map(([id, n]) => `${(PK.get(id) || {}).name || id} (${n} Aufträge)`));
    }
    // Kunden IM-Faktura ↔ IM-Vermietung
    if (V) {
      add('IM-Faktura', 'fehler', 'Verknüpfung zu gelöschtem Kunden der IM-Vermietung', 'vmId zeigt auf keinen Kunden der IM-Vermietung.', FKd.filter(k => k.vmId && !VK.has(k.vmId)).map(k => `${k.name} → ${k.vmId}`));
      add('IM-Vermietung', 'fehler', 'Verknüpfung zu gelöschtem Faktura-Kunden', 'fkId zeigt auf keinen Kunden in IM-Faktura – «⟳ Kunden aus IM-Faktura» ausführen.', [...VK.values()].filter(k => k.fkId && !FK.has(k.fkId)).map(k => `${k.name} → ${k.fkId}`));
      add('IM-Vermietung', 'hinweis', 'Verknüpfung nicht in beide Richtungen gleich', 'Kunde der IM-Vermietung zeigt auf einen Faktura-Kunden, der selbst auf einen anderen Vermietungs-Kunden zeigt.',
        [...VK.values()].filter(k => k.fkId && FK.has(k.fkId) && FK.get(k.fkId).vmId && FK.get(k.fkId).vmId !== k.id).map(k => `${k.name} ↔ ${FK.get(k.fkId).name}`));
      const byF = new Map(); [...VK.values()].filter(k => k.fkId).forEach(k => byF.set(k.fkId, [...(byF.get(k.fkId) || []), k]));
      add('IM-Vermietung', 'fehler', 'Mehrere Vermietungs-Kunden mit demselben Faktura-Kunden', 'Doppelt geführter Kunde – in der IM-Vermietung zusammenführen.', [...byF].filter(([, L]) => L.length > 1).map(([f, L]) => `${(FK.get(f) || {}).name || f}: ${L.map(k => k.name).join(' · ')}`));
    }
    // Rechnungen
    const RE = all(F, 'rechnungen'), nrs = new Map(); RE.forEach(r => { const n = String(r.nr || r.nrRes || '').trim(); if (n) nrs.set(n, [...(nrs.get(n) || []), r]); });
    add('IM-Faktura', 'fehler', 'Rechnungsnummer doppelt', 'Dieselbe Nummer (oder reservierte Nummer) bei mehreren Rechnungen – QR-Referenz wäre doppelt.', [...nrs].filter(([, L]) => L.length > 1).map(([n, L]) => `Nr. ${n}: ${L.length}×`));
    add('IM-Faktura', 'fehler', 'Rechnung ohne Kunde', 'Rechnung/Entwurf zeigt auf einen gelöschten Kunden.', RE.filter(r => !r.archiv && r.kunde && !FK.has(r.kunde)).map(r => r.nr ? `Nr. ${r.nr} vom ${r.datum || ''}` : `Entwurf vom ${r.datum || ''}`));
    const ent = RE.filter(r => !r.nr && !r.archiv && !r.storno);
    add('IM-Faktura', 'hinweis', 'Entwürfe mit Artikel-Nr., die es nicht gibt', 'Positionen mit unbekannter Art.-Nr. – beim Abschliessen fehlen Konto und MWST-Code.', ent.flatMap(r => (r.pos || []).filter(p => (p.typ || 'pos') === 'pos' && p.art && !artNr.has(String(p.art).trim())).map(p => `${(FK.get(r.kunde) || {}).name || '?'}: Art. ${p.art} ${p.bez || ''}`)));
    add('IM-Faktura', 'hinweis', 'Entwürfe für Kunden ohne vollständige Adresse', 'Ohne Strasse/PLZ/Ort gibt es keinen gültigen QR-Zahlteil.', ent.filter(r => FK.has(r.kunde) && !(FK.get(r.kunde).plz && FK.get(r.kunde).ort)).map(r => (FK.get(r.kunde) || {}).name));
    add('IM-Faktura', 'hinweis', 'Alte Entwürfe (älter als 60 Tage)', 'Noch nicht abgerechnet – abschliessen oder archivieren.', ent.filter(r => r.datum && r.datum < new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)).map(r => `${(FK.get(r.kunde) || {}).name || '?'} · ${r.datum}`));
    // Artikel
    add('IM-Faktura', 'fehler', 'Artikel-Nr. doppelt', 'Gleiche Art.-Nr. bei mehreren Artikeln – Übergaben wählen zufällig einen davon.', [...artNr].filter(([, L]) => L.filter(a => a.aktiv !== false).length > 1).map(([n, L]) => `Art. ${n}: ${L.map(a => a.bez).join(' · ')}`));
    add('IM-Faktura', 'hinweis', 'Aktive Artikel ohne Konto', 'Beim Übernehmen fragt IM-Faktura jedes Mal nach dem Konto – im Artikel speichern.', FA.filter(a => a.aktiv !== false && !a.konto).map(a => `Art. ${a.artNr ?? '–'} ${a.bez || ''}`));
    const ein = Object.assign({ artPsm: '52', artMiete: '100' }, fcfg.ein || {});
    add('IM-Faktura', 'fehler', 'Vorgabe-Artikel fehlen', 'Diese Artikel braucht der Eingang aus IM-Verwaltung/IM-Vermietung (Pflanzenschutzmittel, Maschinenmiete, Spritzarbeiten).',
      [[ein.artPsm, 'Pflanzenschutzmittel'], [ein.artMiete, 'Maschinenmiete'], ['30', 'Spritzarbeiten']].filter(([n]) => !artNr.has(String(n))).map(([n, t]) => `Art. ${n} (${t})`));
    // gesendete Übergaben, die nie angekommen sind
    const done = new Set(fcfg.einDone || []), warten = new Set(((st.sich.ein || {}).alt || []).map(x => String(x.id).replace(/\.json$/i, '')));
    if (done.size) {
      const lost = [];
      if (P) { const seen = new Set(); [...all(P, 'auftraege').map(o => o.fakt), ...all(P, 'einstellungen').filter(x => /^jdabr-/.test(x.id)).map(x => x.fakt)].filter(f => f && f.id && !seen.has(f.id) && seen.add(f.id))
        .forEach(f => { if (!done.has(f.id) && !warten.has(f.id) && f.am && !vorTagen(f.am, 60) && vorTagen(f.am, 0.05)) lost.push(`IM-Verwaltung ${new Date(f.am).toLocaleDateString('de-CH')} · ${f.id}`); }); }
      if (V) { const seen = new Set(); all(V, 'einsaetze').filter(e => e.fakt && !seen.has(e.fakt) && seen.add(e.fakt)).forEach(e => { if (!done.has(e.fakt) && !warten.has(e.fakt) && e.abgerechnetAm && e.abgerechnetAm >= new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10) && e.abgerechnetAm < today) lost.push(`IM-Vermietung ${e.abgerechnetAm} · ${e.fakt}`); }); }
      add('IM-Faktura', 'fehler', 'Gesendet, aber nie in IM-Faktura angekommen', 'Übergabe ist als «an IM-Faktura gesendet» markiert, IM-Faktura hat sie aber nicht übernommen und sie liegt nicht mehr im Eingang. Inhalt ggf. aus der Sicherung «faktura-eingang_…zip» holen oder neu senden.', lost);
    }
    add('IM-Faktura', 'hinweis', 'Übergaben warten seit über 3 Tagen im Eingang', 'IM-Faktura öffnen – der Eingang wird beim Start übernommen.', ((st.sich.ein || {}).alt || []).filter(x => vorTagen(x.am, 3)).map(x => `${x.app || ''} · ${x.kunde || ''} · ${x.am ? new Date(x.am).toLocaleDateString('de-CH') : ''}`));
  }
  if (V) {
    const VM = new Map(all(V, 'maschinen').map(m => [m.id, m]));
    add('IM-Vermietung', 'fehler', 'Einsätze ohne gültigen Kunden oder Maschine', 'Verweis auf gelöschten Kunden/Maschine.', all(V, 'einsaetze').filter(e => e.status !== 'storniert' && ((e.kunde && !VK.has(e.kunde)) || (e.maschine && !VM.has(e.maschine)))).map(e => `${e.datum || ''} · ${(VK.get(e.kunde) || {}).name || '?'} · ${(VM.get(e.maschine) || {}).name || '?'}`));
    add('IM-Vermietung', 'hinweis', 'Aktive Maschinen ohne Art.-Nr. oder Preis', 'Für Rapport und Abrechnung nötig.', [...VM.values()].filter(m => m.aktiv !== false && (!m.artNr || m.preis == null || m.preis === '')).map(m => m.name));
    add('IM-Vermietung', 'hinweis', 'Kunden nicht mit IM-Faktura verknüpft', 'Neukunden – IM-Faktura legt sie beim ersten Senden an.', [...VK.values()].filter(k => k.aktiv !== false && !k.fkId).map(k => k.name));
  }
  if (P) {
    const F2 = new Map(all(P, 'felder').map(f => [f.id, f]));
    add('IM-Verwaltung', 'fehler', 'Aufträge mit Feld eines anderen Kunden', 'Verknüpftes MyJohnDeere-Feld gehört nicht zum Kunden des Auftrags.', all(P, 'auftraege').filter(o => o.kfeld && F2.has(o.kfeld) && F2.get(o.kfeld).kunde && o.kunde && F2.get(o.kfeld).kunde !== o.kunde).map(o => `${o.nr || ''} · ${(PK.get(o.kunde) || {}).name || '?'} · Feld ${F2.get(o.kfeld).name}`));
    add('IM-Verwaltung', 'hinweis', 'Erledigte Aufträge über 90 Tage noch nicht verrechnet', 'Abrechnen oder an IM-Faktura senden.', all(P, 'auftraege').filter(o => o.status === 'erledigt' && (o.erledigtAm || o.datum) && (o.erledigtAm || o.datum) < new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)).map(o => `${o.nr || ''} · ${(PK.get(o.kunde) || {}).name || '?'} · ${o.arbeit || ''} · ${o.erledigtAm || o.datum}`));
  }
  const ord = { fehler: 0, hinweis: 1 }; out.sort((a, b) => ord[a.sev] - ord[b.sev] || a.prog.localeCompare(b.prog));
  return { at: new Date().toISOString(), fehler: out.filter(x => x.sev === 'fehler').reduce((t, x) => t + x.n, 0), hinweise: out.filter(x => x.sev === 'hinweis').reduce((t, x) => t + x.n, 0),
    geprueft: [P ? 'IM-Verwaltung' : '', V ? 'IM-Vermietung' : '', F ? 'IM-Faktura' : ''].filter(Boolean), punkte: out };
}
async function runExcel(data, reason) {
  const { day } = tzNow();
  try {
    if (!data) { const t = await dbxDownload(cfg.datenPfad); if (t == null) throw new Error(`Datendatei ${cfg.datenPfad} nicht gefunden`); data = JSON.parse(t); }
    const sheets = bakErweitern(excelSheets(data), data), buf = xlsxBuffer(sheets), name = `IM-Verwaltung-Daten_${day}.xlsx`, dir = cfg.excelPfad.replace(/\/+$/, '');
    await dbxUpload(`${dir}/${name}`, buf);
    for (const n of pruneList(await dbxList(dir), RE_XLSX, 7 * +cfg.excelBehalt, 0)) await dbxDelete(`${dir}/${n}`);
    if (cfg.sicherungNas) { const nd = path.join(BACKUP_DIR, 'excel'); fs.mkdirSync(nd, { recursive: true }); fs.writeFileSync(path.join(nd, name), buf); pruneList(fs.readdirSync(nd), RE_XLSX, 7 * +cfg.excelBehalt, 0).forEach(n => { try { fs.unlinkSync(path.join(nd, n)); } catch { } }); }
    st.excelLastDay = day; st.excelLast = { at: new Date().toISOString(), ok: true, name, info: sheets.map(s => `${s.name} ${s.rows.length - 1}`).join(' · ') };
    log(`Excel-Export (${reason}): ${dir}/${name} · ${st.excelLast.info}`);
  } catch (e) { st.excelLast = { at: new Date().toISOString(), ok: false, error: e.message }; log('Excel-Export FEHLER: ' + e.message); }
  saveSt();
}
// ---- Excel-Datei (ohne Zusatzpakete): ZIP ohne Kompression + Tabellenblätter
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files, deflate = false) { // v69: optional komprimiert (Sicherungs-ZIPs); Excel bleibt unkomprimiert
  const parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), raw = Buffer.from(f.data), crc = crc32(raw), data = deflate ? zlib.deflateRawSync(raw, { level: 6 }) : raw, meth = deflate ? 8 : 0, h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(meth, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(meth, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, data); central.push(c, name); off += 30 + name.length + data.length;
  }
  const cs = central.reduce((s, b) => s + b.length, 0), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cs, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...central, e]);
}
const xEsc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const xCol = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function xSheet(rows) {
  const w = rows[0].map((_, c) => Math.min(60, Math.max(8, ...rows.slice(0, 400).map(r => String(r[c] ?? '').length + 2))));
  const cell = (v, r, c) => v == null || v === '' ? '' : typeof v === 'number' && isFinite(v) ? `<c r="${xCol(c)}${r + 1}"${r ? '' : ' s="1"'}><v>${v}</v></c>` : `<c r="${xCol(c)}${r + 1}" t="inlineStr"${r ? '' : ' s="1"'}><is><t xml:space="preserve">${xEsc(v)}</t></is></c>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => cell(v, ri, ci)).join('')}</row>`).join('')}</sheetData>${rows.length > 1 ? `<autoFilter ref="A1:${xCol(rows[0].length - 1)}${rows.length}"/>` : ''}</worksheet>`;
}
function xlsxBuffer(sheets) {
  const names = sheets.map(s => s.name.replace(/[\[\]:*?\/\\]/g, '-').slice(0, 31)), x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zipStore([
    { name: '[Content_Types].xml', data: `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${x}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `${x}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2F6B3A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: xSheet(s.rows) }))
  ]);
}
// dieselben Tabellen wie «Alles als Excel» in der IM-Verwaltung
/* ================= Datensicherung Excel: zusätzliche Blätter (gleicher Code in der IM-Verwaltung und im NAS-Dienst) ================= */
// Arbeitet nur mit den Rohdaten D (Inhalt von planung.json), damit beide Seiten dieselbe Datei erzeugen.
const BAK_VER = 2;
function bakHelpers(D) {
  const all = k => (D[k] || []).filter(x => x && !x.del), byId = k => new Map(all(k).map(x => [x.id, x]));
  const Kd = byId('kunden'), Fd = byId('felder'), Pd = byId('produkte'), Zd = byId('parzellen');
  const r2 = x => x == null || x === '' || isNaN(+x) ? '' : Math.round(+x * 100) / 100;
  const kn = id => (Kd.get(id) || {}).name || '';
  const einst = all('einstellungen'), cfg = einst.find(x => x.id === 'cfg') || {};
  const yearRecs = pre => einst.filter(x => new RegExp(`^${pre}-\\d{4}$`).test(x.id)).sort((a, b) => b.jahr - a.jahr);
  const pName = (pid, name) => (pid && Pd.get(pid) || {}).name || name || '';
  const dt = s => s ? String(s).slice(0, 10) : '';
  return { all, Kd, Fd, Pd, Zd, r2, kn, einst, cfg, yearRecs, pName, dt };
}
// Zusätzliche Spalten im Blatt «Aufträge» (vor der ID)
const BAK_AUFTRAG_KOPF = ['Mehrtägig', 'Rübensaat Sorten (geplant)', 'Rübensaat gesät pro Sorte', 'Spritzprogramm', 'Verknüpfter JD-Arbeitsgang'];
function bakAuftragCols(a) {
  const r2 = x => x == null || x === '' ? '' : Math.round(+x * 100) / 100;
  const S = a.rsSorten || [], ist = a.rsIst || {};
  const vb = a.vbInfo ? [a.vbInfo.prog, a.vbInfo.beh].filter(Boolean).join(' › ') : '';
  return [a.mehrtag === 'arbeitszeit' ? 'in der Arbeitszeit' : a.mehrtag ? 'durchgehend' : '',
    S.map(x => `${x.name} ${r2(x.ha)} ha`).join(', '),
    S.filter(x => ist[x.sid] != null).map(x => `${x.name} ${r2(ist[x.sid])} ha`).join(', '),
    vb, a.jdLink || ''];
}
function bakSheets(D) {
  const H = bakHelpers(D), { all, Fd, r2, kn, cfg, yearRecs, pName, dt } = H, out = [];
  // Vermessungen (Feldgrenzen aus MyJohnDeere)
  const ve = [['Kunde', 'Feld', 'Vermessung', 'Fläche ha', 'bearbeitbar ha', 'Aktiv', 'Archiviert', 'Quelle', 'Signal', 'Erstellt', 'Geändert', 'Feld-ID']];
  all('felder').sort((a, b) => kn(a.kunde).localeCompare(kn(b.kunde), 'de') || String(a.name).localeCompare(String(b.name), 'de'))
    .forEach(f => (f.grenzen || []).forEach(g => ve.push([kn(f.kunde), f.name, g.name || '', r2(g.ha), r2(g.bha), g.aktiv ? 'ja' : 'nein', g.archiviert ? 'ja' : '', g.quelle || '', String(g.signal || '').replace(/^dtiSignalType/i, ''), dt(g.erstellt), dt(g.geaendert), f.id])));
  out.push({ name: 'Vermessungen', rows: ve });
  // Spritzprogramme und Vorbestellung
  const VB = yearRecs('vb'), sp = [['Erntejahr', 'Programm', 'Kultur', 'Variante', 'Behandlung', 'Stadium BBCH', 'Hinweis', 'Mittel', 'Menge/ha', 'Einheit', 'Optional', 'Zusatzfläche ha']];
  VB.forEach(r => (r.progs || []).forEach(p => { const B = p.beh || [{ name: '', mittel: p.mittel || [] }];
    B.forEach(b => { const M = b.mittel && b.mittel.length ? b.mittel : [{}]; M.forEach(m => sp.push([r.jahr, p.name, p.kultur || '', p.variante || '', b.name || '', b.stadium || '', b.hinweis || '', m.name || m.pid ? pName(m.pid, m.name) : '', r2(m.menge), m.einheit || '', m.optional ? 'ja' : '', r2(p.extraHa)])); }); }));
  out.push({ name: 'Spritzprogramme', rows: sp });
  const vo = [['Erntejahr', 'Art', 'Kunde', 'Programm', 'Parzelle', 'Artikel', 'Menge', 'Einheit']];
  VB.forEach(r => { const P = new Map((r.progs || []).map(p => [p.id, p])), R = new Map((r.rows || []).map(x => [x.id, x])), rn = x => x ? (x.kunde ? kn(x.kunde) : x.name || '') : '';
    (r.rows || []).forEach(x => (r.progs || []).forEach(p => { const L = (r.parz || {})[x.id + '|' + p.id];
      if (L && L.length) L.forEach(z => vo.push([r.jahr, 'Fläche (Parzelle)', rn(x), p.name, (H.Zd.get(z.pz) || {}).name || '', '', r2(z.ha), 'ha']));
      else { const v = ((r.fl || {})[x.id] || {})[p.id]; if (v) vo.push([r.jahr, 'Fläche', rn(x), p.name, '', '', r2(v), 'ha']); } }));
    Object.entries(r.vorrat || {}).forEach(([k, v]) => { if (v) vo.push([r.jahr, 'Vorrat', '', '', '', k.startsWith('n:') ? k.slice(2) : pName(k, (r.vnames || {})[k] || k), r2(v), (r.vunits || {})[k] || '']); });
    (r.zusatz || []).forEach(z => vo.push([r.jahr, 'Zusatzprodukt', '', '', '', pName(z.pid, z.name), r2(z.menge), z.einheit || '']));
  });
  out.push({ name: 'Vorbestellung', rows: vo });
  // Rübensamen
  const RS = yearRecs('rs'), korr = (fg, p) => (((fg / 3 - 1) * 6) + (4 * p + 4)) / (fg * 2);
  const dpha = (r, x) => { const eigen = x.lege || x.fga || x.fga === 0; let d = r.dpha || 0;
    if (eigen) { const lege = x.lege || r.lege || 17, fga = x.fga === 0 ? 0 : (x.fga || r.fga || 21); d = Math.round(2e6 / lege / 1e5 * (fga ? korr(fga, r.fgp ?? 0.2) : 1) * 100) / 100; }
    return Math.round(d * (1 + (r.ueber || 0)) * 100) / 100; };
  const rf = [['Jahr', 'Kunde', 'Legeabstand cm', 'Fahrgasse m', 'Dosen/ha', 'Sorte', 'Gruppe', 'bestellt ha', 'Dosen', 'Conviso One', 'Conviso One Abrechnung', 'Abgerechnet am', 'Saattermine', 'Bemerkung']];
  const rso = [['Jahr', 'Sorte', 'Gruppe', 'Grundpreis CHF', 'Vertriebskosten CHF', 'Preis/Dose CHF', 'Restmenge', 'Zusätzlich', 'Bestellung']];
  RS.forEach(r => { const S = r.sorten || [], sn = id => (S.find(s => s.id === id) || {}).name || '';
    (r.rows || []).forEach(x => { const d = dpha(r, x), conv = S.filter(s => s.gruppe === 'conv').reduce((t, s) => t + ((x.ha || {})[s.id] || 0), 0), cone = x.cone != null ? x.cone : conv;
      const saat = (x.saat || []).map(z => [z.d, z.ha != null ? z.ha + ' ha' : '', sn(z.sid), z.txt].filter(Boolean).join(' ')).join('; ');
      const L = S.filter(s => (x.ha || {})[s.id]);
      (L.length ? L : [null]).forEach((s, i) => rf.push([r.jahr, x.kunde ? kn(x.kunde) : x.name || '', x.lege ?? '', x.fga === 0 ? '–' : (x.fga ?? ''), d, s ? s.name : '', s ? (s.gruppe === 'conv' ? 'Conviso Smart' : 'Standard') : '',
        s ? r2(x.ha[s.id]) : '', s ? r2(x.ha[s.id] * d) : '', i ? '' : r2(cone) || '', i ? '' : (x.coneAbr ?? ''), i ? '' : dt(x.abr), i ? '' : saat, i ? '' : x.notiz || ''])); });
    const vers = s => s.versand != null ? s.versand : (r.versand || 0);
    S.forEach(s => rso.push([r.jahr, s.name, s.gruppe === 'conv' ? 'Conviso Smart' : 'Standard', r2(s.preis), r2(vers(s)), s.preis != null ? r2(s.preis * (1 + (r.mwst || 0)) + vers(s)) : '', r2((r.rest || {})[s.id]),
      (r.extra || []).filter(e => (e.d || {})[s.id]).map(e => `${e.name} ${e.d[s.id]}`).join(', '), (r.best || {})[s.id] ?? 'Vorschlag']));
    const c = r.cone || {}; rso.push([r.jahr, c.name || 'Conviso One', 'Herbizid', r2(c.preis), r2(c.versand), c.preis != null ? r2(c.preis * (1 + (r.mwst || 0)) + (c.versand || 0)) : '', r2((r.rest || {}).cone), '', (r.best || {}).cone ?? 'Vorschlag']); });
  out.push({ name: 'Rübensamen', rows: rf }, { name: 'Rübensamen Sorten', rows: rso });
  // MyJohnDeere: als abgerechnet markierte Arbeitsgänge und von Hand verknüpfte Aufträge
  const jd = [['Art', 'Arbeitsgang-ID', 'Auftrag-Nr', 'Datum', 'Auftrag-ID']];
  H.einst.filter(x => /^jdabr-/.test(x.id)).forEach(x => jd.push(['abgerechnet', x.id.slice(6), '', dt(x.am), '']));
  all('auftraege').forEach(a => { if (a.jdLink) jd.push(['verknüpft', a.jdLink, a.nr || '', '', a.id]); (a.jdUnlink || []).forEach(j => jd.push(['Verknüpfung gelöst', j, a.nr || '', '', a.id])); });
  out.push({ name: 'JD-Abrechnung', rows: jd });
  // Einstellungen (alle Geräte) und Jahreswerte der Module
  const es = [['Bereich', 'Einstellung', 'Wert']], yn = b => b ? 'ja' : 'nein';
  es.push(['Planung', 'Arbeitsbeginn', cfg.beginn || ''], ['Planung', 'Arbeitsende', cfg.ende || ''],
    ['Kalenderabo', 'eingeschaltet', yn(cfg.ics && cfg.ics.on)], ['Kalenderabo', 'Freigabelink', (cfg.ics && cfg.ics.link) || ''],
    ['Kunden', 'Parzellen-Zuweisung (Spritzen)', yn(cfg.parzZuweisung !== false)], ['Module', 'Rübensamen eingeschaltet', yn(cfg.rsOn)],
    ['MyJohnDeere', 'Organisation', cfg.jdOrg || ''], ['MyJohnDeere', 'Organisations-ID', cfg.jdOrgId || ''], ['MyJohnDeere', 'letzter Abgleich', cfg.jdStand || ''], ['MyJohnDeere', 'NAS-Dienst Version', cfg.jdDienst || ''],
    ['MyJohnDeere', 'Adresse Kunden', cfg.jdOcKunde || ''], ['MyJohnDeere', 'Adresse Felder', cfg.jdOcFeld || '']);
  RS.forEach(r => es.push([`Rübensamen ${r.jahr}`, 'Dosen/ha (Standard)', r.dpha ?? ''], [`Rübensamen ${r.jahr}`, 'MwSt %', r2((r.mwst || 0) * 100)], [`Rübensamen ${r.jahr}`, 'Vertriebskosten pro Dose CHF', r.versand ?? ''],
    [`Rübensamen ${r.jahr}`, 'Zuschlag Überlappungen %', r2((r.ueber || 0) * 100)], [`Rübensamen ${r.jahr}`, 'Legeabstand cm (Standard)', r.lege ?? ''], [`Rübensamen ${r.jahr}`, 'Fahrgassenabstand m (Standard)', r.fga ?? ''],
    [`Rübensamen ${r.jahr}`, 'Zuschlag Fahrgasse %', r2((r.fgp ?? 0.2) * 100)], [`Rübensamen ${r.jahr}`, 'Conviso One Einheiten/ha', (r.cone || {}).faktor ?? 1]));
  es.push(['Modul', 'Eigener Betrieb eingeschaltet', yn(cfg.ebOn)]);
  es.push(['Sicherung', 'Format', `Excel-Sicherung Version ${BAK_VER}`]);
  out.push({ name: 'Einstellungen', rows: es });
  return [...out, ...bakBetrieb(D, H)];
}
// Modul «Eigener Betrieb»: Daten in einstellungen «eb-stamm» und «eb-<Jahr>» (Parzellen, Fruchtfolge, Düngung, Zwischenfrüchte, Bodenproben)
function bakBetrieb(D, H) {
  const { r2, yearRecs, dt } = H, st = H.einst.find(x => x.id === 'eb-stamm'), EB = yearRecs('eb');
  if (!st && !EB.length) return [];
  const S = st || {}, P = new Map((S.parz || []).map(p => [p.id, p])), pn = id => { const p = P.get(id); return p ? [p.name, p.teil].filter(Boolean).join(' ') : ''; };
  const K = new Map((S.kulturen || []).map(k => [k.id, k])), kul = v => (K.get(v) || {}).name || v || '';
  const txt = v => v == null ? '' : Array.isArray(v) ? v.map(txt).filter(Boolean).join(', ') : typeof v === 'object' ? (v.name || v.label || JSON.stringify(v)) : v;
  const out = [];
  out.push({ name: 'Betrieb Parzellen', rows: [['Parzelle', 'Teil', 'Gruppe', 'Fläche ha', 'Feld (MyJohnDeere)', 'Aktiv', 'Notiz', 'ID'],
    ...(S.parz || []).map(p => [p.name || '', p.teil || '', p.gruppe || '', r2(p.ha), (H.Fd.get(p.feld) || {}).name || p.feld || '', p.aktiv === false ? 'nein' : 'ja', p.notiz || '', p.id])] });
  out.push({ name: 'Betrieb Kulturen', rows: [['Kultur', 'N-Bedarf kg/ha', 'Anbaupause Jahre', 'Dauerkultur', 'Farbe'],
    ...(S.kulturen || []).map(k => [k.name, k.n ?? '', k.pause ?? '', k.dauer ? 'ja' : '', k.farbe || ''])] });
  const ff = [['Jahr', 'Parzelle', 'Art', 'Kultur', 'Mischung', 'Fläche ha', 'Sorte', 'Programme', 'N-Bedarf', 'Korrektur', 'Vorkultur', 'Bemerkung', 'ID']];
  const dg = [['Jahr', 'Parzelle', 'Kultur', 'Datum', 'Dünger', 'Menge', 'Einheit', 'N je Einheit']];
  const du = [['Jahr', 'Dünger', 'Einheit', 'N je Einheit', 'Zufuhr', 'Vorrat']];
  const zf = [['Jahr', 'Typ', 'Name', 'Preis CHF', 'Rein', 'Rest', 'Bestellung', 'Fläche ha', 'Zusammensetzung']];
  EB.forEach(r => {
    const Dn = new Map((r.duenger || []).map(d => [d.id, d])), Z = r.zf || {}, Ar = new Map((Z.arten || []).map(a => [a.id, a])), Mx = new Map((Z.mix || []).map(m => [m.id, m]));
    (r.schlaege || []).forEach(z => {
      const ha = z.ha != null ? z.ha : (P.get(z.parz) || {}).ha;
      ff.push([r.jahr, pn(z.parz) || z.name || '', z.art === 'zwischen' ? 'Zwischenfrucht' : 'Hauptkultur', kul(z.kultur), (Mx.get(z.mix) || {}).name || txt(z.mix), r2(ha), z.sorte || '', txt(z.prog), z.nBed ?? '', z.korr ?? '', txt(z.vk), z.bem || '', z.id]);
      (z.gaben || []).forEach(g => { const d = Dn.get(g.d) || {}; dg.push([r.jahr, pn(z.parz) || z.name || '', kul(z.kultur), dt(g.datum), d.name || txt(g.d), r2(g.menge), d.einheit || '', d.n ?? '']); });
    });
    (r.duenger || []).forEach(d => du.push([r.jahr, d.name || '', d.einheit || '', d.n ?? '', d.zufuhr ?? '', r2(d.vorrat)]));
    (Z.arten || []).forEach(a => zf.push([r.jahr, 'Art', a.name || '', r2(a.preis), r2(a.rein), r2(a.rest), r2(a.best), '', '']));
    (Z.mix || []).forEach(m => zf.push([r.jahr, 'Mischung', m.name || '', '', '', '', '', r2(m.ha), Object.entries(m.anteile || {}).map(([id, v]) => `${(Ar.get(id) || {}).name || id} ${v}`).join(', ')]));
  });
  out.push({ name: 'Betrieb Fruchtfolge', rows: ff }, { name: 'Betrieb Düngung', rows: dg }, { name: 'Betrieb Dünger', rows: du }, { name: 'Betrieb Zwischenfrüchte', rows: zf });
  const BL = { humus: 'Humus %', ph: 'pH', kak: 'KAK', ca: 'Calcium %', mg: 'Magnesium %', k: 'Kali %', na: 'Natrium %', basen: 'Andere Basen %', h: 'H+ %', n: 'Stickstoff', s: 'Schwefel ppm', p: 'Phosphor', b: 'Bor ppm', fe: 'Eisen ppm', mn: 'Mangan ppm', cu: 'Kupfer ppm', zn: 'Zink ppm', mo: 'Molybdän ppm', co: 'Kobalt ppm', eZn: 'Empf. Zinksulfat', eB: 'Empf. Borsäure', eMo: 'Empf. Molybdän', eSalz: 'Empf. Salz' };
  const B = S.boden || [], keys = [...new Set(B.flatMap(b => Object.keys(b.w || {})))];
  out.push({ name: 'Betrieb Bodenproben', rows: [['Parzelle', 'Probe', 'Jahr', 'Labor', 'ÖLN', ...keys.map(k => BL[k] || k), 'Notiz'], ...B.map(b => [pn(b.parz), b.name || '', b.jahr || '', b.labor || '', b.oeln ? 'ja' : '', ...keys.map(k => (b.w || {})[k] ?? ''), b.notiz || ''])] });
  return out;
}
// Blatt «Aufträge» um die neuen Felder ergänzen (vor der Spalte ID) und die neuen Blätter anhängen
function bakErweitern(sheets, D) {
  const A = new Map((D.auftraege || []).map(a => [a.id, a])), sh = sheets.find(x => x.name === 'Aufträge');
  if (sh && sh.rows.length) { const i = sh.rows[0].lastIndexOf('ID'); if (i >= 0) { sh.rows[0].splice(i, 0, ...BAK_AUFTRAG_KOPF); for (let k = 1; k < sh.rows.length; k++) { const a = A.get(sh.rows[k][i]); sh.rows[k].splice(i, 0, ...(a ? bakAuftragCols(a) : BAK_AUFTRAG_KOPF.map(() => ''))); } } }
  return [...sheets, ...bakSheets(D)];
}

function excelSheets(D) {
  const all = k => (D[k] || []).filter(x => x && !x.del), byId = k => new Map(all(k).map(x => [x.id, x]));
  const Kd = byId('kunden'), Md = byId('maschinen'), Fd = byId('felder'), Pd = byId('produkte'), cfgDoc = all('einstellungen').find(x => x.id === 'cfg') || {};
  const STATUS = { offen: 'Offen', geplant: 'Geplant', erledigt: 'Erledigt', verrechnet: 'Verrechnet' }, statusOf = a => a.status || (a.datum ? 'geplant' : 'offen');
  const isSpray = a => /spritz|pflanzenschutz/i.test(a.arbeit || ''), prods = a => (a.produkte || []).filter(p => p && p.name);
  const ernte = a => { if (a.erntejahr) return a.erntejahr; const d = a.erledigtAm || a.datum; if (!d) return ''; const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 9 ? y + 1 : y; };
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de'), K = id => Kd.get(id) || {}, yn = b => b === false ? 'nein' : 'ja', r2 = x => Math.round(x * 100) / 100;
  const prodOf = p => Pd.get(p.pid) || all('produkte').find(x => x.name === p.name);
  const prodAt = (pr, iso) => { if (!pr) return {}; const v = (pr.verlauf || []).filter(e => e.ab <= (iso || '9999')).sort((a, b) => a.ab.localeCompare(b.ab)).pop(); return v ? { ...pr, ...v } : pr; };
  const dOf = a => a.erledigtAm || a.datum || a.wunsch || '';
  const ord = all('auftraege').sort((a, b) => dOf(b).localeCompare(dOf(a)));
  const use = new Map(); all('auftraege').forEach(a => { const d = a.erledigtAm || a.datum; if (!d) return; prods(a).forEach(p => { const pr = prodOf(p); if (!pr) return; const u = use.get(pr.id) || { last: '', n: 0 }; u.n++; if (d > u.last) u.last = d; use.set(pr.id, u); }); });
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'], months = m => !m || !m.length || m.length === 12 ? 'ganzes Jahr' : m.map(i => MON[i - 1]).join(', ');
  const sheets = [];
  sheets.push({ name: 'Aufträge', rows: [['Auftrag-Nr', 'Status', 'Kunde', 'Kunden-Nr', 'Arbeit', 'Kultur', 'Feld / Parzelle', 'Fläche ha', 'Fläche eff. ha', 'Wunschdatum', 'Datum', 'Startzeit', 'Dauer h', 'Stunden eff.', 'Erledigt am', 'Maschine', 'Erntejahr', 'Wasser l/ha', 'Stadium', 'Düse', 'Traktor', 'Nicht ÖLN-konform', 'Produkte', 'Bemerkung', 'ID'],
    ...ord.map(a => [a.nr, STATUS[statusOf(a)], K(a.kunde).name, K(a.kunde).nr, a.arbeit, a.kultur, a.feld || (Fd.get(a.kfeld) || {}).name || '', a.flaeche, a.flaecheEff, a.wunsch, a.datum, a.zeit, a.dauer, a.stundenEff, a.erledigtAm, (Md.get(a.maschine) || {}).name,
      isSpray(a) ? ernte(a) : '', a.wasser, a.stadium, a.duese, a.traktor, a.nichtOeln ? 'ja' : '', prods(a).map(p => `${p.name} ${p.menge ?? ''} ${p.einheit || ''}/ha`.trim()).join(', '), a.notiz, a.id])] });
  const sp = [['Auftrag-Nr', 'Datum', 'Kunde', 'Parzelle', 'Kultur', 'Erntejahr', 'Fläche ha', 'Produkt', 'Zulassung', 'Menge/ha', 'Einheit', 'Menge total', 'Nicht ÖLN-konform', 'Status', 'Auftrag-ID']];
  ord.filter(isSpray).forEach(a => prods(a).forEach(p => { const fl = a.flaecheEff ?? a.flaeche; sp.push([a.nr, dOf(a), K(a.kunde).name, a.feld, a.kultur, ernte(a), fl, p.name, prodAt(prodOf(p), a.erledigtAm || a.datum).zulassung || '', p.menge, p.einheit, p.menge != null && fl != null ? r2(p.menge * fl) : '', (p.nichtOeln || a.nichtOeln) ? 'ja' : '', STATUS[statusOf(a)], a.id]); }));
  sheets.push({ name: 'Spritzprodukte', rows: sp });
  sheets.push({ name: 'Kunden', rows: [['Name', 'Kunden-Nr', 'Anrede', 'Adresse', 'PLZ', 'Ort', 'Telefon', 'Handy', 'E-Mail', 'Spritze CHF/ha', 'Fahrer CHF/ha', 'Traktor CHF/ha', 'Mittelzuschlag', 'Aktiv', 'MyJohnDeere-Name', 'MyJohnDeere-ID', 'Notiz', 'ID'], ...all('kunden').sort(byName).map(k => [k.name, k.nr, k.anrede, k.adresse, k.plz, k.ort, k.tel, k.handy, k.mail, k.preisSpritze, k.preisFahrer, k.preisTraktor, k.zuschlag, yn(k.aktiv), k.jdName, k.jdId, k.notiz, k.id])] });
  const kn = x => K(x.kunde).name || '';
  sheets.push({ name: 'Felder', rows: [['Kunde', 'Feld', 'Betrieb', 'Fläche ha', 'Aktiv', 'MyJohnDeere-ID', 'ID'], ...all('felder').sort((a, b) => kn(a).localeCompare(kn(b), 'de') || byName(a, b)).map(f => [kn(f), f.name, f.betrieb, f.flaeche, yn(f.aktiv), f.jdId, f.id])] });
  sheets.push({ name: 'Parzellen', rows: [['Kunde', 'Parzelle', 'Kultur', 'Fläche ha', 'Feld (MyJohnDeere)', 'Aktiv', 'ID'], ...all('parzellen').sort((a, b) => kn(a).localeCompare(kn(b), 'de') || byName(a, b)).map(p => [kn(p), p.name, p.kultur, p.flaeche, (Fd.get(p.feldId) || {}).name || '', yn(p.aktiv), p.id])] });
  sheets.push({ name: 'Produkte', rows: [['Produkt', 'Zulassung', 'Einheit', 'Preis CHF', 'Inventar', 'Wert CHF', 'Inventar erfasst am', 'Zuletzt verwendet', 'Einsätze', 'Aktuell', 'ID'], ...all('produkte').sort(byName).map(p => [p.name, p.zulassung, p.einheit, p.preis, p.inventar, p.inventar > 0 ? r2(p.inventar * (p.preis || 0)) : '', p.inventarAm, (use.get(p.id) || {}).last || '', (use.get(p.id) || {}).n || 0, yn(p.aktuell), p.id])] });
  const vl = [['Produkt', 'Gültig ab', 'Name', 'Zulassung', 'Preis CHF']]; all('produkte').sort(byName).forEach(p => (p.verlauf || []).forEach(e => vl.push([p.name, e.ab === '1900-01-01' ? 'bisher' : e.ab, e.name, e.zulassung, e.preis])));
  sheets.push({ name: 'Preisverlauf', rows: vl });
  sheets.push({ name: 'Maschinen', rows: [['Bezeichnung', 'Kurzname', 'Art.-Nr', 'Priorität', 'Verrechnung pro', 'Ansatz CHF', 'Flächenleistung ha/h', 'Arbeitsarten', 'Aktiv', 'ID'], ...all('maschinen').sort((a, b) => (a.prio ?? 9999) - (b.prio ?? 9999) || byName(a, b)).map(m => [m.name, m.kurz, m.artNr, m.prio, m.einheit, m.ansatz, m.leistung, (m.arbeitsarten || []).join(', '), yn(m.aktiv), m.id])] });
  const li = [['Liste', 'Eintrag']]; [['Arbeitsart', cfgDoc.arbeitsarten], ['Kultur', cfgDoc.kulturen], ['Düse', cfgDoc.duesen], ['Traktor', cfgDoc.traktoren]].forEach(([n, l]) => (Array.isArray(l) ? l : []).forEach(x => li.push([n, x])));
  li.push(['Einstellung', `Arbeitsbeginn ${cfgDoc.beginn || ''}`], ['Einstellung', `Arbeitsende ${cfgDoc.ende || ''}`], ['Export', `Stand ${new Date().toLocaleString('de-CH', { timeZone: process.env.TZ || 'Europe/Zurich' })} (automatisch, NAS)`]);
  sheets.push({ name: 'Listen', rows: li });
  return sheets;
}

/* ---------- v61: Hochladen aus IM-Applikationskarten ----------
   Die App legt in Dropbox /jd-upload/<id>.json (Auftrag) und bei Applikationskarten <id>.zip ab. jd-sync arbeitet die Aufträge ab
   und schreibt das Ergebnis als /jd-upload/<id>.status.json zurück (die App liest und löscht es). Auftrag und ZIP werden danach gelöscht.
   art 'rx'     : ZIP als Datei in die Organisation (POST /organizations/{org}/files, PUT /files/{id})
   art 'grenze' : Feldgrenze beim Feld anlegen (POST /organizations/{org}/fields/{feldId}/boundaries), geo = MultiPolygon-Koordinaten [lon,lat] */
/* ---------- v64: Felder und Feldgrenzen schreiben ---------- */
const lastSeg = loc => (loc || '').split('?')[0].split('/').filter(Boolean).pop() || '';
function grenzenNeu(feldId) { try { const gc = load('grenzen.json', {}); delete gc[feldId]; save('grenzen.json', gc); } catch { } }
// Grenze anlegen: v62 – GeoJSON nach RFC 7946 (Ringe geschlossen, Aussenring gegen, Löcher im Uhrzeigersinn, keine doppelten Folgepunkte)
async function postBoundary(feldId, g) {
  const geo = Array.isArray(g.geo) ? g.geo : null;
  if (!geo || !geo.length) throw new Error('Die Feldgrenze ist leer.');
  const area2 = c => { let t = 0; for (let k = 0; k < c.length - 1; k++) t += c[k][0] * c[k + 1][1] - c[k + 1][0] * c[k][1]; return t; };
  const prepRing = (r, loch) => {
    const c = r.map(([lon, lat]) => [+(+lon).toFixed(8), +(+lat).toFixed(8)]).filter((q, k, l) => !k || q[0] !== l[k - 1][0] || q[1] !== l[k - 1][1]);
    if (c.length && (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1])) c.push([c[0][0], c[0][1]]);
    if (c.length < 4) throw new Error('Ein Ring der Feldgrenze hat weniger als 3 Punkte.');
    const ccw = area2(c) > 0; if (loch ? ccw : !ccw) c.reverse();
    return c;
  };
  const polys = geo.map(poly => poly.map((r, i) => prepRing(r, i > 0)));
  const base = { '@type': 'Boundary', name: String(g.name || 'IM-Applikationskarten').slice(0, 100), sourceType: 'External', active: g.aktiv !== false, archived: false, irrigated: false };
  const mk = zu => ({ ...base, multipolygons: polys.map(poly => ({ '@type': 'Polygon', rings: poly.map((c, i) => ({ '@type': 'Ring',
    points: (zu ? c : c.slice(0, -1)).map(([lon, lat]) => ({ '@type': 'Point', lat, lon })), type: i ? 'interior' : 'exterior', passable: true })) })) });
  const url = `/organizations/${encodeURIComponent(cfg.orgId)}/fields/${encodeURIComponent(feldId)}/boundaries`;
  let c;
  try { c = await jdSend('POST', url, JSON.stringify(mk(true)), ACCEPT); }
  catch (e) {
    if (e.status !== 400 || !/geojson|polygon|ring|point/i.test(e.message)) throw e;   // z.B. «Boundary name must be unique» ohne zweiten Versuch
    log(`Feldgrenze: John Deere lehnt geschlossene Ringe ab (${e.message}) – zweiter Versuch ohne Schlusspunkt`);
    try { c = await jdSend('POST', url, JSON.stringify(mk(false)), ACCEPT); }
    catch (e2) { throw new Error(e.message + (e2.message !== e.message ? ' · ohne Schlusspunkt: ' + e2.message : '')); }
  }
  return { id: lastSeg(c.location) || idOf(c.json && c.json.id), name: base.name, active: base.active };
}
// Grenze aktiv setzen / archivieren / wiederherstellen. John Deere verlangt beim PUT das ganze Objekt (name, active, irrigated, sourceType, multipolygons).
async function setBoundaryState(feldId, grenzeId, a) {
  const url = `/organizations/${encodeURIComponent(cfg.orgId)}/fields/${encodeURIComponent(feldId)}/boundaries/${encodeURIComponent(grenzeId)}`;
  const b = await jdGet(url);
  const want = { active: a.aktiv != null ? !!a.aktiv : !!b.active, archived: a.archiviert != null ? !!a.archiviert : !!b.archived };
  if (want.archived) want.active = false;   // archivierte Grenze kann nicht aktiv sein
  const mp = embedded(b, 'multipolygons').map(poly => ({ '@type': 'Polygon', rings: embedded(poly, 'rings').map(r => ({ '@type': 'Ring',
    points: embedded(r, 'points').map(q => ({ '@type': 'Point', lat: q.lat ?? q.latitude, lon: q.lon ?? q.longitude })), type: r.type || 'exterior', passable: r.passable !== false })) }));
  if (!mp.length) throw new Error('John Deere lieferte die Grenze ohne Geometrie.');
  const body = (key, src) => { const o = { '@type': 'Boundary', name: b.name || 'Grenze', active: want.active, irrigated: !!b.irrigated, sourceType: src, multipolygons: mp };
    o[key] = want.archived; if (b.signalType) o.signalType = b.signalType; return JSON.stringify(o); };
  const put = async key => {
    try { await jdSend('PUT', url, body(key, b.sourceType || 'External'), ACCEPT); }
    catch (e) { if (b.sourceType && b.sourceType !== 'External' && (e.status === 400 || e.status === 403) && /source|licen/i.test(e.message)) { log(`Feldgrenze: Quelle «${b.sourceType}» nicht übernehmbar – als External gespeichert`); await jdSend('PUT', url, body(key, 'External'), ACCEPT); } else throw e; }
  };
  await put('archived');
  // Dokumentation nennt das Feld teils «archive», teils «archived»: prüfen und nötigenfalls mit dem anderen Namen wiederholen
  let chk = null; try { await sleep(1500); chk = await jdGet(url); } catch { }
  if (chk && !!chk.archived !== want.archived) { await put('archive'); try { await sleep(1500); chk = await jdGet(url); } catch { } }
  if (chk && !!chk.archived !== want.archived) throw new Error(want.archived ? 'John Deere hat die Grenze nicht archiviert.' : 'John Deere erlaubt das Wiederherstellen dieser archivierten Grenze über die Schnittstelle nicht – bitte im Operations Center wiederherstellen.');
  const text = want.archived ? (b.archived ? 'bleibt archiviert' : 'archiviert') : (b.archived ? 'wiederhergestellt' + (want.active ? ' und aktiv gesetzt' : '') : want.active ? 'aktiv gesetzt (übrige Grenzen des Feldes inaktiv)' : 'inaktiv gesetzt');
  return { name: b.name || grenzeId, text };
}
// Neues Feld: Kunde und Betrieb müssen bestehen (IDs aus jd-sync.json; bei Kundenebene «Betriebe» ist die Kunden-ID die Betriebs-ID)
async function createField(a) {
  const org = encodeURIComponent(cfg.orgId), name = String(a.name || '').trim().slice(0, 100);
  if (!name) throw new Error('Kein Feldname angegeben.');
  let farmId = a.betriebId || '', clientId = a.kundeId || '';
  if ((st.lastOk && st.lastOk.ebene) === 'farms') { farmId = a.kundeId; clientId = ''; }
  if (!farmId) throw new Error('Kein Betrieb gewählt – das Feld braucht einen bestehenden Betrieb.');
  if (!clientId) { try { const l = await jdAll(`/organizations/${org}/farms/${encodeURIComponent(farmId)}/clients`); clientId = idOf(l[0] && l[0].id); } catch (e) { if (e.status === 403) throw e; } }
  if (!clientId) throw new Error('Der Kunde des Betriebs konnte nicht ermittelt werden.');
  // gleicher Name beim gleichen Kunden? (John Deere verlangt eindeutige Feldnamen)
  try { const l = await jdAll(`/organizations/${org}/clients/${encodeURIComponent(clientId)}/fields`, true); if (l.some(f => String(f.name || '').trim().toLowerCase() === name.toLowerCase())) throw Object.assign(new Error(`Beim Kunden gibt es bereits ein Feld «${name}».`), { dup: true }); } catch (e) { if (e.dup) throw e; }
  const c = await jdSend('POST', `/organizations/${org}/fields`, JSON.stringify({ name, archived: false, farms: { farms: [{ id: farmId }] }, clients: { clients: [{ id: clientId }] } }), ACCEPT);
  const id = lastSeg(c.location) || idOf(c.json && c.json.id);
  if (!id) throw new Error('John Deere hat keine Feld-ID zurückgegeben.');
  return { id, name };
}
function ertragDiagHtml() {
  const K = [...ertragKunden()]; if (!K.length) return '';
  const nm = id => ((st.kundenListe || []).find(c => c.id === id) || {}).name || id, D = st.ertragDiag || {}, R = (st.ertragRoh || {}).ernten || {}, F = (st.ertragRoh || {}).frueh || {};
  return `<table style="font-size:13px;margin-top:6px"><tr><th style="text-align:left">Kunde</th><th style="text-align:left">Ernten bei John Deere je Jahr</th><th>mit Ertragskarte</th><th>warten auf Export</th><th>ohne Ertragsdaten</th><th>früheste Arbeit</th></tr>${K.map(id => {
    const d = D[id] || { total: 0, karte: 0, warten: 0, ohne: 0 }, r = R[id] || {};
    const jahre = Object.keys(r).sort().map(j => `${j}: ${r[j]}`).join(' · ') || '–';
    return `<tr><td>${esc(nm(id))}</td><td>${esc(jahre)}</td><td style="text-align:center">${d.karte}</td><td style="text-align:center">${d.warten}</td><td style="text-align:center">${d.ohne}</td><td style="text-align:center">${esc(F[id] || '–')}</td></tr>`; }).join('')}</table>
  ${Object.keys(covAbsturz).length ? `<p class="no"><small>Abgestürzt bei Bedeckungskarte (${Object.keys(covAbsturz).length}): ${Object.values(covAbsturz).slice(-8).map(x => esc(`${x.name} ${x.datum || ''}${x.mb ? ` · ${x.mb} MB` : ''} · ${x.n}×${x.n >= 2 ? ' – übersprungen' : ''}`)).join(' · ')}</small></p>` : ''}
  <p><small>${st.ertragRoh && st.ertragRoh.at ? `Stand ${esc(new Date(st.ertragRoh.at).toLocaleString('de-CH'))}${st.ertragRoh.archiviert != null ? ` · ${st.ertragRoh.archiviert} archivierte Felder mitgeprüft` : ''}. ` : 'Noch kein Lauf mit dieser Auswahl – startet beim Speichern. '}«Ernten bei John Deere» = was MyJohnDeere für die Felder dieses Kunden liefert (alle Jahre). Fehlen dort ältere Jahre, sind sie in MyJohnDeere nicht vorhanden oder auf anderen (archivierten) Feldern gespeichert. «Warten auf Export»: kommt in den nächsten Abgleichen, diese Ernten werden zuerst abgefragt.</small></p>`;
}
const uploadDir = () => cfg.uploadPfad || '/jd-upload';
let uploadBusy = false, lastUploadPoll = 0;
async function runUploads() {
  if (uploadBusy || !st.jd || !st.dbx || !cfg.orgId) return;
  uploadBusy = true;
  try {
    const names = await dbxList(uploadDir());
    for (const n of names.filter(n => /\.json$/i.test(n) && !/\.status\.json$/i.test(n))) await runUpload(n);
  } catch (e) { log('Upload-Prüfung: ' + e.message); }
  finally { uploadBusy = false; }
}
async function runUpload(n) {
  const dir = uploadDir(), p = `${dir}/${n}`, base = n.replace(/\.json$/i, '');
  let a = null; try { a = JSON.parse(await dbxDownload(p) || 'null'); } catch { }
  const status = o => dbxUpload(`${dir}/${base}.status.json`, JSON.stringify({ id: (a && a.id) || base, art: a && a.art, name: a && a.name, at: new Date().toISOString(), dienst: VERSION, ...o }));
  const rec = o => { st.uploads = [{ at: new Date().toISOString(), art: a && a.art, name: a && a.name, ...o }, ...(st.uploads || [])].slice(0, 20); saveSt(); };
  if (!a || !a.art) { await status({ status: 'fehler', meldung: 'Auftrag unlesbar' }); await dbxDelete(p); return; }
  try {
    if (a.art === 'rx') {
      if (!hasFiles()) throw new Error('Die John-Deere-Anmeldung hat noch keine Berechtigung für Dateien – auf dem NAS (jd-sync, Schritt 2) neu bei John Deere anmelden.');
      const buf = await dbxDownloadBuf(`${dir}/${a.datei}`);
      if (!buf || !buf.length) throw new Error('Die ZIP-Datei fehlt in Dropbox.');
      const name = String(a.name || a.datei || 'Applikationskarte.zip').replace(/[^\w.\- ]+/g, '_');
      const c = await jdSend('POST', `/organizations/${encodeURIComponent(cfg.orgId)}/files`, JSON.stringify({ name }), ACCEPT);
      const fileId = (c.location && c.location.split('?')[0].split('/').filter(Boolean).pop()) || idOf(c.json && c.json.id);
      if (!fileId) throw new Error('John Deere hat keine Datei-ID zurückgegeben.');
      try { await jdSend('PUT', `/files/${encodeURIComponent(fileId)}`, buf, 'application/zip'); }
      catch (e) { if (e.status !== 415 && e.status !== 400) throw e; await jdSend('PUT', `/files/${encodeURIComponent(fileId)}`, buf, 'application/octet-stream'); }
      let info = null; try { await sleep(4000); info = await jdGet(`/files/${encodeURIComponent(fileId)}`); } catch { }
      const jdStatus = info ? (info.status || info.processingStatus || info.fileStatus || (info.transferPending ? 'in Bearbeitung' : null)) : null;
      await status({ status: 'ok', meldung: `Ins Operations Center hochgeladen (Dateien › «${name}»)`, jdFileId: fileId, jdStatus, jdTyp: info && info.type || null });
      rec({ ok: true, meldung: `hochgeladen, Datei-ID ${fileId}${jdStatus ? ' · ' + jdStatus : ''}` });
      log(`Upload: Applikationskarte «${name}» ins Operations Center hochgeladen (Datei ${fileId}${jdStatus ? ', ' + jdStatus : ''})`);
    } else if (a.art === 'grenze') {
      if (!hasAg3()) throw new Error('Die John-Deere-Anmeldung hat noch keine Berechtigung für Feldgrenzen – auf dem NAS (jd-sync, Schritt 2) neu bei John Deere anmelden.');
      if (!a.feldId) throw new Error('Kein Feld aus MyJohnDeere gewählt.');
      const r = await postBoundary(a.feldId, a.grenze || {});
      grenzenNeu(a.feldId);
      await status({ status: 'ok', meldung: `Feldgrenze «${r.name}» beim Feld «${a.feld || a.feldId}» gespeichert${r.active ? ' (aktiv)' : ''}. Die Feldliste wird gleich neu abgeglichen.`, jdBoundaryId: r.id });
      rec({ ok: true, meldung: `Feldgrenze beim Feld ${a.feld || a.feldId} gespeichert` });
      log(`Upload: Feldgrenze «${r.name}» beim Feld «${a.feld || a.feldId}» gespeichert${r.id ? ' (' + r.id + ')' : ''}`);
      st.syncNachUpload = true; saveSt();
    } else if (a.art === 'grenze-status') {
      // v64: Grenze aktiv setzen / archivieren / wiederherstellen (PUT mit vollständigem Objekt; aktiv setzen macht die übrigen Grenzen des Feldes inaktiv)
      if (!hasAg3()) throw new Error('Die John-Deere-Anmeldung hat noch keine Berechtigung für Feldgrenzen – auf dem NAS (jd-sync, Schritt 2) neu bei John Deere anmelden.');
      if (!a.feldId || !a.grenzeId) throw new Error('Feld oder Grenze fehlt (Grenz-ID erst ab NAS-Dienst v64 nach einem Abgleich vorhanden).');
      const r = await setBoundaryState(a.feldId, a.grenzeId, a);
      grenzenNeu(a.feldId);
      await status({ status: 'ok', meldung: `Feldgrenze «${r.name}»: ${r.text}. Die Feldliste wird gleich neu abgeglichen.` });
      rec({ ok: true, meldung: `Feldgrenze ${r.name} (${a.feld || a.feldId}): ${r.text}` });
      log(`Auftrag: Feldgrenze «${r.name}» beim Feld «${a.feld || a.feldId}» – ${r.text}`);
      st.syncNachUpload = true; saveSt();
    } else if (a.art === 'feld') {
      // v64: neues Feld bei bestehendem Kunden und Betrieb (Kunden und Betriebe werden nie angelegt)
      if (!hasAg3()) throw new Error('Die John-Deere-Anmeldung hat noch keine Berechtigung zum Anlegen von Feldern – auf dem NAS (jd-sync, Schritt 2) neu bei John Deere anmelden.');
      const r = await createField(a);
      let gtxt = '';
      if (a.grenze && Array.isArray(a.grenze.geo) && a.grenze.geo.length) {
        try { const b = await postBoundary(r.id, a.grenze); gtxt = ` mit Feldgrenze «${b.name}»`; }
        catch (e) { gtxt = ` – Feldgrenze nicht gespeichert: ${e.message}`; }
      }
      await status({ status: 'ok', meldung: `Feld «${r.name}» in MyJohnDeere angelegt${gtxt}. Die Feldliste wird gleich neu abgeglichen.`, jdFieldId: r.id });
      rec({ ok: true, meldung: `Feld ${r.name} angelegt${gtxt}` });
      log(`Auftrag: Feld «${r.name}» angelegt (${r.id})${gtxt}`);
      st.syncNachUpload = true; saveSt();
    } else throw new Error('Unbekannte Auftragsart: ' + a.art);
  } catch (e) {
    await status({ status: 'fehler', meldung: e.message }).catch(() => { });
    rec({ ok: false, meldung: e.message });
    log(`Upload «${(a && a.name) || base}»: Fehler – ${e.message}`);
    tgSend(`⚠ Auftrag an MyJohnDeere fehlgeschlagen: ${(a && a.name) || base} (${(a && a.art) || ''})\n${e.message}`).catch(() => { });
  }
  if (a.datei) await dbxDelete(`${dir}/${a.datei}`).catch(() => { });
  await dbxDelete(p).catch(() => { });
}

/* ---------- Zeitplan: Abgleich mit MyJohnDeere nach eingestelltem Rhythmus, Sicherung täglich ---------- */
function syncSlots() { // geplante Zeitpunkte (Minuten ab Mitternacht) für heute
  if (cfg.syncMode === 'anfrage') return [];
  if (cfg.syncMode === 'intervall') {
    const von = toMinutes(cfg.syncVon) ?? 0, bis = toMinutes(cfg.syncBis) ?? 1439, step = Math.max(1, +cfg.syncIntervall || 3) * 60, out = [];
    for (let m = von; m <= bis; m += step) out.push(m); return out;
  }
  return [...new Set(String(cfg.syncZeiten || '').split(/[,;\s]+/).map(toMinutes).filter(m => m != null))].sort((a, b) => a - b);
}
const hmOf = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function rhythmText() {
  if (cfg.syncMode === 'anfrage') return 'nur auf Anfrage aus der IM-Verwaltung';
  if (cfg.syncMode === 'intervall') return `alle ${cfg.syncIntervall} h von ${cfg.syncVon} bis ${cfg.syncBis} Uhr`;
  const s = syncSlots(); return s.length ? `täglich um ${s.map(hmOf).join(', ')} Uhr` : 'keine Uhrzeit eingestellt';
}
function nextSync() { const { min } = tzNow(), s = syncSlots(); const n = s.find(x => x > min); return n != null ? `heute ${hmOf(n)}` : s.length ? `morgen ${hmOf(s[0])}` : '–'; }
// Übergang von der früheren Einstellung: heutigen Lauf nicht wiederholen
if (st.lastDaily && !st.lastSyncSlot) { const { day, min } = tzNow(); const s = syncSlots().filter(x => x <= min).pop(); if (st.lastDaily === day && s != null) st.lastSyncSlot = `${day}@${s}`; }
let lastPoll = 0;
setInterval(async () => {
  const { day, min } = tzNow();
  if (st.jd && st.dbx && cfg.orgId && !st.running) {
    const s = syncSlots().filter(x => x <= min).pop();
    if (s != null && st.lastSyncSlot !== `${day}@${s}`) { st.lastSyncSlot = `${day}@${s}`; saveSt(); await runSync(`geplant ${hmOf(s)}`); }
  }
  if (st.jd && st.dbx && cfg.orgId && Date.now() - lastPoll > cfg.pollMinutes * 60000) {
    lastPoll = Date.now();
    try { if (await dbxRequestPending()) { await dbxDelete(cfg.requestPath); await runSync('Anfrage aus der IM-Verwaltung'); } } catch (e) { log('Dropbox-Prüfung: ' + e.message); }
  }
  // v61: Aufträge aus IM-Applikationskarten (jede Minute)
  if (st.jd && st.dbx && cfg.orgId && Date.now() - lastUploadPoll > (cfg.uploadSekunden || 60) * 1000) {
    lastUploadPoll = Date.now(); await runUploads();
    if (st.syncNachUpload && !st.running) { st.syncNachUpload = false; saveSt(); runSync('nach Auftrag (nur Kunden, Felder, Grenzen)', { nurStamm: true }); }
  }
  const bz = toMinutes(cfg.sicherungZeit) ?? 0;
  if (cfg.sicherungAktiv && st.dbx && min >= bz && st.lastBackupDay !== day && !st.backupRunning) { st.lastBackupDay = day; saveSt(); await runBackup('täglich'); }
}, 30000);

/* ---------- v81: Wetterstation für IM-Wetter (Meteoplug + WeatherLink Live) ---------- */
const WX = require('./wetter.js').wetterDienst({ cfg: () => cfg, st, log, saveCfg, saveSt, dbxUpload, dbxDownload, dbxDelete, tgMelden, esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), DATA });

/* ---------- Web-Oberfläche (nur im Heimnetz) ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(msg = '', err = false) {
  const ok = (b, t) => `<span class="${b ? 'ok' : 'no'}">${b ? '✓' : '○'} ${t}</span>`;
  const orgs = st.orgs || [];
  return `<!doctype html><html lang="de-CH"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>jd-sync ${VERSION}</title>
<style>body{font:15px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;margin:0;background:#f3f2ee;color:#1d211e}main{max-width:820px;margin:0 auto;padding:16px}
h1{font-size:22px}section{background:#fff;border:1px solid #dedbd3;border-radius:12px;padding:14px 16px;margin:12px 0}h2{font-size:16px;margin:0 0 8px}
label{display:block;font-size:13px;color:#555;margin:8px 0 3px}input,select{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid #ccc;border-radius:8px;font:inherit}
button,.btn{display:inline-block;margin-top:10px;padding:9px 14px;border-radius:8px;border:1px solid #2f6b3a;background:#2f6b3a;color:#fff;font:inherit;text-decoration:none;cursor:pointer}
.btn.sec,button.sec{background:#fff;color:#2f6b3a}.ok{color:#2f7d3b;font-weight:600}.no{color:#b5580b;font-weight:600}.msg{padding:10px 12px;border-radius:8px;background:${err ? '#fde7e5' : '#e3efe4'}}
pre{background:#f6f5f1;border-radius:8px;padding:10px;font-size:12px;max-height:340px;overflow:auto;white-space:pre-wrap}.row{display:flex;gap:10px;flex-wrap:wrap}.row>*{flex:1;min-width:200px}small{color:#666}</style></head><body><main>
<h1>jd-sync · MyJohnDeere → IM-Verwaltung <small style="font-size:.5em;font-weight:500;color:#6b7280;white-space:nowrap">Version ${VERSION} · ${STAND}</small></h1>
${msg ? `<p class="msg">${esc(msg)}</p>` : ''}
${!UI_PASSWORD || PW_KURZ ? `<p class="msg" style="background:#fde7e5">⚠ ${UI_PASSWORD ? 'Das Passwort der Weboberfläche ist kürzer als 16 Zeichen.' : 'Die Weboberfläche hat kein Passwort.'} Bitte in docker-compose.yml bei <b>UI_PASSWORD</b> ein langes Passwort (mind. 16 Zeichen) eintragen und das Projekt neu erstellen (Anleitung Abschnitt «Sicherheit»).</p>` : ''}
<section><h2>Status</h2><div class="row"><div>${ok(cfg.clientId && cfg.clientSecret, 'John-Deere-App eingetragen')}<br>${ok(!!st.jd, 'Bei John Deere angemeldet')}<br>${ok(!!cfg.orgId, 'Organisation: ' + esc(cfg.orgName || '–'))}<br>${ok(!!st.dbx, 'Mit Dropbox verbunden')}</div>
<div>Letzter Abgleich: ${st.last ? `${esc(new Date(st.last.at).toLocaleString('de-CH'))} ${st.last.ok ? '<span class="ok">ok</span>' : `<span class="no">Fehler</span><br><small>${esc(st.last.error)}</small>`}` : '–'}<br>
${st.lastOk ? `${st.lastOk.clients} Kunden (${st.lastOk.ebene === 'farms' ? 'aus Betrieben' : 'aus Mandanten'}) · ${st.lastOk.fields} Felder (${st.lastOk.withArea} mit Fläche)` : ''}<br>Abgleich ${esc(rhythmText())} · nächster: ${esc(nextSync())}<br>Sicherung: ${cfg.sicherungAktiv ? `täglich ${esc(cfg.sicherungZeit)} Uhr` : 'aus'}${st.backupLast ? ` · zuletzt ${esc(new Date(st.backupLast.at).toLocaleString('de-CH'))} ${st.backupLast.ok ? '<span class="ok">ok</span>' : '<span class="no">Fehler</span>'}` : ''}</div></div>
${st.jdStruktur ? `<p><small>MyJohnDeere: ${st.jdStruktur.mandanten} Mandanten (${st.jdStruktur.mandantenMitFeldern} mit Feldern) · ${st.jdStruktur.betriebe} Betriebe (${st.jdStruktur.betriebeMitFeldern} mit Feldern) · ${st.jdStruktur.felder} Felder${st.jdStruktur.ohneZuordnung ? ` · <span class="no">${st.jdStruktur.ohneZuordnung} ohne Zuordnung</span>` : ''} · <a href="/diagnose.json">Diagnose herunterladen</a></small></p>` : ''}
<form method="post" action="/run"><button ${st.running ? 'disabled' : ''}>${st.running ? 'Abgleich läuft…' : 'Jetzt abgleichen'}</button></form></section>
<section><h2>Rhythmus Abgleich mit MyJohnDeere</h2><p><small>Wie oft Kunden, Felder und Arbeitsdaten aus MyJohnDeere geholt werden. «Jetzt abgleichen» in der IM-Verwaltung funktioniert immer zusätzlich.</small></p>
<form method="post" action="/rhythmus"><div class="row"><div><label>Abgleich</label><select name="syncMode">${[['zeiten', 'zu festen Uhrzeiten'], ['intervall', 'regelmässig alle … Stunden'], ['anfrage', 'nur auf Anfrage aus der IM-Verwaltung']].map(([v, t]) => `<option value="${v}" ${cfg.syncMode === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
<div><label>Uhrzeiten (bei «feste Uhrzeiten», mehrere mit Komma)</label><input name="syncZeiten" value="${esc(cfg.syncZeiten)}" placeholder="z.B. 05:00, 12:00, 18:00"></div></div>
<div class="row"><div><label>Alle … Stunden (bei «regelmässig»)</label><select name="syncIntervall">${[1, 2, 3, 4, 6, 8, 12].map(h => `<option ${+cfg.syncIntervall === h ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
<div><label>Von – bis (bei «regelmässig»)</label><div class="row" style="gap:6px"><input name="syncVon" type="time" value="${esc(cfg.syncVon)}" style="min-width:0"><input name="syncBis" type="time" value="${esc(cfg.syncBis)}" style="min-width:0"></div></div></div>
<div class="row"><div><label>Anfragen aus der IM-Verwaltung prüfen alle … Minuten</label><select name="pollMinutes">${[1, 2, 5, 10, 15, 30].map(m => `<option ${+cfg.pollMinutes === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div><div><label>Aktuell</label><p style="margin:6px 0 0">${esc(rhythmText())} · nächster Abgleich ${esc(nextSync())}</p></div></div>
<button>Speichern</button></form></section>
<section><h2>Datensicherung (Sicherungsplan aller IM-Programme)</h2><p><small>Täglich um ${esc(cfg.sicherungZeit)} Uhr wird jede Datendatei mit Datum gesichert – auf dem NAS (${esc(BACKUP_DIR === '/backup' ? 'Ordner docker/jd-sync/sicherungen' : BACKUP_DIR)}) und in der Dropbox (Ordner ${esc(cfg.sicherungDbxPfad)}). Unveränderte Dateien werden nicht doppelt abgelegt. Behalten: letzte ${esc(cfg.behaltTage)} Tage, je eine pro Monat für ${esc(cfg.behaltMonate)} Monate${+cfg.behaltJahre ? `, je eine pro Jahr für ${esc(cfg.behaltJahre)} Jahre` : ''}; IM-Faktura immer mindestens 10 Jahre (Aufbewahrungspflicht). Wöchentlich (${esc(WOCHENTAGE[+cfg.excelTag] || '')}) zusätzlich Excel-Dateien und ein ZIP der MyJohnDeere-Daten. Danach werden die Verknüpfungen zwischen den Programmen geprüft.</small></p>
${sichTabelle()}
${pruefHtml()}
<form method="post" action="/sicherung"><div class="row"><div><label>Tägliche Sicherung</label><select name="sicherungAktiv"><option value="1" ${cfg.sicherungAktiv ? 'selected' : ''}>Ein</option><option value="0" ${cfg.sicherungAktiv ? '' : 'selected'}>Aus</option></select></div>
<div><label>Uhrzeit (00:00 = um Mitternacht)</label><input name="sicherungZeit" type="time" value="${esc(cfg.sicherungZeit)}"></div></div>
<div class="row"><div><label>Ablage auf dem NAS</label><select name="sicherungNas"><option value="1" ${cfg.sicherungNas ? 'selected' : ''}>Ja – ${esc(BACKUP_DIR === '/backup' ? 'Ordner docker/jd-sync/sicherungen' : BACKUP_DIR.startsWith(DATA) ? 'Ordner data/sicherungen' : BACKUP_DIR)}</option><option value="0" ${cfg.sicherungNas ? '' : 'selected'}>Nein</option></select></div>
<div><label>Ablage in der Dropbox</label><select name="sicherungDbx"><option value="1" ${cfg.sicherungDbx ? 'selected' : ''}>Ja</option><option value="0" ${cfg.sicherungDbx ? '' : 'selected'}>Nein</option></select></div></div>
<div class="row"><div><label>Dropbox-Ordner der Sicherungen (im App-Ordner)</label><input name="sicherungDbxPfad" value="${esc(cfg.sicherungDbxPfad)}"></div><div><label>Datendatei der IM-Verwaltung (wie dataPath in config.js)</label><input name="datenPfad" value="${esc(cfg.datenPfad)}"></div></div>
<div class="row"><div><label>Tägliche Sicherungen behalten (Tage)</label><input name="behaltTage" type="number" min="1" max="365" value="${esc(cfg.behaltTage)}"></div><div><label>Monatliche Sicherungen behalten (Monate)</label><input name="behaltMonate" type="number" min="0" max="120" value="${esc(cfg.behaltMonate)}"></div></div>
<div class="row"><div><label>Wöchentlicher Excel-Export</label><select name="excelAktiv"><option value="1" ${cfg.excelAktiv ? 'selected' : ''}>Ein</option><option value="0" ${cfg.excelAktiv ? '' : 'selected'}>Aus</option></select></div>
<div><label>Excel bei der Sicherung am (Montag 00:00 = Ende der Woche)</label><select name="excelTag">${WOCHENTAGE.map((t, i) => `<option value="${i}" ${+cfg.excelTag === i ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
<div class="row"><div><label>Dropbox-Ordner für Excel</label><input name="excelPfad" value="${esc(cfg.excelPfad)}"></div><div><label>Excel-Dateien behalten (Wochen)</label><input name="excelBehalt" type="number" min="1" max="520" value="${esc(cfg.excelBehalt)}"></div></div>
<div class="row"><div><label>IM-Vermietung mitsichern (inkl. Excel)</label><select name="vmAktiv"><option value="1" ${cfg.vmAktiv ? 'selected' : ''}>Ja</option><option value="0" ${cfg.vmAktiv ? '' : 'selected'}>Nein</option></select></div>
<div><label>Datendatei der IM-Vermietung</label><input name="vmDatenPfad" value="${esc(cfg.vmDatenPfad)}"></div></div>
<div class="row"><div><label>Dropbox-Ordner der Vermietungs-Sicherungen</label><input name="vmDbxPfad" value="${esc(cfg.vmDbxPfad)}"></div><div><label>Jährliche Sicherungen behalten (Jahre, 0 = keine)</label><input name="behaltJahre" type="number" min="0" max="30" value="${esc(cfg.behaltJahre)}"></div></div>
<div class="row"><div><label>IM-Faktura mitsichern (inkl. Excel, mind. 10 Jahre)</label><select name="fkAktiv"><option value="1" ${cfg.fkAktiv !== false ? 'selected' : ''}>Ja</option><option value="0" ${cfg.fkAktiv !== false ? '' : 'selected'}>Nein</option></select></div><div><label>Dropbox-Ordner der Faktura-Sicherungen</label><input name="fkDbxPfad" value="${esc(cfg.fkDbxPfad)}"></div></div>
<div class="row"><div><label>IM-Applikationskarten mitsichern</label><select name="akAktiv"><option value="1" ${cfg.akAktiv !== false ? 'selected' : ''}>Ja</option><option value="0" ${cfg.akAktiv !== false ? '' : 'selected'}>Nein</option></select></div><div><label>IM-Feldbereinigung mitsichern</label><select name="fbAktiv"><option value="1" ${cfg.fbAktiv !== false ? 'selected' : ''}>Ja</option><option value="0" ${cfg.fbAktiv !== false ? '' : 'selected'}>Nein</option></select></div></div>
<div class="row"><div><label>IM-Vermessung (Tablet) mitsichern</label><select name="vsAktiv"><option value="1" ${cfg.vsAktiv !== false ? 'selected' : ''}>Ja</option><option value="0" ${cfg.vsAktiv !== false ? '' : 'selected'}>Nein</option></select></div><div></div></div>
<div class="row"><div><label>MyJohnDeere-Daten wöchentlich als ZIP</label><select name="jdBackupAktiv"><option value="1" ${cfg.jdBackupAktiv !== false ? 'selected' : ''}>Ja</option><option value="0" ${cfg.jdBackupAktiv !== false ? '' : 'selected'}>Nein</option></select></div><div><label>MyJohnDeere-ZIP behalten (Wochen)</label><input name="jdBackupWochen" type="number" min="1" max="104" value="${esc(cfg.jdBackupWochen)}"></div></div>
<button>Speichern</button></form>
<div class="row" style="flex:0"><form method="post" action="/sicherung/jetzt"><button class="sec" ${st.dbx ? '' : 'disabled'}>Jetzt sichern</button></form><form method="post" action="/excel/jetzt"><button class="sec" ${st.dbx ? '' : 'disabled'}>Excel jetzt erstellen</button></form></div></section>
${WX.html()}
<section><h2>Meldungen aufs Handy (Telegram)</h2><p><small>Wie beim ETA-Monitor: jd-sync schickt eine Nachricht, wenn eine Sicherung fehlschlägt oder auffällig ist, die Prüfung der Datenbeziehungen neue Fehler findet, der Abgleich mit MyJohnDeere 3× nacheinander scheitert oder ein Auftrag an MyJohnDeere (Applikationskarte, Feldgrenze, Feld) fehlschlägt – und wenn wieder alles in Ordnung ist. Unveränderte Probleme höchstens alle 7 Tage. Bot-Token und Chat-ID wie im ETA-Monitor (gleicher Bot geht); sie bleiben auf dem NAS.</small></p>
<p>${tgOn() ? '<span class="ok">✓ eingeschaltet</span>' : cfg.tgToken && cfg.tgChat ? '<span class="no">ausgeschaltet</span>' : '○ noch nicht eingerichtet'}${st.tgLast ? ` · letzte Nachricht ${esc(new Date(st.tgLast.at).toLocaleString('de-CH'))} ${st.tgLast.ok ? '<span class="ok">ok</span>' : `<span class="no">Fehler</span> <small>${esc(st.tgLast.error)}</small>`}` : ''}</p>
<form method="post" action="/telegram"><div class="row"><div><label>Bot-Token (von @BotFather)</label><input name="tgToken" type="password" autocomplete="off" placeholder="${cfg.tgToken ? 'gespeichert – leer lassen = unverändert' : '123456:ABC…'}"></div><div><label>Chat-ID</label><input name="tgChat" value="${esc(cfg.tgChat)}" placeholder="z.B. 123456789"></div></div>
<div class="row"><div><label>Meldungen</label><select name="tgAktiv"><option value="1" ${cfg.tgAktiv !== false ? 'selected' : ''}>Ein</option><option value="0" ${cfg.tgAktiv !== false ? '' : 'selected'}>Aus</option></select></div><div></div></div>
<button>Speichern</button></form><form method="post" action="/telegram/test"><button class="sec" ${cfg.tgToken && cfg.tgChat ? '' : 'disabled'}>Testnachricht senden</button></form></section>
<section><h2>Arbeitsdaten (Vorrat)</h2><p><small>Arbeitsgänge aus MyJohnDeere (Säen, Spritzen, Ernten, Bodenbearbeitung …) mit Messwerten werden als <b>${esc(cfg.arbeitenPath)}</b> abgelegt (IM-Verwaltung › Verwaltung › Bericht und Abrechnung). Aus jeder Bedeckungskarte wird die Fläche <b>ohne Überlappungen</b> («ha bedeckt») berechnet und eine <b>virtuelle Feldgrenze</b> erstellt (<b>${esc(cfg.grenzenPath || '/jd-grenzen.json')}</b>). Bedeckungskarten kommen über die neue <b>Operations Data Export</b>-Schnittstelle von John Deere (<code>/isg/operations/…/operationsExportRequests</code>); wo sie nicht klappt, über die alte (<code>/fieldOps</code>, läuft laut John Deere bis November 2027)${st.covInfo && st.covInfo.neueApi ? ` · letzter Lauf neue API: ${esc(Object.entries(st.covInfo.neueApi.antworten || {}).map(([k, v]) => k + '×' + v).join(', ') || '–')}${st.covInfo.neueApi.gestoppt ? ' <span class="no">kein Zugriff – Freischaltung prüfen</span>' : ''}` : ''}.</small></p>
${!cfg.arbeitenAktiv ? '<p class="no">Ausgeschaltet</p>' : st.arbLast ? `Letzter Lauf: ${esc(new Date(st.arbLast.at).toLocaleString('de-CH'))} ${st.arbLast.ok ? '<span class="ok">ok</span>' : `<span class="no">Fehler</span><br><small>${esc(st.arbLast.error)}</small>`}<br>` : 'Noch nicht gelaufen – startet mit dem nächsten Abgleich.<br>'}
${st.arbOk ? `${st.arbOk.ops} Arbeitsgänge seit ${esc(st.arbOk.seit)} · ${Object.entries(st.arbOk.types || {}).map(([k, v]) => esc(k) + ' ' + v).join(' · ')}<br>` : ''}${st.etagStamm || st.etagArb ? `<small>${cfg.etags === false ? 'eTags ausgeschaltet' : `Letzter Abgleich – Kunden/Felder: ${esc(st.etagStamm || '–')} · Arbeitsgänge: ${esc(st.etagArb || '–')}`}</small><br>` : ''}${st.arbProgress ? `<b>Läuft gerade: ${esc(st.arbProgress.phase)} – ${st.arbProgress.done} von ${st.arbProgress.total} (seit ${esc(new Date(st.arbProgress.at).toLocaleTimeString('de-CH'))})</b><br>` : ''}${st.flaechen ? `Flächen: ${st.flaechen.maschine} aus Maschine, ${st.flaechen.bedeckung} aus Bedeckungskarte (Ersatz), ${Object.values(arbCache() || {}).filter(o => o.cov && o.cov.ha && o.cov.mod === o.modified).length} mit «ha bedeckt», ${Object.keys(grenzen).length} virtuelle Feldgrenzen, ${st.flaechen.ohne} ohne Fläche<br>` : ''}${st.covInfo && st.covInfo.gefragt ? `<small>Bedeckungskarte zuletzt ${esc(new Date(st.covInfo.at).toLocaleString('de-CH'))}: ${st.covInfo.gefragt} abgefragt, ${st.covInfo.mitFlaeche} berechnet, ${st.covInfo.ohneKarte} ohne Karte, ${st.covInfo.offen} noch in Arbeit${st.covInfo.gestoppt ? ' · <span class="no">abgebrochen</span>' : ''} · Antworten ${esc(Object.entries(st.covInfo.status || {}).map(([k, v]) => k + '×' + v).join(', '))}${Object.entries(st.covInfo.meldungen || {}).map(([k, v]) => `<br>${esc(k)}: ${esc(v)}`).join('')}</small><br>` : ''}
${st.jd && !hasAg2() ? '<p class="no">Die bestehende John-Deere-Anmeldung enthält die Berechtigung für Arbeitsdaten noch nicht – bitte unten in Schritt 2 neu anmelden. Mandanten und Felder laufen bis dahin normal weiter.</p>' : ''}
<form method="post" action="/arbeiten"><div class="row"><div><label>Arbeitsdaten abholen</label><select name="arbeitenAktiv"><option value="1" ${cfg.arbeitenAktiv ? 'selected' : ''}>Ja</option><option value="0" ${cfg.arbeitenAktiv ? '' : 'selected'}>Nein</option></select></div>
<div><label>Ab Datum (früher = längere Historie, erster Lauf dauert länger)</label><input name="arbeitenSeit" type="date" value="${esc(cfg.arbeitenSeit)}"></div></div>
<h3 style="margin:14px 0 4px;font-size:15px">Ertragskarten</h3><p><small>Nur für die angekreuzten Kunden. Für sie werden Ernten auch vor dem obigen Datum geholt (nur für Ertragskarten, erscheinen nicht im Bericht der IM-Verwaltung). Jede Ernte wird einmal bei John Deere exportiert – viele Jahre brauchen mehrere Abgleiche. ${ertragKunden().size ? `Ausgewählt: ${ertragKunden().size} Kunde${ertragKunden().size > 1 ? 'n' : ''}` : '<span class="no">Kein Kunde ausgewählt – keine Ertragskarten.</span>'}</small></p>
<div class="row"><div><label>Ernten für Ertragskarten ab</label><input name="ertragSeit" type="date" value="${esc(ertragSeit())}"></div><div><label>Kunden suchen</label><input type="search" placeholder="Name …" oninput="const q=this.value.toLowerCase();document.querySelectorAll('.ykk').forEach(l=>l.hidden=q&&!l.textContent.toLowerCase().includes(q))"></div></div>
<div style="max-height:260px;overflow:auto;border:1px solid #ddd;border-radius:6px;padding:6px 8px;columns:2 220px">${(st.kundenListe || []).map(c => `<label class="ykk" style="display:block;font-weight:normal;margin:2px 0"><input type="checkbox" name="ertragKunden" value="${esc(c.id)}" ${ertragKunden().has(c.id) ? 'checked' : ''} style="width:auto;margin-right:6px">${esc(c.name)}</label>`).join('') || '<small>Kundenliste erscheint nach dem nächsten Abgleich.</small>'}</div>
<button>Speichern</button> <button class="sec" name="neu" value="1">Speichern und komplett neu laden</button></form></section>
<section><h2>Hochladen aus IM-Applikationskarten</h2><p><small>Applikationskarten und Feldgrenzen, die in IM-Applikationskarten «An Operations Center senden» bzw. «In MyJohnDeere speichern» werden, legt die App im Dropbox-Ordner <b>${esc(uploadDir())}</b> ab. jd-sync prüft jede Minute und lädt sie mit der Files- bzw. Boundaries-Schnittstelle von John Deere in die Organisation hoch. Ebenso: neue Felder anlegen (bei bestehendem Kunden und Betrieb) und Feldgrenzen aktiv setzen, archivieren oder wiederherstellen. Danach werden nur Kunden, Felder und Grenzen neu abgeglichen.</small></p><p><small>Ertragskarten (Raster 5 m je Ernte, aus den Bedeckungskarten): ${st.ertragIndex != null ? st.ertragIndex + ' Ernten' : 'noch keine'} im Dropbox-Ordner <b>${esc(ertragDir())}</b>.</small></p>${ertragDiagHtml()}
${cfg.schreibrechte === false ? '<p class="no">Schreibrechte sind ausgeschaltet (Schritt 1).</p>' : st.jd ? `<p>${ok(hasFiles(), 'Berechtigung Dateien hochladen (files)')}<br>${ok(hasAg3(), 'Berechtigung Felder und Feldgrenzen (ag3)')}</p>${!hasFiles() || !hasAg3() ? '<p class="no">Die bestehende Anmeldung enthält diese Rechte noch nicht – bitte unten in Schritt 2 neu bei John Deere anmelden. Alles andere läuft bis dahin normal weiter.</p>' : ''}` : ''}
${(st.uploads || []).length ? `<p><small>${(st.uploads || []).slice(0, 10).map(x => `${esc(new Date(x.at).toLocaleString('de-CH'))} · ${x.art === 'grenze' ? 'Feldgrenze' : 'Applikationskarte'} «${esc(x.name || '')}» · ${x.ok ? '<span class="ok">ok</span>' : '<span class="no">Fehler</span>'} ${esc(x.meldung || '')}`).join('<br>')}</small></p>` : '<p><small>Noch nichts hochgeladen.</small></p>'}</section>
<section><h2>1 · John-Deere-App (developer.deere.com)</h2><form method="post" action="/config">
<div class="row"><div><label>Application ID (Client-ID)</label><input name="clientId" value="${esc(cfg.clientId)}"></div><div><label>Secret ${cfg.clientSecret ? '<small>(gespeichert – leer lassen = unverändert)</small>' : ''}</label><input name="clientSecret" type="password" autocomplete="off"></div></div>
<div class="row"><div><label>Redirect URI (genau so in der John-Deere-App eintragen)</label><input name="redirectUri" value="${esc(cfg.redirectUri)}"></div><div><label>Schnittstelle</label><select name="apiBase">${['https://partnerapi.deere.com/platform', 'https://sandboxapi.deere.com/platform'].map(u => `<option ${u === cfg.apiBase ? 'selected' : ''}>${u}</option>`).join('')}</select></div></div>
<div class="row"><div><label>Dropbox App key (derselbe wie in der IM-Verwaltung, config.js)</label><input name="dbxAppKey" value="${esc(cfg.dbxAppKey)}"></div><div></div></div>
<div class="row"><div><label>Kunden in der IM-Verwaltung entsprechen in MyJohnDeere den …</label><select name="kundenEbene">${[['auto', 'automatisch erkennen'], ['clients', 'Mandanten (Clients)'], ['farms', 'Betrieben (Farms)']].map(([v, t]) => `<option value="${v}" ${cfg.kundenEbene === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
<div><label>Schreibrechte anfordern (IM-Applikationskarten: Dateien hochladen, Feldgrenzen speichern – ag3, files)</label><select name="schreibrechte"><option value="1" ${cfg.schreibrechte !== false ? 'selected' : ''}>Ja</option><option value="0" ${cfg.schreibrechte === false ? 'selected' : ''}>Nein</option></select></div></div>
<p><small>Angefordert werden: <code>${esc(scopes())}</code>. Nach einer Änderung in Schritt 2 neu anmelden.</small></p>
<button>Speichern</button></form></section>
<section><h2>2 · Bei John Deere anmelden</h2><p>Öffnet die Anmeldung von John Deere. Danach landet der Browser auf <b>${esc(cfg.redirectUri)}</b> – die Seite lädt evtl. nicht, das ist in Ordnung. <b>Kopiere die ganze Adresse aus der Browserzeile</b> und füge sie hier ein.</p>
<a class="btn sec" href="/jd/login" target="_blank" rel="noopener">Bei John Deere anmelden ↗</a>
<form method="post" action="/jd/code"><label>Adresse aus der Browserzeile (enthält «code=»)</label><input name="url" placeholder="http://localhost:9090/callback?code=…&state=…"><button>Übernehmen</button></form></section>
<section><h2>3 · Organisation</h2>${orgs.length ? `<form method="post" action="/org"><select name="orgId">${orgs.map(o => `<option value="${esc(o.id)}" ${o.id === cfg.orgId ? 'selected' : ''}>${esc(o.name)}${o.connect ? ' – Zugriff noch nicht freigegeben' : ''}</option>`).join('')}</select><button>Wählen</button></form>
${orgs.filter(o => o.connect).map(o => `<p class="no">«${esc(o.name)}» ist noch nicht freigegeben: <a href="${esc(o.connect)}" target="_blank" rel="noopener">Zugriff freigeben ↗</a>, danach <a href="/orgs">neu laden</a>.</p>`).join('')}` : '<p>Nach der Anmeldung erscheinen hier deine Organisationen. <a href="/orgs">Neu laden</a></p>'}</section>
<section><h2>4 · Mit Dropbox verbinden</h2><p>Öffnet Dropbox. Nach «Zulassen» zeigt Dropbox einen Code – diesen hier einfügen.</p>
<a class="btn sec" href="/dbx/login" target="_blank" rel="noopener">Bei Dropbox anmelden ↗</a>
<form method="post" action="/dbx/code"><label>Code von Dropbox</label><input name="code"><button>Übernehmen</button></form></section>
<section><h2>Protokoll</h2><pre>${esc((st.log || []).slice(0, 80).join('\n'))}</pre></section>
</main></body></html>`;
}
/* ---------- Schutz der Weboberfläche (v77) ---------- */
const PW_KURZ = !!UI_PASSWORD && (UI_PASSWORD.length < 16 || /HIER/i.test(UI_PASSWORD));
const FEHL = new Map(); // IP → { n, bis }  (Sperre nach 10 falschen Passwörtern für 15 min)
const ipOf = req => String(req.socket.remoteAddress || ''); // direkt, ohne Proxy – Kopfzeilen wie X-Forwarded-For könnte jeder fälschen
function gesperrt(req) { const f = FEHL.get(ipOf(req)); return !!(f && f.bis && f.bis > Date.now()); }
function authOk(req) {
  if (!UI_PASSWORD) return true;
  const h = req.headers.authorization || ''; if (!h.startsWith('Basic ')) return false;
  const pw = Buffer.from(h.slice(6), 'base64').toString().split(':').slice(1).join(':');
  const a = crypto.createHash('sha256').update(pw).digest(), b = crypto.createHash('sha256').update(UI_PASSWORD).digest();
  const ok = crypto.timingSafeEqual(a, b), ip = ipOf(req);
  if (ok) { FEHL.delete(ip); return true; }
  const f = FEHL.get(ip) || { n: 0 }; f.n++;
  if (f.n >= 10) { f.bis = Date.now() + 15 * 60000; f.n = 0; log(`Weboberfläche: 10 falsche Passwörter von ${ip} – 15 min gesperrt`); tgSend(`⚠️ jd-sync: 10 falsche Passwörter von ${ip} – Weboberfläche 15 min gesperrt`).catch(() => { }); }
  FEHL.set(ip, f); return false;
}
// Formulare und Aktionen nur von der eigenen Seite annehmen (Schutz gegen fremde Webseiten im selben Browser, «CSRF»)
function herkunftOk(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const sfs = req.headers['sec-fetch-site'];
  if (sfs) return sfs === 'same-origin' || sfs === 'none';
  const o = req.headers.origin || req.headers.referer;
  if (!o) return true; // z. B. curl im Heimnetz
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
const body = req => new Promise(r => { let s = ''; req.on('data', c => { s += c; if (s.length > 1e5) req.destroy(); }); req.on('end', () => r(new URLSearchParams(s))); });
const SICH_HDR = { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'none'; form-action 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
const send = (res, code, html, headers = {}) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...SICH_HDR, ...headers }); res.end(html); };
http.createServer(async (req, res) => {
  if (gesperrt(req)) return send(res, 429, 'Zu viele falsche Passwörter – Weboberfläche für 15 Minuten gesperrt.');
  if (!authOk(req)) return send(res, 401, 'Anmeldung erforderlich', { 'WWW-Authenticate': 'Basic realm="jd-sync"' });
  if (!herkunftOk(req)) { log(`Abgelehnt: ${req.method} ${req.url} von fremder Seite (${req.headers.origin || req.headers.referer || req.headers['sec-fetch-site']})`); return send(res, 403, 'Abgelehnt: Anfrage kam nicht von der jd-sync-Seite.'); }
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && u.pathname === '/') return send(res, 200, page());
    if (u.pathname.startsWith('/wetter') && (await WX.route(req, res, u, body, send, page)) !== false) return;
    if (req.method === 'GET' && u.pathname === '/diagnose.json') { res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="jd-sync-diagnose.json"' }); const arb = load('arbeiten.json', { ops: {} }), ohne = Object.values(arb.ops || {}).filter(o => o.flaeche == null).sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
      const bsp = ohne.slice(0, 15).map(o => ({ id: o.id, feld: o.fieldName, art: o.type, start: o.start, maschinenTyp: o.machineType, links: o.rels, bedeckungLink: o.lk?.shapeFileAsync || null, bedeckung: o.cov || null, messungen: (o.measurements || []).map(m => ({ name: m.measurementName, felder: Object.keys(m).filter(k => k !== 'measurementName').slice(0, 20) })) }));
      return res.end(JSON.stringify({ version: VERSION, ...load('diagnose.json', { hinweis: 'Noch kein Abgleich gelaufen' }), arbeitsdaten: { letzter: st.arbLast || null, ok: st.arbOk || null, laeuft: st.arbProgress || null }, flaechen: st.flaechen || null, bedeckungskarte: st.covInfo || null, ohneFlaeche: { anzahl: ohne.length, beispiele: bsp } }, null, 1)); }
    if (req.method === 'GET' && u.pathname === '/status.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ version: VERSION, last: st.last, lastOk: st.lastOk, arbLast: st.arbLast, arbOk: st.arbOk, arbProgress: st.arbProgress || null, flaechen: st.flaechen, covInfo: st.covInfo, backupLast: st.backupLast, excelLast: st.excelLast, sicherung: Object.fromEntries(Object.entries(st.sich || {}).map(([k, v]) => [k, pick(v)])), pruefung: st.pruefung || null, rhythmus: rhythmText(), running: st.running })); }
    if (req.method === 'POST' && u.pathname === '/config') {
      const f = await body(req);
      ['clientId', 'redirectUri', 'apiBase', 'dbxAppKey', 'kundenEbene'].forEach(k => { if (f.has(k)) cfg[k] = f.get(k).trim(); });
      if (f.get('clientSecret')) cfg.clientSecret = f.get('clientSecret').trim();
      if (f.has('schreibrechte')) cfg.schreibrechte = f.get('schreibrechte') !== '0';
      saveCfg(); return send(res, 200, page('Gespeichert.'));
    }
    if (u.pathname === '/jd/login') { if (!cfg.clientId || !cfg.clientSecret) return send(res, 200, page('Zuerst Client-ID und Secret eintragen.', true)); res.writeHead(302, { Location: await jdAuthUrl() }); return res.end(); }
    if (req.method === 'POST' && u.pathname === '/jd/code') { const f = await body(req); await jdCodeFromUrl(f.get('url') || ''); return send(res, 200, page('Bei John Deere angemeldet.')); }
    let cbPath = ''; try { cbPath = new URL(cfg.redirectUri).pathname; } catch { }
    if (req.method === 'GET' && cbPath && u.pathname === cbPath && u.searchParams.get('code')) { await jdCodeFromUrl(u.href, { streng: true }); return send(res, 200, page('Bei John Deere angemeldet.')); }
    if (u.pathname === '/orgs') { await loadOrgs(); return send(res, 200, page('Organisationen neu geladen.')); }
    if (req.method === 'POST' && u.pathname === '/org') { const f = await body(req); const o = (st.orgs || []).find(x => x.id === f.get('orgId')); if (o) { cfg.orgId = o.id; cfg.orgName = o.name; saveCfg(); } return send(res, 200, page(o ? `Organisation «${o.name}» gewählt.` : 'Unbekannte Organisation', !o)); }
    if (u.pathname === '/dbx/login') { if (!cfg.dbxAppKey) return send(res, 200, page('Zuerst den Dropbox App key eintragen.', true)); res.writeHead(302, { Location: dbxAuthUrl() }); return res.end(); }
    if (req.method === 'POST' && u.pathname === '/dbx/code') { const f = await body(req); await dbxCode(f.get('code') || ''); return send(res, 200, page('Mit Dropbox verbunden.')); }
    if (req.method === 'POST' && u.pathname === '/arbeiten') {
      const f = await body(req);
      cfg.arbeitenAktiv = f.get('arbeitenAktiv') !== '0';
      if (/^\d{4}-\d{2}-\d{2}$/.test(f.get('arbeitenSeit') || '')) cfg.arbeitenSeit = f.get('arbeitenSeit');
      if (/^\d{4}-\d{2}-\d{2}$/.test(f.get('ertragSeit') || '')) cfg.ertragSeit = f.get('ertragSeit');
      if (st.kundenListe) cfg.ertragKunden = f.getAll('ertragKunden');
      saveCfg();
      if (f.get('neu')) { try { fs.unlinkSync(file('arbeiten.json')); } catch { } delete st.arbDateParams; saveSt(); log('Arbeitsdaten: Vorrat gelöscht, wird beim nächsten Abgleich neu geladen'); }
      // v72: gleich abgleichen (sonst erst beim nächsten geplanten Lauf – geänderte Ertrags-Kunden kamen nie sofort)
      const los = st.jd && st.dbx && cfg.orgId && !st.running; if (los) runSync('Einstellung Arbeitsdaten geändert');
      return send(res, 200, page((f.get('neu') ? 'Gespeichert – Arbeitsdaten werden komplett neu geladen.' : 'Gespeichert.') + (los ? ' Abgleich gestartet – dauert einige Minuten, Seite später neu laden.' : st.running ? ' Ein Abgleich läuft bereits; die Einstellung gilt ab dem nächsten.' : '')));
    }
    if (req.method === 'POST' && u.pathname === '/rhythmus') {
      const f = await body(req);
      if (['zeiten', 'intervall', 'anfrage'].includes(f.get('syncMode'))) cfg.syncMode = f.get('syncMode');
      const zeiten = String(f.get('syncZeiten') || '').split(/[,;\s]+/).map(toMinutes).filter(m => m != null);
      if (cfg.syncMode === 'zeiten' && !zeiten.length) return send(res, 200, page('Bitte mindestens eine Uhrzeit eintragen, z.B. 05:00', true));
      if (zeiten.length) cfg.syncZeiten = [...new Set(zeiten)].sort((a, b) => a - b).map(hmOf).join(', ');
      cfg.syncIntervall = Math.max(1, Math.min(24, +f.get('syncIntervall') || 3));
      if (toMinutes(f.get('syncVon')) != null) cfg.syncVon = hmOf(toMinutes(f.get('syncVon')));
      if (toMinutes(f.get('syncBis')) != null) cfg.syncBis = hmOf(toMinutes(f.get('syncBis')));
      cfg.pollMinutes = Math.max(1, Math.min(60, +f.get('pollMinutes') || 5));
      // bereits verstrichene Zeitpunkte von heute nicht nachholen
      { const { day, min } = tzNow(); const s = syncSlots().filter(x => x <= min).pop(); st.lastSyncSlot = s != null ? `${day}@${s}` : st.lastSyncSlot; saveSt(); }
      saveCfg(); log(`Rhythmus: ${rhythmText()}`); return send(res, 200, page(`Gespeichert – Abgleich ${rhythmText()}.`));
    }
    if (req.method === 'POST' && u.pathname === '/sicherung') {
      const f = await body(req), yes = k => f.get(k) === '1', clamp = (v, a, b, d) => Math.max(a, Math.min(b, Number.isFinite(+v) && v !== '' ? +v : d));
      Object.assign(cfg, { sicherungAktiv: yes('sicherungAktiv'), sicherungNas: yes('sicherungNas'), sicherungDbx: yes('sicherungDbx'), excelAktiv: yes('excelAktiv'), vmAktiv: f.has('vmAktiv') ? yes('vmAktiv') : cfg.vmAktiv, fkAktiv: f.has('fkAktiv') ? yes('fkAktiv') : cfg.fkAktiv, akAktiv: f.has('akAktiv') ? yes('akAktiv') : cfg.akAktiv, fbAktiv: f.has('fbAktiv') ? yes('fbAktiv') : cfg.fbAktiv, vsAktiv: f.has('vsAktiv') ? yes('vsAktiv') : cfg.vsAktiv, jdBackupAktiv: f.has('jdBackupAktiv') ? yes('jdBackupAktiv') : cfg.jdBackupAktiv,
        excelTag: clamp(f.get('excelTag'), 0, 6, 1), behaltTage: clamp(f.get('behaltTage'), 1, 365, 30), behaltMonate: clamp(f.get('behaltMonate'), 0, 120, 24), excelBehalt: clamp(f.get('excelBehalt'), 1, 520, 26), behaltJahre: f.has('behaltJahre') ? clamp(f.get('behaltJahre'), 0, 30, 10) : cfg.behaltJahre, jdBackupWochen: f.has('jdBackupWochen') ? clamp(f.get('jdBackupWochen'), 1, 104, 8) : cfg.jdBackupWochen });
      if (toMinutes(f.get('sicherungZeit')) != null) { const nz = hmOf(toMinutes(f.get('sicherungZeit'))); if (nz !== cfg.sicherungZeit) { cfg.sicherungZeit = nz; const { day, min } = tzNow(); if (min >= toMinutes(nz) && st.lastBackupDay !== day) { st.lastBackupDay = day; saveSt(); } } }
      const pth = k => { const v = String(f.get(k) || '').trim(); return v ? '/' + v.replace(/^\/+/, '').replace(/\/+$/, '') : null; };
      cfg.sicherungDbxPfad = pth('sicherungDbxPfad') || cfg.sicherungDbxPfad; cfg.excelPfad = pth('excelPfad') || cfg.excelPfad; cfg.datenPfad = pth('datenPfad') || cfg.datenPfad; cfg.vmDatenPfad = pth('vmDatenPfad') || cfg.vmDatenPfad; cfg.vmDbxPfad = pth('vmDbxPfad') || cfg.vmDbxPfad; cfg.fkDbxPfad = pth('fkDbxPfad') || cfg.fkDbxPfad;
      if (!cfg.sicherungNas && !cfg.sicherungDbx) return send(res, 200, page('Bitte mindestens eine Ablage (NAS oder Dropbox) wählen.', true));
      saveCfg(); return send(res, 200, page('Datensicherung gespeichert.'));
    }
    if (req.method === 'POST' && u.pathname === '/telegram') {
      const f = await body(req), tok = String(f.get('tgToken') || '').trim(), chat = String(f.get('tgChat') || '').trim();
      if (tok) cfg.tgToken = tok; cfg.tgChat = chat; cfg.tgAktiv = f.get('tgAktiv') !== '0'; saveCfg();
      return send(res, 200, page('Telegram gespeichert.'));
    }
    if (req.method === 'POST' && u.pathname === '/telegram/test') {
      const ok = await tgSend(`✅ jd-sync ${VERSION}: Testnachricht – Meldungen der IM-Programme kommen hier an.`, { force: true }); saveSt();
      return send(res, 200, page(ok ? 'Testnachricht gesendet.' : 'Testnachricht fehlgeschlagen: ' + (st.tgLast && st.tgLast.error), !ok));
    }
    if (req.method === 'POST' && u.pathname === '/sicherung/jetzt') { runBackup('manuell'); await sleep(1500); return send(res, 200, page('Sicherung gestartet – Ergebnis siehe Datensicherung bzw. Protokoll.')); }
    if (req.method === 'POST' && u.pathname === '/excel/jetzt') { runExcel(null, 'manuell').then(() => cfg.vmAktiv ? runVmExcel(null, 'manuell') : null).then(async () => { if (cfg.fkAktiv !== false) { const t = await dbxDownload(cfg.fkDatenPfad || '/faktura.json').catch(() => null); if (t) await runFkExcel(JSON.parse(t), 'manuell'); } }); await sleep(2000); return send(res, 200, page('Excel-Export gestartet – Ergebnis siehe Datensicherung bzw. Protokoll.')); }
    if (req.method === 'POST' && u.pathname === '/run') { runSync('manuell'); await sleep(300); return send(res, 200, page('Abgleich gestartet – Seite in ein paar Sekunden neu laden.')); }
    return send(res, 404, 'Nicht gefunden');
  } catch (e) { log('Fehler: ' + e.message); return send(res, 200, page(e.message, true)); }
}).listen(PORT, () => { log(`jd-sync Version ${VERSION} (${STAND}) läuft auf Port ${PORT} mit Node ${process.versions.node}`); if (!UI_PASSWORD || PW_KURZ) log('WARNUNG: UI_PASSWORD fehlt oder ist kürzer als 16 Zeichen'); if (+process.versions.node.split('.')[0] < 22) log('WARNUNG: Node ' + process.versions.node + ' erhält keine Sicherheitsupdates mehr – in docker-compose.yml image: node:24-alpine eintragen'); });
