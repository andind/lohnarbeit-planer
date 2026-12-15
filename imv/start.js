/* IM-Verwaltung – Ereignisse (Klicks, Tasten), Start der App (init), Datensicherung Excel (zusätzliche Blätter), Datenprüfung
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* Ansichten, deren Bausteine in späteren Dateien stehen (vorher direkt im Objekt Views in app.js) – vor dem Start setzen */
Object.assign(Views, { spritzen: sprayView(), jdbericht: jdBerichtView(), abrechnung: abView(), rueben: rsView() });

/* ================= Ereignisse ================= */
document.addEventListener('click', async e => {
  if (App.noClickUntil && Date.now() < App.noClickUntil) { e.preventDefault(); e.stopPropagation(); return; } // nach dem Ziehen mit dem Finger
  const stp = e.target.closest('[data-act="spJEjStep"]'); if (stp) { journalStep(stp.parentElement.querySelector('input'), +stp.dataset.d); return; }
  if (e.target.closest('[data-stop]')) return; // Links (Telefon, Karte) nicht als Kartenklick werten
  const t = e.target.closest('[data-act],[data-view]'); if (!t) return;
  if (t.dataset.view) { App.go(t.dataset.view); return; }
  const act = t.dataset.act, id = t.dataset.id, f = Dlg.form;
  if (t.tagName === 'A') e.preventDefault();
  if ((act === 'editOrder' || act === 'planOrder') && App.view === 'plan' && !Dlg.el.open && (e.ctrlKey || e.metaKey || e.shiftKey || App.selMode)) {
    const a = Store.get('auftraege', id); if (a && isOpen(a)) toggleSel(id); else toast('Erledigte Aufträge lassen sich nicht verschieben');
    return;
  }
  switch (act) {
    case 'close': Dlg.close(); break;
    case 'newWin': openWin(t.dataset.v || App.view); break;
    case 'hdrFs': fsToggle(); break;
    case 'undo': Undo.undo(); break;
    case 'redo': Undo.again(); break;
    case 'sync': if (!Auth.configured()) { App.go('mehr'); toast('Dropbox ist noch nicht eingerichtet.'); } else if (!Auth.hasSession()) Auth.login(); else Sync.run(); break;
    case 'login': Auth.login(); break;
    case 'logout': if (await frage('Von Dropbox abmelden? Das gilt für alle IM-Programme auf diesem Gerät. Die Daten bleiben erhalten.')) Auth.logout(); break;
    case 'newOrder': orderDialog(); break;
    case 'newOrderFor': Dlg.close(); orderDialog(null, { kunde: id }); break;
    case 'editOrder': orderDialog(id); break;
    case 'planOrder': e.stopPropagation(); orderDialog(id, { plan: 'vorschlag' }); break;
    case 'done': e.stopPropagation(); doneDialog(id); break;
    case 'doneSave': Dlg.afterSave = () => doneDialog(id); if (!Dlg.form.reportValidity()) { Dlg.afterSave = null; break; } Dlg.form.requestSubmit(); break;
    case 'unplan': f.datum.value = ''; f.zeit.value = ''; toast('Beim Speichern wird die Einplanung entfernt'); break;
    case 'quickKunde': if (jdLock()) toast('Neue Kunden werden in MyJohnDeere erfasst.'); else quickKundeDialog(); break;
    case 'feldAssign': feldAssignDialog(id); break;
    case 'jdSync': jdSyncOpen(); break;
    case 'jdRequest': jdRequest(); break;
    case 'dayView': App.plan.mode = 'tag'; ls('lp_pmode', 'tag'); App.plan.date = parseDate(t.dataset.d); App.resetScroll = true; App.render(); break;
    case 'weekView': App.plan.mode = 'woche'; ls('lp_pmode', 'woche'); App.resetScroll = true; App.render(); break;
    case 'pickPlace': { const p = Dlg.pick; Dlg.close(); placeFromPicker(id, p.d, p.mid, p.minute); break; }
    case 'pickAll': { const p = Dlg.pick; pickerDialog(p.d, p.mid, p.minute, true); break; }
    case 'pickNew': { const p = Dlg.pick; Dlg.close(); orderDialog(null, { pre: { datum: p.d, maschine: p.mid, zeit: p.minute != null ? fromMin(Math.round(p.minute / 15) * 15) : '' } }); break; }
    case 'newSpray': orderDialog(null, { arbeit: sprayArbeit() }); break;
    case 'prodManage': productsDialog(); break;
    case 'aMore': App.alimit += 150; App.render(); break;
    case 'spTab': App.spray.tab = t.dataset.v; App.render(); window.scrollTo(0, 0); break;
    case 'spStamm': App.spray.stamm = t.dataset.v; App.render(); break;
    case 'spJfToggle': App.spray.jfOpen = !App.spray.jfOpen; App.render(); break;
    case 'spJfReset': App.spray.jf = { ...JF_DEFAULT }; App.spray.jy = ''; App.spray.jlimit = 200; App.render(); break;
    case 'invPrint': printHtml('Inventarliste', inventoryHtml(), { noTitle: true }); break;
    case 'invCsv': inventoryCsv(); break;
    case 'prodImport': prodImportStart(); break;
    case 'prodDeactOld': prodDeactOld(); break;
    case 'jbLoad': jdbLoad(); break;
    case 'jbFile': jdbFile(); break;
    case 'jbReq': jdRequest(); setTimeout(() => jdbLoad(true), 4 * 60000); setTimeout(() => jdbLoad(true), 8 * 60000); break;
    case 'jbPreset': jdbPreset(t.dataset.v); break;
    case 'jbReset': Object.assign(App.jdb, { ab: '', k: [], a: [], f: [], m: [], c: [], q: '', grp: '', von: null, bis: null, limit: 300, open: null }); App.render(); break;
    case 'jbMs': jdbMsToggle(t.dataset.k); break;
    case 'jbMsAll': jdbMsAll(t.dataset.k, true); break;
    case 'jbMsNone': jdbMsAll(t.dataset.k, false); break;
    case 'jbMsClose': App.jdb.open = null; App.render(); break;
    case 'jbCsv': jdbCsv(); break;
    case 'jbPrint': jdbPrint(); break;
    case 'jbRow': jdbDetail(id); break;
    case 'jbGrz': jdbGrenzen(id); break;
    case 'bedGrzGeo': bedGrzGeo(id); break;
    case 'bedMap': bedMapAct(t); break;
    case 'jbKorr': jdbKorrDialog(id, () => jdbDetail(id)); break;
    case 'jbMark': jdbMarkSel(t.dataset.v === '1'); break;
    case 'jbMarkOne': (async () => { const on = t.dataset.v === '1', r = jdbList().find(x => x.id === id) || (App.jdb.rows || []).find(x => x.id === id); if (r && !await abrFrage([{ ...r, abr: !!jdbAbr(id) }], on, ['Arbeitsgang', 'Arbeitsgänge'])) return; jdbMark([id], on); toast(on ? 'Als abgerechnet markiert' : 'Wieder offen'); jdbDetail(id); })(); break;
    case 'jbSelAllList': { const S = App.jdbSel || (App.jdbSel = new Set()); jdbList().forEach(r => S.add(r.id)); App.render(); break; }
    case 'jbSelNone': App.jdbSel?.clear(); App.render(); break;
    case 'jbCols': jdbColsDialog(); break;
    case 'jbFs': App.jdb.fs = !App.jdb.fs; App.render(); break;
    case 'jbFsFilter': App.jdb.fsNoFilter = !App.jdb.fsNoFilter; App.render(); break;
    case 'jbSumToggle': e.preventDefault(); App.jdb.sumOpen = !App.jdb.sumOpen; App.render(); break;
    case 'jbSumPrint': jdbSummenPrint(); break;
    case 'jbColMv': jdbColMove(id, +t.dataset.d); break;
    case 'jbColReset': ls('lp_jdbcols', ''); Dlg.close(); App.render(); toast('Spalten auf Standard zurückgesetzt'); break;
    case 'jbMore': App.jdb.limit = (App.jdb.limit || 300) + 300; App.render(); break;
    case 'aView': App.filter.aview = t.dataset.v; ls('lp_aview', t.dataset.v); App.render(); break;
    case 'alPreset': alPreset(t.dataset.v); break;
    case 'alReset': Object.assign(App.al, { von: '', bis: '', k: '', a: '', c: '', m: '', f: '', grp: '', limit: 300 }); App.render(); break;
    case 'alCsv': alCsv(); break;
    case 'alPrint': alPrint(); break;
    case 'alSetStatus': alSetStatus(t.dataset.v); break;
    case 'alSelAllList': alSelAllList(); break;
    case 'alSelNone': App.alSel?.clear(); App.render(); break;
    case 'alMore': App.al.limit = (App.al.limit || 300) + 300; App.render(); break;
    case 'invStockPrint': printHtml('Inventar', invStockHtml({ print: true }), { noTitle: true }); break;
    case 'invStockCsv': invStockCsv(); break;
    case 'planExport': planExportDialog(); break;
    case 'planExpPdf': planExportPdf(); break;
    case 'planExpImg': planExportImg(); break;
    case 'spMore': App.spray.jlimit += 200; App.render(); break;
    case 'spAkSel': App.spray.ak = id; App.render(); window.scrollTo(0, 0); break;
    case 'spBillCsv': billingCsv(); break;
    case 'spBillPrint': { const S = App.spray, b = billing(S.ak, S.av, S.ab, S.ag); printHtml('Abrechnung Spritzarbeiten', billingHtml(b, S.av, S.ab), { noTitle: true, after: () => spBillAsk([b]) }); break; }
    case 'spBillFakt': fakturaSpritzSend(false); break;
    case 'spBillFaktAll': fakturaSpritzSend(true); break;
    case 'spBillPrintAll': { const S = App.spray, bs = billKunden(S).map(k => billing(k.id, S.av, S.ab, S.ag)).filter(b => b.rows.length); printHtml('Abrechnung Spritzarbeiten', bs.map(b => billingHtml(b, S.av, S.ab)).join(''), { noTitle: true, after: () => spBillAsk(bs) }); break; }
    case 'spBillMark': {
      const S = App.spray, b = billing(S.ak, S.av, S.ab, S.ag), ch = b.rows.filter(r => statusOf(r.a) === 'erledigt').map(r => ({ ...r.a, status: 'verrechnet' }));
      if (ch.length && await frage(`${ch.length} Spritzaufträge als verrechnet markieren?`)) { Store.putMany('auftraege', ch); toast('Als verrechnet markiert'); } break;
    }
    case 'spNwPrint': printHtml('Pflanzenschutz-Nachweis', nachweisHtml(nachweisRows()), { noTitle: true }); break;
    case 'spNwCsv': nachweisCsv(); break;
    case 'prodEdit': productDialog(id); break;
    case 'prodAddNew': productDialog(null); break;
    case 'prodDelete': {
      const n = sprayOrders().filter(a => prodList(a).some(p => p.pid === id)).length;
      if (n) { if (await frage(`Das Produkt kommt in ${n} Aufträgen vor und kann nicht gelöscht werden. Stattdessen als «nicht aktuell» ausblenden?`)) { Store.put('produkte', { ...Store.get('produkte', id), aktuell: false }); Dlg.close(); } }
      else if (await frage('Produkt löschen?')) { Store.remove('produkte', id); Dlg.close(); } break;
    }
    case 'parzNew': { const k = findKunde(f.kunde.value); if (!k) { toast('Zuerst den Kunden wählen'); break; } parzelleDialog(null, { kunde: k.id, fromOrder: true }); break; }
    case 'parzAdd': parzelleDialog(null, { kunde: App.spray.pk }); break;
    case 'parzEdit': parzelleDialog(id); break;
    case 'parzDelete': {
      const n = sprayOrders().filter(a => a.parzelle === id).length;
      if (n) { if (await frage(`Die Parzelle kommt in ${n} Aufträgen vor. Stattdessen als inaktiv ausblenden?`)) { Store.put('parzellen', { ...Store.get('parzellen', id), aktiv: false }); Dlg.close(); } }
      else if (await frage('Parzelle löschen?')) { Store.remove('parzellen', id); Dlg.close(); } break;
    }
    case 'prodAdd': $('#prodRows', f).insertAdjacentHTML('beforeend', prodRow()); break;
    case 'prodDel': { const r = t.closest('.prow'); if ($$('.prow', f).length > 1) r.remove(); else { r.querySelector('select').value = ''; r.querySelector('input').value = ''; } f._sprayUpd && f._sprayUpd(); break; }
    case 'prodNew': newProductDialog(); break;
    case 'spPreset': sprayPreset(t.dataset.v); break;
    case 'spCsv': sprayCsv(); break;
    case 'spImg': sprayImage(); break;
    case 'icsNow': e.preventDefault(); icsWrite(true).then(() => { toast('Kalender geschrieben'); App.render(); }).catch(err => toast(err.message, 5000)); break;
    case 'icsLink': icsWrite(true).then(icsShareLink).then(url => { Store.setCfg({ ics: { ...icsCfg(), link: url } }, { silent: false }); toast('Freigabe-Link erstellt'); })
      .catch(err => toast(err.scope ? 'Die Dropbox-App darf keine Links erstellen. Bitte in Dropbox bei «planung.ics» › Teilen › Link kopieren und hier einfügen.' : 'Link konnte nicht erstellt werden: ' + err.message, 7000)); break;
    case 'icsCopy': { const el = $('#icsSub'); try { navigator.clipboard.writeText(el.value); toast('Adresse kopiert'); } catch { el.select(); document.execCommand('copy'); toast('Adresse kopiert'); } break; }
    case 'uPos': App.plan.upos = App.plan.upos === 'unter' ? 'neben' : 'unter'; ls('lp_upos', App.plan.upos); App.render(); break;
    case 'spIncAll': { const S = spInit(); Store.all('auftraege').filter(a => isSpray(a) && isOpen(a) && !a.datum).forEach(a => t.dataset.v === '1' ? S.inc.add(a.id) : S.inc.delete(a.id)); spSave(); App.render(); break; }
    case 'spExAll': { const S = spInit(), sel = sprayDays().filter(d => !S.off.has(d)); Store.all('auftraege').filter(a => isSpray(a) && isOpen(a) && a.datum && sel.includes(a.datum)).forEach(a => t.dataset.v === '1' ? S.ex.add(a.id) : S.ex.delete(a.id)); spSave(); App.render(); break; }
    case 'dauerReset': f.dauer.value = ''; f.dauer.dispatchEvent(new Event('input')); break;
    case 'dupOrder': {
      const a = structuredClone(Store.get('auftraege', id));
      Object.assign(a, { id: uid(), erfasst: Date.now(), nr: Store.nextAuftragNr(), status: 'offen', datum: '', zeit: '', erledigtAm: '', flaecheEff: null, stundenEff: null });
      Store.put('auftraege', a); Dlg.close(); orderDialog(a.id); toast('Kopie erstellt – z.B. anderen Kunden wählen'); break;
    }
    case 'delOrder': if (await auftragLoeschenOk(id)) { Store.remove('auftraege', id); Dlg.close(); toast('Auftrag gelöscht – rückgängig mit ↶ (Ctrl+Z)', 5000); } break;
    case 'aFilter': App.filter.auftraege = t.dataset.v; App.alimit = 150; App.render(); break;
    case 'pMode': App.plan.mode = t.dataset.v; ls('lp_pmode', t.dataset.v); App.resetScroll = true; App.render(); break;
    case 'zoom': setZoom(App.zoom * (+t.dataset.d > 0 ? 1.25 : 0.8)); break;
    case 'vz': { const d = +t.dataset.d; if (!d) zoomReset(); else zoomBy(d > 0 ? 1.15 : 1 / 1.15); break; }
    case 'fs': App.fs = !App.fs; App.render(); break;
    case 'pSide': App.plan.side = App.plan.side === false; ls('lp_pside', App.plan.side ? '1' : '0'); App.render(); break;
    case 'pNav': {
      const d = +t.dataset.d;
      App.plan.date = d ? addDays(App.plan.date, d * (App.plan.mode === 'tag' ? 1 : 7)) : new Date();
      App.render(); break;
    }
    case 'editKunde': kundeDialog(id); break;
    case 'feldGrz': feldGrzToggle(id); break;
    case 'jdOc': jdOcOpen(t.dataset.k, id); break;
    case 'grzArch': grzArchToggle(t); break;
    case 'grzAktiv': grzAktivSetzen(t, id); break;
    case 'delKunde': {
      const n = Store.all('auftraege').filter(a => a.kunde === id).length;
      if (await frage(n ? `Dieser Kunde hat ${n} Aufträge. Trotzdem löschen?` : 'Kunde löschen?')) { Store.remove('kunden', id); Dlg.close(); } break;
    }
    case 'editMaschine': maschineDialog(id); break;
    case 'delMaschine': if (await frage('Maschine löschen? (Tipp: «Aktiv» ausschalten behält sie in alten Aufträgen sichtbar)')) { Store.remove('maschinen', id); Dlg.close(); } break;
    case 'monAll': $$('input[name="mon"]', f).forEach(i => { i.checked = true; }); break;
    case 'monNone': $$('input[name="mon"]', f).forEach(i => { i.checked = false; }); break;
    case 'selMode': App.selMode = !App.selMode; if (!App.selMode) App.sel.clear(); App.render(); break;
    case 'selClear': clearSel(); break;
    case 'bulkMove': bulkMoveDialog(); break;
    case 'bulkDay': bulkShiftDays(+t.dataset.d); break;
    case 'bulkUnplan': moveOrders([...App.sel], null, { unplan: true }); toast('Ausgeplant'); break;
    case 'mUp': case 'mDown': e.stopPropagation(); moveMachine(id, act === 'mUp' ? -1 : 1); break;
    case 'machinePlan': machinePlanDialog(id); break;
    case 'mpNav': machinePlanDialog(id, isoDate(addDays(parseDate(t.dataset.date), +t.dataset.d))); break;
    case 'mpShare': machinePlanOut('share'); break;
    case 'mpSave': machinePlanOut('save'); break;
    case 'mpCopy': machinePlanOut('copy'); break;
    case 'editList': listDialog(t.dataset.kind); break;
    case 'lrowAdd': { const w = $('#lrows', f); w.insertAdjacentHTML('beforeend', f._row('', null)); w.lastElementChild.querySelector('input').focus(); break; }
    case 'lrowDel': t.closest('.lrow').remove(); break;
    case 'lrowUp': { const r = t.closest('.lrow'); if (r.previousElementSibling) r.parentNode.insertBefore(r, r.previousElementSibling); break; }
    case 'lrowDown': { const r = t.closest('.lrow'); if (r.nextElementSibling) r.parentNode.insertBefore(r.nextElementSibling, r); break; }
    case 'lrowSort': { const w = $('#lrows', f); [...w.children].sort((x, y) => x.querySelector('input').value.localeCompare(y.querySelector('input').value, 'de')).forEach(r => w.appendChild(r)); break; }
    case 'exportAllXlsx': exportAllXlsx(); break;
    case 'backup': download(`IM-Verwaltung-Sicherung_${todayIso()}.json`, JSON.stringify({ ...Store.data, _sicherung: { app: 'IM-Verwaltung', version: APP_VERSION, erstellt: new Date().toISOString() } }, null, 1), 'application/json'); toast('Sicherung enthält alle Daten aller Module (Aufträge, Spritzen, Vorbestellung, Rübensamen, Eigener Betrieb, Kunden, Felder mit Vermessungen, Abrechnungs-Markierungen, Einstellungen).', 6000); break;
    case 'restore': restoreBackup(); break;
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && ['spJEj', 'spJFl', 'spInv'].includes(e.target.dataset?.in)) { e.preventDefault(); e.target.blur(); return; }
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.dataset?.in === 'spJEj') { e.preventDefault(); journalStep(e.target, e.key === 'ArrowUp' ? 1 : -1); return; }
  // Tastenkürzel (PC und iPad mit Tastatur), nicht beim Schreiben in einem Feld
  const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (!typing && !Dlg.el.open && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'n') { e.preventDefault(); orderDialog(); return; }
    if (App.view === 'plan' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); App.plan.date = addDays(App.plan.date, (e.key === 'ArrowRight' ? 1 : -1) * (App.plan.mode === 'tag' ? 1 : 7)); App.render(); return; }
    if (App.view === 'plan' && k === 'h') { App.plan.date = new Date(); App.render(); return; }
    if (App.view === 'plan' && (k === 't' || k === 'w')) { App.plan.mode = k === 't' ? 'tag' : 'woche'; ls('lp_pmode', App.plan.mode); App.resetScroll = true; App.render(); return; }
    const nav = { 1: 'auftraege', 2: 'plan', 3: 'spritzen', 4: 'jdbericht', 5: 'kunden', 6: 'maschinen', 7: 'mehr' }[e.key];
    if (nav) { App.go(nav); return; }
  }
  if (e.key !== 'Escape' || Dlg.el.open) return;
  if (App.sel.size) clearSel(); else if (App.fs) { App.fs = false; App.render(); }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.in; if (!k) return;
  if (k === 'aSearch') { App.filter.q = e.target.value; App.alimit = 150; App.render(); }
  if (k === 'kSearch') { App.filter.kq = e.target.value; App.render(); }
  if (k === 'jbMsQ') { jdbMsQuery(e.target); return; }
  if (k === 'jbq') { App.jdb.q = e.target.value; const pos = e.target.selectionStart; App.render(); const el = $('[data-in="jbq"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { } } }
  if (k === 'spJq' || k === 'spPrq') {
    App.spray[k === 'spJq' ? 'jq' : 'prq'] = e.target.value; App.spray.jlimit = 200;
    const pos = e.target.selectionStart; App.render(); const el = $(`[data-in="${k}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { } }
  }
});
document.addEventListener('change', e => {
  const k = e.target.dataset.in; if (!k) return;
  if (k === 'spJEj' || k === 'spJFl') { journalEdit(e.target); return; }
  if (k === 'spInv') { invEdit(e.target); return; }
  if (k === 'spPrAkt') { prodAktToggle(e.target); return; }
  if (k === 'mAktiv') { const m = Store.get('maschinen', e.target.dataset.id); if (m) { Store.put('maschinen', { ...m, aktiv: e.target.checked }); toast(`${m.name}: ${e.target.checked ? 'aktiviert' : 'deaktiviert'}`); } return; }
  if (k === 'spPrSeit') { if (e.target.value) { App.spray.prseit = e.target.value; App.render(); } return; }
  if (k === 'pUa') { App.plan.ua = e.target.value; App.render(); return; }
  if (k === 'pUm') { App.plan.um = e.target.value; App.render(); return; }
  if (k === 'pUs') { App.plan.us = e.target.value; ls('lp_pus', e.target.value); App.render(); return; }
  if (k === 'uPos') { App.plan.upos = e.target.value; ls('lp_upos', e.target.value); toast('Anordnung geändert'); return; }
  if (k === 'axW' || k === 'axT') { App.plan[k] = e.target.value; ls(k === 'axW' ? 'lp_axW' : 'lp_axT', e.target.value); App.tlScroll = null; toast('Anordnung der Planung geändert'); return; }
  if (k === 'uiScale') { uiScaleSet(e.target.value); return; }
  if (k === 'jbMin') { App.jdb.minHa = e.target.value; ls('lp_jdbmin', e.target.value); App.jdb.limit = 300; App.render(); return; }
  if (k === 'jbBed') { App.jdb.bed = e.target.value; ls('lp_jdbbed', e.target.value); App.jdb.limit = 300; App.render(); return; }
  if (k === 'jbMsC') { jdbMsCheck(e.target); return; }
  if (k === 'jbSel' || k === 'jbSelAll') { jdbSelToggle(e.target); return; }
  if (k === 'alSel' || k === 'alSelAll') { alSelToggle(e.target); return; }
  if (k === 'al') { App.al[e.target.dataset.k] = e.target.value; App.al.limit = 300; App.render(); return; }
  if (k === 'jb') { App.jdb[e.target.dataset.k] = e.target.value; App.jdb.limit = 300; App.render(); return; }
  if (k === 'spJf') { const S = App.spray, fk = e.target.dataset.k; S.jf[fk] = e.target.value; if (fk === 'k') { S.jf.p = ''; S.jf.f = ''; } S.jlimit = 200; App.render(); return; }
  const SP = { spAk: 'ak', spAv: 'av', spAb: 'ab', spNy: 'ny', spNk: 'nk', spNc: 'nc', spJy: 'jy', spPk: 'pk', spJsort: 'jsort', spPrs: 'prs', spInvs: 'invs' };
  if (SP[k]) { App.spray[SP[k]] = e.target.value; if (k === 'spJy') App.spray.jlimit = 200; App.render(); return; }
  if (k === 'spAo') { App.spray.ao = e.target.checked; ls('lp_spao', e.target.checked ? '1' : ''); App.render(); return; }
  const SPB = { spAg: 'ag', spNgep: 'ngep', spPall: 'pall', spPrall: 'prall' };
  if (SPB[k]) { App.spray[SPB[k]] = e.target.checked; App.render(); return; }
  if (k === 'spVon' && e.target.value) { App.spray.von = e.target.value; if (App.spray.bis < App.spray.von) App.spray.bis = App.spray.von; App.render(); return; }
  if (k === 'spBis' && e.target.value) { App.spray.bis = e.target.value; if (App.spray.bis < App.spray.von) App.spray.von = App.spray.bis; App.render(); return; }
  if (k === 'icsOn') { Store.setCfg({ ics: { ...icsCfg(), on: e.target.checked } }, { silent: false }); if (e.target.checked) { ls('lp_icsHash', null); Sync.run(); } return; }
  if (k === 'jdOcKunde' || k === 'jdOcFeld') { Store.setCfg({ [k]: e.target.value.trim() }); return; }
  if (k === 'icsLink') { Store.setCfg({ ics: { ...icsCfg(), link: e.target.value.trim() } }, { silent: false }); return; }
  if (k === 'spInc') { const S = spInit(), a = Store.get('auftraege', e.target.value); if (a) { const set = a.datum ? S.ex : S.inc; if (e.target.checked === !!a.datum) set.delete(a.id); else set.add(a.id); spSave(); } App.render(); return; }
  if (k === 'spDay') { if (e.target.checked) App.spray.off.delete(e.target.value); else App.spray.off.add(e.target.value); App.render(); return; }
  if (k === 'mpDate' && e.target.value) { machinePlanDialog(e.target.dataset.id, e.target.value); return; }
  if (k === 'kAll') { App.filter.kall = e.target.checked; App.render(); return; }
  if (k === 'parzOn') { Store.setCfg({ parzZuweisung: e.target.checked }, { silent: false }); App.render(); return; }
  if (k === 'pDate' && e.target.value) { App.plan.date = parseDate(e.target.value); App.render(); }
  if (k === 'cfg') {
    const key = e.target.dataset.k, v = e.target.value.trim();
    if ((key === 'beginn' || key === 'ende') && !v) { toast('Bitte eine Uhrzeit eingeben'); return; }
    const c = Object.assign(Store.cfg(), { [key]: v });
    if (toMin(c.ende) <= toMin(c.beginn)) { toast('Arbeitsende muss nach Arbeitsbeginn liegen'); return; }
    Store.setCfg({ [key]: v }); toast('Gespeichert');
  }
});

/* ================= Start ================= */
// Ziehen mit dem Finger: Bildlauf verhindern, solange ein Auftrag gezogen wird
document.addEventListener('touchmove', e => { if (App.tdrag) e.preventDefault(); }, { passive: false });
(async function init() {
  Dlg.el = $('#dlg'); Dlg.form = $('#dlgForm');
  Dlg.el.addEventListener('submit', async e => { // am Dialog, damit das Formular bei jedem Öffnen frisch ersetzt werden kann
    if (e.target !== Dlg.form) return;
    e.preventDefault();
    const after = Dlg.afterSave; Dlg.afterSave = null;
    if (!Dlg.onSubmit) return; const form = Dlg.form; let res = Dlg.onSubmit(new FormData(form)); if (res && typeof res.then === 'function') res = await res; // v154: Rückfragen sind asynchron
    if (res !== false) { Dlg.close(); if (after) setTimeout(after, 0); } else if (Dlg.form === form && !Dlg.afterSave) Dlg.afterSave = after;
  });
  Dlg.el.addEventListener('cancel', () => { Dlg.onSubmit = null; });
  Dlg.el.addEventListener('close', () => { if (App.pendingRender) { App.pendingRender = false; setTimeout(() => App.render(), 0); } });
  Store.load();
  Undo.base(); undoBtns();
  App.render();
  try { await Auth.handleRedirect(); } catch (e) { toast('Anmeldung fehlgeschlagen: ' + e.message, 6000); }
  imvAdresse(); // nach der Dropbox-Anmeldung zeigt die Adresse wieder auf …/ – zurück auf index.html (Geltungsbereich der App)
  App.render();
  try { prodApplyDue(); } catch { }
  Sync.run().then(() => { altBereinigen(); return jdAuto(); }).then(() => prodApplyDue()).catch(() => { });
  addEventListener('online', () => Sync.run());
  addEventListener('offline', () => Sync.setState('offline'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Sync.run(); });
  setInterval(() => { if (document.visibilityState === 'visible' && !Dlg.el.open) Sync.run(); }, 60000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();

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
  const S = st && st.parzV2 && typeof ebStamm === 'function' ? ebStamm() : (st || {}), P = new Map((S.parz || []).map(p => [p.id, p])), pn = id => { const p = P.get(id); return p ? [p.name, p.teil].filter(Boolean).join(' ') : ''; };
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

/* ================= Datenprüfung (Mehr › Datenprüfung): Verknüpfungen, Doppeleinträge, Plausibilität ================= */
// Prüft die gespeicherten Daten aller Module; klare Fälle lassen sich per Knopf bereinigen (Rückgängig mit Ctrl+Z möglich).
function chkRun() {
  const all = c => Store.all(c), K = new Map(all('kunden').map(x => [x.id, x])), F = new Map(all('felder').map(x => [x.id, x])), P = new Map(all('parzellen').map(x => [x.id, x]));
  const PR = new Map(all('produkte').map(x => [x.id, x])), M = new Map(all('maschinen').map(x => [x.id, x])), OA = all('auftraege'), O = OA.filter(a => !psAlt(a)), OALT = OA.filter(psAlt);
  const E = new Map(all('einstellungen').map(x => [x.id, x])), nk = s => String(s || '').trim().toLowerCase();
  const oL = a => ({ label: `${a.nr || 'Auftrag'} · ${kundeName(a.kunde) || '–'} · ${a.arbeit || ''}${a.erledigtAm || a.datum ? ' · ' + fmtDate(a.erledigtAm || a.datum, { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''}`, act: 'editOrder', id: a.id });
  const C = [];
  // 1) Verweise ins Leere
  const refs = [];
  O.forEach(a => {
    const w = [];
    if (a.kunde && !K.has(a.kunde)) w.push('Kunde'); if (a.kfeld && !F.has(a.kfeld)) w.push('Feld'); if (a.parzelle && !P.has(a.parzelle)) w.push('Parzelle');
    if (a.maschine && !M.has(a.maschine)) w.push('Maschine'); if ((a.produkte || []).some(p => p.pid && !PR.has(p.pid))) w.push('Produkt');
    if (a.rsRef) { const [y, rid] = a.rsRef.split('|'), r = E.get('rs-' + y); if (!r || !(r.rows || []).some(x => x.id === rid)) w.push('Rübensamen-Kunde'); }
    if (a.vbRef) { const [y, pid, bid] = a.vbRef.split('|'), r = E.get('vb-' + y), p = r && (r.progs || []).find(x => x.id === pid); if (!p || !(p.beh || []).some(b => b.id === bid)) w.push('Spritzprogramm'); }
    if (a.ebSchlag) { const ys = [a.ebJahr, ...[...E.keys()].filter(k => /^eb-\d{4}$/.test(k)).map(k => k.slice(3))]; if (!ys.some(y => ((E.get('eb-' + y) || {}).schlaege || []).some(s => s.id === a.ebSchlag))) w.push('Fruchtfolge-Schlag'); }
    if (w.length) refs.push({ ...oL(a), extra: 'fehlt: ' + w.join(', ') });
  });
  C.push({ id: 'refs', sev: 'fehler', titel: 'Verweise ins Leere', text: 'Aufträge, die auf gelöschte Kunden, Felder, Parzellen, Maschinen, Produkte, Rübensamen-Kunden, Spritzprogramme oder Fruchtfolge-Schläge zeigen.', items: refs, fix: refs.length ? { label: 'Fehlende Verweise entfernen', run: 'refs' } : null });
  // 1b) Pflanzenschutz älter als 3 Jahre: noch verknüpft → als Text speichern
  const altL = OALT.filter(a => a.parzelle || a.kfeld || a.vbRef || a.ebSchlag || (a.produkte || []).some(p => p.pid));
  C.push({ id: 'psAlt', sev: 'hinweis', titel: `Pflanzenschutz älter als ${PS_ALT_JAHRE} Jahre noch verknüpft`, text: `Spritzaufträge vor dem ${fmtDate(psCutoff(), { day: '2-digit', month: '2-digit', year: 'numeric' })} werden nicht mehr geprüft. «Als Text speichern» löst ihre Verknüpfungen zu Parzelle, Feld, Produkten, Spritzprogramm und Fruchtfolge; Parzelle und Produkte bleiben als Text erhalten (Journal, Nachweis und Abrechnung zeigen sie weiter an).`,
    items: altL.map(oL), fix: altL.length ? { label: 'Als Text speichern', run: 'psAlt' } : null });
  // 2) Parzelle eines anderen Kunden (z.B. Sammelparzelle «Unbekannt» aus dem ErfassungPS-Import)
  const fremdAll = O.filter(a => a.parzelle && P.has(a.parzelle) && P.get(a.parzelle).kunde !== a.kunde), isU = a => nk(P.get(a.parzelle).name) === 'unbekannt';
  const fremd = fremdAll.filter(isU), fremd2 = fremdAll.filter(a => !isU(a));
  C.push({ id: 'fremd', sev: 'fehler', titel: 'Sammelparzelle «Unbekannt» bei anderen Kunden', text: 'Aus dem ErfassungPS-Import: Aufträge verschiedener Kunden zeigen auf die Parzelle «Unbekannt» des Kunden «' + (fremd[0] ? kundeName(P.get(fremd[0].parzelle).kunde) : '') + '». Bereinigen löst diese Verknüpfung (Auftrag danach ohne Parzelle, Feldtext «Unbekannt» wird entfernt).', items: fremd.map(oL), fix: fremd.length ? { label: 'Verknüpfung lösen', run: 'fremd' } : null });
  C.push({ id: 'fremd2', sev: 'hinweis', titel: 'Parzelle gehört einem anderen Kunden', text: 'Auftrag und Parzelle gehören zu verschiedenen Kunden – im Auftrag die Parzelle des richtigen Kunden wählen.', items: fremd2.map(a => ({ ...oL(a), extra: `Parzelle «${P.get(a.parzelle).name}» von ${kundeName(P.get(a.parzelle).kunde)}` })) });
  // 3) Parzelle zeigt auf ein anderes Feld als der Auftrag
  const fdiff = O.filter(a => a.kfeld && a.parzelle && P.has(a.parzelle) && P.get(a.parzelle).feldId && P.get(a.parzelle).feldId !== a.kfeld);
  C.push({ id: 'fdiff', sev: 'hinweis', titel: 'Parzelle und Auftrag zeigen auf verschiedene Felder', text: 'Im Auftrag ist ein anderes MyJohnDeere-Feld gewählt als bei der Parzelle hinterlegt. Bitte im Auftrag prüfen.', items: fdiff.map(oL) });
  // 4) Feldtext neben einer Verknüpfung
  const linkName = a => [a.kfeld && F.get(a.kfeld) ? F.get(a.kfeld).name : '', a.parzelle && P.get(a.parzelle) ? P.get(a.parzelle).name : ''].filter(Boolean);
  // Spritzaufträge: der Feldtext ist die Parzellenbezeichnung für Nachweis, Journal und Abrechnung – dort kein Hinweis
  const ftA = O.filter(a => a.feld && a.kfeld && !isSpray(a) && !linkName(a).some(n => nk(n) === nk(a.feld)));
  C.push({ id: 'ftxtA', sev: 'hinweis', titel: 'Feldtext weicht vom verknüpften Feld ab', text: 'Bei Aufträgen ohne Spritzen haben Feldtext und verknüpftes Feld verschiedene Namen – bitte im Auftrag prüfen, was stimmt.', items: ftA.map(a => ({ ...oL(a), extra: `Text «${a.feld}» · Feld «${linkName(a)[0] || ''}»` })) });
  const fnur = O.filter(a => a.feld && !a.kfeld && !a.parzelle && !isSpray(a) && nk(a.feld) !== 'unbekannt');
  C.push({ id: 'fnur', sev: 'hinweis', titel: 'Feld nur als Text', text: 'Auftrag (ohne Spritzen) mit Feldtext, aber ohne verknüpftes Feld oder Parzelle.', items: fnur.map(a => ({ ...oL(a), extra: `«${a.feld}»` })) });
  // 5) Doppelte Produkte und Parzellen
  const grp = (L, key) => { const m = new Map(); L.forEach(x => { const k = key(x); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return [...m.values()].filter(g => g.length > 1); };
  const pUse = id => O.reduce((t, a) => t + ((a.produkte || []).some(p => p.pid === id) ? 1 : 0), 0);
  const prodD = grp(all('produkte'), p => nk(p.name));
  C.push({ id: 'prodD', sev: 'fehler', titel: 'Produkte doppelt erfasst', text: 'Gleicher Name mehrfach in den Produkt-Stammdaten. Zusammenführen behält das meistverwendete Produkt und hängt Aufträge, Spritzprogramme und Vorbestellung um.', groups: prodD.map(g => ({ label: g.map(p => `${p.name}${p.zulassung ? ' (' + p.zulassung + ')' : ''} – ${pUse(p.id)}× verwendet`).join(' · '), ids: g.map(p => p.id), act: 'prodEdit' })), fix: prodD.length ? { label: 'Alle zusammenführen', run: 'prodD' } : null });
  const zUse = id => O.reduce((t, a) => t + (a.parzelle === id ? 1 : 0), 0);
  const parzD = grp(all('parzellen'), z => z.kunde + '|' + nk(z.name) + '|' + nk(z.teil)); // Teile (Nord/Süd) sind keine Doppel
  C.push({ id: 'parzD', sev: 'fehler', titel: 'Parzellen doppelt erfasst', text: 'Gleicher Kunde und gleicher Parzellenname mehrfach. Zusammenführen behält die meistverwendete Parzelle und hängt Aufträge und Vorbestellung um.', groups: parzD.map(g => ({ label: `${kundeName(g[0].kunde)}: ` + g.map(z => `${z.name}${z.teil ? ' ' + z.teil : ''} – ${zUse(z.id)}× verwendet${z.feldId ? '' : ', ohne Feld'}`).join(' · '), ids: g.map(z => z.id), act: 'parzEdit' })), fix: parzD.length ? { label: 'Alle zusammenführen', run: 'parzD' } : null });
  const zNeu = new Set(O.map(a => a.parzelle).filter(Boolean)), zAlt = new Set(OALT.map(a => a.parzelle).filter(Boolean));
  const pof = all('parzellen').filter(z => z.aktiv !== false && !z.feldId && nk(z.name) !== 'unbekannt' && !(zAlt.has(z.id) && !zNeu.has(z.id)));
  C.push({ id: 'pof', sev: 'hinweis', titel: 'Spritz-Parzellen ohne MyJohnDeere-Feld', text: 'Ohne Feld fehlen Vermessungen und die Verbindung zu MyJohnDeere (zuweisen unter Verwaltung › Kunden › Feld › Parzellen zuweisen).', items: pof.map(z => ({ label: `${kundeName(z.kunde)} · ${z.name}`, act: 'parzEdit', id: z.id })) });
  // 6) Kulturen
  const KO = typeof kuOpen === 'function' ? kuOpen() : { unk: [], spray: [], eb: [] }, WW = { auftrag: 'Aufträge', spray: 'Spritzaufträge', parzelle: 'Spritz-Parzellen', eb: 'Fruchtfolge', ebz: 'Zwischenfrüchte', vb: 'Spritzprogramme' };
  C.push({ id: 'kult', sev: 'hinweis', titel: 'Kulturen ohne Zuordnung zur Kulturliste', text: 'Diese Bezeichnungen stehen weder als genaue Kultur noch als Oberbegriff in der Kulturliste (Mehr › Einstellungen › Kulturen). «Kulturen ordnen» nimmt sie auf oder ordnet sie einer bestehenden Kultur zu.', items: KO.unk.map(e => ({ label: `${e.n} – ${Object.entries(e.c).map(([w, n]) => `${n}× ${WW[w]}`).join(', ')}` })), fix: KO.unk.length ? { label: 'Kulturen ordnen …', run: 'kult' } : null });
  C.push({ id: 'kultS', sev: 'hinweis', titel: 'Spritzaufträge und Fruchtfolge ohne genaue Kultur', text: 'Für Pflanzenschutz und Eigener Betrieb braucht es die genaue Kultur (z.B. Winterweizen statt Weizen). «Kulturen ordnen» schlägt sie aus Fruchtfolge, Parzelle oder Datum vor.', items: [...KO.eb.map(e => ({ label: `Fruchtfolge: ${e.n} – ${e.c}×`, go: 'betrieb' })), ...KO.spray.map(a => ({ ...oL(a), extra: a.kultur }))], fix: KO.spray.length + KO.eb.length ? { label: 'Kulturen ordnen …', run: 'kult' } : null });
  // 7) Rübensamen / Vorbestellung ohne Kunde
  const oK = [];
  [...E.values()].filter(r => /^(rs|vb)-\d{4}$/.test(r.id)).sort((a, b) => b.jahr - a.jahr).forEach(r => (r.rows || []).forEach(x => {
    if (!x.kunde || !K.has(x.kunde)) oK.push({ label: `${r.id.startsWith('rs') ? 'Rübensamen' : 'Vorbestellung'} ${r.jahr} · ${x.name || '?'}${x.kunde ? ' (Kunde gelöscht)' : ''}`, go: r.id.startsWith('rs') ? 'rueben' : 'vb', y: r.jahr });
  }));
  C.push({ id: 'ohneK', sev: 'hinweis', titel: 'Rübensamen und Vorbestellung: Zeilen ohne Kunde', text: 'Name aus einem Import ohne Kundenzuordnung – im Modul den Namen antippen und den Kunden wählen.', items: oK });
  // 8) Eigener Betrieb
  const st = E.get('eb-stamm');
  if (st) {
    const SP = st.parzV2 && typeof ebParzList === 'function' ? ebParzList() : (st.parz || []); // ab v95 gemeinsame Liste mit Spritzen
    const EP = new Map(SP.map(p => [p.id, p]));
    const pha = p => p.ha != null ? p.ha : (F.get(p.feld) || {}).flaeche, pnm = p => [p.name, p.teil].filter(Boolean).join(' ');
    const over = [], diff = [];
    [...E.values()].filter(r => /^eb-\d{4}$/.test(r.id) && !r.archiv).sort((a, b) => a.jahr - b.jahr).forEach(r => {
      const sum = {};
      (r.schlaege || []).forEach(s => {
        if (s.art !== 'zwischen' && s.parz && s.ha != null) sum[s.parz] = (sum[s.parz] || 0) + s.ha; });
      Object.entries(sum).forEach(([pz, t]) => { const p = EP.get(pz), h = p && pha(p); if (h && t > h + 0.05) over.push({ label: `${r.jahr} · ${pnm(p)}: Hauptkulturen ${fmtNum(r2(t))} ha auf ${fmtNum(h)} ha`, go: 'betrieb' }); });
    });
    SP.forEach(p => { const f = F.get(p.feld); if (p.ha != null && f && f.flaeche && Math.abs(p.ha - f.flaeche) > 0.05) diff.push({ label: `${pnm(p)}: eingetragen ${fmtNum(p.ha)} ha · Vermessung ${fmtNum(f.flaeche)} ha`, go: 'betrieb' }); });
    const own = all('parzellen').filter(z => z.kunde === st.kunde && z.aktiv !== false), bf = new Set(st.parzV2 ? [] : SP.map(p => p.feld).filter(Boolean)), bn = new Set(st.parzV2 ? [] : SP.map(p => nk(p.name)));
    const dop = own.filter(z => (z.feldId && bf.has(z.feldId)) || bn.has(nk(z.name)));
    C.push({ id: 'ebOver', sev: 'hinweis', titel: 'Eigener Betrieb: Hauptkulturen grösser als die Parzelle', text: 'Die Flächen der Hauptkulturen ergeben zusammen mehr als die Parzelle – Parzellenfläche oder Aufteilung prüfen.', items: over });
    C.push({ id: 'ebHa', sev: 'hinweis', titel: 'Eigener Betrieb: Parzellenfläche weicht von der Vermessung ab', text: 'Kann gewollt sein (z.B. Fläche gemäss Flächenbeiträgen). Ohne eingetragene Fläche gilt automatisch die Vermessung.', items: diff });
    C.push({ id: 'ebDop', sev: 'hinweis', titel: 'Eigene Parzellen doppelt geführt (Spritzen und Eigener Betrieb)', text: 'Für dieselbe Fläche besteht eine Spritz-Parzelle und eine Betrieb-Parzelle (gleiches Feld oder gleicher Name). Die beiden sind nicht miteinander verbunden.', items: dop.map(z => ({ label: `${z.name}${z.feldId && F.get(z.feldId) ? ' · Feld ' + F.get(z.feldId).name : ''}`, act: 'parzEdit', id: z.id })) });
  }
  // 9) Kunden mit gleichem Namen
  const kD = grp(all('kunden'), k => nk(k.name));
  C.push({ id: 'kD', sev: 'hinweis', titel: 'Kunden mit gleichem Namen', text: 'Gleicher Name mehrfach – meist aus MyJohnDeere oder einem Import.', items: kD.flat().map(k => ({ label: `${k.name}${k.aktiv === false ? ' (inaktiv)' : ''}`, act: 'editKunde', id: k.id })) });
  return C;
}
const chkCount = c => (c.items || []).length + (c.groups || []).length;
function chkView() {
  return {
    toolbar() { return `<h1>Datenprüfung</h1>${mehrNav('pruefung')}<button class="btn" data-chk="rerun">⟳ Neu prüfen</button>`; },
    content() {
      const C = chkRun(), nF = C.filter(c => c.sev === 'fehler').reduce((t, c) => t + chkCount(c), 0), nH = C.filter(c => c.sev !== 'fehler').reduce((t, c) => t + chkCount(c), 0);
      const open = App.chkOpen || (App.chkOpen = new Set());
      const item = x => `<li>${x.act ? `<a href="#" data-act="${x.act}" data-id="${esc(x.id)}">${esc(x.label)}</a>` : x.go ? `<a href="#" data-chk="go" data-v="${x.go}" data-y="${x.y || ''}">${esc(x.label)}</a>` : esc(x.label)}${x.extra ? ` <span class="nr">${esc(x.extra)}</span>` : ''}</li>`;
      const grpH = (c, g) => `<li>${esc(g.label)} ${g.ids.map((id, i) => `<a href="#" data-act="${g.act}" data-id="${esc(id)}">[${i + 1}]</a>`).join(' ')} <button type="button" class="btn mini" data-chk="mergeOne" data-v="${c.id}" data-ids="${esc(g.ids.join(','))}">zusammenführen</button></li>`;
      const block = c => { const n = chkCount(c), L = [...(c.groups || []).map(g => grpH(c, g)), ...(c.items || []).slice(0, 300).map(item)];
        return `<div class="panel chk ${n ? (c.sev === 'fehler' ? 'chk-f' : 'chk-h') : 'chk-ok'}"><div class="chkh"><span class="chkic">${n ? (c.sev === 'fehler' ? '⚠' : 'ℹ') : '✓'}</span><b>${esc(c.titel)}</b><span class="chip">${n}</span><span class="spacer"></span>
          ${c.fix ? `<button type="button" class="btn small ${c.sev === 'fehler' ? 'primary' : ''}" data-chk="fix" data-v="${c.fix.run}">${esc(c.fix.label)}</button>` : ''}</div>
          ${n ? `<p class="nr" style="margin:6px 0">${esc(c.text)}</p><details ${open.has(c.id) ? 'open' : ''} data-chkid="${c.id}"><summary>${n} ${n === 1 ? 'Eintrag' : 'Einträge'} anzeigen</summary><ul class="chkl">${L.join('')}${(c.items || []).length > 300 ? `<li class="nr">… und ${(c.items || []).length - 300} weitere</li>` : ''}</ul></details>` : ''}</div>`; };
      return `<div class="panel"><p style="margin:0">${nF ? `<b class="chk-ft">${nF} Fehler</b>` : '<b>Keine Fehler</b>'} · ${nH} Hinweise · geprüft ${C.length} Punkte über alle Module. Bereinigungen lassen sich mit <i>Rückgängig</i> (Ctrl+Z) zurücknehmen.</p></div>
        ${C.filter(c => c.sev === 'fehler').map(block).join('')}${C.filter(c => c.sev !== 'fehler').map(block).join('')}
        <div class="panel"><h2>Alle IM-Programme (vom NAS-Dienst nach jeder Sicherung geprüft)</h2>${(sichLoadImv(), sichHtml('IM-Verwaltung', { pruefung: 'alle' }))}</div>`;
    }
  };
}
// Bereinigungen
function chkMergeProd(ids) {
  const L = ids.map(id => Store.get('produkte', id)).filter(Boolean); if (L.length < 2) return 0;
  const use = id => Store.all('auftraege').reduce((t, a) => t + ((a.produkte || []).some(p => p.pid === id) ? 1 : 0), 0);
  L.sort((a, b) => use(b.id) - use(a.id) || (b.preis != null) - (a.preis != null)); const T = structuredClone(L[0]), src = L.slice(1), S = new Set(src.map(p => p.id));
  src.forEach(p => { if (p.inventar && (p.einheit || '') === (T.einheit || '')) T.inventar = r2((T.inventar || 0) + p.inventar); ['zulassung', 'preis', 'einheit'].forEach(k => { if (T[k] == null || T[k] === '') T[k] = p[k]; }); });
  const ch = Store.all('auftraege').filter(a => (a.produkte || []).some(p => S.has(p.pid))).map(a => ({ ...a, produkte: a.produkte.map(p => S.has(p.pid) ? { ...p, pid: T.id } : p) }));
  if (ch.length) Store.putMany('auftraege', ch);
  Store.all('einstellungen').filter(r => /^vb-\d{4}$/.test(r.id)).forEach(r => { let mod = false; const x = structuredClone(r);
    (x.progs || []).forEach(p => (p.beh || []).forEach(b => (b.mittel || []).forEach(m => { if (S.has(m.pid)) { m.pid = T.id; mod = true; } })));
    (x.zusatz || []).forEach(z => { if (S.has(z.pid)) { z.pid = T.id; mod = true; } });
    S.forEach(id => { if (x.vorrat && x.vorrat[id] != null) { x.vorrat[T.id] = (x.vorrat[T.id] || 0) + x.vorrat[id]; delete x.vorrat[id]; mod = true; } });
    if (mod) Store.put('einstellungen', x, { silent: true }); });
  Store.put('produkte', T, { silent: true }); src.forEach(p => Store.remove('produkte', p.id));
  return src.length;
}
function chkMergeParz(ids) {
  const L = ids.map(id => Store.get('parzellen', id)).filter(Boolean); if (L.length < 2) return 0;
  const use = id => Store.all('auftraege').reduce((t, a) => t + (a.parzelle === id ? 1 : 0), 0);
  L.sort((a, b) => use(b.id) - use(a.id) || (!!b.feldId) - (!!a.feldId)); const T = structuredClone(L[0]), src = L.slice(1), S = new Set(src.map(z => z.id));
  src.forEach(z => ['feldId', 'flaeche', 'kultur', 'teil', 'gruppe', 'pos', 'notiz'].forEach(k => { if (T[k] == null || T[k] === '') T[k] = z[k]; }));
  const ch = Store.all('auftraege').filter(a => S.has(a.parzelle)).map(a => ({ ...a, parzelle: T.id }));
  if (ch.length) Store.putMany('auftraege', ch);
  Store.all('einstellungen').filter(r => /^vb-\d{4}$/.test(r.id)).forEach(r => { let mod = false; const x = structuredClone(r);
    Object.values(x.parz || {}).forEach(l => l.forEach(e => { if (S.has(e.pz)) { e.pz = T.id; mod = true; } })); if (mod) Store.put('einstellungen', x, { silent: true }); });
  // Eigener Betrieb (gemeinsame Parzellenliste): Fruchtfolge, Varianten und Bodenproben umhängen
  Store.all('einstellungen').filter(r => /^eb-(\d{4}|stamm)$/.test(r.id)).forEach(r => { let mod = false; const x = structuredClone(r), sl = z => { if (S.has(z.parz)) { z.parz = T.id; mod = true; } };
    (x.schlaege || []).forEach(sl); Object.values(x.varianten || {}).forEach(v => v.forEach(sl)); (x.boden || []).forEach(sl); if (mod) Store.put('einstellungen', x, { silent: true }); });
  Store.put('parzellen', T, { silent: true }); src.forEach(z => Store.remove('parzellen', z.id));
  return src.length;
}
async function chkFix(run) {
  const C = chkRun(), c = C.find(x => x.fix && x.fix.run === run); if (!c) return;
  if (run === 'kult') { kuAssistant(); return; }
  const n = chkCount(c); if (!await frage(`${c.fix.label}: ${n} ${n === 1 ? 'Eintrag' : 'Einträge'} – fortfahren?`)) return;
  const O = new Map(Store.all('auftraege').map(a => [a.id, a])), P = new Map(Store.all('parzellen').map(z => [z.id, z])), F = new Map(Store.all('felder').map(f => [f.id, f]));
  let done = 0;
  if (run === 'kult') { kuAssistant(); return; }
  if (run === 'refs') {
    const K = new Set(Store.all('kunden').map(x => x.id)), M = new Set(Store.all('maschinen').map(x => x.id)), PR = new Set(Store.all('produkte').map(x => x.id)), E = new Map(Store.all('einstellungen').map(x => [x.id, x]));
    const ch = c.items.map(i => { const a = structuredClone(O.get(i.id)); if (!a) return null;
      if (a.kfeld && !F.has(a.kfeld)) a.kfeld = ''; if (a.parzelle && !P.has(a.parzelle)) a.parzelle = ''; if (a.maschine && !M.has(a.maschine)) a.maschine = '';
      (a.produkte || []).forEach(p => { if (p.pid && !PR.has(p.pid)) p.pid = ''; });
      if (a.rsRef) { const [y, rid] = a.rsRef.split('|'); if (!((E.get('rs-' + y) || {}).rows || []).some(x => x.id === rid)) delete a.rsRef; }
      if (a.vbRef) { const [y, pid, bid] = a.vbRef.split('|'), p = ((E.get('vb-' + y) || {}).progs || []).find(x => x.id === pid); if (!p || !(p.beh || []).some(b => b.id === bid)) delete a.vbRef; }
      if (a.ebSchlag && !Store.all('einstellungen').some(r => /^eb-\d{4}$/.test(r.id) && (r.schlaege || []).some(s => s.id === a.ebSchlag))) { delete a.ebSchlag; delete a.ebJahr; }
      return a; }).filter(Boolean);
    Store.putMany('auftraege', ch); done = ch.length;
  } else if (run === 'fremd') {
    const ch = c.items.map(i => { const a = structuredClone(O.get(i.id)); if (!a) return null; const z = P.get(a.parzelle); if (z && /^unbekannt$/i.test(String(a.feld || '').trim()) && /^unbekannt$/i.test(String(z.name || '').trim())) a.feld = ''; a.parzelle = ''; return a; }).filter(Boolean);
    Store.putMany('auftraege', ch); done = ch.length;
  } else if (run === 'psAlt') {
    const ch = c.items.map(i => { const a = structuredClone(O.get(i.id)); if (!a) return null;
      const z = a.parzelle && P.get(a.parzelle), fe = a.kfeld && F.get(a.kfeld);
      if (!String(a.feld || '').trim()) a.feld = z ? [z.name, z.teil].filter(Boolean).join(' ') : fe ? fe.name : '';
      a.parzelle = ''; a.kfeld = ''; delete a.vbRef; delete a.ebSchlag; delete a.ebJahr;
      a.produkte = (a.produkte || []).map(p => { const pr = p.pid && Store.get('produkte', p.pid); return { ...p, name: p.name || (pr ? pr.name : ''), pid: '' }; });
      a.alsText = true; return a; }).filter(Boolean);
    Store.putMany('auftraege', ch); done = ch.length;
  } else if (run === 'prodD') { c.groups.forEach(g => { done += chkMergeProd(g.ids); }); }
  else if (run === 'parzD') { c.groups.forEach(g => { done += chkMergeParz(g.ids); }); }
  App.render(); toast(`Bereinigt: ${done}`);
}
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-chk]'); if (!t) return; e.preventDefault();
  const a = t.dataset.chk;
  if (a === 'rerun') { App.render(); toast('Neu geprüft'); }
  if (a === 'fix') chkFix(t.dataset.v);
  if (a === 'mergeOne') { const ids = t.dataset.ids.split(','); if (!await frage('Diese Einträge zusammenführen? Behalten wird der meistverwendete.')) return; const n = t.dataset.v === 'prodD' ? chkMergeProd(ids) : chkMergeParz(ids); App.render(); toast(`Zusammengeführt: ${n}`); }
  if (a === 'go') { const v = t.dataset.v, y = +t.dataset.y || null;
    if (v === 'rueben') { if (typeof rsOn === 'function' && !rsOn()) Store.setCfg({ rsOn: true }); if (y) rsState().y = y; rsState().sub = 'flaechen'; App.go('rueben'); }
    else if (v === 'vb') { if (y) App.spray.vbY = y; App.spray.tab = 'vorbestellung'; App.spray.vbSub = 'flaechen'; App.go('spritzen'); }
    else if (v === 'betrieb') App.go('betrieb'); }
});
document.addEventListener('toggle', e => { const d = e.target; if (!d.dataset || !d.dataset.chkid) return; const s = App.chkOpen || (App.chkOpen = new Set()); if (d.open) s.add(d.dataset.chkid); else s.delete(d.dataset.chkid); }, true);

Views.pruefung = chkView();
