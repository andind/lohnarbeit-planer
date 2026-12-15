/* IM-Verwaltung (früher Lohnarbeit-Planer) – App-Logik (ohne Fremdbibliotheken)
   Daten: lokal im Browser (offline) + Synchronisation mit Dropbox.
   app.js = Kern: Konstanten, Hilfsfunktionen, Datenhaltung, Rückgängig, Dropbox, Planung (Zeitachse, Ansichten), Dialoge,
   Zoom, Mehrfachauswahl, Tagesplan. Die Module stehen seit v166 im Ordner imv/ (Reihenfolge in index.html). */
'use strict';

// Version (bei jedem Update erhöhen – gleich wie CACHE in sw.js und VERSION im NAS-Dienst)
const APP_VERSION = '172', APP_STAND = '15.12.2026';
/* v172: Die IM-Verwaltung liegt im obersten Ordner – ihre App darf nicht den ganzen Ordner /lohnarbeit-planer/ umfassen, sonst gelten
   IM-Faktura, IM-Vermietung, IM-Applikationskarten usw. als «bereits installiert» (Android/Chrome) und lassen sich nicht als eigene App
   installieren. Deshalb Geltungsbereich (scope) und Start der App = index.html; die Adresse …/lohnarbeit-planer/ wird hier auf
   …/lohnarbeit-planer/index.html umgeschrieben (ohne Neuladen), damit die Seite im Geltungsbereich liegt und installierbar bleibt. */
function imvAdresse() { if (location.pathname.endsWith('/')) history.replaceState(history.state, '', location.pathname + 'index.html' + location.search + location.hash); }
imvAdresse();
const CFG = Object.assign({ appKey: '', dataPath: '/planung.json' }, window.APP_CONFIG || {});
const COLL = ['kunden', 'maschinen', 'auftraege', 'einstellungen', 'parzellen', 'produkte', 'felder']; // v161: «personal» und «pausen» entfernt (kein Modul Fahrer/Pausen)
const STATUS = { offen: 'Offen', geplant: 'Geplant', erledigt: 'Erledigt', verrechnet: 'Verrechnet' };
const EINHEITEN = ['ha', 'h', 'Stk', 'm³', 't', 'km', 'Ballen', 'pauschal'];
const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const ARBEITEN = ['Mulchen', 'Wegränder mulchen', 'Grubbern', 'Flachgrubbern', 'Eggen', 'Striegeln', 'Walzen',
  'Säen', 'Dreschen', 'Pressen', 'Kompaktlader-Arbeiten', 'Transport', 'Traktorarbeit'];
const KULTUREN = ['Weizen', 'Gerste', 'Triticale', 'Dinkel', 'Roggen', 'Hafer', 'Raps', 'Silomais', 'Körnermais',
  'Zuckerrüben', 'Kartoffeln', 'Soja', 'Sonnenblumen', 'Eiweisserbsen', 'Ackerbohnen', 'Kunstwiese', 'Naturwiese',
  'Zwischenfrucht', 'Gründüngung', 'Stoppeln'];
// Arbeiten, bei denen die Kultur immer Zuckerrüben ist (Rübenroden, Rüben säen …)
const RUEBEN_ARBEIT = /r[üu]e?ben\s*-?\s*(roden|s[äa]e?n|saat|ernte)/i;
const kuNormSafe = s => String(s || '').trim().toLowerCase();
const PAUSEN_TEXTE =['Mittag', 'Znüni', 'Zvieri', 'Tanken', 'Service', 'Umsetzen', 'Reparatur'];
const FARBEN = ['#1f77b4', '#d9480f', '#2b8a3e', '#9c36b5', '#c2255c', '#0b7285', '#e67700', '#5f3dc4'];
// [Name, Verrechnungseinheit, Arbeitsarten]
const SEED_MASCHINEN = [
  ['Kompaktlader Gehl', 'h', ['Kompaktlader-Arbeiten']], ['Kurzscheibenegge Amazone', 'ha', ['Eggen']],
  ['Grubber Ott 7 Zinken', 'ha', ['Grubbern']], ['Grubber Lemken mit Stabkrümler', 'ha', ['Grubbern']],
  ['Strohstriegel 6m', 'ha', ['Striegeln']], ['Cambridge Walze 6.3m/5m', 'ha', ['Walzen']],
  ['Cambridge Walze 5m mit Sägerät', 'ha', ['Säen', 'Walzen']], ['Prismenwalze 6m', 'ha', ['Walzen']],
  ['Mulcher', 'ha', ['Mulchen']], ['Mulcher für Wegränder', 'h', ['Wegränder mulchen']],
  ['Flachgrubber AgriFarm 4.5m', 'ha', ['Flachgrubbern']], ['Traktor mit Bedienung', 'h', ['Traktorarbeit', 'Transport']]
];

/* ================= Hilfsfunktionen ================= */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayIso = () => isoDate(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return addDays(x, -((x.getDay() + 6) % 7)); };
const kw = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); };
const fmtDate = (s, opt = { weekday: 'short', day: '2-digit', month: '2-digit' }) => s ? parseDate(s).toLocaleDateString('de-CH', opt) : '';
const fmtNum = n => (n === '' || n == null || isNaN(n)) ? '' : Number(n).toLocaleString('de-CH', { maximumFractionDigits: 2 });
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.').replace(/['’\s]/g, '')); return isNaN(n) ? null : n; };
const norm = s => String(s || '').trim().toLowerCase();
const uniqSort = arr => [...new Set(arr.filter(Boolean).map(s => String(s).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));

/* ---------- Eigene grosse Rückfragen statt Browser-Fenster (confirm/alert) ---------- */
// frage(text, { ok, nein, gefahr }) → Promise<true|false>; meldung(text) → Promise (nur OK)

/* ================= Datenhaltung ================= */
const Store = {
  data: null,
  load() {
    try { this.data = JSON.parse(ls('lp_data') || 'null'); } catch { this.data = null; }
    if (!this.data || typeof this.data !== 'object') this.data = { v: 2 };
    COLL.forEach(c => { if (!Array.isArray(this.data[c])) this.data[c] = []; });
    if (!ls('lp_seeded')) {
      SEED_MASCHINEN.forEach(([name, einheit, arbeitsarten], i) => {
        const id = 'm' + (101 + i);
        if (!this.data.maschinen.some(m => m.id === id)) this.data.maschinen.push({ id, upd: 1, artNr: String(101 + i), name, einheit, arbeitsarten, monate: [], aktiv: true });
      });
      ls('lp_seeded', '1');
    }
    this.migrate();
    this.save();
  },
  // Ältere Datenstände (v1) still angleichen – ohne Änderungszeit zu setzen, damit alle Geräte gleich migrieren
  migrate() {
    this.data.maschinen.forEach((m, i) => {
      if (m.del) return;
      if (!Array.isArray(m.arbeitsarten)) {
        const seed = /^m1\d\d$/.test(m.id) && SEED_MASCHINEN[+m.id.slice(1) - 101];
        m.arbeitsarten = seed && seed[0] === m.name ? seed[2].slice() : [];
      }
      if (!Array.isArray(m.monate)) m.monate = [];
    });
    // frühere Produktliste (Einstellungen) in eigene Sammlung übernehmen
    const cfgDoc = this.data.einstellungen.find(x => x.id === 'cfg' && !x.del);
    (cfgDoc && Array.isArray(cfgDoc.produkte) ? cfgDoc.produkte : []).forEach(p => {
      if (!p || !p.name || this.data.produkte.some(x => !x.del && x.name === p.name)) return;
      this.data.produkte.push({ id: 'pr-' + p.name.toLowerCase().replace(/[^a-z0-9äöü]+/g, '-'), upd: 1, name: p.name, einheit: p.einheit || 'l', preis: 0, aktuell: true });
    });
    this.data.auftraege.forEach(a => {
      if (a.del) return;
      if (a.maschine === undefined) a.maschine = Array.isArray(a.maschinen) ? (a.maschinen[0] || '') : '';
      if (a.flaeche === undefined) a.flaeche = a.einheit === 'ha' ? a.menge ?? null : null;
      if (a.wunsch === undefined) a.wunsch = a.wunschVon || a.wunschBis || '';
    });
  },
  v: 0, // Änderungszähler (Zwischenspeicher der Tagesplanung)
  save() { this.v++; ls('lp_data', JSON.stringify(this.data)); Undo.record(); },
  all(c) { return this.data[c].filter(x => !x.del); },
  get(c, id) { return this.data[c].find(x => x.id === id && !x.del); },
  put(c, obj, { silent } = {}) {
    obj.upd = Date.now();
    const i = this.data[c].findIndex(x => x.id === obj.id);
    if (i >= 0) this.data[c][i] = obj; else this.data[c].push(obj);
    this.save(); Sync.schedule(); if (!silent) App.render();
    return obj;
  },
  putMany(c, list) {
    const now = Date.now();
    list.forEach(obj => { obj.upd = now; const i = this.data[c].findIndex(x => x.id === obj.id); if (i >= 0) this.data[c][i] = obj; else this.data[c].push(obj); });
    this.save(); Sync.schedule(); App.render();
  },
  remove(c, id) {
    const o = this.data[c].find(x => x.id === id);
    if (!o) return;
    Object.keys(o).forEach(k => { if (k !== 'id') delete o[k]; });
    o.del = true; o.upd = Date.now();
    this.save(); Sync.schedule(); App.render();
  },
  cfg() { return Object.assign({ beginn: '07:00', ende: '19:00', pauseVon: '', pauseBis: '' }, this.get('einstellungen', 'cfg') || {}); },
  setCfg(patch, opt = { silent: true }) { return this.put('einstellungen', Object.assign({ id: 'cfg' }, this.get('einstellungen', 'cfg') || {}, patch), opt); },
  nextAuftragNr() {
    const y = new Date().getFullYear();
    const max = this.data.auftraege.reduce((m, a) => {
      const r = /^(\d{4})-(\d+)$/.exec(a.nr || ''); return r && +r[1] === y ? Math.max(m, +r[2]) : m;
    }, 0);
    return `${y}-${String(max + 1).padStart(3, '0')}`;
  }
};

/* ================= Rückgängig / Wiederholen =================
   Nach jedem Speichern werden die geänderten Einträge (Aufträge, Kunden, Einstellungen …) mit ihrem vorherigen Stand
   gemerkt. Rückgängig stellt diesen Stand wieder her – mit neuer Änderungszeit, damit die Synchronisation ihn übernimmt.
   Änderungen aus Dropbox, aus einem anderen Fenster oder automatische Ableitungen (Undo.skip) werden nicht gemerkt.
   Kurz aufeinanderfolgende Speicherungen (unter 1.5 s) gelten als ein Schritt. Gilt für die laufende Sitzung. */
const Undo = {
  cache: null, stack: [], redo: [], skip: 0, MAX: 60, SEP: '\u0001',
  snapshot() { const m = new Map(); COLL.forEach(c => (Store.data[c] || []).forEach(x => m.set(c + this.SEP + x.id, JSON.stringify(x)))); return m; },
  base() { this.cache = this.snapshot(); },
  record() {
    if (!this.cache) return; // erst nach dem Laden
    const now = this.snapshot();
    if (this.skip > 0) { this.cache = now; return; }
    const ch = [];
    now.forEach((v, k) => { const o = this.cache.get(k); if (o !== v) ch.push({ k, before: o ?? null }); });
    this.cache.forEach((v, k) => { if (!now.has(k)) ch.push({ k, before: v }); });
    this.cache = now; if (!ch.length) return;
    const t = Date.now(), top = this.stack[this.stack.length - 1];
    if (top && !top.closed && t - top.t < 1500) { ch.forEach(c => { if (!top.ch.some(x => x.k === c.k)) top.ch.push(c); }); top.t = t; }
    else { this.stack.push({ t, ch }); if (this.stack.length > this.MAX) this.stack.shift(); }
    this.redo = []; undoBtns();
  },
  // Stand vor «e» herstellen; der Gegenschritt kommt auf «to»
  apply(e, to) {
    const t = Date.now(), back = [];
    e.ch.forEach(({ k, before }) => {
      const [c, id] = k.split(this.SEP), arr = Store.data[c]; if (!arr) return;
      const i = arr.findIndex(x => x.id === id); back.push({ k, before: i >= 0 ? JSON.stringify(arr[i]) : null });
      const obj = before ? JSON.parse(before) : { id, del: true }; obj.upd = t;
      if (i >= 0) arr[i] = obj; else arr.push(obj);
    });
    to.push({ t: 0, ch: back, closed: true, label: e.label || undoLabel(e) });
    this.skip++; try { Store.save(); } finally { this.skip--; }
    Sync.schedule(); App.render(); undoBtns();
  },
  undo() { if (Dlg.el && Dlg.el.open) return; const e = this.stack.pop(); if (!e) { toast('Nichts zum Rückgängigmachen.'); return; } const l = e.label || undoLabel(e); this.apply(e, this.redo); toast('↶ Rückgängig: ' + l); },
  again() { if (Dlg.el && Dlg.el.open) return; const e = this.redo.pop(); if (!e) return; const l = e.label; this.apply(e, this.stack); toast('↷ Wiederholt: ' + l); }
};
function undoLabel(e) {
  const SEP = Undo.SEP, [c, id] = e.ch[0].k.split(SEP), doc = Store.data[c] && (Store.data[c].find(x => x.id === id) || (e.ch[0].before ? JSON.parse(e.ch[0].before) : null)) || {};
  const n = e.ch.length > 1 ? ` (+${e.ch.length - 1})` : '';
  if (c === 'auftraege') return `Auftrag ${doc.nr || ''} ${doc.arbeit ? '· ' + doc.arbeit : ''}`.trim() + n;
  if (c === 'einstellungen') return (/^eb-/.test(id) ? 'Eigener Betrieb' : /^rs-/.test(id) ? 'Rübensamen' : /^vb/.test(id) ? 'Vorbestellung Spritzen' : 'Einstellungen') + n;
  const L = { kunden: 'Kunde', maschinen: 'Maschine', parzellen: 'Parzelle', produkte: 'Produkt', felder: 'Feld' };
  return `${L[c] || c}${doc.name ? ' ' + doc.name : ''}` + n;
}
function undoBtns() {
  const u = document.getElementById('hdrUndo'), r = document.getElementById('hdrRedo'); if (!u || !r) return;
  const e = Undo.stack[Undo.stack.length - 1], f = Undo.redo[Undo.redo.length - 1];
  u.disabled = !e; u.title = e ? `Rückgängig: ${e.label || undoLabel(e)} (Ctrl+Z)` : 'Nichts zum Rückgängigmachen';
  r.disabled = !f; r.title = f ? `Wiederholen: ${f.label} (Ctrl+Y)` : 'Nichts zum Wiederholen';
}
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return; const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
  const a = document.activeElement; if (a && (a.matches('input, textarea, select, [contenteditable]'))) return; // dort gilt das Rückgängig des Eingabefelds
  if (Dlg.el && Dlg.el.open) return;
  e.preventDefault(); if (k === 'y' || e.shiftKey) Undo.again(); else Undo.undo();
});

