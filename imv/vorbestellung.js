/* IM-Verwaltung – Spritzen › Vorbestellung (Flächenplan × Spritzprogramme), Spritzprogramme: Kultur erraten, Kopieren, Spritzaufträge, Import .json
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Spritzen › Vorbestellung: Flächenplan × Spritzprogramme → Mittelbedarf und Bestellung ================= */
// Ein Datensatz pro Erntejahr in «einstellungen», id «vb-<jahr>»:
// { jahr, progs:[{id,name,kultur,extraHa,mittel:[{pid,name,einheit,menge}]}], rows:[{id,kunde,name}],
//   fl:{rowId:{progId:ha}}, parz:{'rowId|progId':[{pz,ha}]}, vorrat:{mkey:n}, zusatz:[{id,name,menge,einheit}] }
const vbId = y => 'vb-' + y;
const vbYears = () => Store.all('einstellungen').filter(r => /^vb-\d{4}$/.test(r.id)).map(r => r.jahr).sort((a, b) => b - a);
const vbGet = y => Store.get('einstellungen', vbId(y));
const vbBlank = y => ({ id: vbId(y), jahr: y, progs: [], rows: [], fl: {}, parz: {}, vorrat: {}, zusatz: [] });
function vbRec() { const y = vbYear(); return vbGet(y) || vbBlank(y); }
function vbYear() { const S = App.spray; if (!S.vbY) S.vbY = vbYears()[0] || ernteDefault(todayIso()); return S.vbY; }
function vbSave(rec, render = true) { Store.put('einstellungen', structuredClone(rec), { silent: true }); if (render) vbRender(); }
// Neu zeichnen und den Eingabefokus (Tab-Taste) erhalten
function vbRender() {
  setTimeout(() => {
    const a = document.activeElement, key = a && a.dataset ? a.dataset.vbk : null, sx = window.scrollX, sy = window.scrollY;
    const wrap = $('.vbmatrix'), wl = wrap ? wrap.scrollLeft : 0;
    App.render(); window.scrollTo(sx, sy);
    const w2 = $('.vbmatrix'); if (w2) w2.scrollLeft = wl;
    if (key) { const el = $(`[data-vbk="${key}"]`); if (el) { el.focus(); try { el.select(); } catch { } } }
  }, 0);
}
const vbNum = v => { const n = num(v); return n == null || !isFinite(n) ? null : n; };
// Behandlungen eines Programms (ältere Programme ohne Behandlungen: eine Behandlung mit allen Mitteln)
function vbBeh(p) { if (!p.beh) p.beh = [{ id: 'b1', name: '', hinweis: '', stadium: '', mittel: p.mittel || [] }]; delete p.mittel; return p.beh; }
const vbMittelOf = p => vbBeh(p).flatMap(b => b.mittel.filter(m => (m.name || m.pid) && (!m.optional || p.optMit)).map(m => ({ ...m, beh: b })));
const zulOf = s => ((String(s || '').toUpperCase().match(/[WDF]-\d{4}(?:-\d+)?/) || [])[0] || '');
const prodByZul = z => {
  z = zulOf(z); if (!z) return null;
  const base = x => x.replace(/^([WDF]-\d{4}).*/, '$1');
  for (const eq of [x => zulOf(x) === z, x => zulOf(x) && base(zulOf(x)) === base(z)]) { const l = Store.all('produkte').filter(p => eq(p.zulassung)); if (l.length) return l.find(p => p.aktuell !== false) || l[0]; }
  return null;
};
const mKey = m => (mProd(m) || {}).id || 'n:' + norm(m.name);
const mProd = m => (m.pid && prodById(m.pid)) || prodByZul(m.zul) || prodByName(m.name) || null;
const mName = m => (mProd(m) || {}).name || m.name || '';
const mUnit = m => m.einheit || (mProd(m) || {}).einheit || 'l';
function vbCell(rec, rid, pid) {
  const pz = rec.parz[rid + '|' + pid];
  if (pz && pz.length) return r2(pz.reduce((s, x) => s + (x.ha || 0), 0));
  return (rec.fl[rid] || {})[pid] ?? null;
}
const vbProgHa = (rec, p) => r2(rec.rows.reduce((s, r) => s + (vbCell(rec, r.id, p.id) || 0), 0) + (p.extraHa || 0));
const vbRowHa = (rec, r) => r2(rec.progs.reduce((s, p) => s + (vbCell(rec, r.id, p.id) || 0), 0));
const vbRowName = r => r.kunde ? kundeName(r.kunde) : (r.name || '–');
// Bedarf pro Mittel: Fläche × Menge/ha, abzüglich Vorrat
function vbNeed(rec) {
  const m = new Map();
  rec.progs.forEach(p => {
    const ha = vbProgHa(rec, p);
    vbMittelOf(p).forEach(x => {
      const k = mKey(x), e = m.get(k) || { key: k, pid: (mProd(x) || {}).id || '', name: mName(x), einheit: mUnit(x), bedarf: 0, teile: [] };
      const v = ha * (x.menge || 0); e.bedarf += v; e.teile.push({ prog: p.name + (x.beh.name ? ' · ' + x.beh.name : ''), ha, menge: x.menge || 0, v }); m.set(k, e);
    });
  });
  // Mittel mit Vorrat, aber ohne Bedarf ebenfalls zeigen
  Object.keys(rec.vorrat || {}).forEach(k => {
    if (m.has(k) || !(rec.vorrat[k] > 0)) return;
    const pr = k.startsWith('n:') ? null : prodById(k);
    m.set(k, { key: k, pid: pr ? pr.id : '', name: pr ? pr.name : (rec.vnames || {})[k] || k.slice(2), einheit: (rec.vunits || {})[k] || (pr ? pr.einheit || 'l' : ''), bedarf: 0, teile: [] });
  });
  return [...m.values()].map(e => {
    const pr = e.pid ? prodById(e.pid) : null;
    const vorrat = rec.vorrat[e.key] ?? (pr && pr.inventar > 0 ? pr.inventar : 0);
    const rest = r2(e.bedarf - vorrat), best = Math.max(0, rest), f = pr ? uFac(pr.einheit || 'l', e.einheit) : null, preis = pr && f ? (pr.preis || 0) / f : 0;
    return { ...e, bedarf: r2(e.bedarf), vorrat, vorratAuto: rec.vorrat[e.key] == null, rest, best, preis, betrag: best * preis };
  }).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
// Einheiten umrechnen (g↔kg, ml↔l); null = nicht umrechenbar
const uNorm = u => ({ liter: 'l', lt: 'l', l: 'l', kg: 'kg', g: 'g', gr: 'g', ml: 'ml' })[norm(u)] || norm(u);
const uFac = (from, to) => { const a = uNorm(from), b = uNorm(to); if (!a || !b || a === b) return 1; const t = { 'kg>g': 1000, 'g>kg': 0.001, 'l>ml': 1000, 'ml>l': 0.001 }; return t[a + '>' + b] ?? null; };
const zUnit = u => ({ liter: 'l', l: 'l', kg: 'kg', g: 'g' })[norm(u)] || norm(u);
function vbZusatz(rec) {
  return (rec.zusatz || []).map(z => {
    const pr = (z.pid && prodById(z.pid)) || (z.name ? prodByName(z.name) : null) || null;
    const f = pr && pr.preis ? uFac(pr.einheit || 'l', z.einheit || pr.einheit || 'l') : null;
    return { ...z, pr, preis: f ? pr.preis / f : 0, betrag: f ? (z.menge || 0) * pr.preis / f : 0 };
  });
}

/* ---------- Ansicht ---------- */
function vbContent() {
  const S = App.spray, y = vbYear(), rec = vbRec(), has = !!vbGet(y); if (S.vbSub !== 'bestellung') S.vbSub = 'flaechen'; const sub = S.vbSub;
  const years = [...new Set([...vbYears(), ernteDefault(todayIso()), y])].sort((a, b) => b - a);
  const head = `<div class="filters vbhead">
      <label class="fld" style="margin:0"><span>Erntejahr</span><select class="input" data-vbin="year" style="width:auto">${years.map(j => `<option value="${j}" ${j === y ? 'selected' : ''}>${j}${vbGet(j) ? '' : ' (neu)'}</option>`).join('')}</select></label>
      <div class="seg">${[['flaechen', 'Flächenplan'], ['bestellung', 'Bedarf & Bestellung']].map(([k, l]) => `<button type="button" data-vb="sub" data-v="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>
      ${vbGet(y - 1) && !has ? `<button class="btn" data-vb="fromPrev">Aus ${y - 1} übernehmen</button>` : ''}

      ${has ? `<button class="btn" data-vb="print">Drucken / PDF</button><button class="btn" data-vb="xlsx">Excel</button>` : ''}
    </div>`;
  if (!has && !rec.progs.length) return head + `<div class="panel"><h2>Vorbestellung ${y}</h2>
      <p>Für das Erntejahr ${y} ist noch nichts erfasst. ${vbGet(y - 1) ? `Übernimm die Spritzprogramme (und auf Wunsch die Flächen) aus ${y - 1}, ` : ''}importiere eine Spritzprogramm-Datei (.json) aus dem Pflanzenschutzplan (Reiter Spritzprogramme) oder beginne mit einem ersten Spritzprogramm.</p>
      <div class="btns">${vbGet(y - 1) ? `<button class="btn primary" data-vb="fromPrev">Aus ${y - 1} übernehmen</button>` : ''}<button class="btn ${vbGet(y - 1) ? '' : 'primary'}" data-vb="progNew">＋ Spritzprogramm</button></div></div>`;
  return head + (sub === 'bestellung' ? vbOrderView(rec) : vbAreaView(rec));
}
// Eigener Reiter «Spritzprogramme» (pro Erntejahr)
function vbProgContent() {
  const y = vbYear(), rec = vbRec(), years = [...new Set([...vbYears(), ernteDefault(todayIso()), y])].sort((a, b) => b - a);
  return `<div class="filters vbhead">
      <label class="fld" style="margin:0"><span>Erntejahr</span><select class="input" data-vbin="year" style="width:auto">${years.map(j => `<option value="${j}" ${j === y ? 'selected' : ''}>${j}${vbGet(j) ? '' : ' (neu)'}</option>`).join('')}</select></label>
      <span class="spacer"></span>
      ${vbGet(y - 1) && !vbGet(y) ? `<button class="btn" data-vb="fromPrev">Aus ${y - 1} übernehmen</button>` : ''}
    </div>` + vbProgView(rec);
}
function vbAreaView(rec) {
  const P = rec.progs, R = rec.rows;
  const th = P.map(p => `<th class="vbph" data-vb="progEdit" data-id="${p.id}" title="Programm bearbeiten"><div>${esc(p.name)}</div>${p.kultur ? `<small>${esc(p.kultur)}</small>` : ''}</th>`).join('');
  const rows = R.map(r => {
    const tds = P.map(p => {
      const split = (rec.parz[r.id + '|' + p.id] || []).length, v = vbCell(rec, r.id, p.id);
      return split ? `<td class="n vbsplit" data-vb="rowEdit" data-id="${r.id}" title="Auf Parzellen aufgeteilt – zum Ändern antippen">${fmtNum(v)} <span class="pzm">▦</span></td>`
        : `<td class="n"><input class="vbin" inputmode="decimal" data-vbin="fl" data-r="${r.id}" data-p="${p.id}" data-vbk="f-${r.id}-${p.id}" value="${v ?? ''}"></td>`;
    }).join('');
    return `<tr><th class="vbrh" data-vb="rowEdit" data-id="${r.id}" title="Kunde bearbeiten, Parzellen aufteilen">${esc(vbRowName(r))}${r.kunde ? '' : ' <span class="warnchip" title="Keinem Kunden zugeordnet">?</span>'}</th>${tds}<td class="n tot">${fmtNum(vbRowHa(rec, r)) || ''}</td></tr>`;
  }).join('');
  const extra = P.some(p => p.extraHa) ? `<tr class="vbextra"><th title="Fläche im Programm ohne Kundenzuteilung">ohne Kunde</th>${P.map(p => `<td class="n">${p.extraHa ? fmtNum(p.extraHa) : ''}</td>`).join('')}<td class="n tot">${fmtNum(r2(P.reduce((s, p) => s + (p.extraHa || 0), 0)))}</td></tr>` : '';
  const tot = P.reduce((s, p) => s + vbProgHa(rec, p), 0);
  return `<div class="panel"><h2>Flächenplan ${rec.jahr} <small class="nr">ha pro Kunde und Spritzprogramm</small></h2>
    ${P.length ? `<div class="vbmatrix"><table class="vbtab"><thead><tr><th class="vbc">Kunde</th>${th}<th class="n">Total</th></tr></thead>
      <tbody>${rows}${extra}</tbody>
      <tfoot><tr><th>Total</th>${P.map(p => `<td class="n"><b>${fmtNum(vbProgHa(rec, p))}</b></td>`).join('')}<td class="n"><b>${fmtNum(r2(tot))}</b></td></tr></tfoot></table></div>` : '<p class="nr">Zuerst ein Spritzprogramm anlegen.</p>'}
    <div class="btns"><button class="btn" data-vb="rowNew">＋ Kunde</button><button class="btn" data-vb="progNew">＋ Spritzprogramm</button></div>
    <p class="nr">Fläche direkt in die Zelle tippen (Tab springt weiter). Kundennamen antippen, um die Fläche eines Programms auf Parzellen aufzuteilen – aufgeteilte Zellen zeigen ▦. Programmkopf antippen, um Mittel und Mengen zu bearbeiten.</p></div>`;
}
function vbProgView(rec) {
  const miss = vbMissing(rec);
  return `<div class="btns" style="margin:0 0 10px"><button class="btn primary" data-vb="progNew">＋ Spritzprogramm</button>
      <label class="btn">Spritzprogramme importieren (.json)<input type="file" accept=".json,application/json" data-vbin="importJson" hidden></label>
      ${miss.length ? `<button class="btn" data-vb="prodMissing">⚠ ${miss.length} ${miss.length === 1 ? 'Mittel' : 'Mittel'} nicht in den Stammdaten …</button>` : ''}</div>
    <div class="list grid vbprogs">${rec.progs.map((p, pi) => {
      const ha = vbProgHa(rec, p), B = vbBeh(p), hasL = vbLines(rec, p).length > 0, kd = rec.rows.filter(r => vbCell(rec, r.id, p.id)).map(r => esc(vbRowName(r).split(' ')[0])).join(', ');
      return `<article class="card vbpcard">
        <div class="row1"><div class="title">${esc(p.name)}</div><span class="chip">${fmtNum(ha)} ha</span></div>
        <div class="sub">${[p.kultur ? `<span class="kultur">${esc(p.kultur)}</span>` : '', p.variante ? esc(p.variante) : '', kd || 'noch keine Flächen'].filter(Boolean).join(' · ')}</div>
        ${B.map(b => {
          const n = vbOrdersOf(rec, p, b).length;
          return `<div class="vbbeh"><div class="vbbh"><b>${esc(b.name || 'Behandlung')}</b>${b.stadium ? `<span class="chip">BBCH ${esc(b.stadium)}</span>` : ''}
              <span class="vbmkw">${n ? `<span class="nr" title="Aus dieser Behandlung erstellte Aufträge">${n} erstellt</span>` : ''}${hasL ? `<button type="button" class="btn mini vbmk" data-vb="mkOrders" data-id="${p.id}" data-b="${b.id}" title="Für mehrere Kunden/Parzellen aus dem Flächenplan auf einmal">⇉ Flächenplan</button>` : ''}<button type="button" class="btn mini vbmk primary" data-vb="mkOrder" data-id="${p.id}" data-b="${b.id}" title="Spritzauftrag erfassen – Mittel aus dieser Behandlung vorausgefüllt">＋ Auftrag</button></span></div>
            ${b.hinweis ? `<div class="nr vbhin">${esc(b.hinweis)}</div>` : ''}
            <table class="sptab"><tbody>${b.mittel.map(m => `<tr class="${m.optional ? 'vbopt' : ''}"><td>${esc(mName(m))}${mProd(m) ? '' : ' <span class="warnchip vbmiss" data-vb="prodMissing" title="Nicht in den Produkt-Stammdaten – antippen zum Aufnehmen oder Zuordnen">?</span>'}${m.optional ? ' <span class="nr">optional</span>' : ''}</td>
              <td class="n" title="${esc(m.spanne || '')}">${fmtNum(m.menge)} ${esc(mUnit(m))}/ha</td><td class="n"><b>${ha && (!m.optional || p.optMit) ? `${fmtNum(r2(ha * (m.menge || 0)))} ${esc(mUnit(m))}` : ''}</b></td></tr>`).join('')}</tbody></table></div>`;
        }).join('')}
        ${p.quelle ? `<div class="nr vbq">${esc(p.quelle)}</div>` : ''}
        <div class="btns vbpbtns"><button class="btn small" data-vb="progEdit" data-id="${p.id}">Bearbeiten</button><button class="btn small" data-vb="progCopy" data-id="${p.id}">Kopieren</button>
          <span class="spacer"></span><button class="btn small" data-vb="progMove" data-id="${p.id}" data-d="-1" title="Nach vorne verschieben" ${pi ? '' : 'disabled'}>◀</button><button class="btn small" data-vb="progMove" data-id="${p.id}" data-d="1" title="Nach hinten verschieben" ${pi < rec.progs.length - 1 ? '' : 'disabled'}>▶</button></div>
      </article>`;
    }).join('') || '<p class="nr">Noch keine Spritzprogramme.</p>'}</div>`;
}
function vbOrderView(rec) {
  const need = vbNeed(rec), zus = vbZusatz(rec), sum = need.reduce((s, x) => s + x.betrag, 0) + zus.reduce((s, z) => s + z.betrag, 0);
  const tr = x => `<tr class="${x.rest < 0 ? 'vbover' : ''}">
      <td title="${esc(x.teile.map(t => `${t.prog}: ${fmtNum(t.ha)} ha × ${fmtNum(t.menge)} = ${fmtNum(r2(t.v))}`).join('\n'))}">${esc(x.name)}${x.pid ? '' : ' <span class="warnchip" title="Nicht in den Produkt-Stammdaten">?</span>'}${x.teile.length ? `<div class="nr vbteile">${x.teile.map(t => `${esc(t.prog)} ${fmtNum(r2(t.v))}`).join(' · ')}</div>` : ''}</td>
      <td>${esc(x.einheit)}</td><td class="n">${fmtNum(x.bedarf)}</td>
      <td class="n"><input class="vbin ${x.vorratAuto ? 'auto' : ''}" inputmode="decimal" data-vbin="vorrat" data-k="${esc(x.key)}" data-vbk="v-${esc(x.key)}" value="${x.vorrat || ''}" title="${x.vorratAuto ? 'aus dem Inventar' : 'von Hand'}" placeholder="0"></td>
      <td class="n">${fmtNum(x.rest)}</td><td class="n"><b>${x.best ? fmtNum(x.best) : '–'}</b></td>
      <td class="n">${x.preis ? chf(x.preis) : ''}</td><td class="n">${x.betrag ? chf(x.betrag) : ''}</td></tr>`;
  const zr = z => `<tr><td>${z.pr ? `<span class="vbzp" title="Produkt aus den Stammdaten">${esc(z.pr.name)} <span class="chip mini">Stammdaten</span></span>` : `<input class="vbin wide" data-vbin="zName" data-id="${z.id}" data-vbk="zn-${z.id}" value="${esc(z.name || '')}" placeholder="Artikel (freier Text)" list="vbProdList">`}</td>
      <td><input class="vbin" data-vbin="zEinh" data-id="${z.id}" data-vbk="ze-${z.id}" value="${esc(z.einheit || '')}" placeholder="Einheit"></td><td></td><td></td><td></td>
      <td class="n"><input class="vbin" inputmode="decimal" data-vbin="zMenge" data-id="${z.id}" data-vbk="zm-${z.id}" value="${z.menge ?? ''}"></td>
      <td class="n">${z.preis ? chf(z.preis) : ''}</td><td class="n">${z.betrag ? chf(z.betrag) : ''} <button type="button" class="x" data-vb="zDel" data-id="${z.id}" aria-label="Entfernen">×</button></td></tr>`;
  return `<div class="panel"><h2>Bedarf & Bestellung ${rec.jahr}</h2>
    <div class="tscroll"><table class="need vbneed"><thead><tr><th>Mittel</th><th>Einheit</th><th class="n">Bedarf</th><th class="n">Vorrat</th><th class="n">Restbedarf</th><th class="n">Bestellen</th><th class="n">Preis</th><th class="n">Betrag CHF</th></tr></thead>
      <tbody>${need.map(tr).join('') || '<tr><td colspan="8" class="nr">Noch kein Bedarf – Programme mit Mitteln und Flächen erfassen.</td></tr>'}</tbody>
      <tbody class="vbz"><tr class="gk"><td colspan="8">Zusatzprodukte (fixe Menge)</td></tr>${zus.map(zr).join('')}
        <tr><td colspan="8"><button type="button" class="btn small" data-vb="zAddProd">＋ Produkt aus den Stammdaten</button> <button type="button" class="btn small" data-vb="zAdd">＋ anderes Produkt</button></td></tr></tbody>
      <tfoot><tr><th colspan="7">Geschätzter Bestellwert (Preise aus den Stammdaten)</th><td class="n"><b>${chf(sum)}</b></td></tr></tfoot></table></div>
    <datalist id="vbProdList">${Lists.produkte().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>
    <p class="nr">Vorrat: grau = aus dem Inventar (Stammdaten › Inventar) übernommen, überschreibbar. Restbedarf = Bedarf − Vorrat; negativ (rot) = Überschuss. Bestellen = positiver Restbedarf. Zusatzprodukte: aus den Stammdaten (mit Preis) oder freier Text.</p></div>`;
}

/* ---------- Dialoge ---------- */
function vbProgDialog(id) {
  const rec = vbRec(), isNew = !id, p = isNew ? { id: uid(), name: '', kultur: '', variante: '', extraHa: null, beh: [{ id: uid(), name: '', hinweis: '', stadium: '', mittel: [] }] } : structuredClone(rec.progs.find(x => x.id === id));
  if (!p) return;
  const B = vbBeh(p);
  const mrow = (m = {}) => { const pr = m.name || m.pid ? mProd(m) : null; return `<div class="prow vbmrow"><select class="input" name="mname"><option value="">— Mittel —</option>${prodOptions(pr ? pr.id : '', pr ? '' : m.name)}</select>
    <input class="input" name="mmenge" inputmode="decimal" value="${m.menge ?? ''}" placeholder="Menge" title="${esc(m.spanne ? 'Empfehlung: ' + m.spanne : '')}"><input class="input vbu" name="meinh" value="${esc(m.name || m.pid ? mUnit(m) : '')}" placeholder="l">
    <label class="noeln" title="Optional (z.B. «evtl.»): zählt im Mittelbedarf nur, wenn oben eingeschaltet"><input type="checkbox" name="mopt" ${m.optional ? 'checked' : ''}><span>opt.</span></label>
    <button type="button" class="x" data-vb="mDel" aria-label="Entfernen">×</button>
    <input type="hidden" name="mx" value="${esc(JSON.stringify({ zul: m.zul || '', spanne: m.spanne || '', wf: m.wf || '', gs: m.gs || '', drift: m.drift || '', abschwemmung: m.abschwemmung || '', bemerkung: m.bemerkung || '', hinweisMenge: m.hinweisMenge || '', alias: m.alias || '' }))}"></div>`; };
  const brow = (b = {}) => `<div class="vbbox" data-b="${b.id || uid()}">
    <div class="vbb2"><label class="fld"><span>Behandlung</span><input class="input" name="bname" value="${esc(b.name || '')}" placeholder="z.B. 1. Fungizid"></label>
      <label class="fld"><span>Stadium (BBCH)</span><input class="input" name="bstad" value="${esc(b.stadium || '')}" placeholder="z.B. 31-32"></label></div>
    <label class="fld"><span>Hinweis</span><input class="input" name="bhin" value="${esc(b.hinweis || '')}"></label>
    <div class="vbml">${(b.mittel && b.mittel.length ? b.mittel : [{}]).map(mrow).join('')}</div>
    <div class="btns"><button type="button" class="btn small" data-vb="mAdd">＋ Mittel</button><span class="spacer"></span><button type="button" class="btn small" data-vb="bUp" title="Nach oben">↑</button><button type="button" class="btn small" data-vb="bDel">Behandlung entfernen</button></div></div>`;
  const body = `<div class="two"><label class="fld"><span>Name *</span><input class="input" name="name" value="${esc(p.name)}" required placeholder="z.B. Gerste 1x Fungi"></label>
      <label class="fld"><span>Kultur</span><select class="input" name="kultur"><option value="">—</option>${kuOptions(p.kultur)}</select></label></div>
    <label class="fld"><span>Variante / Beschreibung</span><input class="input" name="variante" value="${esc(p.variante || '')}"></label>
    <h4 style="margin:8px 0 4px">Behandlungen (Mittel pro ha)</h4><div id="vbB">${B.map(brow).join('')}</div>
    <button type="button" class="btn small" data-vb="bAdd">＋ Behandlung</button>
    <label class="tog" style="margin-top:12px"><input type="checkbox" name="optMit" ${p.optMit ? 'checked' : ''}> Optionale Mittel im Mittelbedarf mitrechnen</label>
    <label class="fld" style="margin-top:8px"><span>Zusätzliche Fläche ohne Kundenzuteilung (ha)</span><input class="input" name="extraHa" inputmode="decimal" value="${p.extraHa ?? ''}" style="max-width:160px"><div class="sub2">Nur nötig, wenn ein Teil der Fläche keinem Kunden zugeordnet ist.</div></label>`;
  const footer = saveFooter(isNew ? '' : `<button type="button" class="btn danger" data-vb="progDel" data-id="${p.id}">Löschen</button><button type="button" class="btn" data-vb="progCopy" data-id="${p.id}">Kopieren</button>`);
  Dlg.open(isNew ? 'Neues Spritzprogramm' : 'Spritzprogramm', body, footer, fd => {
    const f = Dlg.form;
    const beh = $$('.vbbox', f).map(bx => ({
      id: bx.dataset.b, name: bx.querySelector('[name=bname]').value.trim(), stadium: bx.querySelector('[name=bstad]').value.trim(), hinweis: bx.querySelector('[name=bhin]').value.trim(),
      mittel: $$('.vbmrow', bx).map(r => {
        const v = r.querySelector('[name=mname]').value; if (!v) return null;
        const menge = vbNum(r.querySelector('[name=mmenge]').value), e = r.querySelector('[name=meinh]').value.trim(), pr = v.startsWith('n:') ? null : prodById(v);
        let x = {}; try { x = JSON.parse(r.querySelector('[name=mx]').value || '{}'); } catch { }
        return { ...x, pid: pr ? pr.id : '', name: pr ? pr.name : v.slice(2), zul: x.zul || zulOf(pr && pr.zulassung), einheit: e || (pr ? pr.einheit || 'l' : 'l'), menge, optional: r.querySelector('[name=mopt]').checked };
      }).filter(Boolean)
    })).filter(b => b.name || b.mittel.length);
    Object.assign(p, { name: fd.get('name').trim(), kultur: fd.get('kultur'), variante: (fd.get('variante') || '').trim(), optMit: !!fd.get('optMit'), extraHa: vbNum(fd.get('extraHa')), beh });
    delete p.mittel;
    const r = vbRec(), i = r.progs.findIndex(x => x.id === p.id);
    if (i >= 0) r.progs[i] = p; else r.progs.push(p);
    vbSave(r); return true;
  });
  Dlg.vbMrow = mrow; Dlg.vbBrow = brow;
  Dlg.form.addEventListener('change', e => {
    if (e.target.name !== 'mname') return;
    const v = e.target.value, pr = v && !v.startsWith('n:') ? prodById(v) : null, u = e.target.closest('.vbmrow').querySelector('[name=meinh]');
    if (pr) u.value = pr.einheit || 'l';
  });
}
function vbRowDialog(id) {
  const rec = vbRec(), isNew = !id, r = isNew ? { id: uid(), kunde: '', name: '' } : structuredClone(rec.rows.find(x => x.id === id));
  if (!r) return;
  const kOpts = Store.all('kunden').filter(k => k.aktiv !== false || k.id === r.kunde).sort(byName).map(k => `<option value="${k.id}" ${k.id === r.kunde ? 'selected' : ''}>${esc(kundeLabel(k))}</option>`).join('');
  const pzOpts = cur => parzOptions(r.kunde, cur);
  const pzLine = (x = {}) => `<div class="prow vbpz"><select class="input" name="pz">${pzOpts(x.pz)}</select><input class="input" name="pzha" inputmode="decimal" value="${x.ha ?? ''}" placeholder="ha"><span class="u">ha</span><button type="button" class="x" data-vb="pzDel" aria-label="Entfernen">×</button></div>`;
  const progBlocks = rec.progs.map(p => {
    const list = rec.parz[r.id + '|' + p.id] || [];
    return `<div class="vbpzbox" data-p="${p.id}"><div class="vbpzh"><b>${esc(p.name)}</b><span class="nr">${list.length ? `aufgeteilt: ${fmtNum(vbCell(rec, r.id, p.id))} ha` : `${fmtNum((rec.fl[r.id] || {})[p.id]) || '–'} ha`}</span>
      <button type="button" class="btn mini" data-vb="pzAdd">＋ Parzelle</button></div><div class="vbpzl">${list.map(pzLine).join('')}</div></div>`;
  }).join('');
  const body = `<label class="fld"><span>Kunde</span><select class="input" name="kunde" data-combo><option value="">— ohne Zuordnung —</option>${kOpts}</select></label>
    ${!r.kunde ? `<label class="fld"><span>Bezeichnung (ohne Kunde)</span><input class="input" name="name" value="${esc(r.name || '')}"></label>` : ''}
    ${!isNew && rec.progs.length ? `<h4 style="margin:10px 0 4px">Aufteilung auf Parzellen (optional)</h4>
      ${r.kunde ? `<p class="nr" style="margin-top:0">Ist ein Programm aufgeteilt, gilt die Summe der Parzellen als Fläche des Kunden.</p>${progBlocks}` : '<p class="nr">Zuerst einen Kunden zuordnen – dann lassen sich seine Parzellen wählen.</p>'}` : ''}`;
  const footer = saveFooter(isNew ? '' : `<button type="button" class="btn danger" data-vb="rowDel" data-id="${r.id}">Entfernen</button>`);
  Dlg.open(isNew ? 'Kunde hinzufügen' : 'Kunde im Flächenplan', body, footer, fd => {
    const rr = vbRec(), k = fd.get('kunde') || '';
    if (k && rr.rows.some(x => x.kunde === k && x.id !== r.id)) { toast('Dieser Kunde ist schon im Flächenplan.'); return false; }
    r.kunde = k; r.name = k ? '' : (fd.get('name') || r.name || '').trim();
    if (!k && !r.name) { toast('Kunde wählen oder Bezeichnung eingeben.'); return false; }
    $$('.vbpzbox', Dlg.form).forEach(b => {
      const lines = $$('.vbpz', b).map(l => ({ pz: l.querySelector('[name=pz]').value, ha: vbNum(l.querySelector('[name=pzha]').value) })).filter(x => x.ha);
      const key = r.id + '|' + b.dataset.p;
      if (lines.length) rr.parz[key] = lines; else delete rr.parz[key];
    });
    const i = rr.rows.findIndex(x => x.id === r.id);
    if (i >= 0) rr.rows[i] = r; else rr.rows.push(r);
    vbSave(rr); return true;
  });
  Dlg.vbPzLine = pzLine;
}
function vbFromPrev() {
  const y = vbYear(), prev = vbGet(y - 1); if (!prev) return;
  const body = `<p style="margin-top:0">Übernimmt die Spritzprogramme mit ihren Mitteln, die Kunden und die Zusatzartikel aus ${y - 1}.</p>
    <label class="tog"><input type="checkbox" name="fl" checked> Flächen aus ${y - 1} als Vorschlag übernehmen</label>`;
  Dlg.open(`Vorbestellung ${y} aus ${y - 1}`, body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Übernehmen</button>`, fd => {
    const r = structuredClone(prev); r.id = vbId(y); r.jahr = y; r.vorrat = {}; delete r.vnames; delete r.vunits;
    if (!fd.get('fl')) { r.fl = {}; r.parz = {}; r.progs.forEach(p => { p.extraHa = null; }); }
    vbSave(r); toast(`Vorbestellung ${y} angelegt`); return true;
  });
}

/* ---------- Druck & Excel ---------- */
function vbPrint() {
  const rec = vbRec(), need = vbNeed(rec), zus = vbZusatz(rec), P = rec.progs;
  const area = `<h2 style="break-before:page">Flächen ${rec.jahr} (ha)</h2><table class="btab vbp"><thead><tr><th>Kunde</th>${P.map(p => `<th class="n">${esc(p.name)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
    ${rec.rows.map(r => `<tr><td>${esc(vbRowName(r))}</td>${P.map(p => `<td class="n">${fmtNum(vbCell(rec, r.id, p.id)) || ''}</td>`).join('')}<td class="n">${fmtNum(vbRowHa(rec, r))}</td></tr>`).join('')}
    ${P.some(p => p.extraHa) ? `<tr><td>ohne Kunde</td>${P.map(p => `<td class="n">${fmtNum(p.extraHa) || ''}</td>`).join('')}<td></td></tr>` : ''}
    <tr class="gp"><td><b>Total</b></td>${P.map(p => `<td class="n"><b>${fmtNum(vbProgHa(rec, p))}</b></td>`).join('')}<td class="n"><b>${fmtNum(r2(P.reduce((s, p) => s + vbProgHa(rec, p), 0)))}</b></td></tr></tbody></table>`;
  const progs = `<h2>Spritzprogramme</h2><table class="btab"><thead><tr><th>Programm</th><th class="n">ha</th><th>Behandlung</th><th>Mittel</th><th class="n">Menge/ha</th><th class="n">Bedarf</th></tr></thead><tbody>
    ${P.map(p => { const ha = vbProgHa(rec, p), L = vbBeh(p).flatMap(b => b.mittel.map((m, j) => ({ b, m, j }))); return L.map((x, i) => `<tr${i ? '' : ' class="job"'}><td>${i ? '' : esc(p.name)}</td><td class="n">${i ? '' : fmtNum(ha)}</td><td>${x.j ? '' : esc(x.b.name || '')}${!x.j && x.b.stadium ? ` <span class="nr">BBCH ${esc(x.b.stadium)}</span>` : ''}</td><td>${esc(mName(x.m))}${x.m.optional ? ' (opt.)' : ''}</td><td class="n">${fmtNum(x.m.menge)} ${esc(mUnit(x.m))}</td><td class="n">${!x.m.optional || p.optMit ? `${fmtNum(r2(ha * (x.m.menge || 0)))} ${esc(mUnit(x.m))}` : ''}</td></tr>`).join('') || `<tr class="job"><td>${esc(p.name)}</td><td class="n">${fmtNum(ha)}</td><td colspan="4" class="nr">keine Mittel</td></tr>`; }).join('')}</tbody></table>`;
  const sum = need.reduce((s, x) => s + x.betrag, 0) + zus.reduce((s, z) => s + z.betrag, 0);
  const order = `<h2>Bestellung</h2><table class="btab"><thead><tr><th>Mittel</th><th>Einheit</th><th class="n">Bedarf</th><th class="n">Vorrat</th><th class="n">Bestellen</th><th class="n">Preis</th><th class="n">Betrag CHF</th></tr></thead><tbody>
    ${need.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.einheit)}</td><td class="n">${fmtNum(x.bedarf)}</td><td class="n">${fmtNum(x.vorrat)}</td><td class="n"><b>${x.best ? fmtNum(x.best) : '–'}</b></td><td class="n">${x.preis ? chf(x.preis) : ''}</td><td class="n">${x.betrag ? chf(x.betrag) : ''}</td></tr>`).join('')}
    ${zus.length ? `<tr class="gp"><td colspan="7"><b>Zusatzprodukte</b></td></tr>${zus.map(z => `<tr><td>${esc(z.pr ? z.pr.name : z.name)}</td><td>${esc(z.einheit || '')}</td><td></td><td></td><td class="n"><b>${fmtNum(z.menge)}</b></td><td class="n">${z.preis ? chf(z.preis) : ''}</td><td class="n">${z.betrag ? chf(z.betrag) : ''}</td></tr>`).join('')}` : ''}
    <tr class="gp"><td colspan="6"><b>Geschätzter Bestellwert</b></td><td class="n"><b>${chf(sum)}</b></td></tr></tbody></table>`;
  printHtml(`Mittelbestellung Pflanzenschutz ${rec.jahr}`, LETTERHEAD + `<h1 class="ptitle">Mittelbestellung Pflanzenschutz ${rec.jahr}</h1>` + order + area + progs, { noTitle: true });
}
function vbXlsx() {
  const rec = vbRec(), need = vbNeed(rec), zus = vbZusatz(rec), P = rec.progs;
  const fl = [['Kunde', ...P.map(p => p.name), 'Total'], ...rec.rows.map(r => [vbRowName(r), ...P.map(p => vbCell(rec, r.id, p.id) ?? ''), vbRowHa(rec, r)])];
  if (P.some(p => p.extraHa)) fl.push(['ohne Kunde', ...P.map(p => p.extraHa ?? ''), '']);
  fl.push(['Total', ...P.map(p => vbProgHa(rec, p)), r2(P.reduce((s, p) => s + vbProgHa(rec, p), 0))]);
  const pz = [['Kunde', 'Programm', 'Parzelle', 'ha']];
  Object.entries(rec.parz).forEach(([k, l]) => { const [rid, pid] = k.split('|'), r = rec.rows.find(x => x.id === rid), p = P.find(x => x.id === pid); if (r && p) l.forEach(x => pz.push([vbRowName(r), p.name, (Store.get('parzellen', x.pz) || {}).name || '', x.ha])); });
  const pr = [['Programm', 'Kultur', 'Fläche ha', 'Behandlung', 'Stadium (BBCH)', 'Mittel', 'Menge/ha', 'Einheit', 'Optional', 'Bedarf']];
  P.forEach(p => { const ha = vbProgHa(rec, p); vbBeh(p).forEach(b => b.mittel.forEach(m => pr.push([p.name, p.kultur || '', ha, b.name || '', b.stadium || '', mName(m), m.menge, mUnit(m), m.optional ? 'optional' : '', !m.optional || p.optMit ? r2(ha * (m.menge || 0)) : '']))); });
  const be = [['Mittel', 'Einheit', 'Bedarf', 'Vorrat', 'Restbedarf', 'Bestellen', 'Preis CHF', 'Betrag CHF'], ...need.map(x => [x.name, x.einheit, x.bedarf, x.vorrat, x.rest, x.best, x.preis || '', x.betrag ? r2(x.betrag) : ''])];
  if (zus.length) { be.push([]); be.push(['Zusatzartikel', 'Einheit', '', '', '', 'Menge', 'Preis CHF', 'Betrag CHF']); zus.forEach(z => be.push([z.pr ? z.pr.name : z.name, z.einheit || '', '', '', '', z.menge ?? '', z.preis || '', z.betrag ? r2(z.betrag) : ''])); }
  const sheets = [{ name: `Bestellung ${rec.jahr}`, rows: be }, { name: `Flächen ${rec.jahr}`, rows: fl }, { name: 'Programme', rows: pr }];
  if (pz.length > 1) sheets.push({ name: 'Parzellen', rows: pz });
  download(`Vorbestellung_PS_${rec.jahr}.xlsx`, xlsxBlob(sheets));
}

const vbClean = s => String(s || '').replace(/\s+/g, ' ').replace(/(\w)- ?([a-zäöü])/g, '$1$2').trim();
const VB_SYN = [['weizen', 'ww'], ['triticale'], ['gerste'], ['mais'], ['rüben', 'zr'], ['hafer'], ['soja'], ['erbsen'], ['dinkel'], ['bohnen'], ['1x'], ['2x'], ['herbizid', 'hz'], ['ips', 'ip-suisse', 'ipsuisse'], ['intensiv', 'convisio', 'conviso'], ['gräser'], ['raps']];
const vbFeat = s => { const t = ' ' + norm(s).replace(/[^a-z0-9äöüx\-]+/g, ' ') + ' '; return new Set(VB_SYN.map((g, i) => g.some(w => w.length <= 3 ? new RegExp(`[ /]${w}[ /,]`).test(t) || t.includes(' ' + w + ' ') : t.includes(w)) ? i : -1).filter(i => i >= 0)); };
/* ---------- Ereignisse ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-vb]'); if (!t) return;
  const a = t.dataset.vb, id = t.dataset.id, S = App.spray;
  e.preventDefault(); e.stopPropagation();
  if (a === 'sub') { S.vbSub = t.dataset.v; App.render(); return; }
  if (a === 'progNew') return vbProgDialog(null);
  if (a === 'progEdit') return vbProgDialog(id);
  if (a === 'rowNew') return vbRowDialog(null);
  if (a === 'rowEdit') return vbRowDialog(id);
  if (a === 'fromPrev') return vbFromPrev();
  if (a === 'print') return vbPrint();
  if (a === 'xlsx') return vbXlsx();
  if (a === 'mAdd') { t.closest('.vbbox').querySelector('.vbml').insertAdjacentHTML('beforeend', Dlg.vbMrow({})); return; }
  if (a === 'bAdd') { $('#vbB', Dlg.form).insertAdjacentHTML('beforeend', Dlg.vbBrow({})); return; }
  if (a === 'bDel') { const bx = t.closest('.vbbox'); if ($$('.vbmrow select', bx).some(x => x.value) && !await frage('Behandlung mit ihren Mitteln entfernen?')) return; bx.remove(); return; }
  if (a === 'bUp') { const bx = t.closest('.vbbox'), pv = bx.previousElementSibling; if (pv) bx.parentNode.insertBefore(bx, pv); return; }
  if (a === 'progCopy') return vbCopyDialog(id);
  if (a === 'progMove') { const r = vbRec(), i = r.progs.findIndex(x => x.id === id), j = i + (+t.dataset.d); if (i < 0 || j < 0 || j >= r.progs.length) return; [r.progs[i], r.progs[j]] = [r.progs[j], r.progs[i]]; vbSave(r); return; }
  if (a === 'mkOrders') return vbOrdersDialog(id, t.dataset.b);
  if (a === 'mkOrder') return vbOrderNew(id, t.dataset.b);
  if (a === 'prodMissing') return vbProdAddDialog(vbMissing(vbRec()));
  if (a === 'zAddProd') return vbZProdDialog();
  if (a === 'mDel') { t.closest('.vbmrow').remove(); return; }
  if (a === 'pzAdd') { t.closest('.vbpzbox').querySelector('.vbpzl').insertAdjacentHTML('beforeend', Dlg.vbPzLine({})); return; }
  if (a === 'pzDel') { t.closest('.vbpz').remove(); return; }
  if (a === 'progDel') {
    const r = vbRec(), p = r.progs.find(x => x.id === id); if (!p || !await frage(`Spritzprogramm «${p.name}» mit seinen Flächen löschen?`)) return;
    r.progs = r.progs.filter(x => x.id !== id); Object.values(r.fl).forEach(o => delete o[id]); Object.keys(r.parz).forEach(k => { if (k.endsWith('|' + id)) delete r.parz[k]; });
    Dlg.close(); vbSave(r); return;
  }
  if (a === 'rowDel') {
    const r = vbRec(), row = r.rows.find(x => x.id === id); if (!row || !await frage(`«${vbRowName(row)}» mit allen Flächen aus dem Flächenplan entfernen?`)) return;
    r.rows = r.rows.filter(x => x.id !== id); delete r.fl[id]; Object.keys(r.parz).forEach(k => { if (k.startsWith(id + '|')) delete r.parz[k]; });
    Dlg.close(); vbSave(r); return;
  }
  if (a === 'zAdd') { const r = vbRec(), z = { id: uid(), name: '', menge: null, einheit: '' }; r.zusatz = [...(r.zusatz || []), z]; vbSave(r, false); App.render(); setTimeout(() => $(`[data-vbk="zn-${z.id}"]`)?.focus(), 30); return; }
  if (a === 'zDel') { const r = vbRec(); r.zusatz = (r.zusatz || []).filter(z => z.id !== id); vbSave(r); return; }
}, true);
document.addEventListener('change', e => {
  const t = e.target, k = t.dataset ? t.dataset.vbin : null; if (!k) return;
  if (k === 'year') { App.spray.vbY = +t.value; App.render(); return; }
  if (k === 'import') { const f = t.files && t.files[0]; t.value = ''; if (f) vbImportJson(f); return; }
  if (k === 'importJson') { const f = t.files && t.files[0]; t.value = ''; if (f) vbImportJson(f); return; }
  const r = vbRec();
  if (k === 'fl') { const v = vbNum(t.value); r.fl[t.dataset.r] = r.fl[t.dataset.r] || {}; if (v) r.fl[t.dataset.r][t.dataset.p] = v; else delete r.fl[t.dataset.r][t.dataset.p]; return vbSave(r); }
  if (k === 'vorrat') { const v = vbNum(t.value); if (t.value.trim() === '') delete r.vorrat[t.dataset.k]; else r.vorrat[t.dataset.k] = v ?? 0; return vbSave(r); }
  if (k === 'zName' || k === 'zMenge' || k === 'zEinh') {
    const z = (r.zusatz || []).find(x => x.id === t.dataset.id); if (!z) return;
    if (k === 'zName') { z.name = t.value.trim(); const pr = prodByName(z.name); if (pr) { z.pid = pr.id; if (!z.einheit) z.einheit = pr.einheit || 'l'; } } else if (k === 'zEinh') z.einheit = t.value.trim(); else z.menge = vbNum(t.value);
    return vbSave(r);
  }
});

/* ---------- Spritzprogramme: Kultur erraten, fehlende Produkte, Kopieren ---------- */
// Mittel der Programme, die (noch) nicht in den Produkt-Stammdaten sind
function vbMissing(recs) {
  const out = new Map();
  [].concat(recs).forEach(rec => rec.progs.forEach(p => vbBeh(p).forEach(b => b.mittel.forEach(m => {
    if (!(m.name || m.pid) || mProd(m)) return;
    const k = norm(m.name); if (!out.has(k)) out.set(k, { name: m.name, zul: m.zul || '', einheit: m.einheit || 'l', progs: new Set() });
    out.get(k).progs.add(p.name);
  }))));
  return [...out.values()];
}
function vbProdAddDialog(list, after) {
  if (!list.length) { toast('Alle Mittel sind in den Stammdaten erfasst.'); return; }
  const units = ['l', 'kg', 'g', 'ml'], all = Store.all('produkte').filter(p => p.name).sort(byName);
  // naheliegendes bestehendes Produkt (gleiches erstes Wort, eindeutig) vorschlagen
  const guess = m => { const w = norm(m.name).split(/[\s(]/)[0]; if (w.length < 3) return null; const l = all.filter(p => norm(p.name).split(/[\s(-]/)[0] === w); const akt = l.filter(p => p.aktuell !== false); const c = akt.length ? akt : l; return c.length === 1 ? c[0] : null; };
  const opts = (m, g) => `<option value="neu" ${g ? '' : 'selected'}>＋ als neues Produkt aufnehmen</option><option value="">– nicht jetzt –</option>
    <optgroup label="Bestehendem Produkt zuordnen">${all.map(p => `<option value="${p.id}" ${g && g.id === p.id ? 'selected' : ''}>→ ${esc(p.name)}${p.zulassung ? ' – ' + esc(p.zulassung) : ''}${p.aktuell === false ? ' (nicht aktuell)' : ''}</option>`).join('')}</optgroup>`;
  const body = `<p style="margin-top:0">Diese Mittel aus den Spritzprogrammen fehlen in den Produkt-Stammdaten. Pro Mittel wählen: als neues Produkt aufnehmen (Preis später unter Stammdaten › Produkte ergänzen) oder einem bestehenden Produkt zuordnen.</p>
    <div class="vbpadd">${list.map((m, i) => { const g = guess(m); return `<div class="vbparow2" data-i="${i}">
      <div class="vbpah"><b>${esc(m.name)}</b>${m.zul ? ` <span class="nr">${esc(m.zul)}</span>` : ''} <span class="nr">· ${esc([...m.progs].join(', '))}</span></div>
      <select class="input" name="a${i}" data-plain>${opts(m, g)}</select>
      <div class="vbpanew" ${g ? 'hidden' : ''}><input class="input" name="n${i}" value="${esc(m.name)}" title="Name"><input class="input" name="z${i}" value="${esc(m.zul)}" placeholder="Zulassung" title="Zulassungsnummer">
        <select class="input" name="u${i}" data-plain>${units.map(u => `<option ${uNorm(m.einheit) === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
        <input class="input" name="p${i}" inputmode="decimal" placeholder="Preis" title="Preis CHF pro Einheit (optional)"></div></div>`; }).join('')}</div>`;
  Dlg.open('Fehlende Mittel aufnehmen oder zuordnen', body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Nicht jetzt</button><button type="submit" class="btn primary">Übernehmen</button>`, fd => {
    const add = [], map = [];
    list.forEach((m, i) => {
      const act = fd.get('a' + i) || '';
      if (act === 'neu') {
        const name = (fd.get('n' + i) || '').trim(); if (!name) return;
        const ex = prodByName(name);
        if (ex) map.push({ alt: m.name, p: ex });
        else { const np = { id: uid(), name, zulassung: (fd.get('z' + i) || '').trim(), einheit: fd.get('u' + i) || 'l', preis: vbNum(fd.get('p' + i)) || 0, aktuell: true }; add.push(np); map.push({ alt: m.name, p: np }); }
      } else if (act) { const p = prodById(act); if (p) map.push({ alt: m.name, p }); }
    });
    if (!map.length) return true;
    if (add.length) Store.putMany('produkte', add);
    // Mittel in allen Vorbestellungen verknüpfen (Menge bei g↔kg bzw. ml↔l umrechnen)
    Store.all('einstellungen').filter(r => /^vb-\d{4}$/.test(r.id)).forEach(r0 => {
      const r = structuredClone(r0); let ch = false;
      r.progs.forEach(p => vbBeh(p).forEach(b => b.mittel.forEach(m => {
        const x = map.find(y => norm(y.alt) === norm(m.name)); if (!x || (m.pid && prodById(m.pid))) return;
        const u = x.p.einheit || 'l', f = uFac(m.einheit || u, u);
        if (f && f !== 1 && m.menge != null) { m.menge = r2(m.menge * f * 1000) / 1000; m.einheit = u; } else if (f) m.einheit = u;
        if (!m.zul && x.p.zulassung) m.zul = zulOf(x.p.zulassung);
        m.alias = m.alias || m.name; m.pid = x.p.id; m.name = x.p.name; ch = true;
      })));
      if (ch) Store.put('einstellungen', r, { silent: true });
    });
    App.render();
    const nz = map.length - add.length;
    toast([add.length ? `${add.length} neu aufgenommen` : '', nz ? `${nz} zugeordnet` : ''].filter(Boolean).join(' · '));
    if (after) setTimeout(after, 0);
    return true;
  });
  Dlg.form.addEventListener('change', e => {
    const m = /^a(\d+)$/.exec(e.target.name || ''); if (!m) return;
    e.target.closest('.vbparow2').querySelector('.vbpanew').hidden = e.target.value !== 'neu';
  });
}
function vbCopyDialog(id) {
  const rec = vbRec(), p = rec.progs.find(x => x.id === id); if (!p) return;
  const y = rec.jahr, years = [...new Set([...vbYears(), y, y + 1])].sort((a, b) => a - b);
  const body = `<label class="fld"><span>Name der Kopie</span><input class="input" name="name" value="${esc(p.name)} (Kopie)" required></label>
    <label class="fld"><span>In Erntejahr</span><select class="input" name="jahr">${years.map(j => `<option value="${j}" ${j === y ? 'selected' : ''}>${j}${vbGet(j) ? '' : ' (neu)'}</option>`).join('')}</select></label>
    <p class="nr">Kopiert werden Behandlungen und Mittel, nicht die Flächen.</p>`;
  Dlg.open(`«${esc(p.name)}» kopieren`, body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Kopieren</button>`, fd => {
    const ty = +fd.get('jahr'), t = structuredClone(vbGet(ty) || vbBlank(ty)), c = structuredClone(p);
    vbBeh(c); c.id = uid(); c.name = fd.get('name').trim() || p.name; c.extraHa = null; c.beh.forEach(b => { b.id = uid(); });
    t.progs.push(c); Store.put('einstellungen', t, { silent: true });
    App.spray.vbY = ty; App.spray.tab = 'programme'; App.render(); toast(`Kopie in ${ty} angelegt`);
    setTimeout(() => vbProgDialog(c.id), 50); return true;
  });
}

/* ---------- Spritzaufträge aus einer Behandlung ---------- */
const vbRefOf = (rec, p, b, rid, pz) => `${rec.jahr}|${p.id}|${b.id}|${rid}|${pz || ''}`;
const vbOrdersOf = (rec, p, b) => Store.all('auftraege').filter(a => a.vbRef && a.vbRef.startsWith(`${rec.jahr}|${p.id}|${b.id}|`));
function vbLines(rec, p) {
  const L = [];
  rec.rows.forEach(r => {
    const pz = rec.parz[r.id + '|' + p.id];
    if (pz && pz.length) pz.forEach(x => L.push({ r, pz: x.pz, ha: x.ha }));
    else { const v = (rec.fl[r.id] || {})[p.id]; if (v) L.push({ r, pz: '', ha: v }); }
  });
  return L;
}
// Mittel einer Behandlung → Produktzeilen eines Auftrags (in der Einheit der Stammdaten)
const vbProdsFor = ms => ms.map(m => { const pr = mProd(m), u = pr ? pr.einheit || 'l' : mUnit(m), f = pr ? uFac(mUnit(m), u) : 1;
  return { pid: pr ? pr.id : '', name: pr ? pr.name : m.name, menge: m.menge == null ? null : r2((m.menge * (f || 1)) * 1000) / 1000, einheit: f ? u : mUnit(m), nichtOeln: false }; });
// Ein Spritzauftrag aus einer Behandlung: normales Auftragsfenster mit vorausgefüllten Mitteln
// Angaben aus dem Spritzprogramm für das Infofenster im Auftrag (nicht bearbeitbar)
function vbInfoOf(rec, p, b) {
  return { prog: p.name, variante: p.variante || '', beh: b.name || '', stadium: b.stadium || '', hinweis: b.hinweis || '', quelle: p.quelle || '', jahr: rec.jahr,
    mittel: b.mittel.filter(m => m.name || m.pid).map(m => ({ name: mName(m), zul: m.zul || zulOf((mProd(m) || {}).zulassung), menge: m.menge, einheit: mUnit(m), spanne: m.spanne || '', optional: !!m.optional,
      wf: m.wf || '', gs: m.gs || '', drift: m.drift || '', abschw: m.abschwemmung || m.abschw || '', bem: [m.hinweisMenge, m.bemerkung].filter(Boolean).join(' · ') })) };
}
function vbInfoHtml(i) {
  if (!i) return '';
  const au = m => [m.wf ? `WF ${m.wf} T` : '', m.gs ? `GS ${m.gs}` : '', m.drift ? `Drift ${m.drift}` : '', m.abschw ? `Abschw. ${m.abschw}` : ''].filter(Boolean).join(' · ');
  return `<details class="box vbinfo" open><summary><b>ℹ Aus Spritzprogramm</b> <span class="nr">${esc(i.prog)}${i.beh ? ' › ' + esc(i.beh) : ''}</span></summary>
    <div class="vbinfob">
      <div><b>${esc(i.prog)}</b>${i.variante ? ` · ${esc(i.variante)}` : ''}${i.jahr ? ` · Erntejahr ${i.jahr}` : ''}</div>
      ${i.beh ? `<div>Behandlung: <b>${esc(i.beh)}</b>${i.stadium ? ` · BBCH ${esc(i.stadium)}` : ''}</div>` : ''}
      ${i.hinweis ? `<div class="vbih">${esc(i.hinweis)}</div>` : ''}
      ${i.mittel.length ? `<table class="sptab vbit"><thead><tr><th>Mittel</th><th class="n">Menge/ha</th><th>Empfehlung</th><th>Auflagen</th></tr></thead><tbody>${i.mittel.map(m => `<tr class="${m.optional ? 'vbopt' : ''}"><td>${esc(m.name)}${m.optional ? ' <span class="nr">(optional)</span>' : ''}${m.zul ? `<div class="nr">${esc(m.zul)}</div>` : ''}</td>
        <td class="n">${m.menge != null ? `${fmtNum(m.menge)} ${esc(m.einheit)}` : ''}</td><td>${esc(m.spanne)}</td><td>${esc(au(m))}${m.bem ? `<div class="nr">${esc(m.bem)}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      ${i.quelle ? `<div class="nr">${esc(i.quelle)}</div>` : ''}
    </div></details>`;
}
function vbOrderNew(pid, bid) {
  const rec = vbRec(), p = rec.progs.find(x => x.id === pid); if (!p) return;
  const b = vbBeh(p).find(x => x.id === bid); if (!b) return;
  const vorlage = { kultur: p.kultur || '', stadium: b.stadium ? 'BBCH ' + b.stadium : '', erntejahr: rec.jahr, vbRef: vbRefOf(rec, p, b, '', ''),
    vbInfo: vbInfoOf(rec, p, b), produkte: vbProdsFor(b.mittel.filter(m => (m.name || m.pid) && !m.optional)) };
  orderDialog(null, { arbeit: sprayArbeit(), vorlage });
}
function vbOrdersDialog(pid, bid) {
  const rec = vbRec(), p = rec.progs.find(x => x.id === pid); if (!p) return;
  const b = vbBeh(p).find(x => x.id === bid); if (!b) return;
  const L = vbLines(rec, p), ex = vbOrdersOf(rec, p, b), done = ref => ex.find(a => a.vbRef === ref);
  const mit = b.mittel.filter(m => m.name || m.pid);
  const body = `<p style="margin-top:0"><b>${esc(p.name)}</b> › ${esc(b.name || 'Behandlung')}${b.stadium ? ` · BBCH ${esc(b.stadium)}` : ''}${b.hinweis ? `<br><span class="nr">${esc(b.hinweis)}</span>` : ''}</p>
    <h4 style="margin:6px 0 4px">Mittel</h4>
    <div class="vbochk">${mit.map((m, i) => `<label class="tog"><input type="checkbox" name="m${i}" ${m.optional ? '' : 'checked'}> ${esc(mName(m))} · ${fmtNum(m.menge)} ${esc(mUnit(m))}/ha${m.optional ? ' <span class="nr">(optional)</span>' : ''}${mProd(m) ? '' : ' <span class="warnchip" title="Nicht in den Stammdaten">?</span>'}</label>`).join('') || '<p class="nr">Keine Mittel.</p>'}</div>
    <h4 style="margin:10px 0 4px">Kunden / Parzellen</h4>
    ${L.length ? `<div class="vbochk">${L.map((l, i) => { const ref = vbRefOf(rec, p, b, l.r.id, l.pz), d = done(ref), pzn = l.pz ? (Store.get('parzellen', l.pz) || {}).name : '';
      return `<label class="tog ${l.r.kunde ? '' : 'off'}"><input type="checkbox" name="l${i}" ${l.r.kunde && !d ? 'checked' : ''} ${l.r.kunde ? '' : 'disabled'}> ${esc(vbRowName(l.r))}${pzn ? ` · ${esc(pzn)}` : ''} · ${fmtNum(l.ha)} ha${d ? ` <span class="chip mini">bereits Auftrag ${esc(d.nr || '')}</span>` : ''}${l.r.kunde ? '' : ' <span class="nr">(keinem Kunden zugeordnet)</span>'}</label>`; }).join('')}</div>`
      : '<p class="nr">Im Flächenplan sind für dieses Programm noch keine Flächen eingetragen.</p>'}
    <div class="two" style="margin-top:10px"><label class="fld"><span>Wunschdatum</span><input class="input" type="date" name="wunsch"></label>
      <label class="fld"><span>Stadium</span><input class="input" name="stadium" value="${esc(b.stadium ? 'BBCH ' + b.stadium : '')}"></label></div>
    <label class="fld"><span>Bemerkung im Auftrag (optional)</span><input class="input" name="notiz" value=""></label>
    <p class="nr">Programm, Behandlung, Hinweise und Auflagen der Mittel werden im Auftrag als Info angezeigt.</p>`;
  Dlg.open('Spritzaufträge erstellen', body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Aufträge erstellen</button>`, fd => {
    const sel = L.filter((l, i) => fd.get('l' + i) && l.r.kunde), ms = mit.filter((m, i) => fd.get('m' + i));
    if (!sel.length) { toast('Mindestens einen Kunden wählen.'); return false; }
    const arbeit = sprayArbeit(), sm = soleMachine(arbeit);
    let nr = +(Store.nextAuftragNr().split('-')[1]); const yy = new Date().getFullYear();
    const produkte = vbProdsFor(ms);
    const list = sel.map(l => {
      const pz = l.pz ? Store.get('parzellen', l.pz) : null;
      const a = sprayDefaults({ id: uid(), erfasst: Date.now(), nr: `${yy}-${String(nr++).padStart(3, '0')}`, status: 'offen', kunde: l.r.kunde, arbeit, kultur: p.kultur || (pz && pz.kultur) || '',
        flaeche: l.ha, wunsch: fd.get('wunsch') || '', datum: '', zeit: '', produkte: structuredClone(produkte), stadium: (fd.get('stadium') || '').trim(), notiz: (fd.get('notiz') || '').trim(), vbInfo: vbInfoOf(rec, p, b),
        parzelle: l.pz || '', feld: pz ? pz.name : '', erntejahr: rec.jahr, vbRef: vbRefOf(rec, p, b, l.r.id, l.pz), maschine: sm ? sm.id : '' });
      a.dauer = defaultDauer(sm, a.flaeche); a.dauerManuell = false;
      return a;
    });
    Store.putMany('auftraege', list);
    toast(`${list.length} ${list.length === 1 ? 'Spritzauftrag' : 'Spritzaufträge'} erstellt – in der Planung unter «Noch nicht eingeplant»`, 4500);
    return true;
  });
}

/* ---------- Zusatzprodukt aus den Stammdaten ---------- */
function vbZProdDialog() {
  const body = `<label class="fld"><span>Produkt</span><select class="input" name="pid" data-combo required><option value="">— Produkt wählen —</option>${prodOptions('', '')}</select></label>
    <div class="two"><label class="fld"><span>Menge</span><input class="input" name="menge" inputmode="decimal"></label><label class="fld"><span>Einheit</span><input class="input" name="einheit" placeholder="wie Produkt"></label></div>`;
  Dlg.open('Zusatzprodukt aus den Stammdaten', body, saveFooter(), fd => {
    const pr = prodById(fd.get('pid')); if (!pr) { toast('Produkt wählen.'); return false; }
    const r = vbRec(); r.zusatz = [...(r.zusatz || []), { id: uid(), pid: pr.id, name: pr.name, menge: vbNum(fd.get('menge')), einheit: (fd.get('einheit') || '').trim() || pr.einheit || 'l' }];
    vbSave(r); return true;
  });
}

/* ---------- Spritzprogramme aus einer Datei (.json, aus dem Pflanzenschutzplan erzeugt) ---------- */
function vbMatchProd(name) {
  const k = s => norm(s).replace(/[^a-z0-9äöü]/g, ''), n = k(name), all = Store.all('produkte').filter(p => p.name);
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 1) return 9; const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  const tries = [p => k(p.name) === n, p => k(p.name).startsWith(n) || n.startsWith(k(p.name)), p => k(p.name).includes(n), p => n.length > 5 && lev(k(p.name), n) <= 1];
  for (const t of tries) { const l = all.filter(t); const akt = l.filter(p => p.aktuell !== false); const c = akt.length ? akt : l; if (c.length === 1) return c[0]; if (c.length > 1) return null; }
  return null;
}
function vbGuessKultur(name) { const f = vbFeat(name), kul = Lists.kulturen(); return kul.find(k => [...vbFeat(k)].some(x => f.has(x) && x < 10)) || ''; }
async function vbImportJson(file) {
  let doc; try { doc = JSON.parse(await file.text()); } catch { toast('Datei ist kein gültiges JSON.', 4000); return; }
  if (!doc || doc.format !== 'lohnarbeit-planer/spritzprogramme' || !Array.isArray(doc.programme)) { toast('Unbekanntes Format – erwartet wird eine Spritzprogramm-Datei für die IM-Verwaltung.', 5000); return; }
  const y = vbYear(), cur = vbRec(), years = [...new Set([...vbYears(), y, y + 1, doc.jahr].filter(Boolean))].sort((a, b) => a - b);
  const body = `<p style="margin-top:0">${esc(doc.quelle || file.name)}${doc.jahr ? ` · Plan ${doc.jahr}` : ''} · Mengen pro ${esc(doc.proFlaeche || '1 ha')}</p>
    <label class="fld"><span>In Erntejahr</span><select class="input" name="jahr">${years.map(j => `<option value="${j}" ${j === y ? 'selected' : ''}>${j}${vbGet(j) ? '' : ' (neu)'}</option>`).join('')}</select></label>
    <div class="vbochk">${doc.programme.map((p, i) => { const n = (p.behandlungen || []).length, ex = cur.progs.some(x => norm(x.name) === norm(p.name));
      return `<label class="tog"><input type="checkbox" name="p${i}" checked> <b>${esc(p.name)}</b>${p.variante ? ` · ${esc(p.variante)}` : ''} <span class="nr">${n} ${n === 1 ? 'Behandlung' : 'Behandlungen'}${ex ? ' · gleichnamiges Programm vorhanden' : ''}</span></label>`; }).join('')}</div>
    <label class="fld" style="margin-top:8px"><span>Gleichnamige Programme</span><select class="input" name="mode"><option value="ersetzen">Behandlungen ersetzen (Flächen bleiben)</option><option value="neu">zusätzlich anlegen</option></select></label>`;
  Dlg.open('Spritzprogramme importieren', body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Importieren</button>`, fd => {
    const ty = +fd.get('jahr'), r = structuredClone(vbGet(ty) || vbBlank(ty)), mode = fd.get('mode');
    let n = 0;
    doc.programme.forEach((src, i) => {
      if (!fd.get('p' + i)) return;
      const beh = (src.behandlungen || []).map(b => ({ id: uid(), name: b.name || '', hinweis: b.hinweis || '', stadium: b.stadium || '',
        mittel: (b.mittel || []).map(m => {
          const pr = prodByZul(m.zulassung) || vbMatchProd(m.name);
          const u = m.einheit || 'l', f = pr ? uFac(u, pr.einheit || 'l') : null;
          return { pid: pr ? pr.id : '', name: pr ? pr.name : m.name, zul: m.zulassung || '', einheit: pr && f ? pr.einheit || 'l' : u, menge: m.menge == null ? null : (pr && f ? r2(m.menge * f * 1000) / 1000 : m.menge),
            optional: !!m.optional, spanne: m.spanne || '', wf: m.wf || '', gs: m.gs || '', drift: m.drift || '', abschwemmung: m.abschwemmung || '', bemerkung: m.bemerkung || '', hinweisMenge: m.hinweisMenge || '' };
        }) }));
      const ex = mode === 'ersetzen' && r.progs.find(x => norm(x.name) === norm(src.name));
      if (ex) { vbBeh(ex); Object.assign(ex, { beh, variante: src.variante || ex.variante || '', quelle: doc.quelle || '' }); }
      else r.progs.push({ id: uid(), name: src.name, kultur: vbGuessKultur(src.name), variante: src.variante || '', quelle: doc.quelle || '', extraHa: null, beh });
      n++;
    });
    Store.put('einstellungen', r, { silent: true });
    App.spray.vbY = ty; App.spray.tab = 'programme'; App.render();
    toast(`${n} Spritzprogramme importiert`);
    const miss = vbMissing(r);
    if (miss.length) setTimeout(() => vbProdAddDialog(miss), 50);
    return true;
  });
}
