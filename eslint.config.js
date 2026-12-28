'use strict';
/* ESLint-Konfiguration der IM-Programme (Qualität v1.0, 12.12.2026) – siehe CLAUDE.md › Qualitätsprüfung.

   Besonderheit: Die Programme sind klassische Skripte ohne Module. Mehrere Dateien teilen sich einen Browser-Kontext
   (z. B. IM-Verwaltung: config.js → im-basis.js → app.js → imv/*.js → kulturen.js → betrieb.js). Was eine Datei auf oberster
   Ebene deklariert, ist für alle anderen Dateien desselben Programms ein globaler Name. Deshalb liest diese Konfiguration
   die Ladereihenfolge aus der jeweiligen index.html und sammelt die Namen aller Dateien des Programms.

   Stufen:  "error" = kritischer Fehler / sicherer Laufzeitfehler – die Gesamtprüfung schlägt fehl.
            "warn"  = Hinweis (möglicher Fehler, Muster, unbenutzter Code) – wird gemeldet, blockiert aber nicht.
            Reine Stilregeln sind aus (dafür gibt es Prettier, und nur für neue Dateien). */
const fs = require('fs'),
  path = require('path');
const globals = require('globals');
const espree = require('espree');

const ROOT = __dirname;
const lies = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* Namen, die eine Skriptdatei auf oberster Ebene deklariert (function, class, var/let/const inkl. Destrukturierung). */
function namenVon(code) {
  const ast = espree.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
  const n = new Set();
  const muster = p => {
    if (!p) return;
    if (p.type === 'Identifier') n.add(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach(q => muster(q.type === 'RestElement' ? q.argument : q.value));
    else if (p.type === 'ArrayPattern') p.elements.forEach(muster);
    else if (p.type === 'AssignmentPattern') muster(p.left);
    else if (p.type === 'RestElement') muster(p.argument);
  };
  for (const s of ast.body) {
    if ((s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id) n.add(s.id.name);
    if (s.type === 'VariableDeclaration') s.declarations.forEach(d => muster(d.id));
  }
  return n;
}

/* Skripte einer index.html in Ladereihenfolge (ohne ?v=…), relativ zum Repository. */
function skripte(html) {
  const dir = path.dirname(html);
  return [...lies(html).matchAll(/<script[^>]*\bsrc="([^"]+)"/g)]
    .map(m => m[1].split('?')[0])
    .filter(s => !/^https?:/.test(s))
    .map(s => path.normalize(path.join(dir, s)).replace(/\\/g, '/'));
}
const inline = html =>
  [
    ...lies(html)
      .replace(/<!--[\s\S]*?-->/g, '')
      .matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)
  ].map(m => m[1]);

function kontext(html) {
  // alle globalen Namen eines Programms → { name: 'writable' }
  const g = {};
  for (const f of skripte(html)) {
    if (f.startsWith('applikationskarte/lib/')) continue;
    for (const x of namenVon(lies(f))) g[x] = 'writable';
  }
  for (const c of inline(html)) for (const x of namenVon(c)) g[x] = 'writable';
  return g;
}

// Programme mit gemeinsamem Browser-Kontext
const PROGRAMME = {
  'IM-Verwaltung': { html: 'index.html', files: ['app.js', 'imv/**/*.js', 'kulturen.js', 'betrieb.js', 'config.js'] },
  'IM-Faktura': { html: 'faktura/index.html', files: ['faktura/**/*.js'], ignores: ['faktura/sw.js'] },
  'IM-Vermietung': { html: 'vermietung/index.html', files: ['vermietung/**/*.js'], ignores: ['vermietung/sw.js'] },
  'IM-Teile': { html: 'teile/index.html', files: ['teile/**/*.js'], ignores: ['teile/sw.js'] },
  'IM-Rindermast': { html: 'mast/index.html', files: ['mast/**/*.js'], ignores: ['mast/sw.js'] },
  'IM-Wetter': { html: 'wetter/index.html', files: ['wetter/**/*.js'], ignores: ['wetter/sw.js'] },
  // eingebettete Skripte (lintet werkzeuge/qualitaet.js über einen virtuellen Dateinamen <ordner>/index.html.js)
  Startseite: { html: 'start/index.html', files: ['start/index.html.js', 'start/config.js'] },
  'IM-Applikationskarten': {
    html: 'applikationskarte/index.html',
    files: ['applikationskarte/index.html.js', 'applikationskarte/config.js'],
    extra: { L: 'readonly', turf: 'readonly', shp: 'readonly', JSZip: 'readonly', GeoTIFF: 'readonly', proj4: 'readonly' }
  },
  'IM-Flugplan': {
    html: 'flugplan/index.html',
    files: ['flugplan/**/*.js'],
    ignores: ['flugplan/sw.js'],
    extra: { L: 'readonly', turf: 'readonly', JSZip: 'readonly' }
  },
  'IM-Feldbereinigung': {
    html: 'feldbereinigung/index.html',
    files: ['feldbereinigung/index.html.js', 'feldbereinigung/config.js']
  },
  'Info-Seite': { html: 'info/index.html', files: ['info/index.html.js'] }
};

// Gemeinsamer Code: im-basis.js darf nur Namen aus config.js und sich selbst voraussetzen (Programme laden ihn direkt nach config.js)
// Schnittstelle: diese Namen muss jedes Programm selbst bereitstellen, bevor es imDropbox/imSync aufruft
const SCHNITTSTELLE = { CFG: 'readonly', mergeData: 'readonly', sameData: 'readonly' };
const basisGlobals = {
  ...SCHNITTSTELLE,
  ...Object.fromEntries([...namenVon(lies('config.js'))].map(x => [x, 'readonly'])),
  ...Object.fromEntries([...namenVon(lies('gemeinsam/im-basis.js'))].map(x => [x, 'writable']))
};

const REGELN = {
  // 1 Kritische Fehler / sichere Laufzeitfehler
  'no-undef': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-duplicate-case': 'error',
  'no-dupe-else-if': 'error',
  'no-func-assign': 'error',
  'no-const-assign': 'error',
  'no-class-assign': 'error',
  'no-import-assign': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  'no-unsafe-negation': 'error',
  'no-unsafe-finally': 'error',
  'getter-return': 'error',
  'for-direction': 'error',
  'no-obj-calls': 'error',
  'no-invalid-regexp': 'error',
  'no-unreachable': 'error',
  'no-self-assign': 'error',
  'no-setter-return': 'error',
  'no-unsafe-optional-chaining': 'error',
  'no-new-native-nonconstructor': 'error',
  'no-loss-of-precision': 'error',
  'no-compare-neg-zero': 'error',
  'no-redeclare': ['error', { builtinGlobals: false }],
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  // 2 Mögliche Laufzeitfehler
  'no-unused-private-class-members': 'warn',
  'no-constant-condition': ['warn', { checkLoops: false }],
  'no-constant-binary-expression': 'warn',
  'no-cond-assign': ['warn', 'except-parens'],
  'no-sparse-arrays': 'warn',
  'no-template-curly-in-string': 'warn',
  'no-unmodified-loop-condition': 'warn',
  'array-callback-return': ['warn', { checkForEach: false }],
  'no-self-compare': 'off', // v === v / x !== x prüft bewusst auf NaN (Rasterdaten)
  'no-async-promise-executor': 'warn',
  'no-promise-executor-return': 'off', // new Promise(r => setTimeout(r, ms)) ist hier üblich und harmlos 'require-atomic-updates': 'off',
  'no-shadow-restricted-names': 'warn',
  'no-global-assign': 'warn',
  // 3 Problematische Muster
  eqeqeq: ['warn', 'smart'],
  'no-fallthrough': 'warn',
  'no-case-declarations': 'warn',
  'no-empty': ['warn', { allowEmptyCatch: true }],
  'no-prototype-builtins': 'off',
  'no-useless-catch': 'warn',
  'no-with': 'error',
  'no-octal': 'warn',
  'no-delete-var': 'warn',
  'no-inner-declarations': 'off',
  'no-control-regex': 'off',
  'no-misleading-character-class': 'warn',
  'no-irregular-whitespace': ['warn', { skipStrings: true, skipRegExps: true, skipTemplates: true, skipComments: true }],
  'no-shadow': 'off',
  'no-param-reassign': 'off',
  // 4 Unbenutzter Code (oberste Ebene nicht – wird in anderen Dateien desselben Programms benutzt)
  'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-unused-labels': 'warn',
  'no-unused-expressions': ['warn', { allowShortCircuit: true, allowTernary: true }],
  'no-useless-escape': 'off',
  'no-extra-boolean-cast': 'off',
  'no-useless-assignment': 'off',
  'preserve-caught-error': 'off'
};
const BASIS = { linterOptions: { reportUnusedDisableDirectives: 'warn' }, rules: REGELN };
const browser = { ...globals.browser };

module.exports = [
  { ignores: ['node_modules/**', 'applikationskarte/lib/**', '**/*.min.js', 'doku/**'] },
  { ...BASIS, files: ['**/*.js'] },
  // Node (CommonJS): NAS-Dienste, Tests, Werkzeuge, diese Datei
  {
    files: ['nas-dienst/**/*.js', 'tests/**/*.js', 'werkzeuge/**/*.js', 'eslint.config.js', 'prettier.config.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: { ...globals.node } }
  },
  {
    files: ['tests/**/*.test.js'],
    languageOptions: {
      globals: {
        gruppe: 'readonly',
        pruefe: 'readonly',
        gleich: 'readonly',
        ungefaehr: 'readonly',
        wahr: 'readonly',
        wirft: 'readonly'
      }
    }
  },
  // faktura/qr.js wird auch von den Tests (Node) geladen und exportiert dann über module.exports
  { files: ['faktura/qr.js'], languageOptions: { globals: { module: 'readonly' } } },
  // Service Worker
  {
    files: ['**/sw.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: { ...globals.serviceworker } }
  },
  // gemeinsamer Code
  {
    files: ['gemeinsam/im-basis.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: { ...browser, ...basisGlobals } }
  },
  // Flugrouten (IM-Applikationskarten und IM-Flugplan): darf nur turf und JSZip voraussetzen
  {
    files: ['gemeinsam/flugroute.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: { ...browser, turf: 'readonly', JSZip: 'readonly' } }
  },
  // Programme
  ...Object.entries(PROGRAMME).map(([name, p]) => ({
    name,
    files: p.files,
    ignores: p.ignores || [],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: { ...browser, ...kontext(p.html), ...(p.extra || {}) }
    }
  }))
];
module.exports.PROGRAMME = PROGRAMME;
module.exports.hilfen = { namenVon, skripte, inline, kontext };
