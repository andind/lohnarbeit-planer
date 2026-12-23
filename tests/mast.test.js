'use strict';
/* IM-Rindermast (v1.0): PDF und Mail lesen, Belege erkennen, Abzüge verteilen, Kennzahlen je Tier.
   Alle Belege, Ohrmarken und Preise frei erfunden, Aufbau wie die echten. Sollwerte von Hand gerechnet. */
const { lade } = require('./umgebung.js');
const DATEIEN = ['mast/config.js', 'gemeinsam/im-basis.js', 'mast/pdf-lesen.js', 'mast/belege.js', 'mast/auswertung.js', 'mast/app.js'];
const ladeMast = () => { const U = lade(DATEIEN, { dom: true, stumm: true }); Object.assign(U.ctx, { atob, DecompressionStream }); U.run('Store.data = { v: 1, belege: [], waegungen: [], tiere: [], einstellungen: [] }'); return U; };
const zeilen = t => t.trim().split('\n').map(z => ({ t: z.trim(), w: [] }));
const KAUF = `Lyssach, 20.01.2026
Rechnungs-Nr: 900001 /1
Lieferung vom: 10.01.2026 Transport: franko
Anz. Bezeichnung Tax OM kg brutto kg netto EG Ø CHF Betrag MWST
1 Mastremonte 120.9000.0001.1 0.0 200.0 0.0 200.0 8.00 1,600.00 2.6%
1 Mastremonte 120.9000.0002.2 210.0 200.0 3.0 200.0 8.00 1,600.00 2.6%
Garantie
2 400.0 200.0 8.00 3,200.00
Total inkl. MWST 3,200.00`;
const SCHLACHT = `Lyssach, 20.10.2026
Abrechnungs-Nr.: 900002 /1
Lieferung vom: 10.10.2026 Transport: Tsp
Schlachthof Muster AG, 3000 Musterort
Anz. Bezeichnung Tax OM kg netto Ø CHF Betrag MWST
1 Muni IPS C3 120.9000.0001.1 300.0 300.0 11.00 3,300.00 2.6%
Prämie IPS 300.0 0.50 150.00 2.6%
1 Muni IPS/QM +T3 120.9000.0003.3 330.0 330.0 10.00 3,300.00 2.6%
2 630.0 315.0 10.71 6,750.00
2 Transportbeitrag -20.00 -40.00 2.6%
1 Konfiskat Leber -15.00 -15.00 2.6%
2 Werbung CH-Fleisch -3.00 -6.00 0.0%
Total Gutschrift, inkl. MWST 6,689.00`;
const BEILAGE = `Produzentenabrechnung
Schlachtdatum: 10.10.2026
0012 101 66362 IPS Muni SLT 120900000011 C 3 300.000 KG 0.00 0.00
0012 102 66362 IPS Muni SLT 120900000033 T+ 3 330.000 KG 0.00 0.00
Leber Abszess 1.000 -15.00 -15.00
Summe: 2 630.000 KG`;
const GUT = `Lyssach, 20.02.2026
Abrechnungs-Nr.: 900003 /1
Lieferung vom: 12.02.2026 Transport: franko
Anz. Bezeichnung Tax OM kg brutto kg netto EG Ø CHF Betrag MWST
1 Mastremonte 120.9000.0002.2 0.0 1.0 0.0 1.0 1,600.00 1,600.00 2.6%
1 1.0 1.0 1,600.00 1,600.00
Total Gutschrift, inkl. MWST 1,600.00`;
const WAAGE = `Wägeauswertung einfach
Wägung: Mittwoch, 30. September 2026
30.09.2026 100 2 1 400 100 100 1000
Gruppe 1
0001 CH 120.9000.0001.1 M Swiss_Fle 10.01.26 400 500 100 1000 100 1000 200 350 C
ckvieh
0004 CH 120.9000.0004.4 M Kreuzung 20.09.26 - 300 - - - - - 150 -`;

