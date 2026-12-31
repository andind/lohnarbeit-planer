'use strict';
/* IM-Flugplan – Flugrouten für die DJI Mavic 3M direkt auf der Fernbedienung (RC Pro Enterprise) erstellen.
   Feld wählen oder zeichnen → Zweck → Kontrolle auf der Karte → KMZ speichern → in DJI Pilot 2 von Hand importieren.
   Liest /jd-sync.json und /jd-feldgrenzen.json aus der Dropbox (schreibt der NAS-Dienst jd-sync); geplante Routen und eigene Felder in /flugplan.json (siehe ablage.js, parzellen.js).
   Eigene Angaben (Werte, zuletzt benutzte Gebiete) bleiben auf dem Gerät: localStorage fp_*, Felder in IndexedDB im-flugplan.
   Berechnung der Route: gemeinsam/flugroute.js (gleich wie IM-Applikationskarten). */
const APP_VERSION = '1.10', APP_STAND = '31.12.2026';
const CFG = window.APP_CONFIG || {};
const lsJson = k => { try { return JSON.parse(ls(k) || 'null'); } catch { return null; } };
const fmtN = (n, d = 0) => Number(n).toLocaleString('de-CH', { minimumFractionDigits: d, maximumFractionDigits: d });
const falten = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/* ---------- Felder und Feldgrenzen aus MyJohnDeere (über Dropbox, auf dem Gerät gespeichert) ---------- */
const { Auth, Drive } = imDropbox({ pre: 'fp', datei: '/flugplan.json', nachAbmelden: () => { ls('fp_tok', null); Daten.status(); } }); // fp_tok steht nicht in IM_TOK_KEYS → hier selbst entfernen
const IDB = {
  db: null,
  open() {
    return this.db || (this.db = new Promise((res, rej) => {
      const r = indexedDB.open('im-flugplan', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
  },
  async get(k) { try { const db = await this.open(); return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { return null; } },
  async set(k, v) { const db = await this.open(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
};
const Daten = {
  stamm: null, geo: null, busy: false, err: '',
  async start() { this.stamm = await IDB.get('stamm') || null; this.geo = await IDB.get('geo') || null; },
  async holen(key, pfad, format) { // → true, wenn neu geladen
    const r = await Drive.rpc('files/get_metadata', { path: pfad });
    if (r.status === 409) throw new Error(pfad + ' fehlt in der Dropbox (NAS-Dienst jd-sync prüfen)');
    if (!r.ok) throw new Error('Dropbox ' + r.status);
    const rev = (await r.json()).rev; if (this[key] && this[key].rev === rev) return false;
    const d = await Drive.loadPath('rev:' + rev); if (!d || d.format !== format) throw new Error(pfad + ' ist nicht lesbar');
    this[key] = { rev, stand: d.stand, d: key === 'geo' ? d.fields || {} : { clients: d.clients || [], farms: d.farms || [], fields: (d.fields || []).map(f => ({ id: f.id, name: f.name, client: f.client, farm: f.farm, flaeche: f.flaeche, archived: !!f.archived })) } };
    try { await IDB.set(key, this[key]); } catch { toast('Felder konnten nicht auf dem Gerät gespeichert werden (Speicher voll?). Ohne Internet fehlen sie.'); }
    return true;
  },
  async laden(vonHand) {
    if (this.busy) return; if (!Auth.hasSession()) { this.status(); return; }
    if (!navigator.onLine) { this.status(); if (vonHand) toast('Kein Internet. Es gelten die zuletzt geladenen Felder.'); return; }
    this.busy = true; this.err = ''; this.status(); let neu = false;
    try { neu = await this.holen('stamm', '/jd-sync.json', 'jd-sync'); neu = await this.holen('geo', '/jd-feldgrenzen.json', 'jd-feldgrenzen') || neu; if (vonHand) toast(neu ? 'Felder aus MyJohnDeere aktualisiert' : 'Felder sind aktuell'); }
    catch (e) { this.err = e.message || String(e); if (vonHand) toast('Felder konnten nicht geladen werden: ' + this.err); }
    this.busy = false; this.status();
    if (this.stamm && this.geo) { if (neu) Karte.alleZeigen(); App.grenzeNachfuehren(); if (FeldDlg.offen) FeldDlg.liste(); PlanDlg.liste(); }
  },
  status() {
    const S = Plaene.sync, fehler = this.err || (S && S.state === 'error' ? S.err : ''), offen = !!ls('fp_dirty'), n = this.stamm && this.geo, tag = n && this.geo.stand ? new Date(this.geo.stand).toLocaleDateString('de-CH', { day: 'numeric', month: 'numeric' }) : '';
    const [c, t] = !Auth.hasSession() ? ['warn', 'Bei Dropbox anmelden'] : this.busy ? ['busy', 'Felder laden …'] : S && S.state === 'busy' ? ['busy', 'Routen abgleichen …'] : fehler && navigator.onLine ? ['err', this.err ? 'Laden fehlgeschlagen' : 'Abgleich fehlgeschlagen'] : !navigator.onLine ? ['warn', offen ? 'Offline · noch nicht in der Dropbox' : n ? `Offline · Felder vom ${tag}` : 'Offline · keine Felder'] : n ? ['ok', `Felder vom ${tag}`] : ['warn', 'Keine Felder'];
    $('#syncDot').className = 'dot ' + c; $('#syncText').textContent = t; $('#syncBtn').title = fehler || 'Felder aus MyJohnDeere und geplante Routen neu laden';
  },
  grenzen(fid) { // aktive zuerst, dann neueste; ohne archivierte
    return ((this.geo && this.geo.d[fid]) || []).filter(g => g.geo && !g.archiviert).sort((a, b) => (!!b.aktiv - !!a.aktiv) || String(b.geaendert).localeCompare(String(a.geaendert)));
  },
  felder() { // Liste für die Auswahl: eigene Felder und die aus MyJohnDeere
    const E = Eigen.felder(); if (!this.stamm) return E;
    const k = new Map(this.stamm.d.clients.map(c => [c.id, c])), b = new Map(this.stamm.d.farms.map(f => [f.id, f.name]));
    return E.concat(this.stamm.d.fields.filter(f => !f.archived && !(k.get(f.client) || {}).archived).map(f => ({ fid: f.id, name: f.name, kunde: (k.get(f.client) || {}).name || '', betrieb: b.get(f.farm) || '', ha: f.flaeche, g: this.grenzen(f.id)[0] })));
  }
};
const geometrie = mp => mp.length === 1 ? { type: 'Polygon', coordinates: mp[0] } : { type: 'MultiPolygon', coordinates: mp };
// Abstand in m von [lon, lat] zu einer Grenze (MultiPolygon-Koordinaten); im Feld 0
function abstandZu(pos, mp) {
  const N = m3Netz(pos[0], pos[1], 0); let min = Infinity, innen = false;
  for (const poly of mp) {
    const P = poly[0].map(N.hin); let drin = false;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
      if ((ay > 0) !== (by > 0) && ax - ay * dx / dy > 0) drin = !drin;
    }
    if (drin) innen = true;
  }
  return innen ? 0 : min;
}

/* ---------- Karte ---------- */
const kachel = (l, z) => L.tileLayer(`https://wmts.geo.admin.ch/1.0.0/${l}/default/current/3857/{z}/{x}/{y}.jpeg`, { maxNativeZoom: z, maxZoom: 21, crossOrigin: true, attribution: '© swisstopo' });
const Karte = {
  start() {
    this.map = L.map('map', { zoomControl: true }).setView([47.04, 7.38], 14); this.map.attributionControl.setPrefix(false);
    this.luft = kachel('ch.swisstopo.swissimage', 19).addTo(this.map); this.lk = kachel('ch.swisstopo.pixelkarte-farbe', 18);
    this.map.createPane('kataster').style.zIndex = 380; this.map.createPane('alle').style.zIndex = 390; this.leinwand = L.canvas({ pane: 'alle', padding: 0.3 }); // alle Felder unter dem gewählten
    this.alle = L.layerGroup().addTo(this.map); this.namen = L.layerGroup().addTo(this.map); this.F = [];
    this.feld = L.layerGroup().addTo(this.map); this.route = L.layerGroup().addTo(this.map); this.wpNamen = L.layerGroup().addTo(this.map); this.WP = []; this.ort = L.layerGroup().addTo(this.map); this.zeichnung = L.layerGroup().addTo(this.map); this.startpunkt = L.layerGroup().addTo(this.map);
    this.map.on('click', e => { if (Zeichnen.aktiv) { if (Zeichnen.parz) Parz.tippen(e.latlng); else Zeichnen.ecke(e.latlng); } else if (App.startWahl) App.startSetzen([e.latlng.lng, e.latlng.lat]); else this.antippen([e.latlng.lng, e.latlng.lat]); });
    this.map.on('moveend', () => { this.beschriften(); this.wegpunkte(); });
    new ResizeObserver(() => this.map.invalidateSize()).observe($('#map'));
  },
  wechseln() { const lk = this.map.hasLayer(this.lk); this.map.removeLayer(lk ? this.lk : this.luft); (lk ? this.luft : this.lk).addTo(this.map); $('#bKarte').textContent = lk ? 'Landeskarte' : 'Luftbild'; },
  kataster(an) { // Parzellengrenzen der amtlichen Vermessung, nur während der Auswahl
    if (!this.kat) this.kat = L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.kantone.cadastralwebmap-farbe/default/current/3857/{z}/{x}/{y}.png', { pane: 'kataster', minZoom: 15, maxNativeZoom: 20, maxZoom: 21, crossOrigin: true });
    if (an) this.kat.addTo(this.map); else this.map.removeLayer(this.kat);
  },
  alleZeigen() { // Grenzen aller Felder aus MyJohnDeere (v1.1), je Feld die aktive bzw. neueste; eigene Felder orange (v1.9)
    this.alle.clearLayers(); this.F = Daten.felder().filter(f => f.g).map(f => Object.assign(f, { geo: geometrie(f.g.geo) }));
    for (const f of this.F) {
      const l = L.geoJSON(f.geo, { pane: 'alle', renderer: this.leinwand, interactive: false, style: { color: f.eigen ? '#ff9f1c' : '#00e5ff', weight: 2, fillOpacity: 0.06 } }).addTo(this.alle); f.mitte = l.getBounds().getCenter();
    }
    this.beschriften();
  },
  beschriften() { // Feldnamen erst ab Zoom 16 und nur im Ausschnitt
    this.namen.clearLayers(); if (this.map.getZoom() < 16) return;
    const b = this.map.getBounds();
    for (const f of this.F.filter(x => b.contains(x.mitte)).slice(0, 60)) L.marker(f.mitte, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'fName', iconSize: [0, 0], html: `<span>${esc(f.name)}</span>` }) }).addTo(this.namen);
  },
  antippen(pos) { // Feld unter dem Finger wählen; liegen mehrere übereinander, das kleinste
    const f = this.F.filter(x => abstandZu(pos, x.g.geo) === 0).sort((a, b) => turf.area(a.geo) - turf.area(b.geo))[0];
    if (f && !(App.feld && App.feld.id === (f.fid || f.id))) App.setFeld(f.eigen ? Eigen.alsFeld(f) : App.ausGrenze(f, f.g));
  },
  zeigen(geo, einpassen) {
    this.feld.clearLayers(); if (!geo) return;
    const l = L.geoJSON(geo, { interactive: false, style: { color: '#ffd400', weight: 4, fillOpacity: 0.12 } }).addTo(this.feld);
    if (einpassen) this.map.fitBounds(l.getBounds(), { padding: [36, 36], maxZoom: 18 });
  },
  startZeigen(pos) { // Startpunkt der Geländefolge, lässt sich ziehen
    this.startpunkt.clearLayers(); if (!pos) return;
    L.marker([pos[1], pos[0]], { draggable: true, icon: L.divIcon({ className: 'startM', iconSize: [34, 34], html: 'S' }), title: 'Startpunkt' }).on('dragend', e => { const p = e.target.getLatLng(); App.startSetzen([p.lng, p.lat]); }).addTo(this.startpunkt);
  },
  routen(rs) {
    this.route.clearLayers(); this.WP = rs.flatMap(r => r.linien.map((p, i) => ({ ll: [p[1], p[0]], text: String(i + 1) + (r.H ? ` · ${Math.round(r.H[i])} m` : '') })));
    for (const r of rs) {
      const ll = r.linien.map(p => [p[1], p[0]]); if (!ll.length) continue;
      L.polyline(ll, { color: '#c026d3', weight: 3, interactive: false }).addTo(this.route);
      ll.forEach(p => L.circleMarker(p, { radius: 4, color: '#c026d3', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(this.route));
      L.circleMarker(ll[0], { radius: 8, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1, interactive: false }).addTo(this.route);
    }
    this.wegpunkte();
  },
  wegpunkte() { // Nummern (bei Geländefolge mit Höhe ab Startpunkt) nur, wo sie Platz haben; beim Hineinzoomen erscheinen alle
    this.wpNamen.clearLayers(); const b = this.map.getBounds(), da = [];
    for (const w of this.WP) {
      if (!b.contains(w.ll)) continue;
      const p = this.map.latLngToContainerPoint(w.ll), breit = w.text.length * 7.5 + 12; if (da.some(q => Math.abs(q.x - p.x) < (q.breit + breit) / 2 && Math.abs(q.y - p.y) < 21)) continue;
      da.push({ x: p.x, y: p.y, breit }); L.marker(w.ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'wpNr', iconSize: [0, 0], html: `<span>${w.text}</span>` }) }).addTo(this.wpNamen);
    }
  }
};
const Ort = {
  pos: null,
  holen() { // → [lon, lat] oder null (mit Meldung)
    return new Promise(res => {
      if (!navigator.geolocation) { toast('Dieses Gerät liefert keinen Standort.'); res(null); return; }
      navigator.geolocation.getCurrentPosition(p => {
        this.pos = [p.coords.longitude, p.coords.latitude]; Karte.ort.clearLayers();
        L.circleMarker([this.pos[1], this.pos[0]], { radius: 9, color: '#fff', weight: 3, fillColor: '#1f5fae', fillOpacity: 1, interactive: false }).addTo(Karte.ort); res(this.pos);
      }, e => { toast(e.code === 1 ? 'Standort ist gesperrt. Im Browser für diese Seite erlauben.' : 'Kein Standort gefunden. Im Freien nochmals versuchen.'); res(null); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });
  }
};

/* ---------- Gebiet zeichnen oder Parzellen antippen (parzellen.js) ---------- */
const Zeichnen = {
  aktiv: false, parz: false, P: [],
  start(parz) { this.aktiv = true; this.parz = !!parz; this.P = []; $('#zeichnen').hidden = false; $('#agriRow').hidden = !parz; $('#zeichnen').classList.toggle('parz', !!parz); $('#bZurueck').hidden = !!parz; App.startWahl = false; Karte.startZeigen(null); Karte.feld.clearLayers(); Karte.routen([]); if (parz) { Parz.start(); Parz.zeigen(); } else this.anzeigen(); },
  ende() { if (this.parz) Parz.ende(); this.aktiv = this.parz = false; this.P = []; $('#zeichnen').hidden = true; Karte.zeichnung.clearLayers(); App.neu(); },
  ecke(ll) { if (!this.aktiv) return; this.P.push([ll.lng, ll.lat]); this.anzeigen(); },
  zurueck() { this.P.pop(); this.anzeigen(); },
  anzeigen() {
    const Z = Karte.zeichnung, ll = () => this.P.map(p => [p[1], p[0]]); Z.clearLayers();
    const f = L.polygon(ll(), { color: '#ffd400', weight: 3, fillOpacity: 0.12, interactive: false }).addTo(Z);
    this.P.forEach((p, i) => L.marker([p[1], p[0]], { draggable: true, icon: L.divIcon({ className: 'zEcke', iconSize: [26, 26] }) })
      .on('drag', e => { this.P[i] = [e.latlng.lng, e.latlng.lat]; f.setLatLngs(ll()); }).on('dragend', () => this.text()).addTo(Z));
    this.text();
  },
  gebiet() { return { type: 'Polygon', coordinates: [[...this.P, this.P[0]]] }; },
  text() {
    const n = this.P.length; $('#bZurueck').disabled = !n; $('#bFertig').disabled = n < 3;
    $('#zTxt').textContent = n < 3 ? `Ecken der Reihe nach antippen (${n} von mind. 3)` : `${n} Ecken · ${fmtN(turf.area(this.gebiet()) / 10000, 2)} ha. Ecken lassen sich ziehen.`;
  },
  fertig() {
    if (this.parz) { Parz.fertig(); return; }
    const geo = this.gebiet();
    if (turf.kinks(geo).features.length) { toast('Die Linien kreuzen sich. Ecken der Reihe nach rund um das Gebiet setzen.'); return; }
    const d = new Date(), vorgabe = `Gebiet ${d.getDate()}.${d.getMonth() + 1}. ${d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}`;
    Eigen.neu(vorgabe, geo);
  }
};

/* ---------- Dialoge ---------- */
const Dlg = {
  // bewusst ohne <dialog>/showModal: im Firefox der RC Pro ging das Fenster nicht auf (28.12.2026, v1.2)
  auf(html, hoch) {
    PlanDlg.offen = false; const d = $('#dlg'); d.innerHTML = html; d.classList.toggle('hoch', !!hoch); $('#dlgBg').hidden = false; $('main').inert = $('header').inert = true;
    $$('[data-zu]', d).forEach(b => b.addEventListener('click', () => this.zu())); d.focus({ preventScroll: true }); return d;
  },
  zu() { $('#dlgBg').hidden = true; $('#dlg').innerHTML = ''; $('main').inert = $('header').inert = false; FeldDlg.offen = false; FeldDlg.nah = false; PlanDlg.offen = false; }
};
// Herkunft eines Feldes (Wunsch 31.12.2026), Farben wie die Grenzen auf der Karte
const herkunft = f => f.fid ? '<span class="herk jd">John Deere</span>' : '<span class="herk eigen">IM-Flugplan</span>';
const FeldDlg = {
  offen: false, nah: false, Z: [],
  auf() {
    this.offen = true;
    const d = Dlg.auf(`<div class="dkopf"><input class="input" id="fSuche" type="search" placeholder="Feld oder Kunde suchen" aria-label="Feld oder Kunde suchen" autocomplete="off"><button class="btn" id="fNah" type="button">In meiner Nähe</button><button class="btn" data-zu type="button">Schliessen</button></div><div class="dinhalt" id="fListe"></div>`, true);
    $('#fSuche', d).addEventListener('input', () => this.liste());
    $('#fNah', d).addEventListener('click', async () => { const b = $('#fNah'); b.disabled = true; b.textContent = 'Standort suchen …'; const p = await Ort.holen(); if (!this.offen) return; b.disabled = false; b.textContent = 'In meiner Nähe'; if (p) { this.nah = true; $('#fSuche').value = ''; this.liste(); } });
    $('#fListe', d).addEventListener('click', e => { const z = e.target.closest('[data-i]'); if (z) this.waehlen(this.Z[+z.dataset.i]); });
    this.liste();
  },
  treffer(q, pos) { // Felder: alle Suchwörter müssen vorkommen; mit Standort nach Entfernung, sonst nach Kunde und Name
    const w = falten(q).split(' ').filter(Boolean), F = Daten.felder().filter(f => { const t = falten(`${f.name} ${f.kunde} ${f.betrieb}`); return w.every(x => t.includes(x)); });
    if (pos) { F.forEach(f => { f.m = f.g ? abstandZu(pos, f.g.geo) : Infinity; }); return F.sort((a, b) => a.m - b.m); }
    return F.sort((a, b) => a.kunde.localeCompare(b.kunde, 'de') || a.name.localeCompare(b.name, 'de', { numeric: true }));
  },
  liste() {
    const q = $('#fSuche').value, F = this.treffer(q, this.nah ? Ort.pos : null), letzte = q || this.nah ? [] : App.letzte, MAX = 80; this.Z = [...letzte, ...F.slice(0, MAX)];
    const zeile = (f, i) => { const m = f.m, weg = m === undefined || m === Infinity ? '' : m === 0 ? 'hier' : m < 1000 ? `${fmtN(Math.round(m / 10) * 10)} m` : `${fmtN(m / 1000, 1)} km`, ohne = f.fid && !f.geo && !f.g;
      return `<button type="button" class="zeile${ohne ? ' ohne' : ''}" data-i="${i}"><span><b>${esc(f.name)}</b><small>${esc([f.kunde, f.fid || Eigen.get(f.id) ? '' : 'nur auf diesem Gerät', ohne ? 'keine Feldgrenze' : ''].filter(Boolean).join(' · '))}</small></span>${herkunft(f)}<em>${weg ? weg + ' · ' : ''}${f.ha != null ? fmtN(f.ha, 2) + ' ha' : ''}</em></button>`; };
    const leer = !Auth.hasSession() && !Daten.stamm ? '<p>Zuerst oben rechts bei Dropbox anmelden. Ist IM-Applikationskarten auf diesem Gerät schon angemeldet, gilt das auch hier.</p>' : !Daten.stamm ? `<p>${Daten.busy ? 'Felder werden geladen …' : 'Noch keine Felder auf diesem Gerät. Einmal mit Internet öffnen.'}</p>` : '<p>Kein Feld gefunden.</p>';
    $('#fListe').innerHTML = (letzte.length ? '<h3>Zuletzt benutzt</h3>' + letzte.map(zeile).join('') : '') + (F.length ? `<h3>${this.nah ? 'Nächstgelegene Felder' : 'Alle Felder'}</h3>` + F.slice(0, MAX).map((f, i) => zeile(f, i + letzte.length)).join('') + (F.length > MAX ? `<p class="klein">${F.length - MAX} weitere Felder. Suche eingrenzen.</p>` : '') : leer);
  },
  waehlen(f) {
    if (f.fid) { const g = Daten.grenzen(f.fid)[0]; if (g) f = App.ausGrenze(f, g); else if (!f.geo) { toast('Zu diesem Feld gibt es in MyJohnDeere keine Feldgrenze. Das Gebiet lässt sich auf der Karte zeichnen oder mit Parzellen wählen.'); return; } }
    Dlg.zu(); App.setFeld(f.eigen ? Eigen.alsFeld(f) : f);
  }
};

/* ---------- Programm ---------- */
const WERTE = [['h', 'Flughöhe (m)', 12, 120, 5], ['q', 'Überlappung seitlich (%)', 10, 90, 5], ['l', 'Überlappung nach vorne (%)', 10, 90, 5], ['p', 'Geschwindigkeit (% der höchsten)', 30, 100, 10], ['r', 'Rand (m)', 0, 100, 5], ['a', 'Abstand zur Grenze (m)', 2, 50, 1], ['s', 'Sichere Startflughöhe (m)', 5, 120, 5], ['k', 'Kurswinkel (°)', 0, 359, 5]];
const TEMPO_STD = 80; // Geschwindigkeit in % der höchsten, Entscheid 28.12.2026 (M3_STD bleibt bei 100, IM-Applikationskarten unverändert)
const App = {
  feld: null, plan: null, letzte: [], rs: [], fehlt: false, startWahl: false, gelBusy: false, gelErr: '', E: { zweck: 'duengung', duengung: {}, unkraut: {} }, // plan = geöffnete abgelegte Route (ablage.js)
  wRoh() { return Object.assign({}, M3_STD[this.E.zweck], { p: TEMPO_STD, i: false, a: 5, g: false }, this.E[this.E.zweck]); },
  w() { // i = im Feld bleiben, g = Gelände folgen (nur mit i), a = Abstand zur Grenze; geht in Pilot 2 nur relativ zum Startpunkt (siehe infeld.js)
    const w = this.wRoh(); return w.i ? Object.assign(w, { m: 'rel' }) : w;
  },
  setWert(k, v) { this.E[this.E.zweck] = Object.assign({}, this.E[this.E.zweck], { [k]: v }); this.merken(); },
  merken() { if (!this.plan) ls('fp_werte', JSON.stringify(this.E)); this.neu(); }, // Werte einer geöffneten Route ändern die Vorgaben des Geräts nicht
  werteLaden() { const e = lsJson('fp_werte'); this.E = Object.assign({ zweck: 'duengung', duengung: {}, unkraut: {} }, e && M3_STD[e.zweck] ? e : null); },
  planSetzen(p) { this.plan = p || null; ls('fp_plan', p ? p.id : null); },
  planAuf(p) { // abgelegte Route öffnen: Gebiet und Werte von dort
    this.werteLaden(); this.E = { ...this.E, zweck: p.zweck, [p.zweck]: { ...p.w } }; this.setFeld(p.feld, p);
  },
  planZu() { this.planSetzen(null); this.werteLaden(); this.grenzeNachfuehren(); },
  plaeneNeu() { // Routen oder eigene Felder geändert (Abgleich, Löschen)
    Eigen.nachfuehren(); PlanDlg.liste(); const alt = this.plan; if (Zeichnen.aktiv) return; if (!alt) { this.neu(); return; }
    const p = Plaene.get(alt.id);
    if (!p) { this.planZu(); toast(`Die Route «${alt.name}» wurde gelöscht.`); } else if (p.upd !== alt.upd && !this.planGeaendert()) { this.planAuf(p); toast(`Die Route «${p.name}» wurde auf einem anderen Gerät geändert und ist hier nachgeführt.`); } else { if (p.upd !== alt.upd) toast(`Die Route «${p.name}» wurde auch auf einem anderen Gerät geändert. Beim Ablegen gilt der Stand von hier.`); this.plan = p; this.neu(); }
  },
  planGeaendert() { const k = p => JSON.stringify(planKern(p.zweck, p.w, p.feld)); return !!(this.plan && this.feld) && k(this.plan) !== k({ zweck: this.E.zweck, w: this.wRoh(), feld: this.feld }); },
  ausGrenze(f, g) { return { id: f.fid, fid: f.fid, name: f.name, kunde: f.kunde, ha: g.ha ?? f.ha, gid: g.id || g.name || '', aktiv: !!g.aktiv, geo: geometrie(g.geo) }; },
  setFeld(f, plan) { // plan = Feld gehört zu dieser abgelegten Route; ohne: neues Feld, die geöffnete Route wird geschlossen
    if (Zeichnen.aktiv) Zeichnen.ende();
    if (this.plan && !plan) this.werteLaden();
    this.planSetzen(plan);
    const alt = [this.feld, ...this.letzte].find(x => x && x.id === f.id) || {}, gel = f.gel || alt.gel; this.startWahl = false; this.gelErr = '';
    this.feld = Object.assign({}, f, { ha: f.ha ?? turf.area(f.geo) / 10000, start: f.start || alt.start, gel: gelPasst(gel, f.geo) ? gel : undefined }); // Startpunkt und Höhen des Feldes behalten
    this.feldMerken(); this.neu(true);
  },
  feldMerken() { this.letzte = [this.feld, ...this.letzte.filter(x => x.id !== this.feld.id)].slice(0, 8); ls('fp_letzte', JSON.stringify(this.letzte)); },
  startSetzen(pos) { this.startWahl = false; if (!this.feld) return; this.feld.start = pos; this.feldMerken(); this.neu(); },
  async gelHolen() { // Höhengitter des Feldes einmal laden
    const f = this.feld; if (this.gelBusy || !f) return; this.gelBusy = true; this.gelErr = '';
    try { const g = await gelLaden(f.geo); if (this.feld && this.feld.geo === f.geo) { this.feld.gel = g; this.feldMerken(); } }
    catch (e) { console.warn(e); if (this.feld && this.feld.geo === f.geo) this.gelErr = navigator.onLine ? e.message || String(e) : 'kein Internet'; }
    this.gelBusy = false; this.neu();
  },
  gelStand() { // Was fehlt noch für die Geländefolge? '' = bereit
    const f = this.feld; if (!f) return 'Zuerst ein Feld wählen.';
    if (!f.gel) return this.gelErr ? `Geländehöhen konnten nicht geladen werden: ${this.gelErr}.` : 'Geländehöhen werden geladen …';
    if (!f.start) return 'Startpunkt setzen: auf der Karte oder mit dem Standort der Fernbedienung.';
    return isNaN(gelHoehe(f.gel, f.start)) ? 'Der Startpunkt liegt zu weit weg. Er darf höchstens rund 50 m neben dem Feld sein.' : '';
  },
  grenzeNachfuehren() { // neue Daten aus MyJohnDeere: gewählte Grenze auffrischen
    const f = this.feld; if (this.plan || !f || !f.fid) { this.neu(); return; } // geöffnete Route: Grenze bleibt, neu() weist darauf hin
    const g = Daten.grenzen(f.fid).find(x => (x.id || x.name || '') === f.gid) || Daten.grenzen(f.fid)[0];
    if (g && JSON.stringify(geometrie(g.geo)) !== JSON.stringify(f.geo)) { this.setFeld(this.ausGrenze(f, g)); toast('Die Feldgrenze wurde in MyJohnDeere geändert und ist hier nachgeführt.'); } else this.neu();
  },
  neu(einpassen) {
    const f = this.feld, w = this.w(), c = w.i ? inFeldRechnen(w) : m3Rechnen(w.h, w.q, w.l, w.p), fehler = m3Fehler(w);
    this.fehlt = false; const gel = w.i && w.g; if (gel && f && !f.gel && !this.gelErr) this.gelHolen(); const gelFehlt = gel ? this.gelStand() : '';
    try { if (gelFehlt) this.rs = []; else if (f && w.i) { const x = inFeldRouten(f.geo, w, Date.now(), gel ? { G: f.gel, start: f.start } : null); this.rs = x.routen; this.fehlt = x.fehlt; } else this.rs = f ? m3GebietRouten(f.geo, w, Date.now()) : []; } catch (e) { console.warn(e); this.rs = []; }
    const ok = this.rs.length > 0 && this.rs.every(r => r.linien.length >= 2);
    if (!Zeichnen.aktiv) { Karte.zeigen(f && f.geo, einpassen); Karte.routen(ok ? this.rs : []); Karte.startZeigen(gel && f ? f.start : null); }
    $('#bFeld').innerHTML = f ? `<b>${esc(f.name)}</b><small>${esc([f.kunde, fmtN(f.ha, 2) + ' ha'].filter(Boolean).join(' · '))}</small>${herkunft(f)}` : '<b>Feld wählen</b><small>suchen oder auf der Karte antippen</small>';
    const p = this.plan, G = f && f.fid ? Daten.grenzen(f.fid) : [], x = p && Daten.geo && grenzeGeaendert(f, G), anders = this.planGeaendert(), n = Plaene.liste().length; $('#grzRow').hidden = G.length < 2 || !!x;
    $('#bEigen').hidden = !f || !!f.fid || !!p; $('#bEigen').textContent = f && Eigen.get(f.id) ? 'Feld umbenennen oder löschen' : 'Als eigenes Feld speichern';
    $('#planBox').hidden = !p; $('#planTxt').innerHTML = p ? `<b>${esc(p.name)}</b><small>${esc([p.bem, anders ? 'geändert, noch nicht abgelegt' : 'abgelegt ' + datumZeit(p.upd)].filter(Boolean).join(' · '))}</small>` : '';
    $('#planHinw').hidden = !x; $('#planHinwTxt').textContent = x ? x.text : ''; $('#bGrzNeu').hidden = !(x && x.g); $('#bPlaene').textContent = 'Geplante Routen' + (n ? ` (${n})` : ''); $('#bAblegen').textContent = p ? (anders ? 'Änderung ablegen' : 'Ändern') : 'Route ablegen';
    $('#sGrz').innerHTML = G.map((g, i) => `<option value="${i}"${(g.id || g.name || '') === f.gid ? ' selected' : ''}>${esc(g.name || 'Grenze')}${g.ha != null ? ' · ' + fmtN(g.ha, 2) + ' ha' : ''}${g.aktiv ? ' · aktiv' : ''}</option>`).join('');
    $$('#zweck button').forEach(b => { b.classList.toggle('on', b.dataset.z === this.E.zweck); b.setAttribute('aria-pressed', String(b.dataset.z === this.E.zweck)); });
    $('#kurz').innerHTML = `<b>${w.h} m</b> ${w.m === 'agl' ? 'über Boden (AGL)' : gel ? 'über Gelände' : 'über Startpunkt'}, Überlappung ${w.q}/${w.l}\u00a0%, ${w.i ? `${w.a}\u00a0m Abstand zur Grenze` : `Rand ${w.r}\u00a0m`}, Tempo ${w.p}\u00a0% = ${fmtN(c.v, 1)}\u00a0m/s`;
    WERTE.forEach(([k]) => { $('#w_' + k).value = w[k]; }); $('#sModus').value = w.m; $('#sModus').parentNode.hidden = w.i; $('#gelBox').hidden = !w.i; $('#cGel').checked = w.g; $('#gelTeil').hidden = !gel; $('#bStart').textContent = this.startWahl ? 'Auf die Karte tippen …' : 'Startpunkt auf Karte'; $('#bStart').disabled = $('#bStartOrt').disabled = !f; $('#gelTxt').textContent = gelFehlt; $('#gelTxt').hidden = !gelFehlt; $('#bGelNeu').hidden = !(gel && this.gelErr); $('#cInnen').checked = w.i; $('#w_r').parentNode.hidden = w.i; $('#w_a').parentNode.hidden = !w.i;
    $('#hinwModus').hidden = !fehler && w.m === 'agl'; $('#hinwModus').textContent = fehler || (gel ? 'Genau beim Punkt S starten: Steht die Drohne dort 5 m höher oder tiefer, fliegt sie überall 5 m höher oder tiefer. Bäume, Masten und Leitungen kennt das Höhenmodell nicht. Rückkehrhöhe gilt ab Startpunkt, über alle Hindernisse stellen.' : w.i ? 'Höhe gilt ab Startpunkt, ohne Geländefolge. Im Feld an der höchsten Stelle starten. An- und Rückflug gehören nicht zur Route: Rückkehrhöhe über alle Hindernisse stellen.' : 'Nur auf ebenem Feld, Start auf gleicher Höhe wie das Feld. Der Drohne fehlt so die Geländefolge.');
    this.kontrolle(f, c, ok, w, gelFehlt); $('#bSpeichern').disabled = $('#bAblegen').disabled = !ok || !!fehler;
  },
  kontrolle(f, c, ok, w, gelFehlt) {
    let h = '<p class="klein" style="margin:0">Zuerst ein Feld wählen, auf der Karte antippen, ein Gebiet zeichnen oder Parzellen antippen.</p>', lat = 47.04, lon = 7.38; $('#fussTxt').textContent = '';
    if (f && gelFehlt) h = `<p class="klein" style="margin:0">${esc(gelFehlt)}</p>`;
    else if (f && !ok) h = `<p class="hinw">Für dieses Gebiet liessen sich keine Fluglinien berechnen. ${w.i ? 'Das Feld ist wohl zu schmal für den Abstand zur Grenze.' : 'Gebiet prüfen oder tiefer fliegen.'}</p>`;
    if (f && ok) {
      const weg = this.rs.reduce((x, r) => x + r.weg, 0), min = Math.max(1, Math.ceil((weg / c.v + this.rs.reduce((x, r) => x + (r.halte || 0), 0) * INFELD_HALT) / 60)); [lon, lat] = turf.centroid(f.geo).geometry.coordinates;
      $('#fussTxt').textContent = `Rund ${fmtN(min)} min Flugzeit · ${fmtN(Math.ceil(weg / c.bild))} Auslösungen`;
      h = `<dl class="zahlen"><div><dt>Flugzeit</dt><dd>${fmtN(min)} min</dd></div><div><dt>Auslösungen</dt><dd>${fmtN(Math.ceil(weg / c.bild))}</dd></div><div><dt>Tempo</dt><dd>${fmtN(c.v, 1)} m/s</dd></div></dl>
        <p class="klein">Geschätzt, ohne Start und Rückflug. Auflösung <b>${fmtN(c.ms, 1)} cm</b> Multispektral, <b>${fmtN(c.rgb, 1)} cm</b> RGB. Linienabstand ${fmtN(c.abstand)} m. Höchste Geschwindigkeit bei dieser Höhe und Überlappung: ${fmtN(c.vmax, 1)} m/s.</p>
        ${min > 30 ? '<p class="hinw" style="margin-top:8px">Über 30 Minuten: Akkuwechsel einplanen oder höher fliegen.</p>' : ''}${this.rs.length > 1 ? `<p class="hinw" style="margin-top:8px">${this.rs.length} Teilflächen geben ${this.rs.length} Dateien.</p>` : ''}${this.fehlt ? '<p class="hinw" style="margin-top:8px">Schmale Teile des Feldes sind für den Abstand zur Grenze zu eng und fehlen in der Route.</p>' : ''}`;
      if (w.i && w.g) {
        const H = this.rs.flatMap(r => r.H), z0 = gelHoehe(f.gel, f.start), lo = Math.min(...H), hi = Math.max(...H), G = gelBereich(f.gel, this.rs.flatMap(r => r.linien));
        h += `<p class="klein">Gelände unter der Route <b>${fmtN(G[0])} bis ${fmtN(G[1])} m ü. M.</b>, Startpunkt ${fmtN(z0)} m. Die Drohne fliegt <b>${fmtN(lo)} bis ${fmtN(hi)} m</b> über dem Startpunkt und bleibt damit ${fmtN(Math.min(...this.rs.map(r => r.ueber[0])))} bis ${fmtN(Math.max(...this.rs.map(r => r.ueber[1])))} m über dem Gelände.</p>`;
      }
    }
    const d = new Date(), s = m3Fenster(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), lat, lon), uhr = t => new Date(t).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
    $('#kontrolle').innerHTML = h + `<p class="klein">${s.von === null ? `Sonne heute höchstens ${fmtN(s.max)}°. DJI empfiehlt für Multispektral mindestens 30°.` : `Sonne heute über 30°: <b>${uhr(s.von)} bis ${uhr(s.bis)}</b>`}</p>`;
  },
  async speichern() {
    const f = this.feld, w = this.w(); if (!f || m3Fehler(w) || !this.rs.length) return;
    const b = $('#bSpeichern'), name = m3Dateiname(this.plan ? this.plan.name : f.name, w.h) + (w.i ? '_innen' : '') + (w.i && w.g ? '_gelaende' : ''), rs = this.rs, namen = rs.map((_, i) => name + (rs.length > 1 ? '_' + (i + 1) : '') + '.kmz'); b.disabled = true;
    try {
      for (let i = 0; i < rs.length; i++) { if (i) await new Promise(r => setTimeout(r, 800)); download(namen[i], await m3Kmz(rs[i])); }
      Dlg.auf(`<div class="dkopf"><h2>Flugroute gespeichert</h2></div><div class="dinhalt"><p><b>${namen.map(esc).join('<br>')}</b><br>im Ordner «Download»</p>
        <h3>In DJI Pilot 2</h3><ol><li>«Flugroute» öffnen, dann «Route importieren (KMZ/KML)».</li><li>Im internen Speicher den Ordner «Download» öffnen und die Datei wählen.</li><li>Lage, Flughöhe und Hindernisse auf der Karte prüfen.${w.i ? ' Die Runde der Grenze entlang muss zu sehen sein.' : ''}${w.i && w.g ? ' Die Wegpunkte müssen verschiedene Höhen haben.' : ''}</li></ol>
        <h3>Vor dem Start von Hand einstellen</h3><ul>${w.i && w.g ? '<li>Drohne genau beim Startpunkt S aufstellen</li>' : ''}<li>RTK auf FIX</li><li>Rückkehrhöhe über alle Hindernisse</li><li>Weissabgleich RGB fest auf «sonnig»</li></ul></div>
        <div class="dfuss"><button class="btn primary" data-zu type="button">Fertig</button></div>`);
    } catch (e) { console.warn(e); toast('Die Flugroute konnte nicht gespeichert werden: ' + e.message); }
    b.disabled = false;
  },
  init() {
    $('#appVer').textContent = `v${APP_VERSION}`; $('#appVer').title = 'Stand ' + APP_STAND;
    this.werteLaden();
    this.letzte = (lsJson('fp_letzte') || []).filter(f => f && f.geo && f.geo.coordinates);
    $('#werte').innerHTML = WERTE.map(([k, t]) => `<div class="wert"><span>${t}</span><button class="btn" type="button" data-k="${k}" data-d="-1" aria-label="${t} kleiner">−</button><input class="input" id="w_${k}" type="number" inputmode="numeric" aria-label="${t}"${k === 'k' ? ' placeholder="auto"' : ''}><button class="btn" type="button" data-k="${k}" data-d="1" aria-label="${t} grösser">+</button></div>`).join('');
    const setzen = (k, v) => { const [, , min, max] = WERTE.find(x => x[0] === k); this.setWert(k, k === 'k' ? (Math.round(v) + 360) % 360 : Math.min(max, Math.max(min, Math.round(v)))); };
    $('#werte').addEventListener('click', ev => {
      const b = ev.target.closest('[data-d]'); if (!b) return;
      const k = b.dataset.k, st = WERTE.find(x => x[0] === k)[4], ist = this.w()[k] !== '' ? +this.w()[k] : this.feld ? m3Kurs((this.feld.geo.type === 'MultiPolygon' ? this.feld.geo.coordinates[0] : this.feld.geo.coordinates)[0].slice(0, -1)) : 0;
      setzen(k, +b.dataset.d > 0 ? (Math.floor(ist / st) + 1) * st : (Math.ceil(ist / st) - 1) * st);
    });
    $('#werte').addEventListener('change', ev => { const k = ev.target.id.slice(2), v = parseFloat(ev.target.value); if (isNaN(v)) { if (k === 'k') this.setWert('k', ''); else this.neu(); } else setzen(k, v); });
    $$('#zweck button').forEach(b => b.addEventListener('click', () => { this.E.zweck = b.dataset.z; this.merken(); }));
    $('#cInnen').addEventListener('change', ev => this.setWert('i', ev.target.checked));
    $('#cGel').addEventListener('change', ev => { this.gelErr = ''; this.startWahl = false; this.setWert('g', ev.target.checked); });
    $('#bStart').addEventListener('click', () => { this.startWahl = !this.startWahl; this.neu(); });
    $('#bStartOrt').addEventListener('click', async () => { const p = await Ort.holen(); if (p) this.startSetzen(p); });
    $('#bGelNeu').addEventListener('click', () => { this.gelErr = ''; this.neu(); });
    $('#sModus').addEventListener('change', ev => this.setWert('m', ev.target.value));
    $('#bStd').addEventListener('click', () => { this.E[this.E.zweck] = {}; this.merken(); });
    $('#sGrz').addEventListener('change', ev => this.setFeld(this.ausGrenze(this.feld, Daten.grenzen(this.feld.fid)[+ev.target.value]), this.plan));
    $('#bPlaene').addEventListener('click', () => PlanDlg.auf()); $('#bAblegen').addEventListener('click', () => PlanDlg.ablegen()); $('#bPlanZu').addEventListener('click', () => this.planZu());
    $('#bGrzNeu').addEventListener('click', () => { const x = grenzeGeaendert(this.feld, Daten.grenzen(this.feld.fid)); if (x && x.g) { this.setFeld(this.ausGrenze(this.feld, x.g), this.plan); toast('Neue Feldgrenze übernommen. Mit «Änderung ablegen» gilt sie auf allen Geräten.'); } });
    $('#bFeld').addEventListener('click', () => FeldDlg.auf()); document.addEventListener('keydown', ev => { if (ev.key === 'Escape') Dlg.zu(); });
    $('#bZeichnen').addEventListener('click', () => Zeichnen.start()); $('#bParz').addEventListener('click', () => Zeichnen.start(true)); $('#cAgri').addEventListener('change', ev => Parz.umschalten(ev.target.checked)); $('#bEigen').addEventListener('click', () => Eigen.aendern()); $('#bZurueck').addEventListener('click', () => Zeichnen.zurueck());
    $('#bAbbruch').addEventListener('click', () => Zeichnen.ende()); $('#bFertig').addEventListener('click', () => Zeichnen.fertig());
    $('#bOrt').addEventListener('click', async () => { const p = await Ort.holen(); if (p) Karte.map.setView([p[1], p[0]], 17); }); $('#bKarte').addEventListener('click', () => Karte.wechseln());
    $('#bSpeichern').addEventListener('click', () => this.speichern());
    $('#syncBtn').addEventListener('click', () => { if (Auth.hasSession()) { Daten.laden(true); Plaene.sync.run(); } else Auth.login(); });
    window.addEventListener('online', () => { Daten.laden(); Plaene.sync.run(); }); window.addEventListener('offline', () => Daten.status());
  }
};

(async () => {
  const tk = lsJson('fp_tok'); if (tk && tk.access === 'nas' && !IM_NAS.aktiv) ls('fp_tok', null); // Ersatz-Anmeldung aus dem Notbetrieb nicht weiterverwenden
  Karte.start(); App.init(); await Daten.start(); await Plaene.start(); Eigen.nachfuehren();
  const plan = Plaene.liste().find(p => p.id === ls('fp_plan')); // zuletzt geöffnete Route, sonst stünden nach einem Neustart unbemerkt andere Werte da
  if (plan) App.planAuf(plan); else if (App.letzte[0]) App.setFeld(App.letzte[0]); else App.neu();
  try { await Auth.handleRedirect(); } catch (e) { toast('Anmeldung fehlgeschlagen: ' + e.message); }
  Daten.status(); Daten.laden(); Plaene.sync.run();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
