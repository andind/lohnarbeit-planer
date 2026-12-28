/* IM-Rindermast – Schlachtliste: Tiere der Schlachtgruppen zum Markieren drucken, als PDF oder Excel speichern, teilen.
   PdfDok und Zeichenbreiten sind eine Kopie aus ../teile/pdf.js (Programme bleiben eigenständig): A4, Helvetica, Masse in mm ab oben links. */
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
class PdfDok {
  constructor(titel) { this.titel = titel; this.seiten = []; this.neueSeite(); }
  neueSeite() { this.s = []; this.seiten.push(this.s); }
  text(x, y, t, { pt = 9.5, fett = false, rechts = false, grau = 0 } = {}) {
    if (rechts) x -= pdfBreite(t, pt, fett);
    const hex = pdfBytes(t).map(n => n.toString(16).padStart(2, '0')).join('');
    this.s.push(`${grau} g BT /${fett ? 'F2' : 'F1'} ${pt} Tf ${(x * PDF_MM).toFixed(2)} ${((297 - y) * PDF_MM).toFixed(2)} Td <${hex}> Tj ET`);
  }
  linie(x1, y, x2, { pt = 0.5, grau = 0 } = {}) { this.s.push(`${grau} G ${pt} w ${(x1 * PDF_MM).toFixed(2)} ${((297 - y) * PDF_MM).toFixed(2)} m ${(x2 * PDF_MM).toFixed(2)} ${((297 - y) * PDF_MM).toFixed(2)} l S`); }
  flaeche(x, y, b, h, grau) { this.s.push(`${grau} g ${(x * PDF_MM).toFixed(2)} ${((297 - y - h) * PDF_MM).toFixed(2)} ${(b * PDF_MM).toFixed(2)} ${(h * PDF_MM).toFixed(2)} re f`); }
  bytes() {
    const enc = new TextEncoder(), teile = [], ab = []; let pos = 0;
    const add = x => { const u = typeof x === 'string' ? enc.encode(x) : x; teile.push(u); pos += u.length; };
    const obj = (n, kopf, strom) => { ab[n] = pos; add(`${n} 0 obj\n${kopf}\n`); if (strom) { add('stream\n'); add(strom); add('\nendstream\n'); } add('endobj\n'); };
    const n0 = 6, N = this.seiten.length, tit = '<feff' + [...this.titel].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';
    add('%PDF-1.4\n%'); add(new Uint8Array([226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (de-CH) >>');
    obj(2, `<< /Type /Pages /Count ${N} /Kids [${this.seiten.map((_, i) => `${n0 + 2 * i} 0 R`).join(' ')}] >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    obj(5, `<< /Title ${tit} /Producer (IM-Rindermast) >>`);
    this.seiten.forEach((s, i) => {
      const inhalt = enc.encode(s.join('\n'));
      obj(n0 + 2 * i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>>> /Contents ${n0 + 2 * i + 1} 0 R >>`);
      obj(n0 + 2 * i + 1, `<< /Length ${inhalt.length} >>`, inhalt);
    });
    const xref = pos, ges = n0 + 2 * N;
    add(`xref\n0 ${ges}\n0000000000 65535 f \n${Array.from({ length: ges - 1 }, (_, i) => String(ab[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}`);
    add(`trailer\n<< /Size ${ges} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(pos); let o = 0; teile.forEach(u => { out.set(u, o); o += u.length; });
    return out;
  }
}

/* ---------- Inhalt der Liste ---------- */
const grName = n => n ? 'Gruppe ' + n : 'Ohne Gruppennummer';
function zaehlen(T) { // [Gruppennummer, Anzahl], nach Nummer, ohne Nummer am Schluss
  const M = new Map(); T.forEach(t => M.set(t.gruppe, (M.get(t.gruppe) || 0) + 1));
  return [...M].sort(([a], [b]) => !a - !b || a.localeCompare(b, 'de', { numeric: true }));
}
function listeDaten(P, ids, sort) { // je Schlachtgruppe die Tiere im Stall, nach Gruppennummer unterteilt oder in der eigenen Reihenfolge; ohne Preise
  return P.G.filter(g => ids.includes(g.id)).map(g => {
    const T = g.T.filter(t => t.status === 'stall'), Z = zaehlen(T); let nr = 0;
    const zeile = t => { const p = prognose(t, schlachtTag(g.kw), P.M, P.c); return { nr: ++nr, kurz: t.kurz, om: t.om, rasse: t.rasse, gruppe: t.gruppe, kg: t.l ? (t.l.sch ? 'ca. ' : '') + fmtN(t.l.kg) : '', sg: p ? (p.unsicher ? 'ca. ' : '') + fmtN(p.sg) : '' }; };
    return { kw: g.kw, titel: 'Schlachtgruppe ' + kwText(g.kw), info: `${kwSpanne(g.kw)} · ${gStatus(g) === GSTATUS.fehlt ? 'Status fehlt' : gStatus(g)[0]} · ${T.length} ${T.length === 1 ? 'Tier' : 'Tiere'}`, bem: g.bem || '', zahl: Z.map(([n, x]) => `${grName(n)}: ${x}`).join(' · '),
      teile: sort === 'eigen' ? [{ titel: '', Z: T.map(zeile) }] : Z.map(([n, x]) => ({ titel: `${grName(n)} (${x} ${x === 1 ? 'Tier' : 'Tiere'})`, Z: T.filter(t => t.gruppe === n).map(zeile) })) };
  });
}
const listeName = L => `Schlachtliste_${L.map(g => kwText(g.kw).replace(' ', '')).join('_')}_${todayIso()}`;
const listeHtml = L => L.map(g => `<section class="sliste"><h2>${esc(g.titel)}</h2><p>${esc(g.info)}</p>${g.bem ? `<p>${esc(g.bem)}</p>` : ''}${g.zahl ? `<p>${esc(g.zahl)}</p>` : ''}<table><thead><tr><th></th><th class="n">Nr.</th><th>Tier</th><th>Ohrmarke</th><th>Rasse</th><th class="c">Gr.</th><th class="n">Gewogen kg</th><th class="n">SG etwa kg</th></tr></thead>${g.teile.map(t => `<tbody>${t.titel ? `<tr class="gt"><td colspan="8">${esc(t.titel)}</td></tr>` : ''}${t.Z.map(z => `<tr><td><i class="kasten"></i></td><td class="n">${z.nr}</td><td><b>${esc(z.kurz)}</b></td><td class="om">${esc(z.om)}</td><td>${esc(z.rasse)}</td><td class="c">${esc(z.gruppe)}</td><td class="n">${z.kg}</td><td class="n">${z.sg}</td></tr>`).join('')}</tbody>`).join('')}</table></section>`).join('');
const listeBlatt = L => ({ name: 'Schlachtliste', rows: [['Geplante KW', 'Woche', 'Nr.', 'Tier', 'Ohrmarke', 'Rasse', 'Gruppe', 'Gewogen kg', 'Schlachtgewicht etwa kg', 'Bemerkung'], ...L.flatMap(g => g.teile.flatMap(t => t.Z.map(z => [kwText(g.kw), kwSpanne(g.kw), z.nr, z.kurz, z.om, z.rasse, z.gruppe, num(z.kg.replace('ca. ', '')), num(z.sg.replace('ca. ', '')), g.bem])))] });
function listePdf(L) { // jede Schlachtgruppe beginnt auf einer neuen Seite
  const d = new PdfDok('Schlachtliste ' + L.map(g => kwText(g.kw)).join(', ')), H = 9, UNTEN = 280; let y = 0;
  const kopf = () => { d.text(27, y, 'Nr.', { pt: 9, fett: true, rechts: true }); [[31, 'Tier'], [50, 'Ohrmarke'], [92, 'Rasse'], [128, 'Gr.']].forEach(([x, t]) => d.text(x, y, t, { pt: 9, fett: true })); d.text(163, y, 'Gewogen kg', { pt: 9, fett: true, rechts: true }); d.text(195, y, 'SG etwa kg', { pt: 9, fett: true, rechts: true }); d.linie(15, y + 1.8, 195, { pt: 1 }); y += 2; };
  L.forEach((g, i) => {
    if (i) d.neueSeite(); y = 20; d.text(15, y, g.titel, { pt: 17, fett: true });
    [g.info, g.bem, g.zahl].filter(Boolean).forEach(t => { y += 6; d.text(15, y, t, { pt: 10.5 }); }); y += 10; kopf();
    g.teile.forEach(t => {
      if (y + (t.titel ? 2 : 1) * H > UNTEN) { d.neueSeite(); y = 20; kopf(); }
      if (t.titel) { d.flaeche(15, y, 180, 7, 0.9); d.text(17, y + 4.9, t.titel, { pt: 10.5, fett: true }); y += 7; }
      t.Z.forEach(z => {
        if (y + H > UNTEN) { d.neueSeite(); y = 20; kopf(); }
        const b = y + 6.2, k = y + 2.2; d.linie(16, k, 20.5); d.linie(16, k + 4.5, 20.5); d.flaeche(16, k, 0.2, 4.5, 0); d.flaeche(20.3, k, 0.2, 4.5, 0); // Kästchen zum Abhaken
        d.text(27, b, String(z.nr), { rechts: true }); d.text(31, b, z.kurz, { pt: 13, fett: true }); d.text(50, b, z.om, { pt: 10.5 }); d.text(92, b, z.rasse, { pt: 10.5 }); d.text(129, b, z.gruppe, { pt: 10.5 }); d.text(163, b, z.kg, { pt: 10.5, rechts: true }); d.text(195, b, z.sg, { pt: 10.5, rechts: true });
        d.linie(15, y + H, 195, { pt: 0.3, grau: 0.7 }); y += H;
      });
    });
  });
  d.seiten.forEach((s, i) => { d.s = s; d.text(15, 288, `IM-Rindermast, Stand ${fmtDate(todayIso())}`, { pt: 8, grau: 0.4 }); d.text(195, 288, `Seite ${i + 1} von ${d.seiten.length}`, { pt: 8, grau: 0.4, rechts: true }); });
  return d.bytes();
}

/* ---------- Fenster und Ausgabe ---------- */
let LISTE = []; // Inhalt des offenen Fensters
function listeDlg(id) {
  const P = plan(), G = planOffen(P).filter(g => g.T.some(t => t.status === 'stall')); if (!G.length) return;
  const datei = new File(['x'], 'x.pdf', { type: 'application/pdf' }), teilbar = !!navigator.canShare?.({ files: [datei] }), knopf = (a, t, k = '') => `<button type="button" class="btn ${k}" data-act="${a}">${t}</button>`;
  openDlg('Schlachtliste', `<div class="chips" id="lGr">${G.map(g => `<label><input type="checkbox" value="${esc(g.id)}" ${g.id === id ? 'checked' : ''}><span>${kwText(g.kw)} (${g.T.filter(t => t.status === 'stall').length})</span></label>`).join('')}</div>
    <label class="fld" style="margin-top:12px"><span>Reihenfolge</span><select class="input" id="lSort"><option value="gruppe">Nach Gruppennummer</option><option value="eigen">Eigene Reihenfolge</option></select></label><div class="tw" id="lBild"></div>`,
    `${knopf('listeXlsx', 'Excel')}${knopf('listePdf', 'PDF')}<span class="spacer"></span>${teilbar ? knopf('listeTeilen', 'Teilen') : ''}${knopf('listeDruck', 'Drucken', 'primary')}`, { wide: true, onSubmit: () => false });
  $('#lSort').value = App.f.lSort || 'gruppe';
  const zeigen = () => { App.f.lSort = $('#lSort').value; App.saveUi(); LISTE = listeDaten(P, $$('#lGr input:checked').map(x => x.value), App.f.lSort); $('#lBild').innerHTML = listeHtml(LISTE) || '<p class="empty">Oben eine Gruppe wählen.</p>'; $$('#dlgForm .df .btn').forEach(b => { b.disabled = !LISTE.length; }); };
  $('#lGr').onchange = $('#lSort').onchange = zeigen; zeigen();
}
async function listeAus(art) {
  if (!LISTE.length) return; const name = listeName(LISTE);
  if (art === 'xlsx') { download(name + '.xlsx', xlsxBlob([listeBlatt(LISTE)])); return; }
  if (art === 'druck') { listeDrucken(listeHtml(LISTE)); return; }
  const blob = new Blob([listePdf(LISTE)], { type: 'application/pdf' }); if (art === 'pdf') { download(name + '.pdf', blob); return; }
  try { await navigator.share({ files: [new File([blob], name + '.pdf', { type: 'application/pdf' })], title: LISTE.map(g => g.titel).join(', ') }); } catch (e) { if (e.name !== 'AbortError') toast('Teilen nicht möglich, bitte «PDF» wählen und die Datei senden'); }
}
function listeDrucken(html) { // wie IM-Vermietung: nur #printArea drucken
  $('#printArea').innerHTML = html; document.body.classList.add('printing');
  const fertig = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', fertig); }; window.addEventListener('afterprint', fertig);
  setTimeout(() => { window.print(); setTimeout(fertig, 1000); }, 50);
}

/* ---------- Gruppennummer nach dem Wägen ändern ---------- */
function setzeGruppe(oms, nr) { // gilt bis zur nächsten Wägung; leer oder gleich wie gewogen = Änderung aufheben
  const M = new Map(Store.tiere().map(t => [t.om, t])), R = [];
  oms.forEach(om => { const t = M.get(om); if (!t) return; const n = grpFeld(t, nr), h = t.hand || { id: om, bem: '' }; if ((h.grp || '') !== n.grp || (n.grp && h.grpAb !== n.grpAb)) R.push({ ...h, ...n }); });
  if (R.length) Store.putMany('tiere', R, { silent: true });
}
const grpFeld = (t, nr) => { const n = String(nr ?? '').trim(); return n && n !== t.grpW ? { grp: n, grpAb: t.grpD } : { grp: '', grpAb: '' }; };
function nummerDlg(oms) {
  const P = plan(), T = oms.map(om => P.T.find(t => t.om === om)).filter(Boolean); if (!T.length) return;
  const N = zaehlen(P.T.filter(t => t.status === 'stall' && t.gruppe)).map(x => x[0]), jetzt = T.every(t => t.gruppe === T[0].gruppe) ? T[0].gruppe : null, eine = T.length === 1;
  openDlg(eine ? `Gruppe von Tier ${T[0].kurz}` : `Gruppe von ${T.length} Tieren`, `<p>${eine ? `Bei der letzten Wägung: ${esc(T[0].grpW || 'keine Nummer')}` : T.map(t => `${esc(t.kurz)} (${esc(t.gruppe || 'ohne')})`).join(', ')}</p>
    <div class="chips">${N.map(n => `<label><input type="radio" name="nr" value="${esc(n)}" ${n === jetzt ? 'checked' : ''}><span>Gruppe ${esc(n)}</span></label>`).join('')}<label><input type="radio" name="nr" value=""><span>Wie gewogen</span></label></div>
    <label class="fld" style="margin-top:12px"><span>Oder andere Nummer</span><input class="input" name="neu" maxlength="6" autocomplete="off"></label><p class="muted">Gilt, bis eine neuere Wägung eingelesen ist. Der Wägerapport bleibt unverändert.</p>`,
    '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Speichern</button>', { onSubmit: async fd => {
      const neu = (fd.get('neu') || '').trim(); if (!neu && !fd.has('nr')) { await meldung('Bitte eine Gruppe wählen.'); return false; }
      WAHL.clear(); setzeGruppe(oms, neu || fd.get('nr'));
    } });
}