function mergeData(a, b) {
  const out = { v: 2 };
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

/* ================= Dropbox: Anmeldung, Dateizugriff, Abgleich =================
   Gemeinsamer Code in gemeinsam/im-basis.js (imDropbox/imSync, seit v165 / IM_BASIS 4) – hier nur, was die IM-Verwaltung anders macht. */
const { Auth, Drive } = imDropbox({ pre: 'lp', datei: '/planung.json', nachAbmelden: () => { App.render(); Sync.setState('login'); } });
const Sync = imSync({
  pre: 'lp', Auth, Drive,
  daten: () => Store.data,
  uebernehmen(merged, changed) { Store.data = merged; Store.migrate(); Undo.skip++; try { Store.save(); } finally { Undo.skip--; } if (changed) App.render(); },
  danach() { if (typeof icsWrite === 'function') icsWrite().catch(e => console.warn(e)); }, // Kalenderabo nachführen
  beiAnmeldefehler: () => App.render()
});

/* ================= Abgeleitete Angaben ================= */
const kundeName = id => { const k = Store.get('kunden', id); return k ? k.name : '(ohne Kunde)'; };
const kundeLabel = k => `${k.name}${k.ort ? ' – ' + k.ort : ''}${k.nr ? ' (' + k.nr + ')' : ''}`;
const maschine = id => id ? Store.get('maschinen', id) : null;
const byArtNr = (a, b) => (a.artNr || '').localeCompare(b.artNr || '', 'de', { numeric: true }) || a.name.localeCompare(b.name, 'de');
const byPrio = (a, b) => (a.prio ?? 9999) - (b.prio ?? 9999) || byArtNr(a, b);
const statusOf = a => a.status || (a.datum ? 'geplant' : 'offen');
const isOpen = a => ['offen', 'geplant'].includes(statusOf(a));
function mapsUrl(q) { return `https://maps.apple.com/?q=${encodeURIComponent(q)}`; }
function monthsLabel(arr) {
  const on = Array.from({ length: 12 }, (_, i) => !arr || !arr.length || arr.includes(i + 1));
  if (on.every(Boolean)) return 'ganzes Jahr';
  const runs = [];
  for (let i = 0; i < 12; i++) {
    if (on[i] && !on[(i + 11) % 12]) { let j = i; while (on[(j + 1) % 12] && (j + 1) % 12 !== i) j = (j + 1) % 12; runs.push(i === j ? MONATE[i] : `${MONATE[i]}–${MONATE[j]}`); }
  }
  return runs.join(', ');
}
const inSeason = () => true; // Saison-Monate entfallen (v78): Maschinen werden in der Maschinenliste aktiv/inaktiv geschaltet
const fits = (m, arbeit) => !arbeit || !(m.arbeitsarten || []).length || m.arbeitsarten.some(x => norm(x) === norm(arbeit));
const defaultDauer = (m, fl) => (m && m.leistung > 0 && fl > 0) ? Math.ceil(fl / m.leistung * 4) / 4 : null;
const dauerOf = a => a.dauer ?? defaultDauer(maschine(a.maschine), a.flaeche);
const hrs = n => n == null ? '' : fmtNum(n) + ' h';
const wishTxt = a => a.wunsch ? `Wunsch ${fmtDate(a.wunsch)}` : 'kein Wunschdatum';
const wishLate = a => a.wunsch && a.wunsch < todayIso() && !a.datum;
const artKultur = a => `${esc(a.arbeit || '')}${a.kultur ? `${a.arbeit ? ' · ' : ''}<span class="kultur">${esc(a.kultur)}</span>` : ''}`;

/* ---------- Listen: Arbeitsarten & Kulturen (bearbeitbar unter «Mehr») ---------- */
// Doppelte entfernen, eigene Reihenfolge behalten
const uniqKeep = arr => { const seen = new Set(); return arr.map(v => String(v || '').trim()).filter(v => v && !seen.has(norm(v)) && seen.add(norm(v))); };
const Lists = {
  arbeitsarten() {
    const c = Store.cfg();
    const l = Array.isArray(c.arbeitsarten) ? c.arbeitsarten.slice()
      : uniqSort([...ARBEITEN, ...Store.all('maschinen').flatMap(m => m.arbeitsarten || []), ...Store.all('auftraege').map(a => a.arbeit)]);
    if (!l.some(x => /spritz|pflanzenschutz/i.test(x))) l.push('Spritzen'); // für das Modul Spritzen
    return l;
  },
  // Auftragserfassung: nur Arbeiten, für die zurzeit eine Maschine aktiv ist (ohne solche Maschinen: alle)
  aktiveArbeiten() {
    const M = Store.all('maschinen').filter(m => m.aktiv !== false), set = new Set(M.flatMap(m => (m.arbeitsarten || []).map(norm)));
    if (!set.size) return this.arbeitsarten();
    const l = this.arbeitsarten().filter(x => set.has(norm(x)));
    M.flatMap(m => m.arbeitsarten || []).forEach(x => { if (!l.some(y => norm(y) === norm(x))) l.push(x); });
    return l;
  },
  produkte() { return Store.all('produkte').filter(p => p.aktuell !== false).sort((a, b) => a.name.localeCompare(b.name, 'de')); },
  duesen() { const l = Store.cfg().duesen; return Array.isArray(l) ? l.slice() : []; },
  traktoren() { const l = Store.cfg().traktoren; return Array.isArray(l) ? l.slice() : []; },
  kulturen() {
    const c = Store.cfg();
    return Array.isArray(c.kulturen) ? c.kulturen.slice() : uniqSort([...KULTUREN, ...Store.all('auftraege').map(a => a.kultur)]);
  },
  // neue Werte automatisch in die Liste aufnehmen
  ensure(kind, values) {
    const cur = this[kind](); const add = values.map(v => String(v || '').trim()).filter(v => v && !cur.some(x => norm(x) === norm(v)));
    if (add.length || !Array.isArray(Store.cfg()[kind])) Store.setCfg({ [kind]: uniqKeep([...cur, ...add]) });
  }
};

/* ---------- Zeitachse ---------- */
const toMin = t => { if (t == null || t === '') return null; const [h, m] = String(t).split(':').map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };
const fromMin = m => m >= 1440 ? '24:00' : `${pad(Math.floor(m / 60))}:${pad(Math.round(m % 60))}`;
const lenOf = a => Math.round((dauerOf(a) || 1) * 60);
// Ablauf einer Maschine an einem Tag. Aufträge überlappen nie: wer in einen laufenden Auftrag fällt,
// wird direkt dahinter angedockt. Aufträge ohne feste Startzeit docken ab Arbeitsbeginn bzw. am vorherigen an.
// Tagesplan einer Maschine. Mehrtägige Aufträge: «durchgehend» (Standard, rund um die Uhr über Mitternacht)
// oder a.mehrtag === 'arbeitszeit' (pro Tag nur von Arbeitsbeginn bis Arbeitsende, Rest am Folgetag).
// Items: { a, start, end (≤1440), rawEnd, rest (Minuten für die Folgetage), fixed, pushed, noDur, over, tag, az, cont }
const SCHED_MAXD = 31, _sched = new Map(); let _schedV = -1;
function schedule(d, mid, depth = 0) {
  if (_schedV !== Store.v) { _sched.clear(); _schedV = Store.v; }
  const key = d + '|' + mid; if (_sched.has(key)) return _sched.get(key);
  const orders = Store.all('auftraege').filter(a => a.datum === d && (a.maschine || '') === mid)
    .sort((x, y) => (toMin(x.zeit) ?? 9999) - (toMin(y.zeit) ?? 9999) || (x.nr || '').localeCompare(y.nr || ''));
  const cfg = Store.cfg(), beginn = toMin(cfg.beginn) ?? 420, ende = toMin(cfg.ende) ?? 1140, azEnd = ende > beginn ? ende : 1440;
  // Aufträge der Vortage, die noch weiterlaufen: Rest als Fortsetzung
  const carry = [];
  if (depth < SCHED_MAXD) {
    const pd = isoDate(addDays(parseDate(d), -1)), prev = schedule(pd, mid, depth + 1);
    [...prev.carry, ...prev.items].filter(it => it.rest > 0).forEach(it => {
      const az = it.a.mehrtag === 'arbeitszeit', s = az ? beginn : 0, cap = az ? azEnd - beginn : 1440;
      const seg = Math.min(it.rest, cap), rest = it.rest - seg;
      carry.push({ a: it.a, start: s, end: s + seg, rawEnd: az ? s + seg : it.rest, rest, cont: true, fixed: true, over: rest > 0, tag: (it.tag || 1) + 1, az });
    });
  }
  const carryEnd = carry.reduce((m, c) => Math.max(m, c.end), 0);
  let prevEnd = carryEnd || null;
  const items = orders.map(a => {
    const want = toMin(a.zeit), fixed = want != null, len = lenOf(a), az = a.mehrtag === 'arbeitszeit';
    let t = fixed ? want : Math.max(prevEnd ?? beginn, carryEnd ? beginn : 0);
    if (prevEnd != null && t < prevEnd) t = prevEnd;
    let end, rest;
    if (az) { const cap = t < azEnd ? azEnd - t : 1440 - t, seg = Math.min(len, Math.max(0, cap)); end = t + seg; rest = len - seg; prevEnd = end; }
    else { end = t + len; rest = Math.max(0, end - 1440); prevEnd = end; }
    return { a, start: t, end: Math.min(1440, end), rawEnd: end, rest, fixed, pushed: fixed && t !== want, noDur: !dauerOf(a), over: rest > 0, tag: 1, az };
  });
  const res = { items, carry, all: [...carry, ...items] };
  _sched.set(key, res);
  return res;
}
// Endzeit mit Tagesangabe, z. B. «03:00 (+1)» bei Aufträgen über Mitternacht
const endLbl = it => it.rawEnd > 1440 ? `${fromMin(it.rawEnd % 1440)} (+${Math.floor(it.rawEnd / 1440)})` : fromMin(it.end);
const rangeLbl = it => `${fromMin(it.start)}–${endLbl(it)}`;
const contLbl = it => `↪ Fortsetzung vom ${fmtDate(it.a.datum, { day: '2-digit', month: '2-digit' })}${it.tag > 2 || it.over ? ` (Tag ${it.tag})` : ''}`;
// Hinweis für Aufträge, die am Folgetag weiterlaufen
const weiterLbl = it => it.az ? `⏩ weiter am ${fmtDate(isoDate(addDays(parseDate(it.a.datum), (it.tag || 1))), { weekday: 'short', day: '2-digit', month: '2-digit' })}` : `🌙 läuft bis ${endLbl(it)}`;
const startOf = a => a.datum ? (schedule(a.datum, a.maschine || '').items.find(i => i.a.id === a.id)?.start ?? null) : null;
function capacity() { const c = Store.cfg(); return Math.max(0, (toMin(c.ende) ?? 1140) - (toMin(c.beginn) ?? 420)); }
// Magnet: Startzeit rastet an Arbeitsbeginn, am Ende eines Auftrags oder so ein, dass das Ende an den nächsten Auftrag stösst
function snapStart(d, mid, exclude, desired, len) {
  const SNAP = 30, b = toMin(Store.cfg().beginn) ?? 420;
  const sc = schedule(d, mid), others = sc.items.filter(it => !exclude.includes(it.a.id));
  const cands = [b, ...sc.carry.map(c => c.end), ...others.map(o => o.end), ...others.map(o => o.start - len)].filter(c => c >= 0 && c <= 1425);
  let best = null;
  cands.forEach(c => { if (Math.abs(c - desired) <= SNAP && (best == null || Math.abs(c - desired) < Math.abs(best - desired))) best = c; });
  return best ?? Math.max(0, Math.min(1425, Math.round(desired / 15) * 15));
}
// Ist für eine Arbeit genau eine (aktive) Maschine hinterlegt, wird sie neuen Aufträgen automatisch zugewiesen
function soleMachine(arbeit) {
  if (!arbeit) return null;
  const l = Store.all('maschinen').filter(m => m.aktiv !== false && (m.arbeitsarten || []).some(x => norm(x) === norm(arbeit)));
  return l.length === 1 ? l[0] : null;
}
function machinesFor(iso, arbeit, keepId) {
  const day = iso || todayIso();
  const list = Store.all('maschinen').filter(m => (m.aktiv !== false && inSeason(m, day)) || m.id === keepId).sort(byPrio);
  return { passend: list.filter(m => fits(m, arbeit)), andere: list.filter(m => !fits(m, arbeit)) };
}

// Aufträge ohne feste Startzeit an ihrer aktuellen Position festhalten (bevor ein anderer mit Uhrzeit dazukommt)
function freezeDay(d, mid, exclude) {
  return schedule(d, mid).items.filter(it => !it.fixed && !exclude.includes(it.a.id)).map(it => ({ ...it.a, zeit: fromMin(it.start) }));
}
// Aufträge an einer Stelle einfügen; alle folgenden rutschen nach hinten.
// opt: { minute } (Tagesansicht, Zeigerposition) | { beforeId } (auf einen Auftrag gezogen) | {} (am Ende anhängen)
function insertAt(d, mid, list, opt = {}) {
  const ids = list.map(a => a.id), b = toMin(Store.cfg().beginn) ?? 420;
  const sc = schedule(d, mid), items = sc.items.filter(it => !ids.includes(it.a.id));
  const cEnd = sc.carry.reduce((m, c) => Math.max(m, c.end), 0);
  let idx = items.length, t0 = items.length ? items[items.length - 1].end : Math.max(b, cEnd);
  if (opt.beforeId) {
    const i = items.findIndex(it => it.a.id === opt.beforeId);
    if (i >= 0) { idx = i; t0 = items[i].start; }
  } else if (opt.minute != null) {
    const m = opt.minute, hit = items.findIndex(it => m >= it.start && m < it.end);
    if (hit >= 0) { const it = items[hit]; if (m < (it.start + it.end) / 2) { idx = hit; t0 = it.start; } else { idx = hit + 1; t0 = it.end; } }
    else { idx = items.filter(it => it.start < m).length; t0 = snapStart(d, mid, ids, opt.top ?? m, lenOf(list[0])); }
  }
  if (idx > 0) t0 = Math.max(t0, items[idx - 1].end);
  const out = [];
  items.slice(0, idx).forEach(it => out.push({ ...it.a, zeit: fromMin(it.start) }));
  let t = t0;
  list.forEach(a => { Object.assign(a, { datum: d, maschine: mid, status: 'geplant', zeit: fromMin(Math.min(1425, t)) }); t += lenOf(a); out.push(a); });
  items.slice(idx).forEach(it => { const s = Math.max(it.start, t); out.push({ ...it.a, zeit: fromMin(Math.min(1425, s)) }); t = s + lenOf(it.a); });
  return out;
}
// nur geänderte Aufträge speichern
function putChanged(list) {
  const keys = ['datum', 'zeit', 'maschine', 'status', 'dauer', 'dauerManuell'];
  const ch = list.filter(a => { const o = Store.get('auftraege', a.id); return !o || keys.some(k => (o[k] ?? '') !== (a[k] ?? '')); });
  if (ch.length) Store.putMany('auftraege', ch); else App.render();
}
function setMachineDauer(a, mid) {
  if ((a.maschine || '') !== mid || !a.dauerManuell) { a.dauer = defaultDauer(maschine(mid), a.flaeche); a.dauerManuell = false; }
}
// Angedockte Aufträge mit fester Zeit, die nach hinten rutschen mussten, an ihrer neuen Zeit festhalten
function settleDay(d, mid) {
  const out = schedule(d, mid).items.filter(it => it.pushed).map(it => ({ ...it.a, zeit: fromMin(it.start) }));
  if (out.length) Store.putMany('auftraege', out);
}
/* ---------- Auftragslänge durch Ziehen am Ende ändern (Tagesansicht) ---------- */
function attachResize(h) {
  const blk = h.closest('.blk'), horiz = App.tlH, STEP = 15;
  h.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const a0 = Store.get('auftraege', h.dataset.rsz); if (!a0) return;
    // start = Beginn dieses Blocks, used = Minuten des Auftrags vor diesem Block (Vortage), cap = Platz an diesem Tag
    const cfg = Store.cfg(), b0 = toMin(cfg.beginn) ?? 420, e0 = toMin(cfg.ende) ?? 1140, azEnd = e0 > b0 ? e0 : 1440;
    const start = +h.dataset.s, used = +h.dataset.c || 0, az = !!h.dataset.az, cap = (az && start < azEnd ? azEnd : 1440) - start;
    const len0 = lenOf(a0), p0 = horiz ? e.clientX : e.clientY, minLen = used + STEP;
    let len = len0;
    const drg = blk.getAttribute('draggable'); blk.removeAttribute('draggable');
    blk.classList.add('resizing');
    const lbl = document.createElement('span'); lbl.className = 'rszlbl'; blk.appendChild(lbl);
    const show = () => {
      const seg = Math.min(cap, len - used), more = len - used > cap;
      blk.style[horiz ? 'width' : 'height'] = Math.max(20, seg * PX - 2) + 'px';
      const tot = Math.round(len / 60 * 100) / 100, dt = tot >= 24 ? ` (${Math.floor(tot / 24)} T ${fmtNum(r2(tot % 24))} h)` : '';
      lbl.textContent = az ? `${fromMin(start)}–${fromMin(start + seg)}${more ? ' ⏩' : ''} · total ${hrs(tot)}${dt}`
        : `${used ? 'bis' : fromMin(start) + '–'} ${endLbl({ end: Math.min(1440, start + len - used), rawEnd: start + len - used })} · total ${hrs(tot)}${dt}`;
    };
    show();
    try { h.setPointerCapture(e.pointerId); } catch { }
    const move = ev => {
      const dm = ((horiz ? ev.clientX : ev.clientY) - p0) / UIZ() / PX;
      len = Math.max(minLen, Math.round((len0 + dm) / STEP) * STEP);
      show();
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      blk.classList.remove('resizing'); if (drg) blk.setAttribute('draggable', drg);
      // den Klick nach dem Loslassen nicht als «Auftrag öffnen» werten
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', stop, true); setTimeout(() => window.removeEventListener('click', stop, true), 350);
      if (len === len0) { lbl.remove(); App.render(); return; }
      const a = { ...Store.get('auftraege', a0.id), dauer: Math.round(len / 60 * 100) / 100, dauerManuell: true };
      Store.putMany('auftraege', [a]);
      const d = a.datum, mid = a.maschine || '', days = Math.min(SCHED_MAXD, Math.ceil(Math.max(len, len0) / (az ? Math.max(60, azEnd - b0) : 1440)) + 1);
      for (let n = 0; n <= days; n++) settleDay(isoDate(addDays(parseDate(d), n)), mid);
      toast(`${kundeName(a.kunde)}: Dauer ${hrs(a.dauer)}`);
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
}
/* ---------- Verschieben (einzeln oder mehrere) ---------- */
// tgt: { unplan:true } | { datum, mid, minute?, top?, beforeId? }
async function moveOrders(ids, draggedId, tgt) {
  const list = ids.map(id => Store.get('auftraege', id)).filter(a => a && isOpen(a)).map(a => ({ ...a }));
  if (!list.length) return;
  if (tgt.unplan) { list.forEach(a => { a.datum = ''; a.zeit = ''; a.status = 'offen'; }); Store.putMany('auftraege', list); return; }
  const drag = list.find(a => a.id === draggedId) || list[0];
  const groupShift = list.length > 1 && list.every(a => a.datum);
  const dragMid = drag.maschine || '';
  const target = a => {
    if (!groupShift) return { datum: tgt.datum, mid: tgt.mid };
    const delta = Math.round((parseDate(tgt.datum) - parseDate(drag.datum)) / 864e5);
    return { datum: isoDate(addDays(parseDate(a.datum), delta)), mid: (a.maschine || '') === dragMid ? tgt.mid : (a.maschine || '') };
  };
  const plan = list.map(a => ({ a, ...target(a) }));
  const misfit = plan.filter(p => { const m = maschine(p.mid); return m && p.a.arbeit && !fits(m, p.a.arbeit) && p.mid !== (p.a.maschine || ''); });
  if (misfit.length && !await frage(misfit.length === 1
    ? `«${maschine(misfit[0].mid).name}» ist nicht für «${misfit[0].a.arbeit}» erfasst. Trotzdem einplanen?`
    : `${misfit.length} Aufträge passen nicht zur Arbeitsart der Maschine. Trotzdem verschieben?`)) return;
  if (!groupShift) { // einzeln oder aus «nicht eingeplant»: als Block einfügen, Folgende rutschen nach
    const ordered = [drag, ...list.filter(a => a !== drag)];
    ordered.forEach(a => setMachineDauer(a, tgt.mid));
    putChanged(insertAt(tgt.datum, tgt.mid, ordered, { minute: tgt.minute, top: tgt.top, beforeId: tgt.beforeId }));
    return;
  }
  // Gruppe bereits eingeplanter Aufträge: Abstände bleiben, danach Überlappungen nach hinten auflösen
  const starts = Object.fromEntries(list.map(a => [a.id, startOf(a)]));
  const moving = list.map(a => a.id);
  plan.forEach(p => { setMachineDauer(p.a, p.mid); p.a.maschine = p.mid; p.a.datum = p.datum; p.a.status = 'geplant'; });
  const keys = [...new Set(plan.map(p => p.datum + '|' + p.mid))];
  const frozen = keys.flatMap(k => { const [d, m] = k.split('|'); return freezeDay(d, m, moving); });
  if (tgt.minute != null && starts[drag.id] != null) {
    const delta = snapStart(tgt.datum, tgt.mid, moving, tgt.top ?? tgt.minute, lenOf(drag)) - starts[drag.id];
    plan.forEach(p => { const s = starts[p.a.id]; p.a.zeit = fromMin(Math.max(0, Math.min(1425, s + delta))); });
  } else plan.forEach(p => { p.a.zeit = fromMin(starts[p.a.id] ?? (toMin(Store.cfg().beginn) ?? 420)); });
  Store.putMany('auftraege', [...frozen, ...list]);
  const settled = keys.flatMap(k => { const [d, m] = k.split('|'); return schedule(d, m).items.filter(it => it.pushed).map(it => ({ ...it.a, zeit: fromMin(it.start) })); });
  if (settled.length) Store.putMany('auftraege', settled);
}
// Nicht eingeplanten Auftrag an einer freien Stelle einsetzen (Auswahl nach langem Drücken)
function placeFromPicker(id, d, mid, minute) {
  const a = { ...Store.get('auftraege', id) }; if (!a.id) return;
  setMachineDauer(a, mid);
  putChanged(insertAt(d, mid, [a], minute == null ? {} : { minute, top: minute }));
  toast(`${kundeName(a.kunde)} eingeplant`);
}

/* ================= App / Ansichten ================= */
let PX = 0.75; // Pixel pro Minute in der Tages-Zeitachse (45 px pro Stunde bei Zoom 100 %)
const ZOOM_MIN = 0.4, ZOOM_MAX = 3;
const App = {
  view: ls('lp_view') || 'auftraege',
  filter: { auftraege: 'offen', q: '', kq: '', aview: ls('lp_aview') || 'karten' },
  al: { von: '', bis: '', k: '', a: '', c: '', m: '', f: '', grp: '', sort: 'wunsch', limit: 300 },
  abr: { minHa: ls('lp_abrmin') || '', bed: ls('lp_abrbed') || '', von: null, bis: null, k: [], a: [], f: [], m: [], c: [], q: '', src: '', ab: '', grp: '', sort: 'desc', limit: 300, open: null },
  jdb: { minHa: ls('lp_jdbmin') || '', bed: ls('lp_jdbbed') || '', rows: null, meta: null, von: null, bis: null, k: [], a: [], f: [], m: [], c: [], q: '', grp: '', sort: 'desc', limit: 300, open: null },
  plan: { ua: '', um: '', us: ls('lp_pus') || 'wunsch', axW: ls('lp_axW') || 'tage', axT: ls('lp_axT') || 'senkrecht', side: ls('lp_pside') !== '0', upos: ls('lp_upos') || 'neben', mode: ls('lp_pmode') || 'woche', date: new Date(), aa: '', nurBelegt: false },
  lastView: null, tlScroll: null, resetScroll: false, sel: new Set(), selMode: false, fs: false,
  spray: { ao: !!ls('lp_spao'), von: todayIso(), bis: isoDate(addDays(new Date(), 6)), off: new Set(), tab: 'plan', stamm: 'produkte', jq: '', jy: '', jsort: 'desc', jf: null, jfOpen: false, jlimit: 200,
    ak: '', av: `${new Date().getFullYear()}-01-01`, ab: todayIso(), ag: false, ny: 0, nk: '', nc: '', ngep: false, pk: '', pall: false, prq: '', prall: false },
  alimit: 150,
  go(v) { if (v === 'verwaltung') v = VERW.includes(ls('lp_verw')) ? ls('lp_verw') : 'jdbericht'; this.view = v; ls('lp_view', v); this.lastView = null; this.tlScroll = null; window.scrollTo(0, 0); this.render(); },
  render() {
    jdbKorrSync(); // v137: von Hand korrigierte Arbeitsgänge (Kunde/Feld/Kultur)
    if (this.view === 'rueben' && !rsOn()) this.view = 'auftraege';
    if (this.view === 'betrieb' && typeof ebOn === 'function' && !ebOn()) this.view = 'auftraege'; // Modul «Eigener Betrieb» (betrieb.js)
    rsNav();
    if (typeof ebNav === 'function') ebNav();
    const navV = ['maschinen', 'pruefung'].includes(this.view) ? 'mehr' : VERW.includes(this.view) ? 'verwaltung' : this.view;
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === navV));
    const fresh = this.lastView !== this.view; this.lastView = this.view;
    const v = Views[this.view] || Views.auftraege;
    const tl = $('.cal'); if (tl && !this.resetScroll) this.tlScroll = { top: tl.scrollTop, left: tl.scrollLeft };
    if (this.resetScroll) { this.tlScroll = null; this.resetScroll = false; }
    document.body.classList.toggle('fs-plan', this.fs && this.view === 'plan');
    document.body.classList.toggle('fs-plan', (this.fs && this.view === 'plan') || (this.view === 'jdbericht' && !!(this.jdb && this.jdb.fs)) || (this.view === 'abrechnung' && !!(this.abr && this.abr.fs)));
    if (fresh) $('#toolbar').innerHTML = v.toolbar();
    if (v.refreshToolbar) v.refreshToolbar();
    // v167: Scroll-Lage der Tabellen und der Seite beim Neuzeichnen derselben Ansicht behalten (z. B. Ankreuzen in Bericht/Abrechnung)
    const SCR = '.dscroll, .dfit, .tscroll', keep = !fresh ? { y: window.scrollY, x: window.scrollX, el: $$('#content ' + SCR.replace(/, /g, ', #content ')).map(e => [e.scrollTop, e.scrollLeft]) } : null;
    $('#content').innerHTML = v.content();
    vzApply();
    if (v.after) v.after();
    dfitUpd(); dfitObserve();
    if (keep) {
      const els = $$('#content ' + SCR.replace(/, /g, ', #content '));
      if (els.length === keep.el.length) els.forEach((e, i) => { const [t, l] = keep.el[i]; if (t) e.scrollTop = t; if (l) e.scrollLeft = l; });
      if (keep.y || keep.x) window.scrollTo(keep.x, keep.y);
    }
    stickyUpd();
    renderSelbar();
    hdrUpdate();
    Sync.setState();
  }
};