gruppe('IM-Rindermast · PDF und Mail lesen');
pruefe('PDF: Text mit Umlauten und Lage, Spalten bleiben getrennt; Beilage einer .eml', async () => {
  const P = lade(['mast/config.js', 'gemeinsam/im-basis.js', 'teile/pdf.js'], { stumm: true }), b = P.run(`{ const d = new PdfDok('x'); d.text(20, 30, 'Wägung Müller'); d.text(120, 30, '300.5', { rechts: true }); d.text(20, 40, 'Zeile (2)'); d.bytes(); }`);
  const U = ladeMast(), Z = await U.get('pdfZeilen')(new Uint8Array(b)); gleich(Z[0].map(z => z.t), ['Wägung Müller 300.5', 'Zeile (2)']);
  wahr(Math.abs(Z[0][0].w.at(-1).x - 56.7) > 100, 'zweite Spalte liegt rechts');
  const eml = `From: a@example.ch\r\nSubject: x\r\nContent-Type: multipart/mixed; boundary="b1"\r\n\r\n--b1\r\nContent-Type: text/plain\r\n\r\nHallo\r\n--b1\r\nContent-Type: application/pdf; name="a.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(b).toString('base64').replace(/(.{76})/g, '$1\r\n')}\r\n--b1--\r\n`;
  const B = U.get('mailBeilagen')(new Uint8Array(Buffer.from(eml)), 'x.eml'); gleich([B.length, B[0].name, B[0].bytes.length], [1, 'a.pdf', b.length]);
});

gruppe('IM-Rindermast · Belege erkennen');
pruefe('Zukauf, Schlachtung und Rückvergütung mit Nummern, Preisen und Totalen, ohne Hinweise', () => {
  const l = t => ladeMast().get('belegLesen')([zeilen(t)]), k = l(KAUF), s = l(SCHLACHT), g = l(GUT);
  gleich([k.art, k.nr, k.lief, k.tiere.length, k.tiere[0].kg, k.tiere[1].brutto, k.tiere[1].garantie, k.total, k.hinw], ['kauf', '900001', '2026-01-10', 2, 200, 210, true, 3200, []]);
  gleich([s.art, s.ort, s.tiere.map(t => [t.tax, t.kg, t.preis, t.praemie ?? 0]), s.posten.map(p => [p.n, p.t, p.betrag]), s.hinw], ['schlacht', 'Schlachthof Muster AG', [['C3', 300, 11, 150], ['+T3', 330, 10, 0]], [[2, 'Transportbeitrag', -40], [1, 'Konfiskat Leber', -15], [2, 'Werbung CH-Fleisch', -6]], []]);
  gleich([g.art, g.total], ['gutschrift', 1600]);
});
pruefe('Abweichendes Total und falscher Betrag werden gemeldet, fremdes PDF ergibt nichts', () => {
  const l = t => ladeMast().get('belegLesen')([zeilen(t)]);
  wahr(l(KAUF.replace('Total inkl. MWST 3,200.00', 'Total inkl. MWST 3,300.00')).hinw.some(h => /Total laut Beleg/.test(h)));
  wahr(l(SCHLACHT.replace('11.00 3,300.00', '11.00 3,400.00')).hinw.length >= 2); gleich(l('Guten Tag\nRechnungs-Nr: 1'), null);
});
pruefe('Wägung: Gewicht, Zunahme, Alter, umgebrochene Rasse; Tier ohne frühere Wägung', () => {
  const w = ladeMast().get('belegLesen')([zeilen(WAAGE)]);
  gleich([w.datum, w.hinw, w.tiere.map(t => [t.kg, t.lkg ?? 0, t.tzw ?? 0, t.alter, t.rasse, t.einst, t.gruppe, t.tax || ''])], ['2026-09-30', [], [[500, 400, 1000, 350, 'Swiss Fleckvieh', '2026-01-10', '1', 'C'], [300, 0, 0, 150, 'Kreuzung', '2026-09-20', '1', '']]]);
});
pruefe('Schlachtprognose: Woche aus der Lage der Zahl unter der Spalte, auch über den Jahreswechsel', () => {
  const W = L => ({ t: L.map(x => x[1]).join(' '), w: L.map(([x, t]) => ({ x, x2: x + 10, t })) }), S = [{ t: 'Schlachtprognose', w: [] }, { t: 'Letzte Wägung am: Dienstag, 22. Dezember 2026', w: [] }, W([100, 120, 140, 160, 180, 200, 220, 240].map((x, i) => [x, String([52, 53, 1, 2, 3, 4, 5, 6][i])])), W([[10, '120.9000.0001.1'], [140, '300'], [180, '320']]), W([[10, '120.9000.0004.4'], [80, '300']])];
  gleich(ladeMast().get('belegLesen')([S]).prog, { '120.9000.0001.1': { 300: '2027-01-04', 320: '2027-01-18' }, '120.9000.0004.4': { 300: 'ueber' } });
});

