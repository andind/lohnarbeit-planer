'use strict';
/* IM-Faktura: Schweizer QR-Rechnung – QR-Referenz (Prüfziffer), IBAN, Zahlteil-Daten (SPC 0200), Swico S1, QR-Code
   Referenzwerte: Beispiel-Referenz aus den SIX Implementation Guidelines, Andreas' Raiffeisen-Konto (QR-IBAN und IBAN). */
const { ladeFaktura } = require('./umgebung.js');
const F = ladeFaktura();
const Q = F.get('SwissQR'), QRCode = F.get('QRCode');
const QR_IBAN = 'CH95 3080 8001 4962 5309 5', IBAN = 'CH67 8080 8001 4962 5309 5';

gruppe('IM-Faktura · QR-Referenz und IBAN');

pruefe('Beispiel-Referenz von SIX ist gültig, eine falsche Ziffer wird erkannt', () => {
  wahr(Q.refOk('21 00000 00003 13947 14300 09017'), 'SIX-Beispiel gültig');
  wahr(!Q.refOk('210000000003139471430009018'), 'falsche Prüfziffer');
  wahr(!Q.refOk('210000000003139471430009917'), 'vertauschte Ziffer');
  wahr(!Q.refOk('21000000000313947143000901'), 'nur 26 Stellen');
});

pruefe('Referenz aus Präfix + Rechnungs-Nr. (27 Stellen, Prüfziffer Modulo 10 rekursiv)', () => {
  gleich(Q.makeRef('21000000000313947143000', '901'), '210000000003139471430009017', 'ergibt das SIX-Beispiel');
  gleich(Q.makeRef('', '1'), '000000000000000000000000011', 'Rechnung 1 ohne Präfix');
  gleich(Q.makeRef('', 'IM-17'), Q.makeRef('', '17'), 'nur Ziffern zählen');
  gleich(Q.makeRef('', ''), '', 'ohne Nummer keine Referenz');
  wirft(() => Q.makeRef('1'.repeat(25), '123'), 'zu lange Referenz');
});

pruefe('IBAN: Prüfsumme und QR-IBAN (IID 30000–31999)', () => {
  wahr(Q.ibanOk(QR_IBAN), 'QR-IBAN gültig'); wahr(Q.isQrIban(QR_IBAN), 'ist QR-IBAN');
  wahr(Q.ibanOk(IBAN), 'IBAN gültig'); wahr(!Q.isQrIban(IBAN), 'ist keine QR-IBAN');
  wahr(!Q.ibanOk('CH95 3080 8001 4962 5309 6'), 'Tippfehler erkannt');
  gleich(Q.fmtIban('CH9530808001496253095'), 'CH95 3080 8001 4962 5309 5');
});

gruppe('IM-Faktura · Zahlteil-Daten (SPC 0200)');

const cr = { name: 'Andreas Indermühle', strasse: 'Kreuzweg', hausnr: '4', plz: '3054', ort: 'Schüpfen', land: 'CH' };
const db = { name: 'Muster Hans', strasse: 'Dorfstrasse', hausnr: '12', plz: '3054', ort: 'Schüpfen', land: 'CH' };
const ref = Q.makeRef('', '17');

pruefe('Aufbau mit QR-IBAN, Betrag, Schuldner und Rechnungsinformationen', () => {
  const s = Q.payload({ iban: QR_IBAN, cr, betrag: 1357.2, waehrung: 'CHF', db, ref, mitteilung: 'Rechnung 17', rechnungsinfo: '//S1/10/17' });
  const L = s.split('\r\n');
  gleich(L.length, 32, 'Anzahl Zeilen');
  gleich(L.slice(0, 4), ['SPC', '0200', '1', 'CH9530808001496253095'], 'Kopf');
  gleich(L.slice(4, 11), ['S', 'Andreas Indermühle', 'Kreuzweg', '4', '3054', 'Schüpfen', 'CH'], 'Zahlungsempfänger (Adresse Typ S)');
  gleich(L.slice(11, 18), ['', '', '', '', '', '', ''], 'Endgültiger Empfänger leer');
  gleich([L[18], L[19]], ['1357.20', 'CHF'], 'Betrag mit 2 Dezimalen');
  gleich(L.slice(20, 27), ['S', 'Muster Hans', 'Dorfstrasse', '12', '3054', 'Schüpfen', 'CH'], 'Zahlungspflichtiger');
  gleich([L[27], L[28], L[29], L[30], L[31]], ['QRR', ref, 'Rechnung 17', 'EPD', '//S1/10/17'], 'Referenz, Mitteilung, Trailer');
});

pruefe('Normale IBAN ohne Referenz, ohne Betrag und ohne Schuldner', () => {
  const L = Q.payload({ iban: IBAN, cr, betrag: null, db: null, ref: '', mitteilung: '' }).split('\r\n');
  gleich(L.length, 31); gleich(L[18], '', 'Betrag leer'); gleich(L.slice(20, 27), ['', '', '', '', '', '', ''], 'Schuldner leer');
  gleich(L[27], 'NON', 'Referenztyp');
});

pruefe('Prüfung meldet fehlende Referenz bei QR-IBAN und zu langen Text', () => {
  gleich(Q.check({ iban: QR_IBAN, cr, betrag: 100, ref, mitteilung: 'Rechnung 17' }), [], 'gültige Rechnung ohne Fehler');
  wahr(Q.check({ iban: QR_IBAN, cr, betrag: 100, ref: '', mitteilung: '' }).length, 'QR-IBAN ohne Referenz');
  wahr(Q.check({ iban: IBAN, cr, betrag: 100, ref, mitteilung: '' }).length, 'QR-Referenz mit normaler IBAN');
  wahr(Q.check({ iban: QR_IBAN, cr, betrag: 100, ref, mitteilung: 'x'.repeat(80), rechnungsinfo: 'y'.repeat(80) }).length, 'über 140 Zeichen');
});

pruefe('Swico S1: Rechnungs-Nr., Datum, UID, MWST', () => {
  gleich(Q.swico({ nr: '17', datum: '2026-11-30', uid: 'CHE-170.163.145 MWST', mwst: [{ satz: 2.6, netto: 1200 }] }), '//S1/10/17/11/261130/30/170163145/32/2.6');
  gleich(Q.swico({ nr: '17', datum: '2026-11-30', mwst: [{ satz: 8.1, netto: 91 }, { satz: 2.6, netto: 1200 }] }), '//S1/10/17/11/261130/32/8.1:91.00;2.6:1200.00');
  gleich(Q.swico({}), '', 'ohne Angaben leer');
});

pruefe('QR-Code einer typischen Rechnung lässt sich erzeugen (Grösse passt zur Version)', () => {
  const s = Q.payload({ iban: QR_IBAN, cr, betrag: 1357.2, db, ref, mitteilung: 'Rechnung 17', rechnungsinfo: '//S1/10/17/11/261130/30/170163145/32/2.6' });
  const m = QRCode.encode(s, 25);
  gleich(m.size, 4 * m.version + 17, 'Seitenlänge = 4 × Version + 17');
  wahr(m.version <= 25, 'höchstens Version 25 (Vorgabe QR-Rechnung)');
  gleich(m.modules.length, m.size, 'quadratisch');
});
