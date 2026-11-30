'use strict';
/* IM-Faktura: Buchungen für AgroOffice – Beleg-Nr., Aufteilung von Zahlungen (Teil-/Überzahlung),
   Buchungen über das Hilfskonto, MWST-Codes und XML-Export (Abacus «XML-Buchungen»). Dazu der Datenabgleich (mergeData). */
const { ladeFaktura } = require('./umgebung.js');
const F = ladeFaktura();
const belegNr = F.get('belegNr'), rGroups = F.get('rGroups'), zahlTeile = F.get('zahlTeile'), buchungen = F.get('buchungen');
const abacusXml = F.get('abacusXml'), kontoOk = F.get('kontoOk'), calc = F.get('calc'), mergeData = F.get('mergeData');

// Testdaten wie im Betrieb: Kunde, Rechnung 17 mit Lohnarbeit (2.6 %, Konto 3400) und Material (8.1 %, Konto 3410)
F.run(`Store.data.kunden.push({ id: 'k1', name: 'Muster Hans', plz: '3054', ort: 'Schüpfen' });`);
const rechnung = (zahlungen = [], x = {}) => Object.assign({ id: 'r17', nr: '17', kunde: 'k1', datum: '2026-11-30', zahlungen, mahnungen: [],
  pos: [{ typ: 'pos', menge: 10, preis: 120, mwst: 2.6, konto: '3400' }, { typ: 'pos', menge: 2, preis: 45.5, mwst: 8.1, konto: '3410' }] }, x);
const summe = L => Math.round(L.reduce((s, t) => s + t.b, 0) * 100) / 100;

gruppe('IM-Faktura · Beleg-Nr. und Konten');

pruefe('Beleg-Nr. = Präfix 2 + Rechnungs-Nr. auf 4 Stellen (nur Ziffern für AgroOffice)', () => {
  gleich(belegNr(2), '20002'); gleich(belegNr('123'), '20123'); gleich(belegNr(12345), '212345'); gleich(belegNr('IM-7'), '20007');
});

pruefe('Nur Konten 1000–8999 sowie 9910/9911 sind für den Import zulässig', () => {
  wahr(kontoOk('1020') && kontoOk('3400') && kontoOk('8999') && kontoOk('9910') && kontoOk('9911'));
  wahr(!kontoOk('9904') && !kontoOk('9906') && !kontoOk('999') && !kontoOk(''), 'abgelehnte Konten');
});

gruppe('IM-Faktura · Aufteilung von Zahlungen');

pruefe('Gruppen je Konto/MWST ergeben genau das Rechnungstotal (1329.55)', () => {
  const r = rechnung(), G = rGroups(r);
  ungefaehr(calc(r).total, 1329.55, 'Total');
  ungefaehr(summe(G), 1329.55, 'Summe der Gruppen');
  gleich(G.map(g => g.konto).sort(), ['3400', '3410'], 'Konten');
  gleich(G.find(g => g.konto === '3400').code, '', 'Code kommt erst bei der Buchung');
});

pruefe('Vollzahlung: Teile = Total, keine Überzahlung', () => {
  const z = { id: 'z1', datum: '2026-12-10', betrag: 1329.55 }, r = rechnung([z]), T = zahlTeile(r, z);
  ungefaehr(summe(T), 1329.55); wahr(!T.some(t => t.ueber), 'keine Überzahlung');
});

pruefe('Zwei Teilzahlungen ergeben zusammen genau die Gruppen der Rechnung', () => {
  const z1 = { id: 'z1', datum: '2026-12-10', betrag: 1000 }, z2 = { id: 'z2', datum: '2026-12-20', betrag: 329.55 }, r = rechnung([z1, z2]);
  const T1 = zahlTeile(r, z1), T2 = zahlTeile(r, z2), G = rGroups(r);
  ungefaehr(summe(T1), 1000, '1. Zahlung'); ungefaehr(summe(T2), 329.55, '2. Zahlung');
  G.forEach(g => ungefaehr([...T1, ...T2].filter(t => t.konto === g.konto).reduce((s, t) => s + t.b, 0), g.b, 'Konto ' + g.konto));
});

pruefe('Überzahlung geht auf Konto 9910', () => {
  const z = { id: 'z1', datum: '2026-12-10', betrag: 1340 }, T = zahlTeile(rechnung([z]), z);
  const u = T.find(t => t.ueber); wahr(u, 'Überzahlung vorhanden'); gleich(u.konto, '9910'); ungefaehr(u.b, 10.45, 'Überzahlung 1340 − 1329.55');
});

pruefe('Ausgebuchter Rest («aus») zählt nicht als Zahlung', () => {
  const z1 = { id: 'z1', datum: '2026-12-10', betrag: 1329.50 }, z0 = { id: 'z0', datum: '2026-12-11', betrag: 0.05, aus: true };
  const r = rechnung([z1, z0]); ungefaehr(summe(zahlTeile(r, z1)), 1329.50);
});

gruppe('IM-Faktura · Buchungen und XML für AgroOffice');