// Unternavigation im Modul «Mehr»: Einstellungen, Kunden, Maschinen
// Modul Verwaltung = Bericht, Abrechnung und Kunden (Unterreiter); merkt sich den zuletzt benutzten Reiter
const VERW = ['jdbericht', 'abrechnung', 'kunden'];
const verwNav = cur => { ls('lp_verw', cur); return `<div class="seg mehrnav">${[['jdbericht', 'Bericht'], ['abrechnung', 'Abrechnung'], ['kunden', 'Kunden']].map(([v, l]) => `<button type="button" data-view="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`; };

/* ---------- Zweites Fenster: gleiche App, anderer Bereich, Daten bleiben zwischen den Fenstern abgeglichen ---------- */
// Knöpfe in der Titelleiste: «Zweites Fenster» nur am PC (Maus, breiter Bildschirm), «Vollbild» je nach Bereich
const isPC = () => matchMedia('(pointer: fine) and (hover: hover) and (min-width: 1000px)').matches;
const FS_VIEWS = { plan: () => App.fs, jdbericht: () => !!(App.jdb && App.jdb.fs), abrechnung: () => !!(App.abr && App.abr.fs) };
const fsOn = () => FS_VIEWS[App.view] ? FS_VIEWS[App.view]() : !!document.fullscreenElement;
function fsToggle() {
  if (App.view === 'plan') App.fs = !App.fs;
  else if (App.view === 'jdbericht') App.jdb.fs = !App.jdb.fs;
  else if (App.view === 'abrechnung') App.abr.fs = !App.abr.fs;
  else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('Vollbild ist hier nicht möglich.')); return; }
  App.render();
}
function hdrUpdate() {
  const w = $('#hdrWin'), f = $('#hdrFs'); if (!w || !f) return;
  const hz = $('#hdrZoom'); if (hz) hz.hidden = App.view === 'plan'; // Planung: eigener Zoom in der Werkzeugleiste
  document.body.classList.toggle('fsmode', fsOn()); // Vollbild: Modulleiste ausblenden (alle Ansichten)
  w.hidden = !isPC();
  f.hidden = !FS_VIEWS[App.view] && !document.fullscreenEnabled;
  const on = fsOn(); f.classList.toggle('on', on); f.title = on ? 'Vollbild beenden (Esc)' : 'Vollbild';
  f.innerHTML = on ? '✕ <span class="hide-sm">Vollbild beenden</span>' : '⛶ <span class="hide-sm">Vollbild</span>';
}
document.addEventListener('fullscreenchange', () => hdrUpdate());
addEventListener('resize', () => hdrUpdate());
function openWin(view) {
  const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('view', view);
  const sub = view === 'spritzen' ? App.spray.tab : view === 'betrieb' && App.eb ? App.eb.sub : '';
  if (sub) u.searchParams.set('sub', sub);
  const w = window.open(u.href, 'imv' + Date.now(), `popup,width=${Math.min(1400, screen.availWidth)},height=${Math.min(950, screen.availHeight)}`);
  if (!w) toast('Das zweite Fenster wurde blockiert – bitte Pop-ups für die IM-Verwaltung erlauben.', 5000);
}
// Bereich aus der Adresse (zweites Fenster): ?view=spritzen&sub=…
(() => {
  try {
    const q = new URLSearchParams(location.search), v = q.get('view'), sub = q.get('sub'); if (!v) return;
    App.view = v; App.winSub = sub || '';
    if (v === 'spritzen' && sub) App.spray.tab = sub;
    history.replaceState(null, '', location.pathname); // Adresse wieder neutral (Neuladen öffnet den gleichen Bereich über lp_view)
  } catch { }
})();
// Änderungen aus einem anderen Fenster übernehmen, damit sie hier nicht überschrieben werden
window.addEventListener('storage', e => {
  if (e.key !== 'lp_data' || !e.newValue) return;
  try {
    const d = JSON.parse(e.newValue); if (!d || typeof d !== 'object') return;
    COLL.forEach(c => { if (!Array.isArray(d[c])) d[c] = []; });
    Store.data = d; Store.v++; Undo.base();
    if (ls('lp_dirty')) Sync.schedule(3000);
    if (Dlg.el && Dlg.el.open) App.pendingRender = true; else App.render();
  } catch { }
});
const mehrNav = cur => `<div class="seg mehrnav">${[['mehr', 'Einstellungen'], ['maschinen', 'Maschinen'], ['pruefung', 'Datenprüfung']].map(([v, l]) => `<button type="button" data-view="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const Views = {
  /* ---------- Aufträge ---------- */
  auftraege: {
    toolbar() {
      const segs = [['offen', 'Offen'], ['erledigt', 'Erledigt'], ['verrechnet', 'Verrechnet'], ['alle', 'Alle']];
      return `<h1>Aufträge</h1>
        <div class="seg" id="aSeg">${segs.map(([k, l]) => `<button type="button" data-act="aFilter" data-v="${k}">${l} <span class="cnt" data-c="${k}"></span></button>`).join('')}</div>
        <input class="input search" type="search" placeholder="Suchen: Kunde, Arbeit, Kultur…" value="${esc(App.filter.q)}" data-in="aSearch">
        <div class="seg" id="aView"><button type="button" data-act="aView" data-v="karten">▦ Karten</button><button type="button" data-act="aView" data-v="liste">☰ Liste</button></div>`;
    },
    refreshToolbar() {
      $$('#aSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === App.filter.auftraege));
      $$('#aView button').forEach(b => b.classList.toggle('on', b.dataset.v === (App.filter.aview || 'karten')));
      const all = Store.all('auftraege'); const c = { offen: 0, erledigt: 0, verrechnet: 0, alle: all.length };
      all.forEach(a => { const s = statusOf(a); if (isOpen(a)) c.offen++; else c[s]++; });
      $$('#aSeg .cnt').forEach(e => { e.textContent = c[e.dataset.c] ? `(${c[e.dataset.c]})` : ''; });
    },
    content() {
      if (App.filter.aview === 'liste') return alContent();
      const f = App.filter.auftraege, q = norm(App.filter.q);
      const list = Store.all('auftraege').filter(a => {
        const s = statusOf(a);
        if (f === 'offen' && !isOpen(a)) return false;
        if ((f === 'erledigt' || f === 'verrechnet') && s !== f) return false;
        if (!q) return true;
        return [a.nr, kundeName(a.kunde), a.arbeit, a.kultur, a.notiz, maschine(a.maschine)?.name].join(' ').toLowerCase().includes(q);
      }).sort((x, y) => f === 'offen'
        ? (!!x.datum - !!y.datum) || (x.datum || x.wunsch || '9999').localeCompare(y.datum || y.wunsch || '9999') || (x.zeit || '99').localeCompare(y.zeit || '99')
        : (y.erledigtAm || y.datum || '').localeCompare(x.erledigtAm || x.datum || ''));
      if (!list.length) return `<div class="empty">${q ? 'Keine Treffer.' : 'Keine Aufträge in dieser Ansicht.'}<br><br><button class="btn primary" data-act="newOrder">＋ Neuer Auftrag</button></div>`;
      const more = n => n > App.alimit ? `<div class="btns" style="margin-top:12px"><button class="btn" data-act="aMore">Weitere anzeigen (${n - App.alimit} übrig)</button></div>` : '';
      if (f !== 'offen') return `<p class="nr">${list.length} Aufträge</p><div class="list grid">${list.slice(0, App.alimit).map(orderCard).join('')}</div>${more(list.length)}`;
      const unpl = list.filter(a => !a.datum), pl = list.filter(a => a.datum);
      return (unpl.length ? `<div class="section-h">Noch nicht eingeplant (${unpl.length})</div><div class="list grid">${unpl.map(orderCard).join('')}</div>` : '') +
        (pl.length ? `<div class="section-h">Eingeplant (${pl.length})</div><div class="list grid">${pl.map(orderCard).join('')}</div>` : '');
    }
  },

  /* ---------- Planung ---------- */
  plan: {
    toolbar() {
      return `<h1>Planung</h1>
        <div class="seg" id="pSeg"><button type="button" data-act="pMode" data-v="tag">Tag</button><button type="button" data-act="pMode" data-v="woche">Woche</button></div>
        <div class="weekhead">
          <button class="btn small" data-act="pNav" data-d="-1" aria-label="Zurück">◀</button>
          <span class="lbl" id="pLbl"></span>
          <button class="btn small" data-act="pNav" data-d="1" aria-label="Weiter">▶</button>
          <button class="btn small" data-act="pNav" data-d="0">Heute</button>
          <input class="input" type="date" id="pDate" data-in="pDate" style="width:auto;min-height:34px;padding:4px 8px" aria-label="Datum wählen">
        </div>
        <div class="weekhead">
          <button class="btn small" id="selModeBtn" data-act="selMode">☐ Mehrere auswählen</button>
          <span class="zoomctl"><button class="btn small" data-act="zoom" data-d="-1" aria-label="Verkleinern">−</button><span class="zv" id="zv"></span><button class="btn small" data-act="zoom" data-d="1" aria-label="Vergrössern">＋</button></span>
          <button class="btn small" data-act="planExport" title="Aktuelle Ansicht als PDF oder Bild">⤓ Export</button>
          <button class="btn small sidebtn" data-act="pSide" title="Nicht eingeplante Aufträge ein-/ausblenden">◧ Offene</button>
        </div>`;
    },
    refreshToolbar() {
      const P = App.plan;
      $$('#pSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === P.mode));
      const days = this.days();
      $('#pLbl').textContent = this.label();
      $('#zv').textContent = Math.round(App.zoom * 100) + ' %';
      $('#pDate').value = isoDate(P.date);
      $('.sidebtn')?.classList.toggle('primary', P.side !== false);
      const sb = $('#selModeBtn'); sb.classList.toggle('primary', App.selMode); sb.textContent = App.selMode ? '☑ Auswahl aktiv' : '☐ Mehrere auswählen';
    },
    label(short) {
      const P = App.plan, days = this.days();
      return P.mode === 'tag'
        ? parseDate(days[0]).toLocaleDateString('de-CH', short ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        : `KW ${kw(parseDate(days[0]))} · ${parseDate(days[0]).toLocaleDateString('de-CH', { day: 'numeric', month: 'short' })} – ${parseDate(days[6]).toLocaleDateString('de-CH', { day: 'numeric', month: 'short' })}`;
    },
    days() {
      const P = App.plan;
      if (P.mode === 'tag') return [isoDate(P.date)];
      const mo = mondayOf(P.date); return Array.from({ length: 7 }, (_, i) => isoDate(addDays(mo, i)));
    },
    columns(days) {
      const P = App.plan;
      const used = new Set(Store.all('auftraege').filter(a => a.datum && days.includes(a.datum)).map(a => a.maschine || ''));
      const ms = Store.all('maschinen').filter(m => (m.aktiv !== false && days.some(d => inSeason(m, d))) || used.has(m.id))
        .filter(m => (!P.aa || (fits(m, P.aa) && (m.arbeitsarten || []).length)) && (!P.nurBelegt || used.has(m.id)))
        .sort(byPrio);
      const cols = ms.map(m => ({ id: m.id, m }));
      if (used.has('') && !P.aa) cols.push({ id: '', m: null });
      return cols;
    },
    head(c) {
      return c.m
        ? (c.m.kurz
          ? `<div class="mh kurz" data-act="machinePlan" data-id="${c.m.id}" title="${esc(c.m.name)} – Tagesplan als Bild für den Fahrer"><b>${esc(c.m.kurz)} <span class="pic">🖼</span></b></div>`
          : `<div class="mh" data-act="machinePlan" data-id="${c.m.id}" title="Tagesplan als Bild für den Fahrer"><b>${esc(c.m.name)} <span class="pic">🖼</span></b><small>${esc((c.m.arbeitsarten || []).join(', ') || '—')}${c.m.leistung ? ` · ${fmtNum(c.m.leistung)} ha/h` : ''}</small></div>`)
        : '<b>Ohne Maschine</b><small>Datum gesetzt, Maschine fehlt</small>';
    },
    content() {
      const P = App.plan, days = this.days(), cols = this.columns(days);
      App.tlH = P.mode === 'tag' && P.axT === 'waagrecht';
      PX = (App.tlH ? 1.2 : 0.75) * App.zoom;
      let grid;
      if (!cols.length) grid = `<div class="empty">${P.nurBelegt || P.aa ? 'Keine passenden Maschinen – Filter oben anpassen.' : 'In diesem Zeitraum ist keine Maschine in Saison.<br>Saison unter <b>Maschinen</b> anpassen.'}</div>`;
      else grid = P.mode === 'tag' ? (App.tlH ? this.dayTimelineH(days[0], cols) : this.dayTimeline(days[0], cols)) : (P.axW === 'maschinen' ? this.weekGridM(days, cols) : this.weekGrid(days, cols));
      const unplAll = Store.all('auftraege').filter(a => isOpen(a) && !a.datum);
      const uArb = [...new Set(unplAll.map(a => a.arbeit).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'de'));
      if (P.ua && !uArb.includes(P.ua)) P.ua = '';
      const wun = a => a.wunsch || '', byW = (x, y) => (wun(x) || '9999').localeCompare(wun(y) || '9999') || kundeName(x.kunde).localeCompare(kundeName(y.kunde), 'de');
      const SORT = { wunsch: byW, wunschDesc: (x, y) => (wun(y) || '0000').localeCompare(wun(x) || '0000') || kundeName(x.kunde).localeCompare(kundeName(y.kunde), 'de'),
        kunde: (x, y) => kundeName(x.kunde).localeCompare(kundeName(y.kunde), 'de') || byW(x, y), neu: (x, y) => String(y.nr || '').localeCompare(String(x.nr || '')) };
      const uM = [...new Set(unplAll.map(a => a.maschine || '').filter(id => id && maschine(id)))].sort((x, y) => byPrio(maschine(x), maschine(y)));
      if (P.um && P.um !== '-' && !uM.includes(P.um)) P.um = '';
      const unpl = unplAll.filter(a => (!P.ua || a.arbeit === P.ua) && (!P.um || (P.um === '-' ? !maschine(a.maschine) : a.maschine === P.um))).sort(SORT[P.us] || byW);
      const nOhne = unplAll.filter(a => !maschine(a.maschine)).length;
      const unplCtl = `<div class="unplctl">
          <select class="input" data-plain data-in="pUa" title="Nach Arbeit filtern"><option value="">Alle Arbeiten (${unplAll.length})</option>${uArb.map(a => `<option value="${esc(a)}" ${P.ua === a ? 'selected' : ''}>${esc(a)} (${unplAll.filter(x => x.arbeit === a).length})</option>`).join('')}</select>
          <select class="input" data-plain data-in="pUm" title="Nach vorausgewählter Maschine filtern"><option value="">Alle Maschinen</option>${uM.map(id => `<option value="${id}" ${P.um === id ? 'selected' : ''}>🚜 ${esc(maschine(id).name)} (${unplAll.filter(x => x.maschine === id).length})</option>`).join('')}${nOhne ? `<option value="-" ${P.um === '-' ? 'selected' : ''}>ohne Vorauswahl (${nOhne})</option>` : ''}</select>
          <select class="input" data-plain data-in="pUs" title="Sortierung"><option value="wunsch">Sortierung: Wunschdatum ↑</option><option value="wunschDesc" ${P.us === 'wunschDesc' ? 'selected' : ''}>Sortierung: Wunschdatum ↓</option><option value="kunde" ${P.us === 'kunde' ? 'selected' : ''}>Sortierung: Kunde A–Z</option><option value="neu" ${P.us === 'neu' ? 'selected' : ''}>Sortierung: neueste Aufträge</option></select>
        </div>`;
      if (App.fs) return `<div class="fsview">
        <div class="fsbar">
          <button class="btn small" data-act="pNav" data-d="-1" aria-label="Zurück">◀</button>
          <span class="lbl">${esc(this.label(true))}</span>
          <button class="btn small" data-act="pNav" data-d="1" aria-label="Weiter">▶</button>
          <div class="seg"><button type="button" data-act="pMode" data-v="tag" class="${P.mode === 'tag' ? 'on' : ''}">Tag</button><button type="button" data-act="pMode" data-v="woche" class="${P.mode === 'woche' ? 'on' : ''}">Woche</button></div>
          <span class="zoomctl"><button class="btn small" data-act="zoom" data-d="-1" aria-label="Verkleinern">−</button><span class="zv">${Math.round(App.zoom * 100)} %</span><button class="btn small" data-act="zoom" data-d="1" aria-label="Vergrössern">＋</button></span>
          <button class="btn small fsclose" data-act="fs" aria-label="Vollbild schliessen">✕</button>
        </div>${grid}</div>`;
      const below = P.upos === 'unter';
      return `<div class="planwrap ${App.plan.side === false ? 'noside' : ''} ${below ? 'ubelow' : ''}">
        <div>${grid}</div>
        <aside class="unplanned" data-drop="">
          <h3>Noch nicht eingeplant (${unpl.length}${P.ua ? ` von ${unplAll.length}` : ''})<button type="button" class="btn mini uposbtn" data-act="uPos" title="${below ? 'Neben dem Kalender anzeigen' : 'Unter dem Kalender anzeigen'}">${below ? '⇥ daneben' : '⤓ darunter'}</button></h3>
          ${unplAll.length ? unplCtl : ''}
          <div class="slot">${unpl.map(unplCard).join('') || `<div class="none">${unplAll.length ? 'Keine Aufträge für diese Auswahl.' : 'Alles eingeplant 👍'}</div>`}</div>
        </aside></div>`;
    },
    // ---- Woche: Maschinen nebeneinander, pro Tag eine 24h-Leiste und die Aufträge
    // eine Zelle (Tag × Maschine) der Wochenansicht
    weekCell(d, col) {
      const today = todayIso(), c = Store.cfg(), b = toMin(c.beginn) ?? 420, e = toMin(c.ende) ?? 1140;
      const pct = m => (m / 1440 * 100).toFixed(2) + '%';
      const off = col.m && !inSeason(col.m, d);
      const { all: items } = schedule(d, col.id);
      const strip = items.length ? `<div class="strip" title="0–24 Uhr">
          <i class="night" style="left:0;width:${pct(b)}"></i><i class="night" style="left:${pct(e)};right:0"></i>
          ${items.map(it => `<i class="job ${it.cont ? 'cont' : ''} ${App.sel.has(it.a.id) ? 'sel' : ''}" style="left:${pct(it.start)};width:${pct(it.end - it.start)}" title="${esc(kundeName(it.a.kunde))} ${fromMin(it.start)}–${fromMin(it.end)}${it.cont ? ' (Fortsetzung)' : ''}"></i>`).join('')}
          <span class="ticks"><em>0</em><em>6</em><em>12</em><em>18</em><em>24</em></span></div>` : '';
      return `<div class="g-cell ${off ? 'off' : ''} ${d === today ? 'today' : ''}" ${off ? '' : `data-drop="${d}|${col.id}"`}>
        ${strip}${items.map(it => planCard(it)).join('')}
        ${off && !items.length ? '<span class="nr">ausser Saison</span>' : ''}</div>`;
    },
    dayHead(d, cls) {
      return `<div class="${cls} ${d === todayIso() ? 'today' : ''}" data-act="dayView" data-d="${d}" title="Tagesansicht"><b>${fmtDate(d, { weekday: 'short' })}</b><small>${fmtDate(d, { day: '2-digit', month: '2-digit' })}</small></div>`;
    },
    // ---- Woche: Tage als Zeilen, Maschinen nebeneinander
    weekGrid(days, cols) {
      const head = `<div class="g-corner"></div>` + cols.map(col => `<div class="g-head">${this.head(col)}</div>`).join('');
      const rows = days.map(d => this.dayHead(d, 'g-day') + cols.map(col => this.weekCell(d, col)).join('')).join('');
      return `<div class="gridwrap cal" id="cal"><div class="pgrid" style="zoom:${App.zoom};grid-template-columns: 64px repeat(${cols.length}, minmax(140px, 1fr))">${head}${rows}</div></div>`;
    },
    // ---- Woche getauscht: Maschinen als Zeilen, Tage nebeneinander
    weekGridM(days, cols) {
      const head = `<div class="g-corner"></div>` + days.map(d => this.dayHead(d, 'g-head g-dayh')).join('');
      const rows = cols.map(col => `<div class="g-day g-mrow">${this.head(col)}</div>` + days.map(d => this.weekCell(d, col)).join('')).join('');
      return `<div class="gridwrap cal" id="cal"><div class="pgrid axm" style="zoom:${App.zoom};grid-template-columns: var(--mcol, 150px) repeat(${days.length}, minmax(150px, 1fr))">${head}${rows}</div></div>`;
    },
    // ---- Tag: senkrechte Zeitachse 0–24 Uhr, Maschinen als Spalten
    dayTimeline(d, cols) {
      const c = Store.cfg(), b = toMin(c.beginn) ?? 420, e = toMin(c.ende) ?? 1140, H = 1440 * PX, cap = capacity();
      const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes(), isToday = d === todayIso();
      const axis = Array.from({ length: 25 }, (_, h) => `<span style="top:${h * 60 * PX}px">${pad(h)}:00</span>`).join('');
      const heads = [], bodies = [];
      cols.forEach(col => {
        const off = col.m && !inSeason(col.m, d);
        const { all: items } = schedule(d, col.id);
        const used = items.reduce((s, it) => s + it.end - it.start, 0);
        const blocks = items.map(it => this.blkHtml(it, false)).join('');

        heads.push(`<div class="tl-head">${this.head(col)}</div>`);
        bodies.push(`<div class="tl-col ${off ? 'off' : ''}" style="height:${H}px" ${off ? '' : `data-drop="${d}|${col.id}" data-tl="1"`}>
            <i class="night" style="top:0;height:${b * PX}px"></i><i class="night" style="top:${e * PX}px;bottom:0"></i>
            ${blocks}${isToday ? `<i class="now" style="top:${nowMin * PX}px"></i>` : ''}
            ${off ? '<span class="nr" style="position:absolute;top:8px;left:8px">ausser Saison</span>' : ''}
          </div>`);
      });
      const cw = Math.round(170 * Math.max(0.5, Math.min(1.6, App.zoom)));
      return `<div class="tlwrap cal" id="tlwrap"><div class="tl" style="--hh:${60 * PX}px;grid-template-columns:52px repeat(${cols.length}, minmax(${cw}px, 1fr))">
        <div class="tl-corner" data-act="weekView" title="Wochenansicht">Woche</div>${heads.join('')}<div class="tl-axis" data-act="weekView" title="Wochenansicht" style="height:${H}px">${axis}</div>${bodies.join('')}
      </div></div>`;
    },
    // Auftragsblock in der Tagesansicht (senkrecht: Höhe = Dauer, waagrecht: Breite = Dauer)
    blkHtml(it, horiz) {
      const s = it.start, q = it.end, a = it.a, st = statusOf(a), len = Math.max(20, (q - s) * PX - 2);
      const h = horiz ? 999 : len, w = horiz ? len : 999;
      const op = isOpen(a) && !it.cont, info = it.cont ? contLbl(it) : it.pushed && op ? `⤵ angedockt (gewünscht ${esc(a.zeit)})` : it.noDur && op ? '⚠ Dauer fehlt (1 h angenommen)' : it.over && op ? weiterLbl(it) : '';
      const pos = horiz ? `left:${s * PX + 1}px;width:${len}px` : `top:${s * PX + 1}px;height:${len}px`;
      const big = w > 90;
      const tm = it.cont ? `${fromMin(s)}–${endLbl(it)}` : rangeLbl(it);
      return `<div class="blk ${st} ${it.cont ? 'cont' : ''} ${it.noDur && op ? 'warn' : ''} ${it.over && op ? 'night2' : ''} ${App.sel.has(a.id) ? 'sel' : ''}" style="${pos}" data-act="editOrder" data-id="${a.id}" ${op ? 'draggable="true"' : ''} title="${esc(kfText(a))} ${tm}${it.cont ? ' · ' + contLbl(it) : ''}${horiz ? ' · ' + esc(artKultur(a).replace(/<[^>]+>/g, '')) : ''}">
        <b>${tm}${horiz ? '</b><b>' : ' '}${kfHtml(a)}</b>
        ${it.cont && !(h > 54 && big) ? '<span class="w">↪ Fortsetzung</span>' : ''}
        ${h > 34 && big ? `<span>${artKultur(a)}${a.flaeche ? ` · ${fmtNum(a.flaeche)} ha` : ''}${dauerOf(a) ? ` · ${hrs(dauerOf(a))}` : ''}${st === 'erledigt' || st === 'verrechnet' ? ' · ✓' : ''}</span>` : ''}
        ${h > 54 && big && info ? `<span class="w">${info}</span>` : ''}
        ${h > 54 && big ? sprayShort(a, { noFeld: true }) : ''}
        ${h > 70 && big && a.notiz ? `<span class="note">${esc(a.notiz)}</span>` : ''}
        ${op ? `<button type="button" class="blkdone" data-act="done" data-id="${a.id}" title="Als erledigt melden">✓</button>` : ''}
        ${isOpen(a) ? `<i class="rsz" data-rsz="${a.id}" data-s="${s}" data-c="${Math.max(0, lenOf(a) - (q - s) - (it.rest || 0))}" data-az="${it.az ? 1 : ''}" title="Ziehen: Auftragslänge ändern"></i>` : ''}
      </div>`;
    },
    // ---- Tag getauscht: waagrechte Zeitachse 0–24 Uhr, Maschinen als Zeilen
    dayTimelineH(d, cols) {
      const c = Store.cfg(), b = toMin(c.beginn) ?? 420, e = toMin(c.ende) ?? 1140, Wd = 1440 * PX;
      const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes(), isToday = d === todayIso();
      const rh = Math.round(112 * Math.max(0.7, Math.min(1.5, App.zoom)));
      const axis = Array.from({ length: 25 }, (_, h) => `<span style="left:${h * 60 * PX}px">${pad(h)}:00</span>`).join('');
      const rows = cols.map(col => {
        const off = col.m && !inSeason(col.m, d);
        const { all: items } = schedule(d, col.id);
        return `<div class="tl-head tlh-m">${this.head(col)}</div>
          <div class="tl-col tlh-lane ${off ? 'off' : ''}" style="height:${rh}px" ${off ? '' : `data-drop="${d}|${col.id}" data-tl="x"`}>
            <i class="night" style="left:0;width:${b * PX}px"></i><i class="night" style="left:${e * PX}px;right:0"></i>
            ${items.map(it => this.blkHtml(it, true)).join('')}${isToday ? `<i class="now" style="left:${nowMin * PX}px"></i>` : ''}
            ${off ? '<span class="nr" style="position:absolute;top:8px;left:8px">ausser Saison</span>' : ''}
          </div>`;
      }).join('');
      return `<div class="tlwrap tlh cal" id="tlwrapH"><div class="tl" style="--hw:${60 * PX}px;grid-template-columns:var(--mcol, 160px) ${Wd}px">
        <div class="tl-corner" data-act="weekView" title="Wochenansicht">Woche</div><div class="tl-axis tlh-axis" data-act="weekView" title="Wochenansicht">${axis}</div>${rows}
      </div></div>`;
    },
    after() {
      const cal = $('.cal');
      if (cal) {
        if (App.zoomAnchor) { App.zoomAnchor(cal); App.zoomAnchor = null; }
        else if (App.tlScroll) { cal.scrollTop = App.tlScroll.top; cal.scrollLeft = App.tlScroll.left; }
        else if (cal.id === 'tlwrap') cal.scrollTop = Math.max(0, ((toMin(Store.cfg().beginn) ?? 420) - 60) * PX);
        else if (cal.id === 'tlwrapH') cal.scrollLeft = Math.max(0, ((toMin(Store.cfg().beginn) ?? 420) - 60) * PX);
        attachPinch(cal);
      }
      let grabY = 0; // Abstand Mauszeiger ↔ Oberkante des gezogenen Blocks
      $$('[draggable="true"]').forEach(el => el.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/plain', el.dataset.id); e.dataTransfer.effectAllowed = 'move';
        grabY = el.classList.contains('blk') ? (App.tlH ? e.clientX - el.getBoundingClientRect().left : e.clientY - el.getBoundingClientRect().top) : 0;
        const n = App.sel.has(el.dataset.id) ? App.sel.size : 1;
        if (n > 1) { const g = document.createElement('div'); g.className = 'dragcount'; g.textContent = `${n} Aufträge`; document.body.appendChild(g); e.dataTransfer.setDragImage(g, 10, 10); setTimeout(() => g.remove(), 0); }
      }));
      $$('[data-drop]').forEach(el => {
        el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drop'); });
        el.addEventListener('dragleave', () => el.classList.remove('drop'));
        el.addEventListener('drop', e => {
          e.preventDefault(); el.classList.remove('drop');
          planDrop(el, e.dataTransfer.getData('text/plain'), App.tlH ? e.clientX : e.clientY, grabY, e.target);
        });
      });
      $$('.blk .rsz').forEach(h => attachResize(h));
      // Tablet/Handy: Ziehen mit dem Finger (lange drücken, dann ziehen)
      if (matchMedia('(pointer: coarse)').matches) $$('[draggable="true"]').forEach(el => { el.removeAttribute('draggable'); touchDrag(el); });
      // Langes Drücken (bzw. Rechtsklick) auf freie Stelle → passende, nicht eingeplante Aufträge
      $$('.tl-col[data-drop], .g-cell[data-drop]').forEach(el => {
        let timer = null, sx = 0, sy = 0, fired = false;
        const open = y => {
          if (fired || Dlg.el.open) return; fired = true;
          const [d, mid] = el.dataset.drop.split('|');
          const minute = el.dataset.tl ? Math.max(0, (y - (el.dataset.tl === 'x' ? el.getBoundingClientRect().left : el.getBoundingClientRect().top)) / UIZ() / PX) : null;
          if (navigator.vibrate) try { navigator.vibrate(15); } catch { }
          pickerDialog(d, mid, minute);
        };
        el.addEventListener('pointerdown', e => {
          if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('.blk,.pcard,.load,.strip')) return;
          sx = e.clientX; sy = e.clientY; fired = false; clearTimeout(timer);
          timer = setTimeout(() => open(el.dataset.tl === 'x' ? sx : sy), 550);
        });
        el.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(timer); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, () => clearTimeout(timer)));
        el.addEventListener('contextmenu', e => { if (e.target.closest('.blk,.pcard')) return; e.preventDefault(); clearTimeout(timer); fired = false; open(el.dataset.tl === 'x' ? e.clientX : e.clientY); });
      });
    }
  },

  /* ---------- Spritzen ---------- */
  spritzen: null, jdbericht: null, abrechnung: null, rueben: null, // v166: gesetzt am Anfang von imv/start.js (sprayView usw. stehen in späteren Dateien)

  /* ---------- Kunden ---------- */
  kunden: {
    toolbar() {
      return `<h1>Kunden</h1>${verwNav('kunden')}
        <input class="input search" type="search" placeholder="Kunde suchen…" value="${esc(App.filter.kq)}" data-in="kSearch">
        <label class="tog"><input type="checkbox" data-in="kAll" ${App.filter.kall ? 'checked' : ''}> auch inaktive</label>
        <label class="tog" title="Zuweisung der Pflanzenschutz-Parzellen (Modul Spritzen) zu den Feldern in der Kundenkarte anzeigen"><input type="checkbox" data-in="parzOn" ${parzOn() ? 'checked' : ''}> Parzellen-Zuweisung (Spritzen)</label>
        <button class="btn primary" data-act="jdRequest" title="Fordert beim NAS-Dienst einen Abgleich mit MyJohnDeere an">⟳ Jetzt abgleichen</button>
        <button class="btn" data-act="jdSync">Abgleich prüfen…</button>
        ${jdLock() ? '' : `        <button class="btn primary" data-act="editKunde">＋ Kunde</button>`}`;
    },
    content() {
      const q = norm(App.filter.kq);
      const list = Store.all('kunden').filter(k => (App.filter.kall || k.aktiv !== false) && (!q || [k.nr, k.name, k.adresse, k.ort, k.tel].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));
      const st = Store.cfg().jdStand;
      const info = st ? `<p class="nr">Kunden und Felder werden in MyJohnDeere gepflegt · Stand ${new Date(st).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}</p>` : '';
      const nInakt = Store.all('kunden').filter(k => k.aktiv === false).length;
      if (!list.length) return info + `<div class="empty">${q ? 'Keine Treffer.' : nInakt && !App.filter.kall ? `Alle ${nInakt} Kunden sind inaktiv gesetzt.<br>«auch inaktive» oben ankreuzen, um sie anzuzeigen.` : 'Noch keine Kunden.<br>Kunden und Felder kommen über den MyJohnDeere-Abgleich.'}</div>`;
      const open = {};
      Store.all('auftraege').forEach(a => { if (isOpen(a)) open[a.kunde] = (open[a.kunde] || 0) + 1; });
      const fl = {}; Store.all('felder').forEach(f => { if (f.aktiv !== false) { const x = fl[f.kunde] || (fl[f.kunde] = { n: 0, ha: 0 }); x.n++; x.ha += f.flaeche || 0; } });
      return info + `<div class="rows kgrid">${list.map(k => `
        <div class="rowi ${k.aktiv === false ? 'off' : ''}" data-act="editKunde" data-id="${k.id}">
          <span class="num">${esc(k.nr || '')}</span>
          <div class="grow"><div class="t">${esc(k.name)}</div></div>
          ${fl[k.id] ? `<span class="chip">🌾 ${fl[k.id].n} · ${fmtNum(r2(fl[k.id].ha))} ha</span>` : ''}${k.jdId || k.jdName ? '<span class="chip jd">JD</span>' : ''}
          ${open[k.id] ? `<span class="chip">${open[k.id]} offen</span>` : ''}
        </div>`).join('')}</div>`;
    }
  },

  /* ---------- Maschinen ---------- */
  maschinen: {
    toolbar() { return `<h1>Maschinen</h1>${mehrNav('maschinen')}<button class="btn primary" data-act="editMaschine">＋ Maschine</button>`; },
    content() {
      const list = Store.all('maschinen').sort(byPrio);
      if (!list.length) return '<div class="empty">Noch keine Maschinen erfasst.</div>';
      return `<div class="rows">${list.map(m => {
        return `<div class="rowi ${m.aktiv === false ? 'off' : ''}" data-act="editMaschine" data-id="${m.id}">
          <span class="updown"><button type="button" class="x" data-act="mUp" data-id="${m.id}" aria-label="Nach oben">▲</button><button type="button" class="x" data-act="mDown" data-id="${m.id}" aria-label="Nach unten">▼</button></span>
          <span class="num">${esc(m.artNr || '')}</span>
          <div class="grow"><div class="t">${esc(m.name)}${m.kurz ? ` <span class="chip">${esc(m.kurz)}</span>` : ''}</div>
            <div class="s">${esc((m.arbeitsarten || []).join(', ') || 'keine Arbeitsart')}${m.leistung ? ` · ${fmtNum(m.leistung)} ha/h` : ''} · pro ${esc(m.einheit || '—')}${m.ansatz ? ` CHF ${fmtNum(m.ansatz)}` : ''}</div></div>
          <label class="switch mtog" data-stop title="${m.aktiv === false ? 'Inaktiv – antippen zum Aktivieren' : 'Aktiv – antippen zum Deaktivieren'}"><input type="checkbox" data-in="mAktiv" data-id="${m.id}" ${m.aktiv !== false ? 'checked' : ''}><span class="sl"></span><span class="lbl">${m.aktiv === false ? 'inaktiv' : 'aktiv'}</span></label>
        </div>`; }).join('')}</div>
        <p class="nr" style="margin-top:10px">Mit ▲▼ legst du die Priorität fest – in dieser Reihenfolge erscheinen die Maschinen in der Planung und in der Auswahl. Mit dem Schalter rechts wird eine Maschine nach Bedarf aktiviert oder deaktiviert; in der Planung und in der Auswahl stehen nur aktive Maschinen.</p>`;
    }
  },

  /* ---------- Mehr ---------- */
  mehr: {
    toolbar() { return `<h1>Mehr</h1>${mehrNav('mehr')}`; },
    content() {
      const user = ls('lp_user'), c = Store.cfg();
      const conn = Auth.configured()
        ? (Auth.hasSession()
          ? `<p>Verbunden${user ? ' als <b>' + esc(user) + '</b>' : ''}. Die Daten liegen im App-Ordner deiner Dropbox: <b>Apps › (Name deiner Dropbox-App) › ${esc(Drive.path().slice(1))}</b>.</p>
             <div class="btns"><button class="btn primary" data-act="sync">Jetzt synchronisieren</button><button class="btn" data-act="logout">Abmelden</button></div>
             ${Sync.err ? `<p style="color:var(--danger)">Letzter Fehler: ${esc(Sync.err)}</p>` : ''}`
          : `<p>Noch nicht angemeldet. Nach der Anmeldung werden alle Daten in deiner Dropbox gespeichert und zwischen PC und iPhone abgeglichen.</p>
             <div class="btns"><button class="btn primary" data-act="login">Mit Dropbox anmelden</button></div>`)
        : `<p>Dropbox ist noch nicht eingerichtet – die App speichert vorerst nur auf diesem Gerät. Trage den App-Key in <b>config.js</b> ein (Anleitung, Schritt 2–3).</p>`;
      const y = new Date().getFullYear();
      const listPanel = (kind, title, hint) => `<div class="panel"><h2>${title}</h2><p>${hint}</p>
        <div class="chips static">${Lists[kind]().map(x => `<span class="chip">${esc(x)}</span>`).join('') || '<span class="nr">Keine Einträge</span>'}</div>
        <div class="btns"><button class="btn" data-act="editList" data-kind="${kind}">Bearbeiten</button></div></div>`;
      return `<div class="cols"><div>
        <div class="panel"><h2>Arbeitszeit</h2>
          <div class="two">
            <label class="fld"><span>Arbeitsbeginn</span><input class="input" type="time" value="${esc(c.beginn)}" data-in="cfg" data-k="beginn"></label>
            <label class="fld"><span>Arbeitsende</span><input class="input" type="time" value="${esc(c.ende)}" data-in="cfg" data-k="ende"></label>
          </div>
          <p>Aufträge ohne feste Startzeit docken ab Arbeitsbeginn aneinander.</p></div>
        ${uiScalePanel()}
        ${typeof icsPanel === 'function' ? icsPanel() : ''}
        ${jdOcPanel()}
        ${rsPanel()}
        ${typeof ebPanel === 'function' ? ebPanel() : ''}
        <div class="panel"><h2>Planung: Achsen</h2>
          <div class="two">
            <label class="fld"><span>Wochenansicht</span><select class="input" data-plain data-in="axW"><option value="tage">Tage untereinander, Maschinen nebeneinander</option><option value="maschinen" ${App.plan.axW === 'maschinen' ? 'selected' : ''}>Maschinen untereinander, Tage nebeneinander</option></select></label>
            <label class="fld"><span>Planung: nicht eingeplante Aufträge (Tablet quer / PC)</span><select class="input" data-plain data-in="uPos"><option value="neben">neben dem Kalender</option><option value="unter" ${App.plan.upos === 'unter' ? 'selected' : ''}>unter dem Kalender</option></select></label>
            <label class="fld"><span>Tagesansicht</span><select class="input" data-plain data-in="axT"><option value="senkrecht">Zeitachse senkrecht, Maschinen nebeneinander</option><option value="waagrecht" ${App.plan.axT === 'waagrecht' ? 'selected' : ''}>Zeitachse waagrecht, Maschinen untereinander</option></select></label>
          </div>
          <p class="nr">Gilt für dieses Gerät. Ziehen, Mehrfachauswahl und Zoom funktionieren in beiden Anordnungen.</p></div>
        ${listPanel('arbeitsarten', 'Arbeitsarten', 'Auswahl bei Aufträgen und Maschinen. Umbenennen ändert auch bestehende Aufträge und Maschinen.')}
        ${typeof kuPanel === 'function' ? kuPanel() : ''}
      </div><div>
        <div class="panel"><h2>Dropbox</h2>${conn}
          <p style="margin-top:12px">Redirect-URI für die Dropbox-App:</p><code class="mono">${esc(Auth.redirectUri())}</code></div>
        <div class="panel"><h2>Datensicherung</h2>
          <p>Zusätzliche Sicherung aller Daten als Datei. Dropbox führt zudem selbst einen Versionsverlauf der Datendatei.</p>
          <p><b>Alles als Excel:</b> sämtliche Daten in einer Excel-Datei mit je einem Blatt für Aufträge, Spritzprodukte, Kunden, Felder, Parzellen, Produkte, Preisverlauf, Maschinen, Listen, Vermessungen, Spritzprogramme, Vorbestellung, Rübensamen, Rübensamen Sorten, JD-Abrechnung, Einstellungen sowie Eigener Betrieb (Parzellen, Kulturen, Fruchtfolge, Düngung, Dünger, Zwischenfrüchte, Bodenproben) – zum Auswerten, Archivieren oder Weitergeben. <b>Sicherung herunterladen</b> enthält alle Daten aller Module zum Wiedereinlesen.</p>
          <div class="btns"><button class="btn primary" data-act="exportAllXlsx">Alles als Excel (.xlsx)</button><button class="btn" data-act="backup">Sicherung herunterladen (zum Einlesen)</button><button class="btn" data-act="restore">Sicherung einlesen</button></div>
          <p class="nr">Zum Zurückspielen dient die Sicherungsdatei (.json); die Excel-Datei ist zum Lesen und Auswerten gedacht.</p>
          ${(sichLoadImv(), sichHtml('IM-Verwaltung', { pruefung: 'keine' }))}</div>
        <div class="panel"><h2>Version</h2>${versionInfo()}</div>
        <div class="panel"><h2>Als App installieren</h2>
          <p><b>iPhone:</b> In Safari öffnen › Teilen-Symbol › «Zum Home-Bildschirm».</p>
          <p><b>Windows:</b> In Edge oder Chrome öffnen › Menü › «Apps» › «Diese Seite als App installieren».</p></div>
      </div></div>`;
    }
  }
};

