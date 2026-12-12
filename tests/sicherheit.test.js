'use strict';
/* Sicherheit (Tests v1.3, 12.12.2026) – siehe Sicherheitsbericht Dezember 2026, Befunde B1–B5, B10.
   Prüft das Repository selbst: keine Zugangsdaten und keine Kundendaten (das Repository ist öffentlich),
   keine Dateien von fremden Servern, Content-Security-Policy aktuell, NAS-Dienste mit unterstütztem Node und Schutzfunktionen. */
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const lies = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const dateien = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
const text = dateien.filter(f => /\.(js|html|json|yml|yaml|md|txt|cmd|sh|py|css|webmanifest)$/.test(f) && !f.startsWith('applikationskarte/lib/'));

gruppe('Sicherheit · öffentliches Repository');

pruefe('Keine Zugangsdaten (API-Schlüssel, Tokens, Passwörter) in den Dateien', () => {
  const MUSTER = [
    [/sk-ant-[A-Za-z0-9_-]{20,}/, 'Claude-API-Schlüssel'], [/\bghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/, 'GitHub-Token'],
    [/\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/, 'Telegram-Bot-Token'], [/\bsl\.[A-Za-z0-9_-]{100,}/, 'Dropbox-Token'],
    [/client_?secret["']?\s*[:=]\s*["'][A-Za-z0-9_-]{12,}["']/i, 'Client-Secret'],
    [/(UI_PASSWORD|NAS_SCHLUESSEL)=(?!HIER)[^\s#]+/, 'Passwort in docker-compose.yml']
  ];
  const treffer = [];
  for (const f of text) { const s = lies(f); for (const [re, art] of MUSTER) if (re.test(s) && (!art.includes('docker-compose') || f.endsWith('docker-compose.yml'))) treffer.push(`${f}: ${art}`); }
  gleich(treffer, []);
});

pruefe('Aus den NAS-Datenordnern ist nur die Platzhalterdatei erfasst', () => {
  gleich(dateien.filter(f => /^nas-dienst\/[^/]+\/data\//.test(f) && !f.endsWith('/.leer')), []);
});

pruefe('Keine Kundendaten: keine Datendateien mit Adresslisten, keine echten E-Mail-Adressen von Kunden', () => {
  const daten = dateien.filter(f => /\.(json|csv|xlsx|xls)$/.test(f) && !/(manifest|package|startdaten-beispiel)/.test(f) && !f.startsWith('tests/'))
    .filter(f => { try { const s = lies(f); return /"(strasse|plz|ort)"\s*:/.test(s); } catch { return false; } });
  gleich(daten, [], 'Dateien mit Adressfeldern');
  const mails = new Set();
  for (const f of text) for (const m of lies(f).matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.(ch|com|net|org|li|de)\b/g)) mails.add(m[0].toLowerCase());
  const erlaubt = /^(indermuehle@windowslive\.com|noreply@anthropic\.com|name@mail\.ch|.*@example\.(ch|com))$/;
  gleich([...mails].filter(m => !erlaubt.test(m)), [], 'unbekannte E-Mail-Adressen');
});

pruefe('GitHub Pages liefert interne Notizen und Werkzeuge nicht aus (_config.yml)', () => {
  const c = lies('_config.yml');
  for (const x of ['CLAUDE.md', 'doku/', 'nas-dienst/', 'tests/', 'werkzeuge/']) wahr(c.includes('  - ' + x), 'fehlt in exclude: ' + x);
  wahr(!fs.existsSync(path.join(ROOT, '.nojekyll')), '.nojekyll würde _config.yml ausser Kraft setzen');
});

gruppe('Sicherheit · Programme im Browser');

pruefe('Content-Security-Policy in jeder Seite vorhanden und aktuell, keine Dateien von fremden Servern', () => {
  gleich(require(path.join(ROOT, 'werkzeuge/csp.js')).pruefen(), []);
});

pruefe('IM-Applikationskarten: alle Bibliotheken lokal vorhanden und im Service Worker', () => {
  const html = lies('applikationskarte/index.html'), sw = lies('applikationskarte/sw.js');
  const lokal = [...html.matchAll(/<(?:script src|link rel="stylesheet" href)="((?:lib\/|\.\.\/gemeinsam\/schriften\/)[^"]+)"/g)].map(m => m[1]);
  wahr(lokal.length >= 10, 'erwartet mind. 10 lokale Bibliotheken/Stile, gefunden ' + lokal.length);
  for (const f of lokal) { wahr(fs.existsSync(path.join(ROOT, 'applikationskarte', f)), 'fehlt: ' + f); wahr(sw.includes('"./' + f + '"') || sw.includes('"' + f + '"'), 'nicht in sw.js: ' + f); }
});

gruppe('Sicherheit · NAS-Dienste');

pruefe('Node-Version in allen docker-compose.yml wird noch unterstützt (mind. 22)', () => {
  for (const f of dateien.filter(f => f.endsWith('docker-compose.yml'))) {
    for (const m of lies(f).matchAll(/image:\s*node:(\d+)/g)) wahr(+m[1] >= 22, `${f}: node:${m[1]} erhält keine Sicherheitsupdates mehr`);
  }
});

pruefe('jd-sync: Formulare nur von der eigenen Seite, Sperre nach falschen Passwörtern, Schutz vor fremden Rahmen', () => {
  const s = lies('nas-dienst/jd-sync/app/server.js');
  wahr(/function herkunftOk\(req\)/.test(s) && /if \(!herkunftOk\(req\)\)/.test(s), 'Herkunftsprüfung fehlt');
  wahr(/if \(gesperrt\(req\)\)/.test(s), 'Sperre fehlt');
  wahr(/frame-ancestors 'none'/.test(s), 'frame-ancestors fehlt');
  wahr(/jdCodeFromUrl\(u\.href, \{ streng: true \}\)/.test(s), 'John-Deere-Rückleitung ohne state-Prüfung');
});

pruefe('jd-sync: Herkunftsprüfung lehnt fremde Seiten ab und lässt die eigene durch', () => {
  const s = lies('nas-dienst/jd-sync/app/server.js');
  const code = s.slice(s.indexOf('function herkunftOk'), s.indexOf('\n}', s.indexOf('function herkunftOk')) + 2);
  // eslint-disable-next-line no-new-func -- bewusst: die Funktion aus server.js isoliert prüfen, ohne den ganzen Dienst zu starten
  const herkunftOk = new Function(code + '; return herkunftOk;')();
  const r = (method, h) => herkunftOk({ method, headers: Object.assign({ host: 'nas:8787' }, h) });
  wahr(r('GET', { 'sec-fetch-site': 'cross-site' }), 'GET bleibt erlaubt');
  wahr(!r('POST', { 'sec-fetch-site': 'cross-site' }), 'POST cross-site');
  wahr(!r('POST', { 'sec-fetch-site': 'same-site' }), 'POST same-site');
  wahr(r('POST', { 'sec-fetch-site': 'same-origin' }), 'POST same-origin');
  wahr(!r('POST', { origin: 'https://boese.example' }), 'POST fremder Origin');
  wahr(r('POST', { origin: 'http://nas:8787' }), 'POST eigener Origin');
  wahr(!r('POST', { referer: 'https://boese.example/x' }), 'POST fremder Referer');
});

pruefe('im-daten: Schlüssel zeitkonstant verglichen, Sperre nach Fehlversuchen, Warnung bei kurzem Schlüssel', () => {
  const s = lies('nas-dienst/im-web/daten/server.js');
  wahr(/timingSafeEqual/.test(s), 'zeitkonstanter Vergleich fehlt');
  wahr(/nas\/gesperrt\//.test(s), 'Sperre fehlt');
  wahr(/schluesselKurz/.test(s), 'Warnung kurzer Schlüssel fehlt');
  wahr(/X-Real-IP/.test(lies('nas-dienst/im-web/nginx.conf')), 'nginx gibt die IP nicht weiter');
});
