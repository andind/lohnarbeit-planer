/* IM-Verwaltung – Saisonmodul Rübensamen: Bestellung, Ansicht, Druck/Excel, Saatauftrag
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Rübensamen: Saatgutbestellung Zuckerrüben (Saisonmodul, ein-/ausschaltbar) ================= */
// Ein Datensatz pro Jahr in «einstellungen», id «rs-<jahr>»:
// { jahr, dpha (Dosen/ha), mwst, versand (pro Dose), lege, fga, fgp,
//   sorten:[{id,name,gruppe:'std'|'conv',preis,versand}], cone:{name,preis,versand,faktor},
//   rows:[{id,kunde,name,ha:{sid:ha},cone,saat:[{d,ha,txt}],notiz}],
//   rest:{sid|'cone':Dosen}, extra:[{id,name,d:{sid:Dosen}}], best:{sid|'cone':Anzahl} }
const rsOn = () => !!Store.cfg().rsOn;
const rsId = y => 'rs-' + y;
const rsYears = () => Store.all('einstellungen').filter(r => /^rs-\d{4}$/.test(r.id)).map(r => r.jahr).sort((a, b) => b - a);
const rsGet = y => Store.get('einstellungen', rsId(y));
const rsBlank = y => ({ id: rsId(y), jahr: y, dpha: 1.2, mwst: 0.026, versand: 10, lege: 17, fga: 21, fgp: 0.2, sorten: [], cone: { name: 'Conviso One', preis: null, versand: 5, faktor: 1 }, rows: [], rest: {}, extra: [], best: {} });
const rsDefYear = () => { const d = new Date(); return d.getMonth() >= 7 ? d.getFullYear() + 1 : d.getFullYear(); };
function rsState() { if (!App.rs) App.rs = { y: null, sub: ls('lp_rsSub') || 'flaechen' }; if (!App.rs.y) App.rs.y = rsYears()[0] || rsDefYear(); return App.rs; }
const rsYear = () => rsState().y;
function rsRec() { const y = rsYear(); return rsGet(y) || rsBlank(y); }
function rsSave(rec, render = true) { Store.put('einstellungen', structuredClone(rec), { silent: true }); if (render) rsRender(); }
function rsRender() {
  setTimeout(() => {
    const a = document.activeElement, key = a && a.dataset ? a.dataset.rsk : null, sx = window.scrollX, sy = window.scrollY;
    const wrap = $('.rsmatrix'), wl = wrap ? wrap.scrollLeft : 0;
    App.render(); window.scrollTo(sx, sy);
    const w2 = $('.rsmatrix'); if (w2) w2.scrollLeft = wl;
    if (key) { const el = $(`[data-rsk="${key}"]`); if (el) { el.focus(); try { el.select(); } catch { } } }
  }, 0);
}
const rsNum = v => { const n = num(v); return n == null || !isFinite(n) ? null : n; };
const rsRowName = r => r.kunde ? kundeName(r.kunde) : (r.name || '–');
const rsConv = rec => rec.sorten.filter(s => s.gruppe === 'conv');
const rsStd = rec => rec.sorten.filter(s => s.gruppe !== 'conv');
const rsSorted = rec => [...rsStd(rec), ...rsConv(rec)];
const rsRowHa = (rec, r) => r2(rec.sorten.reduce((s, x) => s + ((r.ha || {})[x.id] || 0), 0));
const rsRowConvHa = (rec, r) => r2(rsConv(rec).reduce((s, x) => s + ((r.ha || {})[x.id] || 0), 0));
const rsRowCone = (rec, r) => r.cone != null ? r.cone : rsRowConvHa(rec, r); // Conviso One: ohne Eingabe = Fläche der Conviso-Sorten
const rsVersand = (rec, s) => s.versand != null ? s.versand : (rec.versand || 0);
const rsPreisDose = (rec, s) => s && s.preis != null ? r2(s.preis * (1 + (rec.mwst || 0)) + rsVersand(rec, s)) : null;
const rsConePreis = rec => rec.cone && rec.cone.preis != null ? r2(rec.cone.preis * (1 + (rec.mwst || 0)) + (rec.cone.versand ?? 0)) : null;
const rsCeil = x => x > 0 ? Math.ceil(x - 1e-9) : 0;
// Bedarf und Bestellung pro Sorte (wie in der Excel-Tabelle: Fläche × Dosen/ha − Restmenge + zusätzliche Abnehmer)
function rsNeed(rec) {
  const L = rsSorted(rec).map(s => {
    const ha = r2(rec.rows.reduce((t, r) => t + ((r.ha || {})[s.id] || 0), 0)), bedarf = r2(rec.rows.reduce((t, r) => t + ((r.ha || {})[s.id] || 0) * rsRowDpha(rec, r), 0)), rest = rec.rest[s.id] || 0;
    const extra = r2(rec.extra.reduce((t, x) => t + ((x.d || {})[s.id] || 0), 0)), total = r2(bedarf - rest + extra), vorschlag = rsCeil(total);
    const best = rec.best[s.id] != null ? rec.best[s.id] : vorschlag, pd = rsPreisDose(rec, s);
    return { key: s.id, s, name: s.name, gruppe: s.gruppe, ha, bedarf, rest, extra, total, vorschlag, best, manuell: rec.best[s.id] != null, pd, betrag: pd != null ? r2(best * pd) : 0 };
  });
  const c = rec.cone || {}, cha = r2(rec.rows.reduce((t, r) => t + (rsRowCone(rec, r) || 0), 0));
  if (cha || rec.best.cone != null || rsConv(rec).length) {
    const bedarf = r2(cha * (c.faktor ?? 1)), rest = rec.rest.cone || 0, total = r2(bedarf - rest), vorschlag = rsCeil(total), best = rec.best.cone != null ? rec.best.cone : vorschlag, pd = rsConePreis(rec);
    L.push({ key: 'cone', s: null, name: c.name || 'Conviso One', gruppe: 'cone', ha: cha, bedarf, rest, extra: 0, total, vorschlag, best, manuell: rec.best.cone != null, pd, betrag: pd != null ? r2(best * pd) : 0 });
  }
  return L;
}
// Gesäte Fläche pro Sorte: erledigte Saataufträge (gesät pro Sorte) + von Hand erfasste Saattermine mit Sorte
function rsGesaet(rec, r) {
  const g = {}; let ohne = 0;
  rsOrders(rec, r).filter(a => ['erledigt', 'verrechnet'].includes(statusOf(a))).forEach(a => {
    if (a.rsIst && Object.keys(a.rsIst).length) Object.entries(a.rsIst).forEach(([sid, ha]) => { g[sid] = r2((g[sid] || 0) + (ha || 0)); });
    else if ((a.rsSorten || []).length === 1) { const sid = a.rsSorten[0].sid; g[sid] = r2((g[sid] || 0) + (a.flaecheEff ?? a.flaeche ?? 0)); }
    else ohne = r2(ohne + (a.flaecheEff ?? a.flaeche ?? 0));
  });
  (r.saat || []).forEach(x => { if (!x.ha) return; if (x.sid) g[x.sid] = r2((g[x.sid] || 0) + x.ha); else ohne = r2(ohne + x.ha); });
  // nur eine Sorte bestellt: Saat ohne Sortenangabe (z.B. aus der Excel-Tabelle) gehört zu dieser Sorte
  const bestellt = Object.keys(r.ha || {}).filter(sid => r.ha[sid]);
  if (ohne && bestellt.length === 1) { g[bestellt[0]] = r2((g[bestellt[0]] || 0) + ohne); ohne = 0; }
  return { g, ohne, any: Object.keys(g).length > 0 || ohne > 0 };
}
// Conviso One in der Abrechnung: aus der Bestellung, von Hand überschreibbar
const rsConeAbr = (rec, r) => r.coneAbr != null ? r.coneAbr : r2((rsRowCone(rec, r) || 0) * (rec.cone.faktor ?? 1));
// Abrechnung pro Kunde: gesäte Fläche × Saatgutverbrauch des Kunden × Preis pro Dose (inkl. MwSt und Vertriebskosten)
function rsAbr(rec) {
  return rec.rows.map(r => {
    const G = rsGesaet(rec, r), dp = rsRowDpha(rec, r);
    const pos = rsSorted(rec).filter(s => (r.ha || {})[s.id] || G.g[s.id]).map(s => { const geplant = (r.ha || {})[s.id] || 0, ha = G.g[s.id] || 0, d = r2(ha * dp), pd = rsPreisDose(rec, s); return { sid: s.id, name: s.name, geplant, ha, d, pd, betrag: pd != null ? r2(d * pd) : null }; });
    const cq = rsConeAbr(rec, r); if (cq || rsRowCone(rec, r)) { const pd = rsConePreis(rec); pos.push({ name: rec.cone.name || 'Conviso One', geplant: rsRowCone(rec, r) || 0, ha: null, d: cq, pd, betrag: pd != null ? r2(cq * pd) : null, cone: true, manuell: r.coneAbr != null }); }
    return { r, G, dp, pos, total: r2(pos.reduce((t, p) => t + (p.betrag || 0), 0)) };
  }).filter(x => x.pos.length);
}
// Saat: verknüpfte Aufträge (aus dem Modul erstellt) und von Hand erfasste Termine
const rsRef = (rec, r) => `${rec.jahr}|${r.id}`;
const rsOrders = (rec, r) => Store.all('auftraege').filter(a => a.rsRef === rsRef(rec, r));
function rsSaatHtml(rec, r) {
  const d = s => s ? fmtDate(s, { day: '2-digit', month: '2-digit' }) : '';
  const O = rsOrders(rec, r).map(a => { const st = statusOf(a), done = st === 'erledigt' || st === 'verrechnet', ha = done ? (a.flaecheEff ?? a.flaeche) : a.flaeche;
    return `<span class="rssaat ${done ? 'ok' : ''}" data-act="editOrder" data-id="${a.id}" title="Auftrag ${esc(a.nr || '')} · ${esc(STATUS[st])}">${done ? '✓ ' : ''}${a.datum || a.erledigtAm ? d(done && a.erledigtAm ? a.erledigtAm : a.datum) : 'offen'}${ha ? ' · ' + fmtNum(ha) + ' ha' : ''}</span>`; });
  const sn = id => (rec.sorten.find(s => s.id === id) || {}).name || '';
  const M = (r.saat || []).map(x => `<span class="rssaat man" title="von Hand erfasst">${x.d ? d(x.d) : esc(x.txt || '')}${x.d && x.txt ? ' ' + esc(x.txt) : ''}${x.ha ? ' · ' + fmtNum(x.ha) + ' ha' : ''}${x.sid ? ' ' + esc(sn(x.sid)) : ''}</span>`);
  return [...O, ...M].join(' ');
}

