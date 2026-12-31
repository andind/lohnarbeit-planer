#!/usr/bin/env node
'use strict';
/* Gesamtprüfung der IM-Programme (Qualität v1.0, 12.12.2026) – «Test vor dem Hochladen» in einem Befehl.

   Aufruf:  npm run pruefen                    (= node werkzeuge/qualitaet.js)
            npm run pruefen:schnell             ohne Browser-Rauchtest
            node werkzeuge/qualitaet.js --alle-hinweise   zusätzlich jeden ESLint-Hinweis einzeln

   Reihenfolge (jeder Schritt meldet ✓ oder ✗; am Schluss Code 1, wenn ein Schritt fehlgeschlagen ist):
     1. Syntax        jede .js-Datei, jedes eingebettete <script>, jedes Programm als Ganzes in seiner Ladereihenfolge
                      (findet doppelte const/let zwischen Dateien – wie die Syntaxprüfung in CLAUDE.md)
     2. Gemeinsamer Code  kein Programm definiert Namen aus gemeinsam/im-basis.js nochmals (function würde still überschreiben)
     3. ESLint        Fehler = ✗, Hinweise werden gezählt (eslint.config.js)
     4. Prettier      nur die Dateien, die nicht in .prettierignore stehen (neue Dateien) – bestehende Programme bleiben unformatiert
     5. Tests         node tests/pruefen.js (unverändert)
     6. Browser-Rauchtest  python3 tests/browser-rauchtest.py (übersprungen, wenn Python/Playwright fehlen oder --ohne-browser)
   Die Werkzeuge kommen aus node_modules (einmal «npm install» bzw. «npm ci»). Fehlen sie, werden 3 und 4 als ✗ gemeldet. */
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const arg = new Set(process.argv.slice(2));
const lies = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ergebnis = [];
const schritt = (name, ok, text) => {
  ergebnis.push({ name, ok });
  console.log(`${ok === null ? '–' : ok ? '✓' : '✗'} ${name}${text ? ' – ' + text : ''}`);
};
const dateien = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .stdout.split('\n')
  .filter(Boolean);
const PROGRAMM_HTML = [
  'index.html',
  'faktura/index.html',
  'vermietung/index.html',
  'teile/index.html',
  'mast/index.html',
  'wetter/index.html',
  'start/index.html',
  'applikationskarte/index.html',
  'flugplan/index.html',
  'feldbereinigung/index.html',
  'info/index.html'
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'im-pruefen-'));

function check(code, name) {
  // node --check auf Text
  const f = path.join(tmp, name.replace(/[^a-z0-9.]+/gi, '_') + '.js');
  fs.writeFileSync(f, code);
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  return r.status === 0
    ? null
    : (r.stderr || '')
        .split('\n')
        .filter(l => l.trim())
        .slice(0, 4)
        .join(' | ')
        .replace(f, name);
}
const skripte = html => {
  const dir = path.dirname(html);
  return [...lies(html).matchAll(/<script[^>]*\bsrc="([^"]+)"/g)]
    .map(m => m[1].split('?')[0])
    .filter(s => !/^https?:/.test(s))
    .map(s => path.normalize(path.join(dir, s)).replace(/\\/g, '/'));
};
const inline = html =>
  [
    ...lies(html)
      .replace(/<!--[\s\S]*?-->/g, '')
      .matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)
  ].map(m => m[1]);