/* ---------- Karten ---------- */
function timeRange(a) {
  if (!a.datum) return '';
  const it = schedule(a.datum, a.maschine || '').items.find(x => x.a.id === a.id);
  return it ? rangeLbl(it) : '';
}
function orderCard(a) {
  const s = statusOf(a), m = maschine(a.maschine), k = Store.get('kunden', a.kunde);
  const when = a.datum
    ? `<span class="chip">📅 ${fmtDate(a.datum)} ${timeRange(a)}</span>${m ? `<span class="chip">${esc(m.name)}</span>` : '<span class="chip warn">keine Maschine</span>'}${dauerOf(a) ? `<span class="chip">⏱ ${hrs(dauerOf(a))}</span>` : ''}`
    : `<span class="chip ${wishLate(a) ? 'warn' : ''}">${wishTxt(a)}</span>`;
  return `<article class="card" data-act="editOrder" data-id="${a.id}">
    <div class="row1"><div class="title">${esc(kundeName(a.kunde))}</div><span class="badge ${s}">${STATUS[s]}</span></div>
    <div class="sub">${artKultur(a) || '—'}${a.flaeche ? ` · ${fmtNum(a.flaeche)} ha` : ''}${feldById(a.kfeld) ? ` · 🌾 ${esc(feldById(a.kfeld).name)}` : ''}</div>
    ${sprayShort(a)}${a.notiz ? `<div class="note">${esc(a.notiz)}</div>` : ''}
    <div class="meta">${when}<span class="nr" style="margin-left:auto">${esc(a.nr || '')}</span></div>
    ${isOpen(a) ? `<div class="actions">
      ${!a.datum ? `<button class="btn small primary" data-act="planOrder" data-id="${a.id}">Einplanen</button>` : `<button class="btn small" data-act="done" data-id="${a.id}">✓ Erledigt</button>`}
</div>` : ''}
  </article>`;
}
// Planung: Feldname hinter dem Kunden
const feldOf = a => a.feld || (a.kfeld && typeof feldById === 'function' && feldById(a.kfeld) ? feldById(a.kfeld).name : '');
const kfHtml = a => `${esc(kundeName(a.kunde))}${feldOf(a) ? `<span class="kfeld"> · ${esc(feldOf(a))}</span>` : ''}`;
const kfText = a => kundeName(a.kunde) + (feldOf(a) ? ' · ' + feldOf(a) : '');
function planCard(it) {
  const a = it.a, s = statusOf(a), d = dauerOf(a);
  if (it.cont) return `<div class="pcard cont ${s}" data-act="editOrder" data-id="${a.id}" title="Fortsetzung – Auftragsdatum ist das Startdatum ${fmtDate(a.datum)}">
    <div class="tm">${fromMin(it.start)}–${endLbl(it)}</div>
    <b>${kfHtml(a)}</b><div class="sub contlbl">${contLbl(it)}</div></div>`;
  return `<div class="pcard ${s} ${App.sel.has(a.id) ? 'sel' : ''}" data-act="editOrder" data-id="${a.id}" ${isOpen(a) ? 'draggable="true"' : ''}>
    <div class="tmrow"><div class="tm">${rangeLbl(it)}${it.pushed ? ' ⤵' : ''}${it.over ? `<span title="${esc(weiterLbl(it))}">${it.az ? ' ⏩' : ' 🌙'}</span>` : ''}</div>${isOpen(a) ? `<button type="button" class="btn mini donebtn donetop" data-act="done" data-id="${a.id}" title="Als erledigt melden: Datum, Fläche, Stunden, Bemerkungen">✓ Erledigt</button>` : ''}</div>
    <b>${kfHtml(a)}</b>
    <div class="sub">${artKultur(a)}</div>
    <div class="sub">${a.flaeche ? fmtNum(a.flaeche) + ' ha' : ''}${a.flaeche && (d || isOpen(a)) ? ' · ' : ''}${d ? '⏱ ' + hrs(d) : isOpen(a) ? '⏱ Dauer fehlt' : ''}${s === 'erledigt' || s === 'verrechnet' ? ' · ✓' : ''}</div>
    ${sprayShort(a, { noFeld: true })}${a.notiz ? `<div class="note">${esc(a.notiz)}</div>` : ''}
  </div>`;
}
const mKurz = m => m.kurz || m.name;
function unplCard(a) {
  return `<div class="pcard unpl ${App.sel.has(a.id) ? 'sel' : ''}" data-act="planOrder" data-id="${a.id}" draggable="true">
    <b>${kfHtml(a)}</b>
    <div class="sub">${artKultur(a)}${a.flaeche ? ` · ${fmtNum(a.flaeche)} ha` : ''}</div>
    <div class="meta"><span class="chip ${wishLate(a) ? 'warn' : ''}">${wishTxt(a)}</span>${maschine(a.maschine) ? `<span class="chip vmchip" title="Vorausgewählte Maschine">🚜 ${esc(mKurz(maschine(a.maschine)))}</span>` : ''}</div>
    ${sprayShort(a, { noFeld: true })}${a.notiz ? `<div class="note">${esc(a.notiz)}</div>` : ''}
  </div>`;
}

