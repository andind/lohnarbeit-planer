/* IM-Verwaltung – Modul Spritzen: Ansicht, Erfassung wie ErfassungPS, Produkte (Preisverlauf, Import Preisliste, Inventar), Parzellen, Abrechnung, ÖLN-Nachweis
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Modul Spritzen ================= */
const PROD_EINHEITEN = ['l', 'kg', 'g', 'ml', 'Stk'];
const isSprayName = s => /spritz|pflanzenschutz/i.test(s || '');
const isSpray = a => !!a && isSprayName(a.arbeit);
// Pflanzenschutz älter als 3 Jahre: abgeschlossen – die Datenprüfung übergeht diese Aufträge, Verknüpfungen genügen als Text
const PS_ALT_JAHRE = 3;
const psCutoff = () => { const d = new Date(); d.setFullYear(d.getFullYear() - PS_ALT_JAHRE); return isoDate(d); };
const psAlt = a => isSpray(a) && !!(a.erledigtAm || a.datum || a.wunsch) && (a.erledigtAm || a.datum || a.wunsch) < psCutoff();
const sprayArbeit = () => Lists.arbeitsarten().find(isSprayName) || 'Spritzen';
const prodList = a => (a.produkte || []).filter(p => p.name);
const prodNames = a => prodList(a).map(p => p.name);
const r2 = n => Math.round(n * 100) / 100;
// Anzeige in der Planung: nur Produktnamen, ohne Aufwandmengen
function sprayShort(a, { noFeld } = {}) {
  if (!isSpray(a)) return '';
  const parts = [];
  if (a.feld && !noFeld) parts.push(`Feld ${esc(a.feld)}`);
  if (prodNames(a).length) parts.push('🧪 ' + prodNames(a).map(esc).join(', '));
  return parts.length ? `<div class="prods">${parts.join(' · ')}</div>` : '';
}
// Detail mit Mengen (Modul Spritzen, Tagesplan-Bild)
function sprayRows(a) {
  const fl = a.flaeche || 0, rows = [];
  if (a.wasser) rows.push({ name: 'Wasser', ha: `${fmtNum(a.wasser)} l/ha`, tot: fl ? `${fmtNum(r2(a.wasser * fl))} l` : '' });
  prodList(a).forEach(p => { const u = p.einheit || prodUnit(p.name); rows.push({ name: p.name, ha: p.menge != null ? `${fmtNum(p.menge)} ${u}/ha` : '–', tot: fl && p.menge != null ? `${fmtNum(r2(p.menge * fl))} ${u}` : '' }); });
  return rows;
}
function sprayTable(a) {
  const rows = sprayRows(a); if (!rows.length) return '';
  return `<table class="stab"><tbody>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.ha)}</td><td><b>${esc(r.tot)}</b></td></tr>`).join('')}</tbody></table>`;
}

/* ---------- Auftragsdialog: Bereich Spritzen ---------- */

/* ---------- Kleines Zweitfenster (über einem offenen Dialog) ---------- */
function smallDialog(title, body, okLabel, onSubmit) {
  let d2 = $('#dlg2');
  if (!d2) { d2 = document.createElement('dialog'); d2.id = 'dlg2'; document.body.appendChild(d2); }
  d2.innerHTML = `<form id="dlg2Form"><div class="dh"><h2>${title}</h2><button type="button" class="x" data-k2="close" aria-label="Schliessen">×</button></div>
    <div class="db">${body}</div>
    <div class="df"><span class="spacer"></span><button type="button" class="btn" data-k2="close">Abbrechen</button><button type="submit" class="btn primary">${okLabel}</button></div></form>`;
  const f2 = $('#dlg2Form');
  f2.addEventListener('click', e => { if (e.target.closest('[data-k2="close"]')) d2.close(); });
  f2.addEventListener('submit', async e => { e.preventDefault(); let res = onSubmit(new FormData(f2)); if (res && typeof res.then === 'function') res = await res; if (res !== false) d2.close(); });
  d2.showModal();
  const first = f2.querySelector('input'); if (first && matchMedia('(pointer:fine)').matches) first.focus();
}

/* ---------- Ansicht «Spritzen» ---------- */
function sprayDays() {
  const S = App.spray, out = [];
  let d = parseDate(S.von); const end = parseDate(S.bis < S.von ? S.von : S.bis);
  while (d <= end && out.length < 62) { out.push(isoDate(d)); d = addDays(d, 1); }
  return out;
}
// Auswahl für den Produktbedarf: eingeplante sind standardmässig dabei (ausschliessbar), nicht eingeplante werden von Hand eingeschlossen
const spSet = k => { try { return new Set(JSON.parse(ls(k) || '[]')); } catch { return new Set(); } };
const spSave = () => { ls('lp_spex', JSON.stringify([...App.spray.ex])); ls('lp_spinc', JSON.stringify([...App.spray.inc])); };
function spInit() { const S = App.spray; if (!S.ex) { S.ex = spSet('lp_spex'); S.inc = spSet('lp_spinc'); } return S; }
const spIn = a => { const S = spInit(); return a.datum ? !S.ex.has(a.id) : S.inc.has(a.id); };
const UNPL = 'unpl'; // Spalte «nicht eingeplant»
function spNeedOrders(days) {
  return Store.all('auftraege').filter(a => isSpray(a) && isOpen(a) && (a.datum ? days.includes(a.datum) : true) && spIn(a));
}
function sprayNeed(days) { // { prods: [{name, einheit, perDay:{d:n}, tot}], wasser:{perDay,tot}, flaeche:{perDay,tot}, missing, nUnpl, n }
  const prods = new Map(), wasser = { perDay: {}, tot: 0 }, flaeche = { perDay: {}, tot: 0 }; let missing = 0, nUnpl = 0;
  const list = spNeedOrders(days);
  list.forEach(a0 => {
    const a = a0.datum ? a0 : { ...a0, datum: UNPL }; if (!a0.datum) nUnpl++;
    const fl = a.flaeche; if (!fl) { missing++; return; }
    flaeche.perDay[a.datum] = (flaeche.perDay[a.datum] || 0) + fl; flaeche.tot += fl;
    if (a.wasser) { const w = a.wasser * fl; wasser.perDay[a.datum] = (wasser.perDay[a.datum] || 0) + w; wasser.tot += w; }
    prodList(a).forEach(p => {
      if (p.menge == null) return;
      const u = p.einheit || prodUnit(p.name), key = p.name + '|' + u, v = p.menge * fl;
      const e = prods.get(key) || { name: p.name, einheit: u, perDay: {}, tot: 0 };
      e.perDay[a.datum] = (e.perDay[a.datum] || 0) + v; e.tot += v; prods.set(key, e);
    });
  });
  const order = Lists.produkte().map(p => p.name);
  const plist = [...prods.values()].sort((x, y) => ((order.indexOf(x.name) + 1 || 999) - (order.indexOf(y.name) + 1 || 999)) || x.name.localeCompare(y.name, 'de'));
  return { prods: plist, wasser, flaeche, missing, nUnpl, n: list.length };
}
function sprayCard(a) {
  const s = statusOf(a), m = maschine(a.maschine);
  const inc = isOpen(a) && spIn(a);
  return `<article class="card ${isOpen(a) ? (inc ? 'spon' : 'spoff') : ''}" data-act="editOrder" data-id="${a.id}">
    ${isOpen(a) ? `<label class="spinc" data-stop title="Im Produktbedarf mitrechnen"><input type="checkbox" data-in="spInc" value="${a.id}" ${inc ? 'checked' : ''}><span>${inc ? 'im Bedarf' : 'nicht im Bedarf'}</span></label>` : ''}
    <div class="row1"><div class="title">${a.datum ? `<span class="tmx">${timeRange(a)}</span> ` : ''}${esc(kundeName(a.kunde))}</div><span class="badge ${s}">${STATUS[s]}</span></div>
    <div class="sub">${a.feld ? `Feld <b>${esc(a.feld)}</b> · ` : ''}${a.kultur ? `<span class="kultur">${esc(a.kultur)}</span> · ` : ''}${a.flaeche ? fmtNum(a.flaeche) + ' ha' : '<span style="color:var(--warn)">Fläche fehlt</span>'}</div>
    ${sprayTable(a) || '<div class="nr" style="margin-top:6px">Noch keine Produkte erfasst.</div>'}
    ${a.notiz ? `<div class="note">${esc(a.notiz)}</div>` : ''}
    <div class="meta">${a.datum ? (m ? `<span class="chip">${esc(m.name)}</span>` : '<span class="chip warn">keine Maschine</span>') : `<span class="chip ${wishLate(a) ? 'warn' : ''}">${wishTxt(a)}</span>`}
      <span class="nr" style="margin-left:auto">${esc(a.nr || '')}</span></div>
    ${!a.datum ? `<div class="actions"><button class="btn small primary" data-act="planOrder" data-id="${a.id}">Einplanen</button></div>` : ''}
  </article>`;
}
function sprayView() {
  return {
    toolbar() {
      return `<h1>Spritzen</h1>
        <button class="btn primary" data-act="newSpray">＋ Spritzauftrag</button>`;
    },
    content() {
      const t = App.spray.tab;
      const body = t === 'journal' ? journalContent() : t === 'abrechnung' ? abrechnungContent() : t === 'nachweis' ? nachweisContent() : t === 'stamm' ? stammContent() : t === 'vorbestellung' ? vbContent() : t === 'programme' ? vbProgContent() : this.planContent();
      return spTabs() + body;
    },
    planContent() {
      const S = App.spray, days = sprayDays(), sel = days.filter(d => !S.off.has(d));
      const need = sprayNeed(sel), cols = need.nUnpl ? [...sel, UNPL] : sel, showDays = cols.length > 1 && sel.length <= 7;
      const dayHead = d => d === UNPL ? 'nicht eingeplant' : fmtDate(d, { weekday: 'short', day: '2-digit', month: '2-digit' });
      const cell = (o, d, u) => o.perDay[d] ? `${fmtNum(r2(o.perDay[d]))}` : '';
      const table = need.prods.length || need.wasser.tot
        ? `<div class="tscroll"><table class="need"><thead><tr><th>Produkt</th>${showDays ? cols.map(d => `<th>${dayHead(d)}</th>`).join('') : ''}<th>Total</th><th></th></tr></thead><tbody>
            ${need.prods.map(p => `<tr><td>${esc(p.name)}</td>${showDays ? cols.map(d => `<td>${cell(p, d)}</td>`).join('') : ''}<td><b>${fmtNum(r2(p.tot))}</b></td><td>${esc(p.einheit)}</td></tr>`).join('')}
            ${need.wasser.tot ? `<tr class="water"><td>Wasser</td>${showDays ? cols.map(d => `<td>${cell(need.wasser, d)}</td>`).join('') : ''}<td><b>${fmtNum(r2(need.wasser.tot))}</b></td><td>l</td></tr>` : ''}
            <tr class="area"><td>Fläche</td>${showDays ? cols.map(d => `<td>${cell(need.flaeche, d)}</td>`).join('') : ''}<td><b>${fmtNum(r2(need.flaeche.tot))}</b></td><td>ha</td></tr>
          </tbody></table></div>`
        : '<p class="nr">Für die Auswahl sind keine Spritzaufträge mit Produkten vorhanden.</p>';
      const planned = Store.all('auftraege').filter(a => isSpray(a) && a.datum && sel.includes(a.datum) && statusOf(a) !== 'verrechnet')
        .sort((x, y) => x.datum.localeCompare(y.datum) || (startOf(x) ?? 0) - (startOf(y) ?? 0));
      const unpl = Store.all('auftraege').filter(a => isSpray(a) && isOpen(a) && !a.datum).sort((x, y) => (x.wunsch || '9999').localeCompare(y.wunsch || '9999'));
      const nPlOff = planned.filter(a => isOpen(a) && !spIn(a)).length, nUOn = unpl.filter(spIn).length;
      const noMachine = !Store.all('maschinen').some(m => m.aktiv !== false && (m.arbeitsarten || []).some(isSprayName));
      const groups = sel.filter(d => planned.some(a => a.datum === d)).map(d => {
        const list = planned.filter(a => a.datum === d), fl = list.reduce((s, a) => s + (a.flaeche || 0), 0);
        return `<div class="section-h">${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })} · ${list.length} ${list.length > 1 ? 'Aufträge' : 'Auftrag'} · ${fmtNum(r2(fl))} ha</div>
          <div class="list grid">${list.map(sprayCard).join('')}</div>`;
      }).join('');
      return `${noMachine ? '<div class="panel hintp">Tipp: Lege unter <b>Maschinen</b> eine Feldspritze mit der Arbeitsart «Spritzen» an – dann kannst du Spritzaufträge in der Planung einplanen.</div>' : ''}
        <div class="cols"><div>
          <div class="panel"><h2>Tage auswählen</h2>
            <div class="two"><label class="fld"><span>Von</span><input class="input" type="date" value="${S.von}" data-in="spVon"></label>
              <label class="fld"><span>Bis</span><input class="input" type="date" value="${S.bis}" data-in="spBis"></label></div>
            <div class="seg" style="margin-bottom:10px">${[['heute', 'Heute'], ['morgen', 'Morgen'], ['woche', 'Diese Woche'], ['next', 'Nächste Woche']].map(([k, l]) => `<button type="button" data-act="spPreset" data-v="${k}">${l}</button>`).join('')}</div>
            ${days.length > 1 ? `<div class="chips daychips">${days.map(d => `<label><input type="checkbox" data-in="spDay" value="${d}" ${S.off.has(d) ? '' : 'checked'}><span>${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'numeric' })}</span></label>`).join('')}</div>` : ''}
          </div>
          <div class="panel"><h2>Produktbedarf</h2>
            <p>${sel.length} ${sel.length === 1 ? 'Tag' : 'Tage'} · ${need.n} ${need.n === 1 ? 'Auftrag' : 'Aufträge'} eingeschlossen${need.nUnpl ? ` (davon ${need.nUnpl} nicht eingeplant)` : ''}${nPlOff ? ` · ${nPlOff} eingeplante ausgeschlossen` : ''}</p>
            <p class="nr" style="margin-top:-4px">Mit dem Häkchen auf jedem Auftrag bestimmst du, ob er mitgerechnet wird.</p>
            ${table}
            ${need.missing ? `<p style="color:var(--warn)">⚠ ${need.missing} ${need.missing > 1 ? 'Aufträge ohne Fläche wurden' : 'Auftrag ohne Fläche wurde'} nicht mitgerechnet.</p>` : ''}
            ${need.prods.length || need.wasser.tot ? `<div class="btns"><button class="btn" data-act="spImg">Als Bild teilen</button><button class="btn" data-act="spCsv">CSV</button></div>` : ''}
          </div>
        </div><div>
          ${groups ? `<div class="spbtns top"><button type="button" class="btn mini" data-act="spExAll" data-v="0">alle eingeplanten einschliessen</button><button type="button" class="btn mini" data-act="spExAll" data-v="1">keine eingeplanten</button></div>${groups}` : '<div class="panel"><p>Keine Spritzaufträge an den ausgewählten Tagen eingeplant.</p></div>'}
          ${unpl.length ? `<div class="section-h spsec">Noch nicht eingeplant (${unpl.length}) · ${nUOn} im Bedarf
              <span class="spbtns"><button type="button" class="btn mini" data-act="spIncAll" data-v="1">alle einschliessen</button><button type="button" class="btn mini" data-act="spIncAll" data-v="0">keine</button></span></div>
            <div class="list grid">${unpl.map(sprayCard).join('')}</div>` : ''}
        </div></div>`;
    }
  };
}
function sprayPreset(k) {
  const t = new Date(); t.setHours(0, 0, 0, 0); let von = t, bis = t;
  if (k === 'morgen') { von = bis = addDays(t, 1); }
  if (k === 'woche') { von = mondayOf(t); bis = addDays(von, 6); }
  if (k === 'next') { von = addDays(mondayOf(t), 7); bis = addDays(von, 6); }
  App.spray.von = isoDate(von); App.spray.bis = isoDate(bis); App.spray.off.clear(); App.render();
}
function sprayNeedTable() {
  const sel = sprayDays().filter(d => !App.spray.off.has(d)), need = sprayNeed(sel);
  const rows = need.prods.map(p => [p.name, fmtNum(r2(p.tot)), p.einheit]);
  if (need.wasser.tot) rows.push(['Wasser', fmtNum(r2(need.wasser.tot)), 'l']);
  rows.push(['Fläche', fmtNum(r2(need.flaeche.tot)), 'ha']);
  const range = (sel.length === 1 ? fmtDate(sel[0], { weekday: 'long', day: 'numeric', month: 'long' }) : `${fmtDate(sel[0], { day: 'numeric', month: 'short' })} – ${fmtDate(sel[sel.length - 1], { day: 'numeric', month: 'short', year: 'numeric' })} (${sel.length} Tage)`)
  ;
  return { sel, need, rows, range };
}
function sprayCsv() {
  const { sel, need } = sprayNeedTable(), cols = need.nUnpl ? [...sel, UNPL] : sel;
  const head = ['Produkt', ...cols.map(d => d === UNPL ? 'nicht eingeplant' : d), 'Total', 'Einheit'];
  const line = (n, o, u) => [n, ...cols.map(d => o.perDay[d] ? r2(o.perDay[d]) : ''), r2(o.tot), u];
  const rows = [head, ...need.prods.map(p => line(p.name, p, p.einheit))];
  if (need.wasser.tot) rows.push(line('Wasser', need.wasser, 'l'));
  rows.push(line('Fläche', need.flaeche, 'ha'));
  download(`Produktbedarf_${sel[0]}_bis_${sel[sel.length - 1]}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function sprayImage() {
  const { rows, range, sel, need } = sprayNeedTable();
  const W = 1080, P = 48, F = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  cv.width = W; cv.height = 190 + 40 + rows.length * 64 + 90;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, cv.height);
  ctx.fillStyle = '#2f6b3a'; ctx.fillRect(0, 0, W, 190);
  ctx.font = F('600', 30); ctx.fillStyle = '#d9ead9'; ctx.fillText('Produktbedarf Spritzen', P, 62);
  ctx.font = F('700', 44); ctx.fillStyle = '#fff'; ctx.fillText(range, P, 128);
  ctx.font = F('500', 26); ctx.fillStyle = '#d9ead9'; ctx.fillText(`${need.n} ${need.n === 1 ? 'Auftrag' : 'Aufträge'}${need.nUnpl ? `, davon ${need.nUnpl} noch nicht eingeplant` : ''}`, P, 168);
  let y = 230;
  rows.forEach(([n, v, u], i) => {
    if (i % 2 === 0) { ctx.fillStyle = '#f6f5f1'; ctx.fillRect(0, y - 44, W, 64); }
    const total = n === 'Fläche';
    ctx.font = F(total ? '600' : '500', 34); ctx.fillStyle = total ? '#5c625d' : '#1d211e'; ctx.fillText(n, P, y);
    ctx.font = F('700', 36); ctx.textAlign = 'right'; ctx.fillStyle = '#1d211e'; ctx.fillText(v, W - P - 110, y);
    ctx.font = F('500', 32); ctx.textAlign = 'left'; ctx.fillStyle = '#5c625d'; ctx.fillText(u, W - P - 90, y);
    y += 64;
  });
  ctx.font = F('400', 22); ctx.fillStyle = '#5c625d'; ctx.fillText(`Erstellt ${new Date().toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })} · IM-Verwaltung`, P, y + 30);
  showImage('Produktbedarf', cv, `Produktbedarf_${sel[0]}_bis_${sel[sel.length - 1]}.png`, `Produktbedarf ${range}`);
}
function showImage(title, cv, fname, shareTitle, topHtml = '') {
  const canShare = !!(navigator.canShare && navigator.share);
  const body = `${topHtml}<img class="planimg" alt="${esc(title)}" src="${cv.toDataURL('image/png')}">`;
  const footer = `<span class="spacer"></span>
    ${canShare ? `<button type="button" class="btn primary" data-act="mpShare">Teilen…</button>` : ''}
    <button type="button" class="btn ${canShare ? '' : 'primary'}" data-act="mpSave">Bild speichern</button>
    ${navigator.clipboard && window.ClipboardItem ? '<button type="button" class="btn" data-act="mpCopy">Kopieren</button>' : ''}`;
  Dlg.open(esc(title), body, footer, () => true);
  Dlg.plan = { cv, fname, title: shareTitle || title };
}