const z = { id: 'z1', datum: '2026-12-10', betrag: 1329.55, konto: '1020' };
const BU = buchungen([{ r: rechnung([z]), z }]);

pruefe('Zahlung: Bank an Hilfskonto 1090 über den ganzen Betrag, dann 1090 an Ertrag je Konto', () => {
  gleich([BU[0].soll, BU[0].haben, BU[0].total], ['1020', '1090', true], 'Gesamtbuchung');
  ungefaehr(BU[0].betrag, 1329.55);
  const E = BU.slice(1); gleich(E.length, 2, 'zwei Ertragsbuchungen');
  wahr(E.every(b => b.soll === '1090'), 'Soll immer Hilfskonto');
  ungefaehr(E.reduce((s, b) => s + b.betrag, 0), 1329.55, 'Summe Ertrag = Zahlung');
  gleich(BU.every(b => b.beleg === '20017'), true, 'Beleg 20017');
});

pruefe('MWST-Code und Steuerbetrag je Satz (2.6 % → 313, 8.1 % → 303)', () => {
  const b26 = BU.find(b => b.haben === '3400'), b81 = BU.find(b => b.haben === '3410');
  gleich([b26.code, b26.satz], ['313', 2.6]); gleich([b81.code, b81.satz], ['303', 8.1]);
  ungefaehr(b26.mwst, Math.round(b26.betrag * 2.6 / 102.6 * 100) / 100, 'MWST 2.6 % inkl.');
  ungefaehr(b81.mwst, Math.round(b81.betrag * 8.1 / 108.1 * 100) / 100, 'MWST 8.1 % inkl.');
});

pruefe('Buchungstext beginnt mit «IM-17», höchstens 80 Zeichen', () => {
  wahr(BU.every(b => b.text.startsWith('IM-17 ') && b.text.length <= 80), BU.map(b => b.text).join(' | '));
  wahr(BU[0].text.includes('Zahlung Muster Hans'), 'Gesamtbuchung mit Kunde');
});

pruefe('XML: je Buchung ein Eintrag, Tags vollständig, nur zulässige Konten, Steuercodes', () => {
  const x = abacusXml(BU);
  gleich((x.match(/<Entry mode="SAVE">/g) || []).length, BU.length, 'Anzahl Einträge');
  const stack = []; for (const m of x.replace(/<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([A-Za-z0-9]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue; if (!m[1]) stack.push(m[2]); else { const o = stack.pop(); if (o !== m[2]) throw new Error(`Tag </${m[2]}> passt nicht zu <${o}>`); }
  }
  gleich(stack.length, 0, 'alle Tags geschlossen');
  const konten = [...x.matchAll(/<Account>([^<]*)<\/Account>/g)].map(m => m[1]);
  wahr(konten.length && konten.every(kontoOk), 'Konten: ' + konten.join(', '));
  gleich([...x.matchAll(/<TaxCode>([^<]*)<\/TaxCode>/g)].map(m => m[1]).sort(), ['303', '313']);
  wahr(/<DocumentNumber>20017<\/DocumentNumber>/.test(x), 'Beleg-Nr.');
});

pruefe('Mahngebühren werden auf Konto 3600 gebucht', () => {
  const zz = { id: 'z1', datum: '2026-12-30', betrag: 1339.55 };
  const r = rechnung([zz], { mahnungen: [{ stufe: 2, gebuehr: 10, faellig: '2027-01-10' }] });
  const G = rGroups(r); ungefaehr(summe(G), 1339.55, 'Total + Gebühr');
  const g = G.find(x => x.geb); wahr(g, 'Gebühr vorhanden'); gleich(g.konto, '3600'); ungefaehr(g.b, 10);
});

gruppe('IM-Faktura · Datenabgleich zwischen Geräten (mergeData)');

pruefe('Neuere Fassung gewinnt, neue Einträge beider Seiten bleiben, Löschvermerk setzt sich durch', () => {
  const a = { kunden: [{ id: 'k1', name: 'Alt', upd: 5 }, { id: 'k2', name: 'nur A', upd: 1 }], rechnungen: [{ id: 'r1', upd: 9, nr: '1' }] };
  const b = { kunden: [{ id: 'k1', name: 'Neu', upd: 8 }, { id: 'k3', name: 'nur B', upd: 2 }], rechnungen: [{ id: 'r1', upd: 10, del: true }] };
  const m = mergeData(a, b), k = Object.fromEntries(m.kunden.map(x => [x.id, x.name]));
  gleich(k, { k1: 'Neu', k2: 'nur A', k3: 'nur B' });
  gleich(m.rechnungen[0].del, true, 'gelöschte Rechnung bleibt gelöscht');
  gleich(m.artikel, [], 'fehlende Bereiche leer');
});

pruefe('Ältere Fassung überschreibt nie eine neuere', () => {
  const m = mergeData({ artikel: [{ id: 'a1', preis: 130, upd: 20 }] }, { artikel: [{ id: 'a1', preis: 120, upd: 10 }] });
  gleich(m.artikel[0].preis, 130);
});