/* ================= Dialoge ================= */
const Dlg = {
  el: null, form: null, onSubmit: null,
  open(title, body, footer, onSubmit) {
    // frisches Formular: Ereignisse früherer Fenster wirken nicht nach
    const nf = this.form.cloneNode(false); this.form.replaceWith(nf); this.form = nf;
    this.form.innerHTML = `<div class="dh"><h2>${title}</h2><button type="button" class="x" data-act="close" aria-label="Schliessen">×</button></div>
      <div class="db">${body}</div><div class="df">${footer}</div>`;
    this.onSubmit = onSubmit; this.afterSave = null; this.el.classList.remove('dlgwide');
    if (!this.el.open) this.el.showModal();
    this.form.querySelector('.db').scrollTop = 0;
    const first = this.form.querySelector('[autofocus]'); if (first && matchMedia('(pointer:fine)').matches) first.focus();
  },
  close() { this.el.close(); this.onSubmit = null; }
};
const saveFooter = (extra = '') => `${extra}<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Speichern</button>`;

function machineOptions(iso, arbeit, selected) {
  const { passend, andere } = machinesFor(iso, arbeit, selected);
  const opt = m => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.name)}${m.leistung ? ` (${fmtNum(m.leistung)} ha/h)` : ''}</option>`;
  return `<option value="">— keine —</option>` +
    (passend.length ? `<optgroup label="${arbeit ? 'Passend für ' + esc(arbeit) : 'In Saison'}">${passend.map(opt).join('')}</optgroup>` : '') +
    (andere.length ? `<optgroup label="Andere Maschinen in Saison">${andere.map(opt).join('')}</optgroup>` : '');
}

function orderDialog(id, { plan, kunde: kundeId, pre, arbeit, vorlage } = {}) {
  const isNew = !id;
  const a = isNew ? { id: uid(), erfasst: Date.now(), nr: Store.nextAuftragNr(), status: 'offen', kunde: kundeId || '', arbeit: arbeit || '' } : structuredClone(Store.get('auftraege', id));
  if (!a) return;
  const vTitel = vorlage && vorlage.titel;
  if (isNew && vorlage) { Object.assign(a, structuredClone(vorlage)); delete a.titel; }
  if (isNew) sprayDefaults(a);
  if (isNew && pre) { a.maschine = pre.maschine || ''; a.zeit = pre.zeit || ''; plan = true; }
  const k = a.kunde && Store.get('kunden', a.kunde);
  const s = statusOf(a), done = s === 'erledigt' || s === 'verrechnet';
  const planDate = a.datum || pre?.datum || (plan ? (a.wunsch && a.wunsch >= todayIso() ? a.wunsch : (App.view === 'plan' ? isoDate(App.plan.date) : todayIso())) : '');
  const body = `
    ${isOpen(a) ? `<div class="odtop"><span class="nr">${isNew ? 'Neuer Auftrag' : `Auftrag ${esc(a.nr || '')}`}</span><button type="button" class="btn small donebtn odone" data-act="doneSave" data-id="${a.id}" title="Auftrag speichern und direkt als erledigt melden (Datum, Fläche, Stunden, Bemerkungen)">✓ Erledigt melden</button></div>` : ''}
    <label class="fld"><span>Kunde</span>
      <div class="combo">
        <input class="input combo-in" name="kunde" value="${esc(k ? kundeLabel(k) : '')}" placeholder="Name, Ort oder Nr. eingeben" autocomplete="off" autocapitalize="words" spellcheck="false" required ${isNew && !kundeId ? 'autofocus' : ''}>
        <div class="ksug combo-sug" id="kSug" hidden></div>
      </div>
      <div class="hint" id="kHint"></div></label>
    <label class="fld" hidden><span>Feld</span><select class="input" name="kfeld"></select></label>
    <div class="two">
      <label class="fld"><span>Arbeit *</span><select class="input" name="arbeit" required>
        <option value="">— bitte wählen —</option>${listOptions(Lists.aktiveArbeiten(), a.arbeit)}</select><div class="sub2">Nur Arbeiten mit einer aktiven Maschine (Mehr › Maschinen).</div></label>
      <label class="fld"><span>Kultur</span><select class="input" name="kultur" data-cur="${esc(a.kultur || '')}">
        <option value="">—</option>${kuOrderOptions(a.kultur)}</select></label>
    </div>
    <div class="two">
      <label class="fld"><span>Fläche (ha)</span><input class="input" name="flaeche" inputmode="decimal" value="${a.flaeche ?? ''}" placeholder="z.B. 4.5"></label>
      <label class="fld"><span>Wunschdatum</span><input class="input" type="date" name="wunsch" value="${a.wunsch || ''}"></label>
    </div>
    <div class="strohbox" id="strohBox" ${isDresch(a.arbeit) ? '' : 'hidden'}><label class="tog"><input type="checkbox" name="stroh" ${a.stroh ? 'checked' : ''}> Strohhäckseln</label>
      <label class="fld"><span>Fläche Strohhäckseln (ha)</span><input class="input" name="strohHa" inputmode="decimal" value="${a.strohHa ?? ''}" placeholder="${a.flaeche != null ? fmtNum(a.flaeche) + ' = Auftragsfläche' : 'gleich wie Auftrag'}" ${a.stroh ? '' : 'disabled'}></label></div>
    <label class="fld" id="vmBox" ${a.datum ? 'hidden' : ''}><span>Maschine (Vorauswahl)</span><select class="input" name="vmasch"></select><div class="sub2" id="vmHint">Wird beim Einplanen vorgeschlagen; in der Planung bei «Noch nicht eingeplant» angezeigt und filterbar.</div></label>
    ${typeof vbInfoHtml === 'function' && a.vbInfo ? vbInfoHtml(a.vbInfo) : ''}
    ${sprayBox(a)}
    ${rsSeedBox(a)}
    <label class="fld"><span>Bemerkungen</span><textarea class="input" name="notiz" placeholder="Zufahrt, Besonderheiten, Ansprechperson…">${esc(a.notiz || '')}</textarea></label>

    <details class="box" id="planBox" ${a.datum || plan === true ? 'open' : ''}>
      <summary><b>${a.datum ? 'Einplanung' : 'Direkt einplanen'}</b></summary>
      <div style="margin-top:10px">
        <div class="two">
          <label class="fld"><span>Datum</span><input class="input" type="date" name="datum" value="${planDate}"></label>
          <label class="fld"><span>Startzeit (leer = automatisch)</span><input class="input" type="time" name="zeit" value="${a.zeit || ''}" step="900"></label>
        </div>
        <label class="fld"><span>Maschine</span><select class="input" name="maschine"></select><div class="hint" id="mHint"></div></label>
        <label class="fld"><span>Dauer (h)</span><input class="input" name="dauer" inputmode="decimal" value="${a.dauerManuell ? (a.dauer ?? '') : ''}" style="max-width:200px"><div class="sub2" id="dHint"></div></label>
        <label class="tog" title="Für Arbeiten über mehrere Tage: pro Tag nur von Arbeitsbeginn bis Arbeitsende, der Rest folgt am nächsten Tag. Ohne Häkchen läuft der Auftrag durchgehend (auch über Nacht)."><input type="checkbox" name="mehrtag" ${a.mehrtag === 'arbeitszeit' ? 'checked' : ''}> Mehrtägig nur in der Arbeitszeit (${esc(Store.cfg().beginn || '07:00')}–${esc(Store.cfg().ende || '19:00')}, Rest am nächsten Tag)</label>
        ${a.datum ? '<a href="#" data-act="unplan">Einplanung entfernen</a>' : ''}
      </div>
    </details>
    ${isNew ? '' : `
    <div class="box">
      <label class="fld" style="margin-bottom:${done ? 12 : 0}px"><span>Status</span><select class="input" name="status">${Object.entries(STATUS).map(([v, l]) => `<option value="${v}" ${s === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div id="doneBox" ${done ? '' : 'hidden'}>
        <div class="three">
          <label class="fld"><span>Erledigt am</span><input class="input" type="date" name="erledigtAm" value="${a.erledigtAm || ''}"></label>
          <label class="fld"><span>Fläche eff. (ha)</span><input class="input" name="flaecheEff" inputmode="decimal" value="${a.flaecheEff ?? ''}" placeholder="${a.flaeche != null ? 'geplant ' + fmtNum(a.flaeche) : ''}"><span class="tog genau"><input type="checkbox" name="genau" ${a.flaecheGenau ? 'checked' : ''}> genau</span></label>
          <label class="fld"><span>Stunden eff.</span><input class="input" name="stundenEff" inputmode="decimal" value="${a.stundenEff ?? ''}"></label>
        </div></div>
    </div>`}
    <p class="nr">Auftrag ${esc(a.nr || '')}</p>`;
  const footer = saveFooter(isNew ? '' : `<button type="button" class="btn danger" data-act="delOrder" data-id="${a.id}">Löschen</button><button type="button" class="btn" data-act="dupOrder" data-id="${a.id}">Kopie</button>`);

  Dlg.open(isNew ? (vorlage ? (vTitel || 'Spritzauftrag erfassen') : 'Neuer Auftrag') : 'Auftrag', body, footer, fd => {
    const kTxt = (fd.get('kunde') || '').trim();
    const kunde = findKunde(kTxt);
    if (!kunde) { toast('Kunde nicht gefunden – bitte aus den Vorschlägen wählen.', 4000); Dlg.form.kunde.focus(); return false; }
    const planOpen = $('#planBox', Dlg.form).open;
    const o = Object.assign(a, {
      kunde: kunde.id, arbeit: fd.get('arbeit'), kultur: typeof kuOrderValue === 'function' ? kuOrderValue(fd) : fd.get('kultur'),
      flaeche: num(fd.get('flaeche')), wunsch: fd.get('wunsch'), notiz: fd.get('notiz').trim(), kfeld: fd.get('kfeld') || ''
    });
    // v144: Strohhäckseln (nur bei Dreschen), Fläche leer = Auftragsfläche
    if (isDresch(o.arbeit) && fd.get('stroh')) { o.stroh = true; const sh = num(fd.get('strohHa')); if (sh != null) o.strohHa = sh; else delete o.strohHa; } else { delete o.stroh; delete o.strohHa; }
    if (isSpray(o) && kuNeedsExact(o.kultur)) { toast(`Für Pflanzenschutz die genaue Kultur wählen (${kuForms(kuOber(o.kultur)).map(k => k.name).join(', ')}).`, 5000); return false; }
    if (planOpen && fd.get('datum')) {
      const m = maschine(fd.get('maschine')); const manual = num(fd.get('dauer'));
      Object.assign(o, { datum: fd.get('datum'), zeit: fd.get('zeit'), maschine: m?.id || '', dauerManuell: manual != null, dauer: manual ?? defaultDauer(m, o.flaeche), mehrtag: fd.get('mehrtag') ? 'arbeitszeit' : '' });
    } else if (!o.datum || planOpen) {
      Object.assign(o, { datum: '', zeit: '' });
      // Vorauswahl der Maschine für nicht eingeplante Aufträge
      const vm = fd.get('vmasch') || '';
      if (vm !== (o.maschine || '')) { o.maschine = vm; if (!o.dauerManuell) o.dauer = defaultDauer(maschine(vm), o.flaeche); }
    }
    if (isNew && !o.maschine) { const sm = soleMachine(o.arbeit); if (sm) { o.maschine = sm.id; if (!o.dauerManuell) o.dauer = defaultDauer(sm, o.flaeche); } }
    if (isSpray(o)) Object.assign(o, readSpray(Dlg.form));
    else if (isNew) ['wasser', 'duese', 'traktor'].forEach(k => delete o[k]);
    { const sd = readRsSeed(Dlg.form, o); if (sd) Object.assign(o, sd); }
    if (!isNew) {
      o.status = fd.get('status');
      if (o.status === 'erledigt' || o.status === 'verrechnet') {
        o.erledigtAm = fd.get('erledigtAm') || o.datum || todayIso(); if (!o.datum) o.datum = o.erledigtAm;
        o.flaecheEff = num(fd.get('flaecheEff')); o.stundenEff = num(fd.get('stundenEff'));
        o.flaecheGenau = !!fd.get('genau') && o.flaecheEff != null; if (!o.flaecheGenau) delete o.flaecheGenau;
      }
    }
    if (isOpen(o)) o.status = o.datum ? 'geplant' : 'offen';
    if (o.datum && o.zeit && isOpen(o)) { const fr = freezeDay(o.datum, o.maschine || '', [o.id]); if (fr.length) Store.putMany('auftraege', fr); }
    Store.put('auftraege', o);
    toast(o.datum && isOpen(o) ? `Eingeplant am ${fmtDate(o.datum)} ${timeRange(o)}` : 'Auftrag gespeichert');
    return true;
  });

  // ---- Live-Verhalten
  const f = Dlg.form;
  const fillMachines = () => {
    const cur = f.maschine.value || a.maschine || '';
    f.maschine.innerHTML = machineOptions(f.datum.value, f.arbeit.value.trim(), cur);
    const { passend } = machinesFor(f.datum.value, f.arbeit.value.trim());
    if (!f.maschine.value && !cur && f.datum.value && passend.length === 1 && f.arbeit.value.trim()) f.maschine.value = passend[0].id;
    $('#mHint', f).textContent = f.datum.value && f.arbeit.value.trim() && !passend.length ? `Keine Maschine für «${f.arbeit.value.trim()}» im ${MONATE[parseDate(f.datum.value).getMonth()]} in Saison.` : '';
    showDauer();
  };
  const showDauer = () => {
    const m = maschine(f.maschine.value), fl = num(f.flaeche.value), d = defaultDauer(m, fl);
    f.dauer.placeholder = d != null ? fmtNum(d) : '';
    $('#dHint', f).innerHTML = d != null
      ? `Standard: ${hrs(d)} (${fmtNum(fl)} ha ÷ ${fmtNum(m.leistung)} ha/h)${f.dauer.value ? ' · <a href="#" data-act="dauerReset">zurücksetzen</a>' : ''}`
      : (m && !m.leistung ? 'Keine Flächenleistung erfasst – Dauer von Hand eingeben.' : '');
    const h = num(f.dauer.value) ?? d;
    if (h >= 24) $('#dHint', f).insertAdjacentHTML('beforeend', `<div>= ${Math.floor(h / 24)} ${Math.floor(h / 24) === 1 ? 'Tag' : 'Tage'} ${fmtNum(r2(h % 24))} h rund um die Uhr${capacity() ? ` · in der Arbeitszeit ≈ ${fmtNum(Math.ceil(h * 60 / capacity() * 10) / 10)} Arbeitstage` : ''}</div>`);
  };
  const checkKunde = () => {
    const t = f.kunde.value.trim();
    $('#kHint', f).textContent = !t || findKunde(t) || !$('#kSug', f).hidden ? '' : 'Kein ähnlicher Kunde gefunden. Neue Kunden werden in MyJohnDeere erfasst.';
  };
  wireKundeSuggest(f, checkKunde);
  { // v144: Strohhäckseln nur bei Dreschen anzeigen; Fläche erst mit Haken
    const sb = $('#strohBox', f), upd = () => { sb.hidden = !isDresch(f.arbeit.value); f.strohHa.disabled = !f.stroh.checked; const fl = num(f.flaeche.value); f.strohHa.placeholder = fl != null ? fmtNum(fl) + ' = Auftragsfläche' : 'gleich wie Auftrag'; };
    f.arbeit.addEventListener('change', upd); f.stroh.addEventListener('change', upd); f.flaeche.addEventListener('input', upd);
  }
  const fillVm = () => { const cur = f.vmasch.value || a.maschine || ''; f.vmasch.innerHTML = machineOptions(f.wunsch.value || todayIso(), f.arbeit.value.trim(), cur); f.vmasch.value = cur; if (f.vmasch.value !== cur) f.vmasch.value = ''; };
  // neuer Auftrag: einzige für die Arbeit hinterlegte Maschine automatisch vorauswählen (solange nicht von Hand gewählt)
  let vmTouched = !isNew || !!a.maschine;
  const autoVm = () => {
    if (vmTouched) return;
    const sm = soleMachine(f.arbeit.value.trim());
    f.vmasch.value = sm ? sm.id : ''; if (sm && f.vmasch.value !== sm.id) { fillVm(); f.vmasch.value = sm.id; }
    if ($('#planBox', f).open && sm && !f.maschine.dataset.touched) { f.maschine.value = sm.id; showDauer(); }
    $('#vmHint', f).textContent = sm ? `Automatisch: einzige Maschine für «${f.arbeit.value.trim()}».` : 'Wird beim Einplanen vorgeschlagen; in der Planung bei «Noch nicht eingeplant» angezeigt und filterbar.';
  };
  f.vmasch.addEventListener('change', () => { vmTouched = true; });
  f.arbeit.addEventListener('change', () => { fillVm(); autoVm(); }); f.wunsch.addEventListener('change', fillVm);
  f.arbeit.addEventListener('change', fillMachines);
  // Rüben roden / Rüben säen: Kultur ist immer Zuckerrüben
  const autoKultur = () => {
    if (!RUEBEN_ARBEIT.test(f.arbeit.value) || !f.kultur) return;
    const zr = Lists.kulturen().find(k => /^zuckerr/i.test(k)) || 'Zuckerrüben';
    if (kuNormSafe(f.kultur.value) === kuNormSafe(zr)) return;
    if (typeof kuSetOrderKultur === 'function') kuSetOrderKultur(f, zr);
    else { if (![...f.kultur.options].some(o => o.value === zr)) f.kultur.insertAdjacentHTML('beforeend', `<option>${esc(zr)}</option>`); f.kultur.value = zr; }
  };
  f.arbeit.addEventListener('change', autoKultur); f.arbeit.addEventListener('input', autoKultur);
  f.datum.addEventListener('change', fillMachines);
  f.maschine.addEventListener('change', () => { f.maschine.dataset.touched = '1'; showDauer(); });
  f.flaeche.addEventListener('input', showDauer);
  f.dauer.addEventListener('input', showDauer);
  $('#planBox', f).addEventListener('toggle', e => {
    if (e.target.open && !f.datum.value) f.datum.value = f.wunsch.value || todayIso();
    if (!a.datum) {
      $('#vmBox', f).hidden = e.target.open;
      if (e.target.open) { if (f.vmasch.value) { f.maschine.innerHTML = machineOptions(f.datum.value, f.arbeit.value.trim(), f.vmasch.value); f.maschine.value = f.vmasch.value; } }
      else if (f.maschine.value) { fillVm(); f.vmasch.value = f.maschine.value; }
    }
    if (e.target.open) fillMachines();
  });
  if (f.status) f.status.addEventListener('change', () => {
    const dn = ['erledigt', 'verrechnet'].includes(f.status.value);
    $('#doneBox', f).hidden = !dn; f.status.closest('.fld').style.marginBottom = dn ? '12px' : '0';
    if (dn) {
      if (!f.erledigtAm.value) f.erledigtAm.value = f.datum.value || a.datum || todayIso();
      if (!f.flaecheEff.value && num(f.flaeche.value) != null) f.flaecheEff.value = num(f.flaeche.value);
      if (!f.stundenEff.value) { const d = num(f.dauer.value) ?? defaultDauer(maschine(f.maschine.value), num(f.flaeche.value)); if (d != null) f.stundenEff.value = d; }
    }
  });
  fillVm(); fillMachines(); autoVm(); checkKunde(); kuWireOrder(f); wireSpray(f); wireRsSeed(f, a); wireFeld(f, a);
  if (isNew) autoKultur();
  if (!a.datum && $('#planBox', f).open) $('#vmBox', f).hidden = true;
  if (plan) setTimeout(() => $('#planBox', f)?.scrollIntoView({ block: 'nearest' }), 60);
}

/* ---------- Kundensuche mit Vorschlägen ähnlicher Kunden ---------- */
const fold = s => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function lev(a, b) { // Tippfehler-Abstand
  if (Math.abs(a.length - b.length) > 2) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[b.length];
}
// Ähnlichkeit: jedes eingegebene Wort muss zu einem Wort von Name, Ort, Nr. passen (Anfang, enthalten oder Tippfehler); Reihenfolge egal
const kundeScore = (k, toks) => textScore([k.name, k.ort, k.nr, k.jdName !== k.name ? k.jdName : ''].join(' '), toks);
const tokensOf = t => fold(t).split(' ').filter(Boolean);
function textScore(text, toks) {
  const ws = fold(text).split(' ').filter(Boolean);
  const words = [...new Set([...ws, ...ws.map(w => w.replace(/([aou])e/g, '$1'))])]; // «Häni» passt auf «haeni» und «hani»
  let s = 0;
  for (const t of toks) {
    let best = 0;
    for (const w of words) {
      if (w === t) best = Math.max(best, 4);
      else if (w.startsWith(t)) best = Math.max(best, 3);
      else if (t.length >= 3 && w.includes(t)) best = Math.max(best, 2);
      else if (t.length >= 3) { const d = Math.min(lev(t, w), lev(t, w.slice(0, t.length))); if (d <= (t.length >= 6 ? 2 : 1)) best = Math.max(best, 1.5 - d * 0.4); }
    }
    if (!best) return 0;
    s += best;
  }
  return s;
}
function similarKunden(text, n = 6) {
  const toks = fold(text).split(' ').filter(Boolean); if (!toks.length) return [];
  return Store.all('kunden').filter(k => k.aktiv !== false).map(k => ({ k, s: kundeScore(k, toks) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || a.k.name.localeCompare(b.k.name, 'de')).slice(0, n).map(x => x.k);
}
function wireKundeSuggest(f, after) {
  // Tippen → ähnliche Kunden; Antippen bzw. Pfeil nach unten → ganze Kundenliste wie ein Dropdown
  const inp = f.kunde, box = $('#kSug', f); let hits = [], idx = -1;
  const allK = () => Store.all('kunden').filter(k => k.aktiv !== false).sort((x, y) => x.name.localeCompare(y.name, 'de'));
  const show = full => {
    const t = inp.value.trim(), exact = findKunde(t), isExact = exact && kundeLabel(exact) === t;
    hits = full || !t ? (full ? allK() : []) : isExact ? [] : similarKunden(t, 30);
    idx = full ? hits.findIndex(k => exact && k.id === exact.id) : (hits.length ? 0 : -1);
    box.innerHTML = hits.map((k, i) => `<button type="button" tabindex="-1" class="${i === idx ? 'on' : ''}" data-ki="${i}"><b>${esc(k.name)}</b>${k.ort || k.nr ? ` <span>${esc([k.ort, k.nr].filter(Boolean).join(' · '))}</span>` : ''}</button>`).join('');
    box.hidden = !hits.length; box.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); after && after();
  };
  const pick = k => { inp.value = kundeLabel(k); box.hidden = true; hits = []; inp.dispatchEvent(new Event('input', { bubbles: true })); box.hidden = true; after && after(); };
  const mark = () => { [...box.children].forEach((b, i) => b.classList.toggle('on', i === idx)); box.children[idx]?.scrollIntoView({ block: 'nearest' }); };
  inp.addEventListener('input', e => { if (e.isTrusted) show(false); });
  inp.addEventListener('pointerdown', () => { if (!box.hidden && document.activeElement === inp) { box.hidden = true; return; } setTimeout(() => show(!inp.value.trim() || !!findKunde(inp.value)), 0); });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement === inp) return; box.hidden = true; after && after(); }, 150));
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && box.hidden) { show(true); e.preventDefault(); return; }
    if (box.hidden || !hits.length) return;
    if (e.key === 'ArrowDown') { idx = (idx + 1) % hits.length; mark(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { idx = (idx - 1 + hits.length) % hits.length; mark(); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { if (idx >= 0) { if (e.key === 'Enter') e.preventDefault(); pick(hits[idx]); } }
    else if (e.key === 'Escape') { box.hidden = true; e.preventDefault(); e.stopPropagation(); }
  });
  box.addEventListener('pointerdown', e => e.preventDefault()); // Fokus im Feld behalten
  box.addEventListener('click', e => { const b = e.target.closest('[data-ki]'); if (b) pick(hits[+b.dataset.ki]); });
}

