'use strict';
/* IM-Flugplan – eigene Felder und Parzellen antippen (v1.9, 31.12.2026).
   Eigene Felder = Gebiete für Kunden, die nicht in MyJohnDeere stehen. Sie werden nie dorthin gesendet.
   Abgelegt in /flugplan.json in der gleichen Liste wie die Routen: { id:'f-…', art:'flaeche', upd, name, kunde, ha, geo }, gelöscht = { id, del:true, upd }.
   Bewusst keine eigene Sammlung: Geräte mit v1.5 bis v1.8 kennen nur «routen» und würden eine andere Liste beim Abgleich verlieren.
   Parzellen: amtliche Vermessung über geo.admin.ch, Bodenbedeckung über geodienste.ch (gleich wie «Parzellen anklicken» in IM-Applikationskarten). */
const Eigen = {
  get(id) { return Plaene.d.routen.find(x => x.id === id && x.art === 'flaeche' && !x.del); },
  liste() { return Plaene.d.routen.filter(x => x.art === 'flaeche' && !x.del && x.geo && x.geo.coordinates); },
  felder() { return this.liste().map(x => ({ id: x.id, eigen: true, name: x.name, kunde: x.kunde || '', betrieb: 'IM-Flugplan eigenes Feld', ha: x.ha, geo: x.geo, g: { geo: x.geo.type === 'MultiPolygon' ? x.geo.coordinates : [x.geo.coordinates] } })); },
  alsFeld(x) { return { id: x.id, name: x.name, kunde: x.kunde || '', ha: x.ha, geo: x.geo }; },
  nachfuehren() { // eigene Felder geändert (hier oder auf einem anderen Gerät): Liste «Zuletzt benutzt», gewähltes Feld und Karte
    const weg = id => { const x = Plaene.d.routen.find(y => y.id === id); return !!(x && x.del); };
    App.letzte = App.letzte.filter(f => !weg(f.id)).map(f => { const x = Eigen.get(f.id); return x ? { ...f, ...this.alsFeld(x) } : f; }); ls('fp_letzte', JSON.stringify(App.letzte));
    const f = App.feld; if (f && !App.plan) { const x = this.get(f.id); if (weg(f.id)) App.feld = null; else if (x) App.feld = { ...f, ...this.alsFeld(x) }; } // geöffnete Route: es gilt, was abgelegt ist
    Karte.alleZeigen(); if (FeldDlg.offen) FeldDlg.liste();
  },
  // Name und Kunde erfassen. x = { id?, name, kunde, geo }; ohne gespeichertes Feld dieser id wird es neu angelegt
  dialog(x, fertig) {
    const alt = x.id && this.get(x.id), ha = turf.area(x.geo) / 10000;
    const kunden = [...new Set([...this.liste().map(y => y.kunde), ...Daten.felder().map(f => f.kunde)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
    const d = Dlg.auf(`<div class="dkopf"><h2>${alt ? 'Eigenes Feld ändern' : 'Eigenes Feld speichern'}</h2></div><div class="dinhalt">
      <label class="fld"><span>Name (wird zum Dateinamen)</span><input class="input" id="gName" maxlength="40" value="${esc(x.name)}"></label>
      <label class="fld"><span>Kunde (freiwillig)</span><input class="input" id="gKunde" maxlength="60" list="gKunden" autocomplete="off" value="${esc(x.kunde || '')}"></label><datalist id="gKunden">${kunden.map(k => `<option value="${esc(k)}"></option>`).join('')}</datalist>
      <p class="klein">${fmtN(ha, 2)} ha. Das Feld bleibt in IM-Flugplan und wird nicht an MyJohnDeere gesendet.</p></div>
      <div class="dfuss">${alt ? '<button class="btn gefahr" id="gWeg" type="button">Löschen</button>' : ''}<button class="btn" data-zu type="button">Zurück</button><button class="btn primary" id="gOk" type="button">Speichern</button></div>`);
    const ok = () => {
      const rec = { id: alt ? alt.id : 'f-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), art: 'flaeche', name: $('#gName', d).value.trim() || x.name, kunde: $('#gKunde', d).value.trim(), ha: Math.round(ha * 100) / 100, geo: x.geo };
      Plaene.put(rec); Dlg.zu(); if (fertig) fertig(rec);
    };
    $('#gOk', d).addEventListener('click', ok); $$('input', d).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }));
    if (alt) $('#gWeg', d).addEventListener('click', () => this.loeschen(alt));
  },
  neu(name, geo) { // nach dem Zeichnen oder Antippen
    this.dialog({ name, geo }, rec => { Zeichnen.ende(); Karte.alleZeigen(); App.setFeld(this.alsFeld(rec)); this.gespeichert(); });
  },
  aendern() { // gewähltes Feld; früher gezeichnete Gebiete werden dabei als eigenes Feld gespeichert
    const f = App.feld; if (!f || f.fid) return;
    this.dialog(f, rec => { if (rec.id !== f.id) { App.letzte = App.letzte.filter(x => x.id !== f.id); App.setFeld(this.alsFeld(rec)); } this.nachfuehren(); App.neu(); this.gespeichert(); });
  },
  gespeichert() { toast(!Auth.hasSession() ? 'Feld liegt nur auf diesem Gerät. Für andere Geräte oben rechts bei Dropbox anmelden.' : !navigator.onLine ? 'Feld gespeichert. Es geht in die Dropbox, sobald wieder Internet da ist.' : 'Feld gespeichert'); },
  loeschen(x) {
    const d = Dlg.auf(`<div class="dkopf"><h2>Eigenes Feld löschen?</h2></div><div class="dinhalt"><p><b>${esc(x.name)}</b>${x.kunde ? '<br>' + esc(x.kunde) : ''}</p><p>Das Feld verschwindet auf allen Geräten. Abgelegte Routen zu diesem Feld bleiben bestehen.</p></div>
      <div class="dfuss"><button class="btn" id="gNein" type="button">Abbrechen</button><button class="btn gefahr" id="gJa" type="button">Ja, löschen</button></div>`);
    $('#gNein', d).addEventListener('click', () => Dlg.zu()); $('#gNein', d).focus();
    $('#gJa', d).addEventListener('click', () => { Plaene.del(x.id); Dlg.zu(); this.nachfuehren(); App.neu(); toast(`«${x.name}» gelöscht`); });
  }
};

/* ---------- Parzellen der amtlichen Vermessung ---------- */
const PARZ_AGRI = ['Acker_Wiese_Weide', 'Reben', 'uebrige_Intensivkultur'];
const PARZ_MIN = 100; // m²: kleinere Reste beim Wegschneiden fallen weg, jede Teilfläche gäbe sonst eine eigene Flugroute
// Flächen verbinden, Haarrisse zwischen Nachbarn schliessen, Reste weglassen → Geometrie oder null
function parzVerbinden(geos) {
  if (!geos.length) return null;
  let u = turf.feature(geos[0]); for (const g of geos.slice(1)) u = turf.union(u, turf.feature(g)) || u;
  const zu = turf.buffer(turf.buffer(u, 0.3, { units: 'meters' }), -0.3, { units: 'meters' }) || u, mp = zu.geometry.type === 'MultiPolygon' ? zu.geometry.coordinates : [zu.geometry.coordinates];
  const teile = mp.filter(p => turf.area(turf.polygon(p)) >= PARZ_MIN).map(p => p.map(r => r.map(([x, y]) => [+x.toFixed(7), +y.toFixed(7)])));
  return teile.length ? geometrie(teile) : null;
}
// Teil der Parzelle, der gemäss Bodenbedeckung Acker, Wiese, Weide oder Reben ist → Geometrie oder null
function parzSchneiden(geo, bedeckung) {
  const p = turf.feature(geo);
  return parzVerbinden(bedeckung.filter(b => b.geometry && /Polygon/.test(b.geometry.type) && PARZ_AGRI.includes(b.properties.Art)).map(b => turf.intersect(turf.feature(b.geometry), p)).filter(x => x && /Polygon/.test(x.geometry.type)).map(x => x.geometry));
}
async function parzHolen(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
const Parz = {
  P: [], busy: false, lauf: 0, // P: { egrid, nr, geo, agri: Geometrie | null (nichts gefunden) | undefined (noch nicht geladen), laedt }
  agri() { return ls('fp_parzagri') !== '0'; },
  async start() {
    this.P = []; this.lauf++; this.busy = false; $('#cAgri').checked = this.agri(); Karte.kataster(true);
    if (Karte.map.getZoom() < 16) toast('Näher hineinzoomen, damit die Parzellen sichtbar sind.');
  },
  ende() { this.P = []; this.lauf++; this.busy = false; Karte.kataster(false); },
  async tippen(ll) {
    if (this.busy) return; const n = this.lauf; this.busy = true; this.text();
    try {
      const j = await parzHolen(`https://api3.geo.admin.ch/rest/services/ech/MapServer/identify?geometry=${ll.lng.toFixed(7)},${ll.lat.toFixed(7)}&geometryType=esriGeometryPoint&layers=all:ch.kantone.cadastralwebmap-farbe&tolerance=0&sr=4326&returnGeometry=true&geometryFormat=geojson&lang=de`);
      if (n !== this.lauf) return;
      const r = (j.results || []).find(x => x.geometry && /Polygon/.test(x.geometry.type)); if (!r) { toast('An dieser Stelle wurde keine Parzelle gefunden.'); return; }
      const egrid = r.properties.egris_egrid || String(r.id), i = this.P.findIndex(p => p.egrid === egrid);
      if (i >= 0) this.P.splice(i, 1); else { this.P.push({ egrid, nr: r.properties.number || '?', geo: r.geometry }); this.bedeckung(); }
    } catch (e) { console.warn(e); if (n === this.lauf) toast(navigator.onLine ? 'Der Parzellendienst von swisstopo antwortet nicht. Später nochmals versuchen.' : 'Parzellen auswählen geht nur mit Internet.'); }
    finally { if (n === this.lauf) { this.busy = false; this.zeigen(); } }
  },
  async bedeckung() { // Bodenbedeckung der gewählten Parzellen nachladen
    if (!this.agri()) return; const n = this.lauf;
    await Promise.all(this.P.filter(p => p.agri === undefined && !p.laedt).map(async p => {
      p.laedt = true; const b = turf.bbox(p.geo);
      try {
        const j = await parzHolen(`https://wfs.geodienste.ch/av_0/deu?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=${encodeURIComponent('application/json; subtype=geojson')}&SRSNAME=EPSG:4326&TYPENAMES=ms:LCSF&COUNT=3000&BBOX=${[b[1], b[0], b[3], b[2]].map(v => v.toFixed(6)).join(',')},EPSG:4326`);
        p.agri = parzSchneiden(p.geo, j.features || []);
      } catch (e) { console.warn(e); p.fehler = true; }
      p.laedt = false;
    }));
    if (n === this.lauf) this.zeigen();
  },
  umschalten(an) { ls('fp_parzagri', an ? '1' : '0'); this.P.forEach(p => { p.fehler = false; }); this.bedeckung(); this.zeigen(); },
  zeigen() {
    const Z = Karte.zeichnung, ag = this.agri(); Z.clearLayers();
    for (const p of this.P) {
      const teil = ag && p.agri; L.geoJSON(p.geo, { interactive: false, style: teil ? { color: '#ffd400', weight: 2, dashArray: '6 5', fillOpacity: 0 } : { color: '#ffd400', weight: 3, fillOpacity: 0.25 } }).addTo(Z);
      if (teil) L.geoJSON(p.agri, { interactive: false, style: { color: '#ffd400', weight: 3, fillOpacity: 0.35 } }).addTo(Z);
      const [x, y] = turf.pointOnFeature(p.geo).geometry.coordinates; L.marker([y, x], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'fName', iconSize: [0, 0], html: `<span>${esc(p.nr)}</span>` }) }).addTo(Z);
    }
    this.text();
  },
  text() {
    const n = this.P.length, ag = this.agri(), ha = x => fmtN(this.P.reduce((s, p) => s + turf.area(x && p.agri ? p.agri : p.geo), 0) / 10000, 2), laedt = this.P.some(p => p.laedt), ohne = ag ? this.P.filter(p => !p.agri && !p.laedt) : [];
    $('#bFertig').disabled = !n || this.busy || (ag && laedt);
    $('#zTxt').textContent = this.busy ? 'Parzelle wird gesucht …' : !n ? 'Parzellen antippen, nochmals antippen entfernt sie wieder.'
      : `${n} Parzelle${n > 1 ? 'n' : ''} · ` + (!ag ? `${ha(false)} ha` : laedt ? 'Bodenbedeckung wird geladen …' : `${ha(true)} von ${ha(false)} ha` + (ohne.length ? `. ${ohne.map(p => p.nr).join(', ')} zählt ganz: ${ohne.some(p => p.fehler) ? 'Bodenbedeckung nicht erreichbar' : 'kein Kulturland gefunden'}` : ''));
  },
  fertig() {
    let geo = null; try { geo = parzVerbinden(this.P.map(p => (this.agri() && p.agri) || p.geo)); } catch (e) { console.warn(e); }
    if (!geo) { toast('Aus diesen Parzellen liess sich kein Gebiet bilden. Das Gebiet kann auch gezeichnet werden.'); return; }
    Eigen.neu(('Parz. ' + this.P.map(p => p.nr).join(', ')).slice(0, 40), geo);
  }
};
