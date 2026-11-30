'use strict';
/* Testumgebung für die IM-Programme (Tests v1.0, 30.11.2026)
   Lädt die echten Programmdateien unverändert in eine abgeschlossene JavaScript-Umgebung (Node «vm») mit einem
   minimalen Ersatz für Browser-Funktionen (localStorage, document, fetch …). So lassen sich die Berechnungen
   ohne Browser prüfen. Kein Zugriff auf Dropbox oder Internet: fetch schlägt immer fehl. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..');

function browserErsatz(o = {}) {
  const store = new Map();
  const localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
    clear: () => store.clear(),
    key: i => [...store.keys()][i] ?? null,
    get length() { return store.size; }
  };
  const el = () => new Proxy(function () { }, { get: (t, p) => p === Symbol.toPrimitive ? () => '' : el(), apply: () => el(), set: () => true });
  const document = {
    readyState: 'complete', visibilityState: 'visible', body: el(), documentElement: el(), head: el(),
    addEventListener() { }, removeEventListener() { }, querySelector: () => null, querySelectorAll: () => [],
    getElementById: () => null, createElement: () => el(), createElementNS: () => el()
  };
  if (o.dom) { // ganze Programme laden: jedes gesuchte Element «existiert» (Platzhalter, der alles schluckt)
    document.querySelector = () => el(); document.getElementById = () => el();
  }
  const Beobachter = class { observe() { } disconnect() { } unobserve() { } };
  const ctx = {
    console, localStorage, sessionStorage: localStorage, document, navigator: { userAgent: 'node', onLine: true },
    location: { origin: 'http://localhost', href: 'http://localhost/lohnarbeit-planer/', pathname: '/lohnarbeit-planer/', protocol: 'http:', search: '', hash: '' },
    history: { replaceState() { } }, addEventListener() { }, removeEventListener() { },
    setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { },
    fetch: () => Promise.reject(new Error('kein Netz im Test')),
    TextEncoder, TextDecoder, URL, URLSearchParams, Blob: globalThis.Blob, crypto: globalThis.crypto, Intl, structuredClone,
    matchMedia: () => ({ matches: false, addEventListener() { } }), scrollTo() { }, scrollBy() { }, print() { }, open: () => null, alert() { }, confirm: () => false, getComputedStyle: () => ({}), requestAnimationFrame: () => 0,
    MutationObserver: Beobachter, ResizeObserver: Beobachter, IntersectionObserver: Beobachter,
    indexedDB: { open: () => ({}) }, innerWidth: 1400, innerHeight: 900, devicePixelRatio: 1
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  return ctx;
}

/* lade(['config.js', …]) → Objekt mit get('name') für jede oberste Deklaration der geladenen Dateien */
function lade(dateien, o = {}) {
  const ctx = vm.createContext(browserErsatz(o));
  if (o.fetch) ctx.fetch = o.fetch;
  if (o.stumm) ctx.console = { log() { }, info() { }, warn() { }, error() { }, debug() { } }; // Meldungen der Programme (z. B. beim Start ohne Netz) unterdrücken
  for (const d of dateien) {
    const f = path.join(ROOT, d);
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: d });
  }
  return { ctx, get: name => vm.runInContext(name, ctx), run: code => vm.runInContext(code, ctx) };
}

/* IM-Faktura mit allen Rechen- und Buchungsteilen, ohne Bildschirm und ohne Start (ansichten.js) */
function ladeFaktura() {
  const U = lade(['faktura/config.js', 'gemeinsam/im-basis.js', 'faktura/qr.js', 'faktura/lib.js', 'faktura/app.js', 'faktura/buchung.js', 'faktura/eingang.js']);
  U.run(`Store.data = { v: 1, kunden: [], artikel: [], rechnungen: [], einstellungen: [] };`);
  return U;
}

/* IM-Verwaltung: Programmdateien in der Reihenfolge von index.html (ohne config.js und im-basis.js) – aus index.html gelesen */
const IMV_DATEIEN = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<script src="([^"?]+)"/g)].map(m => m[1]).filter(f => !/config\.js|im-basis/.test(f));

module.exports = { lade, ladeFaktura, IMV_DATEIEN, ROOT };
