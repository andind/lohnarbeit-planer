'use strict';
/* IM-Teile (v1.0): GRANIT-Mail lesen (Text, HTML, eml), Versandanteil, Zuschläge, Abrechnung/Storno, PDF-Aufbau.
   Beispielmail frei erfunden, Aufbau wie die echte «Auftragseingangsbestätigung». Sollwerte von Hand gerechnet. */
const { lade } = require('./umgebung.js');
const DATEIEN = ['teile/config.js', 'gemeinsam/im-basis.js', 'teile/mail.js', 'teile/pdf.js', 'teile/app.js'];
const ladeTeile = () => { const U = lade(DATEIEN, { dom: true, stumm: true }); U.ctx.atob = atob; U.run(`Store.data = { v: 1, bestellungen: [], posten: [], abrechnungen: [], einstellungen: [] }; Store.setCfg({ name: 'Muster Hans', adresse: 'Dorfstrasse 1\\n3000 Musterort' });`); return U; };
const Z = [ // Artikel, Nr., Menge, lieferbar, Termin, Brutto, Rabatt, Netto, Summe, Notiz
  ['Ölfilter Ø 80', '111 AB', '2', '2', '05.03.26', 'Fr.12,20', '18%', 'Fr.10,00', 'Fr.20,00', '555111-100'],
  ['Keilriemen <12,5 x 900>', '222', '1', '0', 'Rest Nachlieferung am 12.03.26', 'Fr.36,59', '18%', 'Fr.30,00', 'Fr.30,00', '555111-200'],
  ['Riemen lang', '333', '43', '43', '05.03.26', 'Fr.43,95', '18%', 'Fr.36,04', 'Fr.1.549,72', '555111-300']];
const TOT = [['Gesamtwarenwert', 'Fr.1.599,72'], ['Versandkosten', 'Fr.19,90'], ['zzgl. MwSt. ', 'Fr.131,43'], ['Zuschläge', 'Fr.3,00'], ['Gesamtsumme', 'Fr.1.754,05']];
const TEXT = `Auftragseingangsbestätigung (900000001)\r\n\r\nAuftragsdatum: 05.03.26 10:15\r\nAuftragsnummer: 900000001\r\nKundennummer: X1\r\n\r\nArtikel\tMenge\tsofort lieferbar\tVersanddatum\tBrutto\tRabatt\tNetto\tSumme\tNotiz\t\r\n${Z.map(z => `${z[0]}\r\nArtikelnummer: ${z.slice(1).join('\t')}\t`).join('\r\n')}\r\n${TOT.map(t => `\t\t\t\t\t\t${t[0]}\t${t[1]}\t\t`).join('\r\n')}\r\n`;
const e = s => s.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ä/g, '&auml;');
const HTML = `<html><head><style>td{}</style></head><body><p>Auftragsdatum:  05.03.26 10:15<br>Auftragsnummer: 900000001<br></p><table><tbody><tr><th>Artikel</th><th>Notiz</th></tr>${Z.map(z => `<tr><td>${e(z[0])}<br>Artikelnummer: ${z[1]}</td>${z.slice(2).map(x => `<td><p class="MsoNormal"><span>${x}</span></p></td>`).join('\n')}</tr>`).join('')}${TOT.map(t => `<tr><td></td><td>${e(t[0])}</td><td>${t[1]}</td><td></td></tr>`).join('')}</tbody></table></body></html>`;
const kurz = o => [o.nr, o.datum, o.notiz, o.waren, o.versand, o.zuschlaege, o.hinw.length, o.pos.map(p => [p.name, p.art, p.menge, p.lief, p.netto, p.rabatt, p.summe])];
const SOLL = ['900000001', '2026-03-05', '555111', 1599.72, 19.9, 3, 0, [['Ölfilter Ø 80', '111 AB', 2, 2, 10, 18, 20], ['Keilriemen <12,5 x 900>', '222', 1, 0, 30, 18, 30], ['Riemen lang', '333', 43, 43, 36.04, 18, 1549.72]]];

gruppe('IM-Teile · GRANIT-Mail lesen');
pruefe('Text (Outlook), HTML (eingefügt), .eml und Zellen auf einzelnen Zeilen (iPhone) ergeben dasselbe', () => {
  const U = ladeTeile(), g = U.get('granitLesen'), eml = `From: a@example.ch\r\nSubject: x\r\nContent-Type: multipart/alternative; boundary="b1"\r\n\r\n--b1\r\nContent-Type: text/plain\r\n\r\nleer\r\n--b1\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(HTML).toString('base64').replace(/(.{76})/g, '$1\r\n')}\r\n--b1--\r\n`;
  gleich(kurz(g(TEXT)), SOLL, 'Text'); gleich(kurz(g(HTML)), SOLL, 'HTML'); gleich(kurz(g(TEXT.replace(/\t/g, '\n'))), SOLL, 'einzelne Zeilen');
  gleich(kurz(g(U.get('mailText')(new Uint8Array(Buffer.from(eml)), 'x.eml'))), SOLL, 'eml');
});
pruefe('Fehlende Position und falsche Summe werden gemeldet, fremde Mail wird abgelehnt', () => {
  const g = ladeTeile().get('granitLesen');
  wahr(g(TEXT.replace('Fr.1.599,72', 'Fr.1.700,00')).hinw.some(h => /Gesamtwarenwert/.test(h)));
  wahr(g(TEXT.replace('Fr.20,00', 'Fr.21,00')).hinw.some(h => /Menge × Preis/.test(h)));
  gleich(g('Guten Tag, Auftragsnummer: 12345678'), null);
});

