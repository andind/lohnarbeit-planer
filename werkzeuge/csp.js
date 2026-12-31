#!/usr/bin/env node
'use strict';
/* Content-Security-Policy (CSP) der IM-Programme – v1.0, 12.12.2026
   Legt fest, woher eine Seite Skripte laden und wohin sie Daten senden darf. Damit kann fremder Code
   (z. B. über eine manipulierte Bibliothek oder eingeschleusten Text) keine Daten an fremde Server schicken.

   Die Regeln stehen nur hier. Das Werkzeug schreibt sie als <meta http-equiv="Content-Security-Policy"> in jede index.html,
   bei Seiten mit eingebettetem <script> mit der Prüfsumme (sha256) jedes eingebetteten Skripts.

   Aufruf:  node werkzeuge/csp.js            → alle index.html nachführen (nach jeder Änderung an einem eingebetteten <script>!)
            node werkzeuge/csp.js --pruefen  → nur prüfen (Code 1, wenn eine Seite nicht stimmt) – läuft auch in tests/pruefen.js
   Neue externe Adresse (fetch, Kartenkacheln …) → hier beim Programm eintragen, sonst blockiert der Browser sie. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');

const DROPBOX = ['https://api.dropboxapi.com', 'https://content.dropboxapi.com'];
const GEO_ADMIN = ['https://wmts.geo.admin.ch', 'https://wms.geo.admin.ch', 'https://api3.geo.admin.ch'];

// je Seite: zusätzliche Adressen für connect-src (fetch) und img-src (Bilder, Kartenkacheln), evtl. 'unsafe-eval'
const SEITEN = {
  'index.html': { connect: DROPBOX, img: ['https://wmts.geo.admin.ch'] },                       // IM-Verwaltung
  'faktura/index.html': { connect: DROPBOX },                                                    // IM-Faktura
  'vermietung/index.html': { connect: [...DROPBOX, 'https://api.anthropic.com',                  // IM-Vermietung: Einsatzheft-Scan
    'https://login.microsoftonline.com', 'https://graph.microsoft.com', 'https://api.onedrive.com', // Formular-Excel aus OneDrive/SharePoint
    'https://onedrive.live.com', 'https://1drv.ms', 'https://*.1drv.com', 'https://*.sharepoint.com', 'https://*.livefilestore.com'] },
  'teile/index.html': { connect: DROPBOX },                                                      // IM-Teile (Mails werden nur im Browser gelesen)
  'mast/index.html': { connect: DROPBOX },                                                       // IM-Rindermast (Mails und PDF werden nur im Browser gelesen)
  'wetter/index.html': { connect: DROPBOX },                                                     // IM-Wetter (Excel-Mappe wird nur im Browser gelesen)
  'start/index.html': { connect: DROPBOX },                                                      // Startseite
  'applikationskarte/index.html': { connect: [...DROPBOX, ...GEO_ADMIN, 'https://wfs.geodienste.ch',
    'https://earth-search.aws.element84.com', 'https://*.amazonaws.com'],                         // Sentinel-2 (Suche + Bilddaten)
    img: GEO_ADMIN, eval: true },                                                                 // turf erzeugt intern Funktionen (new Function)
  'flugplan/index.html': { connect: [...DROPBOX, 'https://api3.geo.admin.ch', 'https://wfs.geodienste.ch'], img: ['https://wmts.geo.admin.ch'], eval: true }, // IM-Flugplan (Geländehöhen, Parzellen, Bodenbedeckung; turf wie oben)
  'feldbereinigung/index.html': { connect: DROPBOX },
  'info/index.html': { connect: [] }                                                             // öffentliche Info-Seite
};

const sha = t => "'sha256-" + crypto.createHash('sha256').update(t, 'utf8').digest('base64') + "'";
const inlineSkripte = html => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);

function regel(datei, html) {
  const s = SEITEN[datei], h = inlineSkripte(html).map(sha);
  return [
    "default-src 'self'",
    ["script-src 'self'", ...h, ...(s.eval ? ["'unsafe-eval'"] : [])].join(' '),
    "style-src 'self' 'unsafe-inline'",
    ["img-src 'self' data: blob:", ...(s.img || [])].join(' '),
    "font-src 'self'",
    ["connect-src 'self'", ...s.connect].join(' '),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ');
}

const META = /<meta http-equiv="Content-Security-Policy" content="[^"]*">\n?/;
function soll(datei, html) {
  const ohne = html.replace(META, '');
  const tag = `<meta http-equiv="Content-Security-Policy" content="${regel(datei, ohne)}">\n`;
  return ohne.replace(/(<meta charset="utf-8">\n)/i, `$1${tag}`);
}

function pruefen() { // → Liste der Abweichungen (leer = in Ordnung)
  const fehler = [];
  for (const datei of Object.keys(SEITEN)) {
    const p = path.join(ROOT, datei); if (!fs.existsSync(p)) { fehler.push(`${datei}: fehlt`); continue; }
    const html = fs.readFileSync(p, 'utf8');
    if (!/<meta charset="utf-8">\n/i.test(html)) fehler.push(`${datei}: <meta charset="utf-8"> fehlt`);
    else if (soll(datei, html) !== html) fehler.push(`${datei}: CSP fehlt oder Prüfsumme veraltet – node werkzeuge/csp.js ausführen`);
    const fremd = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(https?:\/\/[^"]+)"/g)].map(m => m[1]).filter(u => !/^https:\/\/andind\.github\.io\//.test(u));
    if (fremd.length) fehler.push(`${datei}: lädt Dateien von fremden Servern: ${fremd.join(', ')}`);
  }
  return fehler;
}

module.exports = { SEITEN, regel, soll, pruefen, inlineSkripte };

if (require.main === module) {
  if (process.argv.includes('--pruefen')) {
    const f = pruefen(); f.forEach(x => console.log('✗ ' + x)); console.log(f.length ? `${f.length} Abweichung(en)` : 'CSP in Ordnung');
    process.exit(f.length ? 1 : 0);
  }
  for (const datei of Object.keys(SEITEN)) {
    const p = path.join(ROOT, datei), html = fs.readFileSync(p, 'utf8'), neu = soll(datei, html);
    if (neu !== html) { fs.writeFileSync(p, neu); console.log('nachgeführt: ' + datei); }
  }
  const f = pruefen(); f.forEach(x => console.log('✗ ' + x)); if (!f.length) console.log('CSP in Ordnung');
}
