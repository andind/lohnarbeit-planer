/* IM-Verwaltung – Kunden, Felder und Vermessungen aus MyJohnDeere (jd-sync.json), Bericht der Arbeitsgänge (JD-Arbeitsbericht), Korrekturen, Spalten
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Kunden und Felder aus MyJohnDeere ================= */
// Sobald ein Abgleich mit MyJohnDeere eingelesen wurde, werden Kunden und Felder nur noch dort gepflegt.
const jdLock = () => !!Store.cfg().jdStand;
const felderOf = (kid, alle) => Store.all('felder').filter(f => f.kunde === kid && (alle || f.aktiv !== false)).sort(byName);
const feldById = id => id ? Store.get('felder', id) : null;
const feldLabel = f => `${f.name}${f.flaeche ? ` · ${fmtNum(f.flaeche)} ha` : ''}${f.betrieb ? ` · ${f.betrieb}` : ''}`;
function feldOptions(kid, cur) {
  const list = Store.all('felder').filter(f => f.kunde === kid && (f.aktiv !== false || f.id === cur)).sort(byName);
  return `<option value="">— kein Feld —</option>` + list.map(f => `<option value="${f.id}" ${f.id === cur ? 'selected' : ''}>${esc(feldLabel(f))}</option>`).join('');
}
const parzOfFeld = fid => Store.all('parzellen').filter(p => p.feldId === fid).sort(byName);
// Parzellen-Zuweisung (Pflanzenschutz-Parzellen aus dem Modul Spritzen) in der Kundenkarte ein-/ausschalten – gilt für alle Geräte
const parzOn = () => Store.cfg().parzZuweisung !== false;

// Feld-Auswahl im Auftrag
function wireFeld(f, a) {
  const sel = f.kfeld; if (!sel) return;
  const box = sel.closest('.fld');
  // Liste der Vermessungen des gewählten Feldes: Antippen übernimmt deren Fläche als Auftragsfläche
  const gbox = document.createElement('div'); gbox.className = 'grzpick'; gbox.hidden = true; box.after(gbox);
  // v134: Knopf «IM-Applikationskarten» – öffnet das eigenständige Programm mit Kunde und Feld vorbelegt
  const akBtn = document.createElement('button'); akBtn.type = 'button'; akBtn.className = 'btn mini akbtn'; akBtn.hidden = true;
  akBtn.textContent = '🗺 In IM-Applikationskarten öffnen'; akBtn.title = 'Applikationskarte für dieses Feld erstellen (eigenes Programm, Kunde und Feld sind ausgefüllt)';
  sel.after(akBtn);
  akBtn.addEventListener('click', e => { e.preventDefault(); const fd = feldById(sel.value); if (fd) appKarteOpen(fd); });
  const setHa = v => { if (!f.flaeche || v == null) return; f.flaeche.value = v; f.flaeche.dispatchEvent(new Event('input', { bubbles: true })); f.flaeche.dispatchEvent(new Event('change', { bubbles: true })); gbox.querySelectorAll('.grzb').forEach(b => b.classList.toggle('on', +b.dataset.ha === +v)); };
  const grz = () => {
    const fd = feldById(sel.value), nArch = fd ? grzArchN(fd.grenzen) : 0, L = fd && Array.isArray(fd.grenzen) ? grzSicht(fd.grenzen, gbox.dataset.arch === '1').sort((x, y) => (y.aktiv - x.aktiv) || String(y.erstellt || y.geaendert || '').localeCompare(String(x.erstellt || x.geaendert || ''))) : [];
    if (akBtn) akBtn.hidden = box.hidden || !fd;
    gbox.hidden = box.hidden || (!L.length && !nArch); if (gbox.hidden) { gbox.innerHTML = ''; return; }
    const cur = num(f.flaeche && f.flaeche.value), dd = s => s ? fmtDate(String(s).slice(0, 10), { day: '2-digit', month: '2-digit', year: '2-digit' }) : '';
    const canAkt = !!(fd && fd.jdId && Auth.configured() && Auth.hasSession()); // v134: Vermessung schon beim Erfassen aktiv setzen (NAS-Dienst ab v64)
    const btn = (x, v, lbl) => `<button type="button" class="grzb${cur != null && +v === +cur ? ' on' : ''}" data-ha="${v}" title="Fläche ${fmtNum(v)} ha als Auftragsfläche übernehmen">${lbl}</button>`;
    const open = gbox.querySelector('details')?.open ?? ls('lp_grzOpen') === '1';
    gbox.innerHTML = `<details ${open ? 'open' : ''}><summary>📐 Vermessungen des Feldes (${L.length}) – antippen übernimmt die Fläche</summary><div class="grzlist">${L.map(x => {
      const v = x.ha ?? x.bha; if (v == null) return '';
      return `<div class="grzi${x.archiviert ? ' arch' : ''}">${btn(x, v, `<b>${fmtNum(v)} ha</b> <span>${esc(x.name || '(ohne Namen)')}</span>${x.aktiv ? ' <span class="badge geplant">aktiv</span>' : ''}`)}
        ${x.bha != null && x.ha != null && Math.abs(x.bha - x.ha) >= 0.005 ? btn(x, x.bha, `bearbeitbar ${fmtNum(x.bha)} ha`) : ''}
        <span class="nr">${[grzSignal(x.signal), x.erstellt ? 'erstellt ' + dd(x.erstellt) : x.geaendert ? dd(x.geaendert) : '', x.archiviert ? 'archiviert' : ''].filter(Boolean).join(' · ')}</span>
        ${canAkt && x.id && !x.aktiv && !x.archiviert ? (GRZ_PENDING.has(x.id) ? '<span class="nr">wird aktiv gesetzt …</span>' : `<button type="button" class="btn mini grzakt" data-gid="${esc(x.id)}" title="In MyJohnDeere als aktive Feldgrenze setzen (die bisher aktive wird inaktiv)">Aktiv setzen</button>`) : ''}</div>`; }).join('')}
      ${nArch ? `<a href="#" class="grzarch nr">${gbox.dataset.arch === '1' ? 'Archivierte ausblenden' : `Auch archivierte anzeigen (${nArch})`}</a>` : ''}</div></details>`;
    gbox.querySelector('details').addEventListener('toggle', e => ls('lp_grzOpen', e.target.open ? '1' : '0'));
  };
  gbox.addEventListener('click', e => { const ak = e.target.closest('.grzakt'); if (ak) { e.preventDefault(); e.stopPropagation(); grzAktivSetzen(ak, sel.value).then(grz); return; }
    const b = e.target.closest('.grzb'); if (b) { e.preventDefault(); setHa(+b.dataset.ha); return; }
    if (e.target.closest('.grzarch')) { e.preventDefault(); gbox.dataset.arch = gbox.dataset.arch === '1' ? '' : '1'; grz(); } });
  const refresh = () => {
    const k = findKunde(f.kunde.value), cur = sel.value || a.kfeld || '';
    sel.innerHTML = feldOptions(k ? k.id : '', cur);
    box.hidden = !(k && Store.all('felder').some(x => x.kunde === k.id && (x.aktiv !== false || x.id === cur)));
    grz();
  };
  f.kunde.addEventListener('input', refresh);
  sel.addEventListener('change', () => {
    const fd = feldById(sel.value);
    if (fd && fd.flaeche && !f.flaeche.value) { f.flaeche.value = fd.flaeche; f.flaeche.dispatchEvent(new Event('input', { bubbles: true })); }
    gbox.dataset.arch = ''; grz();
  });
  if (f.flaeche) f.flaeche.addEventListener('input', () => { const v = num(f.flaeche.value); gbox.querySelectorAll('.grzb').forEach(b => b.classList.toggle('on', v != null && +b.dataset.ha === v)); });
  if (f.parzelle) f.parzelle.addEventListener('change', () => { const p = Store.get('parzellen', f.parzelle.value); if (p && p.feldId && feldById(p.feldId)) { refresh(); sel.value = p.feldId; } });
  refresh();
}

// Kundenkarte: Felder anzeigen, Pflanzenschutz-Parzellen zuweisen
function felderSection(kid) {
  const fs = felderOf(kid, true).sort((a, b) => (a.aktiv === false) - (b.aktiv === false));
  if (!fs.length) return `<div class="box"><h4>🌾 Felder</h4><p class="nr" style="margin:0">${jdLock() ? 'Für diesen Kunden sind in MyJohnDeere keine Felder erfasst.' : 'Felder werden aus MyJohnDeere übernommen (Kunden › MyJohnDeere-Abgleich).'}</p></div>`;
  const tot = fs.filter(f => f.aktiv !== false).reduce((s, f) => s + (f.flaeche || 0), 0);
  return `<div class="box"><h4>🌾 Felder aus MyJohnDeere <small class="nr">${fs.filter(f => f.aktiv !== false).length} · ${fmtNum(r2(tot))} ha</small></h4>
    <p class="nr" style="margin:0 0 6px">Feld antippen zeigt alle Vermessungen.</p>
    <div class="feldlist">${fs.map(f => { const ps = parzOn() ? parzOfFeld(f.id) : [], ng = Array.isArray(f.grenzen) ? grzSicht(f.grenzen).length : null; return `<div class="feldrow ${f.aktiv === false ? 'off' : ''}">
      <div class="grow"><div class="feldhead" data-act="feldGrz" data-id="${f.id}" role="button" title="Vermessungen anzeigen"><b class="fldlink">${esc(f.name)}</b> <span class="nr">${f.flaeche ? fmtNum(f.flaeche) + ' ha' : ''}${f.betrieb ? ' · ' + esc(f.betrieb) : ''}${f.aktiv === false ? ' · archiviert' : ''}${ng ? ` · 📐 ${ng} Vermessung${ng > 1 ? 'en' : ''}` : ''}</span></div>
        ${parzOn() ? `<div class="s">${ps.length ? '🧪 ' + ps.map(p => esc(p.name)).join(', ') : '<span class="nr">keine Pflanzenschutz-Parzelle zugewiesen</span>'}</div>` : ''}</div>
      ${f.jdId ? `<button type="button" class="btn small" data-act="jdOc" data-k="feld" data-id="${f.id}" title="Feld im John Deere Operations Center öffnen (Name wird kopiert)">↗ JD</button>` : ''}
      ${parzOn() ? `<button type="button" class="btn small" data-act="feldAssign" data-id="${f.id}">Parzellen zuweisen</button>` : ''}
      <div class="grzbox" id="grz-${f.id}" hidden></div></div>`; }).join('')}</div></div>`;
}
function feldAssignDialog(fid) {
  const fd = feldById(fid); if (!fd) return;
  const ps = Store.all('parzellen').filter(p => p.kunde === fd.kunde && (p.aktiv !== false || p.feldId === fid)).sort(byName);
  const body = ps.length ? `<p class="nr" style="margin-top:0">Pflanzenschutz-Parzellen von ${esc(kundeName(fd.kunde))}, die zum Feld <b>${esc(fd.name)}</b> gehören. Mehrere sind möglich.</p>
    <div class="checklist">${ps.map(p => { const other = p.feldId && p.feldId !== fid ? feldById(p.feldId) : null; return `<label><input type="checkbox" name="p" value="${p.id}" ${p.feldId === fid ? 'checked' : ''}>
      <span><b>${esc(p.name)}</b> <span class="nr">${p.flaeche ? fmtNum(p.flaeche) + ' ha' : ''}${p.kultur ? ' · ' + esc(p.kultur) : ''}${other ? ` · zurzeit bei «${esc(other.name)}»` : ''}</span></span></label>`; }).join('')}</div>`
    : '<p>Dieser Kunde hat noch keine Pflanzenschutz-Parzellen (Spritzen › Stammdaten › Parzellen).</p>';
  smallDialog(`Parzellen → ${esc(fd.name)}`, body, 'Zuweisen', data => {
    const on = new Set(data.getAll('p'));
    const ch = ps.filter(p => on.has(p.id) !== (p.feldId === fid)).map(p => ({ ...p, feldId: on.has(p.id) ? fid : '' }));
    if (ch.length) Store.putMany('parzellen', ch);
    const box = Dlg.el.open && $('#felderBox', Dlg.form); if (box) box.innerHTML = felderSection(fd.kunde);
    toast(ch.length ? 'Zuweisung gespeichert' : 'Keine Änderung');
  });
}