/* ---------- Ansicht ---------- */
function rsView() {
  return {
    toolbar() {
      return `<h1>Rübensamen</h1><span class="spacer"></span>
        <button class="btn" data-rs="off" title="Modul aus der Navigation entfernen (Daten bleiben gespeichert; einschalten unter Mehr › Einstellungen)">Modul ausblenden</button>`;
    },
    content: rsContent
  };
}
function rsContent() {
  const S = rsState(), y = S.y, rec = rsRec(), has = !!rsGet(y), sub = ['flaechen', 'bestellung', 'abrechnung', 'sorten'].includes(S.sub) ? S.sub : S.sub === 'kosten' ? 'abrechnung' : 'flaechen';
  const years = [...new Set([...rsYears(), rsDefYear(), y])].sort((a, b) => b - a);
  const head = `<div class="filters vbhead">
      <label class="fld" style="margin:0"><span>Jahr</span><select class="input" data-rsin="year" style="width:auto">${years.map(j => `<option value="${j}" ${j === y ? 'selected' : ''}>${j}${rsGet(j) ? '' : ' (neu)'}</option>`).join('')}</select></label>
      <div class="seg">${[['flaechen', 'Flächen & Saat'], ['bestellung', 'Bestellung'], ['abrechnung', 'Abrechnung'], ['sorten', 'Sorten & Preise']].map(([k, l]) => `<button type="button" data-rs="sub" data-v="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>
      ${rsGet(y - 1) && !has ? `<button class="btn" data-rs="fromPrev">Aus ${y - 1} übernehmen</button>` : ''}
      ${has ? `<button class="btn" data-rs="print">Drucken / PDF</button><button class="btn" data-rs="xlsx">Excel</button>` : ''}
    </div>`;
  if (!has) return head + `<div class="panel"><h2>Rübensamen ${y}</h2>
      <p>Für ${y} ist noch nichts erfasst. ${rsGet(y - 1) ? `Übernimm Sorten, Preise und Kunden aus ${y - 1}, ` : ''}oder beginne mit den Sorten.</p>
      <div class="btns">${rsGet(y - 1) ? `<button class="btn primary" data-rs="fromPrev">Aus ${y - 1} übernehmen</button>` : ''}<button class="btn ${rsGet(y - 1) ? '' : 'primary'}" data-rs="start">${y} neu beginnen</button></div></div>`;
  return head + (sub === 'bestellung' ? rsOrderView(rec) : sub === 'abrechnung' ? rsAbrView(rec) : sub === 'sorten' ? rsSortenView(rec) : rsAreaView(rec));
}
function rsAreaView(rec) {
  const St = rsStd(rec), Cv = rsConv(rec), All = [...St, ...Cv];
  if (!All.length) return `<div class="panel"><h2>Flächen ${rec.jahr}</h2><p class="nr">Zuerst unter «Sorten & Preise» die Sorten erfassen.</p><div class="btns"><button class="btn primary" data-rs="sub" data-v="sorten">Sorten & Preise</button></div></div>`;
  const grp = `<tr class="rsgrp"><th></th><th></th><th colspan="3">Saatgutverbrauch</th>${St.length ? `<th colspan="${St.length}">Standard</th>` : ''}${Cv.length ? `<th colspan="${Cv.length}" class="conv">Conviso Smart</th>` : ''}<th class="conv">${esc(rec.cone.name || 'Conviso One')}</th><th></th><th></th><th></th></tr>`;
  const th = All.map(s => `<th class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}" title="${s.preis != null ? 'Grundpreis ' + chf(s.preis) : 'ohne Preis'}">${esc(s.name)}</th>`).join('');
  // v171: Total ha direkt hinter dem Kunden; Kunden ohne Fläche gelb = noch nicht bestellt
  const rows = rec.rows.map(r => { const ha = rsRowHa(rec, r); return `<tr class="${ha ? '' : 'rsleer'}"><th class="vbrh" data-rs="rowEdit" data-id="${r.id}" title="${ha ? '' : 'Noch keine Fläche bestellt – '}Kunde, Bemerkung und Saattermine bearbeiten">${esc(rsRowName(r))}${r.kunde ? '' : ' <span class="warnchip" title="Keinem Kunden zugeordnet">?</span>'}</th>
      <td class="n tot rstot">${ha ? fmtNum(ha) : '<span class="rsleerm">keine</span>'}</td>
      <td class="n"><input class="vbin sm" inputmode="decimal" data-rsin="lege" data-r="${r.id}" data-rsk="l-${r.id}" value="${r.lege ?? ''}" placeholder="${fmtNum(rec.lege)}" title="Legeabstand cm (leer = Standard)"></td>
      <td class="n"><input class="vbin sm" data-rsin="fga" data-r="${r.id}" data-rsk="g-${r.id}" value="${rsFgTxt(r.fga)}" placeholder="${fmtNum(rec.fga)}" title="Fahrgassenabstand m (leer = Standard, – = keine Fahrgassen)"></td>
      <td class="n rsdp ${rsRowEigen(r) ? '' : 'nr'}" title="${rsRowEigen(r) ? 'aus Legeabstand und Fahrgasse des Kunden' : 'Standard (Sorten & Preise)'}">${fmtNum(rsRowDpha(rec, r))}</td>
      ${All.map(s => `<td class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}"><input class="vbin" inputmode="decimal" data-rsin="ha" data-r="${r.id}" data-s="${s.id}" data-rsk="h-${r.id}-${s.id}" value="${(r.ha || {})[s.id] ?? ''}"></td>`).join('')}
      <td class="n conv"><input class="vbin ${r.cone == null ? 'auto' : ''}" inputmode="decimal" data-rsin="cone" data-r="${r.id}" data-rsk="c-${r.id}" value="${r.cone ?? (rsRowConvHa(rec, r) || '')}" title="${r.cone == null ? 'automatisch = Fläche der Conviso-Sorten; überschreibbar' : 'von Hand (leeren = automatisch)'}"></td>
      <td class="rssaatc">${rsSaatHtml(rec, r)}</td>
      <td><button type="button" class="btn mini" data-rs="mkOrder" data-id="${r.id}" title="Auftrag «Rüben säen» mit Fläche und Sorten erfassen">＋ Saat</button></td>
      <td><input class="vbin rsbem" data-rsin="notiz" data-r="${r.id}" data-rsk="n-${r.id}" value="${esc(r.notiz || '')}" placeholder="Bemerkung" title="Bemerkung zum Kunden (erscheint im Ausdruck und im Excel)"></td></tr>`; }).join('');
  const nLeer = rec.rows.filter(r => !rsRowHa(rec, r)).length;
  const need = rsNeed(rec), nb = Object.fromEntries(need.map(x => [x.key, x]));
  const tot = r2(rec.rows.reduce((t, r) => t + rsRowHa(rec, r), 0));
  return `<div class="panel"><h2>Flächen ${rec.jahr} ${nLeer ? `<span class="rsleerchip" title="Kunden ohne Fläche sind gelb markiert">${nLeer} ${nLeer === 1 ? 'Kunde' : 'Kunden'} noch ohne Bestellung</span> ` : ''}<small class="nr">ha pro Kunde und Sorte · ohne eigene Werte ${fmtNum(rec.dpha)} Dosen/ha${rec.ueber ? ` · Dosen/ha inkl. ${fmtNum(r2(rec.ueber * 100))} % Zuschlag für Überlappungen` : ''}</small></h2>
    <div class="vbmatrix rsmatrix"><table class="vbtab rstab"><thead>${grp}<tr><th class="vbc">Kunde</th><th class="n rstot">Total ha</th><th class="n" title="Legeabstand in cm">Lege cm</th><th class="n" title="Fahrgassenabstand in m">FG m</th><th class="n" title="Saatgutverbrauch Dosen pro ha">Dosen/ha</th>${th}<th class="n conv">ha</th><th>Saat</th><th></th><th style="text-align:left">Bemerkung</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th>Total ha</th><td class="n rstot"><b>${fmtNum(tot)}</b></td><td></td><td></td><td></td>${All.map(s => `<td class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}"><b>${fmtNum(nb[s.id]?.ha) || ''}</b></td>`).join('')}<td class="n"><b>${fmtNum(nb.cone?.ha) || ''}</b></td><td></td><td></td><td></td></tr>
        <tr class="rsdosen"><th>Bedarf Dosen</th><td class="n rstot">${fmtNum(r2(All.reduce((t, s) => t + (nb[s.id]?.bedarf || 0), 0)))}</td><td></td><td></td><td></td>${All.map(s => `<td class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}">${fmtNum(nb[s.id]?.bedarf) || ''}</td>`).join('')}<td class="n">${fmtNum(nb.cone?.bedarf) || ''}</td><td></td><td></td><td></td></tr></tfoot></table></div>
    <div class="btns"><button class="btn" data-rs="rowNew">＋ Kunde</button><button class="btn" data-rs="sortNew">＋ Sorte</button><span class="spacer"></span><button class="btn" data-rs="fahrer" title="Eine Seite (A4 quer) für den Schlepperfahrer: pro Kunde Sorten, Fläche, Dosen, Legeabstand und Fahrgassen">🖨 Übersicht Fahrer (PDF)</button></div>
    <p class="nr">Fläche direkt in die Zelle tippen (Tab springt weiter). Saatgutverbrauch: Legeabstand (cm) und Fahrgassenabstand (m) pro Kunde ergeben die Dosen/ha (leer = Standard aus «Sorten & Preise»); sie gelten für Bedarf und Abrechnung. Conviso One grau = automatisch (Fläche der Conviso-Sorten), überschreibbar. Gelb = Kunde hat noch keine Fläche bestellt. Kundennamen antippen für Zuordnung und Saattermine; Bemerkung direkt in der letzten Spalte. «＋ Saatauftrag» erfasst einen Auftrag «Rüben säen»; er erscheint danach in der Spalte Saat (✓ = erledigt).</p></div>`;
}
function rsOrderView(rec) {
  const need = rsNeed(rec), All = rsSorted(rec), sum = need.reduce((t, x) => t + x.betrag, 0);
  const gl = { std: 'Standard', conv: 'Conviso Smart', cone: 'Herbizid' };
  let lastG = '';
  const tr = x => { const g = x.gruppe === 'conv' ? 'conv' : x.gruppe === 'cone' ? 'cone' : 'std', gh = g !== lastG ? `<tr class="gk"><td colspan="10">${gl[g]}</td></tr>` : ''; lastG = g;
    return gh + `<tr class="${x.total < 0 ? 'vbover' : ''}${x.gruppe === 'conv' ? ' rsconv' : ''}"><td>${esc(x.name)}</td><td class="n">${fmtNum(x.ha)}</td><td class="n">${fmtNum(x.bedarf)}</td>
      <td class="n"><input class="vbin" inputmode="decimal" data-rsin="rest" data-k="${x.key}" data-rsk="r-${x.key}" value="${x.rest || ''}" placeholder="0" title="Restmenge an Lager (Dosen)"></td>
      <td class="n">${x.extra ? fmtNum(x.extra) : ''}</td><td class="n">${fmtNum(x.total)}</td>
      <td class="n"><input class="vbin ${x.manuell ? '' : 'auto'}" inputmode="decimal" data-rsin="best" data-k="${x.key}" data-rsk="b-${x.key}" value="${x.manuell ? x.best : ''}" placeholder="${x.vorschlag}" title="${x.manuell ? 'von Hand (leeren = Vorschlag)' : 'Vorschlag = Total aufgerundet'}"></td>
      <td class="n">${x.pd != null ? chf(x.pd) : '<span class="nr">–</span>'}</td><td class="n"><b>${x.betrag ? chf(x.betrag) : ''}</b></td>
      <td><input class="vbin rsbem" data-rsin="bem" data-k="${x.key}" data-rsk="bm-${x.key}" value="${esc((rec.bem || {})[x.key] || '')}" placeholder="Bemerkung" title="Bemerkung zur Bestellung dieser Sorte (erscheint im Ausdruck und im Excel)"></td></tr>`; };
  const ex = rec.extra.map(e => `<tr><th class="vbrh"><input class="vbin wide" data-rsin="exName" data-id="${e.id}" data-rsk="en-${e.id}" value="${esc(e.name || '')}" placeholder="Abnehmer"></th>
      ${All.map(s => `<td class="n"><input class="vbin" inputmode="decimal" data-rsin="exD" data-id="${e.id}" data-s="${s.id}" data-rsk="ed-${e.id}-${s.id}" value="${(e.d || {})[s.id] ?? ''}"></td>`).join('')}
      <td><button type="button" class="x" data-rs="exDel" data-id="${e.id}" aria-label="Entfernen">×</button></td></tr>`).join('');
  return `<div class="panel"><h2>Bestellung ${rec.jahr}</h2>
    <div class="tscroll"><table class="need vbneed rsneed"><thead><tr><th>Sorte</th><th class="n">ha</th><th class="n">Bedarf Dosen</th><th class="n">Restmenge</th><th class="n">Zusätzlich</th><th class="n">Total Bedarf</th><th class="n">Bestellung</th><th class="n">Preis/Dose</th><th class="n">Betrag CHF</th><th style="text-align:left">Bemerkung</th></tr></thead>
      <tbody>${need.map(tr).join('') || '<tr><td colspan="10" class="nr">Noch keine Sorten.</td></tr>'}</tbody>
      <tfoot><tr><th colspan="6">Total Bestellung</th><td class="n"><b>${fmtNum(need.reduce((t, x) => t + (x.key === 'cone' ? 0 : x.best), 0))} Dosen</b></td><td></td><td class="n"><b>${chf(sum)}</b></td><td></td></tr></tfoot></table></div>
    <p class="nr">Bedarf = ha × Saatgutverbrauch des Kunden (ohne eigene Werte ${fmtNum(rec.dpha)} Dosen/ha${rec.ueber ? `, inkl. ${fmtNum(r2(rec.ueber * 100))} % Zuschlag für Überlappungen` : ''}; Conviso One: ha × ${fmtNum(rec.cone.faktor ?? 1)}). Total Bedarf = Bedarf − Restmenge + Zusätzlich. Bestellung grau = Vorschlag (aufgerundet), überschreibbar. Preis/Dose = Grundpreis + ${fmtNum(r2((rec.mwst || 0) * 100))} % MwSt + Vertriebskosten.</p></div>
    <div class="panel"><h2>Zusätzliche Abnehmer <small class="nr">Dosen, z.B. Dardel</small></h2>
      ${rec.extra.length ? `<div class="vbmatrix"><table class="vbtab"><thead><tr><th class="vbc">Abnehmer</th>${All.map(s => `<th class="n">${esc(s.name)}</th>`).join('')}<th></th></tr></thead><tbody>${ex}</tbody></table></div>` : '<p class="nr">Keine.</p>'}
      <div class="btns"><button class="btn" data-rs="exAdd">＋ Abnehmer</button></div></div>`;
}
function rsAbrView(rec) {
  const S = rsState(), fk = S.ak || '', fs = S.as || 'alle';
  const all = rsAbr(rec), K = all.filter(k => (!fk || k.r.id === fk) && (fs === 'alle' || (fs === 'offen' ? !k.r.abr : !!k.r.abr)));
  const sum = r2(K.reduce((t, k) => t + k.total, 0)), miss = rec.sorten.filter(s => s.preis == null && rec.rows.some(r => (r.ha || {})[s.id])).map(s => s.name);
  const nOff = all.filter(k => !k.r.abr).length;
  const filt = `<div class="filters" style="margin-bottom:10px">
      <label class="fld" style="margin:0"><span>Kunde</span><select class="input" data-rsin="ak"><option value="">Alle Kunden</option>${rec.rows.slice().sort((a, b) => rsRowName(a).localeCompare(rsRowName(b), 'de')).map(r => `<option value="${r.id}" ${r.id === fk ? 'selected' : ''}>${esc(rsRowName(r))}</option>`).join('')}</select></label>
      <label class="fld" style="margin:0"><span>Abrechnung</span><select class="input" data-rsin="as">${[['alle', 'Alle'], ['offen', 'Nur offene'], ['abgerechnet', 'Nur abgerechnete']].map(([v, l]) => `<option value="${v}" ${v === fs ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <span class="spacer"></span><span class="nr">${all.length - nOff} von ${all.length} abgerechnet</span>
      ${K.length ? `<button class="btn" data-rs="abrPrint">Drucken / PDF</button>` : ''}</div>`;
  const blk = k => { const r = k.r;
    return `<tbody class="${r.abr ? 'rsabr' : ''}"><tr class="gk"><td colspan="5"><b>${esc(rsRowName(r))}</b> <span class="nr">${fmtNum(k.dp)} Dosen/ha${rsRowEigen(r) ? ` (Legeabstand ${fmtNum(r.lege || rec.lege)} cm, ${rsFgLbl(rec, r)})` : ''}</span>
        ${r.abr ? ` <span class="badge verrechnet">✓ abgerechnet ${esc(fmtDate(r.abr, { day: '2-digit', month: '2-digit', year: 'numeric' }))}</span>` : ''}
        ${!k.G.any ? ' <span class="badge offen">noch keine Saat gemeldet</span>' : ''}</td>
        <td class="n"><b>${chf(k.total)}</b></td>
        <td class="n">${r.abr ? `<button type="button" class="btn mini" data-rs="abrMark" data-id="${r.id}" data-v="0">Wieder offen</button>` : `<button type="button" class="btn mini primary" data-rs="abrMark" data-id="${r.id}" data-v="1">✓ Abgerechnet</button>`}</td></tr>
      ${k.pos.map(p => `<tr class="${p.sid && (rec.sorten.find(x => x.id === p.sid) || {}).gruppe === 'conv' ? 'rsconv' : ''}"><td>${esc(p.name)}</td><td class="n nr">${p.cone ? fmtNum(p.geplant) + ' ha' : fmtNum(p.geplant)}</td><td class="n">${p.cone ? '' : (p.ha ? fmtNum(p.ha) : '<span class="nr">–</span>')}</td>
        <td class="n">${p.cone ? `<input class="vbin ${p.manuell ? '' : 'auto'}" inputmode="decimal" data-rsin="coneAbr" data-r="${r.id}" data-rsk="ca-${r.id}" value="${p.manuell ? p.d : ''}" placeholder="${fmtNum(p.d)}" title="${p.manuell ? 'von Hand (leeren = aus der Bestellung)' : 'aus der Bestellung, überschreibbar'}"> <span class="nr">Einh.</span>` : fmtNum(p.d)}</td>
        <td class="n">${p.pd != null ? chf(p.pd) : '–'}</td><td class="n">${p.betrag != null ? chf(p.betrag) : ''}</td><td></td></tr>`).join('')}
      ${k.G.ohne ? `<tr><td colspan="7" class="nr">Zusätzlich ${fmtNum(k.G.ohne)} ha gesät ohne Sorte – Saattermin (Kundennamen unter «Flächen & Saat» antippen) oder Auftrag einer Sorte zuordnen.</td></tr>` : ''}</tbody>`; };
  return `<div class="panel"><h2>Abrechnung ${rec.jahr} <small class="nr">gesäte Fläche × Saatgutverbrauch × Preis pro Dose</small></h2>
    ${filt}
    ${miss.length ? `<p class="warnline">Ohne Preis: ${esc(miss.join(', '))} – unter «Sorten & Preise» erfassen.</p>` : ''}
    <div class="tscroll"><table class="need rskost"><thead><tr><th>Kunde / Sorte</th><th class="n">bestellt ha</th><th class="n">gesät ha</th><th class="n">Dosen</th><th class="n">Preis/Dose</th><th class="n">Betrag CHF</th><th></th></tr></thead>
      ${K.map(blk).join('') || '<tbody><tr><td colspan="7" class="nr">Keine Einträge für diese Auswahl.</td></tr></tbody>'}
      <tfoot><tr><th colspan="5">Total${fk || fs !== 'alle' ? ' (Auswahl)' : ''}</th><td class="n"><b>${chf(sum)}</b></td><td></td></tr></tfoot></table></div>
    <p class="nr">Gesät = Fläche aus «Erledigt melden» der Saataufträge (pro Sorte) und von Hand erfasste Saattermine mit Sorte. Dosen = gesät ha × Saatgutverbrauch des Kunden. Conviso One aus der Bestellung, überschreibbar.</p></div>`;
}
function rsSortenView(rec) {
  const S = rec.sorten, c = rec.cone;
  const korr = rsKorr(rec), dCalc = r2(2e6 / (rec.lege || 17) / 1e5 * korr);
  return `<div class="panel"><h2>Sorten & Preise ${rec.jahr}</h2>
    <div class="tscroll"><table class="need rssort"><thead><tr><th>Sorte</th><th>Gruppe</th><th class="n">Grundpreis CHF</th><th class="n">Vertriebskosten</th><th class="n">Preis/Dose</th><th></th></tr></thead><tbody>
      ${S.map((s, i) => `<tr><td><input class="vbin wide" data-rsin="sName" data-id="${s.id}" data-rsk="sn-${s.id}" value="${esc(s.name)}"></td>
        <td><select class="input small" data-rsin="sGruppe" data-id="${s.id}"><option value="std" ${s.gruppe !== 'conv' ? 'selected' : ''}>Standard</option><option value="conv" ${s.gruppe === 'conv' ? 'selected' : ''}>Conviso Smart</option></select></td>
        <td class="n"><input class="vbin" inputmode="decimal" data-rsin="sPreis" data-id="${s.id}" data-rsk="sp-${s.id}" value="${s.preis ?? ''}"></td>
        <td class="n"><input class="vbin ${s.versand == null ? 'auto' : ''}" inputmode="decimal" data-rsin="sVersand" data-id="${s.id}" data-rsk="sv-${s.id}" value="${s.versand ?? ''}" placeholder="${fmtNum(rec.versand)}"></td>
        <td class="n">${rsPreisDose(rec, s) != null ? chf(rsPreisDose(rec, s)) : '–'}</td>
        <td class="nowrap"><button type="button" class="btn mini" data-rs="sMove" data-id="${s.id}" data-d="-1" ${i ? '' : 'disabled'} title="nach oben">▲</button><button type="button" class="btn mini" data-rs="sMove" data-id="${s.id}" data-d="1" ${i < S.length - 1 ? '' : 'disabled'} title="nach unten">▼</button><button type="button" class="x" data-rs="sDel" data-id="${s.id}" aria-label="Entfernen">×</button></td></tr>`).join('')}
      <tr class="gk"><td colspan="6">Herbizid</td></tr>
      <tr><td><input class="vbin wide" data-rsin="cName" data-rsk="cn" value="${esc(c.name || '')}"></td><td><span class="nr">Einheiten/ha</span> <input class="vbin" inputmode="decimal" data-rsin="cFaktor" data-rsk="cf" value="${c.faktor ?? 1}" style="width:4em"></td>
        <td class="n"><input class="vbin" inputmode="decimal" data-rsin="cPreis" data-rsk="cp" value="${c.preis ?? ''}"></td><td class="n"><input class="vbin" inputmode="decimal" data-rsin="cVersand" data-rsk="cv" value="${c.versand ?? ''}"></td>
        <td class="n">${rsConePreis(rec) != null ? chf(rsConePreis(rec)) : '–'}</td><td></td></tr></tbody></table></div>
    <div class="btns"><button class="btn" data-rs="sortNew">＋ Sorte</button></div></div>
    <div class="panel"><h2>Berechnung</h2>
      <div class="three"><label class="fld"><span>Dosen pro ha (Kunden ohne eigene Werte)</span><input class="input" inputmode="decimal" data-rsin="dpha" data-rsk="dpha" value="${rec.dpha ?? ''}"></label>
        <label class="fld"><span>MwSt %</span><input class="input" inputmode="decimal" data-rsin="mwst" data-rsk="mwst" value="${rec.mwst != null ? r2(rec.mwst * 1000) / 10 : ''}"></label>
        <label class="fld"><span>Vertriebs- und Verwaltungskosten pro Dose CHF</span><input class="input" inputmode="decimal" data-rsin="versand" data-rsk="vers" value="${rec.versand ?? ''}"></label></div>
      <div class="three"><label class="fld"><span>Zuschlag Überlappungen % (alle Kunden ${rec.jahr})</span><input class="input" inputmode="decimal" data-rsin="ueber" data-rsk="ueber" value="${rec.ueber ? r2(rec.ueber * 100) : ''}" placeholder="0"></label></div>
      <p class="nr" style="margin-top:-6px">Wird beim Saatgutverbrauch jedes Kunden dazugerechnet (Dosen/ha × (1 + Zuschlag)) und gilt für Bestellung und Abrechnung.</p>
      <h4 style="margin:12px 0 6px">Dosen pro ha aus Legeabstand und Fahrgassen <small class="nr">Standardwerte; pro Kunde unter «Flächen & Saat»</small></h4>
      <div class="three"><label class="fld"><span>Legeabstand cm (50 cm Reihen)</span><input class="input" inputmode="decimal" data-rsin="lege" data-rsk="lege" value="${rec.lege ?? ''}"></label>
        <label class="fld"><span>Fahrgassenabstand m</span><input class="input" inputmode="decimal" data-rsin="fga" data-rsk="fga" value="${rec.fga ?? ''}"></label>
        <label class="fld"><span>Zuschlag Fahrgasse %</span><input class="input" inputmode="decimal" data-rsin="fgp" data-rsk="fgp" value="${rec.fgp != null ? r2(rec.fgp * 100) : ''}"></label></div>
      <p>${fmtNum(Math.round(2e6 / (rec.lege || 17)))} Körner/ha · Korrekturfaktor Fahrgassen ${fmtNum(r2(korr * 1000) / 1000)} → <b>${fmtNum(dCalc)} Dosen/ha</b> (1 Dose = 100 000 Körner)
        <button type="button" class="btn small" data-rs="dphaCalc" data-v="${dCalc}">Übernehmen</button></p>
      <p class="nr">Formel wie im Blatt «Preisberechnung»: Körner/ha = 2 000 000 / Legeabstand; Faktor = ((FG/3 − 1) × 6 + 4 × Zuschlag + 4) / (FG × 2).</p></div>`;
}
const rsKorrFg = (fg, p) => (((fg / 3 - 1) * 6) + (4 * p + 4)) / (fg * 2);
const rsKorr = rec => rsKorrFg(rec.fga || 21, rec.fgp ?? 0.2);
// Dosen/ha aus Legeabstand (cm, 50-cm-Reihen) und Fahrgassenabstand (m): 2 000 000 / Legeabstand Körner/ha, 1 Dose = 100 000 Körner
const rsCalcDpha = (lege, fga, fgp) => lege ? r2(2e6 / lege / 1e5 * (fga ? rsKorrFg(fga, fgp ?? 0.2) : 1)) : null;
// Saatgutverbrauch pro Kunde: eigene Werte (Legeabstand / Fahrgassenabstand) oder Standard Dosen/ha
const rsRowEigen = r => !!(r && (r.lege || r.fga || r.fga === 0));
// Fahrgassen: Zahl = Abstand in m, 0 (Eingabe «–») = keine Fahrgassen, leer = Standard
const rsFgIn = v => { const t = String(v ?? '').trim(); return /^[-–—]$/.test(t) ? 0 : (rsNum(t) || null); };
const rsFgTxt = v => v === 0 ? '–' : (v ?? '');
const rsFgLbl = (rec, r) => r.fga === 0 ? 'ohne Fahrgassen' : `Fahrgasse ${fmtNum(r.fga || rec.fga)} m`;
const rsRowDphaBasis = (rec, r) => rsRowEigen(r) ? rsCalcDpha(r.lege || rec.lege || 17, r.fga === 0 ? 0 : (r.fga || rec.fga || 21), rec.fgp) : (rec.dpha || 0);
// Saatgutverbrauch inkl. Zuschlag für Überlappungen (gilt im Jahr für alle Kunden; in Bestellung und Abrechnung)
const rsRowDpha = (rec, r) => r2(rsRowDphaBasis(rec, r) * (1 + (rec.ueber || 0)));

/* ---------- Dialoge ---------- */
function rsRowDialog(id) {
  const rec = rsRec(), isNew = !id, r = isNew ? { id: uid(), kunde: '', name: '', ha: {}, cone: null, saat: [], notiz: '' } : structuredClone(rec.rows.find(x => x.id === id));
  if (!r) return;
  const kOpts = Store.all('kunden').filter(k => k.aktiv !== false || k.id === r.kunde).sort(byName).map(k => `<option value="${k.id}" ${k.id === r.kunde ? 'selected' : ''}>${esc(kundeLabel(k))}</option>`).join('');
  const sOpts = cur => `<option value="">— Sorte —</option>` + rsSorted(rec).map(s => `<option value="${s.id}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  const sl = (x = {}) => `<div class="prow rssl"><input class="input" type="date" name="sd" value="${esc(x.d || '')}"><select class="input" name="ssid">${sOpts(x.sid)}</select><input class="input" name="sha" inputmode="decimal" value="${x.ha ?? ''}" placeholder="ha"><input class="input" name="stxt" value="${esc(x.txt || '')}" placeholder="Bemerkung"><button type="button" class="x" data-rs="slDel" aria-label="Entfernen">×</button></div>`;
  if (isNew) { const pv = rsGet(rec.jahr - 1); r._pv = pv; }
  const O = isNew ? [] : rsOrders(rec, r);
  const body = `<label class="fld"><span>Kunde</span><select class="input" name="kunde" data-combo><option value="">— ohne Zuordnung —</option>${kOpts}</select></label>
    ${!r.kunde ? `<label class="fld"><span>Bezeichnung (ohne Kunde)${r.name ? ' – aus der Excel-Tabelle' : ''}</span><input class="input" name="name" value="${esc(r.name || '')}"></label>` : ''}
    <div class="three"><label class="fld"><span>Legeabstand cm</span><input class="input" name="lege" inputmode="decimal" value="${r.lege ?? ''}" placeholder="${fmtNum(rec.lege)} (Standard)"></label>
      <label class="fld"><span>Fahrgassenabstand m</span><input class="input" name="fga" value="${rsFgTxt(r.fga)}" placeholder="${fmtNum(rec.fga)} (Standard) · – = keine"></label>
      <label class="fld"><span>Saatgutverbrauch${rec.ueber ? ` <small class="nr">inkl. ${fmtNum(r2(rec.ueber * 100))} % Überlappung</small>` : ''}</span><input class="input" readonly value="${fmtNum(rsRowDpha(rec, r))} Dosen/ha" tabindex="-1"></label></div>
    <label class="fld"><span>Bemerkung</span><input class="input" name="notiz" value="${esc(r.notiz || '')}"></label>
    ${O.length ? `<h4 style="margin:10px 0 4px">Saataufträge</h4><div class="rssaatc">${rsSaatHtml(rec, { ...r, saat: [] })}</div>` : ''}
    <h4 style="margin:10px 0 4px">Saattermine von Hand</h4><div class="rssll">${(r.saat || []).map(sl).join('')}</div>
    <button type="button" class="btn small" data-rs="slAdd">＋ Termin</button>`;
  Dlg.open(isNew ? 'Kunde hinzufügen' : 'Rübensamen – Kunde', body, saveFooter(isNew ? '' : `<button type="button" class="btn danger" data-rs="rowDel" data-id="${r.id}">Entfernen</button>`), fd => {
    const rr = rsRec(), k = fd.get('kunde') || '';
    if (k && rr.rows.some(x => x.kunde === k && x.id !== r.id)) { toast('Dieser Kunde ist schon in der Liste.'); return false; }
    r.kunde = k; r.name = k ? (r.name || '') : (fd.get('name') || r.name || '').trim(); r.notiz = (fd.get('notiz') || '').trim();
    if (!k && !r.name) { toast('Kunde wählen oder Bezeichnung eingeben.'); return false; }
    r.saat = $$('.rssl', Dlg.form).map(l => ({ d: l.querySelector('[name=sd]').value || '', sid: l.querySelector('[name=ssid]').value || '', ha: rsNum(l.querySelector('[name=sha]').value), txt: l.querySelector('[name=stxt]').value.trim() })).filter(x => x.d || x.ha || x.txt);
    r.lege = rsNum(fd.get('lege')); r.fga = rsFgIn(fd.get('fga'));
    // neuer Kunde: Lege- und Fahrgassenabstand aus dem Vorjahr übernehmen
    if (isNew && k && r.lege == null && r.fga == null) { const pr = (rsGet(rr.jahr - 1)?.rows || []).find(x => x.kunde === k); if (pr) { r.lege = pr.lege ?? null; r.fga = pr.fga ?? null; } }
    delete r._pv;
    const i = rr.rows.findIndex(x => x.id === r.id); if (i >= 0) rr.rows[i] = r; else rr.rows.push(r);
    rr.rows.sort((a, b) => rsRowName(a).localeCompare(rsRowName(b), 'de'));
    rsSave(rr); return true;
  });
  Dlg.rsSl = sl;
}
function rsSortDialog() {
  const body = `<label class="fld"><span>Sorte</span><input class="input" name="name" required autofocus placeholder="z.B. Beppina"></label>
    <div class="two"><label class="fld"><span>Gruppe</span><select class="input" name="gruppe"><option value="std">Standard</option><option value="conv">Conviso Smart</option></select></label>
      <label class="fld"><span>Grundpreis CHF pro Dose</span><input class="input" name="preis" inputmode="decimal"></label></div>`;
  Dlg.open('Sorte hinzufügen', body, saveFooter(''), fd => {
    const rr = rsRec(), name = (fd.get('name') || '').trim(); if (!name) return false;
    if (rr.sorten.some(s => norm(s.name) === norm(name))) { toast('Diese Sorte gibt es schon.'); return false; }
    rr.sorten.push({ id: uid(), name, gruppe: fd.get('gruppe') === 'conv' ? 'conv' : 'std', preis: rsNum(fd.get('preis')), versand: null });
    rsSave(rr); return true;
  });
}
function rsFromPrev() {
  const y = rsYear(), prev = rsGet(y - 1); if (!prev) return;
  const body = `<p style="margin-top:0">Übernimmt Sorten, Preise, Einstellungen und die Kunden aus ${y - 1}.</p>
    <label class="tog"><input type="checkbox" name="fl"> Flächen aus ${y - 1} als Vorschlag übernehmen</label>`;
  Dlg.open(`Rübensamen ${y} aus ${y - 1}`, body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Übernehmen</button>`, fd => {
    const r = structuredClone(prev); r.id = rsId(y); r.jahr = y; r.rest = {}; r.best = {}; r.bem = {}; r.extra = r.extra.map(e => ({ ...e, d: {} }));
    r.rows = r.rows.map(x => ({ ...x, id: uid(), saat: [], notiz: '', cone: fd.get('fl') ? x.cone : null, ha: fd.get('fl') ? { ...x.ha } : {} }));
    rsSave(r); toast(`Rübensamen ${y} angelegt`); return true;
  });
}
function rsOrderNew(rid) {
  const rec = rsRec(), r = rec.rows.find(x => x.id === rid); if (!r) return;
  if (!r.kunde) { toast('Zuerst einen Kunden zuordnen (Kundennamen antippen).'); return; }
  const arbeit = Lists.arbeitsarten().find(a => /rüben\s*s[äa]/i.test(a)) || Lists.arbeitsarten().find(a => /s[äa]en|saat/i.test(a)) || 'Säen';
  const kultur = Lists.kulturen().find(k => /zuckerr/i.test(k)) || Lists.kulturen().find(k => /rübe/i.test(k)) || 'Zuckerrüben';
  const rsSorten = rsVorschlag(rec, r), ha = r2(rsSorten.reduce((t, x) => t + (x.ha || 0), 0)) || null;
  orderDialog(null, { kunde: r.kunde, arbeit, vorlage: { kultur, flaeche: ha, erntejahr: rec.jahr, rsRef: rsRef(rec, r), rsSorten, titel: 'Saatauftrag Rüben' } });
}

/* ---------- Druck & Excel ---------- */
function rsPrint() {
  const rec = rsRec(), need = rsNeed(rec), All = rsSorted(rec), sum = need.reduce((t, x) => t + x.betrag, 0);
  const bem = rec.bem || {}, bemOn = need.some(x => bem[x.key]), notOn = rec.rows.some(r => r.notiz); // Spalte Bemerkung nur, wenn etwas erfasst ist
  const order = `<h2>Bestellung</h2><table class="btab"><thead><tr><th>Sorte</th><th class="n">ha</th><th class="n">Bedarf</th><th class="n">Restmenge</th><th class="n">Zusätzlich</th><th class="n">Total</th><th class="n">Bestellung</th><th class="n">Preis/Dose</th><th class="n">Betrag CHF</th>${bemOn ? '<th>Bemerkung</th>' : ''}</tr></thead><tbody>
    ${need.map(x => `<tr><td>${esc(x.name)}</td><td class="n">${fmtNum(x.ha)}</td><td class="n">${fmtNum(x.bedarf)}</td><td class="n">${x.rest ? fmtNum(x.rest) : ''}</td><td class="n">${x.extra ? fmtNum(x.extra) : ''}</td><td class="n">${fmtNum(x.total)}</td><td class="n"><b>${fmtNum(x.best)}</b></td><td class="n">${x.pd != null ? chf(x.pd) : ''}</td><td class="n">${x.betrag ? chf(x.betrag) : ''}</td>${bemOn ? `<td>${esc(bem[x.key] || '')}</td>` : ''}</tr>`).join('')}
    <tr class="gp"><td colspan="8"><b>Total</b></td><td class="n"><b>${chf(sum)}</b></td>${bemOn ? '<td></td>' : ''}</tr></tbody></table>
    ${rec.extra.length ? `<p>Zusätzlich: ${rec.extra.map(e => `${esc(e.name)} (${All.filter(s => (e.d || {})[s.id]).map(s => `${esc(s.name)} ${fmtNum(e.d[s.id])}`).join(', ')})`).join('; ')}</p>` : ''}`;
  const area = `<h2 style="break-before:page">Flächen ${rec.jahr} (ha) · ${fmtNum(rec.dpha)} Dosen/ha</h2><table class="btab"><thead><tr><th>Kunde</th><th class="n">Dosen/ha</th>${All.map(s => `<th class="n">${esc(s.name)}</th>`).join('')}<th class="n">Total</th><th class="n">${esc(rec.cone.name || 'Conviso One')}</th><th>Saat</th>${notOn ? '<th>Bemerkung</th>' : ''}</tr></thead><tbody>
    ${rec.rows.map(r => `<tr><td>${esc(rsRowName(r))}</td><td class="n">${fmtNum(rsRowDpha(rec, r))}</td>${All.map(s => `<td class="n">${fmtNum((r.ha || {})[s.id]) || ''}</td>`).join('')}<td class="n">${fmtNum(rsRowHa(rec, r))}</td><td class="n">${fmtNum(rsRowCone(rec, r)) || ''}</td><td>${rsSaatHtml(rec, r).replace(/<[^>]+>/g, ' ')}</td>${notOn ? `<td>${esc(r.notiz || '')}</td>` : ''}</tr>`).join('')}
    <tr class="gp"><td><b>Total</b></td><td></td>${All.map(s => `<td class="n"><b>${fmtNum(need.find(x => x.key === s.id)?.ha)}</b></td>`).join('')}<td class="n"><b>${fmtNum(r2(rec.rows.reduce((t, r) => t + rsRowHa(rec, r), 0)))}</b></td><td class="n"><b>${fmtNum(need.find(x => x.key === 'cone')?.ha) || ''}</b></td><td></td>${notOn ? '<td></td>' : ''}</tr></tbody></table>`;
  printHtml(`Rübensamen ${rec.jahr}`, LETTERHEAD + `<h1 class="ptitle">Saatgutbestellung Zuckerrüben ${rec.jahr}</h1>` + order + area, { noTitle: true });
}
function rsXlsx() {
  const rec = rsRec(), need = rsNeed(rec), All = rsSorted(rec);
  const fl = [['Kunde', 'Legeabstand cm', 'Fahrgasse m', 'Dosen/ha', ...All.map(s => s.name), 'Total ha', rec.cone.name || 'Conviso One', 'Saat', 'Bemerkung'], ...rec.rows.map(r => [rsRowName(r), r.lege ?? '', rsFgTxt(r.fga), rsRowDpha(rec, r), ...All.map(s => (r.ha || {})[s.id] ?? ''), rsRowHa(rec, r), rsRowCone(rec, r) || '', rsSaatHtml(rec, r).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), r.notiz || ''])];
  fl.push(['Total', '', '', '', ...All.map(s => need.find(x => x.key === s.id)?.ha ?? ''), r2(rec.rows.reduce((t, r) => t + rsRowHa(rec, r), 0)), need.find(x => x.key === 'cone')?.ha ?? '']);
  const be = [['Sorte', 'Gruppe', 'ha', 'Bedarf Dosen', 'Restmenge', 'Zusätzlich', 'Total Bedarf', 'Bestellung', 'Preis/Dose CHF', 'Betrag CHF', 'Bemerkung'], ...need.map(x => [x.name, x.gruppe === 'conv' ? 'Conviso Smart' : x.gruppe === 'cone' ? 'Herbizid' : 'Standard', x.ha, x.bedarf, x.rest || '', x.extra || '', x.total, x.best, x.pd ?? '', x.betrag || '', (rec.bem || {})[x.key] || ''])];
  const ko = [['Kunde', 'Dosen/ha', 'Sorte', 'bestellt ha', 'gesät ha', 'Dosen', 'Preis/Dose CHF', 'Betrag CHF', 'Abgerechnet']]; rsAbr(rec).forEach(k => k.pos.forEach(p => ko.push([rsRowName(k.r), k.dp, p.name, p.geplant, p.ha ?? '', p.d, p.pd ?? '', p.betrag ?? '', k.r.abr || ''])));
  download(`Ruebensamen_${rec.jahr}.xlsx`, xlsxBlob([{ name: `Bestellung ${rec.jahr}`, rows: be }, { name: `Flächen ${rec.jahr}`, rows: fl }, { name: 'Abrechnung', rows: ko }]));
}

/* ---------- Excel «Bestellung Rübensamen» einlesen (Blätter «2026», «2025», … und «Preisberechnung Rübensamen 2026») ---------- */
/* ---------- Saisonmodul ein-/ausschalten (Mehr › Einstellungen) ---------- */
function rsPanel() {
  return `<div class="panel"><h2>Saisonmodule</h2>
    <label class="tog"><input type="checkbox" data-rsin="on" ${rsOn() ? 'checked' : ''}> Rübensamen (Saatgutbestellung Zuckerrüben) in der Navigation anzeigen</label>
    <p class="nr" style="margin:6px 0 0">Nur während der Bestell- und Saatzeit einschalten. Ausgeschaltet bleiben alle Daten gespeichert. Gilt für alle Geräte.</p></div>`;
}
function rsNav() {
  const b = $('#tabs [data-view="rueben"]'); if (b) b.hidden = !rsOn();
  const t = $('#tabs'); if (t) t.style.setProperty('--n', $$('#tabs button:not([hidden])').length);
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-rs]'); if (!t) return;
  const a = t.dataset.rs, id = t.dataset.id; e.preventDefault();
  const rec = () => rsRec();
  switch (a) {
    case 'sub': { const S = rsState(); S.sub = t.dataset.v; ls('lp_rsSub', S.sub); App.render(); break; }
    case 'start': { const r = rsBlank(rsYear()); rsSave(r); rsState().sub = 'sorten'; break; }
    case 'fromPrev': rsFromPrev(); break;
    case 'off': if (await frage('Modul «Rübensamen» ausblenden? Die Daten bleiben gespeichert; einschalten unter Mehr › Einstellungen › Saisonmodule.')) { Store.setCfg({ rsOn: false }); App.go('auftraege'); } break;
    case 'rowNew': rsRowDialog(null); break;
    case 'rowEdit': rsRowDialog(id); break;
    case 'rowDel': { const r = rec(); const row = r.rows.find(x => x.id === id); if (row && await frage(`«${rsRowName(row)}» aus der Liste entfernen?`)) { r.rows = r.rows.filter(x => x.id !== id); rsSave(r); Dlg.close(); } break; }
    case 'slAdd': { const box = $('.rssll', Dlg.form); if (box && Dlg.rsSl) box.insertAdjacentHTML('beforeend', Dlg.rsSl({})); break; }
    case 'slDel': t.closest('.rssl')?.remove(); break;
    case 'mkOrder': rsOrderNew(id); break;
    case 'sortNew': rsSortDialog(); break;
    case 'sDel': { const r = rec(), s = r.sorten.find(x => x.id === id); if (!s) break; const used = r.rows.some(x => (x.ha || {})[id]); if (!await frage(`Sorte «${s.name}» entfernen?${used ? ' Die erfassten Flächen dieser Sorte gehen verloren.' : ''}`)) break; r.sorten = r.sorten.filter(x => x.id !== id); r.rows.forEach(x => { if (x.ha) delete x.ha[id]; }); delete r.rest[id]; delete r.best[id]; rsSave(r); break; }
    case 'sMove': { const r = rec(), i = r.sorten.findIndex(x => x.id === id), j = i + +t.dataset.d; if (i < 0 || j < 0 || j >= r.sorten.length) break; [r.sorten[i], r.sorten[j]] = [r.sorten[j], r.sorten[i]]; rsSave(r); break; }
    case 'exAdd': { const r = rec(); r.extra.push({ id: uid(), name: r.extra.length ? '' : 'Dardel', d: {} }); rsSave(r); break; }
    case 'exDel': { const r = rec(); r.extra = r.extra.filter(x => x.id !== id); rsSave(r); break; }
    case 'dphaCalc': { const r = rec(); r.dpha = +t.dataset.v; rsSave(r); toast(`Dosen/ha = ${fmtNum(r.dpha)}`); break; }
    case 'print': rsPrint(); break;
    case 'fahrer': rsFahrerPrint(); break;
    case 'abrPrint': rsAbrPrint(); break;
    case 'abrMark': { const r = rec(), row = r.rows.find(x => x.id === id); if (!row) break; if (t.dataset.v === '1') row.abr = todayIso(); else delete row.abr; rsSave(r); toast(t.dataset.v === '1' ? 'Als abgerechnet markiert' : 'Wieder offen'); break; }
    case 'xlsx': rsXlsx(); break;
  }
});
document.addEventListener('change', e => {
  const t = e.target.closest('[data-rsin]'); if (!t) return;
  const k = t.dataset.rsin, v = t.value;
  if (k === 'on') { Store.setCfg({ rsOn: t.checked }); rsNav(); toast(t.checked ? 'Modul «Rübensamen» eingeschaltet' : 'Modul «Rübensamen» ausgeblendet'); return; }
  if (k === 'year') { rsState().y = +v; App.render(); return; }
  if (k === 'ak' || k === 'as') { rsState()[k] = v; App.render(); return; }
  const r = rsRec(), n = rsNum(v);
  switch (k) {
    case 'ha': { const row = r.rows.find(x => x.id === t.dataset.r); if (!row) return; row.ha = row.ha || {}; if (n) row.ha[t.dataset.s] = n; else delete row.ha[t.dataset.s]; break; }
    case 'cone': { const row = r.rows.find(x => x.id === t.dataset.r); if (!row) return; row.cone = v.trim() === '' ? null : n; break; }
    case 'coneAbr': { const row = r.rows.find(x => x.id === t.dataset.r); if (!row) return; row.coneAbr = v.trim() === '' ? null : n; break; }
    case 'rest': if (n) r.rest[t.dataset.k] = n; else delete r.rest[t.dataset.k]; break;
    case 'notiz': { const row = r.rows.find(x => x.id === t.dataset.r); if (!row) return; row.notiz = v.trim(); break; } // v169: Bemerkung je Kunde in Flächen & Saat
    case 'bem': { r.bem = r.bem || {}; if (v.trim()) r.bem[t.dataset.k] = v.trim(); else delete r.bem[t.dataset.k]; break; } // v168: Bemerkung je Sorte in der Bestellung
    case 'best': if (v.trim() === '') delete r.best[t.dataset.k]; else if (n != null) r.best[t.dataset.k] = n; break;
    case 'exName': { const x = r.extra.find(x => x.id === t.dataset.id); if (x) x.name = v.trim(); break; }
    case 'exD': { const x = r.extra.find(x => x.id === t.dataset.id); if (!x) return; x.d = x.d || {}; if (n) x.d[t.dataset.s] = n; else delete x.d[t.dataset.s]; break; }
    case 'sName': { const s = r.sorten.find(x => x.id === t.dataset.id); if (s && v.trim()) s.name = v.trim(); break; }
    case 'sGruppe': { const s = r.sorten.find(x => x.id === t.dataset.id); if (s) s.gruppe = v === 'conv' ? 'conv' : 'std'; break; }
    case 'sPreis': { const s = r.sorten.find(x => x.id === t.dataset.id); if (s) s.preis = n; break; }
    case 'sVersand': { const s = r.sorten.find(x => x.id === t.dataset.id); if (s) s.versand = v.trim() === '' ? null : n; break; }
    case 'cName': r.cone.name = v.trim() || 'Conviso One'; break;
    case 'cFaktor': r.cone.faktor = n ?? 1; break;
    case 'cPreis': r.cone.preis = n; break;
    case 'cVersand': r.cone.versand = n ?? 0; break;
    case 'dpha': if (n) r.dpha = n; break;
    case 'mwst': r.mwst = n != null ? n / 100 : 0; break;
    case 'versand': r.versand = n ?? 0; break;
    case 'lege': case 'fga': { if (t.dataset.r) { const row = r.rows.find(x => x.id === t.dataset.r); if (!row) return; row[k] = k === 'fga' ? rsFgIn(v) : (n || null); } else if (n) r[k] = n; break; }
    case 'fgp': r.fgp = n != null ? n / 100 : 0; break;
    case 'ueber': r.ueber = n != null ? n / 100 : 0; break;
    default: return;
  }
  rsSave(r);
});

