'use strict';
/* Programmstart und Ansichten (Tests v1.2): jedes Programm wird mit allen Dateien in der Reihenfolge seiner index.html
   geladen (wie im Browser: jede Datei für sich, sie teilen die globalen Namen) und jede Ansicht einmal aufgebaut.
   Findet: Code, der beim Laden eine Funktion aus einer späteren Datei aufruft (IM-Verwaltung ist auf app.js + imv/ verteilt),
   fehlende Dateien in index.html, doppelte Namen, Fehler beim Aufbau einer Ansicht. Ohne Netz und ohne Dropbox. */
const fs = require('fs'), path = require('path');
const { lade, ROOT } = require('./umgebung.js');

// Dateien eines Programms aus seiner index.html (Reihenfolge wie im Browser)
const skripte = ordner => [...fs.readFileSync(path.join(ROOT, ordner, 'index.html'), 'utf8').matchAll(/<script src="([^"?]+)[^"]*"><\/script>/g)]
  .map(m => path.posix.normalize(path.posix.join(ordner, m[1])));
const still = fn => { const w = console.warn, e = console.error, l = console.log; console.warn = console.error = console.log = () => { }; try { return fn(); } finally { console.warn = w; console.error = e; console.log = l; } };
const laden = ordner => still(() => lade(skripte(ordner), { dom: true, stumm: true }));
const warte = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

gruppe('Programmstart · Dateien');

pruefe('Jede Datei in index.html und sw.js (FILES) ist vorhanden, jede .js-Datei in imv/ wird geladen und offline gespeichert', () => {
  for (const o of ['', 'vermietung', 'faktura', 'teile', 'mast', 'wetter', 'flugplan', 'start']) {
    for (const f of skripte(o)) wahr(fs.existsSync(path.join(ROOT, f)), `${o || 'IM-Verwaltung'}: ${f} fehlt`);
    const sw = fs.readFileSync(path.join(ROOT, o, 'sw.js'), 'utf8');
    for (const f of skripte(o)) { const rel = path.posix.relative(o || '.', f); wahr(sw.includes(`'${rel}`) || sw.includes(`'${rel}?`), `${o || 'IM-Verwaltung'}: ${rel} fehlt in sw.js (FILES)`); }
  }
  const imv = fs.readdirSync(path.join(ROOT, 'imv')).filter(f => f.endsWith('.js')).map(f => 'imv/' + f), geladen = skripte('');
  for (const f of imv) wahr(geladen.includes(f), `${f} wird in index.html nicht geladen`);
});

pruefe('Gemeinsamer Code: gleiche ?v=-Nummer in allen index.html und sw.js, passend zu IM_BASIS', () => {
  const basis = fs.readFileSync(path.join(ROOT, 'gemeinsam/im-basis.js'), 'utf8').match(/const IM_BASIS = '(\d+)'/)[1];
  for (const f of ['index.html', 'sw.js', 'vermietung/index.html', 'vermietung/sw.js', 'faktura/index.html', 'faktura/sw.js', 'teile/index.html', 'teile/sw.js', 'mast/index.html', 'mast/sw.js', 'wetter/index.html', 'wetter/sw.js', 'flugplan/index.html', 'flugplan/sw.js', 'start/index.html', 'start/sw.js']) {
    const v = (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/im-basis\.js\?v=(\d+)/) || [])[1];
    gleich(v, basis, f + ': ?v= von im-basis.js');
  }
});

pruefe('Flugrouten: gleiche ?v=-Nummer in IM-Applikationskarten und IM-Flugplan, passend zu FLUGROUTE', () => {
  const v = fs.readFileSync(path.join(ROOT, 'gemeinsam/flugroute.js'), 'utf8').match(/const FLUGROUTE = "(\d+)"/)[1];
  for (const f of ['applikationskarte/index.html', 'applikationskarte/sw.js', 'flugplan/index.html', 'flugplan/sw.js'])
    gleich((fs.readFileSync(path.join(ROOT, f), 'utf8').match(/flugroute\.js\?v=(\d+)/) || [])[1], v, f + ': ?v= von flugroute.js');
});

gruppe('Programmstart · IM-Verwaltung');

pruefe('Alle Dateien laden ohne Fehler (kein Aufruf aus einer späteren Datei beim Laden)', async () => {
  const U = laden(''); await warte(); wahr(typeof U.get('App').render === 'function');
});

