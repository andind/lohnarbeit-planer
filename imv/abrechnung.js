/* IM-Verwaltung – Verwaltung › Abrechnung (Aufträge + Arbeitsgänge, verknüpfte Einträge, Detail, Summen), Zoom der Planung, Anzeigegrösse, Versionsanzeige
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Abrechnung: erledigte Aufträge (Planer) und Arbeitsgänge (MyJohnDeere) kombiniert =================
   Vorlage: Modul «Bericht». Ein Auftrag und ein Arbeitsgang werden zu einer Zeile verbunden, wenn Kunde, Datum (±2 Tage),
   Art der Arbeit und – falls vorhanden – Feld zusammenpassen. Manuell: verknüpfen / Verknüpfung lösen (am Auftrag gespeichert). */
const AB_CAT = a => { const t = norm(a); if (!t) return ''; if (isSprayName(a) || /spritz|pflanzensch|dünge|duenge|application/.test(t)) return 'application';
  if (/säen|saat|sä|seeding|pflanzen/.test(t)) return 'seeding'; if (/dresch|ernte|harvest|häcksel|roden/.test(t)) return 'harvest';
  if (/pflüg|pflug|grubb|egge|boden|mulch|fräs|walz|tillage|striegel|hack/.test(t)) return 'tillage'; return ''; };
const abKeyK = s => norm(s).replace(/[^a-z0-9äöü]/g, '');
const abDn = s => s ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5 : NaN;
const abDays = (a, b) => Math.abs(abDn(a) - abDn(b));
// Kunde des Planers zum Kundennamen aus MyJohnDeere
function abKundeMap() {
  const m = new Map(); Store.all('kunden').forEach(k => { [k.jdName, k.name].filter(Boolean).forEach(n => { const x = abKeyK(n); if (x && !m.has(x)) m.set(x, k); }); }); return m;
}
const abOrders = () => Store.all('auftraege').filter(a => { const s = statusOf(a); return s === 'erledigt' || s === 'verrechnet'; });
// Kombinierte Zeilen
function abRows() {
  const A = App.abr, jd = App.jdb.rows || [], orders = abOrders(), km = abKundeMap();
  const ver = Store.v + '|' + jd.length + '|' + (App.jdb.meta?.stand || '');
  if (A._ver === ver && A._rows) return A._rows;
  const jById = new Map(jd.map(r => [r.id, r])), usedJ = new Set(), pair = new Map();
  const al = (App.jdb.meta && App.jdb.meta.alias) || {}; // v138: Verknüpfung mit einem zusammengefassten Doppel zeigt auf den behaltenen Arbeitsgang
  // 0) v164: verknüpfte Einträge (mehrere Aufträge/Arbeitsgänge = ein Eintrag) – ihre Teile nehmen an keiner anderen Paarung teil
  const oById = new Map(orders.map(o => [o.id, o])), gO = new Set();
  const grp = abGroups().map(g => {
    const o = (g.o || []).filter(id => oById.has(id) && !gO.has(id));
    const j = [...new Set((g.j || []).map(id => jById.has(id) ? id : al[id]).filter(id => id && jById.has(id) && !usedJ.has(id)))];
    o.forEach(id => gO.add(id)); j.forEach(id => usedJ.add(id)); return { g, o, j };
  });
  // 1) manuelle Verknüpfungen
  orders.forEach(o => { if (gO.has(o.id)) return; const l = o.jdLink && (jById.has(o.jdLink) ? o.jdLink : al[o.jdLink]); if (l && jById.has(l) && !usedJ.has(l)) { pair.set(o.id, l); usedJ.add(l); } });
  // 2) automatisch: bestes Paar zuerst
  const cand = [];
  // Index: Kunde → Tag → Arbeitsgänge
  const jMap = new Map(); let minDn = Infinity;
  jd.forEach(r => { const k = km.get(abKeyK(r.kunde)), kk = k ? k.id : '?' + abKeyK(r.kunde), dn = abDn(r.d); if (dn < minDn) minDn = dn;
    if (!jMap.has(kk)) jMap.set(kk, new Map()); const m = jMap.get(kk); if (!m.has(dn)) m.set(dn, []); m.get(dn).push(r); r._fk = abKeyK(r.feld); });
  orders.forEach(o => {
    if (pair.has(o.id) || gO.has(o.id)) return;
    const d = o.erledigtAm || o.datum; if (!d) return;
    const dn = abDn(d), km2 = jMap.get(o.kunde); if (!km2 || dn < minDn - 2) return;
    const cat = AB_CAT(o.arbeit), feld = abKeyK(aFeld(o));
    [dn - 2, dn - 1, dn, dn + 1, dn + 2].flatMap(x => km2.get(x) || []).forEach(r => {
      if (usedJ.has(r.id) || (o.jdUnlink || []).includes(r.id)) return;
      const dd = Math.abs(abDn(r.d) - dn);
      const rc = r.type || ''; if (cat && rc && cat !== rc && !(cat === 'application' && rc === 'fertilizing')) return;
      let s = 3 - dd; if (cat && rc && (cat === rc || (cat === 'application' && rc === 'fertilizing'))) s += 2;
      const rf = r._fk; if (feld && rf && (feld === rf || feld.includes(rf) || rf.includes(feld))) s += 2;
      { const rh = r.ha ?? r.haM; if (o.flaeche && rh) { const q = Math.min(o.flaeche, rh) / Math.max(o.flaeche, rh); if (q > 0.8) s += 1; } }
      if (s >= 3) cand.push({ o: o.id, j: r.id, s: s + (r.ha != null ? 0.5 : 0) }); // bei Gleichstand den Arbeitsgang mit Bedeckungskarte nehmen (v138)
    });
  });
  cand.sort((x, y) => y.s - x.s).forEach(c => { if (pair.has(c.o) || usedJ.has(c.j)) return; pair.set(c.o, c.j); usedJ.add(c.j); });
  const rows = [];
  orders.forEach(o => { if (!gO.has(o.id)) rows.push(abRow(o, pair.has(o.id) ? jById.get(pair.get(o.id)) : null, km)); });
  jd.forEach(r => { if (!usedJ.has(r.id)) rows.push(abRow(null, r, km)); });
  grp.forEach(x => { if (x.o.length + x.j.length) rows.push(abRowGrp(x.g, x.o.map(id => oById.get(id)), x.j.map(id => jById.get(id)), km)); });
  A._ver = ver; A._rows = rows;
  return rows;
}
// Fläche in der Abrechnung (kein Vergleich mit Feldgrenzen):
// 1. effektive Fläche (Fertigmeldung), 2. Fläche aus dem Bericht (MyJohnDeere), 3. geplante Fläche aus dem Auftrag.
const GENAU_MARK = '<span class="genaum" title="genaue Fläche (bei der Fertigmeldung bestätigt)"> ✓</span>';
function abRow(o, j, km) {
  const k = o ? Store.get('kunden', o.kunde) : km.get(abKeyK(j.kunde)) || null;
  const m = o ? maschine(o.maschine) : null, haE = o ? (o.flaecheEff ?? null) : null, haG = o ? (o.flaeche ?? null) : null, haJ = j ? (j.haM ?? null) : null, haB = j ? (j.ha ?? null) : null;
  const genau = !!(o && o.flaecheGenau && haE != null);
  // Rang (v123): 1. effektiv genau (✓), 2. Bericht = bedeckt (B), 3. effektiv ohne «genau» (E), 4. Planung (P); Maschinenfläche (haJ) nur zur Information
  const haP = haE ?? haG, ha = genau ? haE : haB ?? haE ?? haG, haQ = ha == null ? '' : genau ? 'genau' : haB != null ? 'bed' : haE != null ? 'eff' : 'geplant';
  // Pflanzenschutzmittel (Stammdaten Spritzen): nur Name, keine Gesamtmenge
  const prodP = o ? prodList(o).map(p => `${p.name}${p.menge != null && !isPsm(p.name) ? ` ${fmtNum(p.menge)} ${p.einheit || prodUnit(p.name)}/ha` : ''}`).join(', ') : '';
  const haC = ha, gesP = o && haC ? prodList(o).filter(p => p.menge != null && !isPsm(p.name)).map(p => `${p.name} ${fmtNum(r2(p.menge * haC))} ${p.einheit || prodUnit(p.name)}`).join(', ') : '';
  const d = o ? (o.erledigtAm || o.datum) : j.d;
  const abJ = j ? jdbAbr(j.id) : null, abO = o && statusOf(o) === 'verrechnet';
  const abr = o ? abO : !!abJ, am = o ? (o.verrechnetAm || (abJ && abJ.am) || '') : (abJ ? abJ.am : '');
  return { fakt: (o && o.fakt) || (abJ && abJ.fakt) || null, korr: j ? j.korr || 0 : 0, kid: k ? k.id : '', id: o ? 'o:' + o.id : 'j:' + j.id, oid: o ? o.id : '', jid: j ? j.id : '', src: o && j ? 'beide' : o ? 'planer' : 'jd', d, start: j ? j.start : '', end: j ? j.end : '',
    dauer: j ? j.dauer : null, std: o ? (o.stundenEff ?? dauerOf(o) ?? null) : null, nr: o ? o.nr || '' : '',
    kunde: k ? k.name : (j ? j.kunde : ''), feld: (o && aFeld(o)) || (j ? j.feld : ''), arbeit: o ? o.arbeit || '' : j.arbeit, kultur: (o && o.kultur) || (j ? j.kultur : ''),
    haP, haE, haG, genau, haJ, haB, ha, haQ, quelle: j ? j.quelle : '', maschine: (m && m.name) || (j ? j.maschine : ''), fahrer: j ? j.fahrer : '',
    produkte: prodP || (j ? [jdbProdTxt(j), j.sorten].filter(Boolean).join(' · ') : ''), gesamt: o ? gesP : (j ? jdbGesTxt(j) : ''), notiz: o ? o.notiz || '' : '', abr, am, link: !!(o && o.jdLink) };
}
/* ---------- v164: Verknüpfte Einträge ----------
   Mehrere Aufträge aus dem Planer und/oder Arbeitsgänge aus MyJohnDeere = ein Eintrag (an einem anderen Tag ausgeführt, wegen Wetter unterbrochen und
   mit anderer Maschine fortgesetzt, mehrere Sorten gesät). Gespeichert in «einstellungen» abgrp-<id> { abgrp, o:[Auftrag-IDs], j:[Arbeitsgang-IDs] }.
   Flächen und Zeiten werden zusammengezählt; abgerechnet = alle Teile abgerechnet; Markieren und IM-Faktura gelten für alle Teile. */
