/* IM-Verwaltung – Aufträge als Liste (Filter, Gruppierung, Export), Mehrfachauswahl Status, Planung als PDF/Bild, Ziehen mit dem Finger, Excel-Export aller Daten
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Aufträge als Liste: Filter, Gruppierung, Export Excel/PDF (wie Modul Bericht) ================= */
const aDate = a => a.erledigtAm || a.datum || a.wunsch || '';
const aFeld = a => a.feld || (a.kfeld && feldById(a.kfeld) ? feldById(a.kfeld).name : '');
const aStatusOk = (a, f) => f === 'alle' || (f === 'offen' ? isOpen(a) : statusOf(a) === f);
function alFilter(L, skip = '') {
  const q = norm(App.filter.q), sf = App.filter.auftraege;
  return a => aStatusOk(a, sf) && (!L.von || aDate(a) >= L.von) && (!L.bis || (aDate(a) && aDate(a) <= L.bis))
    && (skip === 'k' || !L.k || a.kunde === L.k) && (skip === 'a' || !L.a || a.arbeit === L.a) && (skip === 'c' || !L.c || kOber(a.kultur) === L.c)
    && (skip === 'm' || !L.m || (a.maschine || '') === L.m) && (skip === 'f' || !L.f || aFeld(a) === L.f)
    && (!q || [a.nr, kundeName(a.kunde), a.arbeit, a.kultur, a.notiz, aFeld(a), maschine(a.maschine)?.name, ...prodNames(a)].join(' ').toLowerCase().includes(q));
}
// Oberbegriff einer Kultur (kulturen.js; beim allerersten Zeichnen noch nicht geladen)
const kOber = n => typeof kuOber === 'function' ? kuOber(n) : String(n || '');
const AL_GRP = [['', 'keine'], ['kunde', 'Kunde'], ['arbeit', 'Arbeit'], ['maschine', 'Maschine'], ['kultur', 'Kultur'], ['status', 'Status'], ['monat', 'Monat']];
const alKey = (a, g) => g === 'kunde' ? kundeName(a.kunde) : g === 'arbeit' ? a.arbeit || '' : g === 'maschine' ? (maschine(a.maschine)?.name || '') : g === 'kultur' ? kOber(a.kultur) : g === 'status' ? STATUS[statusOf(a)] : g === 'monat' ? aDate(a).slice(0, 7) : '';
const alLabel = (k, g) => g === 'monat' && k ? `${MONATE_LANG[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : (k || '–');
const alFl = a => a.flaecheEff ?? a.flaeche ?? null;
const alHa = l => r2(l.reduce((s, a) => s + (alFl(a) || 0), 0));
const alStd = a => a.stundenEff ?? a.dauer ?? null;
// Erfassungszeitpunkt: Feld «erfasst» (ab v52), sonst aus der Auftrags-ID (enthält die Erstellungszeit), sonst unbekannt
function erfassTs(a) {
  if (a.erfasst) return a.erfasst;
  const m = /^([0-9a-z]{8})[0-9a-z]{4,}$/.exec(a.id || '');
  if (!m) { const n = /-[a-z]*(\d+)$/.exec(a.id || ''); return n ? +n[1] : 0; } // importierte Aufträge (z. B. ps-a12): laufende Nummer
  const t = parseInt(m[1], 36); return t > 1.5e12 && t < Date.now() + 864e5 ? t : 0;
}
const AL_SORT = [['wunsch', 'Wunschdatum ↑'], ['wunschDesc', 'Wunschdatum ↓'], ['desc', 'Datum: neueste zuerst'], ['asc', 'Datum: älteste zuerst']];
function alList() {
  const L = App.al, nrC = (x, y) => (x.nr || '').localeCompare(y.nr || '');
  const byDate = (x, y) => (aDate(x) || '9999').localeCompare(aDate(y) || '9999') || (x.zeit || '').localeCompare(y.zeit || '') || nrC(x, y);
  // Wunschdatum, bei gleichem (oder fehlendem) Wunschdatum nach Erfassung; ohne Wunschdatum immer am Schluss
  const byWish = dir => (x, y) => {
    const wx = x.wunsch || '', wy = y.wunsch || '';
    if (!wx !== !wy) return wx ? -1 : 1;
    return dir * (wx.localeCompare(wy) || (erfassTs(x) - erfassTs(y)) || nrC(x, y));
  };
  const cmp = L.sort === 'asc' ? byDate : L.sort === 'desc' ? (x, y) => -byDate(x, y) : byWish(L.sort === 'wunschDesc' ? -1 : 1);
  return Store.all('auftraege').filter(alFilter(L)).sort(cmp);
}
function alTable(list, { print } = {}) {
  const g = App.al.grp;
  const ck = !print, sel = App.alSel || new Set();
  const allOn = ck && list.length && list.every(a => sel.has(a.id));
  const head = `<thead><tr>${ck ? `<th class="ck" data-stop><input type="checkbox" data-in="alSelAll" title="Alle angezeigten auswählen" ${allOn ? 'checked' : ''}></th>` : ''}<th>Datum</th><th>Wunsch</th><th>Nr.</th><th>Kunde</th><th>Feld / Parzelle</th><th>Arbeit</th><th>Kultur</th><th class="n">ha</th><th>Maschine</th><th class="n">Std.</th><th>Status</th><th>Bemerkung</th></tr></thead>`;
  const row = a => `<tr class="${print ? '' : 'click'}${ck && sel.has(a.id) ? ' alsel' : ''}" ${print ? '' : `data-act="editOrder" data-id="${a.id}"`}>${ck ? `<td class="ck" data-stop><input type="checkbox" data-in="alSel" value="${a.id}" ${sel.has(a.id) ? 'checked' : ''}></td>` : ''}<td>${aDate(a) ? fmtDate(aDate(a), { day: '2-digit', month: '2-digit', year: '2-digit' }) : ''}${!a.datum && a.wunsch ? ' <span class="nr">W</span>' : ''}</td>
    <td>${a.wunsch ? fmtDate(a.wunsch, { day: '2-digit', month: '2-digit', year: '2-digit' }) : ''}</td><td class="nr">${esc(a.nr || '')}</td><td>${esc(kundeName(a.kunde))}</td><td>${esc(aFeld(a))}</td><td>${esc(a.arbeit || '')}${prodList(a).length ? `<br><span class="nr">${esc(prodNames(a).join(', '))}</span>` : ''}</td><td>${esc(a.kultur || '')}</td>
    <td class="n">${alFl(a) != null ? fmtNum(alFl(a)) : ''}</td><td>${esc(maschine(a.maschine)?.name || '')}</td><td class="n">${alStd(a) != null ? fmtNum(r2(alStd(a))) : ''}</td>
    <td>${print ? STATUS[statusOf(a)] : `<span class="badge ${statusOf(a)}">${STATUS[statusOf(a)]}</span>`}</td><td>${esc(a.notiz || '')}</td></tr>`;
  if (!g) return `<table class="btab altab">${head}<tbody>${list.map(row).join('')}</tbody></table>`;
  const groups = groupBy(list.slice().sort((x, y) => String(alKey(x, g)).localeCompare(String(alKey(y, g)), 'de') * (g === 'monat' && /desc/i.test(App.al.sort) ? -1 : 1)), a => alKey(a, g));
  return `<table class="btab altab">${head}${groups.map(([k, l]) => `<tbody class="pblk"><tr class="gk"><td colspan="${ck ? 8 : 7}">${esc(alLabel(k, g))}</td><td class="n">${fmtNum(alHa(l))}</td><td colspan="4">${l.length} ${l.length === 1 ? 'Auftrag' : 'Aufträge'}</td></tr>${l.map(row).join('')}</tbody>`).join('')}</table>`;
}
/* ---------- Mehrfachauswahl: Status mehrerer Aufträge ändern ---------- */
function alSelToggle(el) {
  const S = App.alSel || (App.alSel = new Set());
  if (el.dataset.in === 'alSelAll') { const ids = alList().slice(0, App.al.limit || 300).map(a => a.id); ids.forEach(id => el.checked ? S.add(id) : S.delete(id)); }
  else if (el.checked) S.add(el.value); else S.delete(el.value);
  App.render();
}
function alSelAllList() { const S = App.alSel || (App.alSel = new Set()); alList().forEach(a => S.add(a.id)); App.render(); }
async function alSetStatus(st) {
  const S = App.alSel || new Set(), list = alList().filter(a => S.has(a.id));
  if (!list.length) return;
  const ch = [], skip = [];
  list.forEach(a => {
    if (statusOf(a) === st) return;
    if (st === 'geplant' && !a.datum) { skip.push(a); return; }
    ch.push(a);
  });
  if (!ch.length) { toast(skip.length ? 'Aufträge ohne Datum können nicht auf «Geplant» gesetzt werden – zuerst einplanen.' : `Alle ausgewählten Aufträge sind bereits «${STATUS[st]}».`); return; }
  const hint = st === 'offen' && ch.some(a => a.datum) ? '\nDie Einplanung (Datum, Zeit) wird dabei entfernt.' : (st === 'erledigt' || st === 'verrechnet') && ch.some(a => !a.datum && !a.erledigtAm) ? '\nAufträge ohne Datum erhalten das heutige Datum als «erledigt am».' : '';
  if (!await frage(`${ch.length} ${ch.length === 1 ? 'Auftrag' : 'Aufträge'} auf «${STATUS[st]}» setzen?${skip.length ? `\n${skip.length} ohne Datum werden nicht auf «Geplant» gesetzt.` : ''}${hint}`)) return;
  ch.forEach(a => {
    if (st === 'erledigt' || st === 'verrechnet') { if (!a.erledigtAm) a.erledigtAm = a.datum || todayIso(); if (!a.datum) a.datum = a.erledigtAm; }
    else { a.erledigtAm = ''; if (st === 'offen') { a.datum = ''; a.zeit = ''; } }
    a.status = st;
  });
  S.clear();
  Store.putMany('auftraege', ch);
  toast(`${ch.length} ${ch.length === 1 ? 'Auftrag' : 'Aufträge'} auf «${STATUS[st]}» gesetzt${skip.length ? ` · ${skip.length} übersprungen (ohne Datum)` : ''}`);
}
function alSelBar(list) {
  const S = App.alSel || (App.alSel = new Set());
  const ids = new Set(list.map(a => a.id)); [...S].forEach(id => { if (!ids.has(id)) S.delete(id); });
  if (!S.size) return `<p class="nr" style="margin:0 0 8px">Tipp: Aufträge links ankreuzen, um den Status mehrerer Aufträge gleichzeitig zu ändern.</p>`;
  return `<div class="panel alselbar"><b>${S.size} ausgewählt</b>
    <span class="alsl">Status setzen:</span>
    ${Object.entries(STATUS).map(([v, l]) => `<button type="button" class="btn mini st-${v}" data-act="alSetStatus" data-v="${v}"><span class="badge ${v}">${l}</span></button>`).join('')}
    ${S.size < list.length ? `<button type="button" class="btn mini" data-act="alSelAllList">Alle ${list.length} auswählen</button>` : ''}
    <button type="button" class="btn mini" data-act="alSelNone">Auswahl aufheben</button></div>`;
}
function alPreset(v) {
  const L = App.al, t = new Date(), y = t.getFullYear();
  if (v === 'jahr') { L.von = `${y}-01-01`; L.bis = `${y}-12-31`; }
  else if (v === 'vorjahr') { L.von = `${y - 1}-01-01`; L.bis = `${y - 1}-12-31`; }
  else if (v === '30') { L.von = isoDate(addDays(t, -30)); L.bis = todayIso(); }
  else if (v === 'woche') { const mo = addDays(t, -((t.getDay() + 6) % 7)); L.von = isoDate(mo); L.bis = isoDate(addDays(mo, 6)); }
  else { L.von = ''; L.bis = ''; }
  App.render();
}
function alCsv() {
  const rows = [['Nr.', 'Datum', 'Wunschdatum', 'Zeit', 'Kunde', 'Feld / Parzelle', 'Arbeit', 'Kultur', 'Fläche ha', 'Maschine', 'Stunden', 'Status', 'Produkte', 'Bemerkung']];
  alList().forEach(a => rows.push([a.nr, a.erledigtAm || a.datum || '', a.wunsch || '', a.zeit || '', kundeName(a.kunde), aFeld(a), a.arbeit, a.kultur, alFl(a) ?? '', maschine(a.maschine)?.name || '', alStd(a) != null ? r2(alStd(a)) : '', STATUS[statusOf(a)], prodList(a).map(p => `${p.name} ${p.menge ?? ''} ${p.einheit || ''}/ha`.trim()).join(', '), a.notiz]));
  const L = App.al;
  download(`Auftraege_${L.von || 'alle'}_${L.bis || ''}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function alPrint() {
  const L = App.al, list = alList(), d = x => fmtDate(x, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const title = `Aufträge${L.von || L.bis ? ` ${L.von ? d(L.von) : '…'} – ${L.bis ? d(L.bis) : '…'}` : ''}`;
  const filt = [App.filter.auftraege !== 'alle' && 'Status: ' + ({ offen: 'offen' }[App.filter.auftraege] || STATUS[App.filter.auftraege]), L.k && 'Kunde: ' + kundeName(L.k), L.a && 'Arbeit: ' + L.a, L.c && 'Kultur: ' + L.c, L.m && 'Maschine: ' + (maschine(L.m)?.name || ''), L.f && 'Feld: ' + L.f, App.filter.q && 'Suche: ' + App.filter.q].filter(Boolean).join(' · ');
  printHtml(title, `<div class="bill alprint">${LETTERHEAD}<div class="bill-h"><div><b>${esc(L.k ? kundeName(L.k) : 'Auftragsliste')}</b>${filt ? `<br><span class="nr">${esc(filt)}</span>` : ''}</div><div class="r">${esc(title)}<br>${list.length} Aufträge · ${fmtNum(alHa(list))} ha</div></div>
    ${alTable(list, { print: true })}</div>`, { noTitle: true });
}
function alContent() {
  const L = App.al, all = Store.all('auftraege'), list = alList(), shown = list.slice(0, L.limit || 300);
  const uniq = (fn, skip) => [...new Set(all.filter(alFilter(L, skip)).map(fn).filter(Boolean))].sort((x, y) => String(x).localeCompare(String(y), 'de'));
  const opt = (vals, cur, lab = v => v) => vals.map(v => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(lab(v))}</option>`).join('');
  const kIds = uniq(a => a.kunde, 'k').sort((x, y) => kundeName(x).localeCompare(kundeName(y), 'de')), mIds = uniq(a => a.maschine, 'm');
  const sel = (k, label, opts, allTxt) => `<label class="fld"><span>${label}</span><select class="input" data-combo data-in="al" data-k="${k}"><option value="">${allTxt}</option>${opts}</select></label>`;
  const sums = groupBy(list, a => a.arbeit || '–').sort((x, y) => y[1].length - x[1].length).map(([a, l]) => `<span class="chip">${esc(a)}: ${l.length} · ${fmtNum(alHa(l))} ha</span>`).join('');
  return `<div class="panel jfilter"><div class="jfgrid">
      <label class="fld"><span>Von</span><input class="input" type="date" data-in="al" data-k="von" value="${esc(L.von)}"></label>
      <label class="fld"><span>Bis</span><input class="input" type="date" data-in="al" data-k="bis" value="${esc(L.bis)}"></label>
      ${sel('k', 'Kunde', opt(kIds, L.k, kundeName), 'Alle Kunden')}${sel('f', 'Feld / Parzelle', opt(uniq(aFeld, 'f'), L.f), 'Alle Felder')}
      ${sel('a', 'Arbeit', opt(uniq(a => a.arbeit, 'a'), L.a), 'Alle Arbeiten')}${sel('c', 'Kultur', opt(uniq(a => a.kultur ? kOber(a.kultur) : '', 'c'), L.c), 'Alle Kulturen')}
      ${sel('m', 'Maschine', opt(mIds, L.m, id => maschine(id)?.name || id), 'Alle Maschinen')}
      <label class="fld"><span>Gruppieren nach</span><select class="input" data-plain data-in="al" data-k="grp">${AL_GRP.map(([v, l]) => `<option value="${v}" ${L.grp === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="fld"><span>Sortierung</span><select class="input" data-plain data-in="al" data-k="sort" title="Wunschdatum: bei gleichem Wunschdatum nach Erfassung; ohne Wunschdatum am Schluss">${AL_SORT.map(([v, t]) => `<option value="${v}" ${L.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    </div>
    <div class="btns"><span class="seg mini">${[['woche', 'Diese Woche'], ['30', '30 Tage'], ['jahr', 'Dieses Jahr'], ['vorjahr', 'Vorjahr'], ['alle', 'Alles']].map(([v, l]) => `<button type="button" data-act="alPreset" data-v="${v}">${l}</button>`).join('')}</span>
      <button class="btn" data-act="alReset">Filter zurücksetzen</button></div>
    <p class="nr" style="margin:6px 0 0">Datum = erledigt am, sonst eingeplant, sonst Wunschdatum (W). Sortierung «Wunschdatum»: bei gleichem Wunschdatum nach Erfassung, ohne Wunschdatum am Schluss. Status über die Schaltflächen oben, Suche im Suchfeld oben.</p></div>
    <p><b>${list.length} Aufträge · ${fmtNum(alHa(list))} ha</b></p>
    <div class="chips static" style="margin-bottom:10px">${sums}</div>
    ${list.length ? `<div class="btns" style="margin-bottom:10px"><button class="btn primary" data-act="alPrint">Drucken / PDF</button><button class="btn" data-act="alCsv">Excel (CSV)</button></div>
    ${alSelBar(list)}
    <div class="panel tscroll dscroll">${alTable(shown)}</div>
    ${list.length > shown.length ? `<div class="btns" style="margin-top:10px"><button class="btn" data-act="alMore">Weitere ${Math.min(300, list.length - shown.length)} anzeigen</button></div>` : ''}` : '<div class="empty">Keine Aufträge für diese Auswahl.</div>'}`;
}

/* ---------- Inventar-Auswertung: nur Produkte mit Bestand ---------- */
function invStock() {
  const use = prodUsage(), S = App.spray;
  const list = Store.all('produkte').filter(p => p.inventar > 0 && (p.name || '').trim());
  return list.sort(S.invs === 'wert' ? (a, b) => b.inventar * (b.preis || 0) - a.inventar * (a.preis || 0) || byName(a, b) : byName).map(p => ({ p, wert: p.inventar * (p.preis || 0), last: (use.get(p.id) || {}).last || '' }));
}
function invStockHtml({ print } = {}) {
  const rows = invStock(), tot = rows.reduce((s, r) => s + r.wert, 0);
  const d = x => fmtDate(x, { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `<div class="bill inv"><div class="bill-h"><div><b>Inventar Pflanzenschutzmittel</b><br><span class="nr">nur Produkte mit Bestand</span></div><div class="r">Stand ${d(todayIso())}<br>${rows.length} Produkte · CHF ${chf(tot)}</div></div>
    <table class="btab"><thead><tr><th>Produkt</th><th>Zulassung</th><th class="n">Bestand</th><th>Einheit</th><th class="n">Preis CHF</th><th class="n">Wert CHF</th><th>Zuletzt verwendet</th><th>Erfasst am</th></tr></thead>
    <tbody>${rows.map(({ p, wert, last }) => `<tr class="${print ? '' : 'click'}" ${print ? '' : `data-act="prodEdit" data-id="${p.id}"`}><td>${esc(p.name)}${p.aktuell === false ? ' <span class="nr">(nicht aktuell)</span>' : ''}</td><td class="nr">${esc(p.zulassung || '')}</td><td class="n">${fmtNum(p.inventar)}</td><td>${esc(p.einheit || '')}</td>
      <td class="n">${chf(p.preis)}</td><td class="n">${chf(wert)}</td><td>${last ? d(last) : 'nie'}</td><td class="nr">${p.inventarAm ? d(p.inventarAm) : ''}</td></tr>`).join('')}
    <tr class="tot invsum"><td colspan="5"><b>Lagerwert total</b></td><td class="n"><b>${chf(tot)}</b></td><td colspan="2"></td></tr></tbody></table></div>`;
}
function invStockCsv() {
  const rows = [['Produkt', 'Zulassung', 'Bestand', 'Einheit', 'Preis CHF', 'Wert CHF', 'Zuletzt verwendet', 'Inventar erfasst am']];
  invStock().forEach(({ p, wert, last }) => rows.push([p.name, p.zulassung, p.inventar, p.einheit, (p.preis || 0).toFixed(2), wert.toFixed(2), last, p.inventarAm || '']));
  download(`Inventar_Bestand_${todayIso()}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function invStockContent() {
  const S = App.spray, rows = invStock();
  return `<div class="filters"><select class="input" data-plain data-in="spInvs" style="width:auto"><option value="name">Sortierung: Name</option><option value="wert" ${S.invs === 'wert' ? 'selected' : ''}>Sortierung: Wert (höchster zuerst)</option></select>
      <button class="btn primary" data-act="invStockPrint" ${rows.length ? '' : 'disabled'}>Drucken / PDF</button><button class="btn" data-act="invStockCsv" ${rows.length ? '' : 'disabled'}>Excel (CSV)</button></div>
    <p class="nr">Bestand wird in der Produkteliste eingetragen. Zeile antippen, um das Produkt zu öffnen.</p>
    ${rows.length ? `<div class="panel tscroll">${invStockHtml()}</div>` : '<div class="empty">Kein Produkt mit Bestand erfasst.</div>'}`;
}
/* ================= Planung exportieren: aktuelle Ansicht als PDF oder Bild ================= */
const mLabel = m => m ? (m.kurz || m.name) : 'Ohne Maschine';
function planExportData() {
  const V = Views.plan, days = V.days(), cols = V.columns(days);
  const cell = (d, col) => schedule(d, col.id).all.map(it => {
    const a = it.a;
    return { zeit: it.cont ? `${fromMin(it.start)}–${endLbl(it)} ↪` : rangeLbl(it), kunde: kfText(a) + (it.cont ? ' (' + contLbl(it).replace('↪ ', '') + ')' : ''),
      info: [a.arbeit, a.kultur, a.flaeche ? fmtNum(a.flaeche) + ' ha' : ''].filter(Boolean).join(' · '),
      prod: isSpray(a) ? prodNames(a).join(', ') : '', status: statusOf(a) };
  });
  const rows = days.map(d => ({ d, cells: cols.map(col => cell(d, col)) }));
  const unpl = Store.all('auftraege').filter(a => isOpen(a) && !a.datum).sort((x, y) => (x.wunsch || '9999').localeCompare(y.wunsch || '9999'));
  return { title: `Planung ${V.label()}`, mode: App.plan.mode, days, cols, rows, unpl };
}
function planExportDialog() {
  const body = `<p style="margin-top:0">Exportiert die aktuelle Ansicht <b>${esc(Views.plan.label())}</b> mit allen Maschinen und Aufträgen.</p>
    <label class="tog"><input type="checkbox" name="unpl" ${App.plan.expUnpl ? 'checked' : ''}> Nicht eingeplante Aufträge anhängen</label>
    <label class="tog"><input type="checkbox" name="leer" ${App.plan.expLeer ? 'checked' : ''}> Auch Maschinen ohne Aufträge zeigen</label>`;
  Dlg.open('Planung exportieren', body, `<span class="spacer"></span><button type="button" class="btn" data-act="planExpImg">Als Bild</button><button type="button" class="btn primary" data-act="planExpPdf">Als PDF / Drucken</button>`, () => true);
}
function planExportOpts() { const f = Dlg.form; App.plan.expUnpl = !!f.unpl?.checked; App.plan.expLeer = !!f.leer?.checked; }
function planExportFiltered() {
  const x = planExportData();
  if (!App.plan.expLeer) {
    const keep = x.cols.map((c, i) => x.rows.some(r => r.cells.at(i).length));
    if (keep.some(Boolean)) { x.cols = x.cols.filter((c, i) => keep.at(i)); x.rows = x.rows.map(r => ({ ...r, cells: r.cells.filter((c, i) => keep.at(i)) })); }
  }
  if (!App.plan.expUnpl) x.unpl = [];
  return x;
}
function planExportPdf() {
  planExportOpts(); const x = planExportFiltered(); Dlg.close();
  const dayLbl = d => fmtDate(d, { weekday: 'short', day: '2-digit', month: '2-digit' });
  const it = c => `<div class="pxi"><b>${esc(c.zeit)}</b> ${esc(c.kunde)}<br><span>${esc(c.info)}</span>${c.prod ? `<br><span class="pxp">${esc(c.prod)}</span>` : ''}</div>`;
  const table = `<table class="btab pxt"><thead><tr>${x.mode === 'woche' ? '<th style="width:86px">Tag</th>' : ''}${x.cols.map(c => `<th>${esc(mLabel(c.m))}</th>`).join('')}</tr></thead><tbody>
    ${x.rows.map(r => `<tr>${x.mode === 'woche' ? `<td class="pxd"><b>${esc(dayLbl(r.d))}</b></td>` : ''}${r.cells.map(c => `<td>${c.map(it).join('') || ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const un = x.unpl.length ? `<h3 class="pxh">Noch nicht eingeplant (${x.unpl.length})</h3><table class="btab"><tbody>${x.unpl.map(a => `<tr><td>${a.wunsch ? fmtDate(a.wunsch, { day: '2-digit', month: '2-digit' }) : '–'}</td><td>${esc(kfText(a))}</td><td>${esc([a.arbeit, a.kultur, a.flaeche ? fmtNum(a.flaeche) + ' ha' : ''].filter(Boolean).join(' · '))}</td><td class="nr">${esc(a.notiz || '')}</td></tr>`).join('')}</tbody></table>` : '';
  printHtml(x.title, `<style>@page { size: A4 landscape; margin: 10mm 10mm 14mm; }</style><div class="planexp"><div class="bill-h"><div><b>${esc(x.title)}</b></div><div class="r">Stand ${new Date().toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}</div></div>${table}${un}</div>`, { noTitle: true });
}
function drawPlanOverview(x) {
  const F = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  const green = '#2f6b3a', ink = '#1d211e', muted = '#5c625d', line = '#dedbd3', soft = '#f6f5f1';
  const week = x.mode === 'woche', DW = week ? 150 : 0, P = 32, n = Math.max(1, x.cols.length);
  const CW = Math.max(240, Math.min(n <= 3 ? 420 : 320, Math.floor((1200 - 2 * P - DW) / n)));
  const W = P * 2 + DW + CW * Math.max(1, x.cols.length);
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const cellLines = c => { const out = []; c.forEach(i => { out.push([i.zeit, F('700', 22), green, 30]); ctx.font = F('600', 22); wrapLines(ctx, i.kunde, CW - 28).forEach(l => out.push([l, F('600', 22), ink, 28])); ctx.font = F('400', 19); wrapLines(ctx, i.info, CW - 28).forEach(l => out.push([l, F('400', 19), muted, 25])); if (i.prod) { ctx.font = F('italic 400', 18); wrapLines(ctx, i.prod, CW - 28).forEach(l => out.push([l, F('italic 400', 18), muted, 24])); } out.push(['', '', '', 12]); }); return out; };
  const run = draw => {
    let y = 0;
    if (draw) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, cv.height); ctx.fillStyle = green; ctx.fillRect(0, 0, W, 110); ctx.font = F('700', 34); ctx.fillStyle = '#fff'; ctx.fillText(x.title, P, 54); ctx.font = F('400', 20); ctx.fillStyle = '#d9ead9'; ctx.fillText(`Stand ${new Date().toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}`, P, 88); }
    y = 110;
    // Kopfzeile mit Maschinen
    const hh = 56;
    if (draw) { ctx.fillStyle = soft; ctx.fillRect(0, y, W, hh); ctx.font = F('700', 24); ctx.fillStyle = ink; x.cols.forEach((c, i) => { let t = mLabel(c.m); while (t.length > 3 && ctx.measureText(t).width > CW - 28) t = t.slice(0, -2) + '…'; ctx.fillText(t, P + DW + i * CW + 14, y + 36); }); }
    y += hh;
    x.rows.forEach((r, ri) => {
      const ls = r.cells.map(cellLines), h = Math.max(week ? 70 : 90, 16 + Math.max(0, ...ls.map(l => l.reduce((s, q) => s + q[3], 0))));
      if (draw) {
        if (ri % 2) { ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, y, W, h); }
        ctx.fillStyle = line; ctx.fillRect(P, y + h - 1, W - 2 * P, 1);
        if (week) { ctx.font = F('700', 24); ctx.fillStyle = ink; ctx.fillText(fmtDate(r.d, { weekday: 'short' }), P, y + 36); ctx.font = F('400', 20); ctx.fillStyle = muted; ctx.fillText(fmtDate(r.d, { day: '2-digit', month: '2-digit' }), P, y + 62); }
        ls.forEach((l, i) => { let yy = y + 34; const x0 = P + DW + i * CW + 14; if (i) { ctx.fillStyle = line; ctx.fillRect(P + DW + i * CW, y + 8, 1, h - 16); } l.forEach(([t, f, c, lh]) => { if (t) { ctx.font = f; ctx.fillStyle = c; ctx.fillText(t, x0, yy); } yy += lh; }); });
      }
      y += h;
    });
    if (x.unpl.length) {
      y += 40; if (draw) { ctx.font = F('700', 26); ctx.fillStyle = ink; ctx.fillText(`Noch nicht eingeplant (${x.unpl.length})`, P, y); }
      y += 14;
      x.unpl.forEach(a => { y += 34; if (draw) { ctx.font = F('600', 21); ctx.fillStyle = ink; ctx.fillText(`${a.wunsch ? fmtDate(a.wunsch, { day: '2-digit', month: '2-digit' }) + '  ' : ''}${kfText(a)}`, P, y); ctx.font = F('400', 20); ctx.fillStyle = muted; ctx.fillText([a.arbeit, a.kultur, a.flaeche ? fmtNum(a.flaeche) + ' ha' : ''].filter(Boolean).join(' · '), P + Math.min(420, W / 2), y); } });
    }
    y += 50; if (draw) { ctx.font = F('400', 18); ctx.fillStyle = muted; ctx.fillText('IM-Verwaltung', P, y); }
    return y + 24;
  };
  cv.width = W; cv.height = 10; const H = run(false); cv.height = H; run(true);
  return cv;
}
function planExportImg() {
  planExportOpts(); const x = planExportFiltered();
  const fname = `${x.title.replace(/[^\wäöüÄÖÜ.-]+/g, '_')}.png`;
  showImage(x.title, drawPlanOverview(x), fname, x.title);
}
/* ================= Tablet/Handy: Aufträge mit dem Finger ziehen ================= */
function planDrop(el, id, clientY, grabY, target) {
  if (!Store.get('auftraege', id)) return;
  const ids = App.sel.has(id) && App.sel.size > 1 ? [...App.sel] : [id];
  if (!el.dataset.drop) { moveOrders(ids, id, { unplan: true }); return; }
  const [d, mid] = el.dataset.drop.split('|');
  let minute = null, top = null, beforeId = null;
  if (el.dataset.tl) { const r0 = el.getBoundingClientRect(), r = el.dataset.tl === 'x' ? { top: r0.left } : r0; const z = UIZ(); minute = Math.max(0, (clientY - r.top) / z / PX); top = Math.max(0, (clientY - grabY - r.top) / z / PX); }
  else { const over = target && target.closest && target.closest('.pcard[data-id]'); if (over && over.dataset.id !== id) beforeId = over.dataset.id; }
  moveOrders(ids, id, { datum: d, mid, minute, top, beforeId });
}
function touchDrag(el) {
  el.classList.add('tdrag');
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || App.selMode) return;
    const sx = e.clientX, sy = e.clientY, r0 = el.getBoundingClientRect(), grab = el.classList.contains('blk') ? (App.tlH ? e.clientX - r0.left : e.clientY - r0.top) : 0;
    let on = false, ghost = null, over = null, lx = sx, ly = sy;
    const timer = setTimeout(() => {
      on = true; App.tdrag = true;
      try { navigator.vibrate && navigator.vibrate(15); } catch { }
      ghost = el.cloneNode(true); ghost.classList.add('tghost');
      const z = UIZ(); Object.assign(ghost.style, { position: 'fixed', left: r0.left / z + 'px', top: r0.top / z + 'px', width: r0.width / z + 'px', height: el.classList.contains('blk') ? r0.height / z + 'px' : '', margin: 0, zIndex: 80, pointerEvents: 'none' });
      const n = App.sel.has(el.dataset.id) ? App.sel.size : 1;
      if (n > 1) ghost.insertAdjacentHTML('afterbegin', `<span class="tcount">${n}</span>`);
      document.body.appendChild(ghost); el.classList.add('dragging');
    }, 320);
    const cal = el.closest('.cal');
    const move = ev => {
      lx = ev.clientX; ly = ev.clientY;
      if (!on) { if (Math.hypot(lx - sx, ly - sy) > 8) end(false); return; }
      ghost.style.transform = `translate(${(lx - sx) / UIZ()}px, ${(ly - sy) / UIZ()}px)`;
      const t = document.elementFromPoint(lx, ly), d = t && t.closest('[data-drop]');
      if (d !== over) { over && over.classList.remove('drop'); over = d; over && over.classList.add('drop'); }
      const c = $('.cal'); // am Rand automatisch weiterscrollen
      if (c) { const r = c.getBoundingClientRect(), m = 48; if (ly > r.bottom - m) c.scrollTop += 14; else if (ly < r.top + m) c.scrollTop -= 14; if (lx > r.right - m) c.scrollLeft += 14; else if (lx < r.left + m) c.scrollLeft -= 14; }
    };
    const end = drop => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
      if (!on) return;
      App.tdrag = false; App.noClickUntil = Date.now() + 450;
      ghost && ghost.remove(); el.classList.remove('dragging'); over && over.classList.remove('drop');
      if (drop && over && Math.hypot(lx - sx, ly - sy) > 12) { const t = document.elementFromPoint(lx, ly); planDrop(over, el.dataset.id, App.tlH ? lx : ly, grab, t); }
    };
    const up = () => end(true), cancel = () => end(false);
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
  });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
/* ================= Alle Daten als Excel-Datei (.xlsx) exportieren ================= */
// Alle Daten des Planers in Tabellen
function exportAllSheets() {
  const yn = b => b === false ? 'nein' : 'ja', K = id => Store.get('kunden', id) || {}, M = id => maschine(id) || {};
  const ord = Store.all('auftraege').slice().sort((a, b) => (b.erledigtAm || b.datum || b.wunsch || '').localeCompare(a.erledigtAm || a.datum || a.wunsch || ''));
  const auftraege = [['Auftrag-Nr', 'Status', 'Kunde', 'Kunden-Nr', 'Arbeit', 'Kultur', 'Feld / Parzelle', 'Fläche ha', 'Fläche eff. ha', 'Wunschdatum', 'Datum', 'Startzeit', 'Dauer h', 'Stunden eff.', 'Erledigt am', 'Maschine', 'Erntejahr', 'Wasser l/ha', 'Stadium', 'Düse', 'Traktor', 'Nicht ÖLN-konform', 'Produkte', 'Bemerkung', 'ID'],
    ...ord.map(a => [a.nr, STATUS[statusOf(a)], K(a.kunde).name, K(a.kunde).nr, a.arbeit, a.kultur, a.feld || (a.kfeld && feldById(a.kfeld) ? feldById(a.kfeld).name : ''), a.flaeche, a.flaecheEff, a.wunsch, a.datum, a.zeit, a.dauer, a.stundenEff, a.erledigtAm, M(a.maschine).name,
      isSpray(a) ? ernteOf(a) : '', a.wasser, a.stadium, a.duese, a.traktor, a.nichtOeln ? 'ja' : '', prodList(a).map(p => `${p.name} ${p.menge ?? ''} ${p.einheit || ''}/ha`.trim()).join(', '), a.notiz, a.id])];
  const spritz = [['Auftrag-Nr', 'Datum', 'Kunde', 'Parzelle', 'Kultur', 'Erntejahr', 'Fläche ha', 'Produkt', 'Zulassung', 'Menge/ha', 'Einheit', 'Menge total', 'Nicht ÖLN-konform', 'Status', 'Auftrag-ID']];
  ord.filter(isSpray).forEach(a => prodList(a).forEach(p => { const fl = a.flaecheEff ?? a.flaeche; spritz.push([a.nr, a.erledigtAm || a.datum || a.wunsch, K(a.kunde).name, a.feld, a.kultur, ernteOf(a), fl, p.name, prodAt(prodOf(p), a.erledigtAm || a.datum).zulassung || '', p.menge, p.einheit, p.menge != null && fl != null ? r2(p.menge * fl) : '', (p.nichtOeln || a.nichtOeln) ? 'ja' : '', STATUS[statusOf(a)], a.id]); }));
  const kunden = [['Name', 'Kunden-Nr', 'Anrede', 'Adresse', 'PLZ', 'Ort', 'Telefon', 'Handy', 'E-Mail', 'Spritze CHF/ha', 'Fahrer CHF/ha', 'Traktor CHF/ha', 'Mittelzuschlag', 'Aktiv', 'MyJohnDeere-Name', 'MyJohnDeere-ID', 'Notiz', 'ID'],
    ...Store.all('kunden').sort(byName).map(k => [k.name, k.nr, k.anrede, k.adresse, k.plz, k.ort, k.tel, k.handy, k.mail, k.preisSpritze, k.preisFahrer, k.preisTraktor, k.zuschlag, yn(k.aktiv), k.jdName, k.jdId, k.notiz, k.id])];
  const felder = [['Kunde', 'Feld', 'Betrieb', 'Fläche ha', 'Aktiv', 'MyJohnDeere-ID', 'ID'], ...Store.all('felder').sort((a, b) => (K(a.kunde).name || '').localeCompare(K(b.kunde).name || '', 'de') || byName(a, b)).map(f => [K(f.kunde).name, f.name, f.betrieb, f.flaeche, yn(f.aktiv), f.jdId, f.id])];
  const parz = [['Kunde', 'Parzelle', 'Kultur', 'Fläche ha', 'Feld (MyJohnDeere)', 'Aktiv', 'ID'], ...Store.all('parzellen').sort((a, b) => (K(a.kunde).name || '').localeCompare(K(b.kunde).name || '', 'de') || byName(a, b)).map(p => [K(p.kunde).name, p.name, p.kultur, p.flaeche, feldById(p.feldId)?.name || '', yn(p.aktiv), p.id])];
  const use = prodUsage();
  const prod = [['Produkt', 'Zulassung', 'Einheit', 'Preis CHF', 'Inventar', 'Wert CHF', 'Inventar erfasst am', 'Zuletzt verwendet', 'Einsätze', 'Aktuell', 'ID'], ...Store.all('produkte').sort(byName).map(p => [p.name, p.zulassung, p.einheit, p.preis, p.inventar, p.inventar > 0 ? r2(p.inventar * (p.preis || 0)) : '', p.inventarAm, (use.get(p.id) || {}).last || '', (use.get(p.id) || {}).n || 0, yn(p.aktuell), p.id])];
  const verlauf = [['Produkt', 'Gültig ab', 'Name', 'Zulassung', 'Preis CHF']];
  Store.all('produkte').sort(byName).forEach(p => (p.verlauf || []).forEach(e => verlauf.push([p.name, e.ab === VERLAUF_START ? 'bisher' : e.ab, e.name, e.zulassung, e.preis])));
  const masch = [['Bezeichnung', 'Kurzname', 'Art.-Nr', 'Priorität', 'Verrechnung pro', 'Ansatz CHF', 'Flächenleistung ha/h', 'Arbeitsarten', 'Aktiv', 'ID'], ...Store.all('maschinen').sort(byPrio).map(m => [m.name, m.kurz, m.artNr, m.prio, m.einheit, m.ansatz, m.leistung, (m.arbeitsarten || []).join(', '), yn(m.aktiv), m.id])];
  const c = Store.cfg(), listen = [['Liste', 'Eintrag']];
  [['Arbeitsart', Lists.arbeitsarten()], ['Kultur', Lists.kulturen()], ['Düse', Lists.duesen()], ['Traktor', Lists.traktoren()]].forEach(([n, l]) => l.forEach(x => listen.push([n, x])));
  listen.push(['Einstellung', `Arbeitsbeginn ${c.beginn || ''}`], ['Einstellung', `Arbeitsende ${c.ende || ''}`], ['Export', `Stand ${new Date().toLocaleString('de-CH')}`]);
  return [{ name: 'Aufträge', rows: auftraege }, { name: 'Spritzprodukte', rows: spritz }, { name: 'Kunden', rows: kunden }, { name: 'Felder', rows: felder }, { name: 'Parzellen', rows: parz },
    { name: 'Produkte', rows: prod }, { name: 'Preisverlauf', rows: verlauf }, { name: 'Maschinen', rows: masch }, { name: 'Listen', rows: listen }];
}
function exportAllXlsx() {
  try {
    const sh = bakErweitern(exportAllSheets(), Store.data);
    download(`IM-Verwaltung-Daten_${todayIso()}.xlsx`, xlsxBlob(sh));
    toast(`Excel-Datei erstellt: ${sh.map(s => `${s.name} ${s.rows.length - 1}`).join(' · ')}`, 6000);
  } catch (e) { toast('Excel-Export fehlgeschlagen: ' + e.message, 6000); }
}