pruefe('Gewählte Datei (File-Objekt) wird übernommen', async () => {
  const U = ladeTeile(); U.ctx.F = new File([TEXT], 'mail.txt'); await U.run('einlesen([F])');
  gleich(U.run('Store.all("bestellungen").map(b => b.nr)'), ['900000001']);
});

pruefe('Link zum GRANIT-Shop: Leerzeichen und / werden zu -, andere Lieferanten ohne Link', () => {
  const l = (lieferant, art) => ladeTeile().get('artLink')({ lieferant }, { art }), S = 'https://www.granit-parts.com/e/product/';
  gleich(l('Granit', '170334/V6243'), S + '170334-V6243?locale=de'); gleich(l('Granit', '8107.50-20/V3'), S + '8107.50-20-V3?locale=de');
  gleich(l('Granit', '4857991 06X020 8V'), S + '4857991-06X020-8V?locale=de'); gleich([l('Kramp', '123'), l('Granit', '')], ['', '']);
});

gruppe('IM-Teile · Abrechnung');
pruefe('Mail nur einmal übernehmen; Versand nach Warenwert, Zuschlag beim Artikel, Gutschrift abgezogen', () => {
  const U = ladeTeile(); U.ctx.T = TEXT;
  wahr(U.run('!!mailUebernehmen(T).neu')); wahr(U.run('!!mailUebernehmen(T).doppelt')); gleich(U.run('Store.all("bestellungen").length'), 1);
  U.run(`{ const b = Store.all('bestellungen')[0]; b.pos[0].ja = b.pos[1].ja = true; b.pos[0].zus = 3; }`);
  // Waren 50.00; 50/1599.72 × 19.90 = 0.62; Zuschlag 3.00 → 53.62
  const a = U.run('anteil(Store.all("bestellungen")[0])'); gleich([a.waren, a.versand, a.zus, a.total], [50, 0.62, 3, 53.62]);
  U.run(`Store.put('posten', { id: 'g', datum: '2026-03-06', text: 'Arbeit', menge: 1.5, einh: 'h', preis: 80, betrag: -120, abr: null })`);
  gleich(U.run('abrBauen({ datum: "2026-03-31" }).total'), -66.38);
});
pruefe('Alles angehakt = ganze Versandkosten; Versand 0.00 bleibt 0.00', () => {
  const U = ladeTeile(); U.ctx.T = TEXT; U.run('mailUebernehmen(T); Store.all("bestellungen")[0].pos.forEach(p => { p.ja = true; });');
  gleich(U.run('anteil(Store.all("bestellungen")[0]).versand'), 19.9); U.run('Store.all("bestellungen")[0].versand = 0'); gleich(U.run('anteil(Store.all("bestellungen")[0]).total'), 1599.72);
});
pruefe('Abschliessen sperrt, Storno gibt frei, Nummer wird nicht nochmals vergeben, Abrechnung bleibt unverändert', () => {
  const U = ladeTeile(); U.ctx.T = TEXT;
  U.run(`mailUebernehmen(T); Store.all('bestellungen')[0].pos[1].ja = true; var A = abrSpeichern(abrBauen({ nr: naechsteNr('2026-03-31'), datum: '2026-03-31' }));`);
  gleich(U.run('[A.nr, A.best[0].zeilen.length, abrBest().length, offene().length]'), ['2026-01', 1, 0, 0]);
  const tot = U.run('A.total'); U.run('Store.all("bestellungen")[0].pos[1].netto = 99; abrStorno(A.id)');
  gleich(U.run('[Store.all("abrechnungen")[0].storno, Store.all("abrechnungen")[0].total, abrBest().length, naechsteNr("2026-04-01")]'), [true, tot, 1, '2026-02']);
});
pruefe('PDF: gültiger Aufbau, Verweistabelle stimmt, Umlaute vorhanden', () => {
  const U = ladeTeile(); U.ctx.T = TEXT; U.run('mailUebernehmen(T); Store.all("bestellungen")[0].pos.forEach(p => { p.ja = true; });');
  const s = Buffer.from(U.run('abrPdf(abrBauen({ nr: "2026-01", datum: "2026-03-31" }), null)')).toString('latin1');
  wahr(s.startsWith('%PDF-1.4') && s.trimEnd().endsWith('%%EOF'));
  const x = +s.match(/startxref\n(\d+)/)[1]; wahr(s.slice(x, x + 4) === 'xref');
  [...s.slice(x).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => wahr(s.slice(+m[1]).startsWith(`${i + 1} 0 obj`), 'Objekt ' + (i + 1)));
  wahr(s.includes(Buffer.from('Ölfilter Ø 80', 'latin1').toString('hex')));
});