/* ---------- Abgleich: Datei «jd-sync.json» (vom NAS-Dienst in den Dropbox-Ordner geschrieben) ---------- */
// Format: { format:'jd-sync', stand, org:{id,name}, clients:[{id,name}], farms:[{id,name,client}], fields:[{id,name,client,farm,flaeche,archived}] }
async function jdSyncOpen() {
  let d = null, src = '';
  if (Auth.configured() && Auth.hasSession() && navigator.onLine) {
    try { d = await Drive.readJson('/jd-sync.json'); src = 'Dropbox'; } catch (e) { d = null; }
  }
  if (!d) {
    if (!await frage('Im Dropbox-Ordner wurde keine Abgleichsdatei «jd-sync.json» gefunden. Datei manuell wählen?')) return;
    const file = await pickFile('.json,application/json'); if (!file) return;
    try { d = JSON.parse(await readText(file)); src = file.name; } catch { toast('Datei konnte nicht gelesen werden'); return; }
  }
  if (d.format !== 'jd-sync' || !Array.isArray(d.clients)) { toast('Keine gültige MyJohnDeere-Abgleichsdatei'); return; }
  jdSyncDialog(d, src);
}
// Wiedererkennung über die Felder: passen die Feldnamen des Mandanten zu den Feldern eines noch nicht verknüpften Kunden?
// (z.B. wenn der Name in MyJohnDeere vor der ersten Verknüpfung geändert wurde)
function jdFieldMatch(c, d, cand) {
  const jf = (d && d.fields || []).filter(f => f.client === c.id && !f.archived); if (!jf.length) return '';
  let best = '', bestN = 0, bestS = 0;
  cand.forEach(k => {
    const own = Store.all('felder').filter(x => x.kunde === k.id);
    const hits = jf.filter(f => own.some(x => norm(x.jdName || x.name) === norm(f.name)
      && (jf.length > 1 || (f.flaeche != null && x.flaeche != null && Math.abs(f.flaeche - x.flaeche) <= 0.05)))).length;
    const sc = hits / jf.length;
    if (sc > bestS || (sc === bestS && hits > bestN)) { best = k.id; bestS = sc; bestN = hits; }
  });
  return bestS >= 0.5 && (bestN >= 2 || jf.length === 1) ? best : '';
}
function jdMatch(c, d) {
  const ks = Store.all('kunden');
  const linked = ks.find(k => k.jdId === c.id); if (linked) return linked.id;
  const byName = ks.find(k => !k.jdId && k.jdName && norm(k.jdName) === norm(c.name)); if (byName) return byName.id; // aus Excel-Export übernommen
  const n = norm(c.name), sw = n.split(/\s+/).reverse().join(' ');
  const hit = ks.find(k => !k.jdId && (norm(k.name) === n || norm(k.name) === sw)); if (hit) return hit.id;
  return jdFieldMatch(c, d, ks.filter(k => !k.jdId));
}
// Vom Abgleich doppelt angelegte Kunden (Name in MyJohnDeere vor der ersten Verknüpfung geändert) zurückführen:
// der neu angelegte Kunde wird entfernt, sofern er noch nicht verwendet wird; der bisherige Kunde übernimmt die Verknüpfung.
function jdRepair(d) {
  let n = 0;
  (d.clients || []).forEach(c => {
    const dup = Store.all('kunden').find(k => k.jdId === c.id && k.id.startsWith('jdk-')); if (!dup) return;
    if (Store.all('auftraege').some(a => a.kunde === dup.id) || Store.all('parzellen').some(p => p.kunde === dup.id)) return;
    const dupF = Store.all('felder').filter(f => f.kunde === dup.id);
    if (dupF.some(f => Store.all('parzellen').some(p => p.feldId === f.id))) return;
    const old = jdFieldMatch(c, d, Store.all('kunden').filter(k => !k.jdId && k.id !== dup.id)); if (!old) return;
    if (dupF.length) Store.putMany('felder', dupF.map(f => ({ id: f.id, del: true })));
    Store.putMany('kunden', [{ id: dup.id, del: true }]);
    n++;
  });
  return n;
}
// Abgleich anwenden. map(c) → '+' (neu), '-' (überspringen) oder Kunden-ID
function jdApply(d, map) {
  const farms = Object.fromEntries((d.farms || []).map(f => [f.id, f.name]));
  const kOut = [], fOut = [], ids = new Set((d.clients || []).map(c => c.id));
  let neu = 0, fNeu = 0, fUpd = 0, fArch = 0, kInakt = 0, react = 0;
  const same = (a, b, keys) => keys.every(x => (a[x] ?? '') === (b[x] ?? ''));
  d.clients.forEach(c => {
    const v = map(c, d); if (!v || v === '-') return;
    const old = v === '+' ? null : Store.get('kunden', v);
    const k = old ? { ...old } : { id: 'jdk-' + c.id, aktiv: true };
    if (!old) neu++;
    Store.all('kunden').filter(x => x.jdId === c.id && x.id !== k.id).forEach(x => kOut.push({ ...x, jdId: '' }));
    Object.assign(k, { jdId: c.id, jdName: c.name, name: c.name });
    // in MyJohnDeere vorhanden → aktiv (ausser von Hand inaktiv gesetzt); vom Abgleich inaktiv gesetzte Kunden kommen so zurück
    if (c.archived) k.aktiv = false; else if (!k.manInaktiv && k.aktiv === false) { k.aktiv = true; react++; }
    if (!old || !same(old, k, ['jdId', 'jdName', 'name', 'aktiv'])) kOut.push(k);
    const seen = new Set();
    (d.fields || []).filter(f => f.client === c.id).forEach(f => {
      // bestehendes Feld per ID oder (aus dem Excel-Export) per Name wiederverwenden – Parzellen-Zuweisungen bleiben erhalten
      const of = Store.data.felder.find(x => x.id === 'jdf-' + f.id && !x.del) || Store.data.felder.find(x => !x.del && x.jdId === f.id)
        || Store.data.felder.find(x => !x.del && x.kunde === k.id && !x.jdId && !seen.has(x.id) && norm(x.jdName || x.name) === norm(f.name));
      const id = of ? of.id : 'jdf-' + f.id; seen.add(id);
      const nf = { ...(of || {}), id, kunde: k.id, jdId: f.id, jdName: f.name, name: f.name, betrieb: farms[f.farm] || '', flaeche: f.flaeche != null ? r2(+f.flaeche) : (of ? of.flaeche ?? null : null), aktiv: !f.archived,
        grenzen: Array.isArray(f.grenzen) ? f.grenzen : (of ? of.grenzen : undefined) };
      if (!nf.grenzen) delete nf.grenzen;
      if (!of) fNeu++; else if (!same(of, nf, ['kunde', 'jdId', 'name', 'betrieb', 'flaeche', 'aktiv']) || JSON.stringify(of.grenzen || null) !== JSON.stringify(nf.grenzen || null)) fUpd++; else return;
      fOut.push(nf);
    });
    Store.all('felder').filter(x => x.kunde === k.id && (x.jdId || x.jdName) && !seen.has(x.id) && x.aktiv !== false).forEach(x => { fArch++; fOut.push({ ...x, aktiv: false }); });
  });
  if (d.full !== false && d.clients.length) Store.all('kunden').filter(k => k.jdId && !ids.has(k.jdId) && k.aktiv !== false && !kOut.some(x => x.id === k.id)).forEach(k => { kInakt++; kOut.push({ ...k, aktiv: false }); });
  if (kOut.length) Store.putMany('kunden', kOut);
  if (fOut.length) Store.putMany('felder', fOut);
  Store.setCfg({ jdStand: d.stand || new Date().toISOString(), jdOrg: d.org?.name || '', jdOrgId: d.org?.id ? String(d.org.id) : (Store.cfg().jdOrgId || ''), jdDienst: d.dienst || '' }, { silent: false });
  Store.setCfg({ jdEbene: d.kundenEbene || '' }, { silent: true });
  return { neu, fNeu, fUpd, fArch, kInakt, react, changed: kOut.length + fOut.length };
}
const jdSummary = r => `${r.neu} Kunden neu${r.react ? `, ${r.react} wieder aktiv` : ''}${r.kInakt ? `, ${r.kInakt} inaktiv` : ''}, ${r.fNeu} Felder neu, ${r.fUpd} geändert, ${r.fArch} archiviert`;
// Beim Start: neue Abgleichsdatei vom NAS automatisch übernehmen
async function jdAuto() {
  if (!Auth.configured() || !Auth.hasSession() || !navigator.onLine) return;
  let d; try { d = await Drive.readJson('/jd-sync.json'); } catch { return; }
  if (!d || d.format !== 'jd-sync' || !Array.isArray(d.clients)) return;
  // Schutz: Datei mit anderer Kundenebene (Mandanten statt Betriebe) oder in der viele bisherige Kunden fehlen,
  // wird nicht automatisch übernommen – sonst würden Felder umgehängt und Kunden inaktiv gesetzt.
  const ids = new Set(d.clients.map(c => c.id)), linked = Store.all('kunden').filter(k => k.jdId && k.aktiv !== false);
  const fehlen = linked.filter(k => !ids.has(k.jdId)).length, cE = Store.cfg().jdEbene;
  if ((cE && d.kundenEbene && cE !== d.kundenEbene) || (linked.length >= 5 && fehlen > linked.length * 0.3)) {
    if (d.stand !== jdAuto._warned) { jdAuto._warned = d.stand; toast(`MyJohnDeere-Abgleich NICHT übernommen: ${cE && cE !== d.kundenEbene ? `die Datei enthält ${d.kundenEbene === 'farms' ? 'Betriebe' : 'Mandanten'} statt ${cE === 'farms' ? 'Betriebe' : 'Mandanten'} als Kunden` : `${fehlen} von ${linked.length} Kunden fehlen in der Datei`}. Bitte im NAS-Dienst prüfen; übernehmen nur über «Abgleich prüfen…».`, 12000); }
    return;
  }
  const rep = jdRepair(d);
  const inaktivDa = Store.all('kunden').some(k => k.jdId && ids.has(k.jdId) && k.aktiv === false && !k.manInaktiv && !d.clients.find(c => c.id === k.jdId)?.archived);
  if (!rep && !inaktivDa && Store.cfg().jdStand && d.stand <= Store.cfg().jdStand) return;
  const used = new Set();
  const r = jdApply(d, c => { const m = jdMatch(c, d); if (!m || used.has(m)) return '+'; used.add(m); return m; });
  if (r.changed || rep) toast(`MyJohnDeere übernommen: ${jdSummary(r)}${rep ? ` · ${rep} doppelte Kunden zusammengeführt` : ''}`, 6000);
}
// «Jetzt abgleichen»: Anfrage für den NAS-Dienst in den Dropbox-Ordner legen
async function jdRequest() {
  if (!Auth.configured() || !Auth.hasSession()) { toast('Zuerst mit Dropbox verbinden (Mehr › Dropbox)'); return; }
  try { await Drive.writeJson('/jd-sync-request.json', { at: new Date().toISOString() }); toast('Anfrage gesendet – der NAS-Dienst gleicht in den nächsten Minuten ab und der Planer übernimmt es danach automatisch.', 6000); }
  catch (e) { toast('Anfrage fehlgeschlagen: ' + e.message, 5000); }
  clearTimeout(jdRequest._t); let n = 0;
  const poll = async () => { const before = Store.cfg().jdStand; await jdAuto(); if (Store.cfg().jdStand !== before || ++n > 12) return; jdRequest._t = setTimeout(poll, 60000); };
  jdRequest._t = setTimeout(poll, 90000);
}
function jdSyncDialog(d, src) {
  const rep = jdRepair(d); if (rep) toast(`${rep} doppelte Kunden zusammengeführt`);
  const nF = c => (d.fields || []).filter(f => f.client === c.id && !f.archived).length;
  const ks = Store.all('kunden').sort(byName);
  const clients = d.clients.slice().sort(byName);
  const body = `<p class="nr" style="margin-top:0">Stand ${esc(d.stand ? new Date(d.stand).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }) : '?')} · ${esc(d.org?.name || '')} · Quelle: ${esc(src)}</p>
    <p class="nr">Ordne jeden Mandanten einem Kunden zu. Kunden mit bisherigen Aufträgen (z.B. aus ErfassungPS) bitte zuordnen statt neu anlegen – die Zuordnung wird gespeichert.</p>
    <div class="rows">${clients.map(c => { const m = jdMatch(c, d); return `<div class="rowi jdrow"><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">${nF(c)} Felder</div></div>
      <select class="input" name="map_${esc(c.id)}" style="max-width:260px"><option value="+" ${m ? '' : 'selected'}>＋ neu anlegen</option><option value="-">nicht übernehmen</option>
        ${ks.map(k => `<option value="${k.id}" ${k.id === m ? 'selected' : ''}>${esc(k.name)}${k.jdId && k.jdId !== c.id ? ' (bereits verknüpft)' : ''}</option>`).join('')}</select></div>`; }).join('')}</div>`;
  Dlg.open('MyJohnDeere-Abgleich', body, `<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Übernehmen</button>`, fd => {
    const r = jdApply({ ...d, full: false }, c => fd.get('map_' + c.id));
    toast(`Abgleich: ${jdSummary(r)}`, 6000); return true;
  });
}

/* ---------- Vermessungen (Feldgrenzen) eines Feldes, vom NAS-Dienst ab Version 46 ---------- */
function feldFuer({ fid, feldId, kunde, kundeId, feld }) {
  const F = Store.all('felder');
  return (feldId && F.find(f => f.id === feldId)) || (fid && F.find(f => f.jdId === fid))
    || (feld && F.find(f => norm(f.jdName || f.name) === norm(feld) && (kundeId ? f.kunde === kundeId : norm(kundeName(f.kunde)) === norm(kunde) || norm((Store.get('kunden', f.kunde) || {}).jdName) === norm(kunde)))) || null;
}
// Quelle und Signaltyp der Feldgrenze lesbar machen (Werte von John Deere, unbekannte bleiben wie geliefert)
function grzQuelle(q) {
  const k = String(q || '').toLowerCase().replace(/[^a-z]/g, ''); if (!k) return '';
  const M = { handdrawn: 'von Hand gezeichnet', drawn: 'von Hand gezeichnet', manual: 'von Hand gezeichnet', machine: 'Maschine (abgefahren)', equipment: 'Maschine (abgefahren)', recorded: 'Maschine (abgefahren)', driven: 'Maschine (abgefahren)', logged: 'Maschine (abgefahren)',
    external: 'importiert', imported: 'importiert', import: 'importiert', shapefile: 'importiert (Shape)', file: 'importiert', partner: 'Partner', api: 'Schnittstelle (API)', generated: 'automatisch erzeugt', coverage: 'aus Bedeckung' };
  return M[k] || String(q);
}
function grzSignal(s) {
  const v = String(s || '').replace(/^dtiSignalType/i, '').trim(); if (!v) return '';
  const u = v.toUpperCase();
  if (/^RTK/.test(u)) return u === 'RTK' ? 'RTK' : v;
  if (/^SF\s?([0-9])/.test(u)) return 'SF' + u.match(/^SF\s?([0-9])/)[1];
  if (/NONE|UNKNOWN/.test(u)) return 'unbekannt';
  return v;
}
const grzRtk = s => /^RTK/i.test(grzSignal(s));
// Archivierte Vermessungen nur auf Wunsch (Link «auch archivierte anzeigen», gilt nur für die jeweilige Anzeige)
const grzSicht = (g, arch) => (g || []).filter(x => arch || !x.archiviert);
const grzArchN = g => (g || []).filter(x => x.archiviert).length;
function grenzenHtml(f, arch) {
  if (!f) return '<p class="nr">Kein passendes Feld in den Stammdaten gefunden.</p>';
  return `<div class="grzhost" data-fid="${esc(f.id)}" data-arch="${arch ? 1 : 0}">${grenzenInner(f, arch)}</div>`;
}
function grzArchLink(f, arch) {
  const n = grzArchN(f.grenzen); if (!n) return '';
  return `<p class="nr" style="margin:6px 0 0"><a href="#" data-act="grzArch" data-id="${esc(f.id)}">${arch ? 'Archivierte ausblenden' : `Auch archivierte anzeigen (${n})`}</a></p>`;
}
function grenzenInner(f, arch) {
  const g0 = f.grenzen;
  if (!g0) return `<p class="nr">Für «${esc(f.name)}» sind noch keine Vermessungen gespeichert – sie kommen mit dem NAS-Dienst ab Version 46 beim nächsten Abgleich.</p>`;
  const g = grzSicht(g0, arch);
  if (!g.length) return `<p class="nr">Für «${esc(f.name)}» ist in MyJohnDeere ${g0.length ? 'nur archivierte Vermessungen gespeichert' : 'keine Vermessung gespeichert'}.</p>${grzArchLink(f, arch)}`;
  const dd = s => s ? esc(fmtDate(String(s).slice(0, 10), { day: '2-digit', month: '2-digit', year: 'numeric' })) : '';
  const L = g.slice().sort((a, b) => (b.aktiv - a.aktiv) || String(b.erstellt || b.geaendert || '').localeCompare(String(a.erstellt || a.geaendert || '')));
  const mitE = L.some(x => x.erstellt), mitQ = L.some(x => x.quelle), mitS = L.some(x => x.signal), mitG = L.some(x => x.geaendert && String(x.geaendert) !== String(x.erstellt || ''));
  // v133: inaktive Vermessung in MyJohnDeere aktiv setzen (Auftrag an den NAS-Dienst ab v64; braucht die Grenz-ID aus dem Abgleich)
  const canAkt = !!(f.jdId && Auth.configured() && Auth.hasSession()), mitA = canAkt && L.some(x => x.id && !x.aktiv && !x.archiviert);
  const aktCell = x => !mitA ? '' : `<td>${x.id && !x.aktiv && !x.archiviert ? (GRZ_PENDING.has(x.id) ? '<span class="nr">wird aktiv gesetzt …</span>' : `<button type="button" class="btn mini" data-act="grzAktiv" data-id="${esc(f.id)}" data-gid="${esc(x.id)}" title="In MyJohnDeere als aktive Feldgrenze setzen (die bisher aktive wird inaktiv)">Aktiv setzen</button>`) : ''}</td>`;
  return `<div class="grzwrap"><table class="btab kv grz"><thead><tr><th>Vermessung</th><th class="n">Fläche</th><th class="n">bearbeitbar</th>${mitQ ? '<th>Quelle</th>' : ''}${mitS ? '<th>Signal</th>' : ''}${mitE ? '<th>Erstellt</th>' : ''}${mitG || !mitE ? '<th>Geändert</th>' : ''}${mitA ? '<th></th>' : ''}</tr></thead><tbody>
    ${L.map(x => `<tr class="${x.aktiv ? 'grz-akt' : ''}${x.archiviert ? ' grz-arch' : ''}" data-gsel="${esc(x.id || x.name || '')}"><td>${esc(x.name || '(ohne Namen)')}${x.aktiv ? ' <span class="badge geplant">aktiv</span>' : ''}${x.archiviert ? ' <span class="nr">archiviert</span>' : ''}</td>
      <td class="n">${x.ha != null ? fmtNum(x.ha) + ' ha' : ''}</td><td class="n">${x.bha != null ? fmtNum(x.bha) + ' ha' : ''}</td>
      ${mitQ ? `<td title="${esc(x.quelle || '')}">${esc(grzQuelle(x.quelle))}</td>` : ''}${mitS ? `<td title="${esc(x.signal || '')}">${x.signal ? `<span class="sig ${grzRtk(x.signal) ? 'sig-rtk' : ''}">${esc(grzSignal(x.signal))}</span>` : ''}</td>` : ''}
      ${mitE ? `<td>${dd(x.erstellt)}</td>` : ''}${mitG || !mitE ? `<td>${x.geaendert && String(x.geaendert) !== String(x.erstellt || '') ? dd(x.geaendert) : ''}</td>` : ''}${aktCell(x)}</tr>`).join('')}</tbody></table></div>${grzArchLink(f, arch)}
    ${!mitE || !mitS ? `<p class="nr" style="margin-top:6px">${!mitS ? 'Signaltyp' : ''}${!mitS && !mitE ? ' und ' : ''}${!mitE ? 'Erstellungsdatum' : ''}: ${L.some(x => 'signal' in x) || mitE ? 'liefert MyJohnDeere für dieses Feld nicht.' : 'kommt mit dem NAS-Dienst ab Version 48.'}</p>` : ''}`;
}
// Eigenes Fenster «Vermessungen» (Klick auf das Feld in den Listen von Bericht und Abrechnung)
function grenzenDialog(fe, lbl, kunde) {
  const n = fe && fe.grenzen ? grzSicht(fe.grenzen).length : 0, na = fe ? grzArchN(fe.grenzen) : 0;
  const kopf = `<table class="btab kv">${kunde ? `<tr><td class="nr">Kunde</td><td>${esc(kunde)}</td></tr>` : ''}<tr><td class="nr">Feld</td><td>${esc(fe ? fe.name : lbl)}</td></tr>
    ${fe && fe.flaeche != null ? `<tr><td class="nr">Fläche (Stammdaten)</td><td>${fmtNum(fe.flaeche)} ha</td></tr>` : ''}${n || na ? `<tr><td class="nr">Vermessungen</td><td>${n}${na ? ` <span class="nr">(+ ${na} archiviert)</span>` : ''}</td></tr>` : ''}</table>`;
  Dlg.open(`Vermessungen – ${fe ? fe.name : lbl || 'Feld'}`, `${kopf}<div style="margin-top:12px">${grenzenHtml(fe)}</div>`, `${fe && fe.jdId ? `<button type="button" class="btn" data-act="jdOc" data-k="feld" data-id="${fe.id}" title="Feld im John Deere Operations Center öffnen (Name wird kopiert)">↗ MyJohnDeere</button>` : ''}<span class="spacer"></span><button type="button" class="btn" data-act="close">Schliessen</button>`, () => true);
}

