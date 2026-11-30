/* IM-Verwaltung – An IM-Faktura senden: Spritzen › Abrechnung, Verwaltung › Abrechnung, Erfassung je Eintrag (fkEntry/fkSend …)
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= An IM-Faktura senden (v139/v140) =================
   Aus Spritzen › Abrechnung (pro Kunde, Arbeit und Mittel zusammengefasst, Detailabrechnung als Beilage) und
   Verwaltung › Abrechnung (angekreuzte Einträge, je Eintrag eine Position) wird je Kunde eine Übergabe-Datei
   nach Dropbox /faktura-eingang/<id>.json gelegt. IM-Faktura übernimmt sie in den Rechnungsentwurf des Kunden (Reiter Entwürfe).
   Gesendete Aufträge werden «verrechnet» (o.fakt = {am, id}), Arbeitsgänge «abgerechnet» (jdabr-… mit fakt). */
const FAKT_PATH = '/faktura-eingang';
// v143: Hinweis «IM-F» in der Spalte Abgerechnet, wenn an IM-Faktura übermittelt (fakt = {am, id})
const faktMark = f => f ? ` <b class="faktm" title="An IM-Faktura übermittelt${f.am ? ' am ' + new Date(f.am).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }) : ''}">IM-F</b>` : '';
const PS_COLS = [['Datum', '', 'cd'], ['Parzelle / Kultur', ''], ['Position', ''], ['Menge', 'q', 'cm'], ['Einheit', '', 'ce'], ['Ansatz', 'chf', 'cp'], ['Betrag CHF', 'chf', 'cb']];
function fakturaKunde(k) { return { imvId: k.id || '', nr: k.nr || '', name: k.name || '', anrede: k.anrede || '', adresse: k.adresse || '', plz: k.plz || '', ort: k.ort || '', mail: k.mail || '', tel: k.tel || k.handy || '' }; }
const fakturaId = kid => 'imv-' + (kid || 'k') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function fakturaT(k, betreff) { return { v: 1, id: fakturaId(k.id), app: 'IM-Verwaltung', appVer: APP_VERSION, am: new Date().toISOString(), betreff, kunde: fakturaKunde(k), pos: [], beilage: null, refs: [] }; }
// Maschine eines Eintrags: aus dem Auftrag, sonst über den Namen aus MyJohnDeere, sonst über die Arbeitsart
function fakturaMasch(o, r) {
  const m = o && maschine(o.maschine); if (m) return m;
  const all = Store.all('maschinen'), nm = norm((r && r.maschine || '').split(', ')[0]);
  return (nm && all.find(x => norm(x.name) === nm || (x.kurz && norm(x.kurz) === nm))) || (r && r.arbeit && all.find(x => x.aktiv !== false && (x.arbeitsarten || []).includes(r.arbeit))) || {};
}
// Spritzauftrag als Zeilen (Arbeit + Mittel mit Zuschlag), Fläche fl
function fakturaSpray(o, k, fl) {
  const preisHa = (k.preisSpritze || 0) + (k.preisFahrer || 0) + (k.preisTraktor || 0), zu = k.zuschlag || 0, d = dOf(o);
  const parz = [aFeld(o), o.kultur].filter(Boolean).join(' · ');
  const arbeit = { menge: r2(fl), preis: preisHa, betrag: round05(fl * preisHa) };
  const mittel = prodList(o).map(p => { const pr = prodAt(prodOf(p), d) || {}, preis = pr.preis || 0, preisZ = round05(preis * zu + preis), menge = r2((p.menge || 0) * fl);
    return { name: p.name, zul: pr.zulassung || '', menge, einh: p.einheit || pr.einheit || prodUnit(p.name) || '', preis: preisZ, betrag: round05(menge * preisZ) }; });
  const rows = [[fmtDate(d, { day: '2-digit', month: '2-digit', year: '2-digit' }), parz, 'Arbeit Spritzen', arbeit.menge, 'ha', preisHa, arbeit.betrag],
    ...mittel.map(m => ['', '', m.name + (m.zul ? ` (${m.zul})` : ''), m.menge, m.einh, m.preis, m.betrag])];
  return { d, parz, preisHa, arbeit, mittel, rows };
}
// Mittel über mehrere Aufträge zusammenfassen (gleicher Name, Einheit und Ansatz)
function fakturaMittelSum(list) {
  const M = new Map(); list.forEach(m => { const key = m.name + '|' + m.einh + '|' + m.preis; const x = M.get(key) || { ...m, menge: 0 }; x.menge = r2(x.menge + m.menge); M.set(key, x); });
  return [...M.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
async function fakturaWrite(Ts) {
  if (!Auth.hasSession()) { toast('Für die Übergabe an IM-Faktura mit Dropbox anmelden.', 4000); return false; }
  for (const T of Ts) await Drive.writeJson(`${FAKT_PATH}/${T.id}.json`, T);
  return true;
}
// Gesendete markieren: Aufträge verrechnet, Arbeitsgänge abgerechnet
function fakturaMark(oids, jids, T) {
  const now = todayIso(), f = { am: T.am, id: T.id };
  const oc = oids.map(id => Store.get('auftraege', id)).filter(Boolean).map(o => ({ ...o, status: 'verrechnet', verrechnetAm: o.verrechnetAm || now, fakt: f }));
  const ec = jids.map(j => ({ ...(jdbAbr(j) || {}), id: JDB_ABR + j, jdabr: true, am: (jdbAbr(j) || {}).am || now, fakt: f }));
  if (ec.length) Store.putMany('einstellungen', ec);
  if (oc.length) Store.putMany('auftraege', oc);
}
const faktErr = e => toast('Senden an IM-Faktura fehlgeschlagen: ' + (e && e.message || e), 6000);

/* ---------- Spritzen › Abrechnung: pro Kunde, zusammengefasst ---------- */
function fakturaSpritzT(b, von, bis, L) {
  const T = fakturaT(b.k, 'Spritzarbeiten'), bb = billingFor(b.k, L.map(r => ({ a: r.a, fl: r.fl }))), [d1, d2] = billSpan(bb); // v156: tatsächliches erstes/letztes Spritzdatum statt Filterzeitraum
  const f2 = d => fmtDate(d, { day: '2-digit', month: '2-digit', year: 'numeric' }), zr = d1 === d2 ? f2(d1) : `${f2(d1)} – ${f2(d2)}`;
  // v158: Spritzarbeiten als Art. 30, Preis/ha aus den Stammdaten der IM-Verwaltung (Spritzpreise des Kunden); ohne Spritzpreis 1 × Total Arbeit
  const ha = r2(bb.rows.reduce((s, r) => s + r.fl, 0)), mitHa = !!bb.preisHa;
  T.pos.push({ kind: 'arbeit', art: SPRITZ_ART, bez: 'Spritzarbeiten', von: d1, bis: d2, bem: `${zr} gemäss Abrechnung (Beilage)`, grp: 'Spritzarbeiten', menge: mitHa ? ha : 1, einh: mitHa ? 'ha' : '', preis: mitHa ? bb.preisHa : r2(bb.tA) });
  const P = fakturaPsTeil(bb, von, bis); T.pos.push(...P.pos); T.beilage = P.beilage;
  T.refs = L.map(r => ({ app: 'imv', id: r.a.id, nr: r.a.nr || '' }));
  return T;
}
async function fakturaSpritzSend(all) {
  const S = App.spray, ks = all ? billKunden(S).map(k => k.id) : [S.ak];
  const bs = ks.map(id => billing(id, S.av, S.ab, S.ag)).filter(b => b.rows.length);
  const sel = bs.map(b => ({ b, L: b.rows.filter(r => statusOf(r.a) === 'erledigt') })).filter(x => x.L.length);
  if (!sel.length) {
    if (all || !bs.length) { toast('Keine offenen (erledigten, nicht verrechneten) Spritzaufträge im Zeitraum.', 4000); return; }
    if (!await frage('Alle Aufträge dieser Abrechnung sind schon verrechnet. Trotzdem alle an IM-Faktura senden?')) return;
    sel.push({ b: bs[0], L: bs[0].rows });
  }
  const n = sel.reduce((s, x) => s + x.L.length, 0), dop = sel.reduce((s, x) => s + x.L.filter(r => r.a.fakt).length, 0);
  const ohne = sel.filter(x => !x.b.preisHa).map(x => x.b.k.name);
  if (!await frage(`${n} ${n === 1 ? 'Spritzauftrag' : 'Spritzaufträge'} von ${sel.length} ${sel.length === 1 ? 'Kunde' : 'Kunden'} an IM-Faktura senden?\n\nJe Kunde: Arbeit und Mittel zusammengefasst, die Detailabrechnung als Beilage. Die Aufträge werden danach «verrechnet».`
    + (dop ? `\n\n⚠ ${dop} davon wurden schon einmal gesendet.` : '') + (ohne.length ? `\n\n⚠ Ohne Spritzpreise: ${ohne.join(', ')}` : ''))) return;
  try {
    const Ts = sel.map(x => fakturaSpritzT(x.b, S.av, S.ab, x.L)); if (!await fakturaWrite(Ts)) return;
    sel.forEach((x, i) => fakturaMark(x.L.map(r => r.a.id), [], Ts[i]));
    toast(`📤 ${n} ${n === 1 ? 'Auftrag' : 'Aufträge'} an IM-Faktura gesendet (${sel.length} ${sel.length === 1 ? 'Kunde' : 'Kunden'})`, 4000); App.render();
  } catch (e) { faktErr(e); }
}

/* ---------- Verwaltung › Abrechnung: angekreuzte Einträge ---------- */
function fakturaAbrT(k, rows) {
  const T = fakturaT(k, 'Lohnarbeiten'), ps = [];
  rows.forEach(r => {
    const o = r.oid ? Store.get('auftraege', r.oid) : null, dt = fmtDate(r.d, { day: '2-digit', month: '2-digit', year: '2-digit' });
    if (o && isSpray(o)) {
      const x = fakturaSpray(o, k, r.ha ?? flOf(o)), m = fakturaMasch(o, r);
      T.pos.push({ kind: 'arbeit', art: m.artNr || '', bez: `${dt} Spritzen${x.parz ? ' – ' + x.parz : ''}`, grp: 'Spritzarbeiten', menge: x.arbeit.menge, einh: 'ha', preis: x.preisHa || null });
      ps.push({ a: o, fl: r.ha ?? flOf(o) }); return;
    }
    const m = fakturaMasch(o, r), einh = m.einheit === 'h' ? 'h' : 'ha';
    const menge = einh === 'h' ? (r.std ?? r.dauer ?? null) : r.ha;
    const txt = [r.arbeit, r.kultur].filter(Boolean).join(', ') + (r.feld ? ' – ' + r.feld : '');
    T.pos.push({ kind: 'arbeit', art: m.artNr || '', bez: `${dt} ${txt}`, grp: r.arbeit || '', menge: menge != null ? r2(menge) : null, einh, preis: m.ansatz ?? null });
  });
  if (ps.length) { const P = fakturaPsTeil(billingFor(k, ps)); T.pos.push(...P.pos); T.beilage = P.beilage; }
  T.refs = rows.flatMap(abRefs);
  return T;
}
/* v144: Sendefenster – vor dem Senden je Eintrag Menge, Artikel, Preis und Bemerkung (Kultur) bearbeiten, je Kunde den Kunden in IM-Faktura wählen;
   bei Dreschen/Ernte zusätzlich Strohhäckseln (Fläche = Auftragsfläche, änderbar). Kunden und Artikel aus /faktura.json (nur lesen). */
const isDresch = s => /dresch|ernte|mähdrusch/i.test(s || '');
let _fkCache = null, _fkAt = 0;
async function fkLoad(force) {
  if (!force && _fkCache && _fkCache.ok && Date.now() - _fkAt < 120000) return _fkCache;
  try { const d = await Drive.readJson('/faktura.json'); _fkCache = { ok: !!d, kunden: ((d && d.kunden) || []).filter(x => !x.del && x.aktiv !== false).sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')), artikel: ((d && d.artikel) || []).filter(x => !x.del).sort((a, b) => String(a.artNr).localeCompare(String(b.artNr), 'de', { numeric: true })) }; _fkAt = Date.now(); return _fkCache; }
  catch { return { ok: false, kunden: [], artikel: [] }; }
}
/* ---------- v146: Erfassung für IM-Faktura je Eintrag (gemeinsam: Sendefenster und Abrechnung › Eintrag) ----------
   Entwurf in «einstellungen» fkpos-<Auftrag-ID|Arbeitsgang-ID> – nur Abweichungen von der Vorgabe; nach dem Senden gelöscht.
   Vorgabe Artikel: genau ein Artikel der Arbeit zugewiesen (IM-Faktura «Arbeiten in der IM-Verwaltung») → dieser; mehrere → leer; keiner → Art.-Nr. der Maschine. */
const FKP = 'fkpos-', fkKey = r => FKP + (r.gid || r.oid || r.jid);
// v164: Bezüge je Teil (verknüpfte Einträge haben mehrere Aufträge/Arbeitsgänge)
const abRefs = r => r.gid ? [...abOids(r).map(id => ({ app: 'imv', id, jd: '', nr: (Store.get('auftraege', id) || {}).nr || '' })), ...abJids(r).map(jd => ({ app: 'imv', id: '', jd, nr: '' }))]
  : [{ app: 'imv', id: r.oid || '', jd: r.jid || '', nr: r.nr || '' }];
const FK_KEYS = ['fk', 'menge', 'einh', 'art', 'preis', 'bem', 'stroh', 'strohHa', 'strohArt', 'strohPreis', 'zusatz'];
const fkArtOf = (FK, nr) => nr ? FK.artikel.find(a => String(a.artNr) === String(nr)) || null : null;
const fkAssigned = (FK, arbs) => { const ks = arbs.filter(Boolean).map(norm); return FK.artikel.filter(a => a.aktiv !== false && (a.arbeiten || []).some(x => ks.includes(norm(x)))); };
const fkArtFor = (FK, arbs, all) => { const A = FK.artikel.filter(a => a.aktiv !== false), F = arbs ? fkAssigned(FK, arbs) : []; return all || !arbs || !F.length ? A : F; };
function fkArtOpts(FK, cur, arbs, all) {
  const lst = fkArtFor(FK, arbs, all), c = fkArtOf(FK, cur);
  return `<option value="">— ohne Artikel —</option>${cur && !c ? `<option value="${esc(cur)}" selected>${esc(cur)} (nicht in IM-Faktura)</option>` : ''}${(c && !lst.includes(c) ? [c, ...lst] : lst).map(a => `<option value="${esc(a.artNr)}" ${String(a.artNr) === String(cur) ? 'selected' : ''}>${esc(a.artNr)} ${esc(a.bez || '')}${a.preis != null ? ` (${fmtNum(a.preis)}/${esc(a.einheit || '')})` : ''}</option>`).join('')}`;
}
function fkKundeOf(FK, k) { return FK.kunden.find(x => k.id && (x.imvIds || []).includes(k.id)) || (k.nr && FK.kunden.find(x => String(x.nr || '') === String(k.nr))) || FK.kunden.find(x => norm(x.name) === norm(k.name)) || null; }
function fkDefaults(FK, r, k) {
  const o = r.oid ? Store.get('auftraege', r.oid) : null, spray = !!(o && isSpray(o)), m = fakturaMasch(o, r), arbs = [r.arbeit, o && o.arbeit].filter(Boolean);
  const as = spray ? [] : fkAssigned(FK, arbs), a1 = as.length === 1 ? as[0] : null;
  let einh = spray ? 'ha' : m.einheit === 'h' ? 'h' : 'ha'; const menge = einh === 'h' ? (r.std ?? r.dauer ?? null) : r.ha;
  const art = spray ? SPRITZ_ART : a1 ? a1.artNr : as.length > 1 ? '' : (m.artNr || ''); // v158: Spritzarbeiten = Art. 30 in IM-Faktura
  const preis = spray ? (fakturaSpray(o, k, r.ha ?? flOf(o)).preisHa || null) : a1 && a1.preis != null ? a1.preis : (m.ansatz ?? (fkArtOf(FK, art) || {}).preis ?? null);
  if (a1 && a1.einheit && !spray) einh = a1.einheit;
  const sa = fkAssigned(FK, ['Strohhäckseln']), s1 = sa.length === 1 ? sa[0] : sa.length ? null : FK.artikel.find(a => /stroh/i.test(a.bez || '') && /häck|hack/i.test(a.bez || '')) || null;
  const fk0 = fkKundeOf(FK, k);
  return { o, spray, arbs, dresch: isDresch(r.arbeit) || !!(o && isDresch(o.arbeit)), fk: fk0 ? fk0.id : '',
    menge: menge != null ? r2(menge) : null, einh, art, preis, bem: r.kultur || '',
    stroh: !!(o && o.stroh), strohHa: (o && o.strohHa) ?? (r.ha != null ? r2(r.ha) : null), strohArt: s1 ? s1.artNr : '', strohPreis: s1 ? s1.preis ?? null : null, zusatz: [] };
}
function fkEntry(FK, r, k) { const d = fkDefaults(FK, r, k), s = Store.get('einstellungen', fkKey(r)); d.def = { ...d }; if (s) FK_KEYS.forEach(x => { if (s[x] !== undefined) d[x] = s[x]; }); return d; }
function fkSave(r, d) { // nur Abweichungen von der Vorgabe speichern
  const rec = { id: fkKey(r), fkpos: true, am: todayIso() }; FK_KEYS.forEach(x => { if (JSON.stringify(d[x] ?? null) !== JSON.stringify(d.def[x] ?? null)) rec[x] = d[x]; });
  const cur = Store.get('einstellungen', rec.id);
  if (Object.keys(rec).length > 3) { if (!cur || FK_KEYS.some(x => JSON.stringify(cur[x]) !== JSON.stringify(rec[x]))) Store.put('einstellungen', rec); }
  else if (cur) Store.put('einstellungen', { id: rec.id, del: true });
}
function fkRowsHtml(FK, j, r, d, all, title) {
  const n = f => `${f}_${j}`, nm = f => `name="${n(f)}"`;
  const num = (f, v) => `<input class="input fkn" ${nm(f)} inputmode="decimal" value="${v ?? ''}">`, txt = (f, v, ph = '', w = '') => `<input class="input" ${nm(f)} value="${esc(v ?? '')}" placeholder="${esc(ph)}"${w ? ` style="width:${w}"` : ''}>`;
  const sel = (f, cur, arbs, extra = '') => `<select class="input fka" ${nm(f)} data-arb="${esc((arbs || []).join('|'))}" ${extra}>${fkArtOpts(FK, cur, arbs, all)}</select>`;
  return `<tr class="fkr" data-j="${j}"><td>${title}${d.spray ? '<div class="nr">Pflanzenschutzmittel werden mit der Fläche berechnet</div>' : ''}</td><td class="r">${num('m', d.menge)}</td><td>${txt('e', d.einh, '', '52px')}</td>
      <td>${sel('a', d.art, d.arbs, `data-p="${n('p')}" data-e="${n('e')}"`)}</td><td class="r">${num('p', d.preis)}</td><td class="r fkb"></td><td>${txt('b', d.bem, 'z. B. Kultur')}</td><td></td></tr>
    ${d.dresch ? `<tr class="fkr fkstroh" data-j="${j}"><td><label class="tog"><input type="checkbox" ${nm('s')} ${d.stroh ? 'checked' : ''}> + Strohhäckseln</label></td><td class="r">${num('sm', d.strohHa)}</td><td>ha</td>
      <td>${sel('sa', d.strohArt, ['Strohhäckseln'], `data-p="${n('sp')}"`)}</td><td class="r">${num('sp', d.strohPreis)}</td><td class="r fkb"></td><td class="nr">Fläche aus dem Auftrag, änderbar</td><td></td></tr>` : ''}
    ${(d.zusatz || []).map((z, i) => `<tr class="fkr fkz" data-j="${j}" data-z="${i}"><td class="nr">Zusatzartikel</td><td class="r">${num('zm' + i, z.menge)}</td><td>${txt('ze' + i, z.einh, '', '52px')}</td>
      <td>${sel('za' + i, z.art, null, `data-p="${n('zp' + i)}" data-e="${n('ze' + i)}"`)}</td><td class="r">${num('zp' + i, z.preis)}</td><td class="r fkb"></td><td>${txt('zb' + i, z.bem, 'Bemerkung')}</td>
      <td><button type="button" class="btn small fkzdel" data-j="${j}" data-z="${i}" title="Zusatzartikel entfernen">✕</button></td></tr>`).join('')}
    <tr class="fkadd" data-j="${j}"><td colspan="8"><button type="button" class="btn small fkzadd" data-j="${j}">＋ Artikel (z. B. Saatgut, Schneckenkorn)</button></td></tr>`;
}
const FK_HEAD = '<thead><tr><th>Eintrag</th><th class="r">Menge</th><th>Einh.</th><th>Artikel</th><th class="r">Preis</th><th class="r">Betrag</th><th>Bemerkung (auf der Rechnung)</th><th></th></tr></thead>';
function fkRead(F, j, d) {
  const g = f => F.querySelector(`[name="${f}_${j}"]`), v = f => g(f) ? num(g(f).value) : null, t = f => g(f) ? g(f).value.trim() : '';
  const x = { ...d, menge: v('m'), einh: t('e') || 'ha', art: t('a'), preis: v('p'), bem: t('b') };
  if (d.dresch) Object.assign(x, { stroh: !!(g('s') && g('s').checked), strohHa: v('sm'), strohArt: t('sa'), strohPreis: v('sp') });
  x.zusatz = [...F.querySelectorAll(`tr.fkz[data-j="${j}"]`)].map(tr => { const i = tr.dataset.z; return { art: t('za' + i), menge: v('zm' + i), einh: t('ze' + i), preis: v('zp' + i), bem: t('zb' + i) }; });
  return x;
}
// v151: Position mit Datum (Auftragsdatum), Bezeichnung = Titel des Artikels in IM-Faktura, Bemerkung als eigene Zeile darunter (v152: ohne Feldnamen – intern, verwirrt Kunden; Vorgabe = Kultur)
function fkPos(FK, r, d, k) {
  const bem = (...x) => x.filter(Boolean).join(' · '), aBez = (nr, alt) => ((fkArtOf(FK, nr) || {}).bez) || alt, pos = [], ps = [];
  const gid = 'g' + Math.random().toString(36).slice(2, 10); // v157: Zusatzleistungen (Strohhäckseln, Zusatzartikel) gehören in IM-Faktura sichtbar zu ihrem Auftrag
  if (d.spray && d.o) { // Mittel kommen gesammelt als ein Posten Art. 52 (fkSend), Detail als Abrechnung Spritzarbeiten
    pos.push({ kind: 'arbeit', gid, art: d.art, datum: r.d || '', bez: aBez(d.art, 'Spritzen'), bem: bem(d.bem), kultur: r.kultur || '', grp: 'Spritzarbeiten', menge: d.menge, einh: d.einh, preis: d.preis });
    ps.push({ a: d.o, fl: d.menge ?? 0 });
  } else pos.push({ kind: 'arbeit', gid, art: d.art, datum: r.d || '', bez: aBez(d.art, r.arbeit || 'Arbeit'), bem: bem(d.bem), kultur: r.kultur || '', /* v159: Kultur separat – IM-Faktura blendet sie je Artikel aus */ grp: r.arbeit || '', menge: d.menge, einh: d.einh, preis: d.preis });
  if (d.dresch && d.stroh) pos.push({ kind: 'arbeit', zuGid: gid, art: d.strohArt, bez: aBez(d.strohArt, 'Strohhäckseln'), bem: '', grp: 'Strohhäckseln', menge: d.strohHa, einh: 'ha', preis: d.strohPreis });
  (d.zusatz || []).filter(z => z.art || z.bem || z.menge != null).forEach(z => { const a = fkArtOf(FK, z.art); // Zusatzartikel ohne Datum
    pos.push({ kind: 'ware', zuGid: gid, art: z.art, bez: (a && a.bez) || z.bem || 'Zusatzartikel', bem: a ? z.bem : '', grp: (a && a.bez) || '', menge: z.menge, einh: z.einh || (a && a.einheit) || '', preis: z.preis }); });
  return { pos, ps };
}
// v150: Ohne Artikel keine Übergabe – fehlende Artikel melden und im Formular rot markieren
function fkMissing(FK, items) {
  const L = []; items.forEach(x => fkPos(FK, x.r, x.d, x.k).pos.forEach(p => { if ((p.kind === 'arbeit' || p.kind === 'ware') && !p.art) L.push(`${x.k.name || x.r.kunde || '–'}: ${p.datum ? fmtDate(p.datum, { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' : ''}${p.bez}${p.bem ? ' (' + p.bem + ')' : ''}`); })); return L;
}
function fkMarkMissing(F) {
  let n = 0; F.querySelectorAll('select.fka').forEach(sl => { const tr = sl.closest('tr'), cb = tr && tr.querySelector('input[type=checkbox]');
    const leer = tr && tr.classList.contains('fkz') && ![...tr.querySelectorAll('input')].some(i => i.value.trim()) && !sl.value;
    const miss = !sl.value && (!cb || cb.checked) && !leer; (sl.closest('.combo') || sl).classList.toggle('fkmiss', miss); if (miss) n++; }); return n;
}
const fkMissMsg = L => `Bitte zuerst einen Artikel wählen – ohne Artikel kann nicht an IM-Faktura übertragen werden:\n\n${L.slice(0, 12).map(x => '• ' + x).join('\n')}${L.length > 12 ? `\n… und ${L.length - 12} weitere` : ''}`;
// Felder verdrahten: Betrag, Artikelwechsel (Preis/Einheit), Zusatzartikel hinzufügen/entfernen, «alle Artikel»
function fkWire(F, FK, ent, onChange) { // ent: j → { r, d, title }
  const betr = () => F.querySelectorAll('tr.fkr').forEach(tr => { const td = tr.querySelector('.fkb'); if (!td) return; const cb = tr.querySelector('input[type=checkbox]'), on = !cb || cb.checked;
    const ins = [...tr.querySelectorAll('input.fkn')], m = num(ins[0] && ins[0].value), p = num(ins[1] && ins[1].value);
    td.textContent = on && m != null && p != null ? fmtNum(round05(m * p)) : on ? '–' : ''; td.classList.toggle('warnc', on && (m == null || p == null)); });
  const all = () => !!(F.querySelector('[data-fkall]') || {}).checked;
  const rerender = j => { const e = ent[j], tb = F.querySelector(`tbody.fkent[data-j="${j}"]`); if (!tb) return; tb.innerHTML = fkRowsHtml(FK, j, e.r, e.d, all(), e.title); betr(); };
  F.addEventListener('input', () => { betr(); onChange && onChange(); });
  F.addEventListener('change', e => {
    if (e.target.matches('[data-fkall]')) { F.querySelectorAll('select.fka').forEach(sl => { const v = sl.value, arb = sl.dataset.arb; sl.innerHTML = fkArtOpts(FK, v, arb ? arb.split('|') : null, e.target.checked); sl.value = v; }); return; }
    const a = e.target.closest('select.fka'); if (a) { const x = fkArtOf(FK, a.value); if (x) { if (x.preis != null && a.dataset.p) F.querySelector(`[name="${a.dataset.p}"]`).value = x.preis; if (a.dataset.e && x.einheit) F.querySelector(`[name="${a.dataset.e}"]`).value = x.einheit; } }
    betr(); if (F.querySelector('.fkmiss')) fkMarkMissing(F); onChange && onChange();
  });
  // Auswahlliste nach oben öffnen, wenn unten im Fenster zu wenig Platz ist
  F.addEventListener('focusin', e => { const c = e.target.closest('.fktab .combo'); if (!c) return; const sc = c.closest('.db, .dlg-body, form') || document.body;
    const r = c.getBoundingClientRect(), b = Math.min(window.innerHeight, sc.getBoundingClientRect().bottom); c.classList.toggle('combo-up', b - r.bottom < 260 && r.top - sc.getBoundingClientRect().top > 260); });
  F.addEventListener('click', async e => {
    const add = e.target.closest('.fkzadd'), del = e.target.closest('.fkzdel'); if (!add && !del) return; e.preventDefault();
    const j = (add || del).dataset.j, en = ent[j]; en.d = fkRead(F, j, en.d);
    if (del) { const z = (en.d.zusatz || [])[+del.dataset.z] || {}, a = (FK && fkArtOf(FK, z.art)) || {};
      if ((z.art || z.bem || +z.preis) && !await frage(`Zusatzartikel ${[z.art, a.bez].filter(Boolean).join(' ') || ''}${z.bem ? ' (' + z.bem + ')' : ''} wirklich entfernen?`)) return; }
    if (add) en.d.zusatz = [...(en.d.zusatz || []), { art: '', menge: en.d.menge, einh: '', preis: null, bem: '' }]; else en.d.zusatz.splice(+del.dataset.z, 1);
    rerender(j); onChange && onChange();
  });
  betr();
}
// Übergaben bauen (je Kunde in IM-Faktura bzw. IMV-Kunde), schreiben, markieren
async function fkSend(FK, items, einzeln) { // items: [{ r, d, k }]
  if (fkMissing(FK, items).length) { toast('Ohne Artikel kann nicht an IM-Faktura übertragen werden.', 5000); return false; }
  const G = groupBy(items, x => (x.d.fk || '') + '|' + (x.k.id || '?' + norm(x.k.name)));
  const Ts = G.map(([, l]) => {
    const k = l[0].k, T = fakturaT(k, 'Lohnarbeiten'), fkId = l[0].d.fk, ps = [];
    if (fkId) { const f = FK.kunden.find(x => x.id === fkId); T.kunde.fkId = fkId; if (f) { T.kunde.name = f.name; T.kunde.nr = f.nr || T.kunde.nr; } }
    l.forEach(x => { const P = fkPos(FK, x.r, x.d, k); T.pos.push(...P.pos); ps.push(...P.ps); });
    if (ps.length) { const P = fakturaPsTeil(billingFor(k, ps)); T.pos.push(...P.pos); T.beilage = P.beilage; }
    T.refs = l.flatMap(x => abRefs(x.r));
    return T;
  });
  const oc = items.filter(x => x.d.o && x.d.dresch).map(x => { const o = { ...Store.get('auftraege', x.d.o.id) }; const was = JSON.stringify([o.stroh, o.strohHa]);
    if (x.d.stroh) { o.stroh = true; if (x.d.strohHa != null && x.d.strohHa !== r2(x.r.ha ?? -1)) o.strohHa = x.d.strohHa; else delete o.strohHa; } else { delete o.stroh; delete o.strohHa; }
    return JSON.stringify([o.stroh, o.strohHa]) !== was ? o : null; }).filter(Boolean);
  try {
    if (!await fakturaWrite(Ts)) return false;
    if (oc.length) Store.putMany('auftraege', oc);
    G.forEach(([, l], i) => fakturaMark(l.flatMap(x => abOids(x.r)), l.flatMap(x => abJids(x.r)), Ts[i]));
    const del = items.filter(x => Store.get('einstellungen', fkKey(x.r))).map(x => ({ id: fkKey(x.r), del: true })); if (del.length) Store.putMany('einstellungen', del);
    toast(`📤 ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'} an IM-Faktura gesendet (${G.length} ${G.length === 1 ? 'Übergabe' : 'Übergaben'})`, 4000); App.render();
    return true;
  } catch (e) { faktErr(e); return false; }
}
const fkTitle = (r, o) => { const sent = (o && o.fakt) || abSent(r);
  return `${esc(fmtDate(r.d, { day: '2-digit', month: '2-digit', year: '2-digit' }))}${r.dBis && r.dBis !== r.d ? ' – ' + esc(abD(r.dBis)) : ''} ${esc(r.arbeit || '')}${r.gid ? ` <span class="chip small" title="verknüpfter Auftrag">🔗 ${r.n} Teile</span>` : ''}${r.feld ? ' – ' + esc(r.feld) : ''}${sent ? ' <span class="chip warn small" title="wurde schon einmal an IM-Faktura gesendet">schon gesendet</span>' : r.abr ? ' <span class="chip small">abgerechnet</span>' : ''}`; };
const fkKundeSel = (FK, name, cur) => `<select class="input" name="${name}"><option value="">${FK.ok ? '— automatisch zuordnen bzw. neu anlegen —' : '— IM-Faktura nicht lesbar: automatisch —'}</option>${FK.kunden.map(x => `<option value="${esc(x.id)}" ${x.id === cur ? 'selected' : ''}>${esc(x.name)}${x.nr ? ' · ' + esc(x.nr) : ''}${x.ort ? ' · ' + esc(x.ort) : ''}</option>`).join('')}</select>`;
const fkAllBox = FK => FK.artikel.length ? `<label class="tog fkall"><input type="checkbox" data-fkall> Alle Artikel anzeigen <span class="nr">(sonst nur die Artikel, die in IM-Faktura der Arbeit zugewiesen sind)</span></label>` : '';
const fkHint = FK => FK.ok ? '' : '<div class="hint warn" style="margin-bottom:8px">IM-Faktura-Daten (faktura.json) konnten nicht gelesen werden – Kunde und Artikel werden in IM-Faktura zugeordnet.</div>';

async function fakturaAbrSend(einzeln) { // Sendefenster für angekreuzte Einträge (oder einen einzelnen aus dem Bericht)
  const S = App.abrSel || new Set(), rows = einzeln ? [einzeln] : abList().filter(r => S.has(r.id)); if (!rows.length) return false;
  if (!Auth.hasSession()) { toast('Für die Übergabe an IM-Faktura mit Dropbox anmelden.', 4000); return false; }
  toast('Kunden und Artikel aus IM-Faktura werden geladen …', 1500);
  const FK = await fkLoad(), G = groupBy(rows, r => r.kid || '?' + norm(r.kunde)), ent = {};
  const body = G.map(([kid, l], gi) => {
    const k = Store.get('kunden', kid) || { id: '', name: l[0].kunde || '' };
    l.forEach((r, i) => { const j = gi + '-' + i, d = fkEntry(FK, r, k); ent[j] = { r, d, k, gi, title: fkTitle(r, d.o) }; });
    const fk0 = ent[gi + '-0'].d.fk;
    return `<div class="fkgrp"><div class="fkhead"><b>${esc(k.name || '–')}</b>${k.id ? '' : ' <span class="nr">(nicht in den Stammdaten)</span>'}
      <label class="fld fkk"><span>Kunde in IM-Faktura</span>${fkKundeSel(FK, 'fk_' + gi, fk0)}</label></div>
      <div class="tscroll"><table class="btab fktab">${FK_HEAD}${l.map((r, i) => { const j = gi + '-' + i; return `<tbody class="fkent" data-j="${j}">${fkRowsHtml(FK, j, r, ent[j].d, false, ent[j].title)}</tbody>`; }).join('')}</table></div></div>`;
  }).join('');
  Dlg.open(`An IM-Faktura senden – ${rows.length} ${rows.length === 1 ? 'Eintrag' : 'Einträge'}`, fkHint(FK) + fkAllBox(FK) + body + '<p class="nr">Je Kunde eine Übergabe; sie erscheint in IM-Faktura unter Entwürfe. Die Bemerkung steht als zweite Zeile unter der Position. Danach werden die Einträge als abgerechnet markiert.</p>',
    `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">📤 Senden</button>`, fd => {
      const items = Object.entries(ent).map(([j, e]) => { const d = fkRead(Dlg.form, j, e.d); d.fk = String(fd.get('fk_' + e.gi) || ''); return { r: e.r, d, k: e.k }; });
      const miss = fkMissing(FK, items); if (miss.length) { fkMarkMissing(Dlg.form); meldung(fkMissMsg(miss)); return false; }
      fkSend(FK, items, einzeln).then(ok => { if (ok) { if (!einzeln) S.clear(); Dlg.close(); } });
      return false;
    });
  Dlg.el.classList.add('dlgwide');
  fkWire(Dlg.form, FK, ent);
  return true;
}
// Abschnitt «Für IM-Faktura» im Fenster «Abrechnung – Eintrag»: Erfassung wird als Entwurf gespeichert, Senden direkt von hier
async function fkDetailFill(box, r) {
  const k = Store.get('kunden', r.kid) || { id: '', name: r.kunde || '' };
  if (!Auth.hasSession()) { box.innerHTML = '<p class="nr">Für IM-Faktura mit Dropbox anmelden.</p>'; return; }
  const FK = await fkLoad(); if (!box.isConnected) return;
  const d = fkEntry(FK, r, k), ent = { e0: { r, d, k, title: 'Arbeit' + (d.spray ? ' Spritzen' : '') } };
  box.innerHTML = `${fkHint(FK)}<div class="fkhead"><label class="fld fkk"><span>Kunde in IM-Faktura</span>${fkKundeSel(FK, 'fk_det', d.fk)}</label>${fkAllBox(FK)}</div>
    <div class="tscroll"><table class="btab fktab">${FK_HEAD.replace('<th>Eintrag</th>', '<th></th>')}<tbody class="fkent" data-j="e0">${fkRowsHtml(FK, 'e0', r, d, false, ent.e0.title)}</tbody></table></div>
    <p class="nr" style="margin:6px 0 0">Wird als Entwurf gespeichert und mit «📤 An IM-Faktura» übertragen.</p>`;
  let tm = 0; const save = () => { clearTimeout(tm); tm = setTimeout(() => { if (!box.isConnected) return; const x = fkRead(box, 'e0', ent.e0.d); x.fk = String((box.querySelector('[name=fk_det]') || {}).value || ''); ent.e0.d = x; fkSave(r, x); }, 500); };
  fkWire(box, FK, ent, save);
  box._fk = { FK, ent, k };
}
async function fkDetailSend(btn) {
  const box = $('#dlg .fkdet'); if (!box || !box._fk) { toast('IM-Faktura-Angaben werden noch geladen …'); return; }
  const { FK, ent, k } = box._fk, e = ent.e0, d = fkRead(box, 'e0', e.d); d.fk = String((box.querySelector('[name=fk_det]') || {}).value || '');
  const sent = abSent(e.r);
  const P = fkPos(FK, e.r, d, k), tot = P.pos.reduce((a, p) => a + (p.menge != null && p.preis != null ? round05(p.menge * p.preis) : 0), 0);
  const miss = fkMissing(FK, [{ r: e.r, d, k }]); if (miss.length) { fkMarkMissing(box); meldung(fkMissMsg(miss)); return; }
  if (!await frage(`An IM-Faktura senden?\n\n${P.pos.map(p => `• ${p.bez.split('\n')[0]}: ${p.menge ?? '–'} ${p.einh || ''} × ${p.preis ?? '–'}`).join('\n')}\n\nTotal ca. CHF ${fmtNum(r2(tot))} (ohne MWST)${sent ? '\n\n⚠ Wurde schon einmal gesendet – wird nochmals übergeben.' : ''}`)) return;
  if (await fkSend(FK, [{ r: e.r, d, k }], true)) Dlg.close();
}
// v142: einzelner Eintrag aus dem Detailfenster (Abrechnung › Eintrag oder Bericht › Arbeitsgang)
async function fakturaEinzeln(abId) {
  const r = abRows().find(x => abId.startsWith('jid:') ? abJids(x).includes(abId.slice(4)) : x.id === abId); if (!r) { toast('Eintrag nicht gefunden'); return; }
  await fakturaAbrSend(r);
}
const FAKT_BTN = (id, direkt) => `<button type="button" class="btn" data-ab="${direkt ? 'faktDet' : 'faktOne'}" data-id="${esc(id)}" title="Diesen Eintrag an IM-Faktura übergeben (erscheint dort in den Entwürfen des Kunden), danach als abgerechnet markiert">📤 An IM-Faktura</button>`;