gruppe('IM-Rindermast · Auswertung');
const daten = U => { U.ctx.T = [KAUF, SCHLACHT, BEILAGE, GUT, WAAGE].map(zeilen); return U.run('var D = { ...belegeOrdnen(T.map(z => belegLesen([z]))), tiere: [] }; D'); };
pruefe('Lebenslauf: Status, Erlös, Beanstandung beim richtigen Tier, Marge inkl. und exkl. MWST', () => {
  const U = ladeMast(), D = daten(U); gleich(D.hinw, []);
  U.run(`var A = tiereBauen(D, { inkl: true, sgMax: 320 }, '2026-12-01'), B = tiereBauen(D, { inkl: false, sgMax: 320 }, '2026-12-01'); var a = n => A.find(t => t.om.endsWith(n)), b = n => B.find(t => t.om.endsWith(n));`);
  gleich(U.run(`['1.1', '2.2', '3.3', '4.4'].map(n => a(n).status)`), ['geschlachtet', 'abgang', 'geschlachtet', 'stall']);
  // Tier 1: 3300 + 150 − 20 − 3 = 3427; Tier 3: 3300 − 20 − 3 − 15 = 3262; zusammen 6689 = Total der Abrechnung
  ungefaehr(U.run(`a('1.1').schl.erloes`), 3427); ungefaehr(U.run(`a('3.3').schl.erloes`), 3262); gleich(U.run(`a('3.3').schl.befund[0].t`), 'Leber Abszess');
  ungefaehr(U.run(`a('1.1').marge`), 1827); gleich(U.run(`[a('2.2').marge, a('3.3').marge]`), [0, null]);
  // exkl.: (3450 − 20)/1.026 − 3 (0 %) = 3340.08; Einkauf 1600/1.026 = 1559.45; Marge 1780.63
  ungefaehr(U.run(`b('1.1').marge`), 1780.63); gleich(U.run(`a('1.1').tage`), 273);
  // geboren 30.09.2026 − 350 Tage = 15.10.2025; Alter am 10.10.2026 = 360 Tage; Nettozunahme 300/360 = 833 g
  gleich(U.run(`[a('1.1').geb, a('1.1').alter, Math.round(a('1.1').nettoZ)]`), ['2025-10-15', 360, 833]);
  gleich(U.run(`a('1.1').W.map(w => [w.d, w.kg])`), [['2026-03-14', 300], ['2026-06-22', 400], ['2026-09-30', 500]]);
});
pruefe('Kosten, Gewichtsklassen, Beanstandung gleichmässig ohne Beilage, Handeintrag weicht dem Beleg', () => {
  const U = ladeMast(); daten(U);
  ungefaehr(U.run(`tiereBauen(D, { inkl: true, sgMax: 320, kostenTag: 2, kostenTier: 50 }, '2026-12-01').find(t => t.om.endsWith('1.1')).marge`), 1827 - 546 - 50);
  gleich(U.run(`gruppieren(tiereBauen(D, { inkl: true }, '2026-12-01').filter(t => t.schl), 'gewicht', { sgMax: 320 }).map(g => [g.name, g.z.n])`), [['300 bis 320 kg', 1], ['über 320 kg', 1]]);
  U.run(`delete D.belege.find(b => b.art === 'schlacht').befunde; D.tiere = [{ id: '120.9000.0001.1', kDatum: '2026-01-01', kBetrag: 5 }, { id: '120.9000.0003.3', kDatum: '2026-01-10', kBetrag: 1500 }]; var A = tiereBauen(D, { inkl: true, sgMax: 320 }, '2026-12-01')`);
  // ohne Beilage je 7.50: 3427 − 7.50 = 3419.50; Einkauf bleibt 1600 laut Beleg; Tier 3: 3277 − 7.50 − 1500
  ungefaehr(U.run(`A.find(t => t.om.endsWith('1.1')).marge`), 1819.5); ungefaehr(U.run(`A.find(t => t.om.endsWith('3.3')).marge`), 1769.5);
});
pruefe('Tier, das bei der letzten Wägung fehlt und keine Abrechnung hat, gilt als «Verbleib offen»', () => {
  const U = ladeMast(); daten(U); gleich(U.run(`D.belege = D.belege.filter(b => b.art === 'kauf'); tiereBauen(D, {}, '2026-12-01').filter(t => t.status === 'offen').map(t => t.kurz)`), ['0002']);
});