// Kundenkarte: Feld antippen klappt die Vermessungen auf/zu
function feldGrzToggle(fid) {
  const box = document.getElementById('grz-' + fid); if (!box) return;
  if (box.hidden) box.innerHTML = grenzenHtml(feldById(fid));
  box.hidden = !box.hidden; box.closest('.feldrow')?.classList.toggle('grzopen', !box.hidden);
}

// v134: eigenständiges Programm IM-Applikationskarten mit Kunde und Feld öffnen (fid = MyJohnDeere-Feld-ID → dort exakte Namen und aktive Grenze)
function appKarteOpen(fd) {
  const k = Store.get('kunden', fd.kunde), q = new URLSearchParams();
  if (k) q.set('kunde', k.name); q.set('feld', fd.name); if (fd.jdId) q.set('fid', fd.jdId);
  window.open(new URL('applikationskarte/?' + q, location.href).href, 'im-applikationskarten');
}
const GRZ_PENDING = new Set();
async function grzAktivSetzen(el, fid) {
  const f = feldById(fid), g = f && (f.grenzen || []).find(x => x.id === el.dataset.gid);
  if (!f || !g || !f.jdId) return;
  if (!await frage(`Vermessung «${g.name || '(ohne Namen)'}» beim Feld «${f.name}» in MyJohnDeere als aktive Feldgrenze setzen?\n\nDie bisher aktive Vermessung wird dabei inaktiv.`)) return;
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    await Drive.writeJson(`/jd-upload/${id}.json`, { id, art: 'grenze-status', at: new Date().toISOString(), von: 'IM-Verwaltung ' + APP_VERSION, name: g.name || f.name, feld: f.name, feldId: f.jdId, grenzeId: g.id, aktiv: true });
  } catch (e) { toast(e.auth ? 'Zuerst mit Dropbox verbinden (Mehr › Dropbox)' : 'Senden fehlgeschlagen: ' + e.message, 5000); return; }
  GRZ_PENDING.add(g.id);
  const host = el.closest('.grzhost'); if (host) host.outerHTML = grenzenHtml(f, host.dataset.arch === '1');
  toast('Gesendet – der NAS-Dienst setzt die Vermessung in der nächsten Minute aktiv.', 5000);
  // Rückmeldung des NAS-Dienstes abholen (Statusdatei), danach den neuen Stand aus jd-sync.json übernehmen
  let n = 0;
  const poll = async () => {
    let r = null; try { r = await Drive.readJson(`/jd-upload/${id}.status.json`); } catch { }
    if (r) {
      GRZ_PENDING.delete(g.id);
      try { await Drive.req('https://api.dropboxapi.com/2/files/delete_v2', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: `/jd-upload/${id}.status.json` }) }); } catch { }
      toast((r.status === 'ok' ? '✓ ' : 'Fehler: ') + (r.meldung || ''), 7000);
      if (r.status === 'ok') { let m = 0; const p2 = async () => { const before = Store.cfg().jdStand; await jdAuto(); if (Store.cfg().jdStand === before && ++m < 8) setTimeout(p2, 60000); }; setTimeout(p2, 60000); }
      App.render(); return;
    }
    if (++n < 30) setTimeout(poll, 30000); else { GRZ_PENDING.delete(g.id); toast('Keine Antwort vom NAS-Dienst – läuft jd-sync ab Version 64?', 6000); }
  };
  setTimeout(poll, 45000);
}
function grzArchToggle(el) {
  const host = el.closest('.grzhost'); if (!host) return;
  const f = feldById(host.dataset.fid); if (!f) return;
  host.outerHTML = grenzenHtml(f, host.dataset.arch !== '1');
}

/* ---------- Knopf «In MyJohnDeere öffnen» (nur öffnen, im Planer wird in John Deere nichts geändert) ---------- */
// John Deere veröffentlicht keine festen Direktlinks ins Operations Center. Standard: Startseite öffnen und den Namen in die
// Zwischenablage kopieren (dort in die Suche einfügen). Unter Mehr › Einstellungen lässt sich eine eigene Adresse mit Platzhaltern hinterlegen.
const JD_OC = 'https://operationscenter.deere.com/';
function jdOcUrl(kind, id) {
  const c = Store.cfg(), e = encodeURIComponent;
  const f = kind === 'feld' ? feldById(id) : null, k = kind === 'feld' ? (f && Store.get('kunden', f.kunde)) : Store.get('kunden', id);
  const tpl = ((kind === 'feld' ? c.jdOcFeld : c.jdOcKunde) || '').trim() || JD_OC;
  return { url: tpl.replace(/\{org\}/g, e(c.jdOrgId || '')).replace(/\{kunde\}/g, e(k?.jdId || '')).replace(/\{feld\}/g, e(f?.jdId || '')).replace(/\{name\}/g, e((f || k)?.jdName || (f || k)?.name || '')),
    name: (f || k)?.jdName || (f || k)?.name || '' };
}
function jdOcOpen(kind, id) {
  const { url, name } = jdOcUrl(kind, id);
  window.open(url, '_blank', 'noopener');
  if (name) { try { navigator.clipboard.writeText(name).then(() => toast(`«${name}» kopiert – im Operations Center in die Suche einfügen`), () => {}); } catch { } }
}
function jdOcPanel() {
  const c = Store.cfg();
  return `<div class="panel"><h2>MyJohnDeere Operations Center</h2>
    <p class="nr" style="margin-top:0">Knopf «↗ MyJohnDeere» bei Kunden und Feldern: öffnet das Operations Center und kopiert den Namen in die Zwischenablage (dort in die Suche einfügen). Im Planer wird in John Deere nichts geändert.
      Wer einen Direktlink möchte: im Operations Center einen Kunden bzw. ein Feld öffnen, die Adresse kopieren und die Nummern darin durch Platzhalter ersetzen –
      <code>{org}</code> Organisation${c.jdOrgId ? ` (${esc(c.jdOrgId)})` : ''}, <code>{kunde}</code> Kunden-ID, <code>{feld}</code> Feld-ID, <code>{name}</code> Name. Leer = Startseite.</p>
    <label class="fld"><span>Adresse für Kunden</span><input class="input" data-in="jdOcKunde" value="${esc(c.jdOcKunde || '')}" placeholder="${JD_OC}"></label>
    <label class="fld"><span>Adresse für Felder</span><input class="input" data-in="jdOcFeld" value="${esc(c.jdOcFeld || '')}" placeholder="${JD_OC}"></label>
  </div>`;
}
/* ================= JD-Arbeitsbericht: Arbeitsgänge aus MyJohnDeere auswerten =================
   Quelle: «jd-arbeiten.json» im Dropbox-Ordner (vom NAS-Dienst jd-sync). Vorerst ohne Verknüpfung zu den Planungsdaten. */
const JDB_ART = { seeding: 'Säen', application: 'Pflanzenschutz / Düngung', harvest: 'Ernte', tillage: 'Bodenbearbeitung', fertilizing: 'Düngung', mowing: 'Mähen', baling: 'Pressen' };
const JDB_MACH = { combine: 'Mähdrescher', tractor: 'Traktor', sprayer: 'Feldspritze', windrower: 'Schwader', forageHarvester: 'Feldhäcksler' };
const JDB_CROP = { CORN: 'Mais', CORN_WET: 'Mais', CORN_SILAGE: 'Silomais', SILAGE_CORN: 'Silomais', WHEAT: 'Weizen', WHEAT_WINTER: 'Winterweizen', WHEAT_SPRING: 'Sommerweizen', WINTER_WHEAT: 'Winterweizen', SPRING_WHEAT: 'Sommerweizen',
  BARLEY: 'Gerste', BARLEY_WINTER: 'Wintergerste', BARLEY_SPRING: 'Sommergerste', WINTER_BARLEY: 'Wintergerste', SPRING_BARLEY: 'Sommergerste', TRITICALE: 'Triticale', RYE: 'Roggen', OATS: 'Hafer', SPELT: 'Dinkel',
  CANOLA: 'Raps', RAPESEED: 'Raps', RAPESEED_WINTER: 'Winterraps', WINTER_RAPESEED: 'Winterraps', SOYBEANS: 'Soja', SUNFLOWERS: 'Sonnenblumen', SUGAR_BEETS: 'Zuckerrüben', SUGARBEETS: 'Zuckerrüben', SUGAR_BEET: 'Zuckerrüben', SUGARBEET: 'Zuckerrüben',
  POTATOES: 'Kartoffeln', PEAS: 'Erbsen', FIELD_BEANS: 'Ackerbohnen', GRASS: 'Gras', ALFALFA: 'Luzerne', CLOVER: 'Klee', FALLOW: 'Brache', COVER_CROP: 'Zwischenfrucht',
  WHEAT_EURO_WTR: 'Winterweizen', WHEAT_EURO_SPR: 'Sommerweizen', WHEAT_HRD_RD_SPR: 'Sommerweizen', WHEAT_HRD_RD_WTR: 'Winterweizen', BARLEY_EURO_WTR: 'Wintergerste', BARLEY_EURO_SPR: 'Sommergerste',
  GRASS_SEEDS: 'Gras', GRASS_CLOVER: 'Kleegras', RAPE_SEED: 'Raps', RAPE_SEED_E_OIL: 'Raps', PHACELIA: 'Phacelia', MUSTARD: 'Senf', TRITICALE_EURO: 'Triticale', PEAS_EURO: 'Eiweisserbsen', PEAS_FIELD: 'Erbsen',
  LUPINS: 'Lupinen', OATS_EURO: 'Hafer', RYE_EURO: 'Roggen', SPELT_EURO: 'Dinkel', CORN_EURO: 'Mais', UNSPECIFIED_CROP: '' };