/* ---------- Saatauftrag: Sorten aus der Bestellung vorschlagen, gesäte Fläche pro Sorte melden ---------- */
const isRsSaatName = (arbeit, kultur) => /rüben\s*s[äa]|rübensaat/i.test(arbeit || '') || (/s[äa]en|saat/i.test(arbeit || '') && /rübe/i.test(kultur || ''));
const isRsSaat = a => !!a && ((a.rsSorten || []).length > 0 || isRsSaatName(a.arbeit, a.kultur));
const rsJahrOf = a => a.rsRef ? +a.rsRef.split('|')[0] : (rsGet(rsDefYear()) ? rsDefYear() : (rsYears()[0] || rsDefYear()));
const rsRowOfKunde = (rec, kid) => rec && kid ? rec.rows.find(r => r.kunde === kid) : null;
// Vorschlag: bestellte Fläche pro Sorte abzüglich der in anderen Saataufträgen schon eingeplanten
function rsVorschlag(rec, r, ohne) {
  const used = {}; rsOrders(rec, r).filter(a => a.id !== ohne).forEach(a => (a.rsSorten || []).forEach(x => { used[x.sid] = (used[x.sid] || 0) + (x.ha || 0); }));
  return rsSorted(rec).filter(s => (r.ha || {})[s.id]).map(s => ({ sid: s.id, name: s.name, ha: r2(Math.max(0, r.ha[s.id] - (used[s.id] || 0))) })).filter(x => x.ha > 0);
}
function rsSeedBox(a) {
  const show = rsOn() && isRsSaat(a), y = rsJahrOf(a), rec = rsGet(y);
  const L = (a.rsSorten || []).length ? a.rsSorten : [];
  return `<div class="box spraybox rsseed" id="rsSeedBox" ${show ? '' : 'hidden'} data-y="${y}">
    <h4>🌱 Rübensaat <small class="nr">Sorten aus Rübensamen ${y}</small></h4>
    <div id="rsSeedRows">${(L.length ? L : []).map(x => rsSeedRow(rec, x)).join('')}</div>
    <div class="links" style="margin-top:4px"><a href="#" data-rs="seedAdd">＋ Sorte</a><a href="#" data-rs="seedSuggest">Vorschlag aus der Bestellung</a></div>
    <div class="nr" id="rsSeedHint"></div></div>`;
}
function rsSeedRow(rec, x = {}) {
  const S = rec ? rsSorted(rec) : [];
  return `<div class="rsseedrow"><select class="input" name="rsSid"><option value="">— Sorte —</option>${S.map(s => `<option value="${s.id}" ${s.id === x.sid ? 'selected' : ''}>${esc(s.name)}${s.gruppe === 'conv' ? ' (Conviso)' : ''}</option>`).join('')}${x.sid && !S.some(s => s.id === x.sid) ? `<option value="${esc(x.sid)}" selected>${esc(x.name || '?')}</option>` : ''}</select>
    <input class="input" name="rsHa" inputmode="decimal" value="${x.ha ?? ''}" placeholder="ha"><span class="u">ha</span><button type="button" class="x" data-rs="seedDel" aria-label="Entfernen">×</button></div>`;
}
function readRsSeed(f, a) {
  const box = $('#rsSeedBox', f); if (!box || box.hidden) return null;
  const y = +box.dataset.y, rec = rsGet(y);
  const L = $$('.rsseedrow', box).map(r => { const sid = r.querySelector('[name=rsSid]').value, ha = rsNum(r.querySelector('[name=rsHa]').value); if (!sid) return null; const s = rec && rec.sorten.find(x => x.id === sid); return { sid, name: s ? s.name : sid, ha }; }).filter(Boolean);
  const k = findKunde(f.kunde.value), row = rsRowOfKunde(rec, k && k.id);
  return { rsSorten: L, rsRef: row ? rsRef(rec, row) : (a.rsRef || '') };
}
function wireRsSeed(f, a) {
  const box = $('#rsSeedBox', f); if (!box) return;
  const rows = $('#rsSeedRows', box), hint = $('#rsSeedHint', box);
  const rec = () => rsGet(+box.dataset.y);
  const sum = () => r2($$('.rsseedrow', box).reduce((t, r) => t + (rsNum(r.querySelector('[name=rsHa]').value) || 0), 0));
  let touched = (a.rsSorten || []).length > 0, flAuto = !f.flaeche.value || (a.rsSorten || []).length > 0;
  const suggest = force => {
    const R = rec(), k = findKunde(f.kunde.value), row = rsRowOfKunde(R, k && k.id);
    if (!R) { hint.textContent = `Für ${box.dataset.y} ist im Modul Rübensamen noch nichts erfasst.`; return; }
    if (!row) { hint.textContent = k ? `${k.name} ist in der Rübensamen-Bestellung ${R.jahr} nicht aufgeführt.` : ''; if (force) rows.innerHTML = ''; return; }
    const L = rsVorschlag(R, row, a.id);
    hint.innerHTML = L.length ? '' : `Für ${esc(rsRowName(row))} ist in ${R.jahr} keine (offene) Fläche bestellt.`;
    if (force || !touched) { rows.innerHTML = L.map(x => rsSeedRow(R, x)).join(''); setFl(); }
  };
  const setFl = () => { const t = sum(); if (t && flAuto) { f.flaeche.value = t; f.flaeche.dispatchEvent(new Event('input', { bubbles: true })); } };
  const upd = () => { const on = rsOn() && (isRsSaatName(f.arbeit.value, f.kultur.value) || $$('.rsseedrow', box).length > 0 && !box.hidden); const was = box.hidden; box.hidden = !on; if (on && !f.kultur.value) { const ku = [...f.kultur.options].find(o => /zuckerr/i.test(o.value)); if (ku) f.kultur.value = ku.value; } if (on && was && !touched) suggest(false); };
  f.arbeit.addEventListener('change', upd); f.kultur.addEventListener('change', upd);
  f.kunde.addEventListener('input', () => { if (!box.hidden) suggest(false); });
  f.flaeche.addEventListener('input', e => { if (e.isTrusted) flAuto = false; });
  box.addEventListener('input', () => { touched = true; setFl(); });
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-rs]'); if (!t) return; e.preventDefault(); e.stopPropagation();
    if (t.dataset.rs === 'seedAdd') { rows.insertAdjacentHTML('beforeend', rsSeedRow(rec(), {})); touched = true; }
    if (t.dataset.rs === 'seedDel') { t.closest('.rsseedrow').remove(); touched = true; setFl(); }
    if (t.dataset.rs === 'seedSuggest') { flAuto = true; suggest(true); touched = true; }
  });
  if (!box.hidden && !touched) suggest(false);
}
// Erledigt melden: gesäte Fläche pro Sorte
function rsDoneHtml(a) {
  if (!isRsSaat(a) || !(a.rsSorten || []).length) return '';
  const ist = a.rsIst || {};
  return `<div class="box rsseed"><h4>🌱 Gesäte Fläche pro Sorte</h4>${a.rsSorten.map(x => `<label class="fld rsdone"><span>${esc(x.name)} <small class="nr">geplant ${fmtNum(x.ha)} ha</small></span><input class="input" name="rsIst_${esc(x.sid)}" inputmode="decimal" value="${ist[x.sid] ?? x.ha ?? ''}"></label>`).join('')}
    <p class="nr" style="margin:4px 0 0">Die Summe wird als effektive Fläche übernommen und in Rübensamen › Abrechnung verrechnet.</p></div>`;
}
function rsDoneWire(f) { const ins = $$('input[name^="rsIst_"]', f); if (!ins.length) return; const up = () => { f.flaecheEff.value = r2(ins.reduce((t, i) => t + (rsNum(i.value) || 0), 0)); }; ins.forEach(i => i.addEventListener('input', up)); up(); }
function rsDoneRead(fd, a) {
  if (!(a.rsSorten || []).length) return;
  const ist = {}; a.rsSorten.forEach(x => { const v = rsNum(fd.get('rsIst_' + x.sid)); if (v != null) ist[x.sid] = v; });
  a.rsIst = ist; const t = r2(Object.values(ist).reduce((s, v) => s + v, 0)); if (t) a.flaecheEff = t;
}
function rsAbrPrint() {
  const rec = rsRec(), S = rsState(), K = rsAbr(rec).filter(k => (!S.ak || k.r.id === S.ak) && (!S.as || S.as === 'alle' || (S.as === 'offen' ? !k.r.abr : !!k.r.abr)));
  const html = K.map((k, i) => `<div style="${i ? 'break-before:page' : ''}">${LETTERHEAD}<h1 class="ptitle">Rübensamen ${rec.jahr} – ${esc(rsRowName(k.r))}</h1>
    <p>Saatgutverbrauch ${fmtNum(k.dp)} Dosen/ha${rsRowEigen(k.r) ? ` (Legeabstand ${fmtNum(k.r.lege || rec.lege)} cm, ${rsFgLbl(rec, k.r)})` : ''}</p>
    <table class="btab"><thead><tr><th>Sorte</th><th class="n">gesät ha</th><th class="n">Dosen</th><th class="n">Preis/Dose CHF</th><th class="n">Betrag CHF</th></tr></thead><tbody>
    ${k.pos.map(p => `<tr><td>${esc(p.name)}</td><td class="n">${p.cone ? '' : fmtNum(p.ha)}</td><td class="n">${fmtNum(p.d)}${p.cone ? ' Einh.' : ''}</td><td class="n">${p.pd != null ? chf(p.pd) : ''}</td><td class="n">${p.betrag != null ? chf(p.betrag) : ''}</td></tr>`).join('')}
    <tr class="gp"><td colspan="4"><b>Total inkl. ${fmtNum(r2((rec.mwst || 0) * 100))} % MwSt</b></td><td class="n"><b>${chf(k.total)}</b></td></tr></tbody></table></div>`).join('');
  printHtml(`Rübensamen ${rec.jahr} Abrechnung`, html || '<p>Keine Einträge.</p>', { noTitle: true });
}

