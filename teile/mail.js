/* IM-Teile – Bestellbestätigungen lesen (ohne Bibliothek, alles im Browser, nichts wird versendet)
   mailText(bytes, name) → Text einer gespeicherten Mail: .msg (Outlook), .eml, .htm, .txt
   granitLesen(text)     → Bestellung aus der «Auftragseingangsbestätigung» von GRANIT (Text oder eingefügtes HTML) */
'use strict';

/* ---------- Outlook .msg = Verbunddatei (CFB): Nachrichtentext aus dem Strom __substg1.0_1000001F ---------- */
function msgText(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), FREI = 0xfffffffa;
  if (u8.length < 512 || dv.getUint32(0, true) !== 0xe011cfd0) throw new Error('keine Outlook-Datei');
  const SS = 1 << dv.getUint16(30, true), MS = 1 << dv.getUint16(32, true), off = s => (s + 1) * SS;
  const fatSek = []; for (let i = 0; i < 109; i++) { const s = dv.getUint32(76 + 4 * i, true); if (s < FREI) fatSek.push(s); }
  for (let s = dv.getUint32(68, true), n = 0; s < FREI && n < 10000; n++) { for (let i = 0; i < SS / 4 - 1; i++) { const x = dv.getUint32(off(s) + 4 * i, true); if (x < FREI) fatSek.push(x); } s = dv.getUint32(off(s) + SS - 4, true); }
  const fat = []; fatSek.forEach(s => { for (let i = 0; i < SS / 4; i++) fat.push(dv.getUint32(off(s) + 4 * i, true)); });
  const kette = (start, tab) => { const k = []; for (let s = start; s < FREI && k.length <= tab.length; s = tab[s]) k.push(s); return k; };
  const lies = start => { const k = kette(start, fat), o = new Uint8Array(k.length * SS); k.forEach((s, i) => o.set(u8.subarray(off(s), off(s) + SS), i * SS)); return o; };
  const dir = lies(dv.getUint32(48, true)), dd = new DataView(dir.buffer), E = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const n = dd.getUint16(p + 64, true); let name = ''; for (let i = 0; i < n / 2 - 1; i++) name += String.fromCharCode(dd.getUint16(p + 2 * i, true));
    E.push({ name, typ: dir[p + 66], l: dd.getUint32(p + 68, true), r: dd.getUint32(p + 72, true), kind: dd.getUint32(p + 76, true), start: dd.getUint32(p + 116, true), len: dd.getUint32(p + 120, true) });
  }
  const mf = lies(dv.getUint32(60, true)), md = new DataView(mf.buffer), miniFat = Array.from({ length: mf.length / 4 }, (_, i) => md.getUint32(4 * i, true));
  const mini = lies(E[0].start), grenze = dv.getUint32(56, true);
  const strom = e => {
    if (e.len >= grenze) return lies(e.start).slice(0, e.len);
    const k = kette(e.start, miniFat), o = new Uint8Array(k.length * MS); k.forEach((s, i) => o.set(mini.subarray(s * MS, s * MS + MS), i * MS)); return o.slice(0, e.len);
  };
  const oben = new Map(), gesehen = new Set(), geh = i => { if (i >= E.length || gesehen.has(i)) return; gesehen.add(i); const e = E[i]; geh(e.l); oben.set(e.name.toUpperCase(), e); geh(e.r); }; // nur oberste Ebene (nicht Beilagen)
  geh(E[0].kind);
  const T = [['1000001F', 'utf-16le'], ['1000001E', 'windows-1252'], ['1013001F', 'utf-16le'], ['10130102', 'utf-8']];
  for (const [id, zs] of T) { const e = oben.get('__SUBSTG1.0_' + id); if (e && e.len) return new TextDecoder(zs).decode(strom(e)); }
  throw new Error('kein Nachrichtentext gefunden');
}

/* ---------- .eml (MIME) ---------- */
const binStr = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
const strBin = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
function emlText(roh) { // roh: Zeichenfolge mit einem Zeichen je Byte
  roh = roh.replace(/\r\n/g, '\n');
  const i = roh.indexOf('\n\n'), kopf = (i < 0 ? roh : roh.slice(0, i)).replace(/\n[ \t]+/g, ' '), rumpf = i < 0 ? '' : roh.slice(i + 2);
  const H = n => (kopf.match(new RegExp('^' + n + ':\\s*(.*)$', 'im')) || [])[1] || '';
  const ct = H('Content-Type') || 'text/plain', enc = H('Content-Transfer-Encoding').trim().toLowerCase();
  const b = (ct.match(/boundary="?([^";]+)"?/i) || [])[1];
  if (/^multipart\//i.test(ct) && b) {
    const T = rumpf.split('--' + b).slice(1).filter(t => !t.startsWith('--')).map(t => emlText(t.replace(/^\n/, ''))).filter(Boolean);
    return T.find(t => /Artikelnummer:/.test(t)) || T[0] || '';
  }
  if (/^message\/rfc822/i.test(ct)) return emlText(rumpf); // als Beilage weitergeleitet
  if (!/^text\//i.test(ct)) return '';
  let s = rumpf;
  if (enc === 'base64') s = atob(s.replace(/[^A-Za-z0-9+/=]/g, ''));
  else if (enc === 'quoted-printable') s = s.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const zs = (ct.match(/charset="?([^";\s]+)"?/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(zs).decode(strBin(s)); } catch { return new TextDecoder().decode(strBin(s)); }
}
function mailText(u8, name = '') {
  if (u8[0] === 0xd0 && u8[1] === 0xcf) return msgText(u8);
  if (/\.eml$/i.test(name) || /^(?:[\w-]+:.*\r?\n(?:[ \t].*\r?\n)*){3}/.test(binStr(u8.subarray(0, 4000)))) return emlText(binStr(u8));
  return new TextDecoder().decode(u8);
}

/* ---------- HTML → Text: Tabellenzellen durch Tab, Zeilen durch Zeilenumbruch getrennt ---------- */
const HTML_Z = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', Oslash: 'Ø', oslash: 'ø', deg: '°', eacute: 'é', egrave: 'è', agrave: 'à', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', times: '×', ndash: '–', mdash: '—', reg: '®', trade: '™' };
const htmlText = h => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, '').replace(/\s+/g, ' ')
  .replace(/<\/t[dh]\s*>/gi, '\t').replace(/<(?:br|hr)\b[^>]*>|<\/(?:tr|p|div|table|h\d|li)\s*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1)) : HTML_Z[e] ?? m);