/* ---------- Langes Drücken auf freie Stelle: passende, nicht eingeplante Aufträge ---------- */
function pickerDialog(d, mid, minute, all = false) {
  const m = maschine(mid);
  const list = Store.all('auftraege').filter(a => isOpen(a) && !a.datum && (all || !m || fits(m, a.arbeit)))
    .sort((x, y) => ((y.maschine === mid) - (x.maschine === mid)) || (x.wunsch || '9999').localeCompare(y.wunsch || '9999') || (x.nr || '').localeCompare(y.nr || ''));
  const hidden = all ? 0 : Store.all('auftraege').filter(a => isOpen(a) && !a.datum).length - list.length;
  const where = `${fmtDate(d, { weekday: 'short', day: '2-digit', month: '2-digit' })}${minute != null ? ' · ab ' + fromMin(Math.round(minute / 15) * 15) : ''} · ${esc(m ? m.name : 'ohne Maschine')}`;
  const body = `<p style="margin-top:0" class="nr">${where}${m && !all && (m.arbeitsarten || []).length ? ` · nur ${esc(m.arbeitsarten.join(', '))}` : ''}</p>
    ${list.length ? `<div class="rows">${list.map(a => `<div class="rowi" data-act="pickPlace" data-id="${a.id}">
        <div class="grow"><div class="t">${esc(kundeName(a.kunde))}</div>
          <div class="s">${artKultur(a)}${a.flaeche ? ` · ${fmtNum(a.flaeche)} ha` : ''}${(defaultDauer(m, a.flaeche) ?? a.dauer) ? ` · ${hrs(defaultDauer(m, a.flaeche) ?? a.dauer)}` : ''}</div>
          ${sprayShort(a)}${a.notiz ? `<div class="note">${esc(a.notiz)}</div>` : ''}</div>
        ${mid && a.maschine === mid ? '<span class="chip vmchip" title="Für diese Maschine vorausgewählt">🚜 vorausgewählt</span>' : ''}<span class="chip ${wishLate(a) ? 'warn' : ''}">${a.wunsch ? fmtDate(a.wunsch) : 'kein Wunsch'}</span></div>`).join('')}</div>`
      : `<div class="empty" style="padding:20px">Keine passenden Aufträge offen.</div>`}
    <div class="links" style="margin-top:12px">${hidden > 0 ? `<a href="#" data-act="pickAll">Alle ${hidden + list.length} offenen anzeigen</a>` : ''}<a href="#" data-act="pickNew">＋ Neuer Auftrag hier</a></div>`;
  Dlg.open('Auftrag einsetzen', body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button>`, () => true);
  Dlg.pick = { d, mid, minute };
}

/* ================= Spritzen: Erfassung wie ErfassungPS, Stammdaten, Abrechnung, ÖLN-Nachweis ================= */
const round05 = x => Math.round((x || 0) / 0.05) * 0.05;
const chf = x => (Math.round((x || 0) * 100) / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const prodById = id => id ? Store.get('produkte', id) : null;
const prodByName = n => (n && Store.all('produkte').find(p => p.name === n)) || null;
const prodOf = p => prodById(p.pid) || prodByName(p.name);
const prodUnit = name => (prodByName(name) || {}).einheit || 'l';
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'de');
const kundeOf = a => Store.get('kunden', a.kunde) || {};
// Erntejahr: ab 1. September zählt das Folgejahr
const ernteDefault = iso => { if (!iso) return null; const d = parseDate(iso), y = d.getFullYear(); return d.getMonth() >= 8 ? y + 1 : y; };
const ernteOf = a => a.erntejahr || ernteDefault(a.erledigtAm || a.datum, a.kultur);
const flOf = a => a.flaecheEff ?? a.flaeche ?? 0;
const sprayOrders = () => Store.all('auftraege').filter(isSpray);

/* ---------- Produktzeilen im Auftrag ---------- */
function prodOptions(curPid, curName) {
  const list = Store.all('produkte').filter(p => p.aktuell !== false).sort(byName);
  const cur = curPid ? prodById(curPid) : (curName ? prodByName(curName) : null);
  const opts = list.map(p => `<option value="${p.id}" ${cur && cur.id === p.id ? 'selected' : ''}>${esc(p.name)}${p.zulassung ? ' – ' + esc(p.zulassung) : ''}</option>`);
  if (cur && cur.aktuell === false) opts.unshift(`<option value="${cur.id}" selected>${esc(cur.name)} (nicht aktuell)</option>`);
  else if (!cur && curName) opts.unshift(`<option value="n:${esc(curName)}" selected>${esc(curName)}</option>`);
  return opts.join('');
}
const prodRow = (p = {}) => `<div class="prow"><select class="input" name="pname"><option value="">— Produkt —</option>${prodOptions(p.pid, p.name)}</select>
  <input class="input" name="pmenge" inputmode="decimal" value="${p.menge ?? ''}" placeholder="Menge"><span class="u">${esc(p.name ? (p.einheit || prodUnit(p.name)) : 'l')}/ha</span>
  <label class="noeln" title="Nicht ÖLN-konform"><input type="checkbox" name="poeln" ${p.nichtOeln ? 'checked' : ''}><span>⚠ÖLN</span></label>
  <button type="button" class="x" data-act="prodDel" aria-label="Entfernen">×</button></div>`;
const optList = (list, cur) => (cur && !list.includes(cur) ? [cur, ...list] : list).map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
function parzOptions(kid, cur) {
  const list = Store.all('parzellen').filter(p => p.kunde === kid && (p.aktiv !== false || p.id === cur)).sort(byName);
  return `<option value="">— keine —</option>` + list.map(p => `<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}${p.teil ? ' ' + esc(p.teil) : ''}${p.flaeche ? ` · ${fmtNum(p.flaeche)} ha` : ''}${p.kultur ? ` · ${esc(p.kultur)}` : ''}</option>`).join('');
}
// Vorgaben für neue Spritzaufträge: Düse IDK 03, Traktor JD 5125r, Wasser 200 l/ha
const SPRAY_DEF = { duese: 'idk03', traktor: 'jd5125r', wasser: 200 };
function sprayDefaults(a) {
  const key = x => norm(x).replace(/[^a-z0-9]/g, '');
  const pick = (list, k) => list.find(x => key(x) === k) || list.find(x => key(x).startsWith(k)) || '';
  if (a.wasser == null) a.wasser = SPRAY_DEF.wasser;
  if (!a.duese) a.duese = pick(Lists.duesen(), SPRAY_DEF.duese);
  if (!a.traktor) a.traktor = pick(Lists.traktoren(), SPRAY_DEF.traktor);
  return a;
}
function sprayBox(a) {
  const ps = prodList(a);
  return `<div class="box spraybox" id="sprayBox" ${isSpray(a) ? '' : 'hidden'}>
    <h4>🧪 Spritzen</h4>
    <div class="two">
      <label class="fld"><span>Parzelle</span><div class="withbtn"><select class="input" name="parzelle">${parzOptions(a.kunde, a.parzelle)}</select>
        <button type="button" class="btn" data-act="parzNew" title="Neue Parzelle" aria-label="Neue Parzelle">＋</button></div></label>
      <label class="fld"><span>Feld (Bezeichnung)</span><input class="input" name="feld" value="${esc(a.feld || '')}" placeholder="z.B. Grossacker"></label>
    </div>
    ${typeof ebSprayHtml === 'function' ? ebSprayHtml(a) : ''}
    <div class="two">
      <label class="fld"><span>Wassermenge (l/ha)</span><input class="input" name="wasser" inputmode="decimal" value="${a.wasser ?? ''}" placeholder="z.B. 200"></label>
      <label class="fld"><span>Stadium</span><input class="input" name="stadium" value="${esc(a.stadium || '')}" placeholder="z.B. BBCH 31"></label>
    </div>
    <div class="three">
      <label class="fld"><span>Düse</span><select class="input" name="duese"><option value="">—</option>${optList(Lists.duesen(), a.duese)}</select></label>
      <label class="fld"><span>Traktor</span><select class="input" name="traktor"><option value="">—</option>${optList(Lists.traktoren(), a.traktor)}</select></label>
      <label class="fld"><span>Erntejahr</span><input class="input" name="erntejahr" inputmode="numeric" value="${a.erntejahr ?? ernteDefault(a.datum || a.wunsch || todayIso()) ?? ''}" data-auto="${a.erntejahr == null ? 1 : 0}"></label>
    </div>
    <div class="checks"><label><input type="checkbox" name="nichtOeln" ${a.nichtOeln ? 'checked' : ''}> Nicht ÖLN-konform</label></div>
    <div class="fld" style="margin:10px 0 6px"><span>Produkte und Aufwandmenge pro ha</span></div>
    <div id="prodRows">${(ps.length ? ps : [{}]).map(prodRow).join('')}</div>
    <div class="links" style="margin-top:4px"><a href="#" data-act="prodAdd">＋ weiteres Produkt</a><a href="#" data-act="prodNew">Neues Produkt erfassen</a></div>
    <div id="sprayTot" class="sprtot"></div>
  </div>`;
}
function readSpray(f) {
  const produkte = $$('.prow', f).map(r => {
    const v = r.querySelector('select').value; if (!v) return null;
    const p = v.startsWith('n:') ? null : prodById(v), name = p ? p.name : v.slice(2);
    return { pid: p ? p.id : '', name, menge: num(r.querySelector('input[name="pmenge"]').value), einheit: p ? p.einheit : prodUnit(name), nichtOeln: r.querySelector('input[name="poeln"]').checked };
  }).filter(Boolean);
  const ej = num(f.erntejahr.value);
  return {
    parzelle: f.parzelle.value, feld: f.feld.value.trim(), wasser: num(f.wasser.value), stadium: f.stadium.value.trim(),
    duese: f.duese.value, traktor: f.traktor.value, nichtOeln: f.nichtOeln.checked,
    erntejahr: ej || ernteDefault(f.datum.value || f.wunsch.value || todayIso(), f.kultur.value), produkte,
    ...(typeof ebReadSpray === 'function' ? ebReadSpray(f) : {})
  };
}
function wireSpray(f) {
  const box = $('#sprayBox', f); if (!box) return;
  const upd = () => {
    box.hidden = !isSprayName(f.arbeit.value);
    $$('.prow', f).forEach(r => { const v = r.querySelector('select').value, p = v && !v.startsWith('n:') ? prodById(v) : null; r.querySelector('.u').textContent = (p ? p.einheit : v ? prodUnit(v.slice(2)) : 'l') + '/ha'; });
    const s = readSpray(f), fl = num(f.flaeche.value);
    const rows = sprayRows({ arbeit: 'Spritzen', flaeche: fl, ...s }).filter(r => r.tot);
    $('#sprayTot', f).innerHTML = fl && rows.length ? `<b>Bedarf für ${fmtNum(fl)} ha:</b> ${rows.map(r => `${esc(r.name)} ${esc(r.tot)}`).join(' · ')}` : (s.produkte.length ? '<span class="nr">Fläche eintragen, um den Bedarf zu berechnen.</span>' : '');
    const ej = ernteDefault(f.datum.value || f.wunsch.value || todayIso());
    if (f.erntejahr.dataset.auto === '1') f.erntejahr.value = ej ?? ''; else f.erntejahr.placeholder = ej ?? '';
  };
  const refreshParz = () => { const k = findKunde(f.kunde.value); const cur = f.parzelle.value; f.parzelle.innerHTML = parzOptions(k ? k.id : '', cur); };
  f.arbeit.addEventListener('change', upd);
  f.kunde.addEventListener('input', refreshParz);
  f.parzelle.addEventListener('change', () => {
    const p = Store.get('parzellen', f.parzelle.value); if (!p) return;
    f.feld.value = p.name;
    if (p.kultur && !f.kultur.value) { if (typeof kuSetOrderKultur === 'function') kuSetOrderKultur(f, p.kultur); else { if (![...f.kultur.options].some(o => o.value === p.kultur)) f.kultur.insertAdjacentHTML('beforeend', `<option>${esc(p.kultur)}</option>`); f.kultur.value = p.kultur; } }
    if (p.flaeche && !f.flaeche.value) { f.flaeche.value = p.flaeche; f.flaeche.dispatchEvent(new Event('input', { bubbles: true })); }
    upd();
  });
  f.erntejahr.addEventListener('input', () => { f.erntejahr.dataset.auto = f.erntejahr.value.trim() ? '0' : '1'; });
  f.addEventListener('input', e => { if (e.target.closest('#sprayBox') || e.target.name === 'flaeche') upd(); });
  f.addEventListener('change', e => { if (['pname', 'kultur', 'datum', 'wunsch', 'erledigtAm'].includes(e.target.name)) upd(); });
  f._sprayUpd = upd; f._refreshParz = refreshParz; upd();
  if (typeof ebWireSpray === 'function') ebWireSpray(f);
}

/* ---------- Produkte ---------- */
function productDialog(id, { fromOrder } = {}) {
  const p = id ? { ...Store.get('produkte', id) } : { id: uid(), einheit: 'l', aktuell: true, preis: 0 };
  const units = [...new Set([...PROD_EINHEITEN, p.einheit].filter(Boolean))];
  const body = `<label class="fld"><span>Produktname *</span><input class="input" name="name" value="${esc(p.name || '')}" required></label>
    <label class="fld"><span>Zulassungs-Nr. / Art</span><input class="input" name="zulassung" value="${esc(p.zulassung || '')}" placeholder="z.B. HZ, W-7294"></label>
    <div class="three">
      <label class="fld"><span>Einheit</span><select class="input" name="einheit">${units.map(u => `<option ${u === p.einheit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
      <label class="fld"><span>Preis CHF / Einheit</span><input class="input" name="preis" inputmode="decimal" value="${p.preis ?? ''}"></label>
      <label class="fld"><span>Inventar</span><input class="input" name="inventar" inputmode="decimal" value="${p.inventar ?? ''}"></label>
    </div>
    ${id ? `<label class="fld"><span>Änderungen von Name, Zulassung und Preis gelten ab</span><input class="input" type="date" name="ab" value="${todayIso()}" style="max-width:220px"></label>
    ${prodNext(p) ? `<p class="hintp panel">Geplante Änderung ab ${fmtDate(prodNext(p).ab, { day: '2-digit', month: '2-digit', year: 'numeric' })}: ${esc(prodNext(p).name)} · CHF ${chf(prodNext(p).preis)}</p>` : ''}` : ''}
    <label class="tog"><input type="checkbox" name="aktuell" ${p.aktuell !== false ? 'checked' : ''}> Aktuell (in der Auswahl anzeigen)</label>
    <div id="verlauf">${id ? verlaufHtml(p) : ''}</div>`;
  const save = async fd => {
    const name = String(fd.get('name') || '').trim(); if (!name) return false;
    if (Store.all('produkte').some(x => x.id !== p.id && norm(x.name) === norm(name)) && !await frage(`«${name}» gibt es schon. Trotzdem speichern?`)) return false;
    const old = p.name, zulassung = String(fd.get('zulassung') || '').trim(), preis = num(fd.get('preis')) ?? 0;
    let q = { ...p, einheit: fd.get('einheit'), inventar: num(fd.get('inventar')), aktuell: !!fd.get('aktuell') };
    if (!id) Object.assign(q, { name, zulassung, preis, geaendert: todayIso() });
    else if (name !== p.name || zulassung !== (p.zulassung || '') || Math.abs(preis - (p.preis || 0)) > 0.0001 || p._vchanged) {
      // Änderung mit Gültigkeitsdatum: frühere Aufträge behalten Preis und Namen von damals
      const ab = fd.get('ab') || todayIso();
      q = name !== p.name || zulassung !== (p.zulassung || '') || Math.abs(preis - (p.preis || 0)) > 0.0001 ? prodSetFrom(q, ab, { name, zulassung, preis }) : q;
      if (old !== q.name || prodAt(q, ab).name !== old) prodRenameOrders([{ p: q, ab: ab < todayIso() ? ab : VERLAUF_START, oldName: old }]);
    }
    delete q._vchanged;
    if (q.inventar !== p.inventar) q.inventarAm = todayIso();
    Store.put('produkte', q, { silent: !!fromOrder });
    return q;
  };
  if (fromOrder) {
    smallDialog('Neues Produkt', body, 'Produkt speichern', async fd => {
      const r = await save(fd); if (!r) return false;
      const f = Dlg.form;
      $$('select[name="pname"]', f).forEach(s => { const v = s.value; s.innerHTML = `<option value="">— Produkt —</option>${prodOptions(v.startsWith('n:') ? '' : v, v.startsWith('n:') ? v.slice(2) : '')}`; s.value = v; });
      const empty = $$('select[name="pname"]', f).find(s => !s.value);
      if (empty) empty.value = r.id; else $('#prodRows', f).insertAdjacentHTML('beforeend', prodRow({ pid: r.id, name: r.name }));
      f._sprayUpd && f._sprayUpd(); toast('Produkt erfasst');
    });
    return;
  }
  Dlg.open(id ? 'Produkt bearbeiten' : 'Neues Produkt', body,
    saveFooter(id ? `<button type="button" class="btn danger" data-act="prodDelete" data-id="${p.id}">Löschen</button>` : ''), async fd => !!(await save(fd)));
  // Verlaufseintrag löschen (wird beim Speichern übernommen)
  $('#verlauf', Dlg.form)?.addEventListener('click', async e => {
    const b = e.target.closest('[data-vdel]'); if (!b) return;
    if (!await frage('Diesen Eintrag aus dem Verlauf löschen?')) return;
    p.verlauf = (p.verlauf || []).filter(x => x.ab !== b.dataset.vdel);
    const cur = prodAt(p, todayIso()); Object.assign(p, { name: cur.name, zulassung: cur.zulassung, preis: cur.preis, _vchanged: true });
    const f = Dlg.form; f.name.value = p.name; f.zulassung.value = p.zulassung || ''; f.preis.value = p.preis ?? '';
    $('#verlauf', f).innerHTML = verlaufHtml(p);
  });
}
function newProductDialog() { productDialog(null, { fromOrder: true }); }
function productsDialog() { App.spray.tab = 'stamm'; App.spray.stamm = 'produkte'; App.go('spritzen'); }

/* ---------- Parzellen ---------- */
function parzelleDialog(id, { kunde, fromOrder } = {}) {
  const p = id ? { ...Store.get('parzellen', id) } : { id: uid(), kunde: kunde || '', aktiv: true };
  const ks = Store.all('kunden').filter(k => k.aktiv !== false || k.id === p.kunde).sort(byName);
  const body = `<label class="fld"><span>Kunde *</span><select class="input" name="kunde" required><option value="">—</option>${ks.map(k => `<option value="${k.id}" ${k.id === p.kunde ? 'selected' : ''}>${esc(kundeLabel(k))}</option>`).join('')}</select></label>
    <label class="fld"><span>Parzellenname *</span><input class="input" name="name" value="${esc(p.name || '')}" required></label>
    <div class="two">
      <label class="fld"><span>Kultur</span><select class="input" name="kultur"><option value="">—</option>${kuOptions(p.kultur, { exact: true, zw: false })}</select></label>
      <label class="fld"><span>Fläche (ha)</span><input class="input" name="flaeche" inputmode="decimal" value="${p.flaeche ?? ''}"></label>
    </div>
    <label class="fld" id="pfFeld"><span>Feld aus der Kundenkartei</span><select class="input" name="feldId">${feldOptions(p.kunde, p.feldId)}</select></label>
    <label class="tog"><input type="checkbox" name="aktiv" ${p.aktiv !== false ? 'checked' : ''}> Aktiv (in der Auswahl anzeigen)</label>`;
  const save = fd => {
    Object.assign(p, { feldId: fd.get('feldId') || '', kunde: fd.get('kunde'), name: String(fd.get('name') || '').trim(), kultur: fd.get('kultur'), flaeche: num(fd.get('flaeche')), aktiv: !!fd.get('aktiv') });
    if (!p.kunde || !p.name) { toast('Kunde und Name angeben'); return false; }
    Store.put('parzellen', p, { silent: !!fromOrder }); return p;
  };
  if (fromOrder) {
    smallDialog('Neue Parzelle', body, 'Parzelle speichern', fd => {
      const r = save(fd); if (!r) return false;
      const f = Dlg.form; f._refreshParz && f._refreshParz(); f.parzelle.value = r.id; f.parzelle.dispatchEvent(new Event('change')); toast('Parzelle erfasst');
    });
    return;
  }
  Dlg.open(id ? 'Parzelle bearbeiten' : 'Neue Parzelle', body,
    saveFooter(id ? `<button type="button" class="btn danger" data-act="parzDelete" data-id="${p.id}">Löschen</button>` : ''), fd => !!save(fd));
  const f = Dlg.form; f.kunde.addEventListener('change', () => { f.feldId.innerHTML = feldOptions(f.kunde.value, ''); });
}

/* ---------- Unteransichten des Moduls ---------- */
const SP_TABS = [['plan', 'Planung'], ['programme', 'Spritzprogramme'], ['journal', 'Journal'], ['abrechnung', 'Abrechnung'], ['nachweis', 'ÖLN-Nachweis'], ['vorbestellung', 'Vorbestellung'], ['stamm', 'Stammdaten']];
function spTabs() { return `<div class="seg sptabs">${SP_TABS.map(([k, l]) => `<button type="button" data-act="spTab" data-v="${k}" class="${App.spray.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
const yearsOf = () => [...new Set(sprayOrders().map(ernteOf).filter(Boolean))].sort((a, b) => b - a);

// Journal: alle Spritzaufträge durchsuchen

// Abrechnung pro Kunde und Zeitraum (Formeln wie ErfassungPS)

// ÖLN-Nachweis / Spritzprotokoll
// Briefkopf (Logo mit Adresse) oben auf der ersten Seite jedes Berichts
const LETTERHEAD = '<img class="lhead" src="logo.jpg" alt="Indermühle Lohnarbeiten · Maschinenvermietung">';
function printHtml(title, html, { noTitle, after } = {}) {
  let pa = $('#printArea'); if (!pa) { pa = document.createElement('div'); pa.id = 'printArea'; document.body.appendChild(pa); }
  pa.innerHTML = `${noTitle ? '' : `<h1 class="ptitle">${esc(title)}</h1>`}${html}<p class="pfoot">Erstellt ${new Date().toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })} · IM-Verwaltung v${APP_VERSION}</p>`;
  document.body.classList.add('printing');
  let fertig = false;
  const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); if (!fertig) { fertig = true; if (after) setTimeout(after, 300); } };
  window.addEventListener('afterprint', done);
  // erst drucken, wenn das Logo geladen ist
  const imgs = [...pa.querySelectorAll('img')].filter(i => !i.complete);
  Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 3000))])
    .then(() => setTimeout(() => { window.print(); setTimeout(done, 1000); }, 50));
}