/* ---------- Übersicht für den Schlepperfahrer: eine Seite A4 quer, ohne Logo und ohne Conviso One ---------- */
function rsFahrerPrint() {
  const rec = rsRec(), R = rec.rows.filter(r => rsRowHa(rec, r) > 0);
  if (!R.length) { toast('Noch keine Flächen erfasst.'); return; }
  const S = rsSorted(rec).filter(s => R.some(r => (r.ha || {})[s.id]));
  const n = R.length, fs = n > 34 ? 7 : n > 26 ? 8 : n > 18 ? 9 : n > 12 ? 10 : 11;
  const k = r => r.kunde ? Store.get('kunden', r.kunde) : null;
  const kontakt = r => { const x = k(r); if (!x) return ''; return [x.ort || '', x.handy || x.tel || ''].filter(Boolean).join(' · '); };
  const fg = r => r.fga === 0 ? '–' : fmtNum(r.fga || rec.fga);
  const lege = r => fmtNum(r.lege || rec.lege);
  const tot = s => r2(R.reduce((t, r) => t + ((r.ha || {})[s.id] || 0), 0)), totD = s => r2(R.reduce((t, r) => t + ((r.ha || {})[s.id] || 0) * rsRowDpha(rec, r), 0));
  const rows = R.map(r => { const dp = rsRowDpha(rec, r);
    return `<tr><td class="rfk"><b>${esc(rsRowName(r))}</b>${kontakt(r) ? `<div class="rfs">${esc(kontakt(r))}</div>` : ''}</td>
      <td class="n">${rsRowEigen(r) ? lege(r) : `<span class="rfs">${lege(r)}</span>`}</td><td class="n">${rsRowEigen(r) ? fg(r) : `<span class="rfs">${fg(r)}</span>`}</td><td class="n"><b>${fmtNum(dp)}</b></td>
      ${S.map(s => { const v = (r.ha || {})[s.id]; return `<td class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}">${v ? `<b>${fmtNum(v)}</b><div class="rfs">${fmtNum(r2(v * dp))} D</div>` : ''}</td>`; }).join('')}
      <td class="rfb srt">${esc(r.notiz || '')}</td><td class="rfc">☐</td></tr>`; }).join('');
  const html = `<div class="rsfahrer" style="font-size:${fs}pt">
    <div class="rfh"><h1>Rübensaat ${rec.jahr} – Übersicht Fahrer</h1><span>${R.length} Kunden · ${fmtNum(r2(R.reduce((t, r) => t + rsRowHa(rec, r), 0)))} ha · Stand ${new Date().toLocaleDateString('de-CH')}</span></div>
    <table class="btab rft"><thead><tr><th>Kunde</th><th class="n">Lege&shy;abstand cm</th><th class="n">Fahr&shy;gasse m</th><th class="n">Dosen/ha</th>${S.map(s => `<th class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}">${esc(s.name)}</th>`).join('')}<th class="srt">Bemerkung</th><th class="rfc">✓</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td><b>Total</b></td><td></td><td></td><td></td>${S.map(s => `<td class="n srt ${s.gruppe === 'conv' ? 'conv' : ''}"><b>${fmtNum(tot(s))}</b><div class="rfs">${fmtNum(totD(s))} D</div></td>`).join('')}<td class="srt"></td><td></td></tr></tfoot></table>
    <p class="rfs" style="margin-top:2mm">Fläche in ha, darunter Dosen (D) = ha × Dosen/ha des Kunden${rec.ueber ? ` (inkl. ${fmtNum(r2(rec.ueber * 100))} % Zuschlag für Überlappungen)` : ''}. Gelb = Conviso-Sorten. Grau = Standardwert. Fahrgasse «–» = keine Fahrgassen.</p></div>`;
  printHtml(`Rübensaat ${rec.jahr} – Übersicht Fahrer`, html, { noTitle: true });
}
function pickFile(accept) {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0]); i.click(); });
}
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
async function restoreBackup() {
  const file = await pickFile('.json,application/json'); if (!file) return;
  try {
    const d = JSON.parse(await readText(file));
    if (!COLL.some(c => Array.isArray(d[c]))) throw 0;
    if (!await frage('Sicherung mit den aktuellen Daten zusammenführen? (Neuere Einträge bleiben erhalten)')) return;
    Store.data = mergeData(Store.data, d); Store.save(); Sync.schedule(); App.render(); toast('Sicherung eingelesen');
  } catch { toast('Ungültige Sicherungsdatei.'); }
}