(async () => {
  console.log('Gesamtprüfung IM-Programme\n');

  // 1. Syntax
  {
    const f = [];
    const js = dateien.filter(d => d.endsWith('.js') && !d.startsWith('applikationskarte/lib/'));
    for (const d of js) {
      const e = check(lies(d), d);
      if (e) f.push(e);
    }
    for (const h of PROGRAMM_HTML) {
      inline(h).forEach((c, i) => {
        const e = check(c, `${h} <script> ${i + 1}`);
        if (e) f.push(e);
      });
      const teile = skripte(h)
        .filter(s => !s.startsWith('applikationskarte/lib/'))
        .map(lies)
        .concat(inline(h));
      const e = check(teile.join('\n;\n'), `${h} (ganzes Programm)`);
      if (e) f.push(e);
    }
    schritt(
      '1 Syntax',
      !f.length,
      f.length ? '\n    ' + f.join('\n    ') : `${js.length} Dateien, ${PROGRAMM_HTML.length} Programme`
    );
  }

  // 2. Gemeinsamer Code nicht überschrieben
  let hilfen = null;
  try {
    hilfen = require(path.join(ROOT, 'eslint.config.js')).hilfen;
  } catch (e) {
    schritt('2 Gemeinsamer Code', false, 'eslint.config.js lässt sich nicht laden (npm install?): ' + e.message);
  }
  if (hilfen) {
    const basis = hilfen.namenVon(lies('gemeinsam/im-basis.js')),
      f = [];
    for (const h of PROGRAMM_HTML) {
      if (!skripte(h).includes('gemeinsam/im-basis.js')) continue; // nur Programme, die den gemeinsamen Code laden
      const quellen = skripte(h)
        .filter(s => s !== 'gemeinsam/im-basis.js')
        .map(s => [s, lies(s)])
        .concat(inline(h).map((c, i) => [`${h} <script> ${i + 1}`, c]));
      for (const [wo, code] of quellen)
        for (const n of hilfen.namenVon(code))
          if (basis.has(n)) f.push(`${wo}: «${n}» ist schon in gemeinsam/im-basis.js definiert`);
    }
    schritt(
      '2 Gemeinsamer Code',
      !f.length,
      f.length ? '\n    ' + [...new Set(f)].join('\n    ') : `${basis.size} gemeinsame Namen, nirgends überschrieben`
    );
  }

  // 3. ESLint
  let eslint;
  try {
    eslint = require(require.resolve('eslint', { paths: [ROOT] }));
  } catch {
    schritt('3 ESLint', false, 'nicht installiert – im Ordner einmal «npm ci» ausführen');
  }
  if (eslint) {
    const lint = new eslint.ESLint({ cwd: ROOT });
    const res = await lint.lintFiles(['.']);
    for (const h of PROGRAMM_HTML) {
      // eingebettete Skripte einzeln als virtuelle Datei <ordner>/index.html.js, Zeilen auf die index.html umgerechnet
      const html = lies(h).replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
      for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
        const ab = html.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length - 1;
        const [r] = await lint.lintText(m[1], { filePath: path.join(ROOT, path.dirname(h), 'index.html.js') });
        r.filePath = path.join(ROOT, h);
        r.messages.forEach(x => {
          x.line += ab;
        });
        res.push(r);
      }
    }
    let err = 0,
      warn = 0;
    const proRegel = {},
      fehler = [],
      hinweise = [];
    for (const r of res)
      for (const m of r.messages) {
        const zeile = `${path.relative(ROOT, r.filePath)}:${m.line}:${m.column} ${m.ruleId || 'parse'} – ${m.message}`;
        if (m.severity === 2 || m.fatal) {
          err++;
          fehler.push(zeile);
        } else {
          warn++;
          hinweise.push(zeile);
          proRegel[m.ruleId] = (proRegel[m.ruleId] || 0) + 1;
        }
      }
    const regeln = Object.entries(proRegel)
      .sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `${r} ${n}`)
      .join(', ');
    schritt(
      '3 ESLint',
      !err,
      `${res.length} Dateien, ${err} Fehler, ${warn} Hinweise${regeln ? ' (' + regeln + ')' : ''}` +
        (fehler.length ? '\n    ' + fehler.join('\n    ') : '')
    );
    if (arg.has('--alle-hinweise') && hinweise.length) console.log('    ' + hinweise.join('\n    '));
  }

  // 4. Prettier (nur neue/vorgesehene Dateien)
  let prettier;
  try {
    prettier = require(require.resolve('prettier', { paths: [ROOT] }));
  } catch {
    schritt('4 Prettier', false, 'nicht installiert – im Ordner einmal «npm ci» ausführen');
  }
  if (prettier) {
    const ign = path.join(ROOT, '.prettierignore'),
      f = [];
    let n = 0;
    for (const d of dateien) {
      const p = path.join(ROOT, d),
        info = await prettier.getFileInfo(p, { ignorePath: ign });
      if (info.ignored || !info.inferredParser) continue;
      n++;
      const opt = { ...(await prettier.resolveConfig(p)), filepath: p };
      if (!(await prettier.check(fs.readFileSync(p, 'utf8'), opt))) f.push(d);
    }
    schritt(
      '4 Prettier',
      !f.length,
      f.length
        ? `nicht formatiert: ${f.join(', ')} – «npx prettier --write <datei>»`
        : `${n} vorgesehene Dateien einheitlich formatiert`
    );
  }

  // 5. Tests
  {
    const r = spawnSync(process.execPath, ['tests/pruefen.js'], { cwd: ROOT, encoding: 'utf8' });
    const letzte =
      ((r.stdout || '').trim().split('\n').pop() || '') +
      (r.status ? ' ' + (r.stderr || '').trim().split('\n').slice(0, 3).join(' | ') : '');
    const fehl = (r.stdout || '').split('\n').filter(l => l.includes('✗'));
    schritt('5 Tests', r.status === 0, letzte + (fehl.length ? '\n    ' + fehl.join('\n    ') : ''));
  }

  // 6. Browser-Rauchtest
  if (arg.has('--ohne-browser')) schritt('6 Browser-Rauchtest', null, 'übersprungen (--ohne-browser)');
  else {
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const da = spawnSync(py, ['-c', 'import playwright'], { encoding: 'utf8' });
    if (da.status !== 0)
      schritt(
        '6 Browser-Rauchtest',
        null,
        'übersprungen – Python mit Playwright fehlt (pip install playwright && python -m playwright install chromium)'
      );
    else {
      const r = spawnSync(py, ['tests/browser-rauchtest.py'], { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
      const letzte = ((r.stdout || '') + (r.stderr || '')).trim().split('\n').pop();
      schritt('6 Browser-Rauchtest', r.status === 0, letzte);
      if (r.status !== 0) console.log((r.stdout || '') + (r.stderr || '')); // sonst fehlt auf GitHub die Ursache
    }
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  const schlecht = ergebnis.filter(e => e.ok === false);
  console.log(
    `\n${schlecht.length ? '✗ NICHT bestanden: ' + schlecht.map(e => e.name).join(', ') + ' – nicht hochladen, zuerst beheben.' : '✓ Alle Prüfungen bestanden.'}`
  );
  process.exit(schlecht.length ? 1 : 0);
})().catch(e => {
  console.error('✗ Gesamtprüfung abgebrochen:', e);
  process.exit(2);
});
