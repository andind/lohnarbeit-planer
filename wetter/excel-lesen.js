/* IM-Wetter – Tageswerte aus der früheren Excel-Mappe übernehmen (ohne Bibliothek)
   Liest .xlsx/.xlsm (ZIP, entpackt mit DecompressionStream). Gesucht wird das Blatt mit der Meteoplug-Kopfzeile
   (Date, TempØ, TempMax …): «Rohdaten» (neue Auswertung) oder «Daten» (alte Mappe), sonst jedes Blatt mit dieser Kopfzeile.
   Zusätzlich die Korrekturliste der neuen Auswertung (Blatt «Korrekturen», Tabelle mit Datum + Messgrössen + Bemerkung). */
'use strict';

function zipVerzeichnis(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Keine Excel-Datei (ZIP-Verzeichnis fehlt)');
  const n = dv.getUint16(e + 10, true), M = new Map(); let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const meth = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    M.set(new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)), { meth, cs, off });
    p += 46 + nl + xl + cl;
  }
  return M;
}
async function zipText(u8, M, name) {
  const z = M.get(name); if (!z) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), a = z.off + 30 + dv.getUint16(z.off + 26, true) + dv.getUint16(z.off + 28, true), roh = u8.subarray(a, a + z.cs);
  if (z.meth === 0) return new TextDecoder().decode(roh);
  if (z.meth !== 8) throw new Error('Unbekannte Kompression in ' + name);
  const s = new Blob([roh]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(new Uint8Array(await new Response(s).arrayBuffer()));
}
const xmlText = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const spalteNr = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
// Zeilen eines Blatts als Arrays (Zahlen bleiben Zahlen, Texte Texte)
function blattZeilen(xml, ss) {
  const Z = [];
  for (const m of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = [];
    for (const c of (m[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = c[1], ref = (/\br="([A-Z]+\d+)"/.exec(a) || [])[1], t = (/\bt="(\w+)"/.exec(a) || [])[1], inh = c[2] || '';
      const v = (/<v>([\s\S]*?)<\/v>/.exec(inh) || [])[1];
      let x = null;
      if (t === 's') x = v != null ? ss[+v] : null;
      else if (t === 'inlineStr') x = xmlText([...inh.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(y => y[1]).join(''));
      else if (t === 'str' || t === 'e') x = v != null ? xmlText(v) : null;
      else if (v != null && v !== '') x = +v;
      r[ref ? spalteNr(ref) : r.length] = x;
    }
    Z.push(r);
  }
  return Z;
}
const kopfNorm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9äöüø%]/g, '');
// aus Zeilen mit Meteoplug-Kopfzeile: { tage: { tag: [14] } }
function rohdatenAusZeilen(Z) {
  const hi = Z.findIndex(r => r && r.some(x => kopfNorm(x) === 'tempmax')); if (hi < 0) return null;
  const K = Z[hi].map(kopfNorm), dCol = K.findIndex(k => k === 'date' || k === 'datum'), cols = FELDER.map(f => K.indexOf(kopfNorm(f.mp)));
  if (dCol < 0) return null;
  const tage = {};
  for (const r of Z.slice(hi + 1)) {
    const d = r && r[dCol]; let t = null;
    if (typeof d === 'number' && d > 30000 && d < 80000) t = excelDatum(Math.floor(d));
    else if (typeof d === 'string') { const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(d.trim()) || null, i = /^(\d{4})-(\d{2})-(\d{2})/.exec(d.trim()); t = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : i ? i[0] : null; }
    if (!t) continue;
    const w = cols.map(c => c >= 0 && typeof r[c] === 'number' && isFinite(r[c]) ? Math.round(r[c] * 1000) / 1000 : null);
    if (w.some(x => x != null)) tage[t] = w;
  }
  return tage;
}
// Korrekturliste der neuen Auswertung: Kopfzeile «Datum» + Anzeigenamen der Messgrössen (+ Bemerkung)
function korrekturenAusZeilen(Z) {
  const hi = Z.findIndex(r => r && kopfNorm(r[0]) === 'datum' && r.some(x => x === FELDER[0].n)); if (hi < 0) return [];
  const K = Z[hi], cols = FELDER.map(f => K.indexOf(f.n)), bem = K.indexOf('Bemerkung'), L = [];
  for (const r of Z.slice(hi + 1)) {
    if (!r || typeof r[0] !== 'number') continue;
    const w = {}; FELDER.forEach((f, i) => { const v = cols[i] >= 0 ? r[cols[i]] : null; if (typeof v === 'number') w[f.k] = v; else if (v === '-') w[f.k] = '-'; });
    if (Object.keys(w).length) L.push({ id: excelDatum(Math.floor(r[0])), w, bem: bem >= 0 && r[bem] ? String(r[bem]) : '' });
  }
  return L;
}
async function excelLesen(buf) {
  const u8 = new Uint8Array(buf), M = zipVerzeichnis(u8);
  const ssXml = await zipText(u8, M, 'xl/sharedStrings.xml'), ss = ssXml ? [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlText([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(y => y[1]).join(''))) : [];
  const wb = await zipText(u8, M, 'xl/workbook.xml'), rels = await zipText(u8, M, 'xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('Keine Excel-Arbeitsmappe');
  const ziel = Object.fromEntries([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => [(/Id="([^"]+)"/.exec(m[0]) || [])[1], (/Target="([^"]+)"/.exec(m[0]) || [])[1]]));
  const blaetter = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => ({ name: xmlText((/name="([^"]*)"/.exec(m[0]) || [])[1] || ''), pfad: 'xl/' + String(ziel[(/r:id="([^"]+)"/.exec(m[0]) || [])[1]] || '').replace(/^\/?xl\//, '') }));
  const reihe = [...blaetter.filter(b => b.name === 'Rohdaten'), ...blaetter.filter(b => b.name === 'Daten'), ...blaetter.filter(b => !['Rohdaten', 'Daten'].includes(b.name))];
  let tage = null, blatt = '';
  for (const b of reihe) {
    if (['Korrekturen', 'Tageswerte', 'Übersicht', 'Monate', 'Jahre', 'Einstellungen', 'Anleitung'].includes(b.name)) continue;
    const x = await zipText(u8, M, b.pfad); if (!x || !x.includes('<row')) continue;
    const t = rohdatenAusZeilen(blattZeilen(x, ss)); if (t && Object.keys(t).length) { tage = t; blatt = b.name; break; }
  }
  const kb = blaetter.find(b => b.name === 'Korrekturen'), kx = kb ? await zipText(u8, M, kb.pfad) : null;
  return { tage: tage || {}, blatt, korrekturen: kx ? korrekturenAusZeilen(blattZeilen(kx, ss)) : [] };
}