/* ---------- Auswahlfelder mit Suche und Vorschlägen (gleiches Prinzip wie beim Kunden) ----------
   Ersetzt die Anzeige eines <select> durch ein Suchfeld; das <select> bleibt (versteckt) Träger des Werts,
   damit Formulare und bestehende Logik unverändert funktionieren. */
const Combo = {
  eligible: sel => sel.matches('dialog select.input, select[data-combo]') && !sel.matches('[data-plain], [multiple], [name="status"]'),
  scan(root) { (root.matches?.('select') ? [root] : [...(root.querySelectorAll?.('select') || [])]).forEach(s => { if (!s._combo && Combo.eligible(s)) Combo.enhance(s); }); },
  enhance(sel) {
    sel._combo = true;
    const wrap = document.createElement('div'); wrap.className = 'combo';
    if (sel.style.width) wrap.style.width = sel.style.width; if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth; if (sel.style.maxWidth) wrap.style.maxWidth = sel.style.maxWidth;
    sel.parentNode.insertBefore(wrap, sel); wrap.appendChild(sel);
    const inp = document.createElement('input');
    inp.className = 'input combo-in'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.setAttribute('autocapitalize', 'off'); inp.setAttribute('enterkeyhint', 'done');
    if (sel.getAttribute('aria-label')) inp.setAttribute('aria-label', sel.getAttribute('aria-label'));
    const box = document.createElement('div'); box.className = 'ksug combo-sug'; box.hidden = true;
    wrap.prepend(inp); wrap.append(box); // Suchfeld zuerst, damit ein Klick auf die Beschriftung es fokussiert
    sel.hidden = true; sel.tabIndex = -1;
    if (sel.required) { sel.required = false; inp.required = true; }
    const blank = () => [...sel.options].find(o => o.value === '');
    const label = o => !o || o.value === '' ? '' : o.textContent.trim();
    const sync = () => { if (document.activeElement !== inp) inp.value = label(sel.options[sel.selectedIndex]); const b = blank(); inp.placeholder = b ? b.textContent.trim() : 'Suchen…'; };
    // programmatische Änderungen (sel.value = …, neue Optionen) übernehmen
    const P = HTMLSelectElement.prototype;
    ['value', 'selectedIndex'].forEach(k => { const d = Object.getOwnPropertyDescriptor(P, k); Object.defineProperty(sel, k, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); sync(); } }); });
    new MutationObserver(() => { sync(); if (!box.hidden) show(inp.value.trim() === label(sel.options[sel.selectedIndex]) ? '' : inp.value); }).observe(sel, { childList: true, subtree: true });
    sel.addEventListener('change', sync);
    let hits = [], idx = -1;
    const show = q => {
      const opts = [...sel.options].filter(o => !o.disabled), toks = tokensOf(q || '');
      hits = !toks.length ? opts : opts.map((o, i) => ({ o, i, s: textScore(o.textContent, toks) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.o);
      hits = hits.slice(0, 100);
      idx = toks.length ? (hits.length ? 0 : -1) : hits.indexOf(sel.options[sel.selectedIndex]);
      box.innerHTML = hits.map((o, i) => { const g = o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : ''; return `<button type="button" tabindex="-1" class="${i === idx ? 'on' : ''}${o.value === '' ? ' blank' : ''}" data-ki="${i}">${esc(o.textContent.trim())}${g && toks.length ? ` <span>${esc(g)}</span>` : ''}</button>`; }).join('')
        || '<div class="none">Keine Übereinstimmung</div>';
      box.hidden = false;
      box.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    };
    const pick = o => {
      box.hidden = true; hits = [];
      const changed = sel.value !== o.value || sel.options[sel.selectedIndex] !== o;
      o.selected = true; inp.value = label(o);
      if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    };
    const mark = () => { [...box.children].forEach((b, i) => b.classList.toggle('on', i === idx)); box.children[idx]?.scrollIntoView({ block: 'nearest' }); };
    inp.addEventListener('focus', () => { show(''); setTimeout(() => inp.select(), 0); });
    inp.addEventListener('click', () => { if (box.hidden) show(''); });
    inp.addEventListener('input', () => show(inp.value));
    inp.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement === inp) return;
      box.hidden = true;
      const t = inp.value.trim(), cur = sel.options[sel.selectedIndex];
      if (!t) { const b = blank(); if (b && cur !== b) pick(b); else sync(); return; }
      if (t === label(cur)) return;
      const exact = [...sel.options].find(o => fold(o.textContent) === fold(t));
      const best = exact || (similarHits(sel, t).length === 1 ? similarHits(sel, t)[0] : null);
      if (best) pick(best); else { inp.value = label(cur); toast('Bitte einen Eintrag aus der Liste wählen'); }
    }, 150));
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (box.hidden) show(''); else if (hits.length) { idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; mark(); } e.preventDefault(); }
      else if (e.key === 'Enter') { if (!box.hidden) { e.preventDefault(); if (hits[idx]) pick(hits[idx]); } }
      else if (e.key === 'Tab') { if (!box.hidden && hits[idx] && fold(inp.value) && fold(inp.value) !== fold(label(sel.options[sel.selectedIndex]))) pick(hits[idx]); }
      else if (e.key === 'Escape' && !box.hidden) { box.hidden = true; inp.value = label(sel.options[sel.selectedIndex]); e.preventDefault(); e.stopPropagation(); }
    });
    box.addEventListener('pointerdown', e => e.preventDefault());
    box.addEventListener('click', e => { const b = e.target.closest('[data-ki]'); if (b) pick(hits[+b.dataset.ki]); });
    sync();
  }
};
const similarHits = (sel, t) => { const toks = tokensOf(t); return [...sel.options].filter(o => o.value !== '' && textScore(o.textContent, toks) > 0); };
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && Combo.scan(n)))).observe(document.documentElement, { childList: true, subtree: true });

/* ---------- Auswahllisten im Auftrag (nur bestehende Einträge) ---------- */
const findKunde = t => { t = String(t || '').trim(); if (!t) return null; const all = Store.all('kunden').sort((a, b) => (a.aktiv === false) - (b.aktiv === false)); return all.find(k => kundeLabel(k) === t) || all.find(k => norm(k.name) === norm(t)) || null; };
const kundenOptions = () => Store.all('kunden').filter(k => k.aktiv !== false).sort((x, y) => x.name.localeCompare(y.name, 'de')).map(k => `<option value="${esc(kundeLabel(k))}">`).join('');
// bestehender Wert bleibt wählbar, auch wenn er inzwischen nicht mehr in der Liste steht
const listOptions = (list, cur) => (cur && !list.includes(cur) ? [cur, ...list] : list).map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');

