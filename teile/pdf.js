/* IM-Teile – PDF ohne Bibliothek: A4, Helvetica (in jedem PDF-Leser vorhanden), ein JPEG-Logo.
   PdfDok: text/linie/logo auf der aktuellen Seite, neueSeite(), blob(). Koordinaten in mm ab oben links.
   abrPdf(a, logo): baut aus einer Abrechnung (Schnappschuss, siehe app.js abrBauen) das fertige Dokument. */
'use strict';
// Zeichenbreiten (1/1000 Schriftgrösse) für die Zeichen 32–255 (Windows-1252)
const PDF_W = {
  n: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,0,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
  b: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,0,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]
};
const CP1252 = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159, '−': 150, '\u202f': 32, '\u2009': 32, '⌀': 216 };
const pdfBytes = s => [...String(s ?? '').normalize('NFC')].map(c => { const n = c.codePointAt(0); return CP1252[c] || (n >= 32 && n < 127) || (n >= 160 && n < 256) ? CP1252[c] || n : 63; });
const pdfBreite = (s, pt, fett) => pdfBytes(s).reduce((a, n) => a + PDF_W[fett ? 'b' : 'n'][n - 32], 0) * pt / 1000 / PDF_MM; // in mm
const PDF_MM = 72 / 25.4;
function pdfUmbruch(s, pt, fett, breite) { // Text in Zeilen teilen, überlange Wörter hart trennen
  const out = [];
  for (const absatz of String(s ?? '').split('\n')) {
    let z = '';
    for (let w of absatz.split(/\s+/)) {
      if (z && pdfBreite(z + ' ' + w, pt, fett) > breite) { out.push(z); z = ''; }
      while (pdfBreite(w, pt, fett) > breite) { let n = w.length - 1; while (n > 1 && pdfBreite(w.slice(0, n), pt, fett) > breite) n--; out.push(w.slice(0, n)); w = w.slice(n); }
      z = z ? z + ' ' + w : w;
    }
    out.push(z);
  }
  return out;
}
class PdfDok {
  constructor(titel) { this.titel = titel; this.seiten = []; this.bild = null; this.neueSeite(); }
  neueSeite() { this.s = []; this.seiten.push(this.s); }
  text(x, y, t, { pt = 9.5, fett = false, rechts = false, grau = 0 } = {}) {
    if (rechts) x -= pdfBreite(t, pt, fett);
    const hex = pdfBytes(t).map(n => n.toString(16).padStart(2, '0')).join('');
    this.s.push(`${grau} g BT /${fett ? 'F2' : 'F1'} ${pt} Tf ${(x * PDF_MM).toFixed(2)} ${((297 - y) * PDF_MM).toFixed(2)} Td <${hex}> Tj ET`);
  }
  linie(x1, y, x2, { pt = 0.5, grau = 0 } = {}) { this.s.push(`${grau} G ${pt} w ${(x1 * PDF_MM).toFixed(2)} ${((297 - y) * PDF_MM).toFixed(2)} m ${(x2 * PDF_MM).toFixed(2)} ${((297 - y) * PDF_MM).toFixed(2)} l S`); }
  flaeche(x, y, b, h, grau) { this.s.push(`${grau} g ${(x * PDF_MM).toFixed(2)} ${((297 - y - h) * PDF_MM).toFixed(2)} ${(b * PDF_MM).toFixed(2)} ${(h * PDF_MM).toFixed(2)} re f`); }
  logo(jpg, x, y, b) { // jpg: { daten: Uint8Array, w, h }
    this.bild = jpg; const h = b * jpg.h / jpg.w;
    this.s.push(`q ${(b * PDF_MM).toFixed(2)} 0 0 ${(h * PDF_MM).toFixed(2)} ${(x * PDF_MM).toFixed(2)} ${((297 - y - h) * PDF_MM).toFixed(2)} cm /Logo Do Q`);
    return h;
  }
  bytes() {
    const enc = new TextEncoder(), teile = [], ab = []; let pos = 0;
    const add = x => { const u = typeof x === 'string' ? enc.encode(x) : x; teile.push(u); pos += u.length; };
    const obj = (n, kopf, strom) => { ab[n] = pos; add(`${n} 0 obj\n${kopf}\n`); if (strom) { add('stream\n'); add(strom); add('\nendstream\n'); } add('endobj\n'); };
    const n0 = 7, N = this.seiten.length, tit = '<feff' + [...this.titel].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';
    add('%PDF-1.4\n%'); add(new Uint8Array([226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (de-CH) >>');
    obj(2, `<< /Type /Pages /Count ${N} /Kids [${this.seiten.map((_, i) => `${n0 + 2 * i} 0 R`).join(' ')}] >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    obj(5, `<< /Title ${tit} /Producer (IM-Teile) >>`);
    if (this.bild) obj(6, `<< /Type /XObject /Subtype /Image /Width ${this.bild.w} /Height ${this.bild.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${this.bild.daten.length} >>`, this.bild.daten);
    else obj(6, '<< >>');
    this.seiten.forEach((s, i) => {
      const inhalt = enc.encode(s.join('\n'));
      obj(n0 + 2 * i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${this.bild ? ' /XObject << /Logo 6 0 R >>' : ''} >> /Contents ${n0 + 2 * i + 1} 0 R >>`);
      obj(n0 + 2 * i + 1, `<< /Length ${inhalt.length} >>`, inhalt);
    });
    const xref = pos, ges = n0 + 2 * N;
    add(`xref\n0 ${ges}\n0000000000 65535 f \n${Array.from({ length: ges - 1 }, (_, i) => String(ab[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}`);
    add(`trailer\n<< /Size ${ges} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(pos); let o = 0; teile.forEach(u => { out.set(u, o); o += u.length; });
    return out;
  }
}
function jpgMasse(u) { // Breite/Höhe aus dem JPEG-Kopf
  for (let i = 2; i + 9 < u.length;) {
    if (u[i] !== 0xff) { i++; continue; }
    const m = u[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { daten: u, h: u[i + 5] << 8 | u[i + 6], w: u[i + 7] << 8 | u[i + 8] };
    i += 2 + (u[i + 2] << 8 | u[i + 3]);
  }
  return null;
}

/* ---------- Abrechnung als PDF ---------- */
function abrPdf(a, logo) {
  const L = 18, R = 192, UNTEN = 277, d = new PdfDok(`Abrechnung Teile ${a.nr || 'Entwurf'}`);
  const X = { art: 92, menge: 140, preis: 165 }; // Spalten: Artikel | Art.-Nr. | Menge (rechts) | Preis (rechts) | Betrag (rechts)
  let y = 12;
  if (logo) y += d.logo(logo, L, y, R - L);
  y += 9;
  String(a.empf || '').split('\n').filter(z => z.trim()).forEach(z => { d.text(L + 95, y, z, { pt: 11 }); y += 5; });
  y = Math.max(y + 8, 82);
  d.text(L, y, 'Abrechnung Teile' + (a.nr ? ' ' + a.nr : ''), { pt: 16, fett: true });
  d.text(R, y, fmtDate(a.datum), { pt: 11, rechts: true }); y += 5.5;
  if (a.storno) { d.text(L, y + 1, 'STORNIERT', { pt: 12, fett: true }); y += 6; }
  if (!a.nr) { d.text(L, y, 'Entwurf – noch nicht abgeschlossen', { grau: 0.4 }); y += 5; }
  if (a.bem) pdfUmbruch(a.bem, 10, false, R - L).forEach(z => { d.text(L, y + 1, z, { pt: 10 }); y += 4.6; });
  y += 4;
  const platz = h => { if (y + h > UNTEN) { d.neueSeite(); y = 20; return true; } return false; };
  const kopf = () => { const o = { pt: 8, grau: 0.35 }; d.text(L, y, 'Artikel', o); d.text(X.art, y, 'Art.-Nr.', o); d.text(X.menge, y, 'Menge', { ...o, rechts: true }); d.text(X.preis, y, 'Preis netto', { ...o, rechts: true }); d.text(R, y, 'Betrag CHF', { ...o, rechts: true }); y += 1.5; d.linie(L, y, R, { pt: 0.6 }); y += 4; };
  const summe = (t, n, fett) => { platz(5); d.text(L, y, t, { fett }); d.text(R, y, chf(n), { rechts: true, fett }); y += 4.6; };
  for (const b of a.best) {
    platz(26);
    d.text(L, y, b.titel, { pt: 11, fett: true }); y += 5; kopf();
    for (const z of b.zeilen) {
      const n = pdfUmbruch(z.name, 9.5, false, X.art - L - 3), nr = pdfUmbruch(z.art, 9.5, false, 36), h = Math.max(n.length, nr.length);
      if (platz(h * 4.2 + 1)) kopf();
      n.forEach((t, i) => d.text(L, y + i * 4.2, t)); nr.forEach((t, i) => d.text(X.art, y + i * 4.2, t));
      d.text(X.menge, y, fmtNum(z.menge), { rechts: true }); d.text(X.preis, y, chf(z.netto), { rechts: true }); d.text(R, y, chf(z.summe), { rechts: true });
      y += (h - 1) * 4.2 + 1.5; d.linie(L, y, R, { pt: 0.25, grau: 0.8 }); y += 3.7;
    }
    if (b.zus) summe('Zuschläge / Abgaben', b.zus);
    if (b.versand) summe(b.anteil < 0.99995 ? `Versandkosten, Anteil ${(b.anteil * 100).toFixed(1)} % von ${chf(b.versandGanz)}` : 'Versandkosten', b.versand);
    summe('Zwischentotal', b.total, true); y += 5;
  }
  if (a.posten.length) {
    platz(22); d.text(L, y, 'Arbeiten und Verrechnungen', { pt: 11, fett: true }); y += 2; d.linie(L, y, R, { pt: 0.6 }); y += 4.5;
    for (const p of a.posten) {
      const t = pdfUmbruch(`${p.datum ? fmtDate(p.datum) + '  ' : ''}${p.text}${p.menge != null ? `, ${fmtNum(p.menge)} ${p.einh || ''} à ${chf(p.preis)}` : ''}`, 9.5, false, R - L - 30);
      platz(t.length * 4.2 + 1);
      t.forEach((z, i) => d.text(L, y + i * 4.2, z)); d.text(R, y, chf(p.betrag), { rechts: true });
      y += (t.length - 1) * 4.2 + 1.5; d.linie(L, y, R, { pt: 0.25, grau: 0.8 }); y += 3.7;
    }
    summe('Zwischentotal', r2(a.posten.reduce((s, p) => s + p.betrag, 0)), true); y += 5;
  }
  platz(20); d.flaeche(L, y - 1, R - L, 9, 0.92);
  d.text(L + 2, y + 5, a.total < 0 ? 'Guthaben' : 'Total', { pt: 12, fett: true });
  d.text(R - 2, y + 5, 'CHF ' + chf(Math.abs(a.total)), { pt: 12, fett: true, rechts: true }); y += 13;
  d.text(L, y, 'Alle Beträge in CHF, ohne MWST.', { pt: 8.5, grau: 0.35 });
  const n = d.seiten.length;
  if (n > 1) d.seiten.forEach((s, i) => { d.s = s; d.text(R, 288, `Seite ${i + 1} von ${n}`, { pt: 8, grau: 0.4, rechts: true }); });
  return d.bytes();
}
