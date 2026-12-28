/* IM-Rindermast – Auswertung der Rindviehmast aus den Mails von Anicom (Zukauf, Schlachtung) und Granovit (Wägungen).
   Eigenständige Web-App (ohne Fremdbibliotheken). Daten lokal im Browser + Abgleich mit Dropbox (/mast.json).
   PDF/Mail lesen: pdf-lesen.js, Belege erkennen: belege.js, Berechnungen: auswertung.js, Schlachtplan: plan.js, Schlachtliste: liste.js, Schätzgewichte: schaetzen.js, gemeinsamer Code: ../gemeinsam/im-basis.js */
'use strict';

const APP_VERSION = '1.6', APP_STAND = '28.12.2026';
const CFG = Object.assign({ appKey: '', dataPath: '/mast.json' }, window.APP_CONFIG || {});
const COLL = ['belege', 'waegungen', 'tiere', 'gruppen', 'einstellungen'];

/* ================= Hilfsfunktionen ================= */
const pad = n => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const fmtN = (n, k = 0) => n == null || isNaN(n) ? '' : Number(n).toLocaleString('de-CH', { minimumFractionDigits: k, maximumFractionDigits: k });
const chf = n => fmtN(n, 2);
const num = v => { const s = String(v ?? '').replace(/['’\s]/g, '').replace(',', '.'); return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? +s : null; };
const lsJson = (key, val) => { if (val === undefined) { try { return JSON.parse(ls(key) || 'null'); } catch { return null; } } ls(key, val === null ? null : JSON.stringify(val)); };
const kwText = d => { if (!d) return ''; const t = new Date(tagPlus(montag(d), 3) + 'T12:00:00Z'), j = t.getUTCFullYear(); return 'KW ' + (1 + Math.round((t - Date.parse(montag(`${j}-01-04`) + 'T12:00:00Z') - 3 * 864e5) / 6048e5)); };

/* ================= Datenhaltung (wie IM-Teile) ================= */
const Store = {
  data: null, _t: null,
  load() {
    this.data = lsJson('rm_data'); this._t = null;
    if (!this.data || typeof this.data !== 'object') this.data = { v: 1 };
    COLL.forEach(c => { if (!Array.isArray(this.data[c])) this.data[c] = []; });
  },
  save() { this._t = null; ls('rm_data', JSON.stringify(this.data)); },
  all(c) { return this.data[c].filter(x => !x.del); },
  get(c, id) { return id ? this.data[c].find(x => x.id === id && !x.del) : null; },
  putMany(c, list, { silent } = {}) {
    const now = Date.now();
    list.forEach(obj => { obj.upd = now; const i = this.data[c].findIndex(x => x.id === obj.id); if (i >= 0) this.data[c][i] = obj; else this.data[c].push(obj); });
    this.save(); Sync.schedule(); if (!silent) App.render();
  },
  put(c, obj, o) { this.putMany(c, [obj], o); return obj; },
  remove(c, id) { this.put(c, { id, del: true }); },
  cfg() { return Object.assign({ inkl: false, kostenTag: 0, kostenTier: 0, sgMax: 320, sgZiel: 310, tzwMin: 1100 }, this.get('einstellungen', 'cfg') || {}); },
  setCfg(patch) { return this.put('einstellungen', Object.assign({ id: 'cfg' }, this.get('einstellungen', 'cfg') || {}, patch), { silent: true }); },
  tiere() { return this._t || (this._t = tiereBauen(this.data, this.cfg(), todayIso())); } // berechnet, bis sich Daten ändern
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
  pre: 'rm', datei: '/mast.json',
  nachAbmelden: () => { ls('rm_tok', null); Sync.setState('login'); App.render(); } // rm_tok steht nicht in IM_TOK_KEYS (im-basis.js) → hier selbst entfernen
});
const Sync = imSync({
  pre: 'rm', Auth, Drive,
  daten: () => Store.data,
  uebernehmen(merged, changed) { Store.data = merged; Store.save(); if (changed && !App.busy()) App.render(); }
});

/* ================= Mails und PDF übernehmen ================= */
const inhaltGleich = (a, b) => { const o = x => JSON.stringify({ ...x, upd: 0, hinwOk: 0 }, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(e => e[1] !== undefined).sort((p, q) => p[0] < q[0] ? -1 : 1)) : v); return o(a) === o(b); };
async function einlesen(dateien) {
  const L = [], err = [], ohne = [];
  App.laedt = true; toast(`${dateien.length} ${dateien.length === 1 ? 'Datei wird' : 'Dateien werden'} gelesen …`);
  for (const f of dateien) {
    try {
      const P = mailBeilagen(new Uint8Array(await f.arrayBuffer()), f.name); let n = 0;
      for (const p of P) { const b = belegLesen(await pdfZeilen(p.bytes)); if (b) { L.push(b); n++; } }
      if (!n) ohne.push(f.name);
    } catch (e) { err.push(`${f.name}: ${e.message}`); }
  }
  App.laedt = false;
  const r = belegeOrdnen(L, { belege: Store.all('belege'), waegungen: Store.all('waegungen') }), neu = { belege: [], waegungen: [] }; let gleichN = 0, ers = 0;
  for (const c of ['belege', 'waegungen']) for (const x of r[c]) {
    const a = Store.get(c, x.id);
    if (a && c === 'belege' && a.befunde && !x.befunde) Object.assign(x, { befunde: a.befunde, alter: a.alter }); // Beilage des Schlachthofs behalten, wenn nur die Abrechnung nochmals kommt
    if (a && inhaltGleich(a, x)) { gleichN++; continue; }
    if (a) { ers++; if (a.hinwOk) x.hinwOk = true; } neu[c].push(x);
  }
  for (const c of ['belege', 'waegungen']) if (neu[c].length) Store.putMany(c, neu[c], { silent: true });
  App.render();
  const hw = [...neu.belege, ...neu.waegungen].filter(x => !x.hinwOk).flatMap(x => x.hinw.map(h => `${belegTitel(x)}: ${h}`)).concat(r.hinw), nn = neu.belege.length + neu.waegungen.length;
  const T = [nn ? `${neu.belege.length} Abrechnungen/Rechnungen und ${neu.waegungen.length} Wägungen übernommen${ers ? ` (davon ${ers} ergänzt)` : ''}.` : '', gleichN ? `${gleichN} schon vorhanden, nicht nochmals übernommen.` : '', ohne.length ? 'Kein bekannter Beleg gefunden in:\n' + ohne.join('\n') : '', err.length ? 'Nicht gelesen:\n' + err.join('\n') : '', hw.length ? 'Bitte prüfen:\n' + hw.join('\n') : ''].filter(Boolean).join('\n\n');
  if (ohne.length || err.length || hw.length) await meldung(T); else if (T) toast(T);
}
const ART = { kauf: 'Zukauf', schlacht: 'Schlachtung', gutschrift: 'Rückvergütung' };
const belegTitel = b => b.id.startsWith('W-') ? `Wägung ${fmtDate(b.datum)}` : `${ART[b.art]} ${b.nr}`;

/* ================= Diagramme (SVG, eine Reihe, Farbe = Akzent) ================= */
function achse(max, min = 0) { // runde Teilstriche
  const d = (max - min) / 4 || 1, p = 10 ** Math.floor(Math.log10(d)), s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= d), a = Math.floor(min / s) * s, T = []; for (let v = a; v < max + s * 0.999; v += s) T.push(v); return T;
}
function saeulen(D, { fmt = fmtN, titel = '', h = 210 } = {}) { // D: [{ l, v, tip }]
  if (!D.length) return '<p class="empty">Noch keine Daten.</p>';
  const B = 620, l = 44, u = h - 26, T = achse(Math.max(...D.map(d => d.v))), m = T[T.length - 1], y = v => u - (u - 18) * v / m, sl = (B - l - 6) / D.length, b = Math.min(24, sl - 4), jede = Math.ceil(D.length * 62 / (B - l));
  return `<svg class="dia" viewBox="0 0 ${B} ${h}" role="img" aria-label="${esc(titel)}">${T.map(t => `<line class="gl" x1="${l}" x2="${B}" y1="${y(t)}" y2="${y(t)}"/><text x="${l - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('')}
    ${D.map((d, i) => { const x = l + sl * i + (sl - b) / 2, t = y(d.v), r = Math.min(4, u - t); return `<rect class="hit" x="${l + sl * i}" y="0" width="${sl}" height="${u}" data-tip="${esc(d.tip || d.l + '\n' + fmt(d.v))}"/>${d.v ? `<path class="bar" pointer-events="none" d="M${x} ${u}V${t + r}q0 ${-r} ${r} ${-r}h${b - 2 * r}q${r} 0 ${r} ${r}V${u}z"/><text class="w" x="${x + b / 2}" y="${t - 5}" text-anchor="middle" pointer-events="none">${fmt(d.v)}</text>` : ''}${i % jede ? '' : `<text x="${x + b / 2}" y="${h - 8}" text-anchor="middle">${esc(d.l)}</text>`}`; }).join('')}</svg>`;
}
function linie(P, { fmt = fmtN, titel = '', h = 210, ref = null } = {}) { // P: [{ d (Datum), v, tip }]
  if (P.length < 2) return '<p class="empty">Für eine Kurve braucht es mindestens zwei Wägungen.</p>';
  const B = 620, l = 44, re = B - 16, u = h - 26, W = P.map(p => p.v).concat(ref ? [ref.v] : []), mn = Math.min(...W), mx = Math.max(...W), T = achse(mx, Math.max(0, mn - (mx - mn) * 0.15)), a = T[0], e = T[T.length - 1], ganz = tageZw(P[0].d, P[P.length - 1].d) || 1;
  const x = d => l + 14 + (re - l - 30) * tageZw(P[0].d, d) / ganz, y = v => u - (u - 16) * (v - a) / (e - a), L = P[P.length - 1]; let frei = -99;
  return `<svg class="dia" viewBox="0 0 ${B} ${h}" role="img" aria-label="${esc(titel)}">${T.map(t => `<line class="gl" x1="${l}" x2="${B}" y1="${y(t)}" y2="${y(t)}"/><text x="${l - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('')}
    ${ref ? `<line class="ref" x1="${l}" x2="${B}" y1="${y(ref.v)}" y2="${y(ref.v)}"/><text x="${l + 6}" y="${y(ref.v) - 5}">${esc(ref.t)}</text>` : ''}
    <path class="li" d="M${P.map(p => `${x(p.d).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L')}"/>
    ${P.map(p => { const px = x(p.d), da = px - frei > 62; if (da) frei = px; return `<circle class="pt${p.sch ? ' sch' : ''}" cx="${px}" cy="${y(p.v)}" r="5"/>${da ? `<text x="${px}" y="${h - 8}" text-anchor="middle">${p.d.slice(8)}.${p.d.slice(5, 7)}.${p.d.slice(2, 4)}</text>` : ''}<circle class="hit" cx="${px}" cy="${y(p.v)}" r="14" data-tip="${esc(p.tip || fmtDate(p.d) + '\n' + fmt(p.v))}"/>`; }).join('')}
    <text class="w" x="${x(L.d)}" y="${y(L.v) - 10}" text-anchor="middle">${fmt(L.v)}</text></svg>`;
}

/* ================= App ================= */
const App = {
  view: 'uebersicht', f: { q: '', jahr: '', nach: 'durchgang', gruppe: '' }, sort: {}, laedt: false,
  busy() { return $('#dlg').open || this.laedt || !!planZug?.bild; },
  init() { const ui = lsJson('rm_ui') || {}; this.view = ui.view || 'uebersicht'; Object.assign(this.f, ui.f || {}, { q: '' }); this.sort = ui.sort || {}; },
  saveUi() { lsJson('rm_ui', { view: this.view, f: this.f, sort: this.sort }); },
  go(v) { this.view = v; this.saveUi(); this.render(); $('#content').scrollTop = 0; },
  render() {
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === this.view)); $('#tip').hidden = true;
    const V = { uebersicht: viewUebersicht, stall: viewStall, plan: viewPlan, auswertung: viewAuswertung, belege: viewBelege, mehr: viewMehr }[this.view] || viewUebersicht;
    const sc = $('#content').scrollTop, D = [...$$('#content .dscroll')].map(d => [d.scrollTop, d.scrollLeft]), { tb, html } = V();
    $('#toolbar').innerHTML = tb; $('#content').innerHTML = html; $('#content').scrollTop = sc; [...$$('#content .dscroll')].forEach((d, i) => { if (D[i]) [d.scrollTop, d.scrollLeft] = D[i]; });
  }
};
const chip = (t, c = '') => `<span class="chip ${c}">${esc(t)}</span>`;
const kpi = (l, v, s = '') => `<div class="kpi"><span>${esc(l)}</span><b>${v || '–'}</b><small>${esc(s)}</small></div>`;
const omLink = t => `<button class="link" data-act="tier" data-id="${esc(t.om)}">${esc(t.kurz)}</button>`;
// Kleiner Hinweis, solange das Tier noch keine 150 Tage auf dem Betrieb ist; am: geplanter Schlachttag (orange, wenn es auch dann noch zu früh ist)
const jungHinweis = (t, am) => t.voll ? `<div class="nr jung${am && am < t.voll ? ' frueh' : ''}" data-tip="${esc(`Seit ${fmtN(t.tage)} Tagen auf dem Betrieb, ${MIN_TAGE} Tage am ${fmtDate(t.voll)}`)}">${MIN_TAGE} T. ab ${fmtDate(t.voll).replace(/20(..)$/, '$1')}</div>` : '';
const mwstText = () => Store.cfg().inkl ? 'inkl. MWST' : 'exkl. MWST';
const mwstKnopf = () => `<span class="seg"><button class="${Store.cfg().inkl ? '' : 'on'}" data-act="mwst" data-v="">exkl. MWST</button><button class="${Store.cfg().inkl ? 'on' : ''}" data-act="mwst" data-v="1">inkl. MWST</button></span>`;
const margeName = () => Store.cfg().kostenTag || Store.cfg().kostenTier ? 'Marge nach Kosten' : 'Marge vor Futter';
const leerText = 'Noch keine Daten. Unter Belege die Mails von Anicom und Granovit hineinziehen.';
// Tabelle mit sortierbaren Spalten: S = [{ k, l (Titel), f (Wert), h (Anzeige), c (Klasse), s (Fusszeile) }]
function tabelle(id, S, L, { zeile = () => '', fuss = false } = {}) {
  const so = App.sort[id] || {}, sp = S.find(s => s.k === so.k), M = sp ? [...L].sort((a, b) => { const x = sp.f(a), y = sp.f(b); if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'de', { numeric: true })) * (so.r ? -1 : 1); }) : L;
  return `<div class="dscroll"><table class="dtab"><thead><tr>${S.map(s => `<th class="sort ${s.c || ''} ${so.k === s.k ? 'on' : ''}" data-act="sort" data-t="${id}" data-k="${s.k}" ${s.tip ? `data-tip="${esc(s.tip)}"` : ''}>${esc(s.l)}${so.k === s.k ? (so.r ? ' ▼' : ' ▲') : ''}</th>`).join('')}</tr></thead>
    <tbody>${M.map(t => `<tr ${zeile(t)}>${S.map(s => `<td class="${s.c || ''}">${s.h ? s.h(t) : esc(s.f(t) ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>${fuss ? `<tfoot><tr>${S.map(s => `<td class="${s.c || ''}">${s.s ?? ''}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
}

/* ---------- Übersicht ---------- */
const jahre = () => [...new Set(Store.tiere().filter(t => t.schl).map(t => t.schl.d.slice(0, 4)))].sort().reverse();
const imJahr = t => !App.f.jahr || t.schl?.d.startsWith(App.f.jahr);
const jahrWahl = () => { const J = jahre(); if (App.f.jahr && !J.includes(App.f.jahr)) App.f.jahr = ''; return J.length > 1 ? `<select class="input" data-in="jahr" aria-label="Jahr" style="width:auto">${[['', 'Alle Jahre'], ...J.map(j => [j, j])].map(([v, l]) => `<option value="${v}" ${App.f.jahr === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''; };
function hinweise() {
  const P = plan(), T = P.T, c = Store.cfg(), H = [], heute = todayIso(), li = L => L.map(omLink).join(', ');
  const offen = T.filter(t => t.status === 'offen'), kauf = T.filter(t => t.schl && t.kauf?.betrag == null), lang = T.filter(t => t.status === 'stall' && t.tzwL && t.tzwL < c.tzwMin), w = Store.all('waegungen').map(x => x.datum).sort().pop();
  const geplant = t => { const g = P.wo.get(t.om); return g && g.kw >= montag(heute); }, naechste = planOffen(P).filter(g => g.kw <= tagPlus(heute, 14) && g.T.some(t => t.status === 'stall'));
  const jetzt = T.filter(t => t.p300 && t.p300 <= tagPlus(heute, 14) && !geplant(t)), spaet = jetzt.filter(t => t.p320 && t.p320 <= heute), oW = T.filter(t => t.status === 'stall' && t.l && !t.tzwL && t.l.kg >= 440);
  naechste.forEach(g => H.push([g.kw < montag(heute) ? 'warn' : gStatus(g)[1], 'Gruppe ' + kwText(g.kw), `${g.kw < montag(heute) ? 'Woche vorbei, noch im Stall' : 'Zur Schlachtung geplant ' + kwSpanne(g.kw)}, ${gStatus(g) === GSTATUS.fehlt ? 'Status fehlt' : gStatus(g)[0]}: ${li(g.T.filter(t => t.status === 'stall'))}`]));
  if (spaet.length) H.push(['warn', 'Überfällig', `320 kg Schlachtgewicht laut Prognose schon erreicht: ${li(spaet)}`]);
  if (jetzt.length > spaet.length) H.push(['ok', 'Anmelden', `In den nächsten 14 Tagen bei 300 kg Schlachtgewicht: ${li(jetzt.filter(t => !spaet.includes(t)))}`]);
  if (oW.length) H.push(['info', 'Schwer', `Erst einmal gewogen, aber schon über 440 kg, darum ohne verlässliche Prognose: ${li(oW)}`]);
  if (lang.length) H.push(['warn', 'Zunahme', `Unter ${fmtN(c.tzwMin)} g pro Tag seit der letzten Wägung: ${li(lang)}`]);
  if (offen.length) H.push(['bad', 'Verbleib offen', `Bei der Wägung vom ${fmtDate(w)} nicht mehr dabei und ohne Abrechnung: ${li(offen)}. Mail nachreichen, Abgang beim Tier eintragen oder, falls noch im Stall, <button type="button" class="link" data-act="schaetzen" data-d="${w}">Gewicht schätzen</button>.`]);
  if (kauf.length) H.push(['info', 'Einkauf fehlt', `${kauf.length} geschlachtete Tiere ohne Zukaufsrechnung, darum ohne Marge: ${li(kauf)}`]);
  const pr = [...Store.all('belege'), ...Store.all('waegungen')].filter(b => b.hinw?.length && !b.hinwOk); if (pr.length) H.push(['warn', 'Beleg prüfen', pr.map(b => `<button class="link" data-act="beleg" data-id="${esc(b.id)}">${esc(belegTitel(b))}</button>`).join(', ')]);
  return H;
}
function viewUebersicht() {
  const T = Store.tiere(); if (!T.length) return { tb: '<h1>Übersicht</h1>', html: `<p class="empty">${leerText}</p>` };
  const jw = jahrWahl(), G = T.filter(t => t.schl && imJahr(t)), k = kennzahlen(G), S = T.filter(t => t.status === 'stall'), H = hinweise(), W = Store.all('waegungen').sort((a, b) => a.datum.localeCompare(b.datum)), lw = W[W.length - 1];
  const hist = new Map(); W.forEach(w => w.historie.forEach(h => hist.set(h.d, h))); const P = [...hist.values()].filter(h => h.tzw).sort((a, b) => a.d.localeCompare(b.d)).slice(-12);
  const wo = new Map(), ab = montag(todayIso()); S.filter(t => t.p300).forEach(t => { const m = t.p300 < ab ? ab : montag(t.p300); wo.set(m, [...(wo.get(m) || []), t]); });
  const wL = []; if (wo.size) for (let m = ab, e = [...wo.keys()].sort().pop(); m <= e && wL.length < 14; m = tagPlus(m, 7)) { const X = wo.get(m) || []; wL.push({ l: kwText(m), v: X.length, tip: `${kwText(m)}, ab ${fmtDate(m)}\n${X.length} Tiere${X.length ? ': ' + X.map(t => t.kurz).join(', ') : ''}` }); }
  const lief = gruppieren(G, 'lieferung', Store.cfg()).slice(-12);
  return { tb: `<h1>Übersicht</h1>${jw}${mwstKnopf()}`, html: `<div class="kpis">
    ${kpi('Im Stall', S.length, S.length ? `Ø ${fmtN(schnitt(S.map(t => t.kgBis)))} kg, auf heute gerechnet` : '')}
    ${kpi('Geschlachtet', G.length, k.sg ? `Ø ${fmtN(k.sg, 1)} kg Schlachtgewicht` : '')}
    ${kpi('Erlös pro Tier', k.erloes ? chf(k.erloes) : '', k.erlKg ? `${chf(k.erlKg)} pro kg, nach Abzügen` : '')}
    ${kpi(margeName(), k.marge != null ? chf(k.marge) : '', k.nM ? `pro Tier, ${k.nM} Tiere mit Einkauf` : 'Einkauf fehlt')}
    ${kpi('Marge pro Masttag', k.margeTag != null ? chf(k.margeTag) : '', k.nM ? 'pro Tier und Tag' : '')}
    ${kpi('Tageszunahme', lw && hist.get(lw.datum)?.tzw ? fmtN(hist.get(lw.datum).tzw) + ' g' : '', lw ? `Wägung ${fmtDate(lw.datum)}` : '')}</div>
    ${H.length ? `<div class="panel"><h2>Was zu tun ist</h2><ul class="hinw">${H.map(([c, t, x]) => `<li>${chip(t, c)} ${x}</li>`).join('')}</ul></div>` : ''}
    <div class="cols"><div class="panel"><h2>Schlachtreif je Woche (300 kg)</h2>${wL.length ? saeulen(wL, { titel: 'Anzahl Tiere, die 300 kg Schlachtgewicht erreichen, je Woche' }) + `<p>Tiere laut Schlachtprognose Granovit vom ${fmtDate(lw.datum)}. ${S.filter(t => !t.p300).length} weitere Tiere noch ohne Termin.</p>` : '<p class="empty">Keine Schlachtprognose vorhanden.</p>'}</div>
    <div class="panel"><h2>Tageszunahme der Herde (g pro Tag)</h2>${linie(P.map(h => ({ d: h.d, v: h.tzw, tip: `${fmtDate(h.d)}\n${fmtN(h.tzw)} g pro Tag\n${h.nz} von ${h.n} Tieren mit Zunahme` })), { titel: 'Durchschnittliche Tageszunahme je Wägung' })}</div>
    <div class="panel"><h2>Erlös pro kg je Schlachtung (CHF)</h2>${saeulen(lief.filter(g => g.z.erlKg).map(g => ({ l: g.name.slice(0, 6), v: g.z.erlKg, tip: `${g.name}, ${g.T[0].schl.ort || ''}\n${chf(g.z.erlKg)} pro kg, ${g.z.n} Tiere, Ø ${fmtN(g.z.sg, 1)} kg` })), { fmt: chf, titel: 'Erlös pro kg Schlachtgewicht' })}<p>Mit Prämien, nach allen Abzügen, ${mwstText()}.</p></div>
    <div class="panel"><h2>Erlös pro kg nach Schlachtgewicht (CHF)</h2>${saeulen(gruppieren(G.filter(t => t.erlKg), 'gewicht', Store.cfg()).map(g => ({ l: g.name, v: g.z.erlKg, tip: `${g.name}\n${chf(g.z.erlKg)} pro kg, ${g.z.n} Tiere\nØ ${chf(g.z.erloes)} pro Tier` })), { fmt: chf, titel: 'Erlös pro kg nach Gewichtsklasse' })}<p>Zeigt, ob zu leichte oder zu schwere Tiere Geld kosten.</p></div></div>` };
}

/* ---------- Im Stall ---------- */
function fenster(t) {
  if (!t.p300) return istSchaetzung(t) ? 'Gewicht geschätzt' : t.l && !t.tzwL ? 'erst einmal gewogen' : '';
  return `${kwText(t.p300)}${t.p320 && t.p320 !== t.p300 ? ' bis ' + kwText(t.p320) : ''}`;
}
function viewStall() {
  const q = App.f.q.trim().toLowerCase(), alle = Store.tiere().filter(t => t.status === 'stall'), c = Store.cfg(), D = [...new Set(alle.map(t => t.start))].sort();
  if (App.f.gruppe && !D.includes(App.f.gruppe)) App.f.gruppe = '';
  const wo = plan().wo, L = alle.filter(t => (!App.f.gruppe || t.start === App.f.gruppe) && (!q || [t.om, t.rasse, t.bem].join(' ').toLowerCase().includes(q))).sort((a, b) => (b.kgBis || 0) - (a.kgBis || 0)), m = (f, k) => fmtN(schnitt(L.map(f)), k);
  const S = [{ k: 'nr', l: 'Tier', f: t => t.kurz, h: t => `<b>${esc(t.kurz)}</b><div class="nr">${esc(t.om)}</div>${jungHinweis(t)}`, s: `${L.length} Tiere` }, { k: 'gruppe', l: 'Gr.', tip: 'Gruppennummer aus der letzten Wägung, ändern im Lebenslauf des Tiers', f: t => t.gruppe, h: t => esc(t.gruppe) + grWar(t), c: 'c' }, { k: 'rasse', l: 'Rasse', f: t => t.rasse, c: 'hm' }, { k: 'start', l: 'Eingestallt', f: t => t.start, h: t => fmtDate(t.start), c: 'hm' },
    { k: 'alter', l: 'Alter', tip: 'Tage', f: t => t.alter, h: t => fmtN(t.alter), c: 'n hm', s: m(t => t.alter) }, { k: 'tage', l: 'Masttage', f: t => t.tage, h: t => fmtN(t.tage), c: 'n hm', s: m(t => t.tage) },
    { k: 'kg', l: 'Letzte Wägung', f: t => t.l?.kg, h: t => t.l ? `${kgText(t)}<div class="nr">${istSchaetzung(t) ? 'geschätzt ' : ''}${fmtDate(t.l.d)}</div>` : '', c: 'n', s: m(t => t.l?.kg) + ' kg' }, { k: 'heute', l: 'Heute etwa', tip: 'Letzte Wägung plus die letzte Tageszunahme bis heute', f: t => t.kgBis, h: t => t.tzwL ? fmtN(t.kgBis) + ' kg' : '', c: 'n hm', s: m(t => t.kgBis) + ' kg' },
    { k: 'tzwL', l: 'Zunahme zuletzt', tip: 'Gramm pro Tag seit der letzten Wägung', f: t => t.tzwL, h: t => t.tzwL ? (t.tzwL < c.tzwMin ? chip(fmtN(t.tzwL) + ' g', 'warn') : fmtN(t.tzwL) + ' g') : '', c: 'n', s: m(t => t.tzwL) + ' g' }, { k: 'tzw', l: 'Zunahme ganz', tip: 'Gramm pro Tag seit der ersten Wägung', f: t => t.tzw, h: t => t.tzw ? fmtN(t.tzw) + ' g' : '', c: 'n hm', s: m(t => t.tzw) + ' g' },
    { k: 'tax', l: 'Taxierung', f: t => t.l?.tax, c: 'hm' }, { k: 'prog', l: '300 bis 320 kg SG', tip: 'Schlachtprognose Granovit', f: t => t.p300 || '', h: t => t.p300 && t.p300 <= tagPlus(todayIso(), 14) ? chip(fenster(t), t.p320 && t.p320 <= todayIso() ? 'warn' : 'ok') : esc(fenster(t)) },
    { k: 'plan', l: 'Geplant', tip: 'Kalenderwoche der Schlachtgruppe', f: t => wo.get(t.om)?.kw || '', h: t => { const g = wo.get(t.om); return g ? `${kwText(g.kw)}<div class="nr">${gStatus(g) === GSTATUS.fehlt ? 'Status fehlt' : gStatus(g)[0]}</div>` : ''; }, c: 'hm' },
    { k: 'kauf', l: 'Einkauf ' + mwstText(), f: t => t.kauf?.betrag, h: t => chf(t.kauf?.betrag), c: 'n hm', s: chf(L.reduce((s, t) => s + (t.kauf?.betrag || 0), 0)) }];
  return { tb: `<h1>Im Stall</h1>${Store.tiere().length ? '<button type="button" class="btn" data-act="schaetzen">Gewichte schätzen</button>' : ''}`, html: alle.length ? `<div class="filters"><select class="input" data-in="gruppe" aria-label="Durchgang"><option value="">Alle Durchgänge</option>${D.map(d => `<option value="${d}" ${App.f.gruppe === d ? 'selected' : ''}>Eingestallt ${fmtDate(d) || 'unbekannt'} (${alle.filter(t => t.start === d).length})</option>`).join('')}</select><input class="input search" type="search" placeholder="Ohrmarke oder Rasse suchen" data-in="q" value="${esc(App.f.q)}"></div>
    ${tabelle('stall', S, L, { fuss: true, zeile: t => `class="click" data-act="tier" data-id="${esc(t.om)}"` })}` : `<p class="empty">${leerText}</p>` };
}

/* ---------- Auswertung ---------- */
function viewAuswertung() {
  const f = App.f, jw = jahrWahl(), T = Store.tiere(), G = T.filter(t => t.schl && imJahr(t)), c = Store.cfg(), tb = `<h1>Auswertung</h1>${jw}${mwstKnopf()}<button class="btn" data-act="excel">⬇ Excel</button>`;
  if (!T.length) return { tb: '<h1>Auswertung</h1>', html: `<p class="empty">${leerText}</p>` };
  const seg = `<div class="filters"><span class="seg">${[...Object.entries(NACH).map(([k, v]) => [k, v[0]]), ['tiere', 'Einzelne Tiere']].map(([k, l]) => `<button class="${f.nach === k ? 'on' : ''}" data-act="nach" data-v="${k}">${esc(l)}</button>`).join('')}</span></div>`;
  const k = kennzahlen(G), mT = `${margeName()}: Erlös minus Einkauf${c.kostenTag || c.kostenTier ? ' minus Kosten unter Mehr' : ''}, nur Tiere mit bekanntem Einkauf`;
  const fussnote = `<p class="erkl" style="margin-top:12px">Alle Werte sind Durchschnitte pro Tier, ausser den Anzahlen und Marge total. Beträge ${mwstText()}. Erlös = Preis × Schlachtgewicht plus Prämien minus alle Abzüge. ${esc(mT)}. Nettozunahme = Schlachtgewicht geteilt durch Lebenstage. Ausbeute = Schlachtgewicht im Verhältnis zum geschätzten Lebendgewicht am Schlachttag.</p>`;
  if (f.nach === 'tiere') {
    const q = f.q.trim().toLowerCase(), L = G.filter(t => !q || [t.om, t.rasse, t.schl.ort, t.schl.tax].join(' ').toLowerCase().includes(q)).sort((a, b) => b.schl.d.localeCompare(a.schl.d) || a.om.localeCompare(b.om)), z = kennzahlen(L);
    const S = [{ k: 'nr', l: 'Tier', f: t => t.kurz, h: t => `<b>${esc(t.kurz)}</b><div class="nr">${esc(t.om)}</div>`, s: `Ø ${L.length} Tiere` }, { k: 'd', l: 'Geschlachtet', f: t => t.schl.d, h: t => `${fmtDate(t.schl.d)}<div class="nr">${esc(t.schl.ort.split(' ')[0])}</div>` }, { k: 'rasse', l: 'Rasse', f: t => t.rasse, c: 'hm' }, { k: 'tax', l: 'CH-TAX', f: t => t.schl.tax },
      { k: 'sg', l: 'Schlachtgew.', f: t => t.schl.sg, h: t => t.schl.sg > c.sgMax ? chip(fmtN(t.schl.sg, 1), 'warn') : fmtN(t.schl.sg, 1), c: 'n', s: fmtN(z.sg, 1) }, { k: 'alter', l: 'Alter', f: t => t.alter, h: t => fmtN(t.alter), c: 'n hm', s: fmtN(z.alter) }, { k: 'tage', l: 'Masttage', f: t => t.tage, h: t => fmtN(t.tage), c: 'n hm', s: fmtN(z.tage) }, { k: 'tzw', l: 'Zunahme g', f: t => t.tzw, h: t => fmtN(t.tzw), c: 'n hm', s: fmtN(z.tzw) }, { k: 'nz', l: 'Nettozun. g', f: t => t.nettoZ, h: t => fmtN(t.nettoZ), c: 'n hm', s: fmtN(z.nettoZ) },
      { k: 'pr', l: 'Preis/kg', tip: 'Grundpreis laut Abrechnung, ohne Prämie, inkl. MWST', f: t => t.schl.preis, h: t => chf(t.schl.preis), c: 'n hm', s: chf(z.preis) }, { k: 'ab', l: 'Abzüge', f: t => t.schl.abzug, h: t => `${chf(t.schl.abzug)}${t.schl.befund.length ? `<div class="nr">${esc(t.schl.befund.map(b => b.t).join(', '))}</div>` : ''}`, c: 'n hm', s: chf(z.abzug) }, { k: 'erl', l: 'Erlös', f: t => t.schl.erloes, h: t => chf(t.schl.erloes), c: 'n', s: chf(z.erloes) }, { k: 'kauf', l: 'Einkauf', f: t => t.kauf?.betrag, h: t => chf(t.kauf?.betrag), c: 'n hm', s: chf(z.kauf) }, { k: 'marge', l: 'Marge', tip: mT, f: t => t.marge, h: t => chf(t.marge), c: 'n', s: chf(z.marge) }];
    return { tb, html: `${seg}<div class="filters"><input class="input search" type="search" placeholder="Ohrmarke, Rasse, Schlachthof, Taxierung suchen" data-in="q" value="${esc(f.q)}"></div>${tabelle('tiere', S, L, { fuss: true, zeile: t => `class="click" data-act="tier" data-id="${esc(t.om)}"` })}${fussnote}` };
  }
  const dg = f.nach === 'durchgang', R = gruppieren(dg ? T.filter(t => t.start && (!f.jahr || imJahr(t))) : G, f.nach, c), summe = dg ? R.reduce((s, r) => s + r.z.margeSum, 0) : k.margeSum;
  const N = (kx, l, d, tip, cl = '') => ({ k: kx, l, tip, f: r => r.z[kx], h: r => fmtN(r.z[kx], d), c: 'n ' + cl, s: fmtN(k[kx], d) });
  const S = [{ k: 'name', l: NACH[f.nach][0], f: r => r.k, h: r => `<b>${esc(r.name)}</b>`, s: 'Alle' }, ...(dg ? [{ k: 'ein', l: 'Eingest.', tip: 'Eingestallte Tiere, soweit aus den eingelesenen Belegen bekannt', f: r => r.ein, c: 'n', s: PS(R.map(r => r.ein)) }, { k: 'stall', l: 'Im Stall', f: r => r.stall || null, c: 'n', s: PS(R.map(r => r.stall)) }, { k: 'weg', l: 'Abg./offen', tip: 'Rückvergütet, verendet oder Verbleib offen', f: r => r.abg + r.offen || null, c: 'n hm', s: PS(R.map(r => r.abg + r.offen)) }] : []), { k: 'n', l: 'Geschl.', tip: 'Geschlachtete Tiere', f: r => r.z.n || null, c: 'n', s: G.length },
    N('sg', 'SG kg', 1, 'Schlachtgewicht'), N('tage', 'Masttage', 0, '', 'hm'), N('alter', 'Alter', 0, 'Tage', 'hm'), N('tzw', 'Zunahme g', 0, 'Gramm pro Tag, erste bis letzte Wägung', 'hm'), N('nettoZ', 'Nettozun. g', 0, 'Schlachtgewicht geteilt durch Lebenstage', 'hm'), N('ausb', 'Ausbeute %', 1, 'Geschätzt: Schlachtgewicht zu Lebendgewicht', 'hm'), N('preis', 'Preis/kg', 2, 'Grundpreis laut Abrechnung, ohne Prämie, inkl. MWST', 'hm'), N('erlKg', 'Erlös/kg', 2), N('erloes', 'Erlös', 2, 'Pro Tier, mit Prämien und nach Abzügen'), { ...N('marge', 'Marge', 2, 'Pro Tier. ' + mT), h: r => r.z.nM ? `${chf(r.z.marge)}${r.z.nM < r.z.n ? `<div class="nr">${r.z.nM} von ${r.z.n}</div>` : ''}` : '' }, N('margeTag', 'Marge/Tag', 2, 'Pro Tier und Masttag', 'hm'), { k: 'margeSum', l: 'Marge total', tip: 'Summe aller Tiere mit bekanntem Einkauf, inkl. Abgänge', f: r => r.z.nA ? r.z.margeSum : null, h: r => r.z.nA ? chf(r.z.margeSum) : '', c: 'n hm', s: chf(summe) }];
  const D = R.filter(r => r.z.erloes != null), MD = R.filter(r => r.z.marge != null), kz = s => f.nach === 'durchgang' || f.nach === 'lieferung' ? s.slice(0, 6) + s.slice(8) : s.split(' ').slice(0, f.nach === 'ort' ? 1 : 9).join(' ');
  return { tb, html: `${seg}${tabelle('grp-' + f.nach, S, R, { fuss: true })}${fussnote}<div class="cols"><div class="panel"><h2>Erlös pro kg (CHF)</h2>${saeulen(D.map(r => ({ l: kz(r.name), v: r.z.erlKg, tip: `${r.name}\n${chf(r.z.erlKg)} pro kg\n${r.z.n} Tiere` })), { fmt: chf, titel: 'Erlös pro kg' })}</div><div class="panel"><h2>${margeName()} pro Tier (CHF)</h2>${MD.length ? saeulen(MD.map(r => ({ l: kz(r.name), v: Math.max(0, r.z.marge), tip: `${r.name}\n${chf(r.z.marge)} pro Tier\n${r.z.nM} Tiere mit Einkauf` })), { titel: 'Marge pro Tier' }) : '<p class="empty">Kein Tier mit bekanntem Einkauf.</p>'}</div></div>` };
}

/* ---------- Belege ---------- */
function viewBelege() {
  const L = [...Store.all('belege').map(b => ({ b, d: b.lief, art: ART[b.art], n: b.tiere.length, tot: b.total })), ...Store.all('waegungen').map(b => ({ b, d: b.datum, art: 'Wägung', n: b.tiere.length }))].sort((x, y) => y.d.localeCompare(x.d));
  const S = [{ k: 'd', l: 'Datum', f: x => x.d, h: x => fmtDate(x.d) }, { k: 'art', l: 'Beleg', f: x => x.art, h: x => chip(x.art, { Zukauf: 'info', Schlachtung: 'ok' }[x.art] || '') + (x.b.hinw?.length && !x.b.hinwOk ? ' ' + chip('prüfen', 'warn') : '') }, { k: 'nr', l: 'Nr.', f: x => x.b.nr || '' }, { k: 'ort', l: 'Schlachthof', f: x => x.b.ort || '', c: 'hm' }, { k: 'n', l: 'Tiere', f: x => x.n, c: 'n' }, { k: 'tot', l: 'Total inkl. MWST', f: x => x.tot, h: x => chf(x.tot), c: 'n' }];
  return { tb: '<h1>Belege</h1><label class="btn primary">✉ Mails oder PDF wählen…<input type="file" multiple accept=".msg,.eml,.pdf" data-in="mails" hidden></label>', html: `<div class="ablage" id="ablage">Mails von Anicom und Granovit hierher ziehen (.msg, .eml oder die PDF)</div>
    ${L.length ? tabelle('belege', S, L, { zeile: x => `class="click" data-act="beleg" data-id="${esc(x.b.id)}"` }) : '<p class="empty">Noch keine Belege.</p>'}` };
}
function belegDlg(id) {
  const b = Store.get('belege', id) || Store.get('waegungen', id); if (!b) return; const w = id.startsWith('W-'), T = new Map(Store.tiere().map(t => [t.om, t])), l = x => omLink(T.get(x.om) || { om: x.om, kurz: x.om });
  const Z = w ? ['Tier', 'Rasse', 'Gruppe', 'Gewicht kg', 'Zunahme g', 'Taxierung', 'Bemerkung'] : b.art === 'schlacht' ? ['Tier', 'CH-TAX', 'kg', 'Preis', 'Betrag', 'Prämie', 'Beanstandung'] : ['Tier', 'kg', 'Preis', 'Betrag'], re = w ? [2, 3, 4] : b.art === 'schlacht' ? [2, 3, 4, 5] : [1, 2, 3];
  const zeile = x => w ? [l(x), esc(x.rasse), esc(x.gruppe), fmtN(x.kg), fmtN(x.tzw), esc(x.tax || ''), esc(x.bem || '')] : b.art === 'schlacht' ? [l(x), esc(x.tax || ''), fmtN(x.kg, 1), chf(x.preis), chf(x.betrag), chf(x.praemie), esc((b.befunde?.[x.om] || []).map(y => y.t).join(', '))] : [l(x), b.art === 'gutschrift' ? '' : fmtN(x.kg, 1), b.art === 'gutschrift' ? '' : chf(x.preis), chf(x.betrag)];
  const tr = (c, k = 'td') => `<tr>${c.map((x, i) => `<${k} class="${re.includes(i) ? 'n' : ''}">${x}</${k}>`).join('')}</tr>`;
  openDlg(belegTitel(b), `${b.hinw?.length ? `<div class="box ${b.hinwOk ? '' : 'warn'}">${b.hinw.map(esc).join('<br>')} ${b.hinwOk ? '(geprüft)' : `<button type="button" class="btn small" data-act="hinwOk" data-id="${esc(id)}">Geprüft</button>`}</div>` : ''}
    <p class="muted">${w ? `${b.tiere.length} Tiere` : `Lieferung ${fmtDate(b.lief)}, ${ART[b.art]} vom ${fmtDate(b.datum)}${b.ort ? ', ' + esc(b.ort) : ''}. Beträge inkl. MWST wie auf dem Beleg.`}</p>
    <div class="tw"><table class="dtab"><thead>${tr(Z, 'th')}</thead><tbody>${b.tiere.map(x => tr(zeile(x))).join('')}</tbody></table></div>
    ${b.posten?.length ? `<h3 style="margin-top:14px">Abzüge und Zuschläge</h3><div class="tw"><table class="dtab"><tbody>${b.posten.map(p => `<tr><td class="n">${fmtN(p.n)}</td><td>${esc(p.t)}</td><td class="n">${chf(p.ansatz)}</td><td class="n">${chf(p.betrag)}</td></tr>`).join('')}</tbody></table></div>` : ''}${w ? '' : `<p><b>Total CHF ${chf(b.total)}</b></p>`}`,
    `<button type="button" class="btn danger" data-act="belegDel" data-id="${esc(id)}">Löschen</button><span class="spacer"></span>${w ? `<button type="button" class="btn" data-act="schaetzen" data-d="${b.datum}">Nicht gewogene schätzen</button>` : ''}<button type="button" class="btn" data-act="dlgClose">Schliessen</button>`, { wide: true });
}

/* ---------- Einzelnes Tier ---------- */
function openDlg(title, body, foot, { wide = false, onSubmit = null } = {}) {
  const d = $('#dlg'); d.classList.toggle('wide', wide);
  $('#dlgForm').innerHTML = `<div class="dh"><h2>${esc(title)}</h2><button type="button" class="x" data-act="dlgClose" aria-label="Schliessen">×</button></div><div class="db">${body}</div><div class="df">${foot}</div>`;
  $('#dlgForm').onsubmit = async ev => { ev.preventDefault(); if (!onSubmit || await onSubmit(new FormData($('#dlgForm'))) !== false) closeDlg(); };
  if (!d.open) d.showModal();
}
function closeDlg() { const d = $('#dlg'); if (d.open) d.close(); App.render(); }
const STATUS = { stall: ['im Stall', 'ok'], geschlachtet: ['geschlachtet', 'done'], abgang: ['Abgang', 'bad'], offen: ['Verbleib offen', 'bad'] };
function tierDlg(om) {
  const P0 = plan(), t = P0.T.find(x => x.om === om); if (!t) return; const h = t.hand || {}, s = t.schl, c = Store.cfg(), beleg = x => x?.bid ? `<button type="button" class="link" data-act="beleg" data-id="${esc(x.bid)}">${esc(x.nr)}</button>` : x?.hand ? 'von Hand' : '';
  const dl = L => `<dl>${L.filter(x => x && x[1] !== '' && x[1] != null).map(([a, b, k]) => `<dt class="${k || ''}">${esc(a)}</dt><dd class="${k || ''}">${b}</dd>`).join('')}</dl>`;
  const P = t.W.map(w => ({ d: w.d, v: w.kg, sch: w.sch, tip: `${fmtDate(w.d)}\n${fmtN(w.kg)} kg${w.sch ? ' (geschätzt)' : ''}${w.tzw ? `\n${fmtN(w.tzw)} g pro Tag` : ''}` }));
  const kf = !t.kauf || t.kauf.hand, af = !(s && !s.hand) && !(t.abg && !t.abg.hand), I = (n, l, v, x = '') => `<label class="fld"><span>${l}</span><input class="input" name="${n}" value="${esc(v ?? '')}" ${x}></label>`, Z = 'inputmode="decimal"';
  openDlg(`Tier ${t.kurz}`, `<p>${chip(...STATUS[t.status])} <b>${esc(t.om)}</b> · ${esc(t.rasse)}${t.geb ? ` · geboren ${fmtDate(t.geb)}` : ''}${t.W.map(w => w.bem).filter(Boolean).map(b => ' ' + chip(b, 'warn')).join('')}</p>
    <div class="lauf"><div><h3>Einkauf</h3>${t.kauf ? dl([['Datum', fmtDate(t.kauf.d)], ['Gewicht', t.kauf.kg ? fmtN(t.kauf.kg, 1) + ' kg' : ''], ['Betrag', chf(t.kauf.betrag)], ['Rechnung', beleg(t.kauf)], t.kauf.garantie && ['Vermerk', 'Garantie']]) : `<span class="muted">Keine Rechnung${t.einst ? `, eingestallt ${fmtDate(t.einst)}` : ''}</span>`}</div>
    <div><h3>Mast</h3>${dl([['Gruppe', esc(t.gruppe) + (t.gruppe !== t.grpW ? ` (gewogen: ${esc(t.grpW || '–')})` : '')], ['Masttage', fmtN(t.tage)], t.voll && [`${MIN_TAGE} Tage auf dem Betrieb`, 'ab ' + fmtDate(t.voll)], ['Alter', t.alter ? fmtN(t.alter) + ' Tage' : ''], ['Zunahme ganz', t.tzw ? fmtN(t.tzw) + ' g/Tag' : ''], ['Zunahme zuletzt', t.tzwL ? fmtN(t.tzwL) + ' g/Tag' : ''], [s ? 'Lebend bei Schlachtung' : 'Heute etwa', t.kgBis && t.tzwL && t.status !== 'offen' ? fmtN(t.kgBis) + ' kg' : ''], [t.status === 'stall' ? 'Prognose Granovit' : 'Schlachtreif', esc(fenster(t))], t.status === 'stall' && ['Schlachtreif eigene Schätzung', kwText(t.reif)], ['Geplante Schlachtung', kwText(P0.wo.get(om)?.kw)]])}</div>
    ${s ? `<div><h3>Schlachtung</h3>${dl([['Datum', fmtDate(s.d)], ['Schlachthof', esc(s.ort)], ['CH-TAX', esc(s.tax)], ['Schlachtgewicht', fmtN(s.sg, 1) + ' kg'], ['Ausbeute etwa', t.ausb ? fmtN(t.ausb, 1) + ' %' : ''], ['Nettozunahme', t.nettoZ ? fmtN(t.nettoZ) + ' g/Tag' : ''], ['Abrechnung', beleg(s)], ...s.befund.map(b => ['Beanstandung', esc(b.t)])])}</div>
    <div><h3>Ergebnis ${mwstText()}</h3>${dl([['Fleisch', chf(s.grund)], ['Prämie', s.praemie ? chf(s.praemie) : ''], ['Abzüge', s.hand ? '' : chf(s.abzug)], ['Erlös', chf(s.erloes), 'sum'], ['Einkauf', t.kauf?.betrag != null ? '-' + chf(t.kauf.betrag) : 'fehlt'], ['Kosten', t.kosten ? '-' + chf(t.kosten) : ''], [margeName(), chf(t.marge), 'sum']])}</div>` : ''}
    ${t.abg ? `<div><h3>Abgang</h3>${dl([['Datum', fmtDate(t.abg.d)], ['Grund', esc(t.abg.grund)], ['Betrag', chf(t.abg.betrag)], ['Beleg', beleg(t.abg)]])}</div>` : ''}</div>
    ${P.length > 1 ? `<h3>Gewicht (kg)</h3>${linie(P, { titel: 'Gewichtskurve' })}` : P.length ? `<p class="muted">${P[0].sch ? 'Geschätzt' : 'Gewogen'} am ${fmtDate(P[0].d)}: ${fmtN(P[0].v)} kg</p>` : ''}
    <div class="btns"><button type="button" class="btn small" data-act="schaetzen" data-id="${esc(om)}">Gewicht schätzen</button>${(h.sw || []).map(x => `<button type="button" class="btn small" data-act="schaetzen" data-id="${esc(om)}" data-d="${x.d}" title="Schätzung ändern oder löschen">≈ ${fmtN(x.kg)} kg am ${fmtDate(x.d)}</button>`).join('')}</div>
    <h3 style="margin-top:14px">Von Hand ergänzen</h3>${kf ? `<div class="three">${I('kDatum', 'Einkauf Datum', h.kDatum || '', 'type="date"')}${I('kKg', 'Einkaufsgewicht kg', h.kKg ?? '', Z)}${I('kBetrag', 'Einkauf CHF inkl. MWST', h.kBetrag != null ? chf(h.kBetrag) : '', Z)}</div>` : ''}
    ${af ? `<div class="two"><label class="fld"><span>Abgang</span><select class="input" name="aArt">${['', 'geschlachtet', 'verkauft', 'verendet', 'rückvergütet'].map(x => `<option ${h.aArt === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${I('aDatum', 'Datum', h.aDatum || '', 'type="date"')}${I('aBetrag', 'Erhalten CHF inkl. MWST', h.aBetrag != null ? chf(h.aBetrag) : '', Z)}${I('aKg', 'Schlachtgewicht kg', h.aKg ?? '', Z)}</div>` : ''}
    ${t.status === 'stall' ? I('grp', 'Gruppe (gilt bis zur nächsten Wägung)', t.gruppe, 'maxlength="6"') : ''}${I('bem', 'Bemerkung', h.bem || '')}<p class="small muted">Kosten: ${c.kostenTag || c.kostenTier ? `${chf(c.kostenTag)} pro Masttag und ${chf(c.kostenTier)} pro Tier` : 'noch keine erfasst'} (änderbar unter Mehr).</p>`,
    '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Schliessen</button><button class="btn primary">Speichern</button>', { wide: true, onSubmit: async fd => {
      const n = { id: om, bem: (fd.get('bem') || '').trim(), ...(fd.has('grp') ? grpFeld(t, fd.get('grp')) : { grp: h.grp || '', grpAb: h.grpAb || '' }), ...(h.sw ? { sw: h.sw } : {}) }; let falsch = '';
      for (const k of ['kDatum', 'aDatum', 'aArt']) n[k] = fd.has(k) ? fd.get(k) : h[k] || '';
      for (const k of ['kKg', 'kBetrag', 'aBetrag', 'aKg']) { const v = fd.has(k) ? String(fd.get(k)).trim() : ''; n[k] = fd.has(k) ? v ? num(v) : null : h[k] ?? null; if (v && (n[k] == null || n[k] < 0)) falsch = v; }
      if (falsch) { await meldung(`«${falsch}» ist keine gültige Zahl.`); return false; }
      if (!!n.aArt !== !!n.aDatum || (n.aArt === '' && (n.aBetrag != null || n.aKg != null))) { await meldung('Für einen Abgang braucht es Art und Datum.'); return false; }
      if (t.hand || Object.entries(n).some(([k, v]) => k !== 'id' && v !== '' && v != null)) Store.put('tiere', n, { silent: true });
    } });
}

/* ---------- Mehr ---------- */
function viewMehr() {
  const c = Store.cfg(), user = ls('rm_user'), I = (f, l, v, h = '') => `<label class="fld"><span>${l}</span><input class="input" inputmode="decimal" data-in="cfg" data-f="${f}" value="${v}">${h ? `<div class="hint">${h}</div>` : ''}</label>`;
  const conn = Auth.hasSession() ? `<p>Verbunden${user ? ' als <b>' + esc(user) + '</b>' : ''}. Daten: Dropbox › Apps › (Dropbox-App) › <b>${esc(Drive.path().slice(1))}</b></p><div class="btns"><button class="btn" data-act="sync">Jetzt synchronisieren</button><button class="btn danger" data-act="logout">Abmelden</button></div>`
    : '<p>Noch nicht angemeldet. Ist auf diesem Gerät schon ein anderes IM-Programm mit der Dropbox verbunden, wird diese Anmeldung übernommen.</p><div class="btns"><button class="btn primary" data-act="login">Mit Dropbox anmelden</button></div>';
  return { tb: '<h1>Mehr</h1>', html: `<div class="cols"><div>
    <div class="panel"><h2>Kosten</h2><p>Ohne Angaben zeigt das Programm die Marge vor Futter und Stall. Beträge ohne MWST eintragen.</p><div class="two">${I('kostenTag', 'Futter und Stall, CHF pro Tier und Tag', c.kostenTag ? chf(c.kostenTag) : '')}${I('kostenTier', 'Weitere Kosten, CHF pro Tier', c.kostenTier ? chf(c.kostenTier) : '', 'z. B. Tierarzt, Versicherung')}</div></div>
    <div class="panel"><h2>Grenzwerte</h2><div class="two">${I('sgMax', 'Oberes Schlachtgewicht, kg', fmtN(c.sgMax), 'Schwerere Tiere werden markiert')}${I('sgZiel', 'Ziel-Schlachtgewicht, kg', fmtN(c.sgZiel), 'Ab hier gilt ein Tier im Schlachtplan als schlachtreif')}${I('tzwMin', 'Tiefe Tageszunahme, g', c.tzwMin, 'Tiere darunter erscheinen in der Übersicht')}</div></div>
    <div class="panel"><h2>Dropbox</h2>${conn}<p style="margin-top:12px">Für die Anmeldung direkt in diesem Programm muss diese Adresse in der Dropbox-App (App Console › Settings › Redirect URIs) eingetragen sein:</p><code class="mono">${esc(Auth.redirectUri())}</code></div>
  </div><div>
    <div class="panel"><h2>Daten</h2><p>${Store.all('belege').length} Rechnungen und Abrechnungen · ${Store.all('waegungen').length} Wägungen · ${Store.tiere().length} Tiere</p>
      <div class="btns"><button class="btn" data-act="excel">⬇ Alles als Excel</button><button class="btn" data-act="backup">⬇ Datensicherung (.json)</button><label class="btn">Wiederherstellen…<input type="file" accept=".json" data-in="restore" hidden></label></div>
      ${(Auth.hasSession() && sichLoad(p => Drive.loadPath(p), () => { if (App.view === 'mehr' && !App.busy()) App.render(); }), sichHtml('IM-Rindermast'))}</div>
    <div class="panel"><h2>Über</h2><p>IM-Rindermast v${APP_VERSION} (${APP_STAND}): Zukauf, Wägungen und Schlachtungen aus den Mails von Anicom und Granovit. Die Mails werden nur auf diesem Gerät gelesen und nirgends hingesendet.</p><div class="btns"><button class="btn" data-act="reload">App neu laden</button></div></div>
  </div></div>` };
}
function excelBlaetter() {
  const r = (n, k = 2) => n == null || isNaN(n) ? '' : +Number(n).toFixed(k), T = [...Store.tiere()].sort((a, b) => a.start.localeCompare(b.start) || a.om.localeCompare(b.om)), m = mwstText();
  return [
    { name: 'Tiere', rows: [['Ohrmarke', 'Rasse', 'Gruppe', 'Geboren', 'Status', 'Eingestallt', 'Einkauf kg', 'Einkauf ' + m, 'Rechnung', 'Letzte Wägung', 'Gewicht kg', 'Zunahme g/Tag', 'Masttage', 'Alter Tage', 'Schlachtdatum', 'Schlachthof', 'CH-TAX', 'Schlachtgewicht', 'Preis/kg inkl. MWST', 'Fleisch ' + m, 'Prämie ' + m, 'Abzüge ' + m, 'Erlös ' + m, 'Kosten', 'Marge', 'Nettozunahme g/Tag', 'Ausbeute % geschätzt', 'Beanstandung', 'Abgang', 'Bemerkung'],
      ...T.map(t => { const s = t.schl || {}; return [t.om, t.rasse, t.gruppe, fmtDate(t.geb), STATUS[t.status][0], fmtDate(t.start), r(t.kauf?.kg, 1), r(t.kauf?.betrag), t.kauf?.nr || '', fmtDate(t.l?.d), r(t.l?.kg, 0), r(t.tzw, 0), r(t.tage, 0), r(t.alter, 0), fmtDate(s.d), s.ort || '', s.tax || '', r(s.sg, 1), r(s.preis), r(s.grund), r(s.praemie), r(s.abzug), r(s.erloes), r(t.kosten), r(t.marge), r(t.nettoZ, 0), r(t.ausb, 1), (s.befund || []).map(b => b.t).join(', '), t.abg ? `${t.abg.grund} ${fmtDate(t.abg.d)}` : '', t.bem || '']; })] },
    planExcel(r),
    ...['durchgang', 'lieferung', 'gewicht', 'rasse', 'tax'].map(n => ({ name: 'Nach ' + NACH[n][0], rows: [[NACH[n][0], 'Eingestallt', 'Im Stall', 'Geschlachtet', 'Ø Schlachtgewicht', 'Ø Masttage', 'Ø Zunahme g', 'Erlös/kg', 'Ø Erlös', 'Tiere mit Einkauf', 'Ø Marge', 'Marge/Masttag', 'Marge total'], ...gruppieren(n === 'durchgang' ? T.filter(t => t.start) : T.filter(t => t.schl), n, Store.cfg()).map(g => [g.name, g.ein, g.stall, g.z.n, r(g.z.sg, 1), r(g.z.tage, 0), r(g.z.tzw, 0), r(g.z.erlKg), r(g.z.erloes), g.z.nM, r(g.z.marge), r(g.z.margeTag), g.z.nA ? r(g.z.margeSum) : ''])] })),
    { name: 'Wägungen', rows: [['Ohrmarke', 'Datum', 'Gewicht kg', 'Zunahme g/Tag', 'Taxierung', 'Quelle'], ...T.flatMap(t => t.W.map(w => [t.om, fmtDate(w.d), w.kg, w.tzw || '', w.tax || '', w.sch ? 'geschätzt' : w.ab ? 'aus späterem Rapport' : 'Rapport']))] },
    { name: 'Belege', rows: [['Art', 'Nr.', 'Lieferung', 'Belegdatum', 'Schlachthof', 'Tiere', 'Total inkl. MWST'], ...Store.all('belege').sort((a, b) => a.lief.localeCompare(b.lief)).map(b => [ART[b.art], b.nr, fmtDate(b.lief), fmtDate(b.datum), b.ort, b.tiere.length, b.total])] }];
}
async function restore(file) {
  let d; try { d = JSON.parse(await file.text()); } catch { d = null; }
  if (!d || !Array.isArray(d.belege) || !Array.isArray(d.waegungen)) { toast('Keine gültige Datensicherung von IM-Rindermast'); return; }
  if (!await frage(`Datensicherung mit ${d.belege.filter(x => !x.del).length} Belegen wiederherstellen? Der aktuelle Stand wird ersetzt (auch in Dropbox).`)) return;
  const now = Date.now(), neu = { v: 1 };
  COLL.forEach(c => { const L = d[c] || [], ids = new Set(L.map(x => x.id)); neu[c] = [...L.map(x => ({ ...x, upd: now })), ...Store.data[c].filter(x => !ids.has(x.id)).map(x => ({ id: x.id, del: true, upd: now }))]; });
  Store.data = neu; Store.save(); Sync.schedule(100); App.render(); toast('Datensicherung wiederhergestellt');
}

/* ================= Ereignisse ================= */
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-act]'); if (!t) return;
  const id = t.dataset.id;
  switch (t.dataset.act) {
    case 'sync': if (!Auth.hasSession()) Auth.login(); else Sync.run(); break;
    case 'login': Auth.login(); break;
    case 'logout': if (await frage('Von Dropbox abmelden? Das gilt für alle IM-Programme auf diesem Gerät. Die Daten bleiben erhalten.')) Auth.logout(); break;
    case 'reload': location.reload(); break;
    case 'zoomIn': Zoom.by(1.15); break;
    case 'zoomOut': Zoom.by(1 / 1.15); break;
    case 'zoomReset': Zoom.set(Zoom.def()); break;
    case 'dlgClose': closeDlg(); break;
    case 'nach': App.f.nach = t.dataset.v; App.f.q = ''; App.saveUi(); App.render(); break;
    case 'mwst': Store.setCfg({ inkl: !!t.dataset.v }); App.render(); break;
    case 'sort': { const k = t.dataset.k, a = App.sort[t.dataset.t]; App.sort[t.dataset.t] = { k, r: a?.k === k ? !a.r : t.classList.contains('n') }; App.saveUi(); App.render(); break; }
    case 'tier': tierDlg(id); break;
    case 'beleg': belegDlg(id); break;
    case 'hinwOk': { const c = id.startsWith('W-') ? 'waegungen' : 'belege'; Store.put(c, { ...Store.get(c, id), hinwOk: true }); belegDlg(id); break; }
    case 'belegDel': { const c = id.startsWith('W-') ? 'waegungen' : 'belege'; if (await frage(`${belegTitel(Store.get(c, id))} löschen? Die Zahlen dieses Belegs verschwinden aus der Auswertung. Die Mail lässt sich später wieder einlesen.`, { ok: 'Ja, löschen' })) { Store.remove(c, id); closeDlg(); } break; }
    case 'kalender': kalenderDlg(id); break;
    case 'schaetzen': schaetzDlg(t.dataset.d, id); break;
    case 'nummer': nummerDlg(id ? [id] : [...WAHL]); break;
    case 'liste': listeDlg(id); break;
    case 'listeXlsx': listeAus('xlsx'); break;
    case 'listePdf': listeAus('pdf'); break;
    case 'listeTeilen': listeAus('teilen'); break;
    case 'listeDruck': listeAus('druck'); break;
    case 'gruppeNeu': gruppeDlg(null, [...WAHL]); break;
    case 'gruppe': gruppeDlg(id); break;
    case 'gruppeDel': gruppeLoeschen(id); break;
    case 'wahlLeer': WAHL.clear(); App.render(); break;
    case 'excel': download(`IM-Rindermast_${todayIso()}.xlsx`, xlsxBlob(excelBlaetter())); break;
    case 'backup': download(`IM-Rindermast-Sicherung_${todayIso()}.json`, JSON.stringify(Store.data), 'application/json'); break;
  }
});
document.addEventListener('input', ev => {
  const t = ev.target; if (t.dataset?.in !== 'q') return;
  App.f.q = t.value; const p = t.selectionStart; App.render(); const n = $('[data-in="q"]'); n.focus(); n.setSelectionRange(p, p);
});
document.addEventListener('change', async ev => {
  const t = ev.target;
  switch (t.dataset?.in) {
    case 'mails': { const F = [...t.files]; t.value = ''; if (F.length) einlesen(F); break; }
    case 'jahr': case 'gruppe': App.f[t.dataset.in] = t.value; App.saveUi(); App.render(); break;
    case 'bisW': App.f.bisW = t.value; App.saveUi(); App.render(); break;
    case 'gstatus': { const g = Store.get('gruppen', t.dataset.id); if (g) Store.put('gruppen', { ...g, status: t.value }); break; }
    case 'wahl': if (t.checked) WAHL.add(t.value); else WAHL.delete(t.value); App.render(); break;
    case 'ordnen': if (t.value) planOrdnen(t.value); break;
    case 'wohin': if (t.value === 'neu') gruppeDlg(null, [...WAHL]); else if (t.value) { const L = [...WAHL]; WAHL.clear(); planSetzen(L, t.value); } break;
    case 'cfg': { const v = t.value.trim() ? num(t.value) : 0, f = t.dataset.f; if (v == null || v < 0 || (f.startsWith('sg') && v < 100)) { toast('Das ist keine gültige Zahl'); App.render(); break; } Store.setCfg({ [f]: v }); toast('Gespeichert', 2000); break; }
    case 'restore': { const f = t.files[0]; t.value = ''; if (f) restore(f); break; }
  }
});
// Hinweis bei Diagrammen und Spaltentiteln
const tipZeigen = ev => {
  const e = ev.target.closest?.('[data-tip]'), d = $('#tip'); if (!e) { d.hidden = true; return; }
  if (d.parentElement !== ($('dialog[open]') || document.body)) ($('dialog[open]') || document.body).append(d); // im Fenster liegt der Hinweis sonst dahinter
  d.textContent = e.dataset.tip; d.hidden = false;
  d.style.left = Math.min(ev.clientX + 14, innerWidth - d.offsetWidth - 8) + 'px'; d.style.top = Math.max(8, ev.clientY - d.offsetHeight - 12) + 'px';
};
document.addEventListener('pointermove', tipZeigen); document.addEventListener('pointerdown', tipZeigen);
// Mails und PDF in jede Ansicht ziehen
const zieht = ev => [...(ev.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', ev => { if (!zieht(ev) || App.busy()) return; ev.preventDefault(); if (App.view !== 'belege') App.go('belege'); document.body.classList.add('zieht'); });
document.addEventListener('dragleave', ev => { if (!ev.relatedTarget) document.body.classList.remove('zieht'); });
document.addEventListener('drop', ev => { document.body.classList.remove('zieht'); if (!zieht(ev)) return; ev.preventDefault(); if (App.busy()) return; const F = [...ev.dataTransfer.files]; if (F.length) einlesen(F); });
$('#tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-view]'); if (b) { App.f.q = ''; App.go(b.dataset.view); } });
window.addEventListener('online', () => Sync.run());
window.addEventListener('offline', () => Sync.setState('offline'));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Sync.run(); });
window.addEventListener('storage', ev => { if (ev.key === 'rm_data') { Store.load(); if (!App.busy()) App.render(); } });

/* ================= Ansichtszoom wie IM-Verwaltung: nur die Daten (--vz), nie das ganze Fenster ================= */
const Zoom = {
  def() { return innerWidth >= 700 ? 1.15 : 1; },
  get() { const z = parseFloat(ls('rm_vz')); return z >= 0.5 && z <= 2.5 ? z : this.def(); },
  set(z) { z = Math.round(Math.min(2.5, Math.max(0.5, z)) * 100) / 100; ls('rm_vz', Math.abs(z - this.def()) < 0.001 ? null : String(z)); this.apply(); },
  by(f) { this.set(this.get() * f); },
  apply() {
    const r = document.documentElement, z = this.get();
    r.style.setProperty('--vz', z); r.style.setProperty('--appH', innerHeight + 'px');
    r.style.setProperty('--toph', $('.top').offsetHeight + 'px'); $('#zoomTxt').textContent = Math.round(z * 100) + ' %';
  }
};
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
  const tk = lsJson('rm_tok'); if (tk && tk.access === 'nas' && !IM_NAS.aktiv) ls('rm_tok', null); // Ersatz-Anmeldung aus dem Notbetrieb nicht weiterverwenden
  Store.load(); App.init();
  try { await Auth.handleRedirect(); } catch (e) { toast('Anmeldung fehlgeschlagen: ' + e.message, 6000); }
  App.render(); Sync.setState(); Sync.run();
  setInterval(() => { if (document.visibilityState === 'visible') Sync.run(); }, 5 * 60 * 1000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