/* ---------- GRANIT «Auftragseingangsbestätigung» ---------- */
function frBetrag(s) { // «Fr.1.549,72», «CHF 1'549.72»
  s = String(s ?? '').replace(/^(?:Fr\.?|CHF)\s*/i, '').replace(/['’\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? +s : null;
}
const granitDatum = s => { const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})/); return m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
function granitLesen(text) {
  if (/<\/t[dr]>|<br/i.test(text)) text = htmlText(text);
  text = text.replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u00ad\u200b-\u200d\ufeff]/g, '');
  const S = text.split(/[\t\n]+/).map(s => s.trim().replace(/ +/g, ' ')).filter(Boolean); // Zellen/Zeilen der Reihe nach
  const feld = n => { const i = S.findIndex(s => s.toLowerCase().startsWith(n.toLowerCase() + ':')); return i < 0 ? '' : S[i].slice(n.length + 1).trim() || S[i + 1] || ''; };
  const nr = (feld('Auftragsnummer').match(/\d{5,}/) || (text.match(/Auftragseingangsbestätigung\s*\((\d+)\)/) || []).slice(1))?.[0];
  if (!nr || !S.some(s => /^Artikelnummer:/i.test(s))) return null;
  const FR = /^(?:Fr\.?|CHF)\s*-?[\d.,'’]+$/i, NOTIZ = /^\d{4,}-\d+$/, ENDE = /^(?:Artikelnummer:|Gesamtwarenwert)/i, pos = [], hinw = [];
  S.forEach((s, i) => {
    if (!/^Artikelnummer:/i.test(s)) return;
    const p = { name: S[i - 1] && !NOTIZ.test(S[i - 1]) && !/^Notiz$/i.test(S[i - 1]) ? S[i - 1] : '(ohne Bezeichnung)', art: s.slice(14).trim(), notiz: '' }, z = [];
    for (let j = i + 1; j < S.length && !ENDE.test(S[j]); j++) { if (NOTIZ.test(S[j])) { p.notiz = S[j]; break; } z.push(S[j]); }
    const fr = z.filter(x => FR.test(x)).map(frBetrag), zahl = z.filter(x => /^\d+(?:[.,]\d+)?$/.test(x)).map(frBetrag), rab = z.find(x => /%$/.test(x));
    p.menge = zahl[0] ?? null; p.lief = zahl[1] ?? null;
    p.termin = z.find(x => /\d\.\d{1,2}\.\d\d|liefer|anfrage/i.test(x)) || '';
    [p.brutto, p.netto, p.summe] = fr.length >= 3 ? fr : [fr[0] ?? null, fr[0] ?? null, fr[1] ?? null];
    p.rabatt = rab ? parseFloat(rab.replace(',', '.')) : 0;
    if (p.menge == null || p.netto == null || p.summe == null) hinw.push(`«${p.name}» (${p.art}): Menge oder Preis nicht erkannt`);
    else if (Math.abs(p.menge * p.netto - p.summe) > 0.011) hinw.push(`«${p.name}» (${p.art}): Menge × Preis ergibt nicht die Summe`);
    pos.push(p);
  });
  const tot = n => { const i = S.findIndex(s => s.toLowerCase().startsWith(n)); if (i < 0) return null; const m = S[i].match(/(?:Fr\.?|CHF)\s*-?[\d.,'’]+$/i); return frBetrag(m ? m[0] : S[i + 1]); };
  const o = { lieferant: 'Granit', nr, notiz: (pos.find(p => p.notiz)?.notiz || '').split('-')[0], datum: granitDatum(feld('Auftragsdatum')), waren: tot('gesamtwarenwert'), versand: tot('versandkosten'), zuschlaege: tot('zuschläge') || 0, mwst: tot('zzgl. mwst'), total: tot('gesamtsumme'), pos, hinw };
  const sum = Math.round(pos.reduce((s, p) => s + (p.summe || 0), 0) * 100) / 100;
  if (o.waren == null) hinw.push('Gesamtwarenwert nicht gefunden'); else if (Math.abs(o.waren - sum) > 0.004) hinw.push(`Summe der Positionen ${sum.toFixed(2)} ≠ Gesamtwarenwert ${o.waren.toFixed(2)} – evtl. fehlt eine Position`);
  if (o.versand == null) { hinw.push('Versandkosten nicht gefunden – bitte prüfen'); o.versand = 0; }
  if (!o.datum) hinw.push('Auftragsdatum nicht gefunden');
  return o;
}