// Stammdaten
function stammContent() {
  const S = App.spray; if (S.stamm === 'import') S.stamm = 'produkte'; const sub = S.stamm;
  const segs = `<div class="seg" style="margin-bottom:12px">${[['produkte', 'Produkte'], ['inventar', 'Inventar'], ['parzellen', 'Parzellen'], ['geraete', 'Düsen & Traktoren']].map(([k, l]) => `<button type="button" data-act="spStamm" data-v="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (sub === 'inventar') return segs + invStockContent();
  if (sub === 'parzellen') {
    const list = Store.all('parzellen').filter(p => (!S.pk || p.kunde === S.pk) && (S.pall || p.aktiv !== false)).sort((a, b) => kundeName(a.kunde).localeCompare(kundeName(b.kunde), 'de') || byName(a, b));
    return segs + `<div class="filters"><select class="input" data-combo data-in="spPk" style="width:auto;min-width:200px"><option value="">Alle Kunden</option>${Store.all('kunden').filter(k => k.aktiv !== false || k.id === S.pk).sort(byName).map(k => `<option value="${k.id}" ${k.id === S.pk ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select>
        <label class="tog"><input type="checkbox" data-in="spPall" ${S.pall ? 'checked' : ''}> auch inaktive</label><button class="btn primary" data-act="parzAdd">＋ Parzelle</button></div>
      <div class="rows">${list.map(p => `<div class="rowi ${p.aktiv === false ? 'off' : ''}" data-act="parzEdit" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${esc(kundeName(p.kunde))}${p.kultur ? ' · ' + esc(p.kultur) : ''}${feldById(p.feldId) ? ` · 🌾 Feld ${esc(feldById(p.feldId).name)}` : ''}</div></div><span class="num" style="width:auto">${p.flaeche ? fmtNum(p.flaeche) + ' ha' : ''}</span></div>`).join('') || '<div class="empty">Keine Parzellen.</div>'}</div>`;
  }
  if (sub === 'geraete') {
    const panel = (kind, title) => `<div class="panel"><h2>${title}</h2><div class="chips static">${Lists[kind]().map(x => `<span class="chip">${esc(x)}</span>`).join('') || '<span class="nr">Keine Einträge</span>'}</div>
      <div class="btns"><button class="btn" data-act="editList" data-kind="${kind}">Bearbeiten</button></div></div>`;
    return segs + `<div class="cols"><div>${panel('duesen', 'Düsen')}</div><div>${panel('traktoren', 'Traktoren')}</div></div>`;
  }
  const q = norm(S.prq);
  const use = prodUsage(), U = id => use.get(id) || { last: '', n: 0 };
  const srt = S.prs || 'name';
  const list = Store.all('produkte').filter(p => (S.prall || p.aktuell !== false) && (!q || [p.name, p.zulassung].join(' ').toLowerCase().includes(q)))
    .sort(srt === 'name' ? byName : srt === 'alt' ? (a, b) => U(a.id).last.localeCompare(U(b.id).last) || byName(a, b) : (a, b) => U(b.id).last.localeCompare(U(a.id).last) || byName(a, b));
  const seit = S.prseit || isoDate(addDays(new Date(), -730));
  const alte = prodUnused(seit, use);
  return segs + `<div class="filters"><input class="input search" type="search" placeholder="Produkt suchen…" value="${esc(S.prq)}" data-in="spPrq">
      <select class="input" data-plain data-in="spPrs" style="width:auto"><option value="name" ${srt === 'name' ? 'selected' : ''}>Sortierung: Name</option><option value="alt" ${srt === 'alt' ? 'selected' : ''}>Letzter Einsatz: am längsten her zuerst</option><option value="neu" ${srt === 'neu' ? 'selected' : ''}>Letzter Einsatz: neueste zuerst</option></select>
      <label class="tog"><input type="checkbox" data-in="spPrall" ${S.prall ? 'checked' : ''}> auch nicht aktuelle</label><button class="btn primary" data-act="prodAddNew">＋ Produkt</button></div>
    ${srt !== 'name' ? `<div class="panel deact"><label class="fld inl"><span>Nicht mehr verwendet seit</span><input class="input" type="date" data-in="spPrSeit" value="${seit}"></label>
      <button class="btn ${alte.length ? 'primary' : ''}" data-act="prodDeactOld" ${alte.length ? '' : 'disabled'}>${alte.length} Produkte auf «nicht aktuell» setzen</button>
      <span class="nr">Produkte mit Inventar-Bestand bleiben aktuell. Einzelne Produkte mit dem Schalter «aktuell» in der Zeile.</span></div>` : ''}
    <div class="btns" style="margin:0 0 10px"><button class="btn" data-act="invPrint" title="Liste aller aktuellen Produkte mit Spalte zum Abhaken beim Zählen">Zählliste drucken / PDF</button><button class="btn" data-act="invCsv">Inventar CSV</button><button class="btn" data-act="prodImport" title="Produkte und Preise aus einer Excel- oder CSV-Liste aktualisieren (z.B. jährliche Preisliste)">Preisliste importieren…</button></div>
    <p class="nr">${list.length} Produkte · Lagerwert Inventar CHF <span id="invTot">${chf(invTotal())}</span> · Bestand direkt eintragen, übrige Angaben durch Antippen der Zeile.</p>
    <div class="rows">${list.map(p => { const nx = prodNext(p); return `<div class="rowi prow2 ${p.aktuell === false ? 'off' : ''}" data-act="prodEdit" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name) || '<i class="nr">(ohne Name)</i>'}</div>
        <div class="s">${esc(p.zulassung || '')}${p.zulassung ? ' · ' : ''}CHF ${chf(p.preis)} / ${esc(p.einheit)} · <span class="${U(p.id).last && U(p.id).last >= seit ? '' : 'old'}">${U(p.id).last ? `zuletzt ${fmtDate(U(p.id).last, { day: '2-digit', month: '2-digit', year: 'numeric' })} (${U(p.id).n}×)` : 'nie verwendet'}</span>${nx ? ` · <span class="nxt">ab ${fmtDate(nx.ab, { day: '2-digit', month: '2-digit', year: '2-digit' })}: CHF ${chf(nx.preis)}${nx.name !== p.name ? ' · ' + esc(nx.name) : ''}</span>` : ''}</div></div>
      <div class="jedit" data-stop><label class="akt"><span>aktuell</span><input type="checkbox" data-in="spPrAkt" data-id="${p.id}" ${p.aktuell !== false ? 'checked' : ''}></label><label><span>Inventar ${esc(p.einheit || '')}</span><input class="input" data-in="spInv" data-id="${p.id}" inputmode="decimal" value="${p.inventar ?? ''}"></label></div>
      <span class="num invw">${p.inventar > 0 && p.preis ? 'CHF ' + chf(p.inventar * p.preis) : ''}</span></div>`; }).join('') || '<div class="empty">Keine Produkte.</div>'}</div>`;
}

// Kunden mit Spritzaufträgen – optional nur mit Daten in einem Zeitraum bzw. Erntejahr
const dOf = a => a.erledigtAm || a.datum || '';
function kundenMitSpritz(filter) {
  const ids = new Set(sprayOrders().filter(a => dOf(a) && (!filter || filter(a))).map(a => a.kunde));
  return Store.all('kunden').filter(k => ids.has(k.id)).sort(byName);
}
// Kunden der Spritz-Abrechnung; mit «nur offene» (S.ao, v128) nur Kunden mit mindestens einem noch nicht verrechneten Auftrag im Zeitraum
const billKunden = (S = App.spray) => kundenMitSpritz(S.ao ? (a => billFilter(S)(a) && statusOf(a) !== 'verrechnet') : billFilter(S));
const billOffen = b => b.rows.filter(r => statusOf(r.a) !== 'verrechnet').length;
const billFilter = (S = App.spray) => a => dOf(a) >= S.av && dOf(a) <= S.ab && (['erledigt', 'verrechnet'].includes(statusOf(a)) || (S.ag && statusOf(a) === 'geplant'));
// Nachweis: nicht ÖLN-konforme Aufträge und Produkte erscheinen nur in der Abrechnung
const nwProds = a => prodList(a).filter(p => !p.nichtOeln);
const nwOk = a => !a.nichtOeln && !(prodList(a).length && !nwProds(a).length);
const nwFilter = (S = App.spray) => a => ernteOf(a) === +S.ny && (S.ngep || statusOf(a) !== 'geplant') && nwOk(a);
// Sortierung Erntejahr › Kultur › Parzelle › Datum
const byKulturParz = (a, b) => (ernteOf(a) || 0) - (ernteOf(b) || 0) || (a.kultur || '~').localeCompare(b.kultur || '~', 'de') || (a.feld || '~').localeCompare(b.feld || '~', 'de') || dOf(a).localeCompare(dOf(b));
const groupBy = (list, key) => { const m = new Map(); list.forEach(x => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return [...m.entries()]; };

const MONATE_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
// Journal: chronologisch nach Ausführung; Erntejahr und Fläche direkt bearbeitbar
const byWhen = (a, b) => dOf(a).localeCompare(dOf(b)) || (a.zeit || '').localeCompare(b.zeit || '') || (a.nr || '').localeCompare(b.nr || '');
// Filter im Journal (Standard: geplante Aufträge ausgeblendet)
const JF_DEFAULT = { k: '', p: '', f: '', c: '', pr: '', st: 'ohne', von: '', bis: '' };
const jFeldOf = a => a.kfeld || (Store.get('parzellen', a.parzelle) || {}).feldId || '';
function journalFilter(S, skip = '') {
  const F = S.jf, y = S.jy || '';
  return a => (skip === 'k' || !F.k || a.kunde === F.k)
    && (skip === 'p' || !F.p || (a.feld || '') === F.p)
    && (skip === 'f' || !F.f || jFeldOf(a) === F.f)
    && (skip === 'c' || !F.c || (a.kultur || '') === F.c)
    && (skip === 'pr' || !F.pr || prodNames(a).includes(F.pr))
    && (skip === 'y' || !y || ernteOf(a) === +y)
    && (skip === 'st' || !F.st || (F.st === 'ohne' ? statusOf(a) !== 'geplant' : statusOf(a) === F.st))
    && (!F.von || dOf(a) >= F.von) && (!F.bis || dOf(a) <= F.bis);
}
function journalContent() {
  const S = App.spray; S.jf = S.jf || { ...JF_DEFAULT };
  const F = S.jf, q = norm(S.jq), y = S.jy || '', desc = S.jsort !== 'asc';
  const base = sprayOrders().filter(a => dOf(a));
  const all = base.filter(journalFilter(S)).filter(a => !q || [kundeName(a.kunde), a.feld, a.kultur, a.notiz, a.stadium, a.nr, ...prodNames(a)].join(' ').toLowerCase().includes(q));
  const list = all.slice().sort((a, b) => desc ? byWhen(b, a) : byWhen(a, b)), shown = list.slice(0, S.jlimit);
  const row = a => `<div class="rowi jrow" data-act="editOrder" data-id="${a.id}">
      <span class="num jd">${fmtDate(dOf(a), { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>
      <div class="grow"><div class="t">${esc(kundeName(a.kunde))}${a.feld ? ` <span class="nr">· ${esc(a.feld)}</span>` : ''}</div>
        <div class="s">${esc(a.kultur || 'ohne Kultur')}${a.stadium ? ` · ${esc(a.stadium)}` : ''} · ${prodList(a).map(p => `${esc(p.name)} ${fmtNum(p.menge)} ${esc(p.einheit || '')}`).join(', ') || 'keine Produkte'}</div></div>
      <div class="jedit" data-stop>
        <label><span>Erntejahr</span><span class="jstep"><button type="button" class="jsb" data-act="spJEjStep" data-id="${a.id}" data-d="-1" aria-label="Erntejahr minus 1">−</button><input class="input" data-in="spJEj" data-id="${a.id}" inputmode="numeric" value="${ernteOf(a) ?? ''}" title="Pfeiltasten ↑ ↓ ändern das Jahr"><button type="button" class="jsb" data-act="spJEjStep" data-id="${a.id}" data-d="1" aria-label="Erntejahr plus 1">+</button></span></label>
        <label><span>Fläche ha</span><input class="input" data-in="spJFl" data-id="${a.id}" inputmode="decimal" value="${flOf(a) || ''}"></label>
      </div>
      <span class="badge ${statusOf(a)}">${STATUS[statusOf(a)]}</span></div>`;
  const ha = l => fmtNum(r2(l.reduce((s, a) => s + flOf(a), 0)));
  const body = groupBy(shown, a => dOf(a).slice(0, 7)).map(([m, ma]) => `<div class="grp"><div class="grp-p">${esc(m ? MONATE_LANG[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : '')} <small>${ma.length} · ${ha(ma)} ha</small></div>
      <div class="rows">${ma.map(row).join('')}</div></div>`).join('');
  // Auswahllisten nur mit Werten, die bei den übrigen Filtern vorkommen
  const pool = k => base.filter(journalFilter(S, k));
  const uniq = arr => [...new Set(arr.filter(Boolean))].sort((x, z) => String(x).localeCompare(String(z), 'de'));
  const opt = (list, cur, label = x => x, val = x => x) => list.map(x => `<option value="${esc(val(x))}" ${String(val(x)) === String(cur) ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
  const kList = uniq(pool('k').map(a => a.kunde)).map(id => Store.get('kunden', id)).filter(Boolean).sort(byName);
  const fList = uniq(pool('f').map(jFeldOf)).map(feldById).filter(Boolean).sort(byName);
  const sel = (k, label, opts, all = 'Alle', combo = true) => `<label class="fld"><span>${label}</span><select class="input" ${combo ? 'data-combo' : ''} data-in="spJf" data-k="${k}"><option value="">${all}</option>${opts}</select></label>`;
  const active = [F.k && 'Kunde', F.p && 'Parzelle', F.f && 'Feld', F.c && 'Kultur', F.pr && 'Produkt', y && 'Erntejahr', F.st !== 'ohne' && 'Status', (F.von || F.bis) && 'Zeitraum'].filter(Boolean);
  const panel = `<div class="panel jfilter">
      <div class="jfgrid">
        ${sel('k', 'Kunde', opt(kList, F.k, k => k.name, k => k.id), 'Alle Kunden')}
        ${sel('p', 'Parzelle', opt(uniq(pool('p').map(a => a.feld)), F.p), 'Alle Parzellen')}
        ${sel('f', 'Feld (MyJohnDeere)', opt(fList, F.f, f => f.name + (F.k ? '' : ' · ' + kundeName(f.kunde)), f => f.id), 'Alle Felder')}
        ${sel('c', 'Kultur', opt(uniq(pool('c').map(a => a.kultur)), F.c), 'Alle Kulturen')}
        ${sel('pr', 'Produkt', opt(uniq(pool('pr').flatMap(prodNames)), F.pr), 'Alle Produkte')}
        <label class="fld"><span>Erntejahr</span><select class="input" data-in="spJy"><option value="">Alle Erntejahre</option>${uniq(pool('y').map(ernteOf)).sort((x, z) => z - x).map(v => `<option ${+y === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="fld"><span>Status</span><select class="input" data-plain data-in="spJf" data-k="st">${[['ohne', 'Ohne geplante'], ['', 'Alle'], ['geplant', 'Nur geplante'], ['erledigt', 'Nur erledigte'], ['verrechnet', 'Nur verrechnete']].map(([v, l]) => `<option value="${v}" ${F.st === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="fld"><span>Von</span><input class="input" type="date" data-in="spJf" data-k="von" value="${esc(F.von)}"></label>
        <label class="fld"><span>Bis</span><input class="input" type="date" data-in="spJf" data-k="bis" value="${esc(F.bis)}"></label>
      </div>
      <div class="btns"><button class="btn" data-act="spJfReset" ${active.length ? '' : 'disabled'}>Filter zurücksetzen</button></div></div>`;
  return `<div class="filters"><input class="input search" type="search" placeholder="Suchen: Kunde, Parzelle, Kultur, Produkt…" value="${esc(S.jq)}" data-in="spJq">
      <button class="btn ${S.jfOpen ? 'primary' : ''}" data-act="spJfToggle">☰ Filter${active.length ? ` (${active.length})` : ''}</button>
      <select class="input" data-in="spJsort" style="width:auto"><option value="desc" ${desc ? 'selected' : ''}>Neueste zuerst</option><option value="asc" ${desc ? '' : 'selected'}>Älteste zuerst</option></select></div>
    ${S.jfOpen ? panel : ''}
    <p class="nr">${list.length} Spritzaufträge · ${ha(list)} ha${active.length ? ` · gefiltert nach ${active.join(', ')}` : ''}${F.st === 'ohne' ? ' · ohne geplante' : ''} · Erntejahr und Fläche direkt ändern, übrige Angaben durch Antippen der Zeile.</p>
    ${body || '<div class="empty">Keine Treffer.</div>'}
    ${list.length > shown.length ? `<div class="btns" style="margin-top:10px"><button class="btn" data-act="spMore">Weitere ${Math.min(200, list.length - shown.length)} anzeigen</button></div>` : ''}`;
}
// Erntejahr im Journal per Pfeiltaste bzw. −/+ um ein Jahr ändern (speichert sofort)
function journalStep(inp, d) {
  const cur = num(inp.value) || ernteDefault(todayIso());
  inp.value = cur + d; journalEdit(inp);
}
// Direktbearbeitung im Journal
function journalEdit(el) {
  const a = Store.get('auftraege', el.dataset.id); if (!a) return;
  const v = num(el.value);
  if (el.dataset.in === 'spJEj') {
    if (!v || v < 1990 || v > 2100 || v !== Math.round(v)) { toast('Erntejahr bitte vierstellig eingeben, z.B. 2027'); el.value = ernteOf(a) ?? ''; return; }
    a.erntejahr = v;
  } else {
    if (v == null || v < 0) { toast('Fläche bitte als Zahl eingeben'); el.value = flOf(a) || ''; return; }
    if (a.flaecheEff != null || ['erledigt', 'verrechnet'].includes(statusOf(a))) a.flaecheEff = v; else a.flaeche = v;
    el.value = v;
  }
  Store.put('auftraege', { ...a }, { silent: true });
  el.classList.add('saved'); setTimeout(() => el.classList.remove('saved'), 900);
}

// Abrechnung: gegliedert nach Erntejahr, Kultur und Parzelle, ohne Preisherleitung.
// Fläche = Fläche aus dem Auftrag (effektiv gemeldet, sonst geplant) – keine Fläche aus Feldgrenzen oder MyJohnDeere (v112).
function billing(kid, von, bis, mitGeplant) {
  const k = Store.get('kunden', kid) || {};
  const preisHa = (k.preisSpritze || 0) + (k.preisFahrer || 0) + (k.preisTraktor || 0), zu = k.zuschlag || 0;
  const f = billFilter({ av: von, ab: bis, ag: mitGeplant });
  const orders = sprayOrders().filter(a => a.kunde === kid && dOf(a) && f(a)).sort(byKulturParz);
  let tA = 0, tM = 0;
  const rows = orders.map(a => { const r = billRow(a, flOf(a), preisHa, zu); tA += r.arbeit; tM += r.mittelTot; return r; });
  return { k, preisHa, zu, rows, tA, tM, total: tA + tM };
}
function billRow(a, fl, preisHa, zu) {
  const arbeit = round05(fl * preisHa);
  const mittel = prodList(a).map(p => {
    const pr = prodAt(prodOf(p), dOf(a)) || {}, preis = pr.preis || 0, preisZ = round05(preis * zu + preis), menge = (p.menge || 0) * fl, betrag = round05(menge * preisZ);
    return { name: p.name, zulassung: pr.zulassung || '', mengeHa: p.menge, einheit: p.einheit || pr.einheit || '', menge, preis, preisZ, betrag };
  });
  return { a, fl, arbeit, mittel, mittelTot: mittel.reduce((s, x) => s + x.betrag, 0) };
}
// Abrechnung für ausgewählte Spritzaufträge (für IM-Faktura): it = [{ a, fl }]
function billingFor(k, it) {
  const preisHa = (k.preisSpritze || 0) + (k.preisFahrer || 0) + (k.preisTraktor || 0), zu = k.zuschlag || 0;
  const rows = it.slice().sort((x, y) => byKulturParz(x.a, y.a)).map(x => billRow(x.a, x.fl, preisHa, zu));
  const tA = rows.reduce((s, r) => s + r.arbeit, 0), tM = rows.reduce((s, r) => s + r.mittelTot, 0);
  return { k, preisHa, zu, rows, tA, tM, total: tA + tM };
}
const billSpan = b => { const ds = b.rows.map(r => dOf(r.a)).filter(Boolean).sort(); return [ds[0] || todayIso(), ds[ds.length - 1] || todayIso()]; };
// Übergabe-Teil Pflanzenschutz (v149): Mittel als EIN Posten Art. 52, Beilage = Abrechnung Spritzarbeiten genau wie der Ausdruck in Spritzen › Abrechnung
const PSM_ART = '52', SPRITZ_ART = '30'; // Artikel in IM-Faktura: Pflanzenschutzmittel 52, Spritzarbeiten 30 (v158)
function fakturaPsTeil(b, von, bis) {
  if (!von) [von, bis] = billSpan(b);
  const pos = b.tM > 0 ? [{ kind: 'psm', art: PSM_ART, bez: 'Pflanzenschutzmittel', bem: 'gemäss Abrechnung (Beilage)', grp: 'Pflanzenschutzmittel', menge: 1, einh: '', preis: r2(b.tM) }] : [];
  return { pos, beilage: Object.assign(beilageAusdruck('Abrechnung Spritzarbeiten', billingHtml(b, von, bis), 'IM-Verwaltung'), { total: r2(b.total) }) };
}
// Beilage für IM-Faktura als Original-Ausdruck: HTML + die dazu nötigen Stile (inkl. Druck-Stile, ohne #printArea), Bilder mit voller Adresse
function beilageAusdruck(titel, html, app) {
  const box = document.createElement('div'); box.innerHTML = html;
  box.querySelectorAll('img[src]').forEach(i => i.setAttribute('src', new URL(i.getAttribute('src'), location.href).href));
  box.querySelectorAll('[data-act]').forEach(e => { e.removeAttribute('data-act'); e.removeAttribute('data-id'); e.classList.remove('click'); });
  const cls = new Set([...box.querySelectorAll('[class]')].flatMap(e => [...e.classList])), tags = new Set([...box.querySelectorAll('*')].map(e => e.tagName.toLowerCase()));
  const hit = sel => [...sel.matchAll(/\.([\w-]+)/g)].some(m => cls.has(m[1]));
  const clean = t => t.replace(/body\.printing\s+#printArea\s*/g, '').replace(/#printArea\s+/g, '').replace(/body\.printing\s+/g, '');
  const root = [], out = [];
  const take = r => { if (!r.selectorText) return; if (r.selectorText.trim() === ':root') { root.push(r.cssText.replace(':root', ':host')); return; } if (hit(r.selectorText)) out.push(clean(r.cssText)); };
  for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules; } catch { continue; }
    for (const r of rs) {
      if (r.selectorText) take(r);
      else if (r.media && /\bprint\b/.test(r.media.mediaText) && !/screen/.test(r.media.mediaText)) for (const x of r.cssRules) take(x); // Druck-Stile gelten in der Beilage immer
    }
  }
  const bf = getComputedStyle(document.body).fontFamily;
  return { titel, app, html: box.innerHTML, css: [...root, `:host { font-family: ${bf}; font-size: 10.5pt; line-height: 1.35; } ${[...tags].includes('table') ? 'table { border-collapse: collapse; }' : ''}`, ...out].join('\n') };
}

// Gliederung Erntejahr › Kultur › Parzelle: je Kultur eine eigene Tabelle (bleibt im Ausdruck möglichst auf einer Seite),
// je Parzelle ein Block, der nie getrennt wird – lieber eine Seite mehr als ein unübersichtlicher Umbruch
const BILL_COLS = '<colgroup><col style="width:10%"><col style="width:28%"><col style="width:16%"><col style="width:11%"><col style="width:11%"><col style="width:10%"><col style="width:14%"></colgroup>';
const NW_COLS = '<colgroup><col style="width:10%"><col style="width:7%"><col style="width:11%"><col style="width:26%"><col style="width:16%"><col style="width:12%"><col style="width:18%"></colgroup>';
function billingHtml(b, von, bis) {
  const sum = rs => rs.reduce((s, r) => s + r.arbeit + r.mittelTot, 0);
  const fl = rs => fmtNum(r2(rs.reduce((s, r) => s + r.fl, 0)));
  const jobRows = r => `<tr class="job click" data-act="editOrder" data-id="${r.a.id}"><td>${fmtDate(dOf(r.a), { day: '2-digit', month: '2-digit', year: '2-digit' })}</td><td>Arbeit Spritzen</td><td></td>
      <td></td><td class="n">${fmtNum(r.fl)} ha</td><td class="n">${chf(b.preisHa)}</td><td class="n"><b>${chf(r.arbeit)}</b></td></tr>
    ${r.mittel.map(m => `<tr class="mit click" data-act="editOrder" data-id="${r.a.id}"><td></td><td>${esc(m.name)}</td><td class="nr">${esc(m.zulassung)}</td><td class="n">${m.mengeHa != null ? fmtNum(m.mengeHa) + ' ' + esc(m.einheit) : ''}</td><td class="n">${fmtNum(r2(m.menge))} ${esc(m.einheit)}</td><td class="n">${chf(m.preisZ)}</td><td class="n">${chf(m.betrag)}</td></tr>`).join('')}`;
  const head = `<thead><tr><th>Datum</th><th>Position</th><th>Zulassung</th><th class="n">Menge/ha</th><th class="n">Menge</th><th class="n">Ansatz</th><th class="n">Betrag CHF</th></tr></thead>`;
  const body = groupBy(b.rows, r => ernteOf(r.a) || '').map(([j, jr]) => `<section class="jblk">
      <h3 class="gj"><span>Erntejahr ${esc(j || '–')}</span><span>${fl(jr)} ha · CHF ${chf(sum(jr))}</span></h3>
      ${groupBy(jr, r => r.a.kultur || '').map(([k, kr], ki) => `<div class="kblk"><table class="btab fx">${BILL_COLS}${ki === 0 ? head : ''}
        <tbody><tr class="gk"><td colspan="4">${esc(k || 'ohne Kultur')}</td><td class="n">${fl(kr)} ha</td><td></td><td class="n">${chf(sum(kr))}</td></tr></tbody>
        ${groupBy(kr, r => r.a.feld || '').map(([p, pr]) => `<tbody class="pblk"><tr class="gp"><td colspan="7">${esc(p || 'ohne Parzelle')}</td></tr>${pr.map(jobRows).join('')}</tbody>`).join('')}
      </table></div>`).join('')}</section>`).join('');
  return `<div class="bill">${LETTERHEAD}<div class="bill-h"><div><b>${esc(b.k.anrede ? b.k.anrede + ' ' : '')}${esc(b.k.name || '')}</b><br>${esc(b.k.adresse || '')}<br>${esc([b.k.plz, b.k.ort].filter(Boolean).join(' '))}</div>
      <div class="r"><b class="doctitle">Abrechnung</b><br>Spritzarbeiten ${fmtDate(von, { day: '2-digit', month: '2-digit', year: 'numeric' })} – ${fmtDate(bis, { day: '2-digit', month: '2-digit', year: 'numeric' })}</div></div>
    ${body}
    <div class="totblk"><table class="btab fx">${BILL_COLS}<tbody class="tots">
      <tr><td colspan="6">Total Arbeit (${fl(b.rows)} ha)</td><td class="n">${chf(b.tA)}</td></tr>
      <tr><td colspan="6">Total Mittel</td><td class="n">${chf(b.tM)}</td></tr>
      <tr class="tot"><td colspan="6">Total CHF</td><td class="n">${chf(b.total)}</td></tr></tbody></table></div></div>`;
}
function abrechnungContent() {
  const S = App.spray, ks = billKunden(S);
  if (S.ak && !ks.some(k => k.id === S.ak)) S.ak = '';
  const head = `<div class="filters">
      <label class="fld inl"><span>Von</span><input class="input" type="date" value="${S.av}" data-in="spAv"></label>
      <label class="fld inl"><span>Bis</span><input class="input" type="date" value="${S.ab}" data-in="spAb"></label>
      <label class="tog"><input type="checkbox" data-in="spAg" ${S.ag ? 'checked' : ''}> auch geplante</label>
      <label class="tog" title="Nur Kunden anzeigen, die im Zeitraum noch nicht verrechnete Aufträge haben"><input type="checkbox" data-in="spAo" ${S.ao ? 'checked' : ''}> nur Kunden mit offenen Aufträgen</label>
      <select class="input" data-combo data-in="spAk" style="width:auto;min-width:200px"><option value="">${S.ao ? 'Kunden mit offenen Aufträgen' : 'Alle Kunden'} (Übersicht, ${ks.length})</option>${ks.map(k => `<option value="${k.id}" ${k.id === S.ak ? 'selected' : ''}>${esc(kundeLabel(k))}</option>`).join('')}</select></div>`;
  if (!S.ak) {
    const sums = ks.map(k => ({ k, b: billing(k.id, S.av, S.ab, S.ag) })).filter(x => x.b.rows.length);
    const tot = sums.reduce((s, x) => s + x.b.total, 0);
    return head + (sums.length ? `<div class="tscroll"><table class="need"><thead><tr><th>Kunde</th><th>Aufträge</th><th>offen</th><th>Fläche ha</th><th>Arbeit</th><th>Mittel</th><th>Total CHF</th><th></th></tr></thead><tbody>
      ${sums.map(x => `<tr class="click" data-act="spAkSel" data-id="${x.k.id}"><td>${esc(x.k.name)}</td><td>${x.b.rows.length}</td><td>${billOffen(x.b) || '<span class="nr">–</span>'}</td><td>${fmtNum(r2(x.b.rows.reduce((s, r) => s + r.fl, 0)))}</td><td>${chf(x.b.tA)}</td><td>${chf(x.b.tM)}</td><td><b>${chf(x.b.total)}</b></td><td></td></tr>`).join('')}
      <tr class="area"><td>Total</td><td></td><td></td><td></td><td></td><td></td><td><b>${chf(tot)}</b></td><td></td></tr></tbody></table></div>
      <div class="btns"><button class="btn" data-act="spBillCsv">CSV (alle)</button><button class="btn" data-act="spBillPrintAll">Alle drucken / PDF</button><button class="btn" data-act="spBillFaktAll" title="Je Kunde mit offenen Aufträgen eine Übergabe an IM-Faktura">📤 Alle offenen an IM-Faktura</button></div>`
      : `<div class="empty">${S.ao ? 'Keine Kunden mit offenen Spritzaufträgen in diesem Zeitraum.' : 'Keine erledigten Spritzaufträge in diesem Zeitraum.'}</div>`);
  }
  const b = billing(S.ak, S.av, S.ab, S.ag);
  const offen = b.rows.filter(r => statusOf(r.a) === 'erledigt').length;
  return head + `${!b.preisHa ? '<p class="hintp panel">Für diesen Kunden sind keine Spritzpreise erfasst – unter <b>Kunden</b> ergänzen.</p>' : ''}
    <p class="nr">Zeile antippen, um den Auftrag zu bearbeiten.</p>
    <div class="panel">${billingHtml(b, S.av, S.ab)}
    <div class="btns"><button class="btn primary" data-act="spBillPrint">Drucken / PDF</button><button class="btn" data-act="spBillCsv">CSV</button><button class="btn" data-act="spBillFakt" title="Arbeit und Mittel zusammengefasst an IM-Faktura, Detailabrechnung als Beilage">📤 An IM-Faktura</button>
      ${offen ? `<button class="btn" data-act="spBillMark">${offen} als verrechnet markieren</button>` : ''}</div></div>`;
}
// Nach Druck/Export der Spritz-Abrechnung nachfragen, ob die enthaltenen erledigten Aufträge als verrechnet gelten (v127)
function spBillAsk(bs) {
  const L = bs.flatMap(b => b.rows.filter(r => statusOf(r.a) === 'erledigt').map(r => r.a));
  if (!L.length) return;
  const ks = groupBy(L, a => a.kunde).map(([kid, l]) => `<li>${esc(kundeName(kid))}: ${l.length} ${l.length === 1 ? 'Auftrag' : 'Aufträge'} · ${fmtNum(r2(l.reduce((s, a) => s + flOf(a), 0)))} ha</li>`).join('');
  const ids = L.map(a => a.id);
  Dlg.open('Aufträge abgerechnet?', `<p>Die Abrechnung enthält <b>${L.length} erledigte ${L.length === 1 ? 'Spritzauftrag' : 'Spritzaufträge'}</b>, die noch nicht verrechnet sind.</p>
      <ul style="margin:6px 0 10px 18px">${ks}</ul><p class="nr">Sollen sie jetzt auf «verrechnet» gestellt werden? Das lässt sich im Auftrag wieder ändern.</p>`,
    `<span class="spacer"></span><button type="button" class="btn" data-act="close">Nein, offen lassen</button><button type="submit" class="btn primary">✓ Ja, als abgerechnet markieren</button>`,
    () => { const ch = ids.map(id => Store.get('auftraege', id)).filter(a => a && statusOf(a) === 'erledigt').map(a => ({ ...a, status: 'verrechnet' }));
      if (ch.length) { Store.putMany('auftraege', ch); toast(`${ch.length} ${ch.length === 1 ? 'Auftrag' : 'Aufträge'} als verrechnet markiert`); App.render(); } return true; });
}
function billingCsv() {
  const S = App.spray, ids = S.ak ? [S.ak] : billKunden(S).map(k => k.id);
  const rows = [['Kunde', 'Erntejahr', 'Kultur', 'Parzelle', 'Datum', 'Fläche ha', 'Position', 'Zulassung', 'Menge/ha', 'Menge', 'Einheit', 'Ansatz CHF', 'Betrag CHF', 'Auftrag']];
  ids.forEach(id => { const b = billing(id, S.av, S.ab, S.ag); b.rows.forEach(r => {
    const d = dOf(r.a);
    rows.push([b.k.name, ernteOf(r.a), r.a.kultur, r.a.feld, d, r.fl, 'Arbeit Spritzen', '', '', r.fl, 'ha', b.preisHa.toFixed(2), r.arbeit.toFixed(2), r.a.nr]);
    r.mittel.forEach(m => rows.push([b.k.name, ernteOf(r.a), r.a.kultur, r.a.feld, d, r.fl, m.name, m.zulassung, m.mengeHa ?? '', r2(m.menge), m.einheit, m.preisZ.toFixed(2), m.betrag.toFixed(2), r.a.nr]));
  }); });
  download(`Abrechnung_Spritzen_${S.av}_bis_${S.ab}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  setTimeout(() => spBillAsk(ids.map(id => billing(id, S.av, S.ab, S.ag))), 400);
}

// ÖLN-Nachweis: ohne Hinweise auf nicht ÖLN-konforme Behandlungen; Zeilen öffnen den Auftrag
function nachweisRows() {
  const S = App.spray, f = nwFilter(S);
  return sprayOrders().filter(a => dOf(a) && f(a) && (!S.nk || a.kunde === S.nk) && (!S.nc || a.kultur === S.nc))
    .sort((a, b) => kundeName(a.kunde).localeCompare(kundeName(b.kunde), 'de') || byKulturParz(a, b));
}
function nachweisHtml(list) {
  const head = `<thead><tr><th>Datum</th><th class="n">ha</th><th>Stadium</th><th>Produkt</th><th>Zulassung</th><th class="n">Menge/ha</th><th>Bemerkung</th></tr></thead>`;
  const ha = l => fmtNum(r2(l.reduce((s, a) => s + flOf(a), 0)));
  const job = a => { const ps = nwProds(a).length ? nwProds(a) : [{}]; return ps.map((p, i) => `<tr class="${i ? 'mit' : 'job'} click" data-act="editOrder" data-id="${a.id}">
      <td>${i ? '' : fmtDate(dOf(a), { day: '2-digit', month: '2-digit', year: '2-digit' })}</td>
      <td class="n">${i ? '' : fmtNum(flOf(a))}</td><td>${i ? '' : esc(a.stadium || '')}</td>
      <td>${esc(p.name || '–')}</td><td>${esc(prodAt(prodOf(p), dOf(a)).zulassung || '')}</td>
      <td class="n">${p.menge != null ? fmtNum(p.menge) + ' ' + esc(p.einheit || '') : ''}</td><td>${i ? '' : esc(a.notiz || '')}</td></tr>`).join(''); };
  return groupBy(list, a => a.kunde).map(([kid, ol]) => {
    const k = Store.get('kunden', kid) || {};
    return `<div class="bill nachweis">${LETTERHEAD}<div class="bill-h"><div><b>${esc(k.name || '')}</b>${k.ort ? ', ' + esc([k.plz, k.ort].filter(Boolean).join(' ')) : ''}</div>
      <div class="r">Pflanzenschutz-Nachweis Erntejahr ${esc(App.spray.ny)}${App.spray.nc ? ' · ' + esc(App.spray.nc) : ''}</div></div>
      ${groupBy(ol, a => ernteOf(a) || '').map(([j, ja]) => `<section class="jblk">
        <h3 class="gj"><span>Erntejahr ${esc(j || '–')}</span><span>${ja.length} Behandlungen · ${ha(ja)} ha</span></h3>
        ${groupBy(ja, a => a.kultur || '').map(([kk, ka], ki) => `<div class="kblk"><table class="btab fx">${NW_COLS}${ki === 0 ? head : ''}
          <tbody><tr class="gk"><td colspan="5">${esc(kk || 'ohne Kultur')}</td><td class="n" colspan="2">${ka.length} × · ${ha(ka)} ha</td></tr></tbody>
          ${groupBy(ka, a => a.feld || '').map(([pp, pa]) => `<tbody class="pblk"><tr class="gp"><td colspan="7">${esc(pp || 'ohne Parzelle')}</td></tr>${pa.map(job).join('')}</tbody>`).join('')}
        </table></div>`).join('')}</section>`).join('')}
    </div>`;
  }).join('');
}
function nachweisContent() {
  const S = App.spray, ys = yearsOf(); if (!S.ny) S.ny = ys[0] || new Date().getFullYear();
  const f = nwFilter(S), ks = kundenMitSpritz(f);
  if (S.nk && !ks.some(k => k.id === S.nk)) S.nk = '';
  const list = nachweisRows(), kult = [...new Set(sprayOrders().filter(a => dOf(a) && f(a) && (!S.nk || a.kunde === S.nk)).map(a => a.kultur).filter(Boolean))].sort();
  if (S.nc && !kult.includes(S.nc)) S.nc = '';
  return `<div class="filters">
      <select class="input" data-in="spNy" style="width:auto">${(ys.length ? ys : [S.ny]).map(v => `<option ${+S.ny === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="input" data-combo data-in="spNk" style="width:auto;min-width:180px"><option value="">Alle Kunden (${ks.length})</option>${ks.map(k => `<option value="${k.id}" ${k.id === S.nk ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select>
      <select class="input" data-combo data-in="spNc" style="width:auto"><option value="">Alle Kulturen</option>${kult.map(c => `<option ${c === S.nc ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <label class="tog"><input type="checkbox" data-in="spNgep" ${S.ngep ? 'checked' : ''}> auch geplante</label></div>
    <p class="nr">${list.length} Behandlungen · ${new Set(list.map(a => a.kunde)).size} Kunden · Zeile antippen, um den Auftrag zu bearbeiten.</p>
    ${list.length ? `<div class="btns" style="margin-bottom:10px"><button class="btn primary" data-act="spNwPrint">Drucken / PDF</button><button class="btn" data-act="spNwCsv">CSV</button></div><div class="panel">${nachweisHtml(list)}</div>` : '<div class="empty">Keine Behandlungen für diese Auswahl.</div>'}`;
}
function nachweisCsv() {
  const rows = [['Erntejahr', 'Kunde', 'Ort', 'Datum', 'Parzelle', 'Kultur', 'Fläche ha', 'Stadium', 'Produkt', 'Zulassung', 'Menge/ha', 'Einheit', 'Wasser l/ha', 'Düse', 'Bemerkung']];
  nachweisRows().forEach(a => { const k = kundeOf(a); (nwProds(a).length ? nwProds(a) : [{}]).forEach(p => rows.push([ernteOf(a), k.name, k.ort, dOf(a), a.feld, a.kultur, flOf(a), a.stadium, p.name, (prodOf(p) || {}).zulassung, p.menge, p.einheit, a.wasser, a.duese, a.notiz])); });
  download(`OELN-Nachweis_${App.spray.ny}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
/* ================= Produkte: Preisverlauf mit Gültigkeit, Import von Preislisten, Inventar ================= */
// Verlauf je Produkt: p.verlauf = [{ ab:'YYYY-MM-DD', name, zulassung, preis }], ältester Eintrag ab '1900-01-01' = bisheriger Stand.
const VERLAUF_START = '1900-01-01';
function prodAt(pr, iso) {
  if (!pr) return {};
  const d = iso || todayIso();
  const v = (pr.verlauf || []).filter(e => e.ab <= d).sort((a, b) => a.ab.localeCompare(b.ab)).pop();
  return v ? { ...pr, name: v.name ?? pr.name, zulassung: v.zulassung ?? pr.zulassung, preis: v.preis ?? pr.preis } : pr;
}
const prodNext = pr => (pr.verlauf || []).filter(e => e.ab > todayIso()).sort((a, b) => a.ab.localeCompare(b.ab))[0] || null;
// neuen Stand ab Datum eintragen; Aufträge ab diesem Datum erhalten den neuen Namen
function prodSetFrom(pr, ab, vals) {
  const p = { ...pr, verlauf: (pr.verlauf || []).map(e => ({ ...e })) };
  if (!p.verlauf.length) p.verlauf.push({ ab: VERLAUF_START, name: pr.name, zulassung: pr.zulassung || '', preis: pr.preis || 0 });
  const prev = prodAt(p, ab);
  const e = { ab, name: vals.name ?? prev.name, zulassung: vals.zulassung ?? prev.zulassung, preis: vals.preis ?? prev.preis };
  const i = p.verlauf.findIndex(x => x.ab === ab);
  if (i >= 0) p.verlauf[i] = e; else p.verlauf.push(e);
  p.verlauf.sort((a, b) => a.ab.localeCompare(b.ab));
  const cur = prodAt(p, todayIso());
  Object.assign(p, { name: cur.name, zulassung: cur.zulassung, preis: cur.preis, geaendert: todayIso() });
  return p;
}
// Namensänderung in Aufträgen ab dem Gültigkeitsdatum nachführen (frühere Aufträge behalten den damaligen Namen)
function prodRenameOrders(list) {
  const ch = new Map();
  list.forEach(({ p, ab, oldName }) => {
    Store.all('auftraege').forEach(a => {
      if (!prodList(a).some(x => x.pid === p.id || (!x.pid && x.name === oldName))) return;
      const d = dOf(a) || a.wunsch || todayIso(); const nm = prodAt(p, d).name;
      const cur = ch.get(a.id) || a;
      const produkte = cur.produkte.map(x => (x.pid === p.id || (!x.pid && x.name === oldName)) && x.name !== nm && d >= ab ? { ...x, pid: p.id, name: nm } : x);
      if (produkte.some((x, i) => x !== cur.produkte[i])) ch.set(a.id, { ...cur, produkte });
    });
  });
  if (ch.size) Store.putMany('auftraege', [...ch.values()]);
  return ch.size;
}
// beim Start: fällig gewordene Änderungen übernehmen
function prodApplyDue() {
  const due = Store.all('produkte').filter(p => p.verlauf && p.verlauf.length).map(p => ({ p, cur: prodAt(p, todayIso()) }))
    .filter(({ p, cur }) => cur.name !== p.name || (cur.zulassung || '') !== (p.zulassung || '') || (cur.preis || 0) !== (p.preis || 0));
  if (!due.length) return 0;
  const ren = due.filter(({ p, cur }) => cur.name !== p.name).map(({ p, cur }) => ({ p: { ...p, name: cur.name }, ab: (p.verlauf.filter(e => e.ab <= todayIso()).pop() || {}).ab || todayIso(), oldName: p.name }));
  Store.putMany('produkte', due.map(({ p, cur }) => ({ ...p, name: cur.name, zulassung: cur.zulassung, preis: cur.preis })));
  if (ren.length) prodRenameOrders(ren);
  return due.length;
}

/* ---------- Verwendung der Produkte (letzter Einsatz) ---------- */
function prodUsage() {
  const byN = new Map(Store.all('produkte').map(p => [fold(p.name), p.id])), m = new Map();
  sprayOrders().forEach(a => { const d = dOf(a); if (!d) return; prodList(a).forEach(x => { const id = x.pid && Store.get('produkte', x.pid) ? x.pid : byN.get(fold(x.name)); if (!id) return; const u = m.get(id) || { last: '', n: 0 }; u.n++; if (d > u.last) u.last = d; m.set(id, u); }); });
  return m;
}
const prodUnused = (seit, use = prodUsage()) => Store.all('produkte').filter(p => p.aktuell !== false && !(p.inventar > 0) && !((use.get(p.id) || {}).last >= seit));
async function prodDeactOld() {
  const seit = App.spray.prseit || isoDate(addDays(new Date(), -730)), list = prodUnused(seit);
  if (!list.length) return;
  if (!await frage(`${list.length} Produkte, die seit ${fmtDate(seit, { day: '2-digit', month: '2-digit', year: 'numeric' })} nicht mehr verwendet wurden, auf «nicht aktuell» setzen?\n\nSie erscheinen dann nicht mehr in der Auswahl beim Erfassen; bestehende Aufträge und Berichte bleiben unverändert.`)) return;
  Store.putMany('produkte', list.map(p => ({ ...p, aktuell: false })));
  toast(`${list.length} Produkte auf «nicht aktuell» gesetzt`);
}
function prodAktToggle(el) {
  const p = Store.get('produkte', el.dataset.id); if (!p) return;
  Store.put('produkte', { ...p, aktuell: el.checked }, { silent: true });
  el.closest('.rowi')?.classList.toggle('off', !el.checked);
}

/* ---------- Inventar ---------- */
const invProducts = all => Store.all('produkte').filter(p => (p.name || '').trim() && (all || p.aktuell !== false || p.inventar > 0)).sort(byName);
const invTotal = () => Store.all('produkte').reduce((s, p) => s + (p.inventar > 0 ? p.inventar * (p.preis || 0) : 0), 0);
function invEdit(el) {
  const p = Store.get('produkte', el.dataset.id); if (!p) return;
  const t = el.value.trim(), v = t === '' ? null : num(t);
  if (t !== '' && (v == null || v < 0)) { toast('Inventar bitte als Zahl eingeben'); el.value = p.inventar ?? ''; return; }
  Store.put('produkte', { ...p, inventar: v, inventarAm: todayIso() }, { silent: true });
  el.classList.add('saved'); setTimeout(() => el.classList.remove('saved'), 900);
  const tot = $('#invTot'); if (tot) tot.textContent = chf(invTotal());
  const w = el.closest('.rowi')?.querySelector('.invw'); if (w) w.textContent = v > 0 && p.preis ? 'CHF ' + chf(v * p.preis) : '';
}
function inventoryHtml() {
  const list = invProducts(App.spray.invAll).filter(p => App.spray.invAll || p.inventar > 0 || p.aktuell !== false);
  const rows = list.map(p => `<tr><td>${esc(p.name)}</td><td class="nr">${esc(p.zulassung || '')}</td><td class="n">${p.inventar != null ? fmtNum(p.inventar) : ''}</td><td>${esc(p.einheit || '')}</td>
    <td class="n">${chf(p.preis)}</td><td class="n">${p.inventar > 0 ? chf(p.inventar * (p.preis || 0)) : ''}</td><td class="cnt"></td></tr>`).join('');
  return `<div class="bill inv"><div class="bill-h"><div><b>Inventarliste Pflanzenschutzmittel</b></div><div class="r">Stand ${fmtDate(todayIso(), { day: '2-digit', month: '2-digit', year: 'numeric' })}</div></div>
    <table class="btab"><thead><tr><th>Produkt</th><th>Zulassung</th><th class="n">Bestand</th><th>Einheit</th><th class="n">Preis CHF</th><th class="n">Wert CHF</th><th>Gezählt</th></tr></thead>
    <tbody>${rows}<tr class="tot invsum"><td colspan="5"><b>Lagerwert total</b></td><td class="n"><b>${chf(invTotal())}</b></td><td></td></tr></tbody></table></div>`;
}
function inventoryCsv() {
  const rows = [['Produkt', 'Zulassung', 'Bestand', 'Einheit', 'Preis CHF', 'Wert CHF', 'Inventar erfasst am']];
  invProducts(true).forEach(p => rows.push([p.name, p.zulassung, p.inventar ?? '', p.einheit, (p.preis || 0).toFixed(2), p.inventar > 0 ? (p.inventar * (p.preis || 0)).toFixed(2) : '', p.inventarAm || '']));
  download(`Inventar_${todayIso()}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

/* ---------- Dateien lesen: Excel (.xlsx) und CSV ---------- */
async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}
async function unzip(buf) { // minimaler ZIP-Leser (Zentralverzeichnis)
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Keine gültige Excel-Datei');
  const n = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true); const out = {};
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nlen = dv.getUint16(off + 28, true), xlen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true), loc = dv.getUint32(off + 42, true);
    const name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nlen));
    out[name] = { method, csize, loc };
    off += 46 + nlen + xlen + clen;
  }
  return async name => {
    const e = out[name]; if (!e) return null;
    const start = e.loc + 30 + dv.getUint16(e.loc + 26, true) + dv.getUint16(e.loc + 28, true);
    const data = u8.subarray(start, start + e.csize);
    return new TextDecoder().decode(e.method === 0 ? data : await inflateRaw(data));
  };
}
async function readXlsx(buf) {
  const get = await unzip(buf), xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const ss = await get('xl/sharedStrings.xml');
  const strings = ss ? [...xml(ss).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  // erstes Tabellenblatt laut Arbeitsmappe
  let sheet = 'xl/worksheets/sheet1.xml';
  try {
    const wb = xml(await get('xl/workbook.xml')), rels = xml(await get('xl/_rels/workbook.xml.rels'));
    const rid = wb.getElementsByTagName('sheet')[0].getAttribute('r:id') || wb.getElementsByTagName('sheet')[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const t = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid)?.getAttribute('Target');
    if (t) sheet = 'xl/' + t.replace(/^\/?xl\//, '').replace(/^\//, '');
  } catch { }
  const sx = await get(sheet); if (!sx) throw new Error('Tabellenblatt nicht gefunden');
  const col = r => { let c = 0; for (const ch of r.replace(/\d+$/, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  return [...xml(sx).getElementsByTagName('row')].map(row => {
    const out = [];
    [...row.getElementsByTagName('c')].forEach(c => {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const val = t === 's' ? strings[+v] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v;
      out[col(c.getAttribute('r') || 'A1')] = val;
    });
    return Array.from(out, x => x ?? '');
  });
}
function readCsv(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) || '';
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
async function readTable(file) {
  const buf = await file.arrayBuffer();
  const sig = new Uint8Array(buf.slice(0, 4)); // ZIP-Kennung «PK\3\4» = Excel
  if (sig[0] === 0x50 && sig[1] === 0x4b && sig[2] === 3 && sig[3] === 4) return readXlsx(buf);
  if (/\.xlsx?$/i.test(file.name)) throw new Error(/\.xls$/i.test(file.name) ? 'Bitte in Excel als .xlsx oder .csv speichern' : 'Keine gültige Excel-Datei');
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
  return readCsv(text.replace(/^﻿/, ''));
}

/* ---------- Import Preisliste: Produktname, Zulassung, Preis ab Datum ---------- */
const parsePrice = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const s = String(v).replace(/CHF|Fr\.?|\s|'|’/gi, ''); const m = s.match(/-?\d+(?:[.,]\d+)?/); return m ? +m[0].replace(',', '.') : null; };
const zulKey = z => { const m = String(z || '').toUpperCase().replace(/\s/g, '').match(/[A-Z]{0,2}-?\d{3,6}(?:-\d+)?/); return m ? m[0].replace(/^([A-Z]+)(\d)/, '$1-$2') : ''; };
const IMP_FIELDS = [['name', 'Produktname *', /produkt|bezeichnung|handelsname|artikel(?!.*n(r|um))|^name/i], ['zulassung', 'Zulassungs-Nr.', /zulass|bewillig|w-?nr|kenn|reg/i],
  ['preis', 'Preis CHF', /preis|chf|netto|betrag|fr\./i], ['einheit', 'Einheit', /einheit|^me$|unit|^eh$/i]];
function impGuess(rows) {
  let hi = 0, best = -1;
  rows.slice(0, 15).forEach((r, i) => { const sc = IMP_FIELDS.filter(([, , re]) => r.some(c => re.test(String(c || '').trim()))).length; if (sc > best) { best = sc; hi = i; } });
  const head = rows[hi] || [], map = {};
  IMP_FIELDS.forEach(([k, , re]) => { const i = head.findIndex((c, j) => re.test(String(c || '').trim()) && !Object.values(map).includes(j)); map[k] = i; });
  if (best < 1) { map.name = 0; return { hi: -1, map }; }
  return { hi, map };
}
function impMatch(rows, hi, map, { neu }) {
  const ps = Store.all('produkte'), byZ = new Map(), dupZ = new Set();
  ps.forEach(p => { const z = zulKey(p.zulassung); if (!z) return; if (byZ.has(z)) dupZ.add(z); byZ.set(z, p); });
  const used = new Set();
  return rows.slice(hi + 1).map((r, i) => {
    const cell = k => map[k] >= 0 ? String(r[map[k]] ?? '').trim() : '';
    const name = cell('name'); if (!name) return null;
    const zul = cell('zulassung'), preis = map.preis >= 0 ? parsePrice(r[map.preis]) : null, einheit = cell('einheit');
    const zk = zulKey(zul);
    let p = ps.find(x => !used.has(x.id) && fold(x.name) === fold(name));
    if (!p && zk && byZ.has(zk) && !dupZ.has(zk) && !used.has(byZ.get(zk).id)) p = byZ.get(zk);
    if (p) used.add(p.id);
    const zulCh = p && zul && (zulKey(zul) || zulKey(p.zulassung) ? zulKey(zul) !== zulKey(p.zulassung) : fold(zul) !== fold(p.zulassung));
    const ch = p ? [name !== p.name && 'Name', zulCh && 'Zulassung', preis != null && Math.abs(preis - (p.preis || 0)) > 0.0001 && 'Preis'].filter(Boolean) : [];
    return { ri: hi + 1 + i, name, zul, preis, einheit, p, ch, art: p ? (ch.length ? 'aendern' : 'gleich') : (neu ? 'neu' : 'ohne') };
  }).filter(Boolean);
}
async function prodImportStart() {
  const file = await pickFile('.xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); if (!file) return;
  let rows; try { rows = await readTable(file); while (rows.length && !rows[rows.length - 1].some(c => String(c ?? '').trim())) rows.pop(); } catch (e) { toast('Datei konnte nicht gelesen werden: ' + e.message, 5000); return; }
  if (!rows.length) { toast('Die Datei enthält keine Daten'); return; }
  const g = impGuess(rows), cols = Math.max(...rows.slice(0, 50).map(r => r.length));
  const head = g.hi >= 0 ? rows[g.hi] : [];
  const colOpt = (k, cur) => `<option value="-1">— keine —</option>` + Array.from({ length: cols }, (_, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(String(head[i] || '').trim() || 'Spalte ' + String.fromCharCode(65 + i))}</option>`).join('');
  const body = `<p class="nr" style="margin-top:0">${esc(file.name)} · ${rows.slice(g.hi + 1).filter(r => r.some(c => String(c ?? '').trim())).length} Zeilen</p>
    <div class="two"><label class="fld"><span>Gültig ab *</span><input class="input" type="date" name="ab" value="${todayIso()}" required></label>
      <label class="fld"><span>Überschriften in Zeile</span><input class="input" name="hi" inputmode="numeric" value="${g.hi + 1}"></label></div>
    <div class="two">${IMP_FIELDS.map(([k, l]) => `<label class="fld"><span>${l}</span><select class="input" data-plain name="col_${k}">${colOpt(k, g.map[k])}</select></label>`).join('')}</div>
    <div class="checks"><label><input type="checkbox" name="neu" checked> Produkte, die es noch nicht gibt, neu anlegen</label>
      <label><input type="checkbox" name="alt"> Produkte, die nicht in der Liste stehen, auf «nicht aktuell» setzen</label></div>
    <div id="impPrev"></div>`;
  Dlg.open('Produkte aktualisieren', body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Übernehmen</button>`, fd => {
    const st = read(); if (!st.ab) { toast('Gültig-ab-Datum angeben'); return false; }
    const all = impMatch(rows, st.hi, st.map, { neu: st.neu });
    // Abwahl merken: beim nächsten Import sind dieselben Produkte wieder abgewählt
    const mem = Store.cfg().impSkip || { ids: [], names: [] }, ids = new Set(mem.ids), names = new Set(mem.names);
    all.filter(r => r.art === 'aendern' || r.art === 'neu').forEach(r => {
      const off = skip.has(r.ri);
      if (r.p) off ? ids.add(r.p.id) : ids.delete(r.p.id); else off ? names.add(fold(r.name)) : names.delete(fold(r.name));
    });
    Store.setCfg({ impSkip: { ids: [...ids], names: [...names] } });
    const res = all.filter(r => !skip.has(r.ri));
    const upd = [], ren = [];
    res.filter(r => r.art === 'aendern').forEach(r => {
      const vals = { name: r.name }; if (r.ch.includes('Zulassung')) vals.zulassung = r.zul; if (r.ch.includes('Preis')) vals.preis = r.preis;
      const np = prodSetFrom(r.p, st.ab, vals); if (r.einheit && !r.p.einheit) np.einheit = r.einheit;
      np.aktuell = true; upd.push(np); if (r.name !== r.p.name) ren.push({ p: np, ab: st.ab, oldName: r.p.name });
    });
    const neu = res.filter(r => r.art === 'neu').map(r => {
      const base = { id: uid(), name: r.name, zulassung: r.zul, preis: r.preis || 0, einheit: r.einheit || 'l', aktuell: true };
      return st.ab > todayIso() ? { ...base, verlauf: [{ ab: VERLAUF_START, name: r.name, zulassung: r.zul, preis: 0 }, { ab: st.ab, name: r.name, zulassung: r.zul, preis: r.preis || 0 }], preis: 0 } : base;
    });
    const inList = new Set(res.filter(r => r.p).map(r => r.p.id));
    const alt = st.alt ? Store.all('produkte').filter(p => !inList.has(p.id) && p.aktuell !== false).map(p => ({ ...p, aktuell: false })) : [];
    if (!upd.length && !neu.length && !alt.length) { toast('Keine Änderungen'); return true; }
    Store.putMany('produkte', [...upd, ...neu, ...alt]);
    const nr = ren.length ? prodRenameOrders(ren) : 0;
    toast(`Produkte aktualisiert ab ${fmtDate(st.ab, { day: '2-digit', month: '2-digit', year: 'numeric' })}: ${upd.length} geändert, ${neu.length} neu${alt.length ? `, ${alt.length} nicht mehr aktuell` : ''}${nr ? ` · ${nr} Aufträge umbenannt` : ''}`, 6000);
    return true;
  });
  const f = Dlg.form;
  // abgewählte Zeilen (Zeilennummer der Datei); Vorbelegung aus dem letzten Import
  const mem = Store.cfg().impSkip || { ids: [], names: [] }, memIds = new Set(mem.ids), memNames = new Set(mem.names);
  const skip = new Set(impMatch(rows, g.hi, g.map, { neu: true }).filter(r => r.p ? memIds.has(r.p.id) : memNames.has(fold(r.name))).map(r => r.ri));
  const read = () => ({ ab: f.ab.value, hi: Math.max(0, (num(f.hi.value) || 1)) - 1, neu: f.neu.checked, alt: f.alt.checked,
    map: Object.fromEntries(IMP_FIELDS.map(([k]) => [k, +f['col_' + k].value])) });
  const prev = () => {
    const st = read();
    if (st.map.name < 0) { $('#impPrev', f).innerHTML = '<p class="hintp panel">Bitte die Spalte mit dem Produktnamen wählen.</p>'; return; }
    const res = impMatch(rows, st.hi, st.map, { neu: st.neu }).map(r => (r.art === 'aendern' || r.art === 'neu') && skip.has(r.ri) ? { ...r, aus: r.art, art: 'aus' } : r);
    const cnt = k => res.filter(r => r.art === k).length, wahl = res.filter(r => r.art === 'aendern' || r.art === 'neu' || r.art === 'aus');
    const future = st.ab > todayIso();
    const cb = r => r.art === 'aendern' || r.art === 'neu' || r.art === 'aus' ? `<input type="checkbox" data-ri="${r.ri}" ${r.art === 'aus' ? '' : 'checked'} aria-label="übernehmen">` : '';
    const line = r => `<tr class="${r.art}"><td class="cbx">${cb(r)}</td><td>${r.p && r.name !== r.p.name ? `${esc(r.p.name)} → <b>${esc(r.name)}</b>` : esc(r.name)}</td>
      <td class="nr">${r.ch.includes('Zulassung') ? `${esc(r.p.zulassung || '–')} → <b>${esc(r.zul)}</b>` : esc(r.zul || r.p?.zulassung || '')}</td>
      <td class="n">${r.preis == null ? '' : r.p && Math.abs(r.preis - (r.p.preis || 0)) > 0.0001 ? `${chf(r.p.preis)} → <b>${chf(r.preis)}</b>` : chf(r.preis)}</td>
      <td>${r.art === 'aus' ? `ausgeschlossen <span class="nr">(${r.aus === 'neu' ? 'neu' : 'ändern'})</span>` : { aendern: 'ändern', gleich: 'unverändert', neu: 'neu', ohne: 'übersprungen' }[r.art]}</td></tr>`;
    const order = { aendern: 0, neu: 1, aus: 2, ohne: 3, gleich: 4 };
    const shown = res.slice().sort((a, b) => order[a.art] - order[b.art] || a.ri - b.ri);
    const act = shown.filter(r => r.art !== 'gleich' && r.art !== 'ohne'), rest = shown.filter(r => r.art === 'gleich' || r.art === 'ohne').slice(0, 150);
    const allOn = wahl.length && wahl.every(r => r.art !== 'aus');
    $('#impPrev', f).innerHTML = `<p><b>${cnt('aendern')} ändern</b> · ${cnt('neu')} neu${cnt('aus') ? ` · <b>${cnt('aus')} ausgeschlossen</b>` : ''} · ${cnt('gleich')} unverändert${cnt('ohne') ? ` · ${cnt('ohne')} übersprungen` : ''}${future ? ` · gilt erst ab ${fmtDate(st.ab, { day: '2-digit', month: '2-digit', year: 'numeric' })}, bis dahin bleiben die bisherigen Angaben` : ''}</p>
      <p class="nr">Häkchen entfernen, um ein Produkt von der Aktualisierung bzw. Neuerfassung auszuschliessen – die Abwahl bleibt für den nächsten Import gespeichert.
        Abrechnungen verwenden den Preis, der am Tag des Auftrags gültig war; Aufträge ab dem Gültigkeitsdatum erhalten den neuen Produktnamen.</p>
      <div class="tscroll"><table class="btab imptab"><thead><tr><th class="cbx">${wahl.length ? `<input type="checkbox" data-riall ${allOn ? 'checked' : ''} aria-label="alle übernehmen" title="alle an/aus">` : ''}</th><th>Produkt</th><th>Zulassung</th><th class="n">Preis CHF</th><th></th></tr></thead><tbody>
      ${[...act, ...rest].map(line).join('')}</tbody></table></div>`;
    const ha = $('input[data-riall]', f); if (ha) ha.indeterminate = !allOn && wahl.some(r => r.art !== 'aus');
  };
  f.addEventListener('input', e => { if (e.target.dataset.ri == null && e.target.dataset.riall == null) prev(); });
  f.addEventListener('change', e => {
    if (e.target.dataset.ri != null) { const ri = +e.target.dataset.ri; e.target.checked ? skip.delete(ri) : skip.add(ri); }
    else if (e.target.dataset.riall != null) { const st = read(); impMatch(rows, st.hi, st.map, { neu: st.neu }).filter(r => r.art === 'aendern' || r.art === 'neu').forEach(r => e.target.checked ? skip.delete(r.ri) : skip.add(r.ri)); }
    const db = f.querySelector('.db'), y = db && db.scrollTop; prev(); if (db) db.scrollTop = y;
  });
  prev();
}

/* ---------- Preisverlauf im Produktfenster ---------- */
function verlaufHtml(p) {
  const v = (p.verlauf || []).slice().sort((a, b) => b.ab.localeCompare(a.ab));
  if (v.length < 2) return '';
  return `<div class="fld" style="margin-top:10px"><span>Verlauf (Abrechnungen verwenden den am Auftragstag gültigen Stand)</span></div>
    <div class="tscroll"><table class="btab vtab"><thead><tr><th>Gültig ab</th><th>Name</th><th>Zulassung</th><th class="n">Preis CHF</th><th></th></tr></thead><tbody>
    ${v.map(e => `<tr class="${e.ab > todayIso() ? 'future' : ''}"><td>${e.ab === VERLAUF_START ? 'bisher' : fmtDate(e.ab, { day: '2-digit', month: '2-digit', year: 'numeric' })}</td><td>${esc(e.name || '')}</td><td>${esc(e.zulassung || '')}</td><td class="n">${chf(e.preis)}</td>
      <td>${e.ab === VERLAUF_START ? '' : `<button type="button" class="x" data-vdel="${esc(e.ab)}" aria-label="Eintrag löschen">×</button>`}</td></tr>`).join('')}</tbody></table></div>`;
}
