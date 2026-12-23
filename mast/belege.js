/* IM-Rindermast – Belege erkennen: Rechnung/Abrechnung der Anicom, Produzentenabrechnung des Schlachthofs (Beilage, gescannt),
   Wägeauswertung und Schlachtprognose der Granovit. belegLesen(seiten) → Beleg oder null (nicht gebraucht/unbekannt).
   belegeOrdnen(L)  → { belege, waegungen, hinw } fertige Datensätze für den Speicher. */
'use strict';
const OM = /\b(\d{3}\.\d{4}\.\d{4}\.\d)\b/;
const zahl = s => { const t = String(s ?? '').replace(/[,'’]/g, ''); return /^-?\d+(\.\d+)?-?$/.test(t) ? (t.endsWith('-') ? -parseFloat(t) : +t) : null; };
const iso = s => { const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/); return m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const MONATE = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const isoLang = s => { const m = String(s).normalize('NFC').match(/(\d{1,2})\. ([A-Za-zä]+) (\d{4})/), k = m ? MONATE.indexOf(m[2].toLowerCase()) : -1; return k < 0 ? '' : `${m[3]}-${String(k + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; };
const tagPlus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const tageZw = (a, b) => a && b ? Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5) : null;
const montag = d => tagPlus(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const rp = n => Math.round((n + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100;

function belegLesen(seiten) {
  const Z = seiten.flat(), T = Z.map(z => z.t).join('\n');
  if (/^Abrechnungs-Nr\.?: *\d+/m.test(T) || /^Rechnungs-Nr\.?: *\d+/m.test(T)) return /^Anz\. Bezeichnung/m.test(T) ? anicomLesen(Z, T) : null; // Einzahlungsschein ohne Positionen übergehen
  if (/Produzentenabrechnung/.test(T) && /Schlachtdatum/.test(T)) return schlachthofLesen(Z, T);
  if (/^Schlachtprognose$/m.test(T)) return prognoseLesen(seiten, T);
  if (/^Wägeauswertung einfach$/m.test(T.normalize('NFC'))) return wiegenLesen(Z, T.normalize('NFC'));
  return null;
}

/* ---------- Anicom: Rechnung = Zukauf, Abrechnung = Schlachtung (oder Rückvergütung eines Zukauftiers) ---------- */
function anicomLesen(Z, T) {
  const abr = /^Abrechnungs-Nr/m.test(T), b = { typ: 'anicom', art: abr ? 'schlacht' : 'kauf', nr: T.match(/echnungs-Nr\.?: *(\d+)/)[1], datum: iso((T.match(/^[^\n:]+, (\d\d\.\d\d\.\d{4})$/m) || [])[1]), lief: iso((T.match(/^Lieferung vom: *(\S+)/m) || [])[1]), ort: '', tiere: [], posten: [], total: null, hinw: [] };
  let an = false, letzt = null, kontrolle = null, liefZ = false;
  for (const { t } of Z) {
    if (/^Anz\. Bezeichnung/.test(t)) { an = true; continue; }
    if (!an) { if (/^Lieferung vom:/.test(t)) liefZ = true; else if (liefZ && !b.ort) b.ort = t.replace(/,? *\d{4} .*$/, ''); continue; }
    const tot = t.match(/^Total .*?([-\d,'’.]+)$/); if (tot) { b.total = zahl(tot[1]); break; }
    const satz = (t.match(/ ([\d.]+)%$/) || [])[1], o = t.match(OM), roh = t.replace(/ [\d.]+%$/, '');
    if (o && satz) {
      const [v, n] = roh.split(o[1]), N = n.trim().split(' ').map(zahl), m = v.trim().match(/^(-?\d+) (.*?)(?: (\+?[A-Z]+ ?\d\S*))?$/);
      letzt = { om: o[1], bez: m ? m[2].trim() : v.trim(), betrag: N[N.length - 1], preis: N[N.length - 2], mwst: +satz };
      if (!m || N.includes(null) || N.length < 4) b.hinw.push(`Zeile nicht sicher gelesen: ${t}`);
      if (m?.[3]) { letzt.tax = m[3].replace(' ', ''); letzt.kg = N[0]; } else { letzt.kg = N[N.length - 5] ?? N[0]; if (N.length >= 6 && N[0]) letzt.brutto = N[0]; }
      if (letzt.kg > 1 && Math.abs(letzt.kg * letzt.preis - letzt.betrag) > 0.06 * letzt.preis + 0.006 * letzt.kg + 0.05) b.hinw.push(`${o[1]}: ${letzt.kg} kg × ${letzt.preis.toFixed(2)} = ${rp(letzt.kg * letzt.preis).toFixed(2)}, verrechnet sind ${letzt.betrag.toFixed(2)}`);
      b.tiere.push(letzt); continue;
    }
    if (/^garantie/i.test(t) && letzt) { letzt.garantie = true; continue; }
    const w = roh.split(' '), k = w.findIndex((x, i) => i && w.slice(i).every(y => zahl(y) != null)), anz = zahl(w[0]);
    if (!satz && anz != null && k === 1) { kontrolle = { n: anz, b: zahl(w[w.length - 1]) }; continue; } // Zwischentotal
    if (!satz || k < 1) continue;
    const betrag = zahl(w[w.length - 1]);
    if (anz == null && letzt && /prämie|zuschlag/i.test(roh)) { letzt.praemie = rp((letzt.praemie || 0) + betrag); letzt.pText = w.slice(0, k).join(' '); continue; }
    b.posten.push({ n: anz ?? 1, t: w.slice(anz == null ? 0 : 1, k).join(' '), ansatz: zahl(w[w.length - 2]), betrag, mwst: +satz });
  }
  if (abr && b.tiere.length && b.tiere.every(x => !x.tax)) { b.art = 'gutschrift'; b.ort = ''; }
  if (!abr) b.ort = '';
  const st = rp(b.tiere.reduce((s, x) => s + x.betrag + (x.praemie || 0), 0)), sp = b.posten.reduce((s, x) => s + x.betrag, 0);
  if (!b.tiere.length) b.hinw.push('Keine Tiere erkannt');
  if (kontrolle && (kontrolle.n !== b.tiere.length || Math.abs(kontrolle.b - st) > 0.004)) b.hinw.push(`Zwischentotal laut Beleg ${kontrolle.n} Tiere / ${kontrolle.b.toFixed(2)}, gelesen ${b.tiere.length} / ${st.toFixed(2)}`);
  if (b.total == null) b.hinw.push('Total nicht gefunden'); else if (Math.abs(b.total - st - sp) > 0.051) b.hinw.push(`Total laut Beleg ${b.total.toFixed(2)}, gelesen ${rp(st + sp).toFixed(2)}`);
  if (!b.lief) { b.lief = b.datum; b.hinw.push('Lieferdatum nicht gefunden'); }
  return b;
}

/* ---------- Schlachthof (Bell, Micarna): Beanstandungen je Tier und Alter in Tagen. Texterkennung vom Scan, darum nur Ergänzung ---------- */
function schlachthofLesen(Z, T) {
  const b = { typ: 'schlachthof', schlacht: iso((T.match(/Schlachtdatum: *(\S+)/) || [])[1]), befunde: {}, alter: {} }; let om = '';
  for (const { t } of Z) {
    const m = t.match(OM), n = t.match(/\b(120\d{9})\b/);
    if (m || n) { om = m ? m[1] : n[1].replace(/^(\d{3})(\d{4})(\d{4})(\d)$/, '$1.$2.$3.$4'); const a = m && t.match(/IP-SUISSE (\d{3})\b/); if (a) b.alter[om] = +a[1]; continue; }
    if (/^(Summe|Anzahl Tiere)/.test(t)) break; if (!om) continue;
    const f = t.match(/^(?:\d{2,3} )?(.*?) [\d.,]+ -?[\d.,]+-? (-?[\d.,]+-?)$/), B = b.befunde[om] = b.befunde[om] || [];
    if (f) B.push({ t: f[1], b: Math.abs(zahl(f[2])) }); else if (/^[A-ZÄÖÜa-zäöü][\wäöüÄÖÜ .-]+$/.test(t)) B.push({ t, b: 0 });
    if (!B.length) delete b.befunde[om];
  }
  return b;
}

/* ---------- Granovit: Wägeauswertung «einfach» ---------- */
const RASSE = [[/^Swiss_?Fl/i, 'Swiss Fleckvieh'], [/^Belgian/i, 'Weissblaue'], [/^Weissbl/i, 'Weissblaue'], [/^Blonde/i, 'Blonde']];
const rasseNorm = r => (RASSE.find(([re]) => re.test(r)) || [0, r.replace(/_/g, ' ')])[1];
function wiegenLesen(Z, T) {
  const b = { typ: 'wiegen', datum: isoLang((T.match(/^Wägung: *(.*)$/m) || [])[1] || ''), tiere: [], historie: [], hinw: [] }; let gruppe = '';
  for (const z of Z) {
    const t = z.t.normalize('NFC'), g = t.match(/^Gruppe (\d+)$/), h = t.match(/^(\d\d\.\d\d\.\d{4}) (\S+) (\d+) (\d+) (\d+) (\d+) (\S+) (\S+)$/), m = t.match(/^\d{4} (?:[A-Z]{2} )?(\d{3}\.\d{4}\.\d{4}\.\d) ([MWOK]) (\S+)(?: (\d\d\.\d\d\.\d\d))?(.*)$/);
    if (g) gruppe = g[1];
    else if (h && !b.historie.some(x => x.d === iso(h[1]))) b.historie.push({ d: iso(h[1]), n: +h[3], nz: +h[4], kg: +h[5], mt: +h[6], tzw: zahl(h[8]) });
    else if (m) {
      const w = m[5].trim().split(' '), N = []; let i = 0; for (; i < w.length && (w[i] === '-' || zahl(w[i]) != null); i++) if (zahl(w[i])) N.push(zahl(w[i]));
      const rest = w.slice(i), x = { om: m[1], g: m[2], rasse: rasseNorm(m[3]), einst: iso(m[4]), gruppe };
      if (N.length >= 8) [x.lkg, x.kg, , x.tzw, x.tage, x.tzwE, x.tageE, x.alter] = N; else if (N.length === 2) [x.kg, x.alter] = N; else { b.hinw.push(`Zeile nicht sicher gelesen: ${t}`); continue; }
      if (/^\+?[A-Z]$/.test(rest[0] || '')) x.tax = rest.shift(); const bem = rest.filter(y => y !== '-').join(' '); if (bem) x.bem = bem;
      b.tiere.push(x);
    }
  }
  const s = b.historie.find(x => x.d === b.datum);
  if (!b.datum) b.hinw.push('Datum der Wägung nicht gefunden');
  if (!s) b.hinw.push('Zusammenfassung nicht gefunden');
  else if (s.n !== b.tiere.length || Math.abs(b.tiere.reduce((a, x) => a + x.kg, 0) / b.tiere.length - s.kg) > 1.01) b.hinw.push(`Laut Rapport ${s.n} Tiere mit Ø ${s.kg} kg, gelesen ${b.tiere.length}`);
  return b;
}
/* ---------- Granovit: Schlachtprognose – Woche, in der 300 bzw. 320 kg Schlachtgewicht erreicht sind (Lage der Zahl unter der Wochenspalte) ---------- */
function prognoseLesen(seiten, T) {
  const b = { typ: 'prognose', datum: isoLang((T.match(/^Letzte Wägung am: *(.*)$/m) || [])[1] || ''), prog: {} }, start = b.datum && montag(b.datum), mitte = w => (w.x + w.x2) / 2;
  for (const S of seiten) {
    let K = null, om = '';
    for (const z of S) {
      const W = z.w.flatMap(w => { const teile = w.t.split(' '), br = (w.x2 - w.x) / w.t.length; let p = 0; return teile.map(t => { const x = w.x + p * br; p += t.length + 1; return { t, x, x2: x + t.length * br }; }); });
      if (!K && W.length >= 8 && W.every(w => /^\d{1,2}$/.test(w.t))) { K = W.map(mitte); continue; }
      const m = z.t.match(OM); if (m) om = m[1]; else if (!W.every(w => /^3[02]0$/.test(w.t))) continue;
      if (!K || !om) continue; const br = (K[K.length - 1] - K[0]) / (K.length - 1);
      W.filter(w => /^3[02]0$/.test(w.t) && mitte(w) > K[0] - br * 1.6).forEach(w => { const i = Math.round((mitte(w) - K[0]) / br); if (i < K.length) (b.prog[om] = b.prog[om] || {})[w.t] = i < 0 ? 'ueber' : tagPlus(start, 7 * i); });
    }
  }
  return b;
}

/* ---------- Gelesene Belege zu Datensätzen verbinden ---------- */
function belegeOrdnen(L, alt = { belege: [], waegungen: [] }) {
  const B = new Map(), W = new Map(), hinw = [];
  L.filter(x => x.typ === 'anicom').forEach(({ typ, ...x }) => { const id = (x.art === 'kauf' ? 'R-' : 'A-') + x.nr; B.set(id, { id, ...x }); });
  L.filter(x => x.typ === 'wiegen' && x.datum).forEach(({ typ, ...x }) => { const id = 'W-' + x.datum; W.set(id, { ...x, id, prog: alt.waegungen.find(y => y.id === id)?.prog || {} }); });
  for (const x of L) {
    if (x.typ === 'prognose') { const id = 'W-' + x.datum, w = W.get(id) || alt.waegungen.find(y => y.id === id); if (w) W.set(id, { ...w, prog: x.prog }); else hinw.push(`Schlachtprognose vom ${x.datum}: Die Wägeauswertung dazu fehlt.`); }
    if (x.typ === 'schlachthof') {
      const oms = new Set([...Object.keys(x.befunde), ...Object.keys(x.alter)]), passt = b => b.art === 'schlacht' && b.lief === x.schlacht && (!oms.size || b.tiere.some(t => oms.has(t.om)));
      const b = [...B.values()].find(passt) || alt.belege.find(passt); if (b) B.set(b.id, { ...b, befunde: x.befunde, alter: x.alter }); else hinw.push(`Produzentenabrechnung vom ${x.schlacht}: Die Anicom-Abrechnung dazu fehlt.`);
    }
  }
  return { belege: [...B.values()], waegungen: [...W.values()], hinw };
}