/* ---------- Neuer Kunde direkt aus dem Auftrag (zweites Fenster) ---------- */
function quickKundeDialog() {
  let d2 = $('#dlg2');
  if (!d2) { d2 = document.createElement('dialog'); d2.id = 'dlg2'; document.body.appendChild(d2); }
  const typed = Dlg.form.kunde.value.trim();
  d2.innerHTML = `<form id="dlg2Form"><div class="dh"><h2>Neuer Kunde</h2><button type="button" class="x" data-k2="close" aria-label="Schliessen">×</button></div>
    <div class="db">
      <div class="two"><label class="fld"><span>Kunden-Nr.</span><input class="input" name="nr"></label>
        <label class="fld"><span>Telefon</span><input class="input" name="tel" type="tel"></label></div>
      <label class="fld"><span>Name / Betrieb *</span><input class="input" name="name" value="${esc(findKunde(typed) ? '' : typed)}" required></label>
      <label class="fld"><span>Adresse</span><input class="input" name="adresse"></label>
      <div class="two"><label class="fld"><span>PLZ</span><input class="input" name="plz" inputmode="numeric"></label>
        <label class="fld"><span>Ort</span><input class="input" name="ort"></label></div>
    </div>
    <div class="df"><span class="spacer"></span><button type="button" class="btn" data-k2="close">Abbrechen</button><button type="submit" class="btn primary">Kunde speichern</button></div></form>`;
  const f2 = $('#dlg2Form');
  f2.addEventListener('click', e => { if (e.target.closest('[data-k2="close"]')) d2.close(); });
  f2.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(f2), k = { id: uid() };
    ['nr', 'name', 'adresse', 'plz', 'ort', 'tel'].forEach(x => { k[x] = (fd.get(x) || '').trim(); });
    const dup = Store.all('kunden').find(x => norm(x.name) === norm(k.name) && (!k.ort || norm(x.ort) === norm(k.ort)));
    if (dup && !await frage(`«${kundeLabel(dup)}» gibt es schon. Trotzdem neu anlegen?`)) return;
    Store.put('kunden', k, { silent: true });
    const f = Dlg.form; f.kunde.value = kundeLabel(k); $('#kHint', f).textContent = ''; $('#kSug', f).hidden = true;
    f.kunde.dispatchEvent(new Event('input')); d2.close(); toast('Kunde angelegt');
  });
  d2.showModal();
  if (matchMedia('(pointer:fine)').matches) f2.name.focus();
}

// Feld eines Auftrags ändern: der Feldtext wird geleert (Name kommt aus dem gewählten Feld) – ausser bei Spritzaufträgen mit Parzelle,
// dort ist der Text die Parzellenbezeichnung für Journal, Nachweis und Abrechnung
function setKfeld(a, fid) {
  if ((a.kfeld || '') === fid) return;
  if (!a.parzelle) a.feld = '';
  a.kfeld = fid;
}
function doneDialog(id) {
  const a = structuredClone(Store.get('auftraege', id)); if (!a) return;
  const ms = Store.all('maschinen').filter(m => m.aktiv !== false || m.id === a.maschine).sort(byPrio);
  const fs = Store.all('felder').filter(f => f.kunde === a.kunde && (f.aktiv !== false || f.id === a.kfeld)).sort(byName);
  const body = `
    <p style="margin-top:0"><b>${esc(kundeName(a.kunde))}</b> · ${artKultur(a)}</p>
    <label class="fld"><span>Feld</span><select class="input" name="kfeld" data-plain><option value="">— kein Feld —</option>${fs.map(f => `<option value="${f.id}" ${f.id === a.kfeld ? 'selected' : ''}>${esc(f.name)}${f.aktiv === false ? ' (archiviert)' : ''}</option>`).join('')}</select>${a.parzelle && a.feld ? `<div class="sub2">Parzelle: ${esc(a.feld)} (bleibt)</div>` : ''}
      <button type="button" class="btn mini dngrzbtn" data-dn="grz" ${a.kfeld ? '' : 'hidden'}>📐 Feldgrenzen anzeigen</button></label>
    <div class="dngrz" hidden></div>
    <label class="fld"><span>Erledigt am</span><input class="input" type="date" name="erledigtAm" value="${a.datum && a.datum <= todayIso() ? a.datum : todayIso()}"></label>
    <label class="fld"><span>Maschine</span><select class="input" name="maschine"><option value="">—</option>${ms.map(m => `<option value="${m.id}" ${m.id === a.maschine ? 'selected' : ''}>${esc(m.name)} (pro ${esc(m.einheit)})</option>`).join('')}</select></label>
    <div class="two">
      <label class="fld"><span>Fläche effektiv (ha)</span><input class="input" name="flaecheEff" inputmode="decimal" value="${a.flaecheEff ?? ''}" placeholder="leer = Fläche aus dem Bericht" autofocus>
        <span class="sub2">geplant: ${a.flaeche != null ? fmtNum(a.flaeche) + ' ha' : '–'}</span>
        <span class="tog genau"><input type="checkbox" name="genau" ${a.flaecheGenau ? 'checked' : ''}> genaue Fläche</span></label>
      <label class="fld"><span>Stunden effektiv</span><input class="input" name="stundenEff" inputmode="decimal" value="${a.stundenEff ?? dauerOf(a) ?? ''}"></label>
    </div>
    ${rsDoneHtml(a)}
    <label class="fld"><span>Bemerkungen</span><textarea class="input" name="notiz">${esc(a.notiz || '')}</textarea></label>`;
  Dlg.open('Erledigt melden', body, saveFooter(), fd => {
    Object.assign(a, { status: 'erledigt', erledigtAm: fd.get('erledigtAm') || todayIso(), maschine: fd.get('maschine'),
      flaecheEff: num(fd.get('flaecheEff')), stundenEff: num(fd.get('stundenEff')), notiz: fd.get('notiz').trim() });
    a.flaecheGenau = !!fd.get('genau') && a.flaecheEff != null; if (!a.flaecheGenau) delete a.flaecheGenau;
    setKfeld(a, fd.get('kfeld') || '');
    rsDoneRead(fd, a);
    if (!a.datum) a.datum = a.erledigtAm;
    Store.put('auftraege', a); toast('Als erledigt gemeldet'); return true;
  });
  rsDoneWire(Dlg.form);
  // Feldgrenzen (Vermessungen) des gewählten Feldes ein-/ausklappen – nur zur Information, die Fläche wird nicht übernommen
  const F = Dlg.form, box = F.querySelector('.dngrz'), btn = F.querySelector('.dngrzbtn');
  const grzShow = () => { box.innerHTML = grenzenHtml(feldById(F.kfeld.value)); };
  btn.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) grzShow(); btn.textContent = box.hidden ? '📐 Feldgrenzen anzeigen' : '📐 Feldgrenzen ausblenden'; });
  F.kfeld.addEventListener('change', () => { btn.hidden = !F.kfeld.value; if (!F.kfeld.value) box.hidden = true; else if (!box.hidden) grzShow(); });
}

function listDialog(kind) {
  const title = { kulturen: 'Kulturen bearbeiten', duesen: 'Düsen bearbeiten', traktoren: 'Traktoren bearbeiten' }[kind] || 'Arbeitsarten bearbeiten';
  const field = { arbeitsarten: 'arbeit', kulturen: 'kultur', duesen: 'duese', traktoren: 'traktor' }[kind];
  const row = (v, i) => `<div class="lrow"><span class="updown"><button type="button" class="x" data-act="lrowUp" aria-label="Nach oben">▲</button><button type="button" class="x" data-act="lrowDown" aria-label="Nach unten">▼</button></span><input class="input" name="v" value="${esc(v)}" data-orig="${i == null ? '' : esc(v)}"><button type="button" class="x" data-act="lrowDel" aria-label="Entfernen">×</button></div>`;
  const body = `<div class="links" style="margin:0 0 10px"><a href="#" data-act="lrowSort">Alphabetisch sortieren</a></div>
    <p class="nr" style="margin-top:0">Mit ▲▼ legst du die Reihenfolge in den Auswahllisten fest. Umbenennen ändert auch alle Aufträge${kind === 'arbeitsarten' ? ' und Maschinen' : ''} mit diesem Eintrag. Entfernen löscht nur den Vorschlag – bestehende Aufträge bleiben unverändert.</p>
    <div id="lrows">${Lists[kind]().map((v, i) => row(v, i)).join('')}</div>
    <button type="button" class="btn small" data-act="lrowAdd">＋ Eintrag</button>`;
  Dlg.open(title, body, saveFooter(), () => {
    const inputs = $$('#lrows input', Dlg.form);
    const renames = inputs.filter(i => i.dataset.orig && i.value.trim() && i.value.trim() !== i.dataset.orig).map(i => [i.dataset.orig, i.value.trim()]);
    const vals = uniqKeep(inputs.map(i => i.value));
    const now = Date.now();
    renames.forEach(([from, to]) => {
      if (kind === 'arbeitsarten') {
        Store.data.maschinen.forEach(m => { if (!m.del && (m.arbeitsarten || []).includes(from)) { m.arbeitsarten = uniqSort(m.arbeitsarten.map(x => x === from ? to : x)); m.upd = now; } });
        Store.data.auftraege.forEach(a => { if (!a.del && a.arbeit === from) { a.arbeit = to; a.upd = now; } });
      } else Store.data.auftraege.forEach(a => { if (!a.del && a[field] === from) { a[field] = to; a.upd = now; } });
      if (kind === 'kulturen') Store.data.parzellen.forEach(p => { if (!p.del && p.kultur === from) { p.kultur = to; p.upd = now; } });
    });
    Store.setCfg({ [kind]: vals }, { silent: false });
    toast(renames.length ? `Gespeichert, ${renames.length} umbenannt` : 'Gespeichert'); return true;
  });
  Dlg.form._row = row;
}

function kundeDialog(id) {
  if (!id && jdLock()) { toast('Neue Kunden werden in MyJohnDeere erfasst.'); return; }
  const k = id ? { ...Store.get('kunden', id) } : { id: uid() };
  const lock = jdLock() || !!k.jdId || !!k.jdName;
  const body = `
    <div class="two"><label class="fld"><span>Kunden-Nr.</span><input class="input" name="nr" value="${esc(k.nr || '')}"></label>
      <label class="fld"><span>Anrede</span><input class="input" name="anrede" value="${esc(k.anrede || '')}" placeholder="Herr / Frau / Familie"></label></div>
    <label class="fld"><span>Name / Betrieb${lock ? ' <small class="nr">(aus MyJohnDeere)</small>' : ''}</span><input class="input" name="name" value="${esc(k.name || '')}" required ${lock ? 'readonly' : 'autofocus'}></label>
    ${id ? `<div id="felderBox">${felderSection(k.id)}</div>` : ''}
    <div class="two"><label class="fld"><span>Telefon</span><input class="input" name="tel" type="tel" value="${esc(k.tel || '')}"></label>
      <label class="fld"><span>Handy</span><input class="input" name="handy" type="tel" value="${esc(k.handy || '')}"></label></div>
    <label class="fld"><span>Adresse</span><input class="input" name="adresse" value="${esc(k.adresse || '')}"></label>
    <div class="two"><label class="fld"><span>PLZ</span><input class="input" name="plz" inputmode="numeric" value="${esc(k.plz || '')}"></label>
      <label class="fld"><span>Ort</span><input class="input" name="ort" value="${esc(k.ort || '')}"></label></div>
    <label class="fld"><span>E-Mail</span><input class="input" name="mail" type="email" value="${esc(k.mail || '')}"></label>
    <label class="fld"><span>Notizen</span><textarea class="input" name="notiz">${esc(k.notiz || '')}</textarea></label>
    <div class="box"><h4>🧪 Preise Spritzen (pro ha)</h4>
      <div class="three"><label class="fld"><span>Spritze CHF</span><input class="input" name="preisSpritze" inputmode="decimal" value="${k.preisSpritze ?? ''}"></label>
        <label class="fld"><span>Fahrer CHF</span><input class="input" name="preisFahrer" inputmode="decimal" value="${k.preisFahrer ?? ''}"></label>
        <label class="fld"><span>Traktor CHF</span><input class="input" name="preisTraktor" inputmode="decimal" value="${k.preisTraktor ?? ''}"></label></div>
      <label class="fld" style="margin:0"><span>Zuschlag Mittel (%)</span><input class="input" name="zuschlag" inputmode="decimal" value="${k.zuschlag != null ? r2(k.zuschlag * 100) : ''}" style="max-width:140px"></label></div>
    <label class="tog"><input type="checkbox" name="aktiv" ${k.aktiv !== false ? 'checked' : ''}> Aktiv (inaktive Kunden werden in Listen und bei neuen Aufträgen nicht mehr angezeigt)</label>
`;
  Dlg.open(id ? (lock ? 'Kunde' : 'Kunde bearbeiten') : 'Neuer Kunde', body,
    saveFooter(id ? `${lock ? '' : `<button type="button" class="btn danger" data-act="delKunde" data-id="${k.id}">Löschen</button>`}<button type="button" class="btn" data-act="newOrderFor" data-id="${k.id}">＋ Auftrag</button>${k.jdId ? `<button type="button" class="btn" data-act="jdOc" data-k="kunde" data-id="${k.id}" title="Kunde im John Deere Operations Center öffnen (Name wird kopiert)">↗ MyJohnDeere</button>` : ''}` : ''), fd => {
      if (!lock) k.name = (fd.get('name') || '').trim();
      ['nr', 'anrede', 'adresse', 'plz', 'ort', 'tel', 'handy', 'mail', 'notiz'].forEach(x => { k[x] = (fd.get(x) || '').trim(); });
      ['preisSpritze', 'preisFahrer', 'preisTraktor'].forEach(x => { k[x] = num(fd.get(x)); });
      k.zuschlag = num(fd.get('zuschlag')) != null ? num(fd.get('zuschlag')) / 100 : null;
      const war = k.aktiv !== false; k.aktiv = !!fd.get('aktiv'); if (k.aktiv) delete k.manInaktiv; else if (war) k.manInaktiv = true; // von Hand inaktiv gesetzt: der MyJohnDeere-Abgleich aktiviert ihn nicht wieder
      Store.put('kunden', k); return true;
    });
}