const jdbCrop = c => !c ? '' : String(c).toUpperCase() in JDB_CROP ? JDB_CROP[String(c).toUpperCase()] : String(c).replace(/_/g, ' ').toLowerCase().replace(/^\w/, x => x.toUpperCase());
const jdbVal = x => x == null ? null : typeof x === 'number' ? x : x.valueAsDouble ?? x.value ?? null;
const jdbUnit = x => !x || typeof x !== 'object' ? '' : String(x.unitId || x.unit || '').replace(/1(ha|ac)-1$/, '/$1').replace(/^seeds/, 'Korn').replace(/^prcnt$/, '%').replace(/^mm$/, 'mm');
const jdbFmt = x => { const v = jdbVal(x); return v == null ? '' : `${fmtNum(Math.round(v * 100) / 100)} ${jdbUnit(x)}`.trim(); };
function jdbHa(x) { const v = jdbVal(x); if (v == null) return null; const u = String((x && (x.unitId || x.unit)) || 'ha').toLowerCase(); const ha = u === 'ac' ? v * 0.40468564 : (u === 'm2' || u === 'sqm') ? v / 10000 : v; return Math.round(ha * 100) / 100; }
const jdbNames = v => (Array.isArray(v) ? v : v ? [v] : []).map(x => typeof x === 'string' ? x : x && (x.name || x.displayName || x.vin || x.serialNumber || '')).filter(Boolean);
const JDB_KEYS = { area: 'Fläche', averageYield: 'Ø Ertrag', totalYield: 'Ertrag total', averageMaterial: 'Ø Menge', totalMaterial: 'Menge total', averageMoisture: 'Ø Feuchte', averageDepth: 'Ø Tiefe', averageSpeed: 'Ø Geschwindigkeit', wetMass: 'Nassmasse', averageWetMass: 'Ø Nassmasse', dryMass: 'Trockenmasse', averageTargetRate: 'Ø Sollmenge', productTotals: 'Produkte', varietyTotals: 'Sorten', cropName: 'Kultur' };
const JDB_MNAME = { HarvestYieldResult: 'Ertrag', HarvestMoistureResult: 'Feuchte', ApplicationRateResult: 'Ausbringung', SeedingRateResult: 'Saat', TillageDepthResult: 'Bodenbearbeitung', TillageSpeedResult: 'Geschwindigkeit' };
const JDB_SKIP = new Set(['@type', 'measurementName', 'measurementCategory', 'links', 'productTotals', 'varietyTotals', 'id']);
// Fläche wie JD_Arbeitsbericht 1.14: Ergebnis-Messungen (…Result) bevorzugt, sonst grösste Produkt-/Sortensumme
const JDB_HA = { ha: 1, ac: 0.40468564224, m2: 0.0001, 'm^2': 0.0001, sqm: 0.0001, a: 0.01, km2: 100 };
const jdbHa1 = a => { if (!a || typeof a !== 'object') return null; const v = a.valueAsDouble ?? a.value; if (v == null || isNaN(+v)) return null; const f = JDB_HA[String(a.unitId || a.unit || 'ha').trim().toLowerCase()]; return f == null ? null : +v * f; };
function jdbMeasArea(ms) {
  let best = null;
  for (const m of ms || []) {
    if (!m || typeof m !== 'object') continue;
    let a = jdbHa1(m.area);
    if (a == null) { const n = ['applicationProductTotals', 'productTotals', 'varietyTotals'].flatMap(k => (m[k] || []).map(t => t && (jdbHa1(t.area) || jdbHa1(t.appliedArea)))).filter(x => x != null); a = n.length ? Math.max(...n) : null; }
    if (a == null) continue;
    const prio = String(m.measurementName || '').endsWith('Result') ? 0 : 1;
    if (!best || prio < best[0] || (prio === best[0] && a > best[1])) best = [prio, a];
  }
  return best ? best[1] : null;
}
// Produkte inkl. Tankmischungen, Platzhalter («---», «unknown») weglassen
const JDB_PH = new Set(['', '---', '--', '-', 'unknown', 'unbekannt']);
function jdbCollect(items, out) {
  for (const p of (Array.isArray(items) ? items : items ? [items] : [])) {
    if (!p || typeof p !== 'object') { if (typeof p === 'string' && !JDB_PH.has(p.trim().toLowerCase())) out.push({ n: p }); continue; }
    const n = p.name || p.product?.name; if (n && !JDB_PH.has(String(n).trim().toLowerCase())) out.push({ n: String(n), r: p.averageMaterial ? jdbFmt(p.averageMaterial) : '' });
    for (const sub of ['components', 'tankMixComponents', 'products']) if (Array.isArray(p[sub])) jdbCollect(p[sub], out);
  }
}
function jdbCrops(raw, ms) {
  const found = [];
  const from = o => { if (!o || typeof o !== 'object') return; for (const k of ['cropName', 'treatedCropName', 'crop', 'cropType']) { const v = o[k]; if (typeof v === 'string' && v) found.push(v); else if (v && typeof v === 'object') { const n = v.name || v.displayName || v.id; if (n) found.push(String(n)); } } for (const k of ['varieties', 'varietyTotals']) (o[k] || []).forEach(from); };
  from(raw); (ms || []).forEach(from);
  return [...new Set(found.map(jdbCrop).filter(Boolean))].join(', ');
}
// Gesamtmenge je Produkt aus den Ergebnis-Messungen (…Result): Pflanzenschutz/Dünger je Produkt (bei Tankmischungen je Komponente, ohne Trägerstoff),
// Saatgut je Sorte bzw. gesamt, Ernte als Ertrag. Sollwerte (…Target) werden nicht verwendet.
function jdbGesamt(ms) {
  const res = (ms || []).filter(m => m && (m.measurementCategory === 'Result' || /Result$/.test(m.measurementName || '')));
  const out = new Map(), add = (n, x) => { const v = jdbVal(x); if (v == null || !(v > 0) || !n) return; const k = String(n).trim(); if (JDB_PH.has(k.toLowerCase())) return; if (!out.has(k)) out.set(k, jdbFmt(x)); };
  for (const m of res) {
    for (const ap of [...(m.applicationProductTotals || []), ...(m.productTotals || [])]) {
      const comps = (ap.productTotals || []).filter(p => p && !p.carrier);
      if (comps.length > 1) comps.forEach(p => add(p.name, p.totalMaterial)); else add(ap.name || comps[0]?.name, ap.totalMaterial || comps[0]?.totalMaterial);
    }
    for (const v of (m.varietyTotals || [])) add(v.name, v.totalMaterial);
  }
  if (!out.size) for (const m of res) {
    if (/^Seeding/.test(m.measurementName || '') && m.totalMaterial) add('Saatgut', m.totalMaterial);
    if (m.measurementName === 'HarvestYieldResult') add('Ertrag', m.wetMass || m.yield || m.totalYield);
  }
  return [...out].map(([n, v]) => `${n} ${v}`).join(', ');
}
// einen Arbeitsgang aus der Datei in eine Berichtszeile umwandeln (robust gegen unterschiedliche Strukturen)
function jdbRow(o) {
  const raw = o.raw || {}, ms = Array.isArray(o.measurements) ? o.measurements : [], ex = o.extra || {};
  const exOf = re => Object.entries(ex).filter(([k]) => re.test(k)).flatMap(([, v]) => jdbNames(v));
  const nas = o.flaeche != null && o.flaecheQuelle !== 'Feldgrenze'; // Feldgrenze wird nicht als Ersatz verwendet
  const mArea = jdbMeasArea(ms), haV = nas ? o.flaeche : mArea != null ? mArea : jdbHa(raw.area) ?? null;
  const quelle = nas ? (o.flaecheQuelle || '') : haV != null ? 'Maschine' : '';
  const pl = []; jdbCollect(raw.products, pl); jdbCollect(raw.product, pl); jdbCollect(raw.tillageProducts, pl);
  ms.forEach(m => { jdbCollect(m.applicationProductTotals, pl); jdbCollect(m.productTotals, pl); });
  exOf(/product|tankmix/i).forEach(n => pl.push({ n }));
  const seenP = new Map(); pl.forEach(p => { const k = p.n.toLowerCase(); if (!seenP.has(k) || (!seenP.get(k).r && p.r)) seenP.set(k, p); });
  const prodTxt = [...seenP.values()].map(p => p.r ? `${p.n} ${p.r}` : p.n).join(', ');
  const sl = []; jdbCollect(raw.varieties, sl); ms.forEach(m => jdbCollect(m.varietyTotals, sl)); exOf(/variet/i).forEach(n => sl.push({ n }));
  const sorten = [...new Set(sl.map(x => x.n))];
  const crop = jdbCrops(raw, ms);
  const mach = o.machines && o.machines.length ? o.machines : [...new Set([...exOf(/machine|equipment|implement/i), ...jdbNames(raw.machines)])];
  const fahrer = [...new Set([...exOf(/operator/i), ...jdbNames(raw.operators)])];
  const rateM = ms.find(m => m.averageYield || m.averageMaterial || m.averageDepth);
  const rate = rateM ? jdbFmt(rateM.averageYield || rateM.averageMaterial || rateM.averageDepth) : '';
  const start = o.start || raw.startDate || '', end = o.end || raw.endDate || '';
  const dauer = start && end ? Math.max(0, (Date.parse(end) - Date.parse(start)) / 36e5) : null;
  const details = ms.map(m => ({ n: JDB_MNAME[m.measurementName] || m.measurementName || m['@type'] || 'Messwerte', v: Object.entries(m).filter(([k, v]) => !JDB_SKIP.has(k) && v != null)
    .map(([k, v]) => [JDB_KEYS[k] || k, typeof v === 'object' && !Array.isArray(v) ? jdbFmt(v) || JSON.stringify(v).slice(0, 80) : Array.isArray(v) ? jdbNames(v).join(', ') || `${v.length} Einträge` : String(v)]).filter(([, v]) => v) }));
  const type = o.type || raw.fieldOperationType || '';
  return { id: o.id, fid: o.field || '', d: String(start).slice(0, 10), start, end, dauer, type, arbeit: JDB_ART[type] || type || '–',
    // v122: Standardfläche = bedeckte Fläche (Bedeckungskarte ohne Überlappungen); Maschinenfläche nur noch zur Information (haM)
    kunde: o.clientName || '', feld: o.fieldName || '', ha: o.haB != null ? Math.round(o.haB * 100) / 100 : null,
    haM: haV != null && quelle !== 'Bedeckungskarte' ? Math.round(haV * 100) / 100 : null, quelle, grzB: !!o.grzB, /* Ersatzwert aus der Bedeckungskarte ist keine Maschinenfläche */ maschine: mach.join(', ') || JDB_MACH[o.machineType || raw.adaptMachineType] || o.machineType || raw.adaptMachineType || '',
    fahrer: fahrer.join(', '), kultur: crop, produkte: prodTxt, sorten: sorten.join(', '), menge: rate, gesamt: jdbGesamt(ms), saison: o.cropSeason || raw.cropSeason || '', details };
}
const JDB_KEY = 'lp_jdb';
function jdbCache(rows, meta) { try { localStorage.setItem(JDB_KEY, JSON.stringify({ meta, rows })); } catch { } }
function jdbFromCache() { try { const c = JSON.parse(localStorage.getItem(JDB_KEY) || 'null'); if (c && Array.isArray(c.rows)) { App.jdb.rows = c.rows; App.jdb.meta = c.meta; return true; } } catch { } return false; }
/* ---------- Pflanzenschutzmittel (Produkte aus den Stammdaten des Moduls Spritzen): nur Name, keine Gesamtmenge ---------- */
const jdbPk = s => norm(s).replace(/[^a-z0-9äöü]/g, '');
let _psmV = -1, _psmSet = null;
function isPsm(name) {
  if (_psmV !== Store.v || !_psmSet) { _psmSet = new Set(Store.all('produkte').filter(p => p.name).map(p => jdbPk(p.name)).filter(Boolean)); _psmV = Store.v; }
  const k = jdbPk(name); if (!k) return false; if (k === 'psm' || _psmSet.has(k)) return true;
  if (k.length < 4) return false;
  for (const x of _psmSet) if (x.length >= 4 && (k.startsWith(x) || x.startsWith(k))) return true;
  return false;
}
// «Name Menge» zerlegen; bei Produkten muss die Menge eine Einheit pro Fläche haben (z.B. l/ha)
const jdbSplit = (t, perHa) => String(t || '').split(', ').filter(Boolean).map(x => { const m = /^(.*?)\s+(-?[\d'.,]+\s*\S*)$/.exec(x); return m && (!perHa || m[2].includes('/')) ? { n: m[1], v: m[2] } : { n: x, v: '' }; });
const jdbProdTxt = r => jdbSplit(r.produkte, true).map(p => isPsm(p.n) || !p.v ? p.n : `${p.n} ${p.v}`).join(', ');
const jdbGesTxt = r => jdbSplit(r.gesamt).filter(g => !isPsm(g.n)).map(g => g.v ? `${g.n} ${g.v}` : g.n).join(', ');
function jdbApply(d, src) {
  if (!d || d.format !== 'jd-arbeiten' || !Array.isArray(d.operations)) { toast('Keine gültige Datei mit Arbeitsdaten (jd-arbeiten.json)'); return false; }
  const all = d.operations.map(jdbRow).filter(r => r.d);
  // v138: MyJohnDeere liefert denselben Arbeitsgang teils doppelt (gleiche Art, Zeit, Kunde, Feld; nur einer mit Bedeckungskarte) → nur einen behalten
  const best = new Map(), alias = {}, sc = r => (r.ha != null ? 4 : 0) + (r.grzB ? 2 : 0) + (jdbAbr(r.id) ? 1 : 0);
  for (const r of all) {
    if (!r.start || !r.end) { best.set(r.id, r); continue; }
    const k = [r.type, r.start, r.end, norm(r.kunde), r.fid || norm(r.feld)].join('|'), b = best.get(k);
    if (!b) best.set(k, r); else if (sc(r) > sc(b)) { alias[b.id] = r.id; best.set(k, r); } else alias[r.id] = b.id;
  }
  for (const [a, b] of Object.entries(alias)) { let t = b; while (alias[t]) t = alias[t]; alias[a] = t; }
  const rows = [...best.values()], dup = all.length - rows.length;
  // Markierung «abgerechnet» und Korrekturen eines weggelassenen Doppels auf den behaltenen Arbeitsgang übertragen
  const mig = []; for (const [a, b] of Object.entries(alias)) {
    const ab = Store.get('einstellungen', 'jdabr-' + a), kb = Store.get('einstellungen', 'jdkorr-' + a);
    if (ab && !Store.get('einstellungen', 'jdabr-' + b)) mig.push({ ...ab, id: 'jdabr-' + b });
    if (kb && !Store.get('einstellungen', 'jdkorr-' + b)) mig.push({ ...kb, id: 'jdkorr-' + b });
  }
  if (mig.length) setTimeout(() => Store.putMany('einstellungen', mig), 0);
  App.jdb.rows = rows; App.jdb.meta = { stand: d.stand, org: d.org?.name || '', seit: d.seit, src, n: rows.length, dup, alias, dienst: d.dienst || '', bedeckung: d.bedeckung || null };
  jdbCache(rows, App.jdb.meta); return true;
}
async function jdbLoad(silent) {
  bedGrzCache = null; fgGeoCache = null; // virtuelle Feldgrenzen / Vermessungs-Geometrie beim nächsten Öffnen neu holen
  const J = App.jdb;
  if (!Auth.configured() || !Auth.hasSession()) { if (!silent) toast('Zuerst mit Dropbox verbinden (Mehr › Dropbox)'); return; }
  J.loading = true; if (App.view === 'jdbericht' || App.view === 'abrechnung') App.render();
  try { const d = await Drive.readJson('/jd-arbeiten.json'); if (d) { if (jdbApply(d, 'Dropbox') && !silent) toast(`${App.jdb.rows.length} Arbeitsgänge geladen`); } else if (!silent) toast('Im Dropbox-Ordner liegt noch keine «jd-arbeiten.json»'); }
  catch (e) { if (!silent) toast('Laden fehlgeschlagen: ' + e.message, 5000); }
  J.loading = false; J.tried = true; if (App.view === 'jdbericht' || App.view === 'abrechnung') App.render();
}
async function jdbFile() {
  const file = await pickFile('.json,application/json'); if (!file) return;
  try { if (jdbApply(JSON.parse(await readText(file)), file.name)) { toast(`${App.jdb.rows.length} Arbeitsgänge geladen`); App.render(); } } catch { toast('Datei konnte nicht gelesen werden'); }
}
function jdbPreset(v) {
  const J = App.jdb, t = new Date(), y = t.getFullYear();
  if (v === 'jahr') { J.von = `${y}-01-01`; J.bis = todayIso(); }
  else if (v === 'vorjahr') { J.von = `${y - 1}-01-01`; J.bis = `${y - 1}-12-31`; }
  else if (v === '30') { J.von = isoDate(addDays(t, -30)); J.bis = todayIso(); }
  else if (v === 'woche') { J.von = isoDate(addDays(t, -((t.getDay() + 6) % 7))); J.bis = todayIso(); }
  else if (v === 'alle') { J.von = ''; J.bis = ''; }
  App.render();
}
/* ---------- Filter mit Mehrfachauswahl: J.k, J.a, J.f, J.m, J.c sind Listen (leer = alle) ---------- */
const JDB_MS = { k: ['kunde', 'Kunde', 'Alle Kunden'], a: ['arbeit', 'Arbeit', 'Alle Arbeiten'], f: ['feld', 'Feld', 'Alle Felder'], m: ['maschine', 'Maschine', 'Alle Maschinen'], c: ['kultur', 'Kultur', 'Alle Kulturen'] };
const jdbArr = v => Array.isArray(v) ? v : v ? [v] : [];
function jdbFilter(J, skip = '') {
  const q = norm(J.q), ok = (key, val) => skip === key || !jdbArr(J[key]).length || jdbArr(J[key]).includes(val);
  return r => (!J.von || r.d >= J.von) && (!J.bis || r.d <= J.bis)
    && ok('k', r.kunde) && ok('a', r.arbeit) && ok('f', r.feld) && ok('c', r.kultur)
    && (skip === 'm' || !jdbArr(J.m).length || r.maschine.split(', ').some(x => jdbArr(J.m).includes(x)))
    && (!+J.minHa || r.ha == null || r.ha >= +J.minHa)
    && (J.bed === 'alle' || r.ha != null) // ohne Bedeckung standardmässig ausgeblendet (v122)
    && (!J.ab || (J.ab === 'ja') === !!jdbAbr(r.id))
    && (!q || [r.kunde, r.feld, r.arbeit, r.maschine, r.kultur, r.produkte, r.sorten, r.fahrer].join(' ').toLowerCase().includes(q));
}
const JDB_GRP = [['', 'keine'], ['kunde', 'Kunde'], ['arbeit', 'Arbeit'], ['maschine', 'Maschine'], ['feld', 'Feld'], ['kultur', 'Kultur'], ['monat', 'Monat']];
const jdbGroupKey = (r, g) => g === 'monat' ? r.d.slice(0, 7) : (r[g] || '');
const jdbGroupLabel = (k, g) => g === 'monat' && k ? `${MONATE_LANG[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : (k || '–');
const jdbList = () => { const J = App.jdb; return (J.rows || []).filter(jdbFilter(J)).sort((a, b) => J.sort === 'asc' ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)); };
const jdbHaSum = l => r2(l.reduce((s, r) => s + (r.ha || 0), 0));
/* ---------- v137: Korrektur eines Arbeitsgangs (Kunde, Feld, Kultur) – nur in der IM-Verwaltung, MyJohnDeere bleibt unverändert ----------
   Gespeichert in «einstellungen» als jdkorr-<Arbeitsgang-ID> (synchronisiert), nur die geänderten Werte; Original in r._o. */
const JDB_KORR = 'jdkorr-';
const jdbKorr = id => Store.get('einstellungen', JDB_KORR + id);
var _korrV = -1, _korrRows = null;
function jdbKorrSync() {
  const rows = App.jdb && App.jdb.rows; if (!rows || (_korrV === Store.v && _korrRows === rows)) return;
  _korrV = Store.v; _korrRows = rows;
  for (const r of rows) {
    if (!r._o) r._o = { kunde: r.kunde, feld: r.feld, fid: r.fid, kultur: r.kultur };
    const k = jdbKorr(r.id), o = r._o, v = key => k && k[key] != null ? k[key] : o[key];
    r.kunde = v('kunde'); r.feld = v('feld'); r.fid = v('fid'); r.kultur = v('kultur'); r.korr = k ? 1 : 0;
  }
}
const jdbKundeOf = r => Store.all('kunden').find(k => norm(k.jdName || k.name) === norm(r.kunde) || norm(k.name) === norm(r.kunde)) || null;
function jdbKorrDialog(id, back) {
  jdbKorrSync();
  const r = (App.jdb.rows || []).find(x => x.id === id); if (!r) return;
  const o = r._o || r, k0 = jdbKundeOf(r), dd = fmtDate(r.d, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const kunden = Store.all('kunden').filter(k => k.aktiv !== false || (k0 && k.id === k0.id)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
  const kul = [...new Set([...kuExactNames(), ...(App.jdb.rows || []).map(x => x.kultur).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'de'));
  const body = `<p class="nr" style="margin-top:0">${esc(r.arbeit)} vom ${esc(dd)}${r.maschine ? ' · ' + esc(r.maschine) : ''}${r.ha != null ? ' · ' + fmtNum(r.ha) + ' ha' : ''}</p>
    <table class="btab kv"><tr><td class="nr">MyJohnDeere</td><td>${esc(o.kunde || '–')} · ${esc(o.feld || '–')} · ${esc(o.kultur || '–')}</td></tr></table>
    <label class="fld"><span>Kunde</span><select name="kunde" class="input" required>${k0 ? '' : `<option value="" selected>— ${esc(r.kunde || 'unbekannt')} (nicht in den Stammdaten) —</option>`}${kunden.map(k => `<option value="${k.id}" ${k0 && k.id === k0.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
    <label class="fld"><span>Feld</span><select name="feld" class="input"></select></label>
    <label class="fld"><span>Kultur</span><input name="kultur" class="input" list="jdkorr-kul" value="${esc(r.kultur || '')}" autocomplete="off"><datalist id="jdkorr-kul">${kul.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
    <p class="nr">Die Änderung gilt nur in der IM-Verwaltung (Bericht, Abrechnung, Auswertungen). In MyJohnDeere bleibt der Arbeitsgang unverändert – dort bei Bedarf von Hand korrigieren.</p>`;
  const foot = `${r.korr ? '<button type="button" class="btn" data-korr="reset">Auf MyJohnDeere zurücksetzen</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-act="close">Abbrechen</button><button type="submit" class="btn primary">Speichern</button>`;
  const ask = (lines, reset) => frage(`${reset ? 'Korrektur entfernen und wieder die Angaben aus MyJohnDeere verwenden?' : 'Arbeitsgang wirklich ändern?'}\n\n${r.arbeit} vom ${dd}\n${lines.join('\n')}\n\nGilt nur in der IM-Verwaltung – MyJohnDeere bleibt unverändert.`);
  Dlg.open('Arbeitsgang korrigieren', body, foot, async fd => {
    const kid = fd.get('kunde'), kk = kid ? Store.get('kunden', kid) : null, fe = fd.get('feld') ? feldById(fd.get('feld')) : null;
    const neu = { kunde: kk ? (kk.jdName || kk.name) : r.kunde, feld: fe ? (fe.jdName || fe.name) : (fd.get('feld') === '' && kk && (!k0 || kk.id !== k0.id) ? '' : r.feld), fid: fe ? (fe.jdId || '') : (fd.get('feld') === '' && kk && (!k0 || kk.id !== k0.id) ? '' : r.fid), kultur: String(fd.get('kultur') || '').trim() };
    const lab = { kunde: 'Kunde', feld: 'Feld', kultur: 'Kultur' };
    const lines = ['kunde', 'feld', 'kultur'].filter(x => norm(neu[x]) !== norm(r[x])).map(x => `${lab[x]}: ${r[x] || '–'} → ${neu[x] || '–'}`);
    if (!lines.length) { toast('Keine Änderung'); return; }
    if (!(await ask(lines))) return false;
    const rec = { id: JDB_KORR + id, jdkorr: true, am: todayIso() };
    ['kunde', 'feld', 'fid', 'kultur'].forEach(x => { if (String(neu[x] ?? '') !== String(o[x] ?? '')) rec[x] = neu[x]; });
    if (Object.keys(rec).length > 3) Store.put('einstellungen', rec); else if (r.korr) Store.put('einstellungen', { id: JDB_KORR + id, del: true });
    toast('Arbeitsgang korrigiert');
  });
  Dlg.afterSave = back || null;
  const F = Dlg.form, ks = F.querySelector('[name=kunde]'), fs = F.querySelector('[name=feld]');
  const fill = () => {
    const kid = ks.value, L = kid ? Store.all('felder').filter(f => f.kunde === kid).sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')) : [];
    const same = !kid || (k0 && kid === k0.id), cur = same ? Store.all('felder').find(f => (r.fid && f.jdId === r.fid) || norm(f.jdName || f.name) === norm(r.feld)) : null;
    fs.innerHTML = (same && !cur ? `<option value="">— ${esc(r.feld || 'kein Feld')} (unverändert) —</option>` : !same ? '<option value="">— kein Feld —</option>' : '')
      + L.map(f => `<option value="${f.id}" ${cur && f.id === cur.id ? 'selected' : ''}>${esc(f.name)}${f.flaeche != null ? ' · ' + fmtNum(f.flaeche) + ' ha' : ''}</option>`).join('');
  };
  fill(); ks.addEventListener('change', fill);
  const rb = F.querySelector('[data-korr=reset]');
  if (rb) rb.addEventListener('click', async () => {
    const lines = ['kunde', 'feld', 'kultur'].filter(x => norm(o[x]) !== norm(r[x])).map(x => `${({ kunde: 'Kunde', feld: 'Feld', kultur: 'Kultur' })[x]}: ${r[x] || '–'} → ${o[x] || '–'}`);
    if (!(await ask(lines, true))) return;
    Store.put('einstellungen', { id: JDB_KORR + id, del: true }); Dlg.close(); toast('Angaben aus MyJohnDeere wiederhergestellt'); if (back) setTimeout(back, 0);
  });
}
/* ---------- Abgerechnet: Markierung je Arbeitsgang, gespeichert in den Planer-Daten (synchronisiert) ---------- */
const JDB_ABR = 'jdabr-';
const jdbAbr = id => Store.get('einstellungen', JDB_ABR + id);
function jdbMark(ids, on) {
  const now = todayIso(), ch = [];
  ids.forEach(id => { const x = jdbAbr(id); if (on && !x) ch.push({ id: JDB_ABR + id, jdabr: true, am: now }); else if (!on && x) ch.push({ id: JDB_ABR + id, del: true }); });
  if (ch.length) Store.putMany('einstellungen', ch); else App.render();
  return ch.length;
}
/* v156: Rückfrage vor «abgerechnet» / «wieder offen» (Bericht und Abrechnung) mit Liste der Einträge */
async function abrFrage(rows, on, wort) {
  const ch = rows.filter(r => !!r.abr !== on); if (!ch.length) return true;
  const n = ch.length, nk = new Set(ch.map(r => r.kunde || '–')).size;
  const L = ch.slice(0, 12).map(r => `• ${r.d ? fmtDate(r.d, { day: '2-digit', month: '2-digit', year: '2-digit' }) : '–'} · ${r.arbeit || '–'} · ${r.kunde || '–'} · ${r.feld || '–'}${r.ha != null ? ' · ' + fmtNum(r.ha, 2) + ' ha' : ''}${r.fakt && !on ? ' · an IM-Faktura gesendet' : ''}`);
  if (n > 12) L.push(`… und ${n - 12} weitere`);
  const sum = ch.reduce((a, r) => a + (+r.ha || 0), 0);
  return frage(`${n} ${n === 1 ? wort[0] : wort[1]} von ${nk} ${nk === 1 ? 'Kunde' : 'Kunden'} ${on ? 'als abgerechnet markieren' : 'wieder auf offen stellen'}?${sum ? `\nTotal ${fmtNum(sum, 2)} ha` : ''}\n\n${L.join('\n')}${on && wort[2] ? '\n\n' + wort[2] : ''}`,
    { ok: on ? '✓ Ja, abgerechnet' : 'Ja, wieder offen', gefahr: false });
}
async function jdbMarkSel(on) {
  const S = App.jdbSel || new Set(), sel = jdbList().filter(r => S.has(r.id)), ids = sel.map(r => r.id); if (!ids.length) return;
  if (!await abrFrage(sel.map(r => ({ ...r, abr: !!jdbAbr(r.id) })), on, ['Arbeitsgang', 'Arbeitsgänge'])) return;
  const n = jdbMark(ids, on); S.clear(); App.render();
  toast(n ? `${n} ${n === 1 ? 'Arbeitsgang' : 'Arbeitsgänge'} ${on ? 'als abgerechnet markiert' : 'wieder offen'}` : `Bereits ${on ? 'abgerechnet' : 'offen'}`);
}
function jdbSelToggle(el) {
  const S = App.jdbSel || (App.jdbSel = new Set());
  if (el.dataset.in === 'jbSelAll') jdbList().slice(0, App.jdb.limit || 300).forEach(r => el.checked ? S.add(r.id) : S.delete(r.id));
  else if (el.checked) S.add(el.value); else S.delete(el.value);
  App.render();
}
function jdbSelBar(list) {
  const S = App.jdbSel || (App.jdbSel = new Set()), ids = new Set(list.map(r => r.id)); [...S].forEach(id => { if (!ids.has(id)) S.delete(id); });
  if (!S.size) return `<p class="nr" style="margin:0 0 8px">Arbeitsgänge links ankreuzen, um mehrere gleichzeitig als abgerechnet zu markieren. Spalten: Kopf ziehen = verschieben, Rand ziehen = Breite.</p>`;
  return `<div class="panel alselbar"><b>${S.size} ausgewählt</b>
    <button type="button" class="btn mini primary" data-act="jbMark" data-v="1">✓ Als abgerechnet markieren</button>
    <button type="button" class="btn mini" data-act="jbMark" data-v="0">Wieder offen</button>
    ${S.size < list.length ? `<button type="button" class="btn mini" data-act="jbSelAllList">Alle ${list.length} auswählen</button>` : ''}
    <button type="button" class="btn mini" data-act="jbSelNone">Auswahl aufheben</button></div>`;
}
/* ---------- Spalten: Reihenfolge, Breite, Sichtbarkeit (pro Gerät) ---------- */
const jdbDT = s => s ? new Date(s).toLocaleString('de-CH', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const JDB_COLS = [
  { id: 'datum', l: 'Datum', w: 80, v: r => fmtDate(r.d, { day: '2-digit', month: '2-digit', year: '2-digit' }), csv: r => r.d },
  { id: 'beginn', l: 'Beginn', w: 118, v: r => jdbDT(r.start), csv: r => jdbDT(r.start) },
  { id: 'ende', l: 'Ende', w: 118, v: r => jdbDT(r.end), csv: r => jdbDT(r.end) },
  { id: 'dauer', l: 'Dauer', w: 64, n: 1, v: r => r.dauer != null ? hrs(r.dauer) : '', csv: r => r.dauer != null ? r2(r.dauer) : '' },
  { id: 'arbeit', l: 'Arbeit', w: 130, v: r => r.arbeit },
  { id: 'kunde', l: 'Kunde', w: 150, v: r => r.kunde, html: r => `${esc(r.kunde)}${r.korr ? ' <span class="korrm" title="Von Hand korrigiert (Kunde, Feld oder Kultur) – gilt nur in der IM-Verwaltung">✎</span>' : ''}` },
  { id: 'feld', l: 'Feld', w: 130, v: r => r.feld, html: r => r.feld ? `<span class="fldlink" data-act="jbGrz" data-id="${esc(r.id)}" title="Vermessungen anzeigen">${esc(r.feld)}</span>` : '' },
  { id: 'ha', l: 'ha bedeckt', w: 84, n: 1, v: r => r.ha != null ? fmtNum(r.ha) : '', csv: r => r.ha ?? '',
    html: r => r.ha != null ? `<b title="aus der Bedeckungskarte, ohne Überlappungen (jede Stelle einmal gezählt)">${fmtNum(r.ha)}</b>` : '' },
  { id: 'haM', l: 'ha Maschine', w: 88, n: 1, v: r => r.haM != null ? fmtNum(r.haM) : '', csv: r => r.haM ?? '',
    html: r => r.haM != null ? `<span class="nr" title="Fläche der Maschine (nur zur Information, mit Überlappungen)">${fmtNum(r.haM)}</span>` : '' },
  { id: 'maschine', l: 'Maschine', w: 140, v: r => r.maschine },
  { id: 'fahrer', l: 'Fahrer', w: 120, v: r => r.fahrer },
  { id: 'kultur', l: 'Kultur', w: 110, v: r => r.kultur },
  { id: 'produkte', l: 'Produkte / Sorte', w: 220, v: r => [jdbProdTxt(r), r.sorten].filter(Boolean).join(' · ') },
  { id: 'menge', l: 'Menge/ha', w: 90, n: 1, v: r => r.menge },
  { id: 'gesamt', l: 'Gesamtmenge', w: 190, v: r => jdbGesTxt(r) },
  { id: 'abr', l: 'Abgerechnet', w: 104, v: r => { const x = jdbAbr(r.id); return x ? '✓ ' + fmtDate(x.am, { day: '2-digit', month: '2-digit', year: '2-digit' }) + (x.fakt ? ' IM-F' : '') : ''; }, html: r => { const x = jdbAbr(r.id); return x ? `<span class="badge verrechnet">✓ ${fmtDate(x.am, { day: '2-digit', month: '2-digit', year: '2-digit' })}${faktMark(x.fakt)}</span>` : '<span class="nr">offen</span>'; } }
];
// B = Fläche aus der Bedeckungskarte berechnet (NAS-Dienst, ohne Überlappungen)
const BED_MARK = '<span class="bedm" title="aus der Bedeckungskarte berechnet (ohne Überlappungen)">B</span>';
const JDB_DEF = { order: ['beginn', 'ende', 'dauer', 'arbeit', 'kunde', 'feld', 'ha', 'haM', 'maschine', 'kultur', 'produkte', 'menge', 'gesamt', 'abr'], w: {} };
function jdbColCfg() {
  let c; try { c = JSON.parse(ls('lp_jdbcols') || 'null'); } catch { c = null; }
  if (!c || !Array.isArray(c.order)) c = JSON.parse(JSON.stringify(JDB_DEF));
  c.order = c.order.map(id => id === 'haB' ? 'haM' : id); // v121 «ha bedeckt» → v122 «ha Maschine» (bedeckt ist jetzt Spalte «ha»)
  c.order = c.order.filter(id => JDB_COLS.some(x => x.id === id)); c.w = c.w || {};
  if (!(c.known || []).includes('haM') && !c.order.includes('haM')) { const i = c.order.indexOf('ha'); c.order.splice(i < 0 ? c.order.length : i + 1, 0, 'haM'); }
  if (!(c.known || []).includes('gesamt') && !c.order.includes('gesamt')) { const i = c.order.indexOf('menge'); c.order.splice(i < 0 ? c.order.length : i + 1, 0, 'gesamt'); }
  c.known = JDB_COLS.map(x => x.id);
  return c;
}
const jdbColSave = c => ls('lp_jdbcols', JSON.stringify(c));
const jdbCols = () => { const c = jdbColCfg(); return c.order.map(id => JDB_COLS.find(x => x.id === id)).map(x => ({ ...x, w: c.w[x.id] || x.w })); };
function jdbTable(list, { print, all } = {}) {
  const g = App.jdb.grp, cols = jdbCols(), S = App.jdbSel || new Set(), ck = !print;
  const allOn = ck && list.length && list.every(r => S.has(r.id));
  const colg = print ? '' : `<colgroup>${ck ? '<col style="width:36px">' : ''}${cols.map(c => `<col data-col="${c.id}" style="width:${c.w}px">`).join('')}</colgroup>`;
  const head = `<thead><tr>${ck ? `<th class="ck" data-stop><input type="checkbox" data-in="jbSelAll" ${allOn ? 'checked' : ''} title="Alle angezeigten auswählen"></th>` : ''}${cols.map(c => `<th class="${c.n ? 'n' : ''}" ${print ? '' : `draggable="true" data-col="${c.id}" title="Ziehen zum Verschieben"`}>${esc(c.l)}${print ? '' : `<span class="cres" data-col="${c.id}" title="Breite ändern"></span>`}</th>`).join('')}</tr></thead>`;
  const row = r => { const ab = jdbAbr(r.id); return `<tr class="${print ? '' : 'click'}${ab ? ' jdab' : ''}${ck && S.has(r.id) ? ' alsel' : ''}" ${print ? '' : `data-act="jbRow" data-id="${esc(r.id)}"`}>${ck ? `<td class="ck" data-stop><input type="checkbox" data-in="jbSel" value="${esc(r.id)}" ${S.has(r.id) ? 'checked' : ''}></td>` : ''}${cols.map(c => `<td class="${c.n ? 'n' : ''} c-${c.id}">${!print && c.html ? c.html(r) : esc(c.v(r))}</td>`).join('')}</tr>`; };
  const TL = all || list, dSum = TL.reduce((t, r) => t + (r.dauer || 0), 0);
  const tot = `<tfoot><tr class="tot jdbtot">${ck ? '<td></td>' : ''}${cols.map((c, i) => `<td class="${c.n ? 'n' : ''}">${c.id === 'ha' ? `<b>${fmtNum(jdbHaSum(TL))}</b>` : c.id === 'haM' ? `<span class="nr">${fmtNum(r2(TL.reduce((x, r) => x + (r.haM || 0), 0)))}</span>` : c.id === 'dauer' ? `<b>${hrs(r2(dSum))}</b>` : i === 0 ? `<b>Total ${TL.length}</b>` : ''}</td>`).join('')}</tr></tfoot>`;
  const tcls = `btab jdbtab${print ? '' : ' jdbfix'}`, tw = print ? '' : ` style="width:${(ck ? 36 : 0) + cols.reduce((s, c) => s + c.w, 0)}px"`;
  if (!g) return `<table class="${tcls}"${tw}>${colg}${head}<tbody>${list.map(row).join('')}</tbody>${tot}</table>`;
  const groups = groupBy(list.slice().sort((a, b) => String(jdbGroupKey(a, g)).localeCompare(String(jdbGroupKey(b, g)), 'de') * (g === 'monat' ? -1 : 1)), r => jdbGroupKey(r, g));
  return `<table class="${tcls}"${tw}>${colg}${head}${groups.map(([k, l]) => `<tbody class="pblk"><tr class="gk"><td colspan="${cols.length + (ck ? 1 : 0)}">${esc(jdbGroupLabel(k, g))} · ${l.length} ${l.length === 1 ? 'Arbeitsgang' : 'Arbeitsgänge'} · ${fmtNum(jdbHaSum(l))} ha</td></tr>${l.map(row).join('')}</tbody>`).join('')}${tot}</table>`;
}
// Bildschirm-Pixel je CSS-Pixel der Tabelle: Gesamtskalierung (UIZ) × Datenzoom der Tabelle (--vz, z.B. 115 %) – v129: vorher nur UIZ → Spalte sprang, Tabelle wurde zu breit und alle Spalten wuchsen mit
const colZ = t => UIZ() * (parseFloat(getComputedStyle(t).zoom) || 1);
// Spalten verschieben (Kopf ziehen) und Breite ändern (rechter Rand) – am PC mit der Maus
function jdbColsAttach() {
  const t = $('.jdbfix'); if (!t) return;
  let dragId = null;
  $$('.jdbfix th[data-col]').forEach(th => {
    th.addEventListener('dragstart', e => { if (e.target.closest('.cres')) { e.preventDefault(); return; } dragId = th.dataset.col; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); th.classList.add('cdrag'); });
    th.addEventListener('dragend', () => th.classList.remove('cdrag'));
    th.addEventListener('dragover', e => { if (!dragId) return; e.preventDefault(); const r = th.getBoundingClientRect(); th.classList.toggle('cins-l', e.clientX < r.left + r.width / 2); th.classList.toggle('cins-r', e.clientX >= r.left + r.width / 2); });
    th.addEventListener('dragleave', () => th.classList.remove('cins-l', 'cins-r'));
    th.addEventListener('drop', e => {
      e.preventDefault(); const after = th.classList.contains('cins-r'); th.classList.remove('cins-l', 'cins-r');
      if (!dragId || dragId === th.dataset.col) return;
      const c = jdbColCfg(); c.order = c.order.filter(x => x !== dragId); const i = c.order.indexOf(th.dataset.col); c.order.splice(after ? i + 1 : i, 0, dragId); dragId = null; jdbColSave(c); App.render();
    });
  });
  $$('.jdbfix .cres').forEach(h => h.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const id = h.dataset.col, col = t.querySelector(`col[data-col="${id}"]`), x0 = e.clientX, k = colZ(t), w0 = parseFloat(col.style.width) || col.getBoundingClientRect().width / k, tw0 = parseFloat(t.style.width) || t.getBoundingClientRect().width / k;
    h.setPointerCapture(e.pointerId); document.body.classList.add('cresizing');
    const mv = ev => { const w = Math.max(40, Math.round(w0 + (ev.clientX - x0) / k)); col.style.width = w + 'px'; t.style.width = (tw0 + w - w0) + 'px'; };
    const up = ev => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); document.body.classList.remove('cresizing'); const c = jdbColCfg(); c.w[id] = Math.max(40, Math.round(w0 + (ev.clientX - x0) / k)); jdbColSave(c); App.noClickUntil = Date.now() + 300; };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  }));
}
// Spalten-Dialog: ein-/ausblenden, Reihenfolge mit ▲▼ (auch für Tablet/Handy), Breite zurücksetzen
function jdbColsDialog() {
  const c = jdbColCfg(), order = [...c.order, ...JDB_COLS.map(x => x.id).filter(id => !c.order.includes(id))];
  const rowH = (id, i) => { const col = JDB_COLS.find(x => x.id === id); return `<div class="rowi jcol" data-id="${id}"><label class="tog" style="flex:1"><input type="checkbox" name="on" value="${id}" ${c.order.includes(id) ? 'checked' : ''}> ${esc(col.l)}</label>
    <span class="updown"><button type="button" class="x" data-act="jbColMv" data-id="${id}" data-d="-1" aria-label="Nach oben">▲</button><button type="button" class="x" data-act="jbColMv" data-id="${id}" data-d="1" aria-label="Nach unten">▼</button></span></div>`; };
  Dlg.open('Spalten', `<p class="nr" style="margin-top:0">Haken = Spalte anzeigen. Reihenfolge mit ▲ ▼ – am PC auch direkt in der Tabelle: Spaltenkopf ziehen = verschieben, rechten Rand ziehen = Breite.</p>
    <div class="rows" id="jcols">${order.map(rowH).join('')}</div>
    <div class="btns" style="margin-top:10px"><button type="button" class="btn" data-act="jbColReset">Standard wiederherstellen</button></div>`,
    saveFooter(''), fd => {
      const on = new Set(fd.getAll('on')), ids = $$('#jcols .jcol').map(x => x.dataset.id).filter(id => on.has(id));
      if (!ids.length) { toast('Mindestens eine Spalte anzeigen'); return false; }
      const n = jdbColCfg(); n.order = ids; jdbColSave(n); App.render(); return true;
    });
}
function jdbColMove(id, d) {
  const box = $('#jcols'), el = box && box.querySelector(`.jcol[data-id="${id}"]`); if (!el) return;
  if (d < 0 && el.previousElementSibling) box.insertBefore(el, el.previousElementSibling);
  if (d > 0 && el.nextElementSibling) box.insertBefore(el.nextElementSibling, el);
}
function jdbSummary(list) {
  return groupBy(list, r => r.arbeit).sort((a, b) => b[1].length - a[1].length).map(([a, l]) => `<span class="chip">${esc(a)}: ${l.length} · ${fmtNum(jdbHaSum(l))} ha</span>`).join('');
}
// Summen: Fläche pro Kunde und Arbeit (wie Blatt «Summen» im JD_Arbeitsbericht)
function jdbSummen(list, { print } = {}) {
  const arbeiten = [...new Set(list.map(r => r.arbeit))].sort((a, b) => a.localeCompare(b, 'de'));
  const kunden = groupBy(list.slice().sort((a, b) => (a.kunde || '').localeCompare(b.kunde || '', 'de')), r => r.kunde || '–');
  const cell = l => { const ha = jdbHaSum(l); return l.length ? `${fmtNum(ha)}<small> · ${l.length}</small>` : ''; };
  return `<table class="btab jdbsum"><thead><tr><th>Kunde</th>${arbeiten.map(a => `<th class="n">${esc(a)}</th>`).join('')}<th class="n">Total ha</th></tr></thead>
    <tbody>${kunden.map(([k, l]) => `<tr><td>${esc(k)}</td>${arbeiten.map(a => `<td class="n">${cell(l.filter(r => r.arbeit === a))}</td>`).join('')}<td class="n"><b>${fmtNum(jdbHaSum(l))}</b></td></tr>`).join('')}</tbody>
    <tfoot><tr class="tot"><td><b>Total</b></td>${arbeiten.map(a => `<td class="n"><b>${fmtNum(jdbHaSum(list.filter(r => r.arbeit === a)))}</b></td>`).join('')}<td class="n"><b>${fmtNum(jdbHaSum(list))}</b></td></tr></tfoot></table>
    ${print ? '' : '<p class="nr" style="margin:6px 0 0">Fläche in ha · Anzahl Arbeitsgänge</p>'}`;
}
function jdbSummenPrint() {
  const J = App.jdb, list = jdbList(), d = x => fmtDate(x, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const title = `Summen pro Kunde und Arbeit${J.von || J.bis ? ` ${J.von ? d(J.von) : '…'} – ${J.bis ? d(J.bis) : '…'}` : ''}`;
  printHtml(title, `<div class="bill jdbprint">${LETTERHEAD}<div class="bill-h"><div><b>Arbeitsbericht · Summen</b><br><span class="nr">Fläche in ha · Anzahl Arbeitsgänge</span></div><div class="r">${esc(title)}<br>${list.length} Arbeitsgänge · ${fmtNum(jdbHaSum(list))} ha</div></div>${jdbSummen(list, { print: true })}</div>`, { noTitle: true });
}
function jdbCsv() {
  const rows = [['Datum', 'Beginn', 'Ende', 'Dauer h', 'Arbeit', 'Kunde', 'Feld', 'Fläche bedeckt ha', 'Fläche Maschine ha', 'Maschine', 'Fahrer', 'Kultur', 'Produkte', 'Sorten', 'Menge/ha', 'Gesamtmenge', 'Saison', 'Abgerechnet am', 'ID']];
  jdbList().forEach(r => rows.push([r.d, jdbDT(r.start), jdbDT(r.end), r.dauer != null ? r.dauer.toFixed(2) : '', r.arbeit, r.kunde, r.feld, r.ha ?? '', r.haM ?? '', r.maschine, r.fahrer, r.kultur, jdbProdTxt(r), r.sorten, r.menge, jdbGesTxt(r), r.saison, jdbAbr(r.id)?.am || '', r.id]));
  const J = App.jdb;
  download(`JD-Arbeitsbericht_${J.von || 'alle'}_${J.bis || ''}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function jdbPrint() {
  const J = App.jdb, list = jdbList();
  const title = `Arbeitsbericht ${J.von || J.bis ? `${J.von ? fmtDate(J.von, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '…'} – ${J.bis ? fmtDate(J.bis, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '…'}` : ''}`;
  const filt = [J.ab && (J.ab === 'ja' ? 'nur abgerechnete' : 'nur offene'), +J.minHa && `ohne Flächen unter ${fmtNum(+J.minHa)} ha`, J.bed !== 'alle' && 'ohne Arbeitsgänge ohne Bedeckung', ...Object.entries(JDB_MS).map(([k, [, l]]) => jdbArr(J[k]).length ? `${l}: ${jdbArr(J[k]).join(', ')}` : '')].filter(Boolean).join(' · ');
  printHtml(title, `<div class="bill jdbprint">${LETTERHEAD}<div class="bill-h"><div><b>${esc(jdbArr(J.k).length === 1 ? J.k[0] : 'Arbeitsbericht')}</b>${filt ? `<br><span class="nr">${esc(filt)}</span>` : ''}</div><div class="r">${esc(title)}<br>${list.length} Arbeitsgänge · ${fmtNum(jdbHaSum(list))} ha</div></div>
    ${jdbTable(list, { print: true })}</div>`, { noTitle: true });
}
function jdbDetail(id) {
  const r = (App.jdb.rows || []).find(x => x.id === id); if (!r) return;
  const kv = (k, v) => v ? `<tr><td class="nr">${esc(k)}</td><td>${esc(v)}</td></tr>` : '';
  const dt = s => s ? new Date(s).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const rFe = feldFuer({ fid: r.fid, kunde: r.kunde, feld: r.feld });
  const body = `<table class="btab kv">${kv('Arbeit', r.arbeit)}${kv('Kunde', r.kunde)}${kv('Feld', r.feld)}${kv('Fläche bedeckt', r.ha != null ? fmtNum(r.ha) + ' ha (Bedeckungskarte, ohne Überlappungen)' : 'keine Bedeckungskarte')}${kv('Fläche Maschine', r.haM != null ? fmtNum(r.haM) + ' ha (nur zur Information)' : '')}${kv('Abgerechnet', jdbAbr(r.id) ? fmtDate(jdbAbr(r.id).am, { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'offen')}${kv('Beginn', dt(r.start))}${kv('Ende', dt(r.end))}${kv('Dauer', r.dauer != null ? hrs(r.dauer) : '')}
    ${kv('Maschine', r.maschine)}${kv('Fahrer', r.fahrer)}${kv('Kultur', r.kultur)}${kv('Saison', r.saison)}${kv('Produkte', jdbProdTxt(r))}${kv('Sorten', r.sorten)}${kv('Menge/ha', r.menge)}${kv('Gesamtmenge', jdbGesTxt(r))}</table>
    ${r.grzB || (rFe && rFe.jdId) ? `<div class="fld" style="margin-top:12px"><span>${r.grzB ? 'Virtuelle Feldgrenze (aus der Bedeckungskarte)' : 'Karte des Feldes'}</span></div><div class="bedgrz" data-id="${esc(r.id)}" data-fid="${esc((rFe || {}).id || '')}"><span class="nr">wird geladen …</span></div>` : ''}
    <div class="fld" style="margin-top:12px"><span>Vermessungen des Feldes${r.feld ? ` «${esc(r.feld)}»` : ''}</span></div>${grenzenHtml(rFe)}
    ${r.details.map(m => `<div class="fld" style="margin-top:12px"><span>${esc(m.n)}</span></div><table class="btab kv">${m.v.map(([k, v]) => kv(k, v)).join('')}</table>`).join('')}
    <p class="nr" style="margin-top:12px">Quelle: MyJohnDeere · ID ${esc(r.id)}</p>`;
  const ab = jdbAbr(r.id);
  setTimeout(() => { const b = $('#dlg .bedgrz'); if (b) bedGrzFill(b); }, 0);
  Dlg.open('Arbeitsgang', body.replace('<table class="btab kv">', `${r.korr ? '<p class="korrhint">✎ Von Hand korrigiert (gilt nur in der IM-Verwaltung).</p>' : ''}<div class="btns" style="margin:0 0 8px"><button type="button" class="btn small" data-act="jbKorr" data-id="${esc(r.id)}" title="Kunde, Feld oder Kultur ändern, wenn MyJohnDeere den Arbeitsgang falsch zugeordnet hat">✎ Kunde / Feld / Kultur ändern</button></div><table class="btab kv">`), `${ab ? `<span class="badge verrechnet">✓ abgerechnet ${fmtDate(ab.am, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span><button type="button" class="btn" data-act="jbMarkOne" data-id="${esc(r.id)}" data-v="0">Wieder offen</button>` : `<button type="button" class="btn primary" data-act="jbMarkOne" data-id="${esc(r.id)}" data-v="1">✓ Als abgerechnet markieren</button>${FAKT_BTN('jid:' + r.id)}`}<span class="spacer"></span><button type="button" class="btn" data-act="close">Schliessen</button>`, () => true);
}
/* Virtuelle Feldgrenzen aus den Bedeckungskarten: eigene Datei jd-grenzen.json (NAS-Dienst ab v53), erst bei Bedarf geladen */
let bedGrzCache = null;
async function bedGrz(id) {
  if (!bedGrzCache) { try { const d = await Drive.readJson('/jd-grenzen.json'); bedGrzCache = d && d.format === 'jd-grenzen' ? d.ops || {} : {}; } catch { bedGrzCache = null; return null; } }
  return bedGrzCache[id] || null;
}
/* v135: Geometrie der Vermessungen (NAS-Dienst ab v59: /jd-feldgrenzen.json, je MyJohnDeere-Feld-ID) – zum Vergleich auf der Karte, erst bei Bedarf geladen */
let fgGeoCache = null;
async function fgGeo(jdId) {
  if (!jdId) return [];
  if (!fgGeoCache) { try { const d = await Drive.readJson('/jd-feldgrenzen.json'); fgGeoCache = d && d.format === 'jd-feldgrenzen' ? d.fields || {} : {}; } catch { fgGeoCache = null; return []; } }
  return (fgGeoCache[jdId] || []).filter(x => Array.isArray(x.geo) && x.geo.length);
}
const fgKey = x => x.id || x.name || '';
/* Kartenhintergrund ohne Bibliothek: Kacheln von swisstopo (Web-Mercator, EPSG:3857) + Grenze als SVG darüber (v125) */
const BED_LAYER = { luft: ['ch.swisstopo.swissimage', 'jpeg', 'Luftbild', 19], karte: ['ch.swisstopo.pixelkarte-farbe', 'jpeg', 'Landeskarte', 18] };
const merc = (lon, lat, z) => { const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
function bedGrzMap(box, g, g2) {
  const W = Math.max(260, Math.min(760, box.clientWidth || 600)), H = Math.round(Math.min(440, Math.max(220, W * 0.62)));
  g = g || []; const L = BED_LAYER[box.dataset.l || ls('lp_bedlayer') || 'luft'] || BED_LAYER.luft, all = g.concat(g2 || []).flat(2);
  const lon0 = Math.min(...all.map(p => p[0])), lon1 = Math.max(...all.map(p => p[0])), lat0 = Math.min(...all.map(p => p[1])), lat1 = Math.max(...all.map(p => p[1]));
  let zFit = L[3]; for (; zFit > 8; zFit--) { const a = merc(lon0, lat1, zFit), b = merc(lon1, lat0, zFit); if (b[0] - a[0] <= W - 40 && b[1] - a[1] <= H - 40) break; }
  const z = Math.max(8, Math.min(L[3], zFit + (+box.dataset.dz || 0)));
  const c = merc((lon0 + lon1) / 2, (lat0 + lat1) / 2, z), ox = c[0] - W / 2, oy = c[1] - H / 2;
  let tiles = '';
  for (let tx = Math.floor(ox / 256); tx * 256 < ox + W; tx++) for (let ty = Math.floor(oy / 256); ty * 256 < oy + H; ty++)
    tiles += `<img src="https://wmts.geo.admin.ch/1.0.0/${L[0]}/default/current/3857/${z}/${tx}/${ty}.${L[1]}" style="left:${Math.round(tx * 256 - ox)}px;top:${Math.round(ty * 256 - oy)}px" alt="" loading="lazy" draggable="false">`;
  const pth = gg => gg.map(poly => poly.map(r => 'M' + r.map(p => { const q = merc(p[0], p[1], z); return `${(q[0] - ox).toFixed(1)},${(q[1] - oy).toFixed(1)}`; }).join('L') + 'Z').join('')).join('');
  return `<div class="bedmap" style="width:${W}px;height:${H}px">${tiles}<svg width="${W}" height="${H}">${g.length ? `<path d="${pth(g)}" fill-rule="evenodd"/>` : ''}${g2 && g2.length ? `<path class="vm" d="${pth(g2)}" fill-rule="evenodd"/>` : ''}</svg>
    <div class="bedmap-ctl"><button type="button" data-act="bedMap" data-id="${esc(box.dataset.id)}" data-dz="1" title="Vergrössern">+</button><button type="button" data-act="bedMap" data-id="${esc(box.dataset.id)}" data-dz="-1" title="Verkleinern">−</button></div>
    <div class="bedmap-lay">${Object.entries(BED_LAYER).map(([k, v]) => `<button type="button" data-act="bedMap" data-id="${esc(box.dataset.id)}" data-l="${k}" class="${L === v ? 'on' : ''}">${v[2]}</button>`).join('')}</div>
    <div class="bedmap-attr">© swisstopo</div></div>`;
}
async function bedGrzFill(box) {
  const id = box.dataset.id, r = (App.jdb.rows || []).find(x => x.id === id), g = id ? await bedGrz(id) : null;
  const fe = box.dataset.fid ? feldById(box.dataset.fid) : null, V = fe ? await fgGeo(fe.jdId) : [];
  if (!box.isConnected) return;
  // v136: Karte immer zeigen – ohne virtuelle Feldgrenze nur mit den Vermessungen des Feldes
  if (!g && !V.length) { box.innerHTML = `<span class="nr">Keine Karte möglich: ${id ? 'keine virtuelle Feldgrenze für diesen Arbeitsgang und ' : ''}keine Vermessung mit Geometrie (jd-feldgrenzen.json, NAS-Dienst ab v59).</span>`; return; }
  // v135: zusätzlich eine Vermessung des Feldes anzeigen (Standard: die aktive; «-» = keine)
  const Vs = V.filter(x => !x.archiviert || fgKey(x) === box.dataset.g).sort((a, b) => (b.aktiv - a.aktiv) || String(a.name).localeCompare(String(b.name), 'de'));
  if (box.dataset.g == null || (!g && box.dataset.g === '-' && !box.dataset.gUser)) { const a = Vs.find(x => x.aktiv) || Vs[0]; box.dataset.g = a ? fgKey(a) : '-'; }
  const v = Vs.find(x => fgKey(x) === box.dataset.g) || null;
  const diff = g && v && v.ha != null && r && r.ha != null ? r.ha - v.ha : null;
  if (!g && !Vs.length) { box.innerHTML = '<span class="nr">Keine Karte möglich: keine virtuelle Feldgrenze und nur archivierte Vermessungen.</span>'; return; }
  if (!g && !v) { box.dataset.g = fgKey(Vs.find(x => x.aktiv) || Vs[0]); return bedGrzFill(box); } // ohne Bedeckung muss eine Vermessung gezeigt werden
  box.innerHTML = `${bedGrzMap(box, g, v ? v.geo : null)}<div class="btns bedleg" style="margin-top:6px">${g ? `<button type="button" class="btn small" data-act="bedGrzGeo" data-id="${esc(id)}" title="Virtuelle Feldgrenze als GeoJSON-Datei speichern – z. B. für das Programm «Applikationskarte» (Feldgrenze laden)">⬇ Als GeoJSON speichern</button>
    <span class="nr"><i class="sw bed"></i>${r && r.ha != null ? fmtNum(r.ha) + ' ha bedeckt' : 'bedeckt'}${g.length > 1 ? ` · ${g.length} Teile` : ''}${g.some(p => p.length > 1) ? ' · mit Aussparungen' : ''}</span>`
    : `<span class="nr" title="Der NAS-Dienst hat für diesen Arbeitsgang (noch) keine virtuelle Feldgrenze aus der Bedeckungskarte gespeichert.">${id ? 'Keine virtuelle Feldgrenze für diesen Arbeitsgang – gezeigt wird die Vermessung.' : 'Gezeigt wird die Vermessung des Feldes.'}</span>`}
    ${Vs.length ? `<label class="nr bedsel"><i class="sw vm"></i>Feldgrenze: <select class="input">${[g ? '<option value="-">— keine —</option>' : '', ...Vs.map(x => `<option value="${esc(fgKey(x))}" ${v === x ? 'selected' : ''}>${esc(x.name || '(ohne Namen)')}${x.ha != null ? ' · ' + fmtNum(x.ha) + ' ha' : ''}${x.aktiv ? ' (aktiv)' : ''}${x.archiviert ? ' (archiviert)' : ''}</option>`)].join('')}</select></label>
      ${diff != null ? `<span class="nr" title="bedeckte Fläche minus Fläche der Vermessung">Differenz ${diff > 0 ? '+' : ''}${fmtNum(Math.round(diff * 100) / 100)} ha</span>` : ''}`
    : `<span class="nr">${fe && fe.jdId ? 'Keine Vermessung mit Geometrie (jd-feldgrenzen.json, NAS-Dienst ab v59).' : ''}</span>`}</div>`;
  const sel = box.querySelector('.bedsel select'); if (sel) sel.addEventListener('change', () => { box.dataset.g = sel.value; box.dataset.gUser = 1; bedGrzFill(box); });
  // Zeile in der Vermessungsliste darunter antippen = auf der Karte zeigen
  const host = box.closest('.dlg, #dlg, body').querySelector(`.grzhost[data-fid="${CSS.escape(box.dataset.fid || '')}"]`);
  if (host) {
    host.querySelectorAll('tr[data-gsel]').forEach(tr => tr.classList.toggle('grz-sel', tr.dataset.gsel === box.dataset.g));
    if (!host._bedSel) { host._bedSel = true; host.addEventListener('click', e => { const tr = e.target.closest('tr[data-gsel]'); if (!tr || e.target.closest('button,a')) return;
      const b = document.querySelector(`.bedgrz[data-fid="${CSS.escape(host.dataset.fid)}"]`); if (!b) return; b.dataset.g = b.dataset.g === tr.dataset.gsel && b.querySelector('.bedmap path:not(.vm)') ? '-' : tr.dataset.gsel; b.dataset.gUser = 1; bedGrzFill(b); }); }
  }
}
function bedMapAct(t) {
  const box = t.closest('.bedgrz'); if (!box) return;
  if (t.dataset.l) { box.dataset.l = t.dataset.l; ls('lp_bedlayer', t.dataset.l); }
  if (t.dataset.dz) box.dataset.dz = (+box.dataset.dz || 0) + +t.dataset.dz;
  bedGrzFill(box);
}
async function bedGrzGeo(id) {
  const r = (App.jdb.rows || []).find(x => x.id === id), g = await bedGrz(id); if (!r || !g) return;
  const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { CLIENT: r.kunde, FIELD: r.feld, DATUM: r.d, ARBEIT: r.arbeit, HA_BEDECKT: r.ha, QUELLE: 'Virtuelle Feldgrenze aus der Bedeckungskarte (IM-Verwaltung)' }, geometry: { type: 'MultiPolygon', coordinates: g } }] };
  const clean = t => String(t || '').replace(/[^\wäöüÄÖÜ-]+/g, '_');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(fc)], { type: 'application/geo+json' }));
  a.download = `Grenze_${clean(r.kunde || 'Kunde')}_${clean(r.feld || 'Feld')}_${r.d}.geojson`; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function jdBerichtView() {
  return {
    toolbar() {
      return `<h1>Bericht</h1>${verwNav('jdbericht')}
        <button class="btn" data-act="jbReq" title="NAS-Dienst holt die neuesten Daten aus MyJohnDeere">⟳ In MyJohnDeere abholen</button>`;
    },
    content() {
      const J = App.jdb;
      if (!J.bg) { J.bg = true; if (!J.rows) jdbFromCache(); setTimeout(() => jdbLoad(true), 0); } // gespeicherten Stand zeigen, im Hintergrund aktualisieren
      if (!J.rows) return `<div class="panel"><h2>${J.loading ? 'Arbeitsdaten werden geladen…' : 'Noch keine Arbeitsdaten'}</h2>
        <p>Der NAS-Dienst <b>jd-sync</b> holt die Arbeitsgänge aus MyJohnDeere und legt sie als <b>jd-arbeiten.json</b> in den Dropbox-Ordner. Dieser Bericht liest die Datei und wertet sie aus – vorerst ohne Verknüpfung zu den Planungsdaten.</p>
        <div class="btns"><button class="btn primary" data-act="jbLoad">Aus Dropbox laden</button><button class="btn" data-act="jbFile">Datei wählen…</button></div></div>`;
      if (J.von == null) { J.von = `${new Date().getFullYear()}-01-01`; J.bis = todayIso(); }
      const all = J.rows, list = jdbList(), uniq = (k, skip) => [...new Set(all.filter(jdbFilter(J, skip)).flatMap(r => k === 'maschine' ? r.maschine.split(', ') : [r[k]]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
      const sel = k => { const [f, label, allTxt] = JDB_MS[k], cur = jdbArr(J[k]), vals = [...new Set([...cur, ...uniq(f, k)])].sort((a, b) => a.localeCompare(b, 'de'));
        const txt = !cur.length ? allTxt : cur.length === 1 ? cur[0] : `${cur.length} ausgewählt`, open = J.open === k, mq = norm(J.msq || '');
        return `<div class="fld msel ${open ? 'open' : ''}"><span>${label}</span><button type="button" class="input msel-btn ${cur.length ? 'on' : ''}" data-act="jbMs" data-k="${k}" title="${esc(cur.join(', '))}">${esc(txt)}</button>
          ${open ? `<div class="msel-pop">
            <input class="input" type="search" placeholder="Suchen…" data-in="jbMsQ" value="${esc(J.msq || '')}">
            <div class="msel-list">${vals.map(v => `<label class="msel-i" ${mq && !norm(v).includes(mq) ? 'hidden' : ''}><input type="checkbox" data-in="jbMsC" data-k="${k}" value="${esc(v)}" ${cur.includes(v) ? 'checked' : ''}> ${esc(v)}</label>`).join('') || '<span class="nr">Keine Werte</span>'}</div>
            <div class="msel-f"><button type="button" class="btn mini" data-act="jbMsAll" data-k="${k}">Alle sichtbaren</button><button type="button" class="btn mini" data-act="jbMsNone" data-k="${k}">Keine</button><button type="button" class="btn mini primary" data-act="jbMsClose">Fertig</button></div>
          </div>` : ''}</div>`; };
      const shown = list.slice(0, J.limit || 300), m = J.meta || {};
      const inner = `<p class="nr" style="margin-top:0">${m.n || all.length} Arbeitsgänge${m.org ? ' · ' + esc(m.org) : ''}${m.stand ? ` · Stand ${esc(new Date(m.stand).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }))}` : ''}${m.seit ? ` · ab ${fmtDate(m.seit, { day: '2-digit', month: '2-digit', year: 'numeric' })}` : ''}
          ${(() => { const q = { m: 0, b: 0, o: 0 }; all.forEach(r => r.ha != null ? q.b++ : q.o++); return ` · ${q.b} mit Bedeckung, ${q.o} ohne${m.dup ? ` · <span title="Von MyJohnDeere doppelt gelieferte Arbeitsgänge (gleiche Art, Zeit, Kunde und Feld) – nur einer wird gezeigt, bevorzugt der mit Bedeckungskarte">${m.dup} doppelt geliefert, zusammengefasst</span>` : ''}`; })()}${m.bedeckung && m.bedeckung.gestoppt ? ' · <span style="color:var(--danger)">Bedeckungskarte: Abfrage abgebrochen – siehe NAS-Dienst</span>' : ''}
          · <a href="#" data-act="jbLoad">${J.loading ? 'lädt…' : 'neu laden'}</a> · <a href="#" data-act="jbFile">Datei wählen</a></p>
        <div class="panel jfilter"><div class="jfgrid">
          <label class="fld"><span>Von</span><input class="input" type="date" data-in="jb" data-k="von" value="${esc(J.von)}"></label>
          <label class="fld"><span>Bis</span><input class="input" type="date" data-in="jb" data-k="bis" value="${esc(J.bis)}"></label>
          ${sel('k')}${sel('a')}${sel('f')}${sel('m')}${sel('c')}
          <label class="fld"><span>Ohne Bedeckung</span><select class="input" data-plain data-in="jbBed"><option value="">ausblenden</option><option value="alle" ${J.bed === 'alle' ? 'selected' : ''}>anzeigen</option></select></label>
          <label class="fld"><span>Kleinstflächen</span><select class="input" data-plain data-in="jbMin">${[['', 'Alle anzeigen'], ['0.05', 'unter 0.05 ha ausblenden'], ['0.1', 'unter 0.1 ha ausblenden'], ['0.2', 'unter 0.2 ha ausblenden'], ['0.5', 'unter 0.5 ha ausblenden'], ['1', 'unter 1 ha ausblenden']].map(([v, l]) => `<option value="${v}" ${String(J.minHa || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="fld"><span>Abrechnung</span><select class="input" data-plain data-in="jb" data-k="ab"><option value="">Alle</option><option value="nein" ${J.ab === 'nein' ? 'selected' : ''}>Nur offene</option><option value="ja" ${J.ab === 'ja' ? 'selected' : ''}>Nur abgerechnete</option></select></label>
          <label class="fld"><span>Gruppieren nach</span><select class="input" data-plain data-in="jb" data-k="grp">${JDB_GRP.map(([v, l]) => `<option value="${v}" ${J.grp === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="fld"><span>Sortierung</span><select class="input" data-plain data-in="jb" data-k="sort"><option value="desc">Neueste zuerst</option><option value="asc" ${J.sort === 'asc' ? 'selected' : ''}>Älteste zuerst</option></select></label>
        </div>
        <div class="btns"><span class="seg mini">${[['woche', 'Diese Woche'], ['30', '30 Tage'], ['jahr', 'Dieses Jahr'], ['vorjahr', 'Vorjahr'], ['alle', 'Alles']].map(([v, l]) => `<button type="button" data-act="jbPreset" data-v="${v}">${l}</button>`).join('')}</span>
          <input class="input search" type="search" placeholder="Suchen: Produkt, Sorte, Fahrer…" value="${esc(J.q || '')}" data-in="jbq" style="max-width:260px">
          <button class="btn" data-act="jbReset">Filter zurücksetzen</button></div></div>
        <p><b>${list.length} Arbeitsgänge · ${fmtNum(jdbHaSum(list))} ha bedeckt</b>${J.bed !== 'alle' ? (() => { const n = all.filter(jdbFilter({ ...J, bed: 'alle' })).length - list.length; return n ? ` <span class="nr">· ${n} ohne Bedeckung ausgeblendet</span>` : ''; })() : ''}${+J.minHa ? (() => { const n = all.filter(jdbFilter({ ...J, minHa: '' })).length - list.length; return n ? ` <span class="nr">· ${n} Kleinstflächen unter ${fmtNum(+J.minHa)} ha ausgeblendet</span>` : ''; })() : ''}${list.length ? ` <span class="nr">· ${list.filter(r => jdbAbr(r.id)).length} abgerechnet, ${list.filter(r => !jdbAbr(r.id)).length} offen</span>` : ''}</p>
        <div class="chips static" style="margin-bottom:10px">${jdbSummary(list)}</div>
        ${list.length ? `<details class="panel jdbsumbox" ${J.sumOpen ? 'open' : ''}><summary data-act="jbSumToggle">Summen pro Kunde und Arbeit</summary><div class="tscroll dscroll" style="margin-top:8px">${J.sumOpen ? jdbSummen(list) : ''}</div>${J.sumOpen ? '<div class="btns" style="margin-top:8px"><button class="btn" data-act="jbSumPrint">Summen drucken / PDF</button></div>' : ''}</details>` : ''}
        ${list.length ? `<div class="btns" style="margin-bottom:10px"><button class="btn primary" data-act="jbPrint">Drucken / PDF</button><button class="btn" data-act="jbCsv">Excel (CSV)</button><button class="btn" data-act="jbCols">Spalten…</button></div>
        ${jdbSelBar(list)}
        <div class="panel tscroll dscroll dfit">${jdbTable(shown, { all: list })}</div>
        ${list.length > shown.length ? `<div class="btns" style="margin-top:10px"><button class="btn" data-act="jbMore">Weitere ${Math.min(300, list.length - shown.length)} anzeigen</button></div>` : ''}` : '<div class="empty">Keine Arbeitsgänge für diese Auswahl.</div>'}`;
      if (!J.fs) return inner;
      return `<div class="fsview jdbfs"><div class="fsbar"><b class="lbl jdbfs-t">Daten Operations Center John Deere</b>
          <span class="nr">${list.length} Arbeitsgänge · ${fmtNum(jdbHaSum(list))} ha</span>
          <button class="btn small" data-act="jbFsFilter">${J.fsNoFilter ? 'Filter zeigen' : 'Filter ausblenden'}</button>
          <button class="btn small" data-act="jbPrint">Drucken / PDF</button><button class="btn small" data-act="jbCsv">Excel (CSV)</button><button class="btn small" data-act="jbCols">Spalten…</button>
          <button class="btn small fsclose" data-act="jbFs" aria-label="Vollbild schliessen" title="Vollbild schliessen (Esc)">✕</button></div>
        <div class="jdbfs-body ${J.fsNoFilter ? 'nofilter' : ''}">${inner}</div></div>`;
    },
    after() { jdbColsAttach(); }
  };
}

// Mehrfachauswahl-Filter: öffnen, ankreuzen, suchen
function jdbMsToggle(k) { const J = App.jdb; J.open = J.open === k ? null : k; J.msq = ''; App.render(); const i = $('.msel.open [data-in="jbMsQ"]'); if (i && matchMedia('(pointer: fine)').matches) i.focus(); }
function jdbMsSet(k, vals) { const J = App.jdb; J[k] = vals; J.limit = 300; App.render(); }
function jdbMsCheck(el) { const J = App.jdb, k = el.dataset.k, cur = new Set(jdbArr(J[k])); el.checked ? cur.add(el.value) : cur.delete(el.value); const sc = $('.msel.open .msel-list')?.scrollTop; jdbMsSet(k, [...cur]); const l = $('.msel.open .msel-list'); if (l && sc) l.scrollTop = sc; }
function jdbMsQuery(el) { App.jdb.msq = el.value; const q = norm(el.value); $$('.msel.open .msel-i').forEach(x => { x.hidden = q && !norm(x.textContent).includes(q); }); }
function jdbMsAll(k, on) { const J = App.jdb, cur = new Set(jdbArr(J[k])); if (!on) { jdbMsSet(k, []); return; } $$('.msel.open .msel-i').filter(x => !x.hidden).forEach(x => cur.add(x.querySelector('input').value)); jdbMsSet(k, [...cur]); }
document.addEventListener('click', e => { const J = App.jdb; if (J && J.open && !e.target.closest('.msel')) { J.open = null; App.render(); } }, true);
document.addEventListener('keydown', e => { const J = App.jdb; if (e.key !== 'Escape' || !J || Dlg.el.open) return; if (J.open) { J.open = null; App.render(); } else if (J.fs && App.view === 'jdbericht') { J.fs = false; App.render(); } });

function jdbGrenzen(id) {
  const r = (App.jdb.rows || []).find(x => x.id === id); if (!r) return;
  grenzenDialog(feldFuer({ fid: r.fid, kunde: r.kunde, feld: r.feld }), r.feld, r.kunde);
}
