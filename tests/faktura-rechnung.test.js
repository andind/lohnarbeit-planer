'use strict';
/* IM-Faktura: Rechnungsbetrag, MWST, Rundung, Rabatte, Gutschriften, Steuerart (calc, codeKey, bookSatz)
   Die Sollwerte sind von Hand gerechnet (nicht aus dem Programm übernommen). */
const { ladeFaktura } = require('./umgebung.js');
const F = ladeFaktura();
const calc = F.get('calc'), codeKey = F.get('codeKey'), bookSatz = F.get('bookSatz'), posRabCHF = F.get('posRabCHF');
const pos = (menge, preis, mwst, x = {}) => Object.assign({ typ: 'pos', menge, preis, mwst }, x);

gruppe('IM-Faktura · Rechnungsbetrag und MWST');

pruefe('Eine Position 3 × 33.33 zu 8.1 %, auf 5 Rappen gerundet', () => {
  const c = calc({ pos: [pos(3, 33.33, 8.1)] });
  ungefaehr(c.netto, 99.99, 'Netto'); ungefaehr(c.mwst, 8.10, 'MWST (8.09919)'); ungefaehr(c.roh, 108.09, 'Roh');
  ungefaehr(c.total, 108.10, 'Total'); ungefaehr(c.rund, 0.01, 'Rundungsdifferenz');
});

pruefe('Ohne Rundung auf 5 Rappen bleibt der Betrag genau', () => {
  const c = calc({ pos: [pos(3, 33.33, 8.1)], runden5: false });
  ungefaehr(c.total, 108.09, 'Total'); ungefaehr(c.rund, 0, 'Rundung');
});

pruefe('Zwei MWST-Sätze (2.6 % und 8.1 %): Gruppen, Summen, Abrundung', () => {
  const c = calc({ pos: [pos(10, 120, 2.6), pos(2, 45.5, 8.1)] });
  gleich(c.groups.map(g => g.satz), [8.1, 2.6], 'Reihenfolge der Sätze');
  ungefaehr(c.groups[0].netto, 91.00); ungefaehr(c.groups[0].mwst, 7.37, 'MWST 8.1 % (7.371)');
  ungefaehr(c.groups[1].netto, 1200.00); ungefaehr(c.groups[1].mwst, 31.20, 'MWST 2.6 %');
  ungefaehr(c.netto, 1291.00); ungefaehr(c.mwst, 38.57); ungefaehr(c.roh, 1329.57);
  ungefaehr(c.total, 1329.55, 'Total (abgerundet)'); ungefaehr(c.rund, -0.02, 'Rundung');
});

pruefe('Preise inkl. MWST: MWST wird herausgerechnet', () => {
  const c = calc({ pos: [pos(1, 108.10, 8.1)], inkl: true });
  ungefaehr(c.mwst, 8.10); ungefaehr(c.netto, 100.00); ungefaehr(c.total, 108.10);
});

pruefe('Ohne MWST (0 %): keine Steuer, Total = Netto', () => {
  const c = calc({ pos: [pos(1, 250, 0)] });
  ungefaehr(c.mwst, 0); ungefaehr(c.total, 250.00); gleich(c.groups.length, 1);
});

pruefe('Gutschrift als negative Position wird abgezogen', () => {
  const c = calc({ pos: [pos(10, 120, 8.1), pos(-1, 200, 8.1)] });
  ungefaehr(c.netto, 1000.00); ungefaehr(c.mwst, 81.00); ungefaehr(c.total, 1081.00);
});

pruefe('Text, Zwischentitel und Menge leer (= 1) zählen richtig', () => {
  const c = calc({ pos: [{ typ: 'titel', bez: 'Ernte' }, { typ: 'pos', menge: null, preis: 80, mwst: 0 }, { typ: 'text', bez: 'Hinweis' }] });
  ungefaehr(c.total, 80.00, 'Menge leer = 1');
});

gruppe('IM-Faktura · Rabatte');

pruefe('Rabatt % je Position: 4 × 70.30 mit 5 %', () => {
  const p = pos(4, 70.30, 2.6, { rabatt: 5 }), c = calc({ pos: [p] });
  ungefaehr(c.rows[0].betrag, 267.14, 'Positionsbetrag'); ungefaehr(posRabCHF(p), -14.06, 'Rabatt in Franken');
  ungefaehr(c.mwst, 6.95, 'MWST (6.94564)'); ungefaehr(c.total, 274.10, 'Total (274.09 aufgerundet)');
});

