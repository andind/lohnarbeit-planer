'use strict';
/* IM-Flugplan – geplante Routen ablegen und auf anderen Geräten öffnen (v1.5, 29.12.2026).
   Dropbox /flugplan.json: { v, format:'im-flugplan', routen:[{ id, upd, erstellt, name, bem, zweck, w, feld }, eigene Felder siehe parzellen.js] }, gelöscht = { id, del:true, upd }, neuere upd gewinnt.
   Abgelegt werden das Gebiet (Grenze, wie sie beim Ablegen war) und alle Einstellungen, nicht die Fluglinien: die rechnet jedes Gerät daraus gleich.
   Auf dem Gerät: IndexedDB im-flugplan › plaene, noch nicht hochgeladen = localStorage fp_dirty (setzt imSync). */
const COLL = ['routen'];
function mergeData(a, b) {
  const m = new Map(((a && a.routen) || []).map(x => [x.id, x]));
  ((b && b.routen) || []).forEach(x => { const y = m.get(x.id); if (!y || (x.upd || 0) > (y.upd || 0)) m.set(x.id, x); });
  return { v: 1, format: 'im-flugplan', routen: [...m.values()] };
}
function sameData(a, b) {
  return COLL.every(c => { const A = (a && a[c]) || [], m = new Map(((b && b[c]) || []).map(x => [x.id, x.upd || 0])); return A.length === m.size && A.every(x => m.get(x.id) === (x.upd || 0)); });
}
// alles, was die Route bestimmt, in fester Reihenfolge – zum Vergleichen und Ablegen
function planKern(zweck, w, feld) {
  const o = {}; ['h', 'q', 'l', 'p', 'r', 'a', 's', 'k', 'm', 'i'].forEach(k => { o[k] = w[k]; }); o.g = !!w.g; const gel = o.i && o.g; // Geländefolge: Startpunkt und Höhengitter mitgeben, geht so auch ohne Internet
  return { zweck, w: o, feld: { id: feld.id, fid: feld.fid, gid: feld.gid, aktiv: !!feld.aktiv, name: feld.name, kunde: feld.kunde || '', ha: feld.ha, geo: feld.geo, start: gel ? feld.start : undefined, gel: gel ? feld.gel : undefined } };
}
// Hat sich die Feldgrenze seit dem Ablegen geändert? G = heutige Grenzen des Feldes, beste zuerst. → null oder { text, g } (g = Grenze zum Übernehmen)
function grenzeGeaendert(feld, G) {
  if (!feld.fid) return null;
  if (!G.length) return { text: 'In MyJohnDeere gibt es zu diesem Feld keine Feldgrenze mehr. Es gilt die abgelegte.', g: null };
  const g = G.find(x => (x.id || x.name || '') === feld.gid);
  if (!g) return { text: 'Die abgelegte Feldgrenze gibt es in MyJohnDeere nicht mehr.', g: G[0] };
  if (JSON.stringify(geometrie(g.geo)) !== JSON.stringify(feld.geo)) return { text: 'Die Feldgrenze wurde in MyJohnDeere seither geändert.', g };
  if (feld.aktiv && !g.aktiv && G[0].aktiv) return { text: 'In MyJohnDeere ist seither eine andere Feldgrenze aktiv.', g: G[0] };
  return null;
}

const Plaene = {
  d: { v: 1, format: 'im-flugplan', routen: [] }, sync: null,
  async start() {
    this.d = mergeData(await IDB.get('plaene'), null);
    this.sync = Object.assign(imSync({ pre: 'fp', Auth, Drive, daten: () => this.d, uebernehmen: (d, neu) => { if (neu) { this.d = d; this.sichern(); App.plaeneNeu(); } } }), {
      setState(s) { // Anzeige oben rechts gehört den Feldern (Daten.status), hier nur den Zustand merken
        if (s) this.state = s; Daten.status(); PlanDlg.stand();
        if (s === 'error' && ls('fp_dirty')) toast('Noch nicht in der Dropbox, die letzte Änderung liegt erst auf diesem Gerät: ' + this.err);
      }
    });
  },
  async sichern() { try { await IDB.set('plaene', this.d); } catch { toast('Routen konnten nicht auf dem Gerät gespeichert werden (Speicher voll?).'); } },
  get(id) { return this.d.routen.find(x => x.id === id && !x.del); },
  liste() { return this.d.routen.filter(x => !x.del && x.feld && x.feld.geo && x.w && M3_STD[x.zweck]).sort((a, b) => b.upd - a.upd); },
  put(rec) { // Uhr der Fernbedienung kann nachgehen: eine Änderung ist immer neuer als der bisherige Stand
    const alt = this.d.routen.find(x => x.id === rec.id); rec.upd = Math.max(Date.now(), ((alt && alt.upd) || 0) + 1);
    this.d = { ...this.d, routen: [rec, ...this.d.routen.filter(x => x.id !== rec.id)] }; const fertig = this.sichern(); this.sync.schedule(200); return fertig;
  },
  del(id) { return this.put({ id, del: true }); }
};

