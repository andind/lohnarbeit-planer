'use strict';
/* Prüfprogramm der IM-Programme (Tests v1.1, 30.11.2026)
   Aufruf:  node tests/pruefen.js          → alle Dateien tests/*.test.js
            node tests/pruefen.js faktura  → nur Dateien, deren Name «faktura» enthält
   Ergebnis: Liste aller Prüfungen, am Schluss Anzahl ok/fehlerhaft. Bei einem Fehler endet das Programm mit Code 1. */
const fs = require('fs'), path = require('path'), assert = require('assert');

const T = [];
let gruppe = '';
global.gruppe = name => { gruppe = name; };
global.pruefe = (name, fn) => T.push({ gruppe, name, fn });
const rein = x => x === undefined ? x : JSON.parse(JSON.stringify(x)); // Werte aus der Testumgebung (andere «Realm») vergleichbar machen
global.gleich = (ist, soll, was) => assert.deepStrictEqual(rein(ist), rein(soll), was);
global.ungefaehr = (ist, soll, was) => { if (Math.abs(ist - soll) > 0.0049) throw new Error(`${was || 'Betrag'}: ist ${ist}, soll ${soll}`); };
global.wahr = (x, was) => { if (!x) throw new Error(was || 'Bedingung nicht erfüllt'); };
global.wirft = (fn, was) => { let ok = false; try { fn(); } catch { ok = true; } if (!ok) throw new Error((was || 'Funktion') + ' hätte einen Fehler melden müssen'); };

const filter = process.argv[2] || '';
const dateien = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js') && f.includes(filter)).sort();
for (const f of dateien) { gruppe = f.replace('.test.js', ''); require(path.join(__dirname, f)); }

(async () => { // Prüfungen dürfen auch async sein (Dropbox-Abgleich)
  let ok = 0, fehler = 0, letzte = '';
  for (const t of T) {
    if (t.gruppe !== letzte) { console.log(`\n■ ${t.gruppe}`); letzte = t.gruppe; }
    try { await t.fn(); ok++; console.log(`  ✓ ${t.name}`); }
    catch (e) { fehler++; console.log(`  ✗ ${t.name}\n      ${String(e.message).split('\n').slice(0, 6).join('\n      ')}`); }
  }
  console.log(`\n${ok} Prüfungen in Ordnung, ${fehler} fehlerhaft (${dateien.length} Testdateien).`);
  process.exit(fehler ? 1 : 0);
})();
