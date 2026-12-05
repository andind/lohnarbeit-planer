'use strict';
/* IM-Faktura: einzelne Adresse aus einer Zeile einfügen (v1.47, adrParse) – Zeile wie aus Excel kopiert, mit Tabulator getrennt.
   Sollwerte von Hand aus Andreas' Beispielzeile (05.12.2026). */
const { lade } = require('./umgebung.js');
const F = lade(['faktura/config.js', 'gemeinsam/im-basis.js', 'faktura/qr.js', 'faktura/lib.js', 'faktura/app.js', 'faktura/import.js']);
const adrParse = F.get('adrParse');
const J = o => JSON.parse(JSON.stringify(o));

gruppe('IM-Faktura · Adresse einfügen');

pruefe('Beispielzeile von Andreas: Anrede, Name, Vorname, Strasse Nr., PLZ, Ort, E-Mail', () => {
  gleich(J(adrParse('Herrn\tMuster\tHans\tDorfstrasse 1\t3054\tSchüpfen\thans.muster@example.ch')),
    { mail: 'hans.muster@example.ch', anrede: 'Herrn', plz: '3054', ort: 'Schüpfen', strasse: 'Dorfstrasse', hausnr: '1', name: 'Muster Hans' });
});

pruefe('Ohne Anrede und ohne E-Mail, mit Telefon und Zeilenumbruch am Ende', () => {
  gleich(J(adrParse('Muster\tHans\tDorfstrasse 5a\t3054\tSchüpfen\t079 123 45 67\r\n')),
    { tel: '079 123 45 67', plz: '3054', ort: 'Schüpfen', strasse: 'Dorfstrasse', hausnr: '5a', name: 'Muster Hans' });
});

pruefe('PLZ und Ort in einer Zelle, Frau, Land vor der PLZ', () => {
  gleich(J(adrParse('Frau\tMeier\tAnna\tHauptgasse 2\t3053 Münchenbuchsee')).ort, 'Münchenbuchsee');
  gleich(J(adrParse('Frau\tMeier\tAnna\tHauptgasse 2\tFL-9490\tVaduz')).land, 'LI');
});

pruefe('Zu wenig Angaben ergeben keine Adresse', () => {
  gleich(adrParse('Muster'), null);
  gleich(adrParse(''), null);
});