const datumZeit = t => new Date(t).toLocaleString('de-CH', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const PlanDlg = {
  offen: false,
  auf() {
    const d = Dlg.auf('<div class="dkopf"><h2>Geplante Routen</h2><button class="btn" data-zu type="button">Schliessen</button></div><p class="klein" id="pStand"></p><div class="dinhalt" id="pListe"></div>', true); this.offen = true;
    $('#pListe', d).addEventListener('click', e => {
      const l = e.target.closest('[data-weg]'), z = e.target.closest('[data-id]');
      if (l) this.loeschen(Plaene.get(l.dataset.weg)); else if (z) { const p = Plaene.get(z.dataset.id); if (p) { Dlg.zu(); App.planAuf(p); } }
    });
    this.liste(); this.stand(); Plaene.sync.run();
  },
  stand() {
    const S = Plaene.sync, e = $('#pStand'); if (!this.offen || !S || !e) return;
    e.textContent = !Auth.hasSession() ? 'Nicht bei Dropbox angemeldet. Es sind nur Routen von diesem Gerät zu sehen.' : S.state === 'busy' ? 'Wird abgeglichen …' : !navigator.onLine ? 'Kein Internet. Es gelten die zuletzt geladenen Routen.'
      : S.state === 'error' ? 'Abgleich fehlgeschlagen: ' + S.err : S.last ? 'Abgeglichen um ' + S.last.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' }) : '';
  },
  liste() {
    if (!this.offen) return;
    $('#pListe').innerHTML = Plaene.liste().map(p => {
      const x = Daten.geo && grenzeGeaendert(p.feld, Daten.grenzen(p.feld.fid)), was = [p.name !== p.feld.name ? p.feld.name : '', p.feld.kunde, `${p.zweck === 'unkraut' ? 'Unkraut' : 'Düngung'} ${p.w.h}\u00a0m${p.w.i ? ', im Feld bleiben' : ''}${p.w.i && p.w.g ? ', Gelände folgen' : ''}`, fmtN(p.feld.ha, 2) + '\u00a0ha'].filter(Boolean).join(' · ');
      return `<div class="planzeile"><button type="button" class="zeile" data-id="${esc(p.id)}"><span><b>${esc(p.name)}</b>${p.bem ? `<i>${esc(p.bem)}</i>` : ''}<small>${esc(was)}</small><small>${datumZeit(p.upd)}${x ? ' · <strong>Feldgrenze geändert</strong>' : ''}</small></span></button><button type="button" class="btn" data-weg="${esc(p.id)}" aria-label="${esc(p.name)} löschen">Löschen</button></div>`;
    }).join('') || '<p>Noch keine Routen abgelegt. Am PC oder hier eine Route planen und «Route ablegen» drücken, dann erscheint sie auf allen Geräten.</p>';
  },
  loeschen(p) {
    if (!p) { this.liste(); return; }
    const d = Dlg.auf(`<div class="dkopf"><h2>Route löschen?</h2></div><div class="dinhalt"><p><b>${esc(p.name)}</b>${p.bem ? '<br>' + esc(p.bem) : ''}</p><p>Die Route verschwindet auf allen Geräten. Eine in Pilot 2 importierte Flugroute bleibt dort bestehen.</p></div>
      <div class="dfuss"><button class="btn" id="pNein" type="button">Abbrechen</button><button class="btn gefahr" id="pJa" type="button">Ja, löschen</button></div>`);
    $('#pNein', d).addEventListener('click', () => this.auf()); $('#pNein', d).focus();
    $('#pJa', d).addEventListener('click', () => { Plaene.del(p.id); App.plaeneNeu(); toast(`«${p.name}» gelöscht`); this.auf(); });
  },
  ablegen() { // neue Route ablegen oder die geöffnete ändern
    const alt = App.plan && Plaene.get(App.plan.id), f = App.feld; if (!f) return;
    const d = Dlg.auf(`<div class="dkopf"><h2>${alt ? 'Abgelegte Route ändern' : 'Route ablegen'}</h2></div><div class="dinhalt">
      <label class="fld"><span>Name (wird zum Dateinamen)</span><input class="input" id="pName" maxlength="40" value="${esc(alt ? alt.name : f.name)}"></label>
      <label class="fld"><span>Bemerkung (freiwillig)</span><input class="input" id="pBem" maxlength="120" placeholder="z. B. vor 2. Gabe" value="${esc(alt ? alt.bem || '' : '')}"></label></div>
      <div class="dfuss"><button class="btn" data-zu type="button">Zurück</button>${alt ? '<button class="btn" id="pNeu" type="button">Als neue Route</button>' : ''}<button class="btn primary" id="pOk" type="button">${alt ? 'Änderung ablegen' : 'Ablegen'}</button></div>`);
    const los = neu => {
      const jetzt = Date.now(), rec = { id: !neu && alt ? alt.id : 'r-' + jetzt.toString(36) + Math.random().toString(36).slice(2, 6), erstellt: !neu && alt ? alt.erstellt : jetzt,
        name: $('#pName', d).value.trim() || f.name, bem: $('#pBem', d).value.trim(), ...planKern(App.E.zweck, App.wRoh(), f) };
      Plaene.put(rec); Dlg.zu(); App.planSetzen(rec); App.neu();
      toast(!Auth.hasSession() ? 'Route liegt nur auf diesem Gerät. Für andere Geräte oben rechts bei Dropbox anmelden.' : !navigator.onLine ? 'Route abgelegt. Sie geht in die Dropbox, sobald wieder Internet da ist.' : 'Route abgelegt. Auf dem anderen Gerät unter «Geplante Routen».');
    };
    $('#pOk', d).addEventListener('click', () => los(false)); if (alt) $('#pNeu', d).addEventListener('click', () => los(true));
    $$('input', d).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); los(false); } }));
  }
};
