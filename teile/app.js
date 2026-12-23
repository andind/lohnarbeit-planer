/* IM-Teile – Teilebestellungen aus Bestätigungsmails übernehmen, Positionen für den Abnehmer anhaken, als PDF abrechnen.
   Eigenständige Web-App (ohne Fremdbibliotheken). Daten lokal im Browser + Abgleich mit Dropbox (/teile.json).
   Lesen der Mails: mail.js, PDF: pdf.js, gemeinsamer Code: ../gemeinsam/im-basis.js */
'use strict';

const APP_VERSION = '1.1', APP_STAND = '23.12.2026';
const CFG = Object.assign({ appKey: '', dataPath: '/teile.json' }, window.APP_CONFIG || {});
const COLL = ['bestellungen', 'posten', 'abrechnungen', 'einstellungen'];

/* ================= Hilfsfunktionen ================= */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const fmtNum = n => n == null || isNaN(n) ? '' : Number(n).toLocaleString('de-CH', { maximumFractionDigits: 2 });
const chf = n => n == null || isNaN(n) ? '' : Number(n).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = v => { const s = String(v ?? '').replace(/['’\s]/g, '').replace(',', '.'); return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? +s : null; };
const r2 = n => Math.sign(n) * Math.round((Math.abs(n) + 1e-9) * 100) / 100 || 0;
const lsJson = (key, val) => { if (val === undefined) { try { return JSON.parse(ls(key) || 'null'); } catch { return null; } } ls(key, val === null ? null : JSON.stringify(val)); };

/* ================= Datenhaltung (wie IM-Vermietung) ================= */
const Store = {
  data: null,
  load() {
    this.data = lsJson('tt_data');
    if (!this.data || typeof this.data !== 'object') this.data = { v: 1 };
    COLL.forEach(c => { if (!Array.isArray(this.data[c])) this.data[c] = []; });
  },
  save() { ls('tt_data', JSON.stringify(this.data)); },
  all(c) { return this.data[c].filter(x => !x.del); },
  get(c, id) { return id ? this.data[c].find(x => x.id === id && !x.del) : null; },
  putMany(c, list, { silent } = {}) {
    const now = Date.now();
    list.forEach(obj => { obj.upd = now; const i = this.data[c].findIndex(x => x.id === obj.id); if (i >= 0) this.data[c][i] = obj; else this.data[c].push(obj); });
    this.save(); Sync.schedule(); if (!silent) App.render();
  },
  put(c, obj, o) { this.putMany(c, [obj], o); return obj; },
  remove(c, id) { this.put(c, { id, del: true }); },
  cfg() { return Object.assign({ name: '', adresse: '', rabatt: 18 }, this.get('einstellungen', 'cfg') || {}); },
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
  pre: 'tt', datei: '/teile.json',
  nachAbmelden: () => { ls('tt_tok', null); Sync.setState('login'); App.render(); } // tt_tok steht nicht in IM_TOK_KEYS (im-basis.js) → hier selbst entfernen
});
const Sync = imSync({
  pre: 'tt', Auth, Drive,
  daten: () => Store.data,
  uebernehmen(merged, changed) { Store.data = merged; Store.save(); if (changed && !App.busy()) App.render(); }
});

/* ================= Rechnen =================
   Bestellung: { id, lieferant, nr, notiz, datum, versand, zuschlaege, bem, fertig, hinw[], pos: [{ id, name, art, menge, termin, brutto, rabatt, netto, summe, zus, ja, abr }] }
   ja = für den Abnehmer angehakt, abr = Abrechnung, in der die Position verrechnet ist, zus = Zuschlag/Abgabe dieser Position.
   Versandanteil = Versandkosten × angehakter Warenwert / ganzer Warenwert der Bestellung (Zuschläge zählen nicht zum Warenwert). */
const wer = () => Store.cfg().name.trim().split(/\s+/)[0] || 'Abnehmer';
const posSumme = p => r2((p.menge || 0) * (p.netto || 0));
const wahl = b => b.pos.filter(p => p.ja && !p.abr);
function anteil(b) {
  const P = wahl(b), ganz = r2(b.pos.reduce((s, p) => s + p.summe, 0)), waren = r2(P.reduce((s, p) => s + p.summe, 0));
  const q = ganz > 0 ? waren / ganz : 0, versand = r2((b.versand || 0) * q), zus = r2(P.reduce((s, p) => s + (p.zus || 0), 0));
  return { n: P.length, waren, anteil: q, versand, zus, total: r2(waren + versand + zus) };
}
const istOffen = b => !b.fertig && b.pos.some(p => !p.abr);
const zusRest = b => r2((b.zuschlaege || 0) - b.pos.reduce((s, p) => s + (p.zus || 0), 0));
const bTitel = b => `${b.lieferant}${b.nr ? ' ' + b.nr : ''}`;
// Artikelseite im GRANIT-Shop (Leerzeichen und / werden dort zu -). Bewusst nicht die Shopsuche: sie zeigt bei unbekannten Nummern ähnliche, falsche Artikel.
const artLink = (b, p) => /^granit\b/i.test(b.lieferant || '') && p.art ? 'https://www.granit-parts.com/e/product/' + encodeURIComponent(p.art.trim().replace(/[\s/]+/g, '-')) + '?locale=de' : '';
const artHtml = (b, p) => { const u = artLink(b, p); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Artikel im GRANIT-Shop ansehen">${esc(p.art)} ↗</a>` : esc(p.art); };
const byDat = (a, b) => (a.datum || '').localeCompare(b.datum || '') || String(a.nr || '').localeCompare(String(b.nr || ''));
const offene = () => Store.all('bestellungen').filter(istOffen).sort(byDat);
const abrBest = () => offene().filter(b => wahl(b).length);
const abrPosten = () => Store.all('posten').filter(p => !p.abr).sort(byDat);
// Schnappschuss einer Abrechnung (bleibt unverändert, auch wenn später an Bestellungen etwas geändert wird)
function abrBauen({ nr = '', datum = todayIso(), bem = '', aus = new Set() } = {}) {
  const c = Store.cfg();
  const best = abrBest().filter(b => !aus.has(b.id)).map(b => {
    const a = anteil(b);
    return { id: b.id, titel: `${b.lieferant}${b.nr ? ' · Bestellung ' + b.nr : ''} · ${fmtDate(b.datum)}`, versandGanz: b.versand || 0, ...a,
      zeilen: wahl(b).map(p => ({ id: p.id, name: p.name, art: p.art || '', menge: p.menge, netto: p.netto, summe: p.summe })) };
  });
  const posten = abrPosten().filter(p => !aus.has(p.id)).map(({ id, datum, text, menge, einh, preis, betrag }) => ({ id, datum, text, menge, einh, preis, betrag }));
  return { nr, datum, bem, empf: [c.name, c.adresse].filter(Boolean).join('\n'), best, posten, total: r2(best.reduce((s, b) => s + b.total, 0) + posten.reduce((s, p) => s + p.betrag, 0)) };
}
function naechsteNr(datum) {
  const j = datum.slice(0, 4), n = Store.data.abrechnungen.map(a => String(a.nr || '')).filter(x => x.startsWith(j + '-')).map(x => +x.slice(5) || 0);
  return `${j}-${pad(Math.max(0, ...n) + 1)}`;
}
function abrSpeichern(a) { // Abrechnung ablegen, Positionen und Posten sperren, Bestellungen erledigen
  a.id = uid();
  const bs = a.best.map(x => { const b = Store.get('bestellungen', x.id), ids = new Set(x.zeilen.map(z => z.id)); return { ...b, fertig: true, pos: b.pos.map(p => ids.has(p.id) ? { ...p, abr: a.id } : p) }; });
  const ps = a.posten.map(x => ({ ...Store.get('posten', x.id), abr: a.id }));
  Store.putMany('bestellungen', bs, { silent: true }); Store.putMany('posten', ps, { silent: true }); Store.put('abrechnungen', a, { silent: true });
  return a;
}
function abrStorno(id) { // Positionen und Posten wieder frei, Abrechnung bleibt als «storniert» sichtbar
  Store.putMany('bestellungen', Store.all('bestellungen').filter(b => b.pos.some(p => p.abr === id)).map(b => ({ ...b, fertig: false, pos: b.pos.map(p => p.abr === id ? { ...p, abr: null } : p) })), { silent: true });
  Store.putMany('posten', Store.all('posten').filter(p => p.abr === id).map(p => ({ ...p, abr: null })), { silent: true });
  Store.put('abrechnungen', { ...Store.get('abrechnungen', id), storno: true });
}

/* ================= Mails übernehmen ================= */
const bestId = (lief, nr) => (lief + '-' + nr).toLowerCase(); // gleiche Bestellung = gleiche ID, auch auf zwei Geräten
function mailUebernehmen(text) { // → { neu } | { doppelt } | { fehler }
  const o = granitLesen(text);
  if (!o) return { fehler: 'keine GRANIT-Auftragseingangsbestätigung erkannt' };
  const id = bestId(o.lieferant, o.nr);
  if (Store.get('bestellungen', id)) return { doppelt: o };
  Store.put('bestellungen', { id, lieferant: o.lieferant, nr: o.nr, notiz: o.notiz, datum: o.datum || todayIso(), versand: o.versand, zuschlaege: o.zuschlaege, bem: '', fertig: false, hinw: o.hinw,
    pos: o.pos.map((p, i) => ({ id: 'p' + (i + 1), name: p.name, art: p.art, menge: p.menge ?? 0, termin: p.lief != null && p.lief < p.menge ? p.termin : '', brutto: p.brutto, rabatt: p.rabatt, netto: p.netto ?? 0, summe: p.summe ?? 0, zus: 0, ja: false, abr: null })) }, { silent: true });
  App.offen.add(id);
  return { neu: o };
}
async function einlesen(quellen) { // quellen: Dateien oder { name, text }
  const neu = [], dop = [], err = [];
  for (const q of quellen) {
    try {
      const r = mailUebernehmen(typeof q.text === 'string' ? q.text : mailText(new Uint8Array(await q.arrayBuffer()), q.name));
      if (r.neu) neu.push(r.neu); else if (r.doppelt) dop.push(r.doppelt.nr); else err.push(`${q.name}: ${r.fehler}`);
    } catch (e) { err.push(`${q.name}: ${e.message}`); }
  }
  if (neu.length) { App.f.status = 'offen'; App.f.q = ''; App.view = 'bestellungen'; App.saveUi(); }
  App.render();
  const hinw = neu.flatMap(o => o.hinw.map(h => `${o.nr}: ${h}`));
  const T = [neu.length ? `${neu.length} ${neu.length === 1 ? 'Bestellung' : 'Bestellungen'} übernommen (${neu.reduce((s, o) => s + o.pos.length, 0)} Positionen).` : '', dop.length ? `Schon vorhanden, nicht nochmals übernommen: ${dop.join(', ')}` : '', err.length ? 'Nicht gelesen:\n' + err.join('\n') : '', hinw.length ? 'Bitte prüfen:\n' + hinw.join('\n') : ''].filter(Boolean).join('\n\n');
  if (err.length || hinw.length) await meldung(T); else if (T) toast(T);
}
function ausAblage(dt) { // Ziehen oder Einfügen: Dateien, sonst Mailtext (HTML bevorzugt)
  const F = [...(dt.files || [])]; if (F.length) return F;
  const h = dt.getData('text/html'), t = dt.getData('text/plain'), x = /Artikelnummer:/.test(h) ? h : t || h;
  return x ? [{ name: 'Eingefügter Text', text: x }] : [];
}

/* ================= App ================= */
const App = {
  view: 'bestellungen', f: { status: 'offen', q: '' }, offen: new Set(), aus: new Set(), abr: { datum: '', bem: '' },
  busy() { return $('#dlg').open; },
  init() { const ui = lsJson('tt_ui') || {}; this.view = ui.view || 'bestellungen'; Object.assign(this.f, ui.f || {}, { q: '' }); this.offen = new Set(offene().map(b => b.id)); },
  saveUi() { lsJson('tt_ui', { view: this.view, f: { status: this.f.status } }); },
  go(v) { this.view = v; this.saveUi(); this.render(); $('#content').scrollTop = 0; },
  render() {
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === this.view));
    const V = { bestellungen: viewBestellungen, posten: viewPosten, abrechnung: viewAbrechnung, mehr: viewMehr }[this.view] || viewBestellungen;
    const sc = $('#content').scrollTop, { tb, html } = V();
    $('#toolbar').innerHTML = tb; $('#content').innerHTML = html; $('#content').scrollTop = sc;
  }
};
const chip = (t, c = '') => `<span class="chip ${c}">${esc(t)}</span>`;

/* ---------- Ansicht Bestellungen ---------- */
function viewBestellungen() {
  const f = App.f, q = f.q.trim().toLowerCase(), alle = Store.all('bestellungen');
  const L = alle.filter(b => f.status === 'alle' || istOffen(b) === (f.status === 'offen'))
    .filter(b => !q || [b.lieferant, b.nr, b.notiz, b.bem, ...b.pos.flatMap(p => [p.name, p.art])].join(' ').toLowerCase().includes(q)).sort((a, b) => byDat(b, a));
  const tb = `<h1>Bestellungen</h1><label class="btn primary">✉ Mails wählen…<input type="file" multiple accept=".msg,.eml,.htm,.html,.txt" data-in="mails" hidden></label><button class="btn" data-act="einfuegen">Mailtext einfügen</button><button class="btn" data-act="bestNeu">＋ Von Hand</button>`;
  const seg = [['offen', 'Offen'], ['erledigt', 'Erledigt'], ['alle', 'Alle']].map(([v, l]) => `<button class="${f.status === v ? 'on' : ''}" data-act="status" data-v="${v}">${l}</button>`).join('');
  const leer = alle.length ? 'Keine Bestellungen in dieser Auswahl.' : 'Noch keine Bestellungen. GRANIT-Bestätigungsmails hierher ziehen oder oben wählen.';
  return { tb, html: `<div class="ablage" id="ablage">GRANIT-Mails hierher ziehen</div>
    <div class="filters"><span class="seg">${seg}</span><input class="input search" type="search" placeholder="Artikel, Art.-Nr., Bestellung suchen" data-in="q" value="${esc(f.q)}"></div>
    ${L.map(bestKarte).join('') || `<p class="empty">${leer}</p>`}` };
}
function bestKarte(b) {
  const a = anteil(b), offen = App.offen.has(b.id) || !!App.f.q, abr = [...new Set(b.pos.map(p => p.abr).filter(Boolean))].map(id => Store.get('abrechnungen', id)?.nr).filter(Boolean), rest = zusRest(b), mitZus = b.zuschlaege || b.pos.some(p => p.zus), frei = b.pos.filter(p => !p.abr), zu = b.fertig;
  const kopf = `<div class="bk" data-act="klapp" data-id="${esc(b.id)}"><span class="pf">${offen ? '▾' : '▸'}</span><div class="grow"><b>${esc(bTitel(b))}</b> <span class="muted nowrap">${fmtDate(b.datum)}</span> ${b.notiz ? `<span class="nr">${esc(b.notiz)}</span>` : ''}
      ${abr.length ? chip('abgerechnet ' + abr.join(', '), 'done') : zu ? chip('erledigt, nichts verrechnet', 'done') : ''}${(b.hinw || []).length ? chip('prüfen', 'warn') : ''}${b.bem ? `<div class="small muted">${esc(b.bem)}</div>` : ''}</div>
    <div class="bs"><span class="small muted">${b.pos.length} Pos. · ${chf(r2(b.pos.reduce((s, p) => s + p.summe, 0)))}</span>${a.n && !zu ? `<b>${esc(wer())} ${chf(a.total)}</b>` : ''}</div></div>`;
  if (!offen) return `<div class="panel best">${kopf}</div>`;
  const zeile = p => `<tr class="${p.abr ? 'done' : p.ja ? 'sel' : ''}"><td class="cb"><input type="checkbox" data-in="ja" data-id="${esc(b.id)}" data-p="${esc(p.id)}" aria-label="${esc(p.name)}" ${p.ja ? 'checked' : ''} ${p.abr || zu ? 'disabled' : ''}></td>
    <td class="w">${esc(p.name)}<div class="nr">${artHtml(b, p)}${p.termin ? ' ' + chip(p.termin, 'info') : ''}</div></td><td class="n">${fmtNum(p.menge)}</td><td class="n hm">${chf(p.brutto)}</td><td class="n hm">${p.rabatt ? fmtNum(p.rabatt) + ' %' : ''}</td><td class="n hm">${chf(p.netto)}</td><td class="n">${chf(p.summe)}</td>
    ${mitZus ? `<td class="n"><input class="input zus" inputmode="decimal" data-in="zus" data-id="${esc(b.id)}" data-p="${esc(p.id)}" aria-label="Zuschlag" value="${p.zus ? chf(p.zus) : ''}" ${p.abr || zu ? 'disabled' : ''}></td>` : ''}</tr>`;
  return `<div class="panel best">${kopf}
    ${(b.hinw || []).length ? `<div class="box warn">${b.hinw.map(esc).join('<br>')} <button class="btn small" data-act="hinwOk" data-id="${esc(b.id)}">Geprüft</button></div>` : ''}
    <div class="tw"><table class="dtab"><thead><tr><th class="cb"><input type="checkbox" data-in="jaAlle" data-id="${esc(b.id)}" aria-label="Alle Positionen" ${frei.length && frei.every(p => p.ja) ? 'checked' : ''} ${zu || !frei.length ? 'disabled' : ''}></th><th>Artikel</th><th class="n">Menge</th><th class="n hm">Brutto</th><th class="n hm">Rabatt</th><th class="n hm">Netto</th><th class="n">Summe</th>${mitZus ? '<th class="n">Zuschlag</th>' : ''}</tr></thead><tbody>${b.pos.map(zeile).join('')}</tbody></table></div>
    ${mitZus && Math.abs(rest) > 0.004 && !zu ? `<div class="box warn">Zuschläge laut Bestellung ${chf(b.zuschlaege || 0)}, zugeteilt ${chf((b.zuschlaege || 0) - rest)}. In der Mail steht nicht, zu welchem Artikel sie gehören: bitte beim Artikel eintragen.</div>` : ''}
    <div class="bf"><span class="muted">Versandkosten ${chf(b.versand || 0)}${a.n && !zu ? ` · Anteil ${esc(wer())} ${(a.anteil * 100).toFixed(1)} % = ${chf(a.versand)}` : ''}</span><span class="btns">
      ${zu ? `<button class="btn small" data-act="wiederAuf" data-id="${esc(b.id)}" ${frei.length ? '' : 'hidden'}>Wieder öffnen</button>` : `${a.n ? '' : `<button class="btn small" data-act="fertig" data-id="${esc(b.id)}">Nichts für ${esc(wer())} – erledigt</button>`}<button class="btn small" data-act="bestEdit" data-id="${esc(b.id)}">Bearbeiten</button>`}</span></div></div>`;
}

/* ---------- Dialoge ---------- */
function openDlg(title, body, foot, { wide = false, onSubmit = null } = {}) {
  const d = $('#dlg'); d.classList.toggle('wide', wide);
  $('#dlgForm').innerHTML = `<div class="dh"><h2>${esc(title)}</h2><button type="button" class="x" data-act="dlgClose" aria-label="Schliessen">×</button></div><div class="db">${body}</div><div class="df">${foot}</div>`;
  $('#dlgForm').onsubmit = async ev => { ev.preventDefault(); if (!onSubmit || await onSubmit(new FormData($('#dlgForm'))) !== false) closeDlg(); };
  if (!d.open) d.showModal();
  setTimeout(() => { const f = $('#dlgForm [autofocus]'); if (f) f.focus(); }, 30);
}
function closeDlg() { const d = $('#dlg'); if (d.open) d.close(); App.render(); }
const DLG_FUSS = '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Speichern</button>';
const datList = (id, W) => `<datalist id="${id}">${[...new Set(W.filter(Boolean))].map(w => `<option value="${esc(w)}">`).join('')}</datalist>`;

function einfuegenDlg() {
  openDlg('Mailtext einfügen', `<p class="muted">In der GRANIT-Mail alles markieren und kopieren, dann hier einfügen (Ctrl+V bzw. lange drücken › Einsetzen). Auf dem PC geht Ctrl+V auch direkt in der Ansicht Bestellungen.</p><textarea class="input" id="mailTxt" name="t" rows="10" autofocus aria-label="Mailtext"></textarea>`,
    '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Übernehmen</button>',
    { onSubmit: fd => { const t = fd.get('t'); if (!t.trim()) return false; setTimeout(() => einlesen([{ name: 'Eingefügter Text', text: t }]), 50); } });
}

// Bestellung von Hand erfassen oder bearbeiten (Kramp und andere ohne Preise in der Mail)
const leerPos = () => ({ id: uid(), name: '', art: '', menge: 1, brutto: null, rabatt: Store.cfg().rabatt, netto: null, summe: 0, zus: 0, ja: true, abr: null, termin: '' });
function bestDlg(id) {
  const b = id ? structuredClone(Store.get('bestellungen', id)) : { id: '', lieferant: 'Kramp', nr: '', notiz: '', datum: todayIso(), versand: 0, zuschlaege: 0, bem: '', fertig: false, hinw: [], pos: [leerPos()] };
  App.bd = b;
  openDlg(id ? 'Bestellung bearbeiten' : 'Bestellung von Hand erfassen', `<div class="three">
      <label class="fld"><span>Lieferant</span><input class="input" name="lieferant" list="dlLief" value="${esc(b.lieferant)}" required></label>
      <label class="fld"><span>Bestell-Nr.</span><input class="input" name="nr" value="${esc(b.nr)}"></label>
      <label class="fld"><span>Datum</span><input class="input" type="date" name="datum" value="${esc(b.datum)}" required></label>
      <label class="fld"><span>Versandkosten CHF</span><input class="input" inputmode="decimal" name="versand" value="${b.versand ? chf(b.versand) : ''}"></label>
      <label class="fld"><span>Zuschläge CHF</span><input class="input" inputmode="decimal" name="zuschlaege" value="${b.zuschlaege ? chf(b.zuschlaege) : ''}"></label>
      <label class="fld"><span>Bemerkung (nur intern)</span><input class="input" name="bem" value="${esc(b.bem)}"></label></div>${datList('dlLief', ['Kramp', 'Granit', ...Store.all('bestellungen').map(x => x.lieferant)])}
    <div class="tw"><table class="dtab bd"><thead><tr><th>Artikel</th><th>Art.-Nr.</th><th>Menge</th><th>Brutto</th><th>Rabatt %</th><th>Netto</th><th class="n">Summe</th><th></th></tr></thead><tbody id="bdPos"></tbody></table></div>
    <button type="button" class="btn small" data-act="bdPlus" style="margin-top:8px">＋ Position</button><p class="small muted">Preise pro Stück ohne MWST. Netto wird aus Brutto und Rabatt berechnet, kann aber überschrieben werden.</p>`,
    (id ? '<button type="button" class="btn danger" data-act="bestDel">Löschen</button>' : '') + DLG_FUSS, { wide: true, onSubmit: bestSpeichern });
  bdRows();
}
function bdRows() {
  const wert = v => v == null ? '' : chf(v);
  $('#bdPos').innerHTML = App.bd.pos.map((p, i) => { const d = p.abr ? 'disabled' : '', I = (f, v, x = '') => `<td><input class="input ${f}" data-in="bd" data-i="${i}" data-f="${f}" value="${esc(v)}" aria-label="${f}" ${x} ${d}></td>`, z = 'inputmode="decimal"';
    return `<tr>${I('name', p.name)}${I('art', p.art)}${I('menge', fmtNum(p.menge), z)}${I('brutto', wert(p.brutto), z)}${I('rabatt', fmtNum(p.rabatt), z)}${I('netto', wert(p.netto), z)}<td class="n" id="bdS${i}">${chf(posSumme(p))}</td><td><button type="button" class="x" data-act="bdMinus" data-i="${i}" aria-label="Position entfernen" ${d}>×</button></td></tr>`; }).join('');
}
function bdFeld(t) {
  const p = App.bd.pos[+t.dataset.i], f = t.dataset.f;
  if (f === 'name' || f === 'art') { p[f] = t.value; return; }
  p[f] = num(t.value);
  t.classList.toggle('falsch', !!t.value.trim() && p[f] == null);
  if (f === 'brutto' || f === 'rabatt') { if (p.brutto != null) { p.netto = r2(p.brutto * (1 - (p.rabatt || 0) / 100)); $(`[data-in="bd"][data-i="${t.dataset.i}"][data-f="netto"]`).value = chf(p.netto); } }
  $('#bdS' + t.dataset.i).textContent = chf(posSumme(p));
}
async function bestSpeichern(fd) {
  const b = App.bd, z = n => { const s = String(fd.get(n) || '').trim(); return s ? num(s) : 0; };
  Object.assign(b, { lieferant: fd.get('lieferant').trim(), nr: fd.get('nr').trim(), datum: fd.get('datum'), bem: fd.get('bem').trim(), versand: z('versand'), zuschlaege: z('zuschlaege') });
  if (b.versand == null || b.zuschlaege == null) { await meldung('Versandkosten oder Zuschläge sind keine gültige Zahl.'); return false; }
  b.pos = b.pos.filter(p => p.abr || p.name.trim() || p.art.trim() || p.netto != null);
  const f = b.pos.find(p => !p.abr && (!p.name.trim() || p.menge == null || p.netto == null));
  if (!b.pos.length || f) { if (!b.pos.length) b.pos.push(leerPos()); bdRows(); await meldung(f ? `Bei «${f.name || f.art || 'Position ohne Namen'}» fehlt Bezeichnung, Menge oder Preis.` : 'Mindestens eine Position erfassen.'); return false; }
  b.pos.forEach(p => { if (!p.abr) p.summe = posSumme(p); });
  if (!b.id) {
    b.id = b.nr ? bestId(b.lieferant, b.nr) : uid();
    if (Store.get('bestellungen', b.id)) { b.id = ''; await meldung(`Die Bestellung ${b.lieferant} ${b.nr} ist schon erfasst.`); return false; }
  }
  Store.put('bestellungen', b, { silent: true }); App.offen.add(b.id);
}

/* ---------- Ansicht Arbeiten & Verrechnungen ---------- */
function viewPosten() {
  const L = Store.all('posten').sort((a, b) => !!a.abr - !!b.abr || byDat(b, a)), off = abrPosten();
  const z = p => `<tr class="${p.abr ? 'done' : 'click'}" ${p.abr ? '' : `data-act="postenEdit" data-id="${esc(p.id)}"`}><td class="nowrap">${fmtDate(p.datum)}</td><td class="w">${esc(p.text)}${p.menge != null ? `<div class="nr">${fmtNum(p.menge)} ${esc(p.einh || '')} à ${chf(p.preis)}</div>` : ''}</td><td>${p.abr ? chip('abgerechnet ' + (Store.get('abrechnungen', p.abr)?.nr || ''), 'done') : p.betrag < 0 ? chip('Gutschrift', 'info') : chip('Belastung', 'ok')}</td><td class="n">${chf(p.betrag)}</td></tr>`;
  return { tb: '<h1>Arbeiten und Verrechnungen</h1><button class="btn primary" data-act="postenNeu">＋ Eintrag</button>', html: `<p class="muted erkl">Alles ausser Teilen: was du ${esc(wer())} zusätzlich belastest, und was du ihm gutschreibst (z. B. seine Arbeit an deinen Fahrzeugen).</p>
    ${L.length ? `<div class="panel tw"><table class="dtab"><thead><tr><th>Datum</th><th>Text</th><th></th><th class="n">Betrag</th></tr></thead><tbody>${L.map(z).join('')}</tbody><tfoot><tr><td colspan="3">Offen</td><td class="n">${chf(r2(off.reduce((s, p) => s + p.betrag, 0)))}</td></tr></tfoot></table></div>` : '<p class="empty">Noch keine Einträge.</p>'}` };
}
function postenDlg(id) {
  const p = Store.get('posten', id) || { datum: todayIso(), text: '', betrag: null, menge: null, einh: 'h', preis: null }, gut = !id || p.betrag < 0;
  openDlg(id ? 'Eintrag bearbeiten' : 'Neuer Eintrag', `<div class="chips fld"><label><input type="radio" name="art" value="-" ${gut ? 'checked' : ''}><span>Gutschrift an ${esc(wer())}</span></label><label><input type="radio" name="art" value="+" ${gut ? '' : 'checked'}><span>Belastung an ${esc(wer())}</span></label></div>
    <label class="fld"><span>Text</span><input class="input" name="text" list="dlText" value="${esc(p.text)}" required autofocus></label>${datList('dlText', Store.all('posten').map(x => x.text))}
    <div class="two"><label class="fld"><span>Datum</span><input class="input" type="date" name="datum" value="${esc(p.datum)}" required></label>
    <label class="fld"><span>Betrag CHF</span><input class="input" inputmode="decimal" name="betrag" value="${p.betrag != null && p.menge == null ? chf(Math.abs(p.betrag)) : ''}"></label></div>
    <p class="small muted">Oder statt des Betrags Menge und Ansatz, z. B. 4.5 h à 80.00:</p>
    <div class="three"><label class="fld"><span>Menge</span><input class="input" inputmode="decimal" name="menge" value="${fmtNum(p.menge)}"></label><label class="fld"><span>Einheit</span><input class="input" name="einh" value="${esc(p.einh || 'h')}"></label><label class="fld"><span>Ansatz CHF</span><input class="input" inputmode="decimal" name="preis" value="${chf(p.preis)}"></label></div>`,
    (id ? `<button type="button" class="btn danger" data-act="postenDel" data-id="${esc(id)}">Löschen</button>` : '') + DLG_FUSS, { onSubmit: async fd => {
      const m = num(fd.get('menge')), pr = num(fd.get('preis')), b = num(fd.get('betrag')), mit = m != null && pr != null;
      if (mit && b != null) { await meldung('Bitte entweder den Betrag oder Menge und Ansatz ausfüllen, nicht beides.'); return false; }
      if (!mit && b == null || (b ?? 0) < 0 || mit && (m < 0 || pr < 0)) { await meldung('Bitte einen positiven Betrag oder Menge und Ansatz eintragen. Ob es abgezogen wird, bestimmt die Wahl Gutschrift/Belastung.'); return false; }
      Store.put('posten', { id: id || uid(), datum: fd.get('datum'), text: fd.get('text').trim(), menge: mit ? m : null, einh: mit ? fd.get('einh').trim() : '', preis: mit ? pr : null, betrag: r2((fd.get('art') === '-' ? -1 : 1) * (mit ? m * pr : b)), abr: null }, { silent: true });
    } });
}

/* ---------- Ansicht Abrechnung ---------- */
function viewAbrechnung() {
  if (!App.abr.datum) App.abr.datum = todayIso();
  const B = abrBest(), P = abrPosten(), aus = App.aus, a = abrBauen({ ...App.abr, aus }), ohne = offene().filter(b => !wahl(b).length), rest = B.filter(b => !aus.has(b.id) && Math.abs(zusRest(b)) > 0.004);
  const cb = (id, t) => `<td class="cb"><input type="checkbox" data-in="aus" data-id="${esc(id)}" aria-label="${esc(t)}" ${aus.has(id) ? '' : 'checked'}></td>`;
  const zB = b => { const x = anteil(b); return `<tr class="${aus.has(b.id) ? 'off' : ''}">${cb(b.id, bTitel(b))}<td class="w">${esc(bTitel(b))}<div class="nr">${fmtDate(b.datum)} · ${x.n} von ${b.pos.length} Pos.</div></td><td class="n hm">${chf(x.waren)}</td><td class="n hm">${x.zus ? chf(x.zus) : ''}</td><td class="n hm">${b.versand ? `${chf(x.versand)}<div class="nr">${(x.anteil * 100).toFixed(1)} % von ${chf(b.versand)}</div>` : ''}</td><td class="n">${chf(x.total)}</td></tr>`; };
  const zP = p => `<tr class="${aus.has(p.id) ? 'off' : ''}">${cb(p.id, p.text)}<td class="w">${esc(p.text)}<div class="nr">${fmtDate(p.datum)}</div></td><td class="hm"></td><td class="hm"></td><td class="hm"></td><td class="n">${chf(p.betrag)}</td></tr>`;
  const F = Store.all('abrechnungen').sort((x, y) => String(y.nr).localeCompare(String(x.nr), 'de', { numeric: true }));
  const neu = B.length || P.length ? `<div class="panel"><h2>Neue Abrechnung für ${esc(Store.cfg().name || 'Abnehmer')}</h2>
      ${Store.cfg().name ? '' : '<div class="box warn">Name und Adresse des Empfängers fehlen noch. <button class="btn small" data-act="go" data-v="mehr">Eintragen</button></div>'}
      ${rest.length ? `<div class="box warn">Zuschläge noch nicht zugeteilt: ${rest.map(b => `${esc(bTitel(b))} (${chf(zusRest(b))})`).join(', ')}</div>` : ''}
      <div class="tw"><table class="dtab"><thead><tr><th class="cb"></th><th>Bestellung / Text</th><th class="n hm">Waren</th><th class="n hm">Zuschläge</th><th class="n hm">Versandanteil</th><th class="n">Total</th></tr></thead><tbody>${B.map(zB).join('')}${P.map(zP).join('')}</tbody>
      <tfoot><tr><td></td><td>Total ohne MWST</td><td class="hm"></td><td class="hm"></td><td class="hm"></td><td class="n">${chf(a.total)}</td></tr></tfoot></table></div>
      <div class="two" style="margin-top:12px"><label class="fld"><span>Datum der Abrechnung</span><input class="input" type="date" data-in="abrDatum" value="${esc(App.abr.datum)}"></label><label class="fld"><span>Bemerkung auf dem PDF (freiwillig)</span><input class="input" data-in="abrBem" value="${esc(App.abr.bem)}"></label></div>
      <div class="btns"><button class="btn" data-act="abrVorschau" ${a.best.length + a.posten.length ? '' : 'disabled'}>PDF-Entwurf ansehen</button><button class="btn primary" data-act="abrFertig" ${a.best.length + a.posten.length ? '' : 'disabled'}>Abschliessen und PDF laden</button></div></div>`
    : `<p class="empty">Nichts abzurechnen. Unter Bestellungen anhaken, was für ${esc(wer())} ist.</p>`;
  const ohneH = ohne.length ? `<div class="panel"><h2>Offene Bestellungen ohne Haken</h2><p>Diese kommen nicht auf die Abrechnung. Ist nichts davon für ${esc(wer())}, kannst du sie erledigen.</p>${ohne.map(b => `<div class="ohne"><span class="grow">${esc(bTitel(b))} <span class="muted">${fmtDate(b.datum)} · ${b.pos.length} Pos.</span></span><button class="btn small" data-act="zeig" data-id="${esc(b.id)}">Ansehen</button><button class="btn small" data-act="fertig" data-id="${esc(b.id)}">Erledigt</button></div>`).join('')}</div>` : '';
  const fr = F.length ? `<div class="panel"><h2>Abgeschlossene Abrechnungen</h2><div class="tw"><table class="dtab"><thead><tr><th>Nr.</th><th>Datum</th><th class="hm">Inhalt</th><th class="n">Total</th><th></th></tr></thead><tbody>${F.map(x => `<tr class="${x.storno ? 'done' : ''}"><td class="nowrap"><b>${esc(x.nr)}</b> ${x.storno ? chip('storniert', 'storno') : ''}</td><td class="nowrap">${fmtDate(x.datum)}</td><td class="hm">${x.best.length} Bestellungen${x.posten.length ? `, ${x.posten.length} Verrechnungen` : ''}</td><td class="n">${chf(x.total)}</td><td class="n"><button class="btn small" data-act="abrPdf" data-id="${esc(x.id)}">PDF</button> ${x.storno ? '' : `<button class="btn small danger" data-act="abrStorno" data-id="${esc(x.id)}">Stornieren</button>`}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  return { tb: '<h1>Abrechnung</h1>', html: neu + ohneH + fr };
}
let LOGO;
async function pdfLaden(a) {
  if (LOGO === undefined) { try { const r = await fetch('logo.jpg'); LOGO = r.ok ? jpgMasse(new Uint8Array(await r.arrayBuffer())) : undefined; } catch { /* offline ohne Zwischenspeicher: PDF ohne Logo */ } }
  if (!LOGO) toast('Logo nicht erreichbar: PDF ohne Briefkopf');
  const teil = s => String(s || '').replace(/[^\p{L}\d -]/gu, '').trim();
  download(`Abrechnung Teile ${[a.nr || 'Entwurf', teil((a.empf || '').split('\n')[0])].filter(Boolean).join(' ')}.pdf`, new Blob([abrPdf(a, LOGO)], { type: 'application/pdf' }));
}
async function abrAbschliessen() {
  const a = abrBauen({ ...App.abr, nr: naechsteNr(App.abr.datum), aus: App.aus });
  const rest = a.best.filter(x => Math.abs(zusRest(Store.get('bestellungen', x.id))) > 0.004);
  if (!await frage(`Abrechnung ${a.nr} über CHF ${chf(a.total)} abschliessen?\n\n${rest.length ? 'Achtung: Es sind noch nicht alle Zuschläge zugeteilt.\n\n' : ''}Die Positionen sind danach als abgerechnet gesperrt.`, { ok: 'Abschliessen', gefahr: false })) return;
  abrSpeichern(a); App.aus.clear(); App.abr = { datum: '', bem: '' }; App.render();
  await pdfLaden(a);
}

/* ---------- Ansicht Mehr ---------- */
function viewMehr() {
  const c = Store.cfg(), user = ls('tt_user'), n = k => Store.all(k).length;
  const conn = Auth.hasSession() ? `<p>Verbunden${user ? ' als <b>' + esc(user) + '</b>' : ''}. Daten: Dropbox › Apps › (Dropbox-App) › <b>${esc(Drive.path().slice(1))}</b></p><div class="btns"><button class="btn" data-act="sync">Jetzt synchronisieren</button><button class="btn danger" data-act="logout">Abmelden</button></div>`
    : '<p>Noch nicht angemeldet. Ist auf diesem Gerät schon ein anderes IM-Programm mit der Dropbox verbunden, wird diese Anmeldung übernommen.</p><div class="btns"><button class="btn primary" data-act="login">Mit Dropbox anmelden</button></div>';
  return { tb: '<h1>Mehr</h1>', html: `<div class="cols"><div>
    <div class="panel"><h2>Empfänger der Abrechnung</h2><label class="fld"><span>Name</span><input class="input" data-in="cfg" data-f="name" value="${esc(c.name)}" placeholder="Vorname Name"></label><label class="fld"><span>Adresse</span><textarea class="input" data-in="cfg" data-f="adresse" placeholder="Strasse Nr.&#10;PLZ Ort">${esc(c.adresse)}</textarea></label>
      <label class="fld"><span>Üblicher Rabatt bei Erfassung von Hand (%)</span><input class="input" inputmode="decimal" data-in="cfg" data-f="rabatt" value="${fmtNum(c.rabatt)}"></label></div>
    <div class="panel"><h2>Dropbox</h2>${conn}<p style="margin-top:12px">Für die Anmeldung direkt in diesem Programm muss diese Adresse in der Dropbox-App (App Console › Settings › Redirect URIs) eingetragen sein:</p><code class="mono">${esc(Auth.redirectUri())}</code></div>
  </div><div>
    <div class="panel"><h2>Daten</h2><p>${n('bestellungen')} Bestellungen · ${n('posten')} Arbeiten/Verrechnungen · ${n('abrechnungen')} Abrechnungen</p>
      <div class="btns"><button class="btn" data-act="excel">⬇ Alles als Excel</button><button class="btn" data-act="backup">⬇ Datensicherung (.json)</button><label class="btn">Wiederherstellen…<input type="file" accept=".json" data-in="restore" hidden></label></div>
      ${(Auth.hasSession() && sichLoad(p => Drive.loadPath(p), () => { if (App.view === 'mehr' && !App.busy()) App.render(); }), sichHtml('IM-Teile'))}</div>
    <div class="panel"><h2>Über</h2><p>IM-Teile v${APP_VERSION} (${APP_STAND}): Teilebestellungen aus den GRANIT-Bestätigungsmails übernehmen und abrechnen. Die Mails werden nur in diesem Gerät gelesen und nirgends hingesendet.</p><div class="btns"><button class="btn" data-act="reload">App neu laden</button></div></div>
  </div></div>` };
}
function excelAlles() {
  const nr = id => Store.get('abrechnungen', id)?.nr || '';
  download(`IM-Teile-Daten_${todayIso()}.xlsx`, xlsxBlob([
    { name: 'Positionen', rows: [['Lieferant', 'Bestellung', 'Datum', 'Artikel', 'Art.-Nr.', 'Menge', 'Brutto', 'Rabatt %', 'Netto', 'Summe', 'Zuschlag', 'Für ' + wer(), 'Abrechnung'], ...Store.all('bestellungen').sort(byDat).flatMap(b => b.pos.map(p => [b.lieferant, b.nr, fmtDate(b.datum), p.name, p.art, p.menge, p.brutto, p.rabatt, p.netto, p.summe, p.zus || '', p.ja ? 'ja' : '', nr(p.abr)]))] },
    { name: 'Verrechnungen', rows: [['Datum', 'Text', 'Menge', 'Einheit', 'Ansatz', 'Betrag', 'Abrechnung'], ...Store.all('posten').sort(byDat).map(p => [fmtDate(p.datum), p.text, p.menge, p.einh, p.preis, p.betrag, nr(p.abr)])] },
    { name: 'Abrechnungen', rows: [['Nr.', 'Datum', 'Total', 'Storniert'], ...Store.all('abrechnungen').map(a => [a.nr, fmtDate(a.datum), a.total, a.storno ? 'ja' : ''])] }]));
}
async function restore(file) {
  let d; try { d = JSON.parse(await file.text()); } catch { d = null; }
  if (!d || !Array.isArray(d.bestellungen)) { toast('Keine gültige Datensicherung von IM-Teile'); return; }
  if (!await frage(`Datensicherung mit ${d.bestellungen.filter(x => !x.del).length} Bestellungen wiederherstellen? Der aktuelle Stand wird ersetzt (auch in Dropbox).`)) return;
  const now = Date.now(), neu = { v: 1 };
  COLL.forEach(c => { const L = d[c] || [], ids = new Set(L.map(x => x.id)); neu[c] = [...L.map(x => ({ ...x, upd: now })), ...Store.data[c].filter(x => !ids.has(x.id)).map(x => ({ id: x.id, del: true, upd: now }))]; });
  Store.data = neu; Store.save(); Sync.schedule(100); App.render(); toast('Datensicherung wiederhergestellt');
}

/* ================= Ereignisse ================= */
const bAendern = (id, fn) => { const b = structuredClone(Store.get('bestellungen', id)); fn(b); Store.put('bestellungen', b); };
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-act]'); if (!t) return;
  const id = t.dataset.id;
  switch (t.dataset.act) {
    case 'go': App.go(t.dataset.v); break;
    case 'sync': if (!Auth.hasSession()) Auth.login(); else Sync.run(); break;
    case 'login': Auth.login(); break;
    case 'logout': if (await frage('Von Dropbox abmelden? Das gilt für alle IM-Programme auf diesem Gerät. Die Daten bleiben erhalten.')) Auth.logout(); break;
    case 'reload': location.reload(); break;
    case 'zoomIn': Zoom.by(1.15); break;
    case 'zoomOut': Zoom.by(1 / 1.15); break;
    case 'zoomReset': Zoom.set(Zoom.def()); break;
    case 'dlgClose': closeDlg(); break;
    case 'status': App.f.status = t.dataset.v; App.saveUi(); App.render(); break;
    case 'klapp': if (!App.f.q) { App.offen.has(id) ? App.offen.delete(id) : App.offen.add(id); App.render(); } break;
    case 'einfuegen': einfuegenDlg(); break;
    case 'bestNeu': bestDlg(); break;
    case 'bestEdit': bestDlg(id); break;
    case 'bdPlus': App.bd.pos.push(leerPos()); bdRows(); $$('#bdPos .name').pop().focus(); break;
    case 'bdMinus': App.bd.pos.splice(+t.dataset.i, 1); bdRows(); break;
    case 'bestDel': {
      const b = App.bd; if (b.pos.some(p => p.abr)) { await meldung('Diese Bestellung ist auf einer Abrechnung. Zuerst die Abrechnung stornieren.'); break; }
      if (await frage(`Bestellung ${bTitel(b)} mit ${b.pos.length} Positionen löschen?`)) { Store.remove('bestellungen', b.id); closeDlg(); } break;
    }
    case 'hinwOk': bAendern(id, b => { b.hinw = []; }); break;
    case 'fertig': bAendern(id, b => { b.fertig = true; }); toast('Erledigt, zu finden unter Bestellungen › Erledigt'); break;
    case 'wiederAuf': App.f.status = 'offen'; App.offen.add(id); bAendern(id, b => { b.fertig = false; }); break;
    case 'zeig': App.f.status = 'offen'; App.offen.add(id); App.go('bestellungen'); $(`[data-act="klapp"][data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' }); break;
    case 'postenNeu': postenDlg(); break;
    case 'postenEdit': postenDlg(id); break;
    case 'postenDel': if (await frage('Diesen Eintrag löschen?')) { Store.remove('posten', id); closeDlg(); } break;
    case 'abrVorschau': pdfLaden(abrBauen({ ...App.abr, aus: App.aus })); break;
    case 'abrFertig': abrAbschliessen(); break;
    case 'abrPdf': pdfLaden(Store.get('abrechnungen', id)); break;
    case 'abrStorno': { const a = Store.get('abrechnungen', id); if (await frage(`Abrechnung ${a.nr} über CHF ${chf(a.total)} stornieren?\n\nDie Positionen sind danach wieder offen und können neu abgerechnet werden.`)) abrStorno(id); break; }
    case 'excel': excelAlles(); break;
    case 'backup': download(`IM-Teile-Sicherung_${todayIso()}.json`, JSON.stringify(Store.data), 'application/json'); break;
  }
});
document.addEventListener('input', ev => {
  const t = ev.target, k = t.dataset?.in;
  if (k === 'bd') bdFeld(t);
  else if (k === 'abrBem') App.abr.bem = t.value;
  else if (k === 'q') { App.f.q = t.value; const p = t.selectionStart; App.render(); const n = $('[data-in="q"]'); n.focus(); n.setSelectionRange(p, p); }
});
document.addEventListener('change', async ev => {
  const t = ev.target, k = t.dataset?.in, { id, p } = t.dataset || {};
  switch (k) {
    case 'mails': { const F = [...t.files]; t.value = ''; einlesen(F); break; }
    case 'ja': bAendern(id, b => { b.pos.find(x => x.id === p).ja = t.checked; }); break;
    case 'jaAlle': bAendern(id, b => b.pos.forEach(x => { if (!x.abr) x.ja = t.checked; })); break;
    case 'zus': { const v = t.value.trim() ? num(t.value) : 0; if (v == null) { toast('Zuschlag ist keine gültige Zahl'); App.render(); break; } bAendern(id, b => { b.pos.find(x => x.id === p).zus = r2(v); }); break; }
    case 'aus': t.checked ? App.aus.delete(id) : App.aus.add(id); App.render(); break;
    case 'abrDatum': App.abr.datum = t.value || todayIso(); break;
    case 'cfg': { const v = t.dataset.f === 'rabatt' ? num(t.value) ?? 0 : t.value.trim(); Store.setCfg({ [t.dataset.f]: v }); toast('Gespeichert', 2000); break; }
    case 'restore': { const f = t.files[0]; t.value = ''; if (f) restore(f); break; }
  }
});
// Mails ziehen oder einfügen
const zieht = ev => [...(ev.dataTransfer?.types || [])].some(x => x === 'Files' || x === 'text/html' || x === 'text/plain');
document.addEventListener('dragover', ev => { if (!zieht(ev) || App.busy()) return; ev.preventDefault(); document.body.classList.add('zieht'); });
document.addEventListener('dragleave', ev => { if (!ev.relatedTarget) document.body.classList.remove('zieht'); });
document.addEventListener('drop', ev => { document.body.classList.remove('zieht'); if (!zieht(ev) || App.busy()) return; ev.preventDefault(); const Q = ausAblage(ev.dataTransfer); if (Q.length) einlesen(Q); });
document.addEventListener('paste', ev => {
  if (ev.target.id === 'mailTxt') { const h = ev.clipboardData.getData('text/html'); if (/Artikelnummer:/.test(h)) { ev.preventDefault(); ev.target.value = htmlText(h).trim(); } return; }
  if (App.busy() || App.view !== 'bestellungen' || ev.target.closest?.('input,textarea')) return;
  const Q = ausAblage(ev.clipboardData); if (Q.length) { ev.preventDefault(); einlesen(Q); }
});
$('#tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-view]'); if (b) App.go(b.dataset.view); });
window.addEventListener('online', () => Sync.run());
window.addEventListener('offline', () => Sync.setState('offline'));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Sync.run(); });
window.addEventListener('storage', ev => { if (ev.key === 'tt_data') { Store.load(); if (!App.busy()) App.render(); } });

/* ================= Ansichtszoom wie IM-Verwaltung: nur die Daten (--vz), nie das ganze Fenster ================= */
const Zoom = {
  def() { return innerWidth >= 700 ? 1.15 : 1; },
  get() { const z = parseFloat(ls('tt_vz')); return z >= 0.5 && z <= 2.5 ? z : this.def(); },
  set(z) { z = Math.round(Math.min(2.5, Math.max(0.5, z)) * 100) / 100; ls('tt_vz', Math.abs(z - this.def()) < 0.001 ? null : String(z)); this.apply(); },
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
  const tk = lsJson('tt_tok'); if (tk && tk.access === 'nas' && !IM_NAS.aktiv) ls('tt_tok', null); // Ersatz-Anmeldung aus dem Notbetrieb nicht weiterverwenden
  Store.load(); App.init();
  try { await Auth.handleRedirect(); } catch (e) { toast('Anmeldung fehlgeschlagen: ' + e.message, 6000); }
  App.render(); Sync.setState(); Sync.run();
  setInterval(() => { if (document.visibilityState === 'visible') Sync.run(); }, 5 * 60 * 1000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
