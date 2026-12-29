/* IM-Flugplan – «Im Feld bleiben» (v1.4, Wunsch 29.12.2026): zuerst eine Runde innen der Feldgrenze entlang, danach die Bahnen im Innern.
   Kein Flugabschnitt kommt der Grenze oder einer Aussparung näher als der eingestellte Abstand; jede Route wird am Schluss gegen die
   unveränderte Feldgrenze nachgemessen (inFeldAbstand). Aufbau: Gebiet um den Abstand verkleinern, vereinfachen, Bahnen darin, Wege
   zwischen den Bahnen als kürzester Weg im verkleinerten Gebiet.
   Als Wegpunktroute (templateType waypoint), nicht als Kartierung (mapping2d): aus einer Kartierung rechnet Pilot 2 die Bahnen neu, Runde und
   Begrenzung gingen verloren. Wegpunktrouten kennen laut DJI kein «In Echtzeit folgen», darum immer relativ zum Startpunkt;
   Geländefolge über eigene Höhen je Wegpunkt (gelaende.js).
   Setzt gemeinsam/flugroute.js und turf voraus, alle Namen beginnen mit inFeld. */
'use strict';
const INFELD_HALT = 4; // angenommene Sekunden je Wegpunkt für Bremsen, Drehen, Beschleunigen (Schätzung)
// Werte wie m3Rechnen, aber Auslöseabstand in ganzen Metern: Pilot 2 rundet ihn bei Wegpunktrouten ab (4.48 → 4 m, abgelesen am 29.12.2026).
// Das Tempo richtet sich danach, sonst käme bei 100 % öfter als alle 2 s ein Bild (zu schnell für RGB und Multispektral zusammen).
function inFeldRechnen(w) {
  const c = m3Rechnen(w.h, w.q, w.l, w.p), bild = Math.max(1, Math.floor(c.bild + 1e-6)), hoechst = Math.min(15, bild / 2), v = hoechst * w.p / 100, ab = x => Math.floor(x * 10 + 1e-6) / 10;
  return Object.assign(c, { bild, vmax: ab(hoechst), v: ab(v), vGenau: v });
}
const inFeldLaenge = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function inFeldPunktAbstand(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const inFeldKanten = ringe => ringe.flatMap(r => r.map((a, i) => [a, r[(i + 1) % r.length]]));
function inFeldDrin(p, K) {
  let d = false;
  for (const [a, b] of K) if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) d = !d;
  return d;
}
// Kleinster Abstand (m) eines Wegs zu den Kanten; −1, wenn er das Gebiet verlässt
function inFeldAbstand(weg, K) {
  let min = Infinity; if (!inFeldDrin(weg[0], K)) return -1;
  const s = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 1; i < weg.length; i++) {
    const p = weg[i - 1], q = weg[i];
    for (const [a, b] of K) {
      if (s(p, q, a) * s(p, q, b) < 0 && s(a, b, p) * s(a, b, q) < 0) return -1;
      min = Math.min(min, inFeldPunktAbstand(p, a, b), inFeldPunktAbstand(q, a, b), inFeldPunktAbstand(a, p, q), inFeldPunktAbstand(b, p, q));
    }
  }
  return min;
}
// Liegt die gerade Strecke a–b im Gebiet (Rand gehört dazu)?
function inFeldSicht(a, b, K) {
  const dx = b[0] - a[0], dy = b[1] - a[1], T = [0, 1]; if (Math.hypot(dx, dy) < 1e-6) return true;
  for (const [c, e] of K) {
    const ex = e[0] - c[0], ey = e[1] - c[1], n = dx * ey - dy * ex; if (Math.abs(n) < 1e-9) continue;
    const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / n, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / n;
    if (t > 0 && t < 1 && u > -1e-9 && u < 1 + 1e-9) T.push(t);
  }
  T.sort((x, y) => x - y);
  for (let i = 1; i < T.length; i++) {
    if (T[i] - T[i - 1] < 1e-7) continue;
    const t = (T[i] + T[i - 1]) / 2, p = [a[0] + t * dx, a[1] + t * dy];
    if (!inFeldDrin(p, K) && !K.some(([c, e]) => inFeldPunktAbstand(p, c, e) < 0.02)) return false;
  }
  return true;
}
// Geschlossenen Ring (ohne wiederholten Endpunkt) vereinfachen, Abweichung höchstens tol Meter (Douglas-Peucker)
function inFeldVereinfachen(ring, tol) {
  const teil = L => {
    let m = 0, w = -1; for (let i = 1; i < L.length - 1; i++) { const d = inFeldPunktAbstand(L[i], L[0], L[L.length - 1]); if (d > m) { m = d; w = i; } }
    return m <= tol ? [L[0]] : [...teil(L.slice(0, w + 1)), ...teil(L.slice(w))];
  };
  let j = 0; ring.forEach((p, i) => { if (inFeldLaenge(p, ring[0]) > inFeldLaenge(ring[j], ring[0])) j = i; });
  return j ? [...teil(ring.slice(0, j + 1)), ...teil([...ring.slice(j), ring[0]])] : ring;
}
// Kürzester Weg im Gebiet: Funktion (a, b) → Zwischenpunkte samt b, oder null
function inFeldWege(ringe, K) {
  const E = ringe.flat(), S = E.map(() => []);
  const sicht = (i, j) => S[i][j] ?? (S[i][j] = S[j][i] = inFeldSicht(E[i], E[j], K));
  return (a, b) => {
    if (inFeldSicht(a, b, K)) return [b];
    const D = E.map(() => Infinity), V = E.map(() => -1), fertig = E.map(() => false), ziel = E.map(e => inFeldSicht(e, b, K));
    E.forEach((e, i) => { if (inFeldSicht(a, e, K)) D[i] = inFeldLaenge(a, e); });
    for (;;) {
      let i = -1; D.forEach((d, k) => { if (!fertig[k] && d < Infinity && (i < 0 || d + inFeldLaenge(E[k], b) < D[i] + inFeldLaenge(E[i], b))) i = k; });
      if (i < 0) return null;
      fertig[i] = true;
      if (ziel[i]) { const w = [b]; for (let k = i; k >= 0; k = V[k]) w.unshift(E[k]); return w; }
      E.forEach((e, k) => { if (!fertig[k] && D[i] + inFeldLaenge(E[i], e) < D[k] && sicht(i, k)) { D[k] = D[i] + inFeldLaenge(E[i], e); V[k] = i; } });
    }
  };
}
// Bahnen (Teilstrecken) im Gebiet, quer im Abstand «abstand»; Koordinaten u = Flugrichtung, w = quer
function inFeldBahnen(ringe, K, abstand) {
  const ws = ringe[0].map(p => p[1]), lo = Math.min(...ws), hi = Math.max(...ws), n = Math.floor((hi - lo) / abstand + 1e-9), aus = [];
  for (let i = 0; i < n; i++) {
    const w = (lo + hi) / 2 + (i - (n - 1) / 2) * abstand, us = [];
    for (const [a, b] of K) if ((a[1] <= w) !== (b[1] <= w)) us.push(a[0] + (w - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    us.sort((x, y) => x - y);
    for (let j = 0; j + 1 < us.length; j += 2) if (us[j + 1] - us[j] >= 2) aus.push([[us[j], w], [us[j + 1], w]]);
  }
  return aus;
}
// Ganze Strecke für ein verkleinertes Gebiet: Runde, dann Bahnen (immer die nächstgelegene)
function inFeldStrecke(ringe, abstand) {
  const K = inFeldKanten(ringe), B = inFeldBahnen(ringe, K, abstand), wege = inFeldWege(ringe, K), R = ringe[0];
  let start = R[0], rund = [...R, R[0]];
  if (B.length) { // Runde beginnt und endet am Anfang der ersten Bahn
    start = B[0][0]; let k = 0, m = Infinity; R.forEach((a, i) => { const d = inFeldPunktAbstand(start, a, R[(i + 1) % R.length]); if (d < m) { m = d; k = i; } });
    rund = [start, ...R.slice(k + 1), ...R.slice(0, k + 1), start];
  }
  const P = rund.filter((p, i) => !i || inFeldLaenge(p, rund[i - 1]) > 0.01), runde = P.length;
  while (B.length) {
    const ich = P[P.length - 1], kand = B.flatMap((b, i) => [[i, b[0], b[1]], [i, b[1], b[0]]]).map(k => [inFeldLaenge(ich, k[1]), ...k]).sort((x, y) => x[0] - y[0]);
    let best = null, l = Infinity;
    for (const k of kand) {
      if (k[0] >= l) break;
      const w = k[0] < 0.01 ? [] : wege(ich, k[2]); if (!w) continue;
      const d = [ich, ...w].reduce((x, p, i, A) => x + (i ? inFeldLaenge(p, A[i - 1]) : 0), 0); if (d < l) { l = d; best = [k, w]; }
    }
    if (!best) throw new Error('Bahn nicht erreichbar');
    P.push(...best[1], best[0][3]); B.splice(best[0][1], 1);
  }
  return { P, runde };
}
// Routen eines Gebiets (GeoJSON-Geometrie), w = Werte (w.a = Abstand zur Grenze in m): { routen, fehlt } – fehlt = Teil zu schmal für den Abstand
function inFeldRouten(g, w, zeit, gel) { // gel = { G, start } für Geländefolge (gelaende.js), sonst alles auf Flughöhe ab Startpunkt
  const c = inFeldRechnen(w), routen = []; let fehlt = false;
  for (const poly of g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]) {
    const [lon, lat] = poly[0][0], N0 = m3Netz(lon, lat, 0), offen = r => r.slice(0, -1).map(p => p.slice(0, 2));
    let stuecke = [];
    for (let tol = 0.5; tol < 6; tol *= 1.6) { // Reserve = Vereinfachung + 5 cm, so bleibt der Abstand sicher eingehalten
      const b = turf.buffer(turf.polygon(poly.map(r => r.map(p => p.slice(0, 2)))), -(w.a + tol + 0.05) / 1000, { units: 'kilometers', steps: 16 }), G = b && b.geometry;
      stuecke = (!G ? [] : G.type === 'MultiPolygon' ? G.coordinates : [G.coordinates]).filter(x => x[0] && x[0].length > 3)
        .map(x => x.map(r => inFeldVereinfachen(offen(r).map(N0.hin), tol)).filter(r => r.length > 2)).filter(x => x.length);
      if (stuecke.every(x => x[0].length <= 100)) break;
    }
    const flaeche = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const gut = stuecke.filter(x => flaeche(x[0]) >= 100); if (!gut.length || gut.length < stuecke.length) fehlt = true;
    for (const s of gut) {
      const ringLL = s[0].map(N0.zurueck), az = w.k !== '' ? +w.k : m3Kurs(ringLL), N = m3Netz(lon, lat, az);
      const S = inFeldStrecke(s.map(r => r.map(p => N.hin(N0.zurueck(p)))), c.abstand), grenze = inFeldKanten(poly.map(r => offen(r).map(N.hin))), nah = inFeldAbstand(S.P, grenze);
      if (!(nah >= w.a - 0.1)) throw new Error('Abstand zur Grenze nicht eingehalten: ' + nah);
      const T = gel ? gelStrecke(S.P, N.zurueck, gel.G, gel.start, w.h) : { P: S.P, H: null, ueber: null }; // Zwischenpunkte liegen auf den geraden Strecken, der Abstand bleibt
      routen.push(inFeldWpml(Object.assign({}, w, { az, zeit, P: T.P, H: T.H, ueber: T.ueber, linien: T.P.map(N.zurueck), runde: gel ? null : S.runde, nah })));
    }
  }
  return { routen, fehlt };
}
// Routendatei als Wegpunktroute (DJI WPML 1.0.6): an jedem Punkt anhalten = gerade Strecken ohne abgeschnittene Ecken; Auslösung nach Weg
function inFeldWpml(o) {
  const t = (k, v) => `<wpml:${k}>${v}</wpml:${k}>`, c = inFeldRechnen(o), v = c.vGenau, n = o.P.length, hoehe = i => o.H ? o.H[i] : o.h, nr = t('payloadPositionIndex', 0);
  const weg = o.P.reduce((x, p, i) => x + (i ? inFeldLaenge(p, o.P[i - 1]) : 0), 0);
  const winkel = (a, b) => { let g = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + o.az; while (g > 180) g -= 360; while (g <= -180) g += 360; return g; };
  const kopf = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:wpml="http://www.dji.com/wpmz/1.0.6">\n<Document>\n';
  const mission = t('missionConfig', t('flyToWaylineMode', 'safely') + t('finishAction', 'goHome') + t('exitOnRCLost', 'executeLostAction') + t('executeRCLostAction', 'goBack') + t('takeOffSecurityHeight', o.s) + t('globalTransitionalSpeed', 10)
    + t('droneInfo', t('droneEnumValue', 77) + t('droneSubEnumValue', 0)) + t('waylineAvoidLimitAreaMode', 0) + t('payloadInfo', t('payloadEnumValue', 68) + t('payloadSubEnumValue', 3) + nr));
  const aktion = (id, f, param) => t('action', t('actionId', id) + t('actionActuatorFunc', f) + t('actionActuatorFuncParam', param));
  const gruppe = (id, a, b, ausl, akt) => t('actionGroup', t('actionGroupId', id) + t('actionGroupStartIndex', a) + t('actionGroupEndIndex', b) + t('actionGroupMode', 'sequence') + t('actionTrigger', ausl) + akt);
  const aktionen = gruppe(0, 0, 0, t('actionTriggerType', 'reachPoint'), aktion(0, 'gimbalRotate', t('gimbalHeadingYawBase', 'aircraft') + t('gimbalRotateMode', 'absoluteAngle') + t('gimbalPitchRotateEnable', 1) + t('gimbalPitchRotateAngle', -90)
      + t('gimbalRollRotateEnable', 0) + t('gimbalRollRotateAngle', 0) + t('gimbalYawRotateEnable', 0) + t('gimbalYawRotateAngle', 0) + t('gimbalRotateTimeEnable', 0) + t('gimbalRotateTime', 0) + nr))
    + gruppe(1, 0, n - 1, t('actionTriggerType', 'multipleDistance') + t('actionTriggerParam', c.bild), aktion(0, 'takePhoto', nr + t('fileSuffix', '') + t('payloadLensIndex', 'visable,narrow_band') + t('useGlobalPayloadLensIndex', 0)));
  const punkt = i => `<Placemark><Point><coordinates>${o.linien[i][0].toFixed(9)},${o.linien[i][1].toFixed(9)}</coordinates></Point>` + t('index', i);
  const richtung = g => t('waypointHeadingMode', 'followWayline') + t('waypointHeadingAngle', g) + t('waypointPoiPoint', '0.000000,0.000000,0.000000') + t('waypointHeadingPathMode', 'followBadArc') + t('waypointHeadingPoiIndex', 0), halt = 'toPointAndStopWithDiscontinuityCurvature';
  const vorlage = kopf + t('createTime', o.zeit) + t('updateTime', o.zeit) + mission + '<Folder>\n' + t('templateType', 'waypoint') + t('templateId', 0) + t('waylineCoordinateSysParam', t('coordinateMode', 'WGS84') + t('heightMode', 'relativeToStartPoint'))
    + t('autoFlightSpeed', v) + t('globalHeight', o.h) + t('caliFlightEnable', 0) + t('gimbalPitchMode', 'usePointSetting') + t('globalWaypointHeadingParam', richtung(0)) + t('globalWaypointTurnMode', halt) + t('globalUseStraightLine', 1) + '\n'
    + o.P.map((_, i) => punkt(i) + t('ellipsoidHeight', hoehe(i)) + t('height', hoehe(i)) + t('useGlobalHeight', o.H ? 0 : 1) + ['useGlobalSpeed', 'useGlobalHeadingParam', 'useGlobalTurnParam'].map(k => t(k, 1)).join('') + t('gimbalPitchAngle', -90) + t('useStraightLine', 1) + (i ? '' : aktionen) + t('isRisky', 0) + '</Placemark>\n').join('')
    + t('payloadParam', nr + t('dewarpingEnable', 0) + t('returnMode', 'singleReturnFirst') + t('samplingRate', 240000) + t('scanningMode', 'nonRepetitive') + t('modelColoringEnable', 0) + t('imageFormat', 'visable,narrow_band')) + '</Folder>\n</Document>\n</kml>\n';
  const ablauf = kopf + mission + '<Folder>\n' + t('templateId', 0) + t('executeHeightMode', 'relativeToStartPoint') + t('waylineId', 0) + t('distance', weg) + t('duration', weg / v + n * INFELD_HALT) + t('autoFlightSpeed', v) + '\n'
    + o.P.map((p, i) => punkt(i) + t('executeHeight', hoehe(i)) + t('waypointSpeed', v) + t('waypointHeadingParam', richtung(i < n - 1 ? winkel(p, o.P[i + 1]) : winkel(o.P[i - 1], p)) + t('waypointHeadingAngleEnable', 0))
      + t('waypointTurnParam', t('waypointTurnMode', halt) + t('waypointTurnDampingDist', 0)) + t('useStraightLine', 1) + (i ? '' : aktionen) + t('waypointGimbalHeadingParam', t('waypointGimbalPitchAngle', -90) + t('waypointGimbalYawAngle', 0)) + t('isRisky', 0) + t('waypointWorkType', 0) + '</Placemark>\n').join('')
    + '</Folder>\n</Document>\n</kml>\n';
  return { vorlage: m3Einruecken(vorlage), ablauf: m3Einruecken(ablauf), linien: o.linien, weg, halte: n, runde: o.runde, nah: o.nah, H: o.H, ueber: o.ueber };
}
