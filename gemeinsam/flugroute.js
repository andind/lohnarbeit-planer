/* IM-Programme – Flugrouten für die DJI Mavic 3M (gemeinsam für IM-Applikationskarten ab v1.44 und IM-Flugplan ab v1.0)
   Bis v1.43 stand diese Berechnung in applikationskarte/index.html. Seither nur noch hier, damit beide Programme die gleiche Route liefern.
   Eingebunden als <script src="../gemeinsam/flugroute.js?v=2"> nach turf.min.js und jszip.min.js (applikationskarte/lib/).
   Bei Änderungen: FLUGROUTE erhöhen, ?v= in beiden index.html und beiden sw.js anpassen, VERSION und CACHE beider Programme erhöhen.
   Setzt nur turf und JSZip voraus (kein im-basis.js), alle Namen beginnen mit m3. */
"use strict";
const FLUGROUTE = "2";
// h Höhe, r Rand, q/l Überlappung quer/längs, p Geschwindigkeit in % der höchstmöglichen, m Höhenmodus, s Startflughöhe, k Kurs
const M3_STD = { duengung:{ h:80, r:10, q:70, l:80, p:100, m:"agl", s:50, k:"" }, unkraut:{ h:25, r:5, q:70, l:80, p:100, m:"rel", s:50, k:"" } };
// Auflösung nach DJI (H/21.7 bzw. H/37.2 cm); Multispektralbild 2592 × 1944 Pixel, bei RGB+MS ein Bild alle 2 s.
// vmax = höchste Geschwindigkeit, bei der die Überlappung stimmt; v = davon p Prozent (langsamer = gleiche Bildabstände, längerer Takt)
function m3Rechnen(h, q, l, p = 100){
  const ms = h/21.7, rgb = h/37.2, abstand = ms/100*2592*(1-q/100), bild = ms/100*1944*(1-l/100), genau = Math.min(15, bild/2), ab = x => Math.floor(x*10 + 1e-9)/10;
  return { ms, rgb, abstand, bild, vmax: ab(genau), v: ab(genau*(p/100)), vGenau: genau*(p/100) };
}
// Sonnenhöhe in Grad (Näherung, auf etwa 0.1° genau)
function m3SonnenHoehe(t, lat, lon){
  const r = Math.PI/180, d = t/86400000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028*d)*r, L = (280.459 + 0.98564736*d + 1.915*Math.sin(g) + 0.02*Math.sin(2*g))*r, e = 23.439*r;
  const ra = Math.atan2(Math.cos(e)*Math.sin(L), Math.cos(L)), dek = Math.asin(Math.sin(e)*Math.sin(L));
  const H = (280.46062 + 360.98564737*d + lon)*r - ra;
  return Math.asin(Math.sin(lat*r)*Math.sin(dek) + Math.cos(lat*r)*Math.cos(dek)*Math.cos(H))/r;
}
// Zeitfenster eines Tages (Beginn t0) mit Sonne ab 30°, in Schritten von 5 Minuten
function m3Fenster(t0, lat, lon){
  let von = null, bis = null, max = -90;
  for (let i=0; i<288; i++){ const t = t0 + i*300000, h = m3SonnenHoehe(t, lat, lon); if (h>max) max = h; if (h>=30){ if (von===null) von = t; bis = t; } }
  return { von, bis, max };
}
// Örtliches Koordinatennetz in Metern (WGS84-Ellipsoid) um lon0/lat0, gedreht: u = in Flugrichtung az, w = quer dazu
function m3Netz(lon0, lat0, az){
  const r = Math.PI/180, e2 = 0.00669438, n = 1 - e2*Math.sin(lat0*r)**2, ky = 6378137*(1-e2)/n**1.5*r, kx = 6378137/Math.sqrt(n)*Math.cos(lat0*r)*r, si = Math.sin(az*r), co = Math.cos(az*r);
  return { hin:([lon,lat]) => { const x = (lon-lon0)*kx, y = (lat-lat0)*ky; return [x*si + y*co, x*co - y*si]; },
    zurueck:([u,w]) => [lon0 + (u*si + w*co)/kx, lat0 + (u*co - w*si)/ky] };
}
// Flugrichtung mit der schmalsten Feldbreite quer dazu = wenigste Wenden (0–179°)
function m3Kurs(ring){
  let best = 0, b = Infinity;
  for (let az=0; az<180; az++){ const w = ring.map(m3Netz(ring[0][0], ring[0][1], az).hin).map(p => p[1]), d = Math.max(...w) - Math.min(...w); if (d < b - 1e-6){ b = d; best = az; } }
  return best;
}
// Fluglinien wie DJI Pilot 2: mittig im Gebiet, Anzahl = ganze Abstände in der Breite; bei Einbuchtungen durchgehend
function m3Linien(ring, az, abstand){
  const N = m3Netz(ring[0][0], ring[0][1], az), P = ring.map(N.hin), ws = P.map(p => p[1]), lo = Math.min(...ws), hi = Math.max(...ws);
  const n = Math.max(1, Math.floor((hi-lo)/abstand + 1e-9)), w0 = (lo+hi)/2 - (n-1)/2*abstand, out = [];
  for (let i=0; i<n; i++){
    const w = w0 + i*abstand, us = [];
    P.forEach((a, j) => { const b = P[(j+1)%P.length]; if ((a[1]<=w) !== (b[1]<=w)) us.push(a[0] + (w-a[1])/(b[1]-a[1])*(b[0]-a[0])); });
    if (us.length<2) continue;
    const l = [[Math.min(...us), w], [Math.max(...us), w]]; if (out.length%4) l.reverse();
    out.push(...l);
  }
  return { punkte: out.map(N.zurueck), uw: out };
}
// XML eingerückt wie in den Dateien aus DJI Pilot 2. Nicht nur Optik: Ohne Leerzeichen zwischen den Eckpunkten las Pilot 2 das Gebiet falsch (28.12.2026, Punkte am Äquator).
function m3Einruecken(xml){
  let tiefe = 0; const aus = [], ein = n => "  ".repeat(n);
  for (const m of xml.matchAll(/<\?[^>]*>|<\/[^>]+>|<([^\s>\/?]+)[^>]*>([^<]*)(<\/\1>)?/g)){
    if (m[0].startsWith("<?")) aus.push(m[0]);
    else if (m[0].startsWith("</")) aus.push(ein(--tiefe) + m[0]);
    else if (!m[3]) aus.push(ein(tiefe++) + m[0].trim());
    else if (m[1]==="coordinates") aus.push(ein(tiefe) + "<coordinates>", ...m[2].trim().split(/\s+/).map(z => ein(tiefe+1) + z), ein(tiefe) + "</coordinates>");
    else aus.push(ein(tiefe) + m[0]);
  }
  return aus.join("\n") + "\n";
}
// Routendatei (DJI WPML 1.0.6) nach dem Muster eines M3M-Exports aus Pilot 2: Vorlage (template.kml) und Ausführung (waylines.wpml)
function m3Wpml(o){
  const t = (k, v) => `<wpml:${k}>${v}</wpml:${k}>`, c = m3Rechnen(o.h, o.q, o.l, o.p), v = c.vGenau, takt = c.bild/v, agl = o.m==="agl";
  const kopf = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:wpml="http://www.dji.com/wpmz/1.0.6">\n<Document>\n';
  const mission = t("missionConfig", t("flyToWaylineMode","safely") + t("finishAction","goHome") + t("exitOnRCLost","executeLostAction") + t("executeRCLostAction","goBack") + t("takeOffSecurityHeight",o.s) + t("globalTransitionalSpeed",10)
    + t("droneInfo", t("droneEnumValue",77) + t("droneSubEnumValue",0)) + t("waylineAvoidLimitAreaMode",0) + t("payloadInfo", t("payloadEnumValue",68) + t("payloadSubEnumValue",3) + t("payloadPositionIndex",0))) + "\n";
  const vorlage = kopf + t("createTime",o.zeit) + t("updateTime",o.zeit) + "\n" + mission + "<Folder>\n" + t("templateType","mapping2d") + t("templateId",0) + "\n"
    + t("waylineCoordinateSysParam", t("coordinateMode","WGS84") + t("heightMode", agl ? "realTimeFollowSurface" : "relativeToStartPoint") + t("globalShootHeight",o.h) + t("surfaceFollowModeEnable",agl?1:0) + (agl ? t("isRealtimeSurfaceFollow",1) + t("surfaceRelativeHeight",o.h) : "")) + "\n"
    + t("autoFlightSpeed",v) + "\n<Placemark>\n" + ["caliFlightEnable","elevationOptimizeEnable","smartObliqueEnable","quickOrthoMappingEnable","facadeWaylineEnable","isLookAtSceneSet"].map(k => t(k,0)).join("") + t("smartObliqueGimbalPitch",-45)
    + t("shootType","time") + t("direction",o.az) + t("margin",o.r) + t("efficiencyFlightModeEnable",0)
    + t("overlap", t("orthoLidarOverlapH",o.l) + t("orthoLidarOverlapW",o.q) + t("orthoCameraOverlapH",o.l) + t("orthoCameraOverlapW",o.q))
    + `\n<Polygon><outerBoundaryIs><LinearRing><coordinates>\n${o.ring.map(p => p[0].toFixed(9)+","+p[1].toFixed(9)+",0").join("\n")}\n</coordinates></LinearRing></outerBoundaryIs></Polygon>\n` + t("ellipsoidHeight",o.h) + t("height",o.h) + "\n</Placemark>\n"
    + t("payloadParam", t("payloadPositionIndex",0) + t("dewarpingEnable",0) + t("returnMode","singleReturnFirst") + t("samplingRate",240000) + t("scanningMode","nonRepetitive") + t("modelColoringEnable",0) + t("imageFormat","visable,narrow_band")) + "\n</Folder>\n</Document>\n</kml>\n";
  const L = m3Linien(o.flug, o.az, c.abstand), n = L.uw.length, dist = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
  const weg = L.uw.reduce((x, p, i) => x + (i ? dist(p, L.uw[i-1]) : 0), 0), winkel = (a, b) => { let g = Math.atan2(b[0]-a[0], b[1]-a[1])*180/Math.PI + o.az; while (g>180) g -= 360; while (g<=-180) g += 360; return g; };
  const aktion = (id, f, param) => t("action", t("actionId",id) + t("actionActuatorFunc",f) + t("actionActuatorFuncParam",param)), nr = t("payloadPositionIndex",0);
  const gimbal = gier => t("gimbalHeadingYawBase","aircraft") + t("gimbalRotateMode","absoluteAngle") + t("gimbalPitchRotateEnable",1) + t("gimbalPitchRotateAngle",-90) + t("gimbalRollRotateEnable",0) + t("gimbalRollRotateAngle",0) + t("gimbalYawRotateEnable",gier) + t("gimbalYawRotateAngle",0) + t("gimbalRotateTimeEnable",0) + t("gimbalRotateTime",10) + nr;
  const gruppe = (id, a, b, ausl, akt) => t("actionGroup", t("actionGroupId",id) + t("actionGroupStartIndex",a) + t("actionGroupEndIndex",b) + t("actionGroupMode","sequence") + t("actionTrigger",ausl) + akt);
  const start = t("startActionGroup", aktion(0,"gimbalRotate",gimbal(1)) + aktion(1,"hover",t("hoverTime",0.5)) + aktion(2,"setFocusType",t("cameraFocusType","manual") + nr)
    + aktion(3,"focus",["focusX","focusY","focusRegionWidth","focusRegionHeight","isPointFocus"].map(k => t(k,0)).join("") + t("isInfiniteFocus",1) + nr + t("isCalibrationFocus",0)) + aktion(4,"hover",t("hoverTime",1)));
  const punkte = L.punkte.map((p, i) => {
    const rand = i===0 || i===n-1, g = i<n-1 ? winkel(L.uw[i], L.uw[i+1]) : winkel(L.uw[i-1], L.uw[i]);
    const daempfung = rand ? 0 : Math.min(dist(L.uw[i],L.uw[i-1]), dist(L.uw[i],L.uw[i+1]))/3;
    let akt = "";
    if (i===0) akt = gruppe(0,0,n-1,t("actionTriggerType","betweenAdjacentPoints"), aktion(0,"gimbalRotate",gimbal(0)) + aktion(1,"startTimeLapse",nr + t("useGlobalPayloadLensIndex",0) + t("payloadLensIndex","visable,narrow_band") + t("minShootInterval",takt)))
      + gruppe(1,0,n-1,t("actionTriggerType","multipleTiming") + t("actionTriggerParam",takt), aktion(0,"gimbalRotate",gimbal(0)));
    if (i===n-1) akt = gruppe(2,n-1,n-1,t("actionTriggerType","reachPoint"), aktion(0,"stopTimeLapse",nr + t("payloadLensIndex","visable,narrow_band")));
    return `<Placemark><Point><coordinates>${p[0].toFixed(9)},${p[1].toFixed(9)}</coordinates></Point>` + t("index",i) + t("executeHeight",o.h) + t("waypointSpeed",v)
      + t("waypointHeadingParam", t("waypointHeadingMode","followWayline") + t("waypointHeadingAngle",g) + t("waypointPoiPoint","0.000000,0.000000,0.000000") + t("waypointHeadingAngleEnable",1) + t("waypointHeadingPathMode","followBadArc") + t("waypointHeadingPoiIndex",0))
      + t("waypointTurnParam", t("waypointTurnMode", rand ? "toPointAndStopWithDiscontinuityCurvature" : "coordinateTurn") + t("waypointTurnDampingDist",daempfung)) + t("useStraightLine",1) + akt
      + t("waypointGimbalHeadingParam", t("waypointGimbalPitchAngle",0) + t("waypointGimbalYawAngle",0)) + t("isRisky",0) + t("waypointWorkType",0) + "</Placemark>\n";
  }).join("");
  const ablauf = kopf + mission + "<Folder>\n" + t("templateId",0) + t("executeHeightMode", agl ? "realTimeFollowSurface" : "relativeToStartPoint") + t("waylineId",0) + t("distance",weg) + t("duration",weg/v) + t("autoFlightSpeed",v) + "\n" + start + "\n" + punkte + "</Folder>\n</Document>\n</kml>\n";
  return { vorlage:m3Einruecken(vorlage), ablauf:m3Einruecken(ablauf), linien:L.punkte, weg };
}
// Routen eines Gebiets (GeoJSON-Geometrie), w = Werte wie M3_STD: je Teilfläche eine; Aussparungen werden überflogen, Grenze auf höchstens 100 Punkte vereinfacht
function m3GebietRouten(g, w, zeit){
  return (g.type==="MultiPolygon" ? g.coordinates : [g.coordinates]).map(p => {
    let f = turf.polygon([p[0]]), b = null;
    for (let tol=0.000003; tol<0.0002 && f.geometry.coordinates[0].length>101; tol*=1.6) f = turf.simplify(turf.polygon([p[0]]), { tolerance:tol, highQuality:true });
    if (w.r>0) try { b = turf.buffer(f, w.r/1000, { units:"kilometers" }); } catch(e){ console.warn(e); }
    if (!b || !b.geometry || b.geometry.type!=="Polygon") b = f;
    const ring = f.geometry.coordinates[0].slice(0,-1).map(q => q.slice(0,2)), flug = b.geometry.coordinates[0].slice(0,-1);
    return m3Wpml(Object.assign({}, w, { ring, flug, zeit, az: w.k!=="" ? +w.k : m3Kurs(ring) }));
  });
}
// Grund, warum Pilot 2 die Werte nicht annimmt ("" = in Ordnung)
function m3Fehler(w){ return w.m==="agl" && w.h<30 ? "AGL mit «In Echtzeit folgen» geht in Pilot 2 erst ab 30 m. Flughöhe erhöhen oder «Relativ zum Startpunkt» wählen." : ""; }
// Dateiname ohne Umlaute und Sonderzeichen (ohne Endung)
function m3Dateiname(feld, h){
  const t = String(feld || "Feld").replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/Ä/g,"Ae").replace(/Ö/g,"Oe").replace(/Ü/g,"Ue").replace(/ß/g,"ss").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  return (t.replace(/[^A-Za-z0-9_-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40) || "Feld") + `_${h}m`;
}
// Route als KMZ (Blob) für den Import in DJI Pilot 2
async function m3Kmz(r){
  const z = new JSZip();
  z.file("wpmz/template.kml", r.vorlage, { createFolders:false }); z.file("wpmz/waylines.wpml", r.ablauf, { createFolders:false });
  return z.generateAsync({ type:"blob", compression:"DEFLATE" });
}
