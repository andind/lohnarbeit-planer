'use strict';
/* IM-Rindermast (v1.1): PDF und Mail lesen, Belege erkennen, Abzüge verteilen, Kennzahlen je Tier, Schlachtplan.
   Alle Belege, Ohrmarken und Preise frei erfunden, Aufbau wie die echten. Sollwerte von Hand gerechnet. */
const { lade } = require('./umgebung.js');
const DATEIEN = ['mast/config.js', 'gemeinsam/im-basis.js', 'mast/pdf-lesen.js', 'mast/belege.js', 'mast/auswertung.js', 'mast/plan.js', 'mast/liste.js', 'mast/schaetzen.js', 'mast/app.js'];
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

gruppe('IM-Rindermast · Schlachtplan');
pruefe('Schätzung: Ausbeute je Taxierung, Preisabzug über dem oberen Gewicht, Woche der Schlachtreife', () => {
  const U = ladeMast();
  // Ausbeute C: 55, 57 %, H: 53 % → Mittel 55; geglättet mit 3 Durchschnittstieren: C (112 + 165)/5 = 55.4, H (53 + 165)/4 = 54.5
  U.run(`var s = (om, tax, ausb, sg, preis, erloes) => ({ om, status: 'geschlachtet', l: { tax }, ausb, kgBis: sg / ausb * 100, erlKg: erloes / sg, schl: { d: '2026-10-10', nr: '1', sg, preis, tax: tax + '3', erloes } });
    var c = { inkl: true, sgMax: 320, sgZiel: 310 }, T = [s('a', 'C', 55, 300, 11, 3300), s('b', 'C', 57, 330, 10, 3300), s('c', 'H', 53, 310, 11, 3410), { om: 'd', status: 'stall', tzwL: 1000, l: { d: '2026-12-22', kg: 500, tax: 'C' } }, { om: 'e', status: 'stall', l: { d: '2026-12-22', kg: 500, tax: '' } }], M = schlachtModell(T, c);`);
  ungefaehr(U.run(`M.ausb('C')`), 55.4); ungefaehr(U.run(`M.ausb('H')`), 54.5); ungefaehr(U.run(`M.ausb('')`), 55); gleich(U.run(`[M.abzug, M.nAbzug, M.zunahme]`), [1, 1, 1000]);
  // Tier d am 01.01.: 510 kg × 55.4 % = 282.54 kg, × 11.00 = 3107.94; am 20.02.: 560 kg → 310.24; am 20.03.: 588 kg → 325.75 (zu schwer), × (11 − 1) = 3257.52
  ungefaehr(U.run(`prognose(T[3], '2027-01-01', M, c).sg`), 282.54); ungefaehr(U.run(`prognose(T[3], '2027-01-01', M, c).erloes`), 3107.94); ungefaehr(U.run(`prognose(T[3], '2027-03-20', M, c).erloes`), 3257.52);
  gleich(U.run(`[prognose(T[3], '2027-01-01', M, c).leicht, prognose(T[3], '2027-03-20', M, c).schwer, prognose(T[4], '2027-01-01', M, c).unsicher]`), [true, true, true]);
  // 310 / 55.4 % = 559.6 kg → 60 Tage → 20.02.2027 (Samstag), Woche ab 15.02.; längst reif → diese Woche
  gleich(U.run(`[reifWoche(T[3], M, c, '2026-12-28'), reifWoche(T[3], M, c, '2027-04-07')]`), ['2027-02-15', '2027-04-05']);
  gleich(U.run(`reifWoche(T[3], schlachtModell([T[3]], c), c, '2026-12-28')`), '');
});
pruefe('Reihenfolge und Gruppen: verschieben, jedes Tier genau einmal, erledigt nach der Schlachtung', () => {
  const U = ladeMast();
  U.run(`var T = ['a', 'b', 'c', 'd', 'e'].map(om => ({ om, status: 'stall' })), G = [], tu = (oms, ziel, vor) => { for (const r of planVerschieben(planBauen(G, T), oms, ziel, vor)) G = [...G.filter(g => g.id !== r.id), r]; const P = planBauen(G, T); return [P.frei.map(t => t.om).join(''), ...P.G.map(g => g.id + ':' + g.T.map(t => t.om).join(''))]; };`);
  gleich(U.run(`tu(['d'], 'reihe', 'b')`), ['adbce']); gleich(U.run(`tu(['a'], 'reihe')`), ['dbcea']); gleich(U.run(`tu(['b', 'c'], 'reihe', 'c')`), ['dbcea']);
  U.run(`G.push({ id: 'g2', kw: '2027-02-01', tiere: [] }, { id: 'g1', kw: '2027-01-04', tiere: [] })`);
  gleich(U.run(`tu(['b', 'e'], 'g1')`), ['dca', 'g1:be', 'g2:']); gleich(U.run(`tu(['a'], 'g1', 'e')`), ['dc', 'g1:bae', 'g2:']); gleich(U.run(`tu(['e', 'd'], 'g2')`), ['c', 'g1:ba', 'g2:ed']); gleich(U.run(`tu(['a'], 'reihe', 'c')`), ['ac', 'g1:b', 'g2:ed']);
  // ohne eigenen Platz: nach Schlachtreife zwischen die geordneten (c reif 5, a reif 3; b reif 4 → vor c)
  gleich(U.run(`planBauen([{ id: 'reihe', tiere: ['c', 'a'] }], T.slice(0, 3), t => ({ a: '3', b: '4', c: '5' })[t.om]).frei.map(t => t.om).join('')`), 'bca');
  // zwei Geräte: Tier b in beiden Gruppen → die neuere gilt; b geschlachtet → Gruppe 1 erledigt, sobald nur noch weggegangene Tiere darin sind
  gleich(U.run(`planBauen([{ id: 'g1', kw: '2027-01-04', tiere: ['b'], upd: 1 }, { id: 'g2', kw: '2027-02-01', tiere: ['b'], upd: 2 }], T).G.map(g => g.T.length)`), [0, 1]);
  gleich(U.run(`T[1].status = 'geschlachtet'; T[1].schl = {}; planBauen(G, T).G.map(g => g.fertig)`), [true, false]);
});
pruefe('Gruppennummer der letzten Wägung und Hinweis unter 150 Tagen auf dem Betrieb', () => {
  const U = ladeMast(); daten(U); const t = h => U.run(`(() => { const t = tiereBauen(D, {}, '${h}').find(t => t.om.endsWith('4.4')); return [t.gruppe, t.tage, t.voll]; })()`);
  // eingestallt 20.09.2026 → 150 Tage am 17.02.2027 (10 + 31 + 30 + 31 + 31 + 17)
  gleich(t('2027-02-16'), ['1', 149, '2027-02-17']); gleich(t('2027-02-17'), ['1', 150, '']);
  gleich(U.run(`tiereBauen(D, {}, '2026-12-01').filter(t => t.voll).map(t => t.kurz)`), ['0004']); // Geschlachtete ohne Hinweis
  gleich(U.run(`var x = { voll: '2027-02-17', tage: 100 }; [/frueh/.test(jungHinweis(x, '2027-02-10')), /frueh/.test(jungHinweis(x, '2027-02-17')), jungHinweis({ voll: '' })]`), [true, false, '']);
});
pruefe('Status der Gruppe bleibt beim Verschieben erhalten; Granovit-Termin je Tier und Gruppe', () => {
  const U = ladeMast();
  U.run(`var T = [{ om: 'a', status: 'stall', p300: '2027-01-18', p320: '2027-02-08' }, { om: 'b', status: 'stall', p300: '2027-01-04', p320: '' }, { om: 'c', status: 'stall' }], P = planBauen([{ id: 'g1', kw: '2027-01-18', status: 'ang', tiere: ['a', 'b'] }], T);`);
  gleich(U.run(`planVerschieben(P, ['c'], 'g1').find(r => r.id === 'g1')`), { id: 'g1', kw: '2027-01-18', status: 'ang', tiere: ['a', 'b', 'c'] });
  gleich(U.run(`[gStatus({})[0], gStatus({ status: 'prov' })[0], gStatus(P.G[0])[0]]`), ['fehlt', 'provisorisch', 'angemeldet']);
  // 18.01.2027 = KW 3, 08.02. = KW 6, 04.01. = KW 1; Gruppe vom 04.01. bis Ende KW 3 = 24.01.
  wahr(U.run(`granovitTier(T[0])`).includes('Granovit KW 3–6<')); wahr(U.run(`granovitTier(T[1])`).includes('Granovit KW 1<')); gleich(U.run(`granovitTier(T[2])`), '');
  wahr(U.run(`granovitGruppe({ T })`).includes('von KW 1 bis KW 3 (04.01.2027 bis 24.01.2027), 1 Tier ohne Termin')); gleich(U.run(`granovitGruppe({ T: [T[2]] })`), '');
});
pruefe('Kalender: Kalenderwochen über den Jahreswechsel, heutiger Tag, Gruppen bei ihrer Woche', () => {
  const U = ladeMast();
  // 2026 beginnt an einem Donnerstag → 53 Wochen; KW 53 = 28.12.2026 bis 03.01.2027, 04.01.2027 = KW 1
  gleich(U.run(`monatsWochen('2026-12').map(kwText)`), ['KW 49', 'KW 50', 'KW 51', 'KW 52', 'KW 53']);
  gleich(U.run(`monatsWochen('2027-01').map(kwText)`), ['KW 53', 'KW 1', 'KW 2', 'KW 3', 'KW 4']);
  gleich(U.run(`monatsWochen('2027-02')`), ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']); // Februar 2027: genau 4 Wochen ab Montag
  gleich(U.run(`[monatPlus('2026-12', 1), monatPlus('2027-01', -1), monatPlus('2026-11', 14)]`), ['2027-01', '2026-12', '2028-01']);
  const h = U.run(`monatHtml('2026-12', '2026-12-28', [{ id: 'g1', kw: '2026-12-28', status: 'ang', T: [1, 2] }, { id: 'g2', kw: '2027-01-04', T: [] }])`);
  gleich([h.split('aria-current').length - 1, h.split('class="jetzt"').length - 1, h.includes('data-id="g1"'), h.includes('data-id="g2"')], [1, 1, true, false]); wahr(/heute" aria-current="date"><span>28</.test(h)); wahr(h.includes('>2 Tiere<'));
});
pruefe('Gruppennummer von Hand ändern: gilt bis zur nächsten Wägung, Lebenslauf und andere Angaben bleiben', () => {
  const U = ladeMast(); U.run(`Store.data = { v: 1, belege: [], tiere: [{ id: 'x.0001.1', bem: 'Muster', upd: 1 }], gruppen: [], einstellungen: [], waegungen: [{ id: 'W-2026-12-01', datum: '2026-12-01', upd: 1, historie: [], prognose: [], tiere: [{ om: 'x.0001.1', kg: 400, gruppe: '1' }, { om: 'x.0002.2', kg: 410, gruppe: '2' }] }] }; Store._t = null;`);
  const gr = () => U.run(`Store.tiere().map(t => [t.gruppe, t.grpW]).sort()`), h = id => U.run(`(({ upd, ...x }) => x)(Store.get('tiere', '${id}') || {})`);
  gleich(gr(), [['1', '1'], ['2', '2']]);
  U.run(`setzeGruppe(['x.0001.1', 'x.0002.2'], ' 2 ')`); gleich(gr(), [['2', '1'], ['2', '2']]);
  gleich(h('x.0001.1'), { id: 'x.0001.1', bem: 'Muster', grp: '2', grpAb: '2026-12-01' }); gleich(h('x.0002.2'), {}); // schon Gruppe 2: kein Eintrag
  gleich(U.run(`[/war 1/.test(grWar(Store.tiere().find(t => t.grpW === '1'))), grWar(Store.tiere().find(t => t.grpW === '2'))]`), [true, '']);
  U.run(`Store.put('waegungen', { id: 'W-2026-12-20', datum: '2026-12-20', historie: [], prognose: [], tiere: [{ om: 'x.0001.1', kg: 430, gruppe: '3' }, { om: 'x.0002.2', kg: 440, gruppe: '2' }] }, { silent: true }); Store._t = null`); gleich(gr(), [['2', '2'], ['3', '3']]); // neuere Wägung geht vor
  U.run(`setzeGruppe(['x.0001.1'], '5')`); gleich(gr(), [['2', '2'], ['5', '3']]); U.run(`setzeGruppe(['x.0001.1'], '')`); gleich(gr(), [['2', '2'], ['3', '3']]); // wie gewogen
});
pruefe('Schlachtliste: Anzahl je Gruppe, Reihenfolge, ohne Geschlachtete und Preise; PDF und Excel', () => {
  const U = ladeMast();
  gleich(U.run(`zaehlen(['10', '2', '', '2'].map(gruppe => ({ gruppe })))`), [['2', 2], ['10', 1], ['', 1]]);
  U.run(`var t = (kurz, gruppe, status = 'stall') => ({ om: '120.9000.' + kurz + '.1', kurz, gruppe, status, rasse: 'Limousin', W: [], l: { d: '2026-12-01', kg: 480, tax: 'C' }, tzwL: 1000 }), c = Store.cfg(), P = { c, M: schlachtModell([], c), G: [{ id: 'g1', kw: '2027-01-18', status: 'ang', bem: 'Rampe', T: [t('0001', '2'), t('0002', '1'), t('0003', '2'), t('0004', '1', 'geschlachtet')] }, { id: 'g2', kw: '2027-02-15', T: [t('0005', '')] }] };`);
  gleich(U.run(`listeDaten(P, ['g1'], 'gruppe').map(g => [g.titel, g.info, g.zahl, g.teile.map(x => [x.titel, x.Z.map(z => z.nr + ':' + z.kurz)])])`), [['Schlachtgruppe KW 3', '18.01. bis 24.01.2027 · angemeldet · 3 Tiere', 'Gruppe 1: 1 · Gruppe 2: 2', [['Gruppe 1 (1 Tier)', ['1:0002']], ['Gruppe 2 (2 Tiere)', ['2:0001', '3:0003']]]]]);
  gleich(U.run(`listeDaten(P, ['g1'], 'eigen')[0].teile.map(x => x.Z.map(z => z.kurz))`), [['0001', '0002', '0003']]);
  gleich(U.run(`listeBlatt(listeDaten(P, ['g1', 'g2'], 'eigen')).rows.length`), 5); wahr(!/Erlös|Fr\\.|CHF/.test(U.run(`listeHtml(listeDaten(P, ['g1', 'g2'], 'gruppe'))`)));
  gleich(U.run(`listeBlatt(listeDaten(P, ['g1'], 'eigen')).rows[1].slice(0, 8)`), ['KW 3', '18.01. bis 24.01.2027', 1, '0001', '120.9000.0001.1', 'Limousin', '2', 480]);
  const pdf = Buffer.from(U.run(`listePdf(listeDaten(P, ['g1', 'g2'], 'gruppe'))`)).toString('latin1'), hex = s => Buffer.from(s, 'latin1').toString('hex');
  wahr(pdf.startsWith('%PDF-1.4') && pdf.includes('/Count 2 ')); wahr(pdf.includes(hex('120.9000.0003.1'))); wahr(!pdf.includes(hex('0004')));
  // 60 Tiere ohne Unterteilung: 20 + 6 + 6 + 10 + 2 = 44 mm Kopf → 26 Zeilen, weitere Seiten ab 22 mm → je 28 Zeilen = 3 Seiten
  wahr(Buffer.from(U.run(`P.G[1].T = Array.from({ length: 60 }, (_, i) => t(String(1000 + i), '1')); listePdf(listeDaten(P, ['g2'], 'eigen'))`)).toString('latin1').includes('/Count 3 '));
});
pruefe('Geschätzte Gewichte: Zunahme, Status, echte Wägung geht vor, löschen, nie im Schätzmodell', () => {
  const U = ladeMast(), W = (d, tiere) => ({ id: 'W-' + d, datum: d, historie: [], upd: 1, tiere: tiere.map(([om, kg, tzw]) => ({ om, kg, tzw, tax: 'C', gruppe: '1', einst: '2026-06-01', rasse: 'Limousin' })) });
  // Tier 1 am 21.12. nicht gewogen (offen), Tier 2 schon: 01.09. bis 10.12. = 100 Tage, bis 21.12. = 111 Tage
  U.ctx.X = [W('2026-09-01', [['x.9.0001.1', 300, 1200], ['x.9.0002.2', 310, 1000]]), W('2026-12-21', [['x.9.0002.2', 421, 1000]])];
  U.run(`Store.data = { v: 1, belege: [], tiere: [{ id: 'x.9.0001.1', bem: 'Muster', grp: '2', grpAb: '2026-09-01', upd: 1 }], gruppen: [], einstellungen: [], waegungen: JSON.parse(JSON.stringify(X)) }; Store._t = null; var bau = () => tiereBauen(Store.data, Store.cfg(), '2026-12-28'), eins = () => bau().find(t => t.kurz === '0001');`);
  gleich(U.run(`[eins().status, nichtGewogen(bau(), '2026-12-21').map(t => t.kurz), nichtGewogen(bau(), '2026-09-01').length, nichtGewogen(bau(), '2026-05-01').length]`), ['offen', ['0001'], 0, 0]);
  ungefaehr(U.run(`erwartet(eins(), '2026-12-10', 1000).kg`), 420); // 300 + 100 × 1.2
  gleich(U.run(`schaetzungSetzen('2026-12-21', new Map([['x.9.0001.1', 411], ['x.9.0002.2', null]]))`), 1);
  gleich(U.run(`(({ upd, ...h }) => h)(Store.get('tiere', 'x.9.0001.1'))`), { id: 'x.9.0001.1', bem: 'Muster', grp: '2', grpAb: '2026-09-01', sw: [{ d: '2026-12-21', kg: 411 }] });
  gleich(U.run(`(t => [t.status, t.l.kg, t.l.sch, t.l.tax, t.gruppe])(eins())`), ['stall', 411, true, 'C', '2']); ungefaehr(U.run(`eins().tzwL`), 1000); ungefaehr(U.run(`eins().kgBis`), 418); // 111 kg in 111 Tagen, +7 Tage
  gleich(U.run(`[kgText(eins()), schlachtModell(bau(), Store.cfg()).zunahme]`), ['≈ 411 kg', 1000]);
  // Schätzung kurz nach einer Wägung: Zunahme der Wägung bleibt (4 Tage < 14)
  U.run(`schaetzungSetzen('2026-12-25', new Map([['x.9.0002.2', 460]]))`); gleich(U.run(`(t => [t.l.kg, t.status])(bau().find(t => t.kurz === '0002'))`), [460, 'stall']); ungefaehr(U.run(`bau().find(t => t.kurz === '0002').tzwL`), 1000);
  // echte Wägung vom gleichen Tag geht vor
  U.run(`Store.data.waegungen[1].tiere.push({ om: 'x.9.0001.1', kg: 400, tzw: 900, tax: 'H', gruppe: '1' }); Store._t = null`); gleich(U.run(`(t => [t.l.kg, !!t.l.sch, t.tzwL])(eins())`), [400, false, 900]);
  U.run(`Store.data.waegungen[1].tiere.pop(); Store._t = null; schaetzungSetzen('2026-12-21', new Map([['x.9.0001.1', null]]))`); gleich(U.run(`[eins().status, Store.get('tiere', 'x.9.0001.1').sw]`), ['offen', []]);
  // geschlachtet: Schätzung nach dem Schlachttag zählt nicht, Ausbeute aus einer Schätzung wird nicht gerechnet
  U.run(`Store.put('tiere', { id: 'x.9.0001.1', aArt: 'geschlachtet', aDatum: '2026-12-22', aKg: 240, sw: [{ d: '2026-12-21', kg: 411 }, { d: '2026-12-23', kg: 500 }] }, { silent: true })`); gleich(U.run(`(t => [t.status, t.l.kg, t.ausb])(eins())`), ['geschlachtet', 411, null]);
});
pruefe('Tier in neuer Gruppe erscheint nicht mehr bei den freien; Übersicht, Excel und Zusammenführen kennen die Gruppen', () => {
  const U = ladeMast(); daten(U);
  U.run(`Store.data = { v: 1, ...D, gruppen: [{ id: 'g1', kw: montag(todayIso()), bem: 'Muster', tiere: ['120.9000.0004.4'], upd: 5 }], einstellungen: [] }; Store._t = null;`);
  gleich(U.run(`[plan().frei.length, plan().G[0].T[0].kurz]`), [0, '0004']); wahr(U.run(`hinweise().some(h => /^Gruppe KW/.test(h[1]))`)); wahr(U.run(`viewPlan().html.includes('data-liste="g1"')`));
  gleich(U.run(`excelBlaetter().find(b => b.name === 'Schlachtplan').rows.length`), 2); gleich(U.run(`mergeData(Store.data, { gruppen: [{ id: 'g1', del: true, upd: 6 }] }).gruppen[0].del`), true);
});