pruefe('Jede Ansicht, jeder Spritzen-Reiter und beide Auftragsansichten lassen sich aufbauen', async () => {
  const U = laden(''); await warte();
  U.run(`Store.setCfg({ rsOn: true, ebOn: true });
    const t = todayIso(), m = (Store.data.maschinen || [])[0];
    Store.data.kunden.push({ id: 'k1', name: 'Muster Hans', ort: 'Schüpfen', upd: 1 });
    Store.data.felder.push({ id: 'f1', kunde: 'k1', name: 'Hinter Hof', ha: 2.4, upd: 1 });
    Store.data.auftraege.push({ id: 'a1', nr: 1, kunde: 'k1', arbeit: 'Mulchen', kultur: 'Weizen', feld: 'Hinter Hof', fid: 'f1', flaeche: 2.5, datum: t, start: 480, status: 'geplant', maschine: m && m.id, upd: 1 },
      { id: 'a2', nr: 2, kunde: 'k1', arbeit: 'Grubbern', flaeche: 1.2, status: 'offen', wunsch: t, upd: 1 },
      { id: 'a3', nr: 3, kunde: 'k1', arbeit: 'Pflanzenschutz', kultur: 'Winterweizen', flaeche: 3, datum: t, status: 'erledigt', upd: 1 });`);
  const fehler = [], probe = (name, js, v) => { try { still(() => U.run(js)); const n = U.run(`(Views['${v}'].toolbar() + Views['${v}'].content()).length`); if (!(n > 50)) fehler.push(name + ': leer'); } catch (e) { fehler.push(name + ': ' + e.message); } };
  const views = U.run('Object.keys(Views)');
  wahr(views.length >= 11, 'Ansichten: ' + views.join(', '));
  for (const v of views) probe(v, `App.lastView = null; App.go('${v}')`, v);
  for (const t of ['plan', 'programme', 'journal', 'abrechnung', 'nachweis', 'vorbestellung', 'stamm']) probe('Spritzen › ' + t, `App.spray.tab = '${t}'; App.lastView = null; App.go('spritzen')`, 'spritzen');
  for (const s of ['produkte', 'inventar', 'parzellen', 'geraete']) probe('Stammdaten › ' + s, `App.spray.tab = 'stamm'; App.spray.stamm = '${s}'; App.lastView = null; App.go('spritzen')`, 'spritzen');
  for (const a of ['karten', 'liste']) probe('Aufträge › ' + a, `App.filter.aview = '${a}'; App.lastView = null; App.go('auftraege')`, 'auftraege');
  gleich(fehler, []);
});

for (const [name, ordner, ansichten, sub] of [
  ['IM-Vermietung', 'vermietung', ['einsaetze', 'import', 'auswertung', 'abrechnung', 'stamm', 'mehr'], ['kunden', 'maschinen']],
  ['IM-Faktura', 'faktura', ['rechnungen', 'entwuerfe', 'op', 'import', 'stamm', 'mehr'], ['kunden', 'artikel']],
  ['IM-Teile', 'teile', ['bestellungen', 'posten', 'abrechnung', 'mehr'], []],
  ['IM-Rindermast', 'mast', ['uebersicht', 'stall', 'plan', 'auswertung', 'belege', 'mehr'], []],
  ['IM-Wetter', 'wetter', ['uebersicht', 'monate', 'jahre', 'verlauf', 'tage', 'spritzen', 'quellen', 'mehr'], []]
]) {
  gruppe('Programmstart · ' + name);
  pruefe('Alle Dateien laden ohne Fehler, jede Ansicht lässt sich aufbauen', async () => {
    const U = laden(ordner); await warte();
    const fehler = [];
    for (const v of ansichten) try { still(() => U.run(`App.go('${v}')`)); } catch (e) { fehler.push(v + ': ' + e.message); }
    for (const s of sub) try { still(() => U.run(`App.sub.stamm = '${s}'; App.go('stamm')`)); } catch (e) { fehler.push('stamm › ' + s + ': ' + e.message); }
    gleich(fehler, []);
  });
}

gruppe('Programmstart · Startseite');
pruefe('Startseite lädt ohne Fehler und kennt alle Programme', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'start/index.html'), 'utf8');
  for (const o of ['../', '../faktura/', '../vermietung/', '../teile/', '../mast/', '../wetter/', '../applikationskarte/', '../flugplan/', '../feldbereinigung/']) wahr(html.includes(`url: '${o}'`), 'PROG ohne ' + o);
  const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const U = still(() => lade(['start/config.js', 'gemeinsam/im-basis.js'], { dom: true, stumm: true }));
  still(() => U.run(code)); await warte();
  wahr(Array.isArray(U.get('PROG')) && U.get('PROG').length >= 5);
});

gruppe('Programmstart · Installation als eigene Apps');
pruefe('Jedes Programm hat eine eigene App-ID, und kein Geltungsbereich (scope) umfasst ein anderes Programm', () => {
  const basis = 'https://x/lohnarbeit-planer/', P = {};
  for (const o of ['', 'faktura', 'vermietung', 'teile', 'mast', 'wetter', 'applikationskarte', 'flugplan', 'feldbereinigung', 'start']) {
    const ordner = basis + (o ? o + '/' : ''), m = JSON.parse(fs.readFileSync(path.join(ROOT, o, 'manifest.webmanifest'), 'utf8'));
    const start = new URL(m.start_url || './', ordner).href, scope = new URL(m.scope || './', ordner).href;
    wahr(m.id && !m.id.startsWith('.'), `${o || 'IM-Verwaltung'}: id fehlt oder relativ`);
    wahr(new URL(start).pathname.startsWith(new URL(scope).pathname), `${o || 'IM-Verwaltung'}: start_url ausserhalb scope`);
    P[o || 'IM-Verwaltung'] = { ordner, scope, id: new URL(m.id, basis).href };
  }
  const ids = Object.values(P).map(p => p.id); gleich(new Set(ids).size, ids.length, 'App-IDs eindeutig');
  for (const [a, A] of Object.entries(P)) for (const [b, B] of Object.entries(P))
    if (a !== b) wahr(!B.ordner.startsWith(A.scope), `scope von ${a} (${A.scope}) umfasst ${b} – ${b} liesse sich nicht installieren`);
});