function maschineDialog(id) {
  const m = id ? structuredClone(Store.get('maschinen', id)) : { id: uid(), einheit: 'ha', aktiv: true, arbeitsarten: [] };
  const arbeiten = uniqKeep([...Lists.arbeitsarten(), ...(m.arbeitsarten || [])]);
  const body = `
    <div class="three"><label class="fld"><span>Art.-Nr.</span><input class="input" name="artNr" value="${esc(m.artNr || '')}"></label>
      <label class="fld"><span>Priorität (1 = zuerst)</span><input class="input" name="prio" inputmode="numeric" value="${m.prio ?? ''}"></label>
      <label class="fld"><span>Verrechnung pro</span><select class="input" name="einheit">${EINHEITEN.map(e => `<option ${m.einheit === e ? 'selected' : ''}>${e}</option>`).join('')}</select></label></div>
    <div class="two"><label class="fld"><span>Bezeichnung</span><input class="input" name="name" value="${esc(m.name || '')}" required ${id ? '' : 'autofocus'}></label>
      <label class="fld"><span>Kurzname für die Planung</span><input class="input" name="kurz" maxlength="14" value="${esc(m.kurz || '')}" placeholder="z.B. Spritze, 6R"></label></div>
    <div class="two">
      <label class="fld"><span>Flächenleistung (ha/h)</span><input class="input" name="leistung" inputmode="decimal" value="${m.leistung ?? ''}" placeholder="z.B. 2.5"></label>
      <label class="fld"><span>Ansatz CHF pro ${esc(m.einheit || 'Einheit')}</span><input class="input" name="ansatz" inputmode="decimal" value="${m.ansatz ?? ''}"></label>
    </div>
    <p class="nr" style="margin:-6px 0 14px">Aus der Flächenleistung berechnet die Planung die Dauer: Fläche ÷ Leistung (auf ¼ h aufgerundet).</p>
    <div class="fld"><span>Arbeitsarten</span>
      <div class="chips" id="aaChips">${arbeiten.map(x => `<label><input type="checkbox" name="aa" value="${esc(x)}" ${(m.arbeitsarten || []).includes(x) ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>
      <input class="input" name="aaNeu" placeholder="Weitere Arbeitsart, z.B. Dreschen (mehrere mit Komma)" style="margin-top:8px"></div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="aktiv" ${m.aktiv !== false ? 'checked' : ''}> Aktiv (in Planung und Auswahl anzeigen)</label>`;
  Dlg.open(id ? 'Maschine bearbeiten' : 'Neue Maschine', body,
    saveFooter(id ? `<button type="button" class="btn danger" data-act="delMaschine" data-id="${m.id}">Löschen</button>` : ''), fd => {
      Object.assign(m, {
        artNr: fd.get('artNr').trim(), prio: num(fd.get('prio')), name: fd.get('name').trim(), kurz: String(fd.get('kurz') || '').trim(), einheit: fd.get('einheit'), leistung: num(fd.get('leistung')),
        ansatz: num(fd.get('ansatz')), aktiv: !!fd.get('aktiv'),
        arbeitsarten: uniqSort([...fd.getAll('aa'), ...fd.get('aaNeu').split(',')])
      });
      delete m.monate;
      Lists.ensure('arbeitsarten', m.arbeitsarten);
      Store.put('maschinen', m); return true;
    });
}

/* ================= Zoom & Vollbild ================= */
function setZoom(z) {
  z = Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100) / 100;
  if (z === App.zoom) return;
  const cal = $('.cal'), old = App.zoom;
  if (cal) { // Bildmitte festhalten
    const cx = cal.scrollLeft + cal.clientWidth / 2, cy = cal.scrollTop + cal.clientHeight / 2, r = z / old;
    const dayCols = cal.id === 'tlwrap';
    if (cal.id === 'tlwrapH') { App.zoomAnchor = c => { c.scrollLeft = Math.max(0, cx * r - c.clientWidth / 2); c.scrollTop = Math.max(0, cy - c.clientHeight / 2); }; App.zoom = z; App.render(); return; }
    App.zoomAnchor = c => {
      c.scrollTop = Math.max(0, cy * r - c.clientHeight / 2);
      c.scrollLeft = Math.max(0, (dayCols ? cx * Math.max(0.5, Math.min(1.6, z)) / Math.max(0.5, Math.min(1.6, old)) : cx * r) - c.clientWidth / 2);
    };
  }
  App.zoom = z; App.render();
}
// Zwei-Finger-Zoom (iPhone/Tablet) und Ctrl+Mausrad bzw. Trackpad-Pinch (PC)
function attachPinch(cal) {
  const inner = cal.firstElementChild; let d0 = 0, scale = 1;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  cal.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      d0 = dist(e.touches); scale = 1;
      const r = cal.getBoundingClientRect();
      inner.style.transformOrigin = `${(e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left + cal.scrollLeft}px ${(e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top + cal.scrollTop}px`;
    }
  }, { passive: true });
  cal.addEventListener('touchmove', e => {
    if (e.touches.length !== 2 || !d0) return;
    e.preventDefault();
    scale = Math.max(ZOOM_MIN / App.zoom, Math.min(ZOOM_MAX / App.zoom, dist(e.touches) / d0));
    inner.style.transform = `scale(${scale})`; // nur Vorschau, gerechnet wird beim Loslassen
  }, { passive: false });
  const end = e => { if (d0 && e.touches.length < 2) { d0 = 0; inner.style.transform = ''; if (Math.abs(scale - 1) > 0.03) setZoom(App.zoom * scale); } };
  cal.addEventListener('touchend', end); cal.addEventListener('touchcancel', end);
  ['gesturestart', 'gesturechange'].forEach(n => cal.addEventListener(n, e => e.preventDefault()));
  cal.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(App.zoom * Math.exp(-e.deltaY / 300)); } }, { passive: false });
}

/* ================= Ansichtszoom: nur die Daten (Tabellen, Listen, Kalender), nicht Fenster, Filter oder Knöpfe =================
   Planung: eigener Zoom (App.zoom, oben). Alle anderen Ansichten: --vz auf #content, gilt nur für Tabellen und Listen (styles.css), pro Ansicht gemerkt (lp_vz).
   Bedienung: −/%/+ in der Titelleiste, Ctrl+Mausrad bzw. Trackpad, Ctrl +/−/0, zwei Finger auf Tablet/Handy. */
const VZ_MIN = 0.5, VZ_MAX = 2.5;
const vzKey = () => App.view === 'spritzen' ? 'spritzen:' + ((App.spray && App.spray.tab) || '') : App.view === 'betrieb' && App.eb ? 'betrieb:' + App.eb.sub : App.view;
let _vzMap = null;
const vzMap = () => { if (!_vzMap) { try { _vzMap = JSON.parse(ls('lp_vz') || '{}') || {}; } catch { _vzMap = {}; } } return _vzMap; };
// v153: Standard 115 % (ab 700 px Breite, Handy 100 %) – gleich wie IM-Vermietung und IM-Faktura
const vzDef = () => (window.innerWidth || 0) >= 700 ? 1.15 : 1;
const vzGet = () => vzMap()[vzKey()] || vzDef();
function vzApply(z) {
  const c = $('#content'); if (!c) return;
  const v = App.view === 'plan' ? 1 : (z ?? vzGet());
  c.style.removeProperty('zoom'); // früher (v102): ganzer Inhaltsbereich
  if (v === 1) c.style.removeProperty('--vz'); else c.style.setProperty('--vz', v); // nur Daten: Tabellen und Listen (styles.css)
  const l = $('#hdrZoomV'); if (l) l.textContent = Math.round((App.view === 'plan' ? App.zoom : v) * 100) + ' %';
  dfitLater();
}
function vzSet(z) {
  z = Math.round(Math.max(VZ_MIN, Math.min(VZ_MAX, z)) * 100) / 100;
  const old = vzGet(); if (z === old) { vzApply(); return; }
  const m = vzMap(), k = vzKey(); if (z === vzDef()) delete m[k]; else m[k] = z; ls('lp_vz', JSON.stringify(m));
  const r = z / old, sx = scrollX, sy = scrollY; vzApply(z); scrollTo(sx * r, sy * r); // Lage im Inhalt ungefähr halten
}
function zoomBy(f) { if (App.view === 'plan') setZoom(App.zoom * f); else vzSet(vzGet() * f); }
function zoomReset() { if (App.view === 'plan') setZoom(1); else vzSet(vzDef()); }
// Ctrl+Mausrad / Trackpad-Pinch: nie das ganze Fenster zoomen (in der Planung zoomt der Kalender selbst)
document.addEventListener('wheel', e => {
  if (!e.ctrlKey) return; e.preventDefault();
  if (e.target.closest && (e.target.closest('.cal') || e.target.closest('#dlg'))) return;
  zoomBy(Math.exp(-e.deltaY / 500));
}, { passive: false });
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || Dlg.el.open) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(1.15); }
  else if (e.key === '-') { e.preventDefault(); zoomBy(1 / 1.15); }
  else if (e.key === '0') { e.preventDefault(); zoomReset(); }
});
// Zwei Finger (iPhone/iPad/Android): nur der Inhalt; das Fenster selbst wird nicht gezoomt
(() => {
  let d0 = 0, z0 = 1, zl = 1;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const inContent = e => App.view !== 'plan' && e.target.closest && e.target.closest('#content') && !e.target.closest('.cal');
  document.addEventListener('touchstart', e => { if (e.touches.length === 2 && inContent(e)) { d0 = dist(e.touches); z0 = zl = vzGet(); } }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (e.touches.length < 2) return;
    if (!e.target.closest || !e.target.closest('.cal')) e.preventDefault(); // Seitenzoom des Browsers verhindern (Kalender: eigener Zoom)
    if (!d0) return;
    zl = Math.max(VZ_MIN, Math.min(VZ_MAX, z0 * dist(e.touches) / d0)); vzApply(zl);
  }, { passive: false });
  const end = e => { if (d0 && e.touches.length < 2) { d0 = 0; vzApply(z0); vzSet(zl); } };
  document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
  ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
})();

/* ================= Kopfzeilen auch beim Scrollen der Seite sichtbar =================
   Kalender (.cal) und Datentabellen (.dscroll) scrollen in einem eigenen Rahmen; die Kopfzeile klebt darin oben (sticky).
   Scrollt dagegen die Seite (z.B. Woche, wenn der Kalender fast ganz Platz hat), rutscht der Rahmen unter die Titelleiste:
   --sty schiebt die Kopfzeile um den verdeckten Teil nach unten, damit sie direkt unter der Titelleiste bleibt. */
function stickyUpd() {
  const top = $('.top'), tb = top ? top.getBoundingClientRect().bottom : 0, uz = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  $$('.cal, .dscroll').forEach(el => {
    const r = el.getBoundingClientRect(), hid = Math.max(0, Math.min(tb - r.top, r.height - 80));
    const z = el.classList.contains('cal') ? (el.querySelector(':scope > .pgrid') ? App.zoom : 1) : (App.view === 'plan' ? 1 : vzGet());
    const v = hid > 0 ? hid / (z * uz) : 0;
    if (v) el.style.setProperty('--sty', v + 'px'); else el.style.removeProperty('--sty');
  });
}
/* Bericht und Abrechnung (v129): Tabellenrahmen .dfit so hoch wie der restliche Platz im Fenster – die Seite scrollt nicht mehr, nur die Tabelle.
   Platz = Fensterhöhe − Oberkante des Rahmens − Inhalt darunter (in Fenster-Pixeln, umgerechnet mit der Skalierung); bleibt zu wenig Platz (z.B. Summen aufgeklappt), mind. 240 px und die Seite scrollt wie bisher. */
function dfitUpd() {
  const el = $('.dfit'); if (!el || el.closest('.jdbfs-body')) return;
  if ((window.innerWidth || 0) < 900) { el.style.removeProperty('max-height'); return; }
  const st = el.scrollTop, sl = el.scrollLeft;
  el.style.maxHeight = 'none';
  const r = el.getBoundingClientRect(), k = el.offsetHeight ? r.height / el.offsetHeight : UIZ(); // Fenster-Pixel je CSS-Pixel des Rahmens
  const unten = Math.max(0, document.body.getBoundingClientRect().bottom - r.bottom), frei = window.innerHeight - (r.top + scrollY) - unten - 4;
  if (r.height > frei) {
    let mh = Math.max(240, Math.floor(frei / k)); el.style.maxHeight = mh + 'px';
    // Nachkorrektur (v131): Abstand zwischen Seitenende (main inkl. Rand unten) und Fensterunterkante direkt messen und ausgleichen
    const m = $('#main'), g = m ? window.innerHeight - 2 - m.getBoundingClientRect().bottom : 0;
    if (Math.abs(g) > 2) { mh = Math.max(240, Math.floor(mh + g / k)); el.style.maxHeight = mh + 'px'; }
  } else el.style.removeProperty('max-height');
  el.scrollTop = st; el.scrollLeft = sl;
}
// Inhalt oberhalb der Tabelle ändert sich ohne neues Rendern (Schrift, Umbruch, Zeilen) → Höhe neu rechnen (Grösse des Rahmens selbst zählt nicht)
var _dfRo = null;
function dfitObserve() {
  if (!window.ResizeObserver) return;
  if (!_dfRo) _dfRo = new ResizeObserver(() => dfitLater());
  _dfRo.disconnect();
  const el = $('.dfit'); if (!el) return;
  [...el.parentElement.children].filter(c => c !== el).forEach(c => _dfRo.observe(c));
}
var _dfRaf = 0;
function dfitLater() { if (!_dfRaf) _dfRaf = requestAnimationFrame(() => { _dfRaf = 0; dfitUpd(); stickyUpd(); }); }
addEventListener('resize', dfitLater);
document.addEventListener('toggle', dfitLater, true);
let _stRaf = 0;
addEventListener('scroll', () => { if (!_stRaf) _stRaf = requestAnimationFrame(() => { _stRaf = 0; stickyUpd(); }); }, { passive: true });
addEventListener('resize', () => stickyUpd());


/* ================= Mehrfachauswahl ================= */
function toggleSel(id) { if (App.sel.has(id)) App.sel.delete(id); else App.sel.add(id); App.render(); }
function clearSel() { App.sel.clear(); App.selMode = false; App.render(); }
function renderSelbar() {
  const bar = $('#selbar'); if (!bar) return;
  [...App.sel].forEach(id => { const a = Store.get('auftraege', id); if (!a || !isOpen(a)) App.sel.delete(id); });
  const n = App.sel.size;
  if (App.view !== 'plan' || (!n && !App.selMode)) { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  bar.innerHTML = n
    ? `<b>${n} ausgewählt</b>
       <button class="btn small primary" data-act="bulkMove">Verschieben…</button>
       <button class="btn small" data-act="bulkDay" data-d="-1">◀ 1 Tag</button>
       <button class="btn small" data-act="bulkDay" data-d="1">1 Tag ▶</button>
       <button class="btn small" data-act="bulkUnplan">Ausplanen</button>
       <button class="btn small ghost" data-act="selClear">Aufheben</button>`
    : `<span>Aufträge antippen, um sie auszuwählen</span><button class="btn small ghost" data-act="selClear">Fertig</button>`;
}
function bulkShiftDays(delta) {
  const list = [...App.sel].map(id => Store.get('auftraege', id)).filter(a => a && a.datum).map(a => ({ ...a, datum: isoDate(addDays(parseDate(a.datum), delta)) }));
  if (!list.length) { toast('Nur eingeplante Aufträge lassen sich um Tage verschieben'); return; }
  Store.putMany('auftraege', list); toast(`${list.length} Aufträge verschoben`);
}
function bulkMoveDialog() {
  const sel = [...App.sel].map(id => Store.get('auftraege', id)).filter(Boolean);
  const first = sel.find(a => a.datum)?.datum || isoDate(App.plan.date);
  const ms = Store.all('maschinen').filter(m => m.aktiv !== false).sort(byPrio);
  const body = `<p style="margin-top:0">${sel.length} Aufträge: ${sel.map(a => esc(kundeName(a.kunde))).join(', ')}</p>
    <div class="two">
      <label class="fld"><span>Datum</span><input class="input" type="date" name="datum" value="${first}" required></label>
      <label class="fld"><span>Startzeit (leer = automatisch andocken)</span><input class="input" type="time" name="zeit" step="900"></label>
    </div>
    <label class="fld"><span>Maschine</span><select class="input" name="maschine"><option value="*">— jeweils unverändert —</option>${ms.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label>
    <p class="nr">Alle Aufträge kommen auf dieses Datum und docken nacheinander an (ab der Startzeit bzw. am Ende der bestehenden Aufträge).</p>`;
  Dlg.open('Auswahl verschieben', body, saveFooter(), async fd => {
    const datum = fd.get('datum'), mid = fd.get('maschine'), z = toMin(fd.get('zeit'));
    const list = sel.map(a => ({ ...a })).sort((x, y) => (x.datum || '9').localeCompare(y.datum || '9') || (startOf(x) ?? 9999) - (startOf(y) ?? 9999));
    const misfit = mid !== '*' && maschine(mid) ? list.filter(a => a.arbeit && !fits(maschine(mid), a.arbeit)) : [];
    if (misfit.length && !await frage(`${misfit.length} Aufträge passen nicht zur Arbeitsart von «${maschine(mid).name}». Trotzdem verschieben?`)) return false;
    const cursor = {}, ids = list.map(a => a.id);
    const frozen = z == null ? [] : [...new Set(list.map(a => mid === '*' ? (a.maschine || '') : mid))].flatMap(m => freezeDay(datum, m, ids));
    list.forEach(a => {
      const newMid = mid === '*' ? (a.maschine || '') : mid;
      if ((a.maschine || '') !== newMid || !a.dauerManuell) { a.dauer = defaultDauer(maschine(newMid), a.flaeche); a.dauerManuell = false; }
      Object.assign(a, { datum, maschine: newMid, status: 'geplant' });
      if (z != null) { const t = cursor[newMid] ?? z; a.zeit = fromMin(Math.min(1425, t)); cursor[newMid] = t + lenOf(a); } else a.zeit = '';
    });
    Store.putMany('auftraege', [...frozen, ...list]); toast(`${list.length} Aufträge verschoben`); return true;
  });
}

/* ================= Maschinen-Priorität ================= */
function moveMachine(id, dir) {
  const list = Store.all('maschinen').sort(byPrio);
  const i = list.findIndex(m => m.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  const changed = list.map((m, k) => ({ ...m, prio: k + 1 })).filter((m, k) => Store.get('maschinen', m.id).prio !== k + 1);
  Store.putMany('maschinen', changed);
}

/* ================= Tagesplan als Bild (für den Fahrer) ================= */
function wrapLines(ctx, text, maxW) {
  const out = [];
  String(text || '').split('\n').forEach(par => {
    let line = '';
    par.split(/\s+/).forEach(w => {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    });
    out.push(line);
  });
  return out;
}
function drawDayPlan(mid, d) {
  const m = maschine(mid), { all: items } = schedule(d, mid);
  const W = 1080, P = 48, TW = 200, cs = getComputedStyle(document.documentElement);
  const F = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  const green = '#2f6b3a', ink = '#1d211e', muted = '#5c625d', line = '#dedbd3';
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  // Inhalt vorbereiten (zweimal: messen, dann zeichnen)
  const run = draw => {
    let y = 0;
    const text = (t, x, font, color, yy) => { if (draw) { ctx.font = font; ctx.fillStyle = color; ctx.fillText(t, x, yy); } };
    // Kopf
    if (draw) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, cv.height); ctx.fillStyle = green; ctx.fillRect(0, 0, W, 190); }
    text('Tagesplan', P, F('600', 30), '#d9ead9', 62);
    text(m ? m.name : 'Ohne Maschine', P, F('700', 52), '#ffffff', 124);
    text(parseDate(d).toLocaleDateString('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), P, F('500', 30), '#ffffff', 168);
    y = 190 + 36;
    const total = items.reduce((s, it) => s + it.end - it.start, 0);
    ctx.font = F('500', 28);
    text(items.length ? `${items.length} ${items.length > 1 ? 'Aufträge' : 'Auftrag'} · ${fmtNum(total / 60)} h · ${fromMin(items[0].start)} bis ${endLbl(items[items.length - 1])} Uhr` : 'Keine Aufträge eingeplant', P, F('500', 28), muted, y + 10);
    y += 44;
    items.forEach((it, idx) => {
      const a = it.a, k = Store.get('kunden', a.kunde) || {};
      const x = P + TW, w = W - x - P;
      const top = y + 24;
      let yy = top + 40;
      const lines = [];
      ctx.font = F('700', 36); lines.push([kundeName(a.kunde), F('700', 36), ink, 46]);
      if (it.cont) lines.push([contLbl(it).replace('↪', '→'), F('600', 28), muted, 38]);
      const adr = [k.adresse, [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      if (adr) { ctx.font = F('400', 28); wrapLines(ctx, adr, w).forEach(l => lines.push([l, F('400', 28), muted, 38])); }
      if (k.tel) lines.push(['Tel. ' + k.tel, F('400', 28), muted, 38]);
      if (feldOf(a)) { ctx.font = F('600', 28); wrapLines(ctx, 'Feld: ' + feldOf(a), w).forEach(l => lines.push([l, F('600', 28), ink, 38])); }
      ctx.font = F('600', 30);
      const work = [a.arbeit, a.kultur].filter(Boolean).join(' · ') + (a.flaeche ? ` · ${fmtNum(a.flaeche)} ha` : '') + (dauerOf(a) ? ` · ${hrs(dauerOf(a))}` : '');
      wrapLines(ctx, work, w).forEach(l => lines.push([l, F('600', 30), green, 42]));
      if (isSpray(a)) {
        if (a.feld) lines.push(['Feld: ' + a.feld, F('600', 28), ink, 40]);
        sprayRows(a).forEach(r => { ctx.font = F('400', 28); wrapLines(ctx, `• ${r.name}: ${r.ha}${r.tot ? '  →  ' + r.tot : ''}`, w).forEach(l => lines.push([l, F('500', 28), ink, 38])); });
      }
      if (a.notiz) { ctx.font = F('italic 400', 28); wrapLines(ctx, a.notiz, w).forEach(l => lines.push([l, F('italic 400', 28), ink, 38])); }
      const hBlock = Math.max(130, 24 + lines.reduce((s, l) => s + l[3], 0) + 20);
      if (draw) {
        ctx.fillStyle = idx % 2 ? '#ffffff' : '#f6f5f1'; ctx.fillRect(0, y, W, hBlock + 24);
        ctx.fillStyle = green; ctx.fillRect(P, top, 6, hBlock - 24);
        ctx.font = F('700', 40); ctx.fillStyle = ink; ctx.fillText(fromMin(it.start), P + 26, top + 40);
        ctx.font = F('500', 30); ctx.fillStyle = muted; ctx.fillText('– ' + endLbl(it), P + 26, top + 80);
        lines.forEach(([t, f, c, lh], i) => { ctx.font = f; ctx.fillStyle = c; ctx.fillText(t, x, yy); yy += lh; });
        ctx.fillStyle = line; ctx.fillRect(P, y + hBlock + 23, W - 2 * P, 1);
      }
      y += hBlock + 24;
    });
    y += 30;
    text(`Erstellt ${new Date().toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })} · IM-Verwaltung`, P, F('400', 22), muted, y);
    return y + 36;
  };
  cv.width = W; cv.height = run(false); run(true);
  return cv;
}
function machinePlanDialog(mid, d) {
  const m = maschine(mid); if (!m) return;
  d = d || isoDate(App.plan.date);
  const nav = `<div class="weekhead" style="margin-bottom:10px">
      <button type="button" class="btn small" data-act="mpNav" data-d="-1" data-id="${mid}" data-date="${d}">◀</button>
      <input class="input" type="date" value="${d}" data-in="mpDate" data-id="${mid}" style="width:auto;min-height:34px;padding:4px 8px">
      <button type="button" class="btn small" data-act="mpNav" data-d="1" data-id="${mid}" data-date="${d}">▶</button></div>`;
  showImage(`Tagesplan ${m.name}`, drawDayPlan(mid, d), `Tagesplan_${m.name.replace(/[^\wäöüÄÖÜ.-]+/g, '_')}_${d}.png`, `Tagesplan ${m.name} ${fmtDate(d)}`, nav);
}
async function machinePlanOut(kind) {
  const { cv, fname, title } = Dlg.plan || {}; if (!cv) return;
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (kind === 'save') { download(fname, blob); return; }
  if (kind === 'copy') { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Bild kopiert – z.B. in WhatsApp einfügen'); } catch { toast('Kopieren nicht möglich – bitte «Bild speichern»'); } return; }
  const file = new File([blob], fname, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title }); } catch (e) { if (e.name !== 'AbortError') toast('Teilen nicht möglich'); } }
  else download(fname, blob);
}

/* ================= Export / Import ================= */
// v161: alte Applikationskarten der IM-Verwaltung («einstellungen» rx-…, seit v124 ohne Funktion) entfernen – sie stehen weiter in den Sicherungen
function altBereinigen() {
  const L = Store.all('einstellungen').filter(x => /^rx-/.test(x.id));
  if (!L.length) return;
  const now = Date.now();
  L.forEach(x => { const o = Store.data.einstellungen.find(y => y.id === x.id); Object.keys(o).forEach(k => { if (k !== 'id') delete o[k]; }); o.del = true; o.upd = now; });
  Store.save(); Sync.schedule();
}
function csvCell(v) { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
// Rückfrage vor dem Löschen eines Auftrags (v147): zeigt, welcher Auftrag gelöscht wird, und warnt bei erledigten/verrechneten/an IM-Faktura gesendeten
async function auftragLoeschenOk(id) {
  const o = Store.get('auftraege', id); if (!o) return false;
  const st = o.status || 'offen', d = o.erledigtAm || o.datum || o.wunsch || '';
  const z = [[o.nr ? 'Auftrag ' + o.nr : 'Auftrag', kundeName(o.kunde)].join(' · '), [o.arbeit, o.kultur].filter(Boolean).join(', '), aFeld(o), d ? fmtDate(d, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '', 'Status: ' + (STATUS[st] || st)].filter(Boolean);
  const w = [];
  if (st === 'erledigt') w.push('⚠ Der Auftrag ist erledigt und noch nicht verrechnet.');
  if (st === 'verrechnet') w.push('⚠ Der Auftrag ist schon verrechnet.');
  if (o.fakt) w.push('⚠ Er wurde an IM-Faktura gesendet (' + fmtDate(String(o.fakt.am || '').slice(0, 10), { day: '2-digit', month: '2-digit', year: 'numeric' }) + ') – die Rechnung dort bleibt bestehen.');
  return frage('Diesen Auftrag wirklich löschen?\n\n' + z.join('\n') + (w.length ? '\n\n' + w.join('\n') : '') + '\n\nDas Löschen gilt auf allen Geräten.');
}