const ABG = 'abgrp-';
const abGroups = () => Store.all('einstellungen').filter(x => x.abgrp);
const abOids = r => r.oids || (r.oid ? [r.oid] : []);
const abJids = r => r.jids || (r.jid ? [r.jid] : []);
const abSent = r => abOids(r).some(id => (Store.get('auftraege', id) || {}).fakt) || abJids(r).some(id => (jdbAbr(id) || {}).fakt);
function abRowGrp(g, oL, jL, km) {
  const dO = o => o.erledigtAm || o.datum || '';
  oL = oL.slice().sort((a, b) => dO(a).localeCompare(dO(b))); jL = jL.slice().sort((a, b) => (a.start || a.d || '').localeCompare(b.start || b.d || ''));
  const po = oL[0] || null, pj = jL.slice().sort((a, b) => (b.ha ?? b.haM ?? 0) - (a.ha ?? a.haM ?? 0))[0] || null;
  const b = abRow(po, pj, km), sub = [...oL.map(o => abRow(o, null, km)), ...jL.map(j => abRow(null, j, km))];
  const sum = (l, f) => { const v = l.map(f).filter(x => x != null && !isNaN(x)); return v.length ? r2(v.reduce((a, x) => a + +x, 0)) : null; };
  const uq = (l, sep = ', ') => [...new Set(l.flatMap(x => String(x || '').split(sep)).map(x => x.trim()).filter(Boolean))].join(sep);
  const haE = sum(oL, o => o.flaecheEff ?? null), haG = sum(oL, o => o.flaeche ?? null), haJ = sum(jL, j => j.haM ?? null), haB = sum(jL, j => j.ha ?? null);
  const genau = !!oL.length && oL.every(o => o.flaecheGenau && o.flaecheEff != null);
  const haP = haE ?? haG, ha = genau ? haE : haB ?? haE ?? haG, haQ = ha == null ? '' : genau ? 'genau' : haB != null ? 'bed' : haE != null ? 'eff' : 'geplant';
  const ds = sub.map(x => x.d).filter(Boolean).sort(), st = jL.map(j => j.start).filter(Boolean).sort(), en = jL.map(j => j.end).filter(Boolean).sort();
  return { ...b, id: 'g:' + g.id.slice(ABG.length), gid: g.id, oids: oL.map(o => o.id), jids: jL.map(j => j.id), n: sub.length, sub,
    src: oL.length && jL.length ? 'beide' : oL.length ? 'planer' : 'jd', d: ds[0] || b.d, dBis: ds[ds.length - 1] || '', start: st[0] || '', end: en[en.length - 1] || '',
    dauer: sum(jL, j => j.dauer ?? null), std: sum(oL, o => o.stundenEff ?? dauerOf(o) ?? null), nr: uq(oL.map(o => o.nr)),
    haP, haE, haG, genau, haJ, haB, ha, haQ, maschine: uq(sub.map(x => x.maschine)), fahrer: uq(sub.map(x => x.fahrer)),
    produkte: uq(sub.map(x => x.produkte), ' · '), gesamt: uq(sub.map(x => x.gesamt), ' · '), notiz: uq(sub.map(x => x.notiz), ' · '),
    abr: sub.every(x => x.abr), am: sub.map(x => x.am).filter(Boolean).sort().pop() || '', fakt: sub.map(x => x.fakt).find(Boolean) || null, korr: sub.some(x => x.korr) ? 1 : 0, link: true };
}
const abGrpLbl = x => `${abD(x.d)} · ${x.src === 'jd' ? 'JD' : 'Planer' + (x.nr ? ' ' + x.nr : '')}${x.src === 'beide' ? ' + JD' : ''} · ${x.arbeit || '–'} · ${x.feld || '–'}${x.maschine ? ' · ' + x.maschine : ''}${x.ha != null ? ' · ' + fmtNum(x.ha) + ' ha' : ''}${x.abr ? ' · abgerechnet' : ''}`;
// Einträge verknüpfen (Auswahlleiste oder «Weitere Einträge verknüpfen …» im Detail); gibt die ID des neuen Eintrags zurück
async function abGrpCreate(rows) {
  rows = [...new Map(rows.map(r => [r.id, r])).values()];
  if (rows.length < 2) { toast('Mindestens zwei Einträge wählen.'); return false; }
  const kk = r => r.kid || '?' + norm(r.kunde);
  if (new Set(rows.map(kk)).size > 1) { await meldung('Verknüpfen geht nur bei Einträgen desselben Kunden.\n\nGewählt: ' + [...new Set(rows.map(r => r.kunde || '–'))].join(', ') + '\n\nFalls MyJohnDeere einen Arbeitsgang dem falschen Kunden zugeordnet hat: zuerst im Eintrag «✎ Kunde / Feld / Kultur ändern».'); return false; }
  const o = [...new Set(rows.flatMap(abOids))], j = [...new Set(rows.flatMap(abJids))];
  const arbs = [...new Set(rows.map(r => AB_CAT(r.arbeit) || norm(r.arbeit)))], nAbr = rows.filter(r => r.abr).length;
  const L = rows.slice().sort((a, b) => (a.d || '').localeCompare(b.d || '')).flatMap(r => r.sub ? r.sub : [r]).map(x => '• ' + abGrpLbl(x));
  const sumHa = r2(rows.reduce((a, r) => a + (r.ha || 0), 0));
  const nT = o.length + j.length;
  if (!await frage(`${nT} Teile (${rows.length} Einträge) von «${rows[0].kunde || '–'}» zu einem Auftrag verknüpfen?\n\n${L.slice(0, 15).join('\n')}${L.length > 15 ? `\n… und ${L.length - 15} weitere` : ''}\n\nFlächen und Zeiten werden zusammengezählt (zusammen ca. ${fmtNum(sumHa)} ha).${arbs.length > 1 ? '\n\n⚠ Die Einträge haben verschiedene Arbeiten.' : ''}${nAbr && nAbr < rows.length ? '\n\n⚠ Ein Teil ist schon abgerechnet – der verknüpfte Eintrag gilt erst als abgerechnet, wenn alle Teile abgerechnet sind.' : ''}`, { ok: '🔗 Ja, verknüpfen' })) return false;
  const gs = [...new Set(rows.map(r => r.gid).filter(Boolean))], gid = gs[0] || ABG + uid();
  Store.putMany('einstellungen', [{ id: gid, abgrp: true, o, j, am: todayIso() }, ...gs.slice(1).map(id => ({ id, del: true }))]);
  toast(`🔗 ${nT} Teile zu einem Auftrag verknüpft – Datum der Zeile: ${abD(rows.map(r => r.d).filter(Boolean).sort()[0])}`);
  return 'g:' + gid.slice(ABG.length);
}
async function abGrpRemove(rid, m) {
  const r = abRows().find(x => x.id === rid); if (!r || !r.gid) return;
  const x = (r.sub || []).find(y => y.id === m), g = Store.get('einstellungen', r.gid); if (!x || !g) return;
  const rest = r.n - 1;
  if (!await frage(`Diesen Teil aus dem verknüpften Auftrag lösen?\n\n• ${abGrpLbl(x)}${rest < 2 ? '\n\nDanach bleibt nur noch ein Teil – die Verknüpfung wird ganz aufgelöst.' : ''}\n\nDer Teil erscheint danach wieder als eigener Eintrag.`, { ok: 'Ja, lösen', gefahr: false })) return;
  const o = (g.o || []).filter(id => !(x.oid && id === x.oid)), j = (g.j || []).filter(id => !(x.jid && id === x.jid));
  Store.putMany('einstellungen', [rest < 2 ? { id: g.id, del: true } : { ...g, o, j }]);
  toast(rest < 2 ? 'Verknüpfung aufgelöst' : 'Teil gelöst');
  if (rest < 2) Dlg.close(); else setTimeout(() => abDetail(rid), 0);
}
async function abGrpDissolve(rid) {
  const r = abRows().find(x => x.id === rid); if (!r || !r.gid) return;
  if (!await frage(`Verknüpfung auflösen?\n\n${(r.sub || []).map(x => '• ' + abGrpLbl(x)).join('\n')}\n\nAlle ${r.n} Teile erscheinen danach wieder als eigene Einträge (abgerechnet bleibt abgerechnet).`, { ok: 'Ja, auflösen', gefahr: false })) return;
  Store.putMany('einstellungen', [{ id: r.gid, del: true }]); Dlg.close(); toast('Verknüpfung aufgelöst');
}
function abGrpPick(id) {
  const r = abRows().find(x => x.id === id); if (!r) return;
  const kk = x => x.kid || '?' + norm(x.kunde), base = r.d || todayIso();
  const opts = abRows().filter(x => x.id !== id && kk(x) === kk(r) && abDays(x.d, r.d) <= 45)
    .sort((a, b) => (AB_CAT(b.arbeit) === AB_CAT(r.arbeit)) - (AB_CAT(a.arbeit) === AB_CAT(r.arbeit)) || abDays(a.d, base) - abDays(b.d, base)).slice(0, 80);
  if (!opts.length) { toast('Keine weiteren Einträge dieses Kunden im Umkreis von 45 Tagen.'); return; }
  Dlg.open('Weitere Einträge verknüpfen', `<p class="nr" style="margin-top:0"><b>${esc(r.kunde || '–')}</b> · ${esc(abGrpLbl(r))}</p>
    <p class="nr">Einträge wählen, die zum gleichen Auftrag gehören (z. B. an einem anderen Tag ausgeführt, unterbrochen und mit anderer Maschine fortgesetzt, mehrere Sorten). Flächen und Zeiten werden zusammengezählt.</p>
    <div class="rows">${opts.map(x => `<label class="rowi"><input type="checkbox" name="x" value="${esc(x.id)}"> ${x.gid ? '🔗 ' : ''}${esc(abGrpLbl(x))}</label>`).join('')}</div>`,
    saveFooter(''), async fd => {
      const ids = fd.getAll('x'); if (!ids.length) { toast('Einträge wählen'); return false; }
      const all = abRows(), nid = await abGrpCreate([r, ...ids.map(i => all.find(x => x.id === i)).filter(Boolean)]); if (!nid) return false;
      setTimeout(() => abDetail(nid), 0); return true;
    });
}
/* ---------- Filter (Mehrfachauswahl wie im Bericht) ---------- */
const AB_MS = { k: ['kunde', 'Kunde', 'Alle Kunden'], a: ['arbeit', 'Arbeit', 'Alle Arbeiten'], f: ['feld', 'Feld', 'Alle Felder'], m: ['maschine', 'Maschine', 'Alle Maschinen'], c: ['kultur', 'Kultur', 'Alle Kulturen'] };
const AB_SRC = { beide: 'Planer + JD', planer: 'nur Planer', jd: 'nur JD' };
function abFilter(A, skip = '') {
  const q = norm(A.q), ok = (key, val) => skip === key || !jdbArr(A[key]).length || jdbArr(A[key]).includes(val);
  return r => (!A.von || r.d >= A.von) && (!A.bis || r.d <= A.bis)
    && ok('k', r.kunde) && ok('a', r.arbeit) && ok('f', r.feld) && ok('c', r.kultur)
    && (skip === 'm' || !jdbArr(A.m).length || r.maschine.split(', ').some(x => jdbArr(A.m).includes(x)))
    && (!+A.minHa || r.ha == null || r.ha >= +A.minHa)
    && (!A.src || r.src === A.src)
    && (A.bed === 'alle' || r.src !== 'jd' || r.haB != null) // Arbeitsgänge aus dem Bericht ohne Bedeckung standardmässig ausgeblendet (v122)
    && (!A.ab || (A.ab === 'ja') === !!r.abr)
    && (!q || [r.nr, r.kunde, r.feld, r.arbeit, r.maschine, r.kultur, r.produkte, r.fahrer, r.notiz].join(' ').toLowerCase().includes(q));
}
const abList = () => { const A = App.abr; return abRows().filter(abFilter(A)).sort((a, b) => { const c = (a.d || '').localeCompare(b.d || '') || (a.start || '').localeCompare(b.start || ''); return A.sort === 'asc' ? c : -c; }); };
const abHaSum = l => r2(l.reduce((s, r) => s + (r.ha || 0), 0));
const AB_GRP = [['', 'keine'], ['kunde', 'Kunde'], ['arbeit', 'Arbeit'], ['maschine', 'Maschine'], ['feld', 'Feld'], ['kultur', 'Kultur'], ['src', 'Herkunft'], ['monat', 'Monat']];
const abGroupKey = (r, g) => g === 'monat' ? (r.d || '').slice(0, 7) : g === 'src' ? AB_SRC[r.src] : (r[g] || '');
/* ---------- Abgerechnet ---------- */
function abMark(rows, on) {
  const now = todayIso(), oc = [], ec = [];
  rows.forEach(r => {
    abOids(r).forEach(oid => { const o = Store.get('auftraege', oid); if (o) { const s = statusOf(o); if (on && s !== 'verrechnet') oc.push({ ...o, status: 'verrechnet', verrechnetAm: now }); if (!on && s === 'verrechnet') oc.push({ ...o, status: 'erledigt', verrechnetAm: '' }); } });
    abJids(r).forEach(jid => { const x = jdbAbr(jid); if (on && !x) ec.push({ id: JDB_ABR + jid, jdabr: true, am: now }); else if (!on && x) ec.push({ id: JDB_ABR + jid, del: true }); });
  });
  if (ec.length) Store.putMany('einstellungen', ec);
  if (oc.length) Store.putMany('auftraege', oc);
  if (!ec.length && !oc.length) App.render();
  return oc.length + ec.length;
}
async function abMarkSel(on) {
  const S = App.abrSel || new Set(), rows = abList().filter(r => S.has(r.id)); if (!rows.length) return;
  if (!await abrFrage(rows, on, ['Eintrag', 'Einträge', 'Aufträge werden «verrechnet».'])) return;
  const n = abMark(rows, on); S.clear(); App.render();
  toast(n ? `${rows.length} ${rows.length === 1 ? 'Eintrag' : 'Einträge'} ${on ? 'als abgerechnet markiert' : 'wieder offen'}` : `Bereits ${on ? 'abgerechnet' : 'offen'}`);
}
function abSelBar(list) {
  const S = App.abrSel || (App.abrSel = new Set()), ids = new Set(list.map(r => r.id)); [...S].forEach(id => { if (!ids.has(id)) S.delete(id); });
  if (!S.size) return `<p class="nr" style="margin:0 0 8px">Einträge links ankreuzen, um mehrere gleichzeitig als abgerechnet zu markieren (Aufträge werden «verrechnet»). Spalten: Kopf ziehen = verschieben, Rand ziehen = Breite.</p>`;
  // Zwischensumme der ausgewählten Einträge (v126): Fläche «ha Auftrag» wie in den Summen, dazu Aufteilung nach Herkunft ✓/B/E/P
  const sl = list.filter(r => S.has(r.id)), q = {}; sl.forEach(r => { if (r.ha != null) q[r.haQ] = r2((q[r.haQ] || 0) + r.ha); });
  const qTxt = [['genau', '✓'], ['bed', 'B'], ['eff', 'E'], ['geplant', 'P']].filter(([k]) => q[k]).map(([k, m]) => `${m} ${fmtNum(q[k])}`).join(' · ');
  return `<div class="panel alselbar"><b>${S.size} ausgewählt · ${fmtNum(abHaSum(sl))} ha</b>${qTxt ? ` <span class="nr">(${qTxt})</span>` : ''}
    <button type="button" class="btn mini primary" data-ab="mark" data-v="1">✓ Als abgerechnet markieren</button>
    <button type="button" class="btn mini" data-ab="mark" data-v="0">Wieder offen</button>
    <button type="button" class="btn mini" data-ab="fakt" title="Je Kunde eine Übergabe an IM-Faktura (erscheint dort in den Entwürfen), danach abgerechnet">📤 An IM-Faktura</button>
    ${S.size > 1 ? `<button type="button" class="btn mini" data-ab="grpSel" title="Die ausgewählten Einträge desselben Kunden zu einem Auftrag zusammenfassen (Flächen und Zeiten werden zusammengezählt)">🔗 Zu einem Auftrag verknüpfen</button>` : ''}
    ${S.size < list.length ? `<button type="button" class="btn mini" data-ab="selAllList">Alle ${list.length} auswählen</button>` : ''}
    <button type="button" class="btn mini" data-ab="selNone">Auswahl aufheben</button></div>`;
}
/* ---------- Spalten ---------- */
const abD = d => d ? fmtDate(d, { day: '2-digit', month: '2-digit', year: '2-digit' }) : '';
const AB_HAQ = { genau: '✓ effektive Fläche, als genau markiert', bed: 'B = Fläche aus dem Bericht (Bedeckungskarte ohne Überlappungen)', eff: 'E = effektive Fläche (nicht als genau markiert)', geplant: 'P = geplante Fläche aus dem Auftrag' };
const EFF_MARK = '<span class="genaum" title="effektive Fläche, als genau markiert"> ✓</span>', E_MARK = '<span class="effm" title="effektive Fläche (nicht als genau markiert)">E</span>', PLAN_MARK = '<span class="planm" title="geplante Fläche (Auftrag)">P</span>';
const AB_COLS = [
  { id: 'datum', l: 'Datum', w: 80, v: r => abD(r.d) + (r.dBis && r.dBis !== r.d ? ' – ' + abD(r.dBis) : ''), csv: r => r.d + (r.dBis && r.dBis !== r.d ? ' – ' + r.dBis : '') },
  { id: 'src', l: 'Herkunft', w: 104, v: r => AB_SRC[r.src], html: r => `<span class="absrc absrc-${r.src}" title="${r.src === 'beide' ? 'Auftrag und Arbeitsgang verbunden' + (r.link ? ' (von Hand)' : ' (automatisch)') : ''}">${r.src === 'beide' ? `Planer + JD${r.link && !r.gid ? ' 🔗' : ''}` : r.src === 'planer' ? 'Planer' : 'JD'}</span>${r.gid ? ` <span class="abgrpm" title="${r.n} verknüpfte Teile (${esc((r.sub || []).map(abGrpLbl).join(' | '))})">🔗${r.n}</span>` : ''}` },
  { id: 'nr', l: 'Nr.', w: 76, v: r => r.nr },
  { id: 'beginn', l: 'Beginn (JD)', w: 118, v: r => jdbDT(r.start) },
  { id: 'ende', l: 'Ende (JD)', w: 118, v: r => jdbDT(r.end) },
  { id: 'arbeit', l: 'Arbeit', w: 130, v: r => r.arbeit },
  { id: 'kunde', l: 'Kunde', w: 150, v: r => r.kunde, html: r => `${esc(r.kunde)}${r.korr ? ' <span class="korrm" title="Arbeitsgang von Hand korrigiert (Kunde, Feld oder Kultur) – gilt nur in der IM-Verwaltung">✎</span>' : ''}` },
  { id: 'feld', l: 'Feld', w: 130, v: r => r.feld, html: r => r.feld ? `<span class="fldlink" data-ab="grz" data-id="${esc(r.id)}" title="Vermessungen anzeigen">${esc(r.feld)}</span>` : '' },
  { id: 'haG', l: 'ha Planung', w: 88, n: 1, v: r => r.haG != null ? fmtNum(r.haG) : '', csv: r => r.haG ?? '' },
  { id: 'haE', l: 'ha effektiv', w: 80, n: 1, v: r => r.haE != null ? fmtNum(r.haE) : '', csv: r => r.haE ?? '' },
  { id: 'haB', l: 'ha Bericht', w: 80, n: 1, v: r => r.haB != null ? fmtNum(r.haB) : '', csv: r => r.haB ?? '',
    html: r => r.haB != null ? `<span title="Bericht: bedeckte Fläche aus der Bedeckungskarte, ohne Überlappungen">${fmtNum(r.haB)}</span>` : '' },
  { id: 'haJ', l: 'ha Maschine', w: 88, n: 1, v: r => r.haJ != null ? fmtNum(r.haJ) : '', csv: r => r.haJ ?? '',
    html: r => r.haJ == null ? '' : `<span class="nr" title="Fläche der Maschine – nur zur Information">${fmtNum(r.haJ)}</span>` },
  // Fläche Auftrag (v123): 1. effektiv genau (✓), 2. Bericht = bedeckt (B), 3. effektiv (E), 4. Planung (P) – nur hier markiert; diese Fläche zählt für alle Summen
  { id: 'ha', l: 'ha Auftrag', w: 84, n: 1, v: r => r.ha != null ? fmtNum(r.ha) + ({ genau: ' ✓', bed: ' B', eff: ' E', geplant: ' P' }[r.haQ] || '') : '', csv: r => r.ha ?? '',
    html: r => r.ha == null ? '' : `<b title="${AB_HAQ[r.haQ]}">${fmtNum(r.ha)}</b>${{ genau: EFF_MARK, bed: BED_MARK, eff: E_MARK, geplant: PLAN_MARK }[r.haQ] || ''}` },
  { id: 'std', l: 'Std. Auftrag', w: 82, n: 1, v: r => r.std != null ? fmtNum(r2(r.std)) : '', csv: r => r.std != null ? r2(r.std) : '' },
  { id: 'dauer', l: 'Dauer JD', w: 76, n: 1, v: r => r.dauer != null ? hrs(r2(r.dauer)) : '', csv: r => r.dauer != null ? r2(r.dauer) : '' },
  { id: 'maschine', l: 'Maschine', w: 140, v: r => r.maschine },
  { id: 'fahrer', l: 'Fahrer', w: 120, v: r => r.fahrer },
  { id: 'kultur', l: 'Kultur', w: 110, v: r => r.kultur },
  { id: 'produkte', l: 'Produkte / Sorte', w: 220, v: r => r.produkte },
  { id: 'gesamt', l: 'Gesamtmenge', w: 190, v: r => r.gesamt || '' },
  { id: 'notiz', l: 'Bemerkung', w: 160, v: r => r.notiz },
  { id: 'abr', l: 'Abgerechnet', w: 104, v: r => r.abr ? '✓ ' + (r.am ? abD(r.am) : '') + (r.fakt ? ' IM-F' : '') : '', html: r => r.abr ? `<span class="badge verrechnet">✓ ${r.am ? abD(r.am) : 'abgerechnet'}${faktMark(r.fakt)}</span>` : '<span class="nr">offen</span>' }
];
const AB_DEF = { order: ['datum', 'src', 'nr', 'arbeit', 'kunde', 'feld', 'haG', 'haE', 'haB', 'haJ', 'ha', 'std', 'dauer', 'maschine', 'kultur', 'produkte', 'gesamt', 'abr'], w: {} };
function abColCfg() {
  let c; try { c = JSON.parse(ls('lp_abrcols') || 'null'); } catch { c = null; }
  if (!c || !Array.isArray(c.order)) c = JSON.parse(JSON.stringify(AB_DEF));
  // bis v116: Spalten «ha», «ha Auftrag» (haP), «ha JD» → Planung, effektiv, JD, Auftrag (an derselben Stelle)
  if (!c.order.includes('haG') && !c.order.includes('haE')) {
    const k = c.order.findIndex(id => id === 'ha' || id === 'haP' || id === 'haJ');
    c.order = c.order.filter(id => id !== 'ha' && id !== 'haP' && id !== 'haJ');
    if (k >= 0) c.order.splice(k, 0, 'haG', 'haE', 'haJ', 'ha');
  }
  // v121: neue Spalte «ha bedeckt» einmal vor «ha JD» einblenden
  if (!(c.known || []).includes('haB') && !c.order.includes('haB')) { const i = c.order.indexOf('haJ'); c.order.splice(i < 0 ? c.order.length : i, 0, 'haB'); }
  c.known = AB_COLS.map(x => x.id);
  c.order = c.order.filter(id => AB_COLS.some(x => x.id === id)); c.w = c.w || {}; return c;
}
const abColSave = c => ls('lp_abrcols', JSON.stringify(c));
const abCols = () => { const c = abColCfg(); return c.order.map(id => AB_COLS.find(x => x.id === id)).map(x => ({ ...x, w: c.w[x.id] || x.w })); };
function abTable(list, { print, all } = {}) {
  const g = App.abr.grp, cols = abCols(), S = App.abrSel || new Set(), ck = !print;
  const allOn = ck && list.length && list.every(r => S.has(r.id));
  const colg = print ? '' : `<colgroup>${ck ? '<col style="width:36px">' : ''}${cols.map(c => `<col data-col="${c.id}" style="width:${c.w}px">`).join('')}</colgroup>`;
  const head = `<thead><tr>${ck ? `<th class="ck" data-stop><input type="checkbox" data-abin="selAll" ${allOn ? 'checked' : ''} title="Alle angezeigten auswählen"></th>` : ''}${cols.map(c => `<th class="${c.n ? 'n' : ''}" ${print ? '' : `draggable="true" data-col="${c.id}" title="Ziehen zum Verschieben"`}>${esc(c.l)}${print ? '' : `<span class="cres" data-col="${c.id}" title="Breite ändern"></span>`}</th>`).join('')}</tr></thead>`;
  const row = r => `<tr class="${print ? '' : 'click'}${r.abr ? ' jdab' : ''}${ck && S.has(r.id) ? ' alsel' : ''}" ${print ? '' : `data-ab="row" data-id="${esc(r.id)}"`}>${ck ? `<td class="ck" data-stop><input type="checkbox" data-abin="sel" value="${esc(r.id)}" ${S.has(r.id) ? 'checked' : ''}></td>` : ''}${cols.map(c => `<td class="${c.n ? 'n' : ''} c-${c.id}">${!print && c.html ? c.html(r) : esc(c.v(r))}</td>`).join('')}</tr>`;
  const TL = all || list, sum = k => r2(TL.reduce((s, r) => s + (r[k] || 0), 0));
  const tot = `<tfoot><tr class="tot jdbtot">${ck ? '<td></td>' : ''}${cols.map((c, i) => `<td class="${c.n ? 'n' : ''}">${c.id === 'haG' ? `<b>${fmtNum(sum('haG'))}</b>` : c.id === 'haE' ? `<b>${fmtNum(sum('haE'))}</b>` : c.id === 'haB' ? `<b>${fmtNum(sum('haB'))}</b>` : c.id === 'haJ' ? `<b>${fmtNum(sum('haJ'))}</b>` : c.id === 'ha' ? `<b>${fmtNum(abHaSum(TL))}</b>` : c.id === 'std' ? `<b>${fmtNum(sum('std'))}</b>` : c.id === 'dauer' ? `<b>${hrs(sum('dauer'))}</b>` : i === 0 ? `<b>Total ${TL.length}</b>` : ''}</td>`).join('')}</tr></tfoot>`;
  const tcls = `btab jdbtab abtab${print ? '' : ' jdbfix abfix'}`, tw = print ? '' : ` style="width:${(ck ? 36 : 0) + cols.reduce((s, c) => s + c.w, 0)}px"`;
  if (!g) return `<table class="${tcls}"${tw}>${colg}${head}<tbody>${list.map(row).join('')}</tbody>${tot}</table>`;
  const groups = groupBy(list.slice().sort((a, b) => String(abGroupKey(a, g)).localeCompare(String(abGroupKey(b, g)), 'de') * (g === 'monat' ? -1 : 1)), r => abGroupKey(r, g));
  return `<table class="${tcls}"${tw}>${colg}${head}${groups.map(([k, l]) => `<tbody class="pblk"><tr class="gk"><td colspan="${cols.length + (ck ? 1 : 0)}">${esc(jdbGroupLabel(k, g === 'monat' ? 'monat' : ''))} · ${l.length} ${l.length === 1 ? 'Eintrag' : 'Einträge'} · ${fmtNum(abHaSum(l))} ha</td></tr>${l.map(row).join('')}</tbody>`).join('')}${tot}</table>`;
}
function abColsAttach() {
  const t = $('.abfix'); if (!t) return;
  let dragId = null;
  $$('.abfix th[data-col]').forEach(th => {
    th.addEventListener('dragstart', e => { if (e.target.closest('.cres')) { e.preventDefault(); return; } dragId = th.dataset.col; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); th.classList.add('cdrag'); });
    th.addEventListener('dragend', () => th.classList.remove('cdrag'));
    th.addEventListener('dragover', e => { if (!dragId) return; e.preventDefault(); const r = th.getBoundingClientRect(); th.classList.toggle('cins-l', e.clientX < r.left + r.width / 2); th.classList.toggle('cins-r', e.clientX >= r.left + r.width / 2); });
    th.addEventListener('dragleave', () => th.classList.remove('cins-l', 'cins-r'));
    th.addEventListener('drop', e => {
      e.preventDefault(); const after = th.classList.contains('cins-r'); th.classList.remove('cins-l', 'cins-r');
      if (!dragId || dragId === th.dataset.col) return;
      const c = abColCfg(); c.order = c.order.filter(x => x !== dragId); const i = c.order.indexOf(th.dataset.col); c.order.splice(after ? i + 1 : i, 0, dragId); dragId = null; abColSave(c); App.render();
    });
  });
  $$('.abfix .cres').forEach(h => h.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const id = h.dataset.col, col = t.querySelector(`col[data-col="${id}"]`), x0 = e.clientX, k = colZ(t), w0 = parseFloat(col.style.width) || col.getBoundingClientRect().width / k, tw0 = parseFloat(t.style.width) || t.getBoundingClientRect().width / k;
    h.setPointerCapture(e.pointerId); document.body.classList.add('cresizing');
    const mv = ev => { const w = Math.max(40, Math.round(w0 + (ev.clientX - x0) / k)); col.style.width = w + 'px'; t.style.width = (tw0 + w - w0) + 'px'; };
    const up = ev => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); document.body.classList.remove('cresizing'); const c = abColCfg(); c.w[id] = Math.max(40, Math.round(w0 + (ev.clientX - x0) / k)); abColSave(c); App.noClickUntil = Date.now() + 300; };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  }));
}
function abColsDialog() {
  const c = abColCfg(), order = [...c.order, ...AB_COLS.map(x => x.id).filter(id => !c.order.includes(id))];
  const rowH = id => { const col = AB_COLS.find(x => x.id === id); return `<div class="rowi jcol" data-id="${id}"><label class="tog" style="flex:1"><input type="checkbox" name="on" value="${id}" ${c.order.includes(id) ? 'checked' : ''}> ${esc(col.l)}</label>
    <span class="updown"><button type="button" class="x" data-ab="colMv" data-id="${id}" data-d="-1" aria-label="Nach oben">▲</button><button type="button" class="x" data-ab="colMv" data-id="${id}" data-d="1" aria-label="Nach unten">▼</button></span></div>`; };
  Dlg.open('Spalten', `<p class="nr" style="margin-top:0">Haken = Spalte anzeigen. Reihenfolge mit ▲ ▼ – am PC auch direkt in der Tabelle: Spaltenkopf ziehen = verschieben, rechten Rand ziehen = Breite.</p>
    <div class="rows" id="abcols">${order.map(rowH).join('')}</div>
    <div class="btns" style="margin-top:10px"><button type="button" class="btn" data-ab="colReset">Standard wiederherstellen</button></div>`,
    saveFooter(''), fd => {
      const on = new Set(fd.getAll('on')), ids = $$('#abcols .jcol').map(x => x.dataset.id).filter(id => on.has(id));
      if (!ids.length) { toast('Mindestens eine Spalte anzeigen'); return false; }
      const n = abColCfg(); n.order = ids; abColSave(n); App.render(); return true;
    });
}
/* ---------- Summen, Druck, CSV ---------- */
const abSummary = list => groupBy(list, r => r.arbeit || '–').sort((a, b) => b[1].length - a[1].length).map(([a, l]) => `<span class="chip">${esc(a)}: ${l.length} · ${fmtNum(abHaSum(l))} ha</span>`).join('');
function abSummen(list, { print } = {}) {
  const arbeiten = [...new Set(list.map(r => r.arbeit || '–'))].sort((a, b) => a.localeCompare(b, 'de'));
  const kunden = groupBy(list.slice().sort((a, b) => (a.kunde || '').localeCompare(b.kunde || '', 'de')), r => r.kunde || '–');
  const cell = l => l.length ? `${fmtNum(abHaSum(l))}<small> · ${l.length}</small>` : '';
  return `<table class="btab jdbsum"><thead><tr><th>Kunde</th>${arbeiten.map(a => `<th class="n">${esc(a)}</th>`).join('')}<th class="n">Total ha</th></tr></thead>
    <tbody>${kunden.map(([k, l]) => `<tr><td>${esc(k)}</td>${arbeiten.map(a => `<td class="n">${cell(l.filter(r => (r.arbeit || '–') === a))}</td>`).join('')}<td class="n"><b>${fmtNum(abHaSum(l))}</b></td></tr>`).join('')}</tbody>
    <tfoot><tr class="tot"><td><b>Total</b></td>${arbeiten.map(a => `<td class="n"><b>${fmtNum(abHaSum(list.filter(r => (r.arbeit || '–') === a)))}</b></td>`).join('')}<td class="n"><b>${fmtNum(abHaSum(list))}</b></td></tr></tfoot></table>
    ${print ? '' : '<p class="nr" style="margin:6px 0 0">Fläche in ha (Auftrag, sonst JD) · Anzahl Einträge</p>'}`;
}
const abRange = () => { const A = App.abr, d = x => fmtDate(x, { day: '2-digit', month: '2-digit', year: 'numeric' }); return A.von || A.bis ? `${A.von ? d(A.von) : '…'} – ${A.bis ? d(A.bis) : '…'}` : ''; };
function abSummenPrint() {
  const list = abList(), title = `Summen pro Kunde und Arbeit ${abRange()}`;
  printHtml(title, `<div class="bill jdbprint">${LETTERHEAD}<div class="bill-h"><div><b>Abrechnung · Summen</b><br><span class="nr">Fläche in ha · Anzahl Einträge</span></div><div class="r">${esc(title)}<br>${list.length} Einträge · ${fmtNum(abHaSum(list))} ha</div></div>${abSummen(list, { print: true })}</div>`, { noTitle: true });
}
function abPrint() {
  const A = App.abr, list = abList(), title = `Abrechnung ${abRange()}`;
  const filt = [A.ab && (A.ab === 'ja' ? 'nur abgerechnete' : 'nur offene'), A.src && AB_SRC[A.src], +A.minHa && `ohne Flächen unter ${fmtNum(+A.minHa)} ha`, A.bed !== 'alle' && 'ohne Bericht-Einträge ohne Bedeckung', ...Object.entries(AB_MS).map(([k, [, l]]) => jdbArr(A[k]).length ? `${l}: ${jdbArr(A[k]).join(', ')}` : '')].filter(Boolean).join(' · ');
  printHtml(title, `<div class="bill jdbprint">${LETTERHEAD}<div class="bill-h"><div><b>${esc(jdbArr(A.k).length === 1 ? A.k[0] : 'Abrechnung')}</b>${filt ? `<br><span class="nr">${esc(filt)}</span>` : ''}</div><div class="r">${esc(title)}<br>${list.length} Einträge · ${fmtNum(abHaSum(list))} ha</div></div>
    ${abTable(list, { print: true })}</div>`, { noTitle: true });
}
function abCsv() {
  const rows = [['Datum', 'Herkunft', 'Auftrag-Nr', 'Beginn (JD)', 'Ende (JD)', 'Arbeit', 'Kunde', 'Feld', 'Fläche Planung ha', 'Fläche effektiv ha', 'Fläche effektiv genau', 'Fläche Bericht (bedeckt) ha', 'Fläche Maschine ha', 'Fläche Auftrag ha', 'Fläche Auftrag Herkunft', 'Stunden Auftrag', 'Dauer JD h', 'Maschine', 'Fahrer', 'Kultur', 'Produkte', 'Gesamtmenge', 'Bemerkung', 'Abgerechnet', 'Abgerechnet am', 'Auftrag-ID', 'JD-ID']];
  abList().forEach(r => rows.push([r.d, AB_SRC[r.src], r.nr, jdbDT(r.start), jdbDT(r.end), r.arbeit, r.kunde, r.feld, r.haG ?? '', r.haE ?? '', r.genau ? 'ja' : '', r.haB ?? '', r.haJ ?? '', r.ha ?? '', { genau: 'effektiv genau (✓)', bed: 'Bericht bedeckt (B)', eff: 'effektiv (E)', geplant: 'Planung (P)' }[r.haQ] || '', r.std != null ? r2(r.std) : '', r.dauer != null ? r2(r.dauer) : '', r.maschine, r.fahrer, r.kultur, r.produkte, r.gesamt, r.notiz, r.abr ? 'ja' : 'nein', r.am || '', r.oid, r.jid]));
  const A = App.abr;
  download(`Abrechnung_${A.von || 'alle'}_${A.bis || ''}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
/* ---------- Detail: Auftrag und Arbeitsgang nebeneinander, verknüpfen / lösen ---------- */
function abDetail(id) {
  const r = abRows().find(x => x.id === id) || abRows().find(x => abOids(x).some(y => 'o:' + y === id) || abJids(x).some(y => 'j:' + y === id)); if (!r) return;
  const o = r.oid ? Store.get('auftraege', r.oid) : null, j = r.jid ? (App.jdb.rows || []).find(x => x.id === r.jid) : null;
  const kv = (k, v) => v || v === 0 ? `<tr><td class="nr">${esc(k)}</td><td>${esc(v)}</td></tr>` : '';
  const dt = s => s ? new Date(s).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const left = o ? `<table class="btab kv">${kv('Auftrag', o.nr)}${kv('Status', STATUS[statusOf(o)])}${kv('Erledigt am', o.erledigtAm ? abD(o.erledigtAm) : '')}${kv('Kunde', kundeName(o.kunde))}${kv('Feld', aFeld(o))}${kv('Arbeit', o.arbeit)}${kv('Kultur', o.kultur)}
      ${kv('Fläche', (o.flaecheEff ?? o.flaeche) != null ? fmtNum(o.flaecheEff ?? o.flaeche) + ' ha' + (o.flaecheEff != null ? ' (effektiv)' : '') : '')}${kv('Stunden', (o.stundenEff ?? dauerOf(o)) != null ? hrs(r2(o.stundenEff ?? dauerOf(o))) + (o.stundenEff != null ? ' (effektiv)' : '') : '')}${kv('Maschine', maschine(o.maschine)?.name)}
      ${kv('Mittel', r.produkte && r.src !== 'jd' && o ? prodList(o).map(p => `${p.name} ${p.menge != null ? fmtNum(p.menge) + ' ' + (p.einheit || prodUnit(p.name)) + '/ha' : ''}`).join(', ') : '')}${kv('Bemerkung', o.notiz)}</table>
      <div class="btns" style="margin-top:8px"><button type="button" class="btn small" data-ab="openOrder" data-id="${o.id}">Auftrag öffnen</button></div>`
    : `<p class="nr">Kein Auftrag im Planer verbunden.</p>${j && !r.gid ? `<div class="btns"><button type="button" class="btn small" data-ab="linkPick" data-id="${esc(r.id)}">Mit Auftrag verknüpfen…</button></div>` : ''}`;
  const right = j ? `<table class="btab kv">${kv('Arbeit', j.arbeit)}${kv('Kunde (JD)', j.kunde)}${kv('Feld', j.feld)}${kv('Fläche bedeckt', j.ha != null ? fmtNum(j.ha) + ' ha (Bedeckungskarte)' : 'keine Bedeckungskarte')}${kv('Fläche Maschine', j.haM != null ? fmtNum(j.haM) + ' ha (nur zur Information)' : '')}${kv('Beginn', dt(j.start))}${kv('Ende', dt(j.end))}${kv('Dauer', j.dauer != null ? hrs(r2(j.dauer)) : '')}
      ${kv('Maschine', j.maschine)}${kv('Fahrer', j.fahrer)}${kv('Kultur', j.kultur)}${kv('Produkte', jdbProdTxt(j))}${kv('Sorten', j.sorten)}${kv('Gesamtmenge', jdbGesTxt(j))}</table>
      ${j.korr ? '<p class="korrhint">✎ Von Hand korrigiert (gilt nur in der IM-Verwaltung).</p>' : ''}<div class="btns" style="margin-top:8px"><button type="button" class="btn small" data-ab="jdDetail" data-id="${esc(j.id)}">Alle Messwerte</button><button type="button" class="btn small" data-ab="jdKorr" data-id="${esc(j.id)}" title="Kunde, Feld oder Kultur ändern, wenn MyJohnDeere den Arbeitsgang falsch zugeordnet hat">✎ Kunde / Feld / Kultur ändern</button></div>`
    : `<p class="nr">Kein Arbeitsgang aus MyJohnDeere verbunden.</p>${o && !r.gid ? `<div class="btns"><button type="button" class="btn small" data-ab="linkPick" data-id="${esc(r.id)}">Mit Arbeitsgang verknüpfen…</button></div>` : ''}`;
  const fe = abFeld(o, j);
  const feLbl = fe ? fe.name : ((j && j.feld) || (o && aFeld(o)) || '');
  // v146: Karte neben den Angaben, darunter die Erfassung für IM-Faktura
  // v164: verknüpfte Teile – oben die Liste, darunter Auftrag und grösster Arbeitsgang
  const grpHtml = r.gid ? `<div class="abgrpbox"><h4 style="margin-top:0">🔗 Verknüpfter Auftrag – ${r.n} Teile · zusammen ${r.ha != null ? fmtNum(r.ha) + ' ha' : '–'}${r.dauer != null ? ' · ' + hrs(r2(r.dauer)) : ''}</h4>
      <table class="btab"><tbody>${(r.sub || []).map(x => `<tr><td>${esc(abD(x.d))}</td><td>${x.src === 'jd' ? 'JD' : 'Planer' + (x.nr ? ' ' + esc(x.nr) : '')}</td><td>${esc(x.arbeit || '')}</td><td>${esc(x.feld || '')}</td><td>${esc(x.maschine || '')}</td><td>${esc(x.produkte || '')}</td><td class="num">${x.ha != null ? fmtNum(x.ha) + ' ha' : ''}</td><td>${x.abr ? '<span class="badge verrechnet">✓</span>' : '<span class="nr">offen</span>'}</td>
        <td><button type="button" class="btn mini" data-ab="grpRm" data-id="${esc(r.id)}" data-m="${esc(x.id)}" title="Diesen Teil aus der Verknüpfung lösen">✕ lösen</button></td></tr>`).join('')}</tbody></table>
      <div class="btns" style="margin-top:6px"><button type="button" class="btn small" data-ab="grpPick" data-id="${esc(r.id)}">🔗 Weitere Einträge verknüpfen …</button><button type="button" class="btn small" data-ab="grpOff" data-id="${esc(r.id)}">Verknüpfung auflösen</button></div>
      <p class="nr" style="margin:6px 0 0">Unten: ${o ? 'erster Auftrag' : 'kein Auftrag'} und ${j ? 'Arbeitsgang mit der grössten Fläche' : 'kein Arbeitsgang'}.</p></div>`
    : `<div class="btns" style="margin:0 0 8px"><button type="button" class="btn small" data-ab="grpPick" data-id="${esc(r.id)}" title="Weitere Aufträge oder Arbeitsgänge desselben Kunden zu diesem Auftrag zusammenfassen – z. B. an einem anderen Tag ausgeführt, unterbrochen und mit anderer Maschine fortgesetzt, mehrere Sorten">🔗 Weitere Einträge verknüpfen …</button></div>`;
  const body = `${grpHtml}<div class="abdet2"><div class="abdl"><h4>Auftrag (Planer)</h4>${left}<h4 style="margin-top:14px">Arbeitsgang (MyJohnDeere)</h4>${right}
      ${o && j && !r.gid ? `<p class="nr" style="margin-top:10px">${o.jdLink ? 'Von Hand verknüpft.' : 'Automatisch verbunden (Kunde, Datum, Arbeit, Feld).'} <a href="#" data-ab="unlink" data-id="${esc(r.id)}">Verknüpfung lösen</a></p>` : ''}</div>
    <div class="abdr">${(j && j.grzB) || (fe && fe.jdId) ? `<h4>${j && j.grzB ? 'Virtuelle Feldgrenze (aus der Bedeckungskarte)' : 'Karte des Feldes'}</h4><div class="bedgrz" data-id="${esc(j ? j.id : '')}" data-fid="${esc((fe || {}).id || '')}"><span class="nr">wird geladen …</span></div>` : ''}
      <h4 style="margin:14px 0 6px">Vermessungen des Feldes${feLbl ? ` «${esc(feLbl)}»` : ''}</h4>${grenzenHtml(fe)}</div></div>
    <h4 style="margin:16px 0 6px">Für IM-Faktura</h4><div class="fkdet"><span class="nr">wird geladen …</span></div>`;
  setTimeout(() => { const b = $('#dlg .bedgrz'); if (b) bedGrzFill(b); const f = $('#dlg .fkdet'); if (f) fkDetailFill(f, r); }, 0);
  Dlg.open('Abrechnung – Eintrag', body, `${r.abr ? `<span class="badge verrechnet">✓ abgerechnet${r.am ? ' ' + abD(r.am) : ''}</span><button type="button" class="btn" data-ab="markOne" data-id="${esc(r.id)}" data-v="0">Wieder offen</button>` : `<button type="button" class="btn primary" data-ab="markOne" data-id="${esc(r.id)}" data-v="1">✓ Als abgerechnet markieren</button>${FAKT_BTN(r.id, true)}`}<span class="spacer"></span><button type="button" class="btn" data-act="close">Schliessen</button>`, () => true);
  Dlg.el.classList.add('dlgwide');
}
function abLinkPick(id) {
  const r = abRows().find(x => x.id === id); if (!r) return;
  const base = r.d || todayIso();
  let opts;
  if (r.oid) { // Arbeitsgänge ohne Auftrag in der Nähe
    const o = Store.get('auftraege', r.oid);
    opts = abRows().filter(x => x.src === 'jd' && abDays(x.d, base) <= 14).sort((a, b) => (b.kunde === r.kunde) - (a.kunde === r.kunde) || abDays(a.d, base) - abDays(b.d, base)).slice(0, 60)
      .map(x => ({ v: x.jid, t: `${abD(x.d)} · ${x.kunde} · ${x.feld || '–'} · ${x.arbeit}${x.haJ != null ? ` · ${fmtNum(x.haJ)} ha` : ''}` }));
    if (!o) return;
  } else {
    opts = abRows().filter(x => x.src === 'planer' && abDays(x.d, base) <= 14).sort((a, b) => (b.kunde === r.kunde) - (a.kunde === r.kunde) || abDays(a.d, base) - abDays(b.d, base)).slice(0, 60)
      .map(x => ({ v: x.oid, t: `${abD(x.d)} · ${x.nr} · ${x.kunde} · ${x.feld || '–'} · ${x.arbeit}${x.haP != null ? ` · ${fmtNum(x.haP)} ha` : ''}` }));
  }
  if (!opts.length) { toast('Keine passenden, noch nicht verbundenen Einträge im Umkreis von 14 Tagen.'); return; }
  Dlg.open(r.oid ? 'Mit Arbeitsgang verknüpfen' : 'Mit Auftrag verknüpfen', `<p class="nr" style="margin-top:0">${esc(abD(r.d))} · ${esc(r.kunde)} · ${esc(r.feld || '–')} · ${esc(r.arbeit)}</p>
    <div class="rows">${opts.map(x => `<label class="rowi"><input type="radio" name="x" value="${esc(x.v)}"> ${esc(x.t)}</label>`).join('')}</div>`,
    saveFooter(''), fd => {
      const x = fd.get('x'); if (!x) { toast('Eintrag wählen'); return false; }
      const oid = r.oid || x, jid = r.oid ? x : r.jid, o = Store.get('auftraege', oid); if (!o) return false;
      Store.putMany('auftraege', [{ ...o, jdLink: jid, jdUnlink: (o.jdUnlink || []).filter(y => y !== jid) }]);
      toast('Verknüpft'); setTimeout(() => abDetail('o:' + oid), 0); return true;
    });
}
function abUnlink(id) {
  const r = abRows().find(x => x.id === id); if (!r || !r.oid || !r.jid) return;
  const o = Store.get('auftraege', r.oid); if (!o) return;
  Store.putMany('auftraege', [{ ...o, jdLink: '', jdUnlink: [...new Set([...(o.jdUnlink || []), r.jid])] }]);
  Dlg.close(); toast('Verknüpfung gelöst');
}
/* ---------- Ansicht ---------- */
function abView() {
  return {
    toolbar() {
      return `<h1>Abrechnung</h1>${verwNav('abrechnung')}
        <button class="btn" data-ab="load" title="Arbeitsgänge aus MyJohnDeere neu laden">⟳ JD-Daten neu laden</button>`;
    },
    content() {
      const A = App.abr, J = App.jdb;
      if (!J.bg) { J.bg = true; if (!J.rows) jdbFromCache(); setTimeout(() => jdbLoad(true), 0); }
      if (A.von == null) { A.von = `${new Date().getFullYear()}-01-01`; A.bis = todayIso(); }
      const all = abRows(), list = abList(), uniq = (k, skip) => [...new Set(all.filter(abFilter(A, skip)).flatMap(r => k === 'maschine' ? r.maschine.split(', ') : [r[k]]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
      const sel = k => { const [f, label, allTxt] = AB_MS[k], cur = jdbArr(A[k]), vals = [...new Set([...cur, ...uniq(f, k)])].sort((a, b) => a.localeCompare(b, 'de'));
        const txt = !cur.length ? allTxt : cur.length === 1 ? cur[0] : `${cur.length} ausgewählt`, open = A.open === k, mq = norm(A.msq || '');
        return `<div class="fld msel ${open ? 'open' : ''}"><span>${label}</span><button type="button" class="input msel-btn ${cur.length ? 'on' : ''}" data-ab="ms" data-k="${k}" title="${esc(cur.join(', '))}">${esc(txt)}</button>
          ${open ? `<div class="msel-pop">
            <input class="input" type="search" placeholder="Suchen…" data-abin="msq" value="${esc(A.msq || '')}">
            <div class="msel-list">${vals.map(v => `<label class="msel-i" ${mq && !norm(v).includes(mq) ? 'hidden' : ''}><input type="checkbox" data-abin="msc" data-k="${k}" value="${esc(v)}" ${cur.includes(v) ? 'checked' : ''}> ${esc(v)}</label>`).join('') || '<span class="nr">Keine Werte</span>'}</div>
            <div class="msel-f"><button type="button" class="btn mini" data-ab="msAll" data-k="${k}">Alle sichtbaren</button><button type="button" class="btn mini" data-ab="msNone" data-k="${k}">Keine</button><button type="button" class="btn mini primary" data-ab="msClose">Fertig</button></div>
          </div>` : ''}</div>`; };
      const shown = list.slice(0, A.limit || 300), cnt = { beide: 0, planer: 0, jd: 0 }; all.forEach(r => cnt[r.src]++);
      const inner = `<p class="nr" style="margin-top:0">Kombiniert: erledigte und verrechnete Aufträge aus dem Planer und Arbeitsgänge aus MyJohnDeere · ${cnt.beide} verbunden, ${cnt.planer} nur Planer, ${cnt.jd} nur JD${J.rows ? '' : ' · <span style="color:var(--warn)">noch keine JD-Daten geladen</span>'}${J.meta && J.meta.stand ? ` · JD-Stand ${esc(new Date(J.meta.stand).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }))}` : ''} · <a href="#" data-ab="load">${J.loading ? 'lädt…' : 'JD neu laden'}</a></p>
        <div class="panel jfilter"><div class="jfgrid">
          <label class="fld"><span>Von</span><input class="input" type="date" data-abin="f" data-k="von" value="${esc(A.von)}"></label>
          <label class="fld"><span>Bis</span><input class="input" type="date" data-abin="f" data-k="bis" value="${esc(A.bis)}"></label>
          ${sel('k')}${sel('a')}${sel('f')}${sel('m')}${sel('c')}
          <label class="fld"><span>Herkunft</span><select class="input" data-plain data-abin="f" data-k="src"><option value="">Alle</option>${Object.entries(AB_SRC).map(([v, l]) => `<option value="${v}" ${A.src === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="fld"><span>Bericht ohne Bedeckung</span><select class="input" data-plain data-abin="bed"><option value="">ausblenden</option><option value="alle" ${A.bed === 'alle' ? 'selected' : ''}>anzeigen</option></select></label>
          <label class="fld"><span>Kleinstflächen</span><select class="input" data-plain data-abin="min">${[['', 'Alle anzeigen'], ['0.05', 'unter 0.05 ha ausblenden'], ['0.1', 'unter 0.1 ha ausblenden'], ['0.2', 'unter 0.2 ha ausblenden'], ['0.5', 'unter 0.5 ha ausblenden'], ['1', 'unter 1 ha ausblenden']].map(([v, l]) => `<option value="${v}" ${String(A.minHa || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="fld"><span>Abrechnung</span><select class="input" data-plain data-abin="f" data-k="ab"><option value="">Alle</option><option value="nein" ${A.ab === 'nein' ? 'selected' : ''}>Nur offene</option><option value="ja" ${A.ab === 'ja' ? 'selected' : ''}>Nur abgerechnete</option></select></label>
          <label class="fld"><span>Gruppieren nach</span><select class="input" data-plain data-abin="f" data-k="grp">${AB_GRP.map(([v, l]) => `<option value="${v}" ${A.grp === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="fld"><span>Sortierung</span><select class="input" data-plain data-abin="f" data-k="sort"><option value="desc">Neueste zuerst</option><option value="asc" ${A.sort === 'asc' ? 'selected' : ''}>Älteste zuerst</option></select></label>
        </div>
        <div class="btns"><span class="seg mini">${[['woche', 'Diese Woche'], ['30', '30 Tage'], ['jahr', 'Dieses Jahr'], ['vorjahr', 'Vorjahr'], ['alle', 'Alles']].map(([v, l]) => `<button type="button" data-ab="preset" data-v="${v}">${l}</button>`).join('')}</span>
          <input class="input search" type="search" placeholder="Suchen: Nr., Produkt, Fahrer, Bemerkung…" value="${esc(A.q || '')}" data-abin="q" style="max-width:260px">
          <button class="btn" data-ab="reset">Filter zurücksetzen</button></div></div>
        <p><b>${list.length} Einträge · ${fmtNum(abHaSum(list))} ha</b>${list.length ? ` <span class="nr">· ${list.filter(r => r.abr).length} abgerechnet, ${list.filter(r => !r.abr).length} offen</span>` : ''}</p>
        <div class="chips static" style="margin-bottom:10px">${abSummary(list)}</div>
        ${list.length ? `<details class="panel jdbsumbox" ${A.sumOpen ? 'open' : ''}><summary data-ab="sumToggle">Summen pro Kunde und Arbeit</summary><div class="tscroll dscroll" style="margin-top:8px">${A.sumOpen ? abSummen(list) : ''}</div>${A.sumOpen ? '<div class="btns" style="margin-top:8px"><button class="btn" data-ab="sumPrint">Summen drucken / PDF</button></div>' : ''}</details>` : ''}
        ${list.length ? `<div class="btns" style="margin-bottom:10px"><button class="btn primary" data-ab="print">Drucken / PDF</button><button class="btn" data-ab="csv">Excel (CSV)</button><button class="btn" data-ab="cols">Spalten…</button></div>
        ${abSelBar(list)}
        <div class="panel tscroll dscroll dfit">${abTable(shown, { all: list })}</div>
        ${list.length > shown.length ? `<div class="btns" style="margin-top:10px"><button class="btn" data-ab="more">Weitere ${Math.min(300, list.length - shown.length)} anzeigen</button></div>` : ''}` : '<div class="empty">Keine Einträge für diese Auswahl.</div>'}`;
      if (!A.fs) return inner;
      return `<div class="fsview jdbfs"><div class="fsbar"><b class="lbl jdbfs-t">Abrechnung</b>
          <span class="nr">${list.length} Einträge · ${fmtNum(abHaSum(list))} ha</span>
          <button class="btn small" data-ab="fsFilter">${A.fsNoFilter ? 'Filter zeigen' : 'Filter ausblenden'}</button>
          <button class="btn small" data-ab="print">Drucken / PDF</button><button class="btn small" data-ab="csv">Excel (CSV)</button><button class="btn small" data-ab="cols">Spalten…</button>
          <button class="btn small fsclose" data-ab="fs" aria-label="Vollbild schliessen" title="Vollbild schliessen (Esc)">✕</button></div>
        <div class="jdbfs-body ${A.fsNoFilter ? 'nofilter' : ''}">${inner}</div></div>`;
    },
    after() { abColsAttach(); }
  };
}
function abPreset(v) {
  const A = App.abr, t = new Date(), y = t.getFullYear();
  if (v === 'jahr') { A.von = `${y}-01-01`; A.bis = todayIso(); }
  else if (v === 'vorjahr') { A.von = `${y - 1}-01-01`; A.bis = `${y - 1}-12-31`; }
  else if (v === '30') { A.von = isoDate(addDays(t, -30)); A.bis = todayIso(); }
  else if (v === 'woche') { A.von = isoDate(addDays(t, -((t.getDay() + 6) % 7))); A.bis = todayIso(); }
  else if (v === 'alle') { A.von = ''; A.bis = ''; }
  A.limit = 300; App.render();
}
/* ---------- Ereignisse ---------- */
document.addEventListener('click', e => {
  const A = App.abr; if (!A) return;
  if (A.open && !e.target.closest('.msel') && App.view === 'abrechnung') { A.open = null; App.render(); return; }
  const t = e.target.closest('[data-ab]'); if (!t || e.target.closest('[data-stop]')) return;
  if (App.noClickUntil && Date.now() < App.noClickUntil) return;
  const a = t.dataset.ab, id = t.dataset.id;
  if (t.tagName === 'A' || t.tagName === 'SUMMARY') e.preventDefault();
  const S = App.abrSel || (App.abrSel = new Set());
  switch (a) {
    case 'row': abDetail(id); break;
    case 'grz': { const r = abRows().find(x => x.id === id); if (!r) break; const o = r.oid ? Store.get('auftraege', r.oid) : null, j = r.jid ? (App.jdb.rows || []).find(x => x.id === r.jid) : null;
      grenzenDialog(abFeld(o, j), r.feld, r.kunde); break; }
    case 'load': jdbLoad(); break;
    case 'fs': A.fs = !A.fs; App.render(); break;
    case 'fsFilter': A.fsNoFilter = !A.fsNoFilter; App.render(); break;
    case 'preset': abPreset(t.dataset.v); break;
    case 'reset': Object.assign(A, { ab: '', src: '', k: [], a: [], f: [], m: [], c: [], q: '', grp: '', von: null, bis: null, limit: 300, open: null }); App.render(); break;
    case 'ms': A.open = A.open === t.dataset.k ? null : t.dataset.k; A.msq = ''; App.render(); { const i = $('.msel.open [data-abin="msq"]'); if (i && matchMedia('(pointer: fine)').matches) i.focus(); } break;
    case 'msAll': { const k = t.dataset.k, cur = new Set(jdbArr(A[k])); $$('.msel.open .msel-i').filter(x => !x.hidden).forEach(x => cur.add(x.querySelector('input').value)); A[k] = [...cur]; A.limit = 300; App.render(); break; }
    case 'msNone': A[t.dataset.k] = []; A.limit = 300; App.render(); break;
    case 'msClose': A.open = null; App.render(); break;
    case 'sumToggle': e.preventDefault(); A.sumOpen = !A.sumOpen; App.render(); break;
    case 'sumPrint': abSummenPrint(); break;
    case 'print': abPrint(); break;
    case 'csv': abCsv(); break;
    case 'cols': abColsDialog(); break;
    case 'colMv': { const box = $('#abcols'), el = box && box.querySelector(`.jcol[data-id="${id}"]`); if (!el) break; const d = +t.dataset.d; if (d < 0 && el.previousElementSibling) box.insertBefore(el, el.previousElementSibling); if (d > 0 && el.nextElementSibling) box.insertBefore(el.nextElementSibling, el); break; }
    case 'colReset': ls('lp_abrcols', ''); Dlg.close(); App.render(); toast('Spalten auf Standard zurückgesetzt'); break;
    case 'more': A.limit = (A.limit || 300) + 300; App.render(); break;
    case 'mark': abMarkSel(t.dataset.v === '1'); break;
    case 'fakt': fakturaAbrSend(); break;
    case 'faktOne': fakturaEinzeln(id); break;
    case 'faktDet': fkDetailSend(t); break;
    case 'markOne': (async () => { const r = abRows().find(x => x.id === id); if (!r) return; const on = t.dataset.v === '1'; if (!await abrFrage([r], on, ['Eintrag', 'Einträge', r.oid ? 'Der Auftrag wird «verrechnet».' : ''])) return; abMark([r], on); toast(on ? 'Als abgerechnet markiert' : 'Wieder offen'); abDetail(id); })(); break;
    case 'selAllList': abList().forEach(r => S.add(r.id)); App.render(); break;
    case 'selNone': S.clear(); App.render(); break;
    case 'openOrder': Dlg.close(); orderDialog(id); break;
    case 'jdDetail': jdbDetail(id); break;
    case 'jdKorr': jdbKorrDialog(id, () => { const ar = abRows().find(x => x.jid === id); if (ar) abDetail(ar.id); }); break;
    case 'linkPick': abLinkPick(id); break;
    case 'grpSel': (async () => { const rows = abList().filter(r => S.has(r.id)); if (await abGrpCreate(rows)) { S.clear(); App.render(); } })(); break;
    case 'grpPick': abGrpPick(id); break;
    case 'grpRm': abGrpRemove(id, t.dataset.m); break;
    case 'grpOff': abGrpDissolve(id); break;
    case 'unlink': abUnlink(id); break;
  }
});
document.addEventListener('input', e => {
  const k = e.target.dataset ? e.target.dataset.abin : null; if (!k) return; const A = App.abr;
  if (k === 'msq') { A.msq = e.target.value; const q = norm(e.target.value); $$('.msel.open .msel-i').forEach(x => { x.hidden = q && !norm(x.textContent).includes(q); }); }
  if (k === 'q') { A.q = e.target.value; A.limit = 300; const pos = e.target.selectionStart; App.render(); const el = $('[data-abin="q"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { } } }
});
document.addEventListener('change', e => {
  const k = e.target.dataset ? e.target.dataset.abin : null; if (!k) return; const A = App.abr, S = App.abrSel || (App.abrSel = new Set());
  if (k === 'f') { A[e.target.dataset.k] = e.target.value; A.limit = 300; App.render(); }
  else if (k === 'min') { A.minHa = e.target.value; ls('lp_abrmin', e.target.value); A.limit = 300; App.render(); }
  else if (k === 'bed') { A.bed = e.target.value; ls('lp_abrbed', e.target.value); A.limit = 300; App.render(); }
  else if (k === 'msc') { const cur = new Set(jdbArr(A[e.target.dataset.k])); e.target.checked ? cur.add(e.target.value) : cur.delete(e.target.value); const sc = $('.msel.open .msel-list')?.scrollTop; A[e.target.dataset.k] = [...cur]; A.limit = 300; App.render(); const l = $('.msel.open .msel-list'); if (l && sc) l.scrollTop = sc; }
  else if (k === 'sel') { e.target.checked ? S.add(e.target.value) : S.delete(e.target.value); App.render(); }
  else if (k === 'selAll') { abList().slice(0, A.limit || 300).forEach(r => e.target.checked ? S.add(r.id) : S.delete(r.id)); App.render(); }
});
document.addEventListener('keydown', e => { const A = App.abr; if (e.key !== 'Escape' || !A || Dlg.el.open || App.view !== 'abrechnung') return; if (A.open) { A.open = null; App.render(); } else if (A.fs) { A.fs = false; App.render(); } });

// Feld zu einem Abrechnungs-Eintrag: zuerst über den JD-Arbeitsgang, sonst über das Feld des Auftrags
const abFeld = (o, j) => (j && feldFuer({ fid: j.fid, kunde: j.kunde, feld: j.feld })) || (o && feldFuer({ feldId: o.kfeld, kundeId: o.kunde, feld: aFeld(o) })) || null;
/* ---------- Zoom der Planung: Tages- und Wochenansicht unabhängig, gespeichert ---------- */
{
  const old = +(ls('lp_zoom') || 1) || 1, key = () => App.plan.mode === 'tag' ? 'tag' : 'woche';
  const Z = { tag: +(ls('lp_zoom_tag') || old) || 1, woche: +(ls('lp_zoom_woche') || old) || 1 };
  Object.defineProperty(App, 'zoom', {
    get() { return Z[key()]; },
    set(z) { const k = key(); Z[k] = z; ls('lp_zoom_' + k, String(z)); },
    configurable: true
  });
}
/* ================= Grosse Bildschirme (z.B. 27" 4K): Anzeigegrösse ================= */
const UI_SCALES = [['auto', 'Automatisch'], ['0.9', '90 %'], ['1', '100 %'], ['1.1', '110 %'], ['1.25', '125 %'], ['1.5', '150 %'], ['1.75', '175 %'], ['2', '200 %']];
// Bei 4K ohne Windows-Skalierung (3840 px Fensterbreite) wird automatisch auf 150 % vergrössert; mit 150 % Windows-Skalierung (2560 px) bleibt es bei 100 %.
const uiAutoScale = () => { const w = window.innerWidth || 0; return w < 2800 ? 1 : Math.min(2, Math.round(w / 2560 * 4) / 4); };
const uiScaleSetting = () => ls('lp_uiscale') || 'auto';
const UIZ = () => App.uiz || 1;
function applyUiScale() {
  const v = uiScaleSetting(), z = v === 'auto' ? uiAutoScale() : (+v || 1);
  if (z === App.uiz) return;
  App.uiz = z; const r = document.documentElement;
  if (z === 1) { r.style.removeProperty('zoom'); r.style.removeProperty('--uz'); } else { r.style.zoom = z; r.style.setProperty('--uz', z); }
}
function uiScaleSet(v) { ls('lp_uiscale', v); applyUiScale(); App.render(); }
App.uiz = 1; applyUiScale();
window.addEventListener('resize', () => { if (uiScaleSetting() === 'auto') { const z0 = App.uiz; applyUiScale(); if (z0 !== App.uiz && App.view === 'mehr') App.render(); } });
function uiScalePanel() {
  const v = uiScaleSetting();
  return `<div class="panel"><h2>Anzeige</h2>
    <label class="fld"><span>Anzeigegrösse auf diesem Gerät</span><select class="input" data-plain data-in="uiScale">${UI_SCALES.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}${k === 'auto' ? ` (zurzeit ${Math.round(uiAutoScale() * 100)} %)` : ''}</option>`).join('')}</select></label>
    <p class="nr">Für grosse Bildschirme (z.B. 27 Zoll mit 3840 × 2160). «Automatisch» vergrössert, wenn Windows den Bildschirm nicht selbst skaliert. Die Einstellung gilt nur für dieses Gerät und diesen Browser; Ausdrucke und PDF bleiben unverändert.</p></div>`;
}
/* ---------- Sicherungsstatus: sichLoad/sichHtml in gemeinsam/im-basis.js ---------- */
const sichLoadImv = (force) => Auth.hasSession() && sichLoad(p => Drive.readJson(p), () => { if (['mehr', 'pruefung'].includes(App.view)) App.render(); }, force);
/* ---------- Versionsanzeige ---------- */
const NAS_MIN = '49'; // mindestens nötige Version des NAS-Dienstes
function versionInfo() {
  const c = Store.cfg(), nas = c.jdDienst, ver = v => +String(v || '').replace(/[^\d.]/g, '') || 0;
  const nasTxt = nas ? `Version ${esc(nas)}${ver(nas) < ver(NAS_MIN) ? ` <span class="badge offen">zu alt – NAS-Dienst auf Version ${NAS_MIN} oder neuer aktualisieren</span>` : ' <span class="nr">(aktuell)</span>'}`
    : c.jdStand ? 'ältere Version ohne Versionsangabe – <b>NAS-Dienst aktualisieren</b>' : 'noch keine Verbindung';
  return `<table class="btab kv"><tr><td class="nr">IM-Verwaltung</td><td><b>Version ${APP_VERSION}</b> · Stand ${APP_STAND}</td></tr>
    <tr><td class="nr">NAS-Dienst jd-sync</td><td>${nasTxt}${c.jdStand ? ` <span class="nr">(letzte Daten ${esc(new Date(c.jdStand).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }))})</span>` : ''}</td></tr></table>
    <p class="nr" style="margin-bottom:0">Updates lädt der Planer beim nächsten Öffnen automatisch (bei Bedarf Seite neu laden). Die Version steht auch oben neben dem Programmnamen.</p>`;
}
(() => { const el = document.getElementById('appVer'); if (el) el.textContent = 'v' + APP_VERSION; })();