pruefe('Zwischensumme + Rabatt 10 % auf den Block, anteilig je MWST-Satz', () => {
  const c = calc({ pos: [pos(1, 100, 8.1), pos(1, 50, 2.6), { typ: 'zws' }, { typ: 'rabatt', proz: 10, bereich: 'block' }] });
  ungefaehr(c.rows[2].zws, 150.00, 'Zwischensumme');
  ungefaehr(c.rows[3].betrag, -15.00, 'Rabattbetrag');
  const g = Object.fromEntries(c.groups.map(x => [x.satz, x]));
  ungefaehr(g[8.1].netto, 90.00, 'Netto 8.1 % nach Rabatt'); ungefaehr(g[8.1].mwst, 7.29);
  ungefaehr(g[2.6].netto, 45.00, 'Netto 2.6 % nach Rabatt'); ungefaehr(g[2.6].mwst, 1.17);
  ungefaehr(c.total, 143.45, 'Total (143.46 abgerundet)');
});

pruefe('Rabatt in Franken auf die ganze Rechnung, Rest auf den letzten Satz', () => {
  const c = calc({ pos: [pos(1, 100, 8.1), pos(1, 200, 8.1), pos(1, 120, 2.6), { typ: 'rabatt', betrag: 30, bereich: 'alle' }] });
  ungefaehr(c.rows[3].betrag, -30.00, 'Rabatt');
  const t = c.rows[3].parts; ungefaehr(t[0].b, -21.43, 'Anteil 8.1 % (300/420)'); ungefaehr(t[1].b, -8.57, 'Rest 2.6 %');
  ungefaehr(t[0].b + t[1].b, -30.00, 'Summe der Anteile');
  ungefaehr(c.netto, 390.00); ungefaehr(c.mwst, 25.46, 'MWST (22.56 + 2.90)'); ungefaehr(c.total, 415.45, 'Total (415.46 abgerundet)');
});

pruefe('Rabatt in Franken grösser als die Positionen wird auf deren Summe begrenzt', () => {
  const c = calc({ pos: [pos(1, 40, 0), { typ: 'rabatt', betrag: 100, bereich: 'alle' }] });
  ungefaehr(c.rows[1].betrag, -40.00, 'Rabatt höchstens 40'); ungefaehr(c.total, 0);
});

gruppe('IM-Faktura · Steuerart und MWST-Code-Schlüssel');

pruefe('Ertrag: Satz, ohne MWST mit Ziffer, Ziff. 235/205', () => {
  gleich(codeKey({ mwst: 8.1 }), 'e:8.1');
  gleich(codeKey({ mwst: 2.6, z235: true }), 'e:2.6:235');
  gleich(codeKey({ mwst: 8.1, z205: true }), 'e:8.1:205');
  gleich(codeKey({ mwst: 0 }), 'e:0:230', 'ohne Ziffer = 230');
  gleich(codeKey({ mwst: 0, ziffer: '220' }), 'e:0:220');
});

pruefe('Aufwand: Vorsteuer 1/2/keine und Urproduzent (2.6 % Vorsteuer, 0 % auf der Rechnung)', () => {
  gleich(codeKey({ st: 'aufwand', mwst: 8.1 }), 'a:8.1:v1', 'Vorgabe Vorsteuer 1');
  gleich(codeKey({ st: 'aufwand', mwst: 8.1, vst: '0' }), 'a:8.1:v0');
  gleich(codeKey({ st: 'aufwand', mwst: 0, urp: true, vst: '2' }), 'a:urp:v2');
  gleich(bookSatz({ st: 'aufwand', mwst: 0, urp: true }), 2.6, 'Urproduzent bucht 2.6 %');
  gleich(bookSatz({ st: 'aufwand', mwst: 8.1, vst: '0' }), 0, 'keine Vorsteuer');
  gleich(bookSatz({ mwst: 2.6 }), 2.6, 'Ertrag = Satz');
  const c = calc({ pos: [pos(1, 1000, 2.6), pos(1, -300, 0, { st: 'aufwand', urp: true })] });
  ungefaehr(c.mwst, 26.00, 'MWST nur auf dem Ertrag'); ungefaehr(c.total, 726.00, 'Total');
});
