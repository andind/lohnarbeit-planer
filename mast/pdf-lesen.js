/* IM-Rindermast – Mails und PDF lesen (ohne Bibliothek, alles im Browser, nichts wird versendet)
   mailBeilagen(bytes, name) → [{ name, bytes }]  Beilagen einer gespeicherten Mail (.msg von Outlook oder .eml)
   pdfZeilen(bytes)          → [Seite]            je Seite die Textzeilen von oben nach unten: [{ y, t, w: [{ x, x2, t }] }]
                                                  t = ganze Zeile, w = Textstücke mit Lage (Punkte ab links) */
'use strict';
const latin = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
const bytesAus = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

/* ---------- Outlook .msg = Verbunddatei (CFB): Beilagen liegen in den Ordnern __attach_version1.0_#… ---------- */
function msgBeilagen(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), FREI = 0xfffffffa;
  const SS = 1 << dv.getUint16(30, true), MS = 1 << dv.getUint16(32, true), off = s => (s + 1) * SS;
  const fatSek = []; for (let i = 0; i < 109; i++) { const s = dv.getUint32(76 + 4 * i, true); if (s < FREI) fatSek.push(s); }
  for (let s = dv.getUint32(68, true), n = 0; s < FREI && n < 10000; n++) { for (let i = 0; i < SS / 4 - 1; i++) { const x = dv.getUint32(off(s) + 4 * i, true); if (x < FREI) fatSek.push(x); } s = dv.getUint32(off(s) + SS - 4, true); }
  const fat = []; fatSek.forEach(s => { for (let i = 0; i < SS / 4; i++) fat.push(dv.getUint32(off(s) + 4 * i, true)); });
  const kette = (start, tab) => { const k = []; for (let s = start; s < FREI && k.length <= tab.length; s = tab[s]) k.push(s); return k; };
  const lies = start => { const k = kette(start, fat), o = new Uint8Array(k.length * SS); k.forEach((s, i) => o.set(u8.subarray(off(s), off(s) + SS), i * SS)); return o; };
  const dir = lies(dv.getUint32(48, true)), dd = new DataView(dir.buffer), E = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    let name = ''; for (let i = 0, n = dd.getUint16(p + 64, true); i < n / 2 - 1; i++) name += String.fromCharCode(dd.getUint16(p + 2 * i, true));
    E.push({ name: name.toUpperCase(), l: dd.getUint32(p + 68, true), r: dd.getUint32(p + 72, true), kind: dd.getUint32(p + 76, true), start: dd.getUint32(p + 116, true), len: dd.getUint32(p + 120, true) });
  }
  const mf = lies(dv.getUint32(60, true)), md = new DataView(mf.buffer), miniFat = Array.from({ length: mf.length / 4 }, (_, i) => md.getUint32(4 * i, true));
  const mini = lies(E[0].start), grenze = dv.getUint32(56, true);
  const strom = e => {
    if (e.len >= grenze) return lies(e.start).slice(0, e.len);
    const k = kette(e.start, miniFat), o = new Uint8Array(k.length * MS); k.forEach((s, i) => o.set(mini.subarray(s * MS, s * MS + MS), i * MS)); return o.slice(0, e.len);
  };
  const inhalt = ordner => { const L = [], da = new Set(), geh = i => { if (i >= E.length || da.has(i)) return; da.add(i); geh(E[i].l); L.push(E[i]); geh(E[i].r); }; geh(ordner.kind); return L; };
  return inhalt(E[0]).filter(e => e.name.startsWith('__ATTACH_VERSION')).map(a => {
    const F = inhalt(a), f = id => F.find(e => e.name === '__SUBSTG1.0_' + id), txt = id => { const e = f(id); return e ? new TextDecoder('utf-16le').decode(strom(e)).replace(/\0+$/, '') : ''; }, d = f('37010102');
    return d ? { name: txt('3707001F') || txt('3704001F') || 'Beilage', bytes: strom(d) } : null;
  }).filter(Boolean);
}
/* ---------- .eml (MIME) ---------- */
function emlBeilagen(roh) { // roh: ein Zeichen je Byte
  roh = roh.replace(/\r\n/g, '\n');
  const i = roh.indexOf('\n\n'), kopf = (i < 0 ? roh : roh.slice(0, i)).replace(/\n[ \t]+/g, ' '), rumpf = i < 0 ? '' : roh.slice(i + 2);
  const H = n => (kopf.match(new RegExp('^' + n + ':\\s*(.*)$', 'im')) || [])[1] || '', ct = H('Content-Type'), b = (ct.match(/boundary="?([^";]+)"?/i) || [])[1];
  if (/^multipart\//i.test(ct) && b) return rumpf.split('--' + b).slice(1).filter(t => !t.startsWith('--')).flatMap(t => emlBeilagen(t.replace(/^\n/, '')));
  if (/^message\/rfc822/i.test(ct)) return emlBeilagen(rumpf);
  const name = ((ct + ';' + H('Content-Disposition')).match(/name="?([^";]+)"?/i) || [])[1] || '';
  if (!/pdf/i.test(ct + name) || !/base64/i.test(H('Content-Transfer-Encoding'))) return [];
  return [{ name: name || 'Beilage.pdf', bytes: bytesAus(atob(rumpf.replace(/[^A-Za-z0-9+/=]/g, ''))) }];
}
const istPdf = u8 => u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
function mailBeilagen(u8, name = '') {
  if (istPdf(u8)) return [{ name, bytes: u8 }];
  if (u8[0] === 0xd0 && u8[1] === 0xcf) return msgBeilagen(u8).filter(b => istPdf(b.bytes));
  return emlBeilagen(latin(u8)).filter(b => istPdf(b.bytes));
}

/* ---------- PDF: Werte lesen ({n} = Name, {r} = Verweis, {op} = Befehl, Map = Verzeichnis) ---------- */
class PdfLeser {
  constructor(s, p = 0) { this.s = s; this.p = p; }
  leer() { for (const s = this.s; this.p < s.length;) { const c = s.charCodeAt(this.p); if (c === 37) { while (this.p < s.length && !/[\r\n]/.test(s[this.p])) this.p++; } else if (c <= 32) this.p++; else break; } }
  wert(verweise = true) { // nächster Wert oder undefined am Ende
    this.leer(); const s = this.s, c = s[this.p];
    if (c === undefined) return undefined;
    if (c === '/') { this.p++; const m = this.nimm(/[^\s()<>[\]{}/%]*/y); return { n: m.replace(/#([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) }; }
    if (c === '(') return this.text();
    if (c === '<' && s[this.p + 1] === '<') { this.p += 2; const m = new Map(); for (;;) { this.leer(); if (s.startsWith('>>', this.p)) { this.p += 2; return m; } const k = this.wert(); if (k === undefined) return m; m.set(k.n, this.wert()); } }
    if (c === '<') { const e = s.indexOf('>', this.p), h = s.slice(this.p + 1, e).replace(/\s/g, ''); this.p = e + 1; return (h.length % 2 ? h + '0' : h).replace(/../g, x => String.fromCharCode(parseInt(x, 16))); }
    if (c === '[') { this.p++; const a = []; for (;;) { this.leer(); if (s[this.p] === ']' || this.p >= s.length) { this.p++; return a; } a.push(this.wert(verweise)); } }
    if (/[-+.\d]/.test(c)) {
      if (verweise) { const m = this.nimm(/(\d+)\s+(\d+)\s+R(?![A-Za-z])/y); if (m) return { r: parseInt(m) }; }
      return parseFloat(this.nimm(/[-+.\d]+/y)) || 0;
    }
    const w = this.nimm(/[^\s()<>[\]{}/%]+/y); if (!w) { this.p++; return { op: c }; }
    return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : { op: w };
  }
  nimm(re) { re.lastIndex = this.p; const m = re.exec(this.s); if (!m) return ''; this.p += m[0].length; return m[0]; }
  text() {
    const s = this.s; let o = '', tief = 1; this.p++;
    for (; this.p < s.length; this.p++) {
      let c = s[this.p];
      if (c === '\\') {
        c = s[++this.p];
        if (/[0-7]/.test(c)) { const m = this.nimm(/[0-7]{1,3}/y); this.p--; o += String.fromCharCode(parseInt(m, 8) & 255); }
        else if (c === '\r') { if (s[this.p + 1] === '\n') this.p++; } else if (c !== '\n') o += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[c] ?? c;
      } else if (c === ')' && !--tief) { this.p++; return o; } else { if (c === '(') tief++; o += c; }
    }
    return o;
  }
}
async function entpacken(u8) { // zlib; Reste nach dem Datenende oder ein Abbruch schaden nicht, das bis dahin Gelesene gilt
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(), r = ds.readable.getReader(), T = [];
  w.write(u8).catch(() => { }); w.close().catch(() => { });
  try { for (;;) { const { done, value } = await r.read(); if (done) break; T.push(value); } } catch { /* Rest unlesbar */ }
  const o = new Uint8Array(T.reduce((s, t) => s + t.length, 0)); let p = 0; T.forEach(t => { o.set(t, p); p += t.length; }); return o;
}
async function pdfObjekte(u8) { // Nr. → { v, roh }; der Reihe nach gelesen, ohne Querverweistabelle (spätere Fassung ersetzt frühere)
  const s = latin(u8), O = new Map(), re = /(\d+)\s+\d+\s+obj\b/g; let m;
  while ((m = re.exec(s))) {
    const L = new PdfLeser(s, re.lastIndex), v = L.wert(), o = { v }; L.leer();
    if (s.startsWith('stream', L.p)) {
      let a = L.p + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++;
      const len = v.get('Length'), e = typeof len === 'number' && /^\s*endstream/.test(s.slice(a + len, a + len + 20)) ? a + len : s.indexOf('endstream', a);
      o.roh = u8.subarray(a, e < 0 ? u8.length : e); re.lastIndex = e < 0 ? s.length : e;
    } else re.lastIndex = L.p;
    O.set(+m[1], o);
  }
  for (const o of [...O.values()]) if (o.roh && o.v.get?.('Type')?.n === 'ObjStm') {
    const t = latin(await stromDaten(o)), K = new PdfLeser(t), N = []; for (let i = 0; i < o.v.get('N'); i++) N.push([K.wert(false), K.wert(false)]);
    N.forEach(([nr, p]) => { if (!O.has(nr)) O.set(nr, { v: new PdfLeser(t, o.v.get('First') + p).wert() }); });
  }
  return O;
}
async function stromDaten(o) {
  const f = [o.v.get('Filter')].flat().filter(Boolean).map(x => x.n);
  return !f.length ? o.roh : f.length === 1 && f[0] === 'FlateDecode' ? entpacken(o.roh) : new Uint8Array(0); // Bilder (DCT, CCITT …) braucht es nicht
}
function cmapLesen(t) { // ToUnicode: Code → Zeichen
  const M = new Map(), u = h => { let s = ''; for (let i = 0; i + 3 < h.length; i += 4) s += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return s; };
  for (const [, b] of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, c, z] of b.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>/gi)) M.set(parseInt(c, 16), u(z));
  for (const [, b] of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, a, e, z, L] of b.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>\s*(?:<([\da-f]+)>|\[([^\]]*)\])/gi)) {
    const v = parseInt(a, 16), F = L ? [...L.matchAll(/<([\da-f]+)>/gi)].map(x => u(x[1])) : null, n = Math.min(parseInt(e, 16) - v, 65535);
    for (let i = 0; i <= n; i++) M.set(v + i, F ? F[i] || '' : u(z).slice(0, -1) + String.fromCharCode(u(z).slice(-1).charCodeAt(0) + i));
  }
  return M;
}
async function pdfZeilen(u8) {
  const O = await pdfObjekte(u8), R = v => { for (let i = 0; v && v.r !== undefined && i < 9; i++) v = O.get(v.r)?.v; return v; }, obj = v => v && v.r !== undefined ? O.get(v.r) : null;
  const fonts = new Map(), w1252 = new TextDecoder('windows-1252');
  async function schrift(v) {
    const key = v?.r ?? v; if (fonts.has(key)) return fonts.get(key);
    const f = R(v), F = { zwei: false, breite: () => 500, map: null }; fonts.set(key, F); if (!f) return F;
    const tu = obj(f.get('ToUnicode')); if (tu?.roh) F.map = cmapLesen(latin(await stromDaten(tu)));
    if (f.get('Subtype')?.n === 'Type0') {
      F.zwei = true; const d = R(R(f.get('DescendantFonts'))[0]), W = R(d.get('W')) || [], B = new Map(), dw = d.get('DW') ?? 1000;
      for (let i = 0; i < W.length;) { const a = R(W[i]), b = R(W[i + 1]); if (Array.isArray(b)) { b.forEach((x, k) => B.set(a + k, R(x))); i += 2; } else { for (let k = a; k <= b; k++) B.set(k, R(W[i + 2])); i += 3; } }
      F.breite = c => B.get(c) ?? dw;
    } else { const W = R(f.get('Widths')), a = R(f.get('FirstChar')) || 0; if (W) F.breite = c => R(W[c - a]) ?? 500; }
    return F;
  }
  const mal = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  async function inhalt(s, res, ctm, out, tief = 0) {
    const L = new PdfLeser(s), Q = []; let st = { m: ctm, f: null, gr: 1, tc: 0, tw: 0, tz: 1, tl: 0, rise: 0 }, tm = [1, 0, 0, 1, 0, 0], tl = tm, A = [];
    const zeig = t => {
      const F = st.f; if (!F) return; let str = '', b = 0;
      for (let i = 0; i < t.length; i += F.zwei ? 2 : 1) {
        const c = F.zwei ? t.charCodeAt(i) * 256 + (t.charCodeAt(i + 1) || 0) : t.charCodeAt(i);
        str += F.map?.get(c) ?? (F.zwei ? String.fromCharCode(c + 29) : w1252.decode(new Uint8Array([c]))); // ohne Tabelle: Reihenfolge der Zeichen in Arial
        b += (F.breite(c) / 1000 * st.gr + st.tc + (!F.zwei && c === 32 ? st.tw : 0)) * st.tz;
      }
      const m = mal(tm, st.m), quer = Math.abs(m[1]) > Math.abs(m[0]), e = mal([1, 0, 0, 1, b, 0], mal(tm, st.m));
      if (str.trim() && !quer) out.push({ x: m[4], x2: e[4], y: m[5], h: Math.abs(st.gr * m[3]) || 1, t: str });
      tm = mal([1, 0, 0, 1, b, 0], tm);
    };
    const neu = (x, y) => { tl = mal([1, 0, 0, 1, x, y], tl); tm = tl; };
    for (let v; (v = L.wert(false)) !== undefined;) {
      if (!v || v.op === undefined) { A.push(v); continue; }
      switch (v.op) {
        case 'q': Q.push({ ...st }); break;
        case 'Q': st = Q.pop() || st; break;
        case 'cm': st.m = mal(A, st.m); break;
        case 'BT': tm = tl = [1, 0, 0, 1, 0, 0]; break;
        case 'Tf': st.f = await schrift(R(res?.get('Font'))?.get(A[0]?.n)); st.gr = A[1]; break;
        case 'Tc': st.tc = A[0]; break;
        case 'Tw': st.tw = A[0]; break;
        case 'Tz': st.tz = A[0] / 100; break;
        case 'TL': st.tl = A[0]; break;
        case 'Tm': tm = tl = A.slice(0, 6); break;
        case 'Td': neu(A[0], A[1]); break;
        case 'TD': st.tl = -A[1]; neu(A[0], A[1]); break;
        case 'T*': neu(0, -st.tl); break;
        case 'Tj': zeig(A[0] ?? ''); break;
        case "'": neu(0, -st.tl); zeig(A[0] ?? ''); break;
        case '"': st.tw = A[0]; st.tc = A[1]; neu(0, -st.tl); zeig(A[2] ?? ''); break;
        case 'TJ': for (const x of A[0] || []) if (typeof x === 'string') zeig(x); else tm = mal([1, 0, 0, 1, -x / 1000 * st.gr * st.tz, 0], tm); break;
        case 'Do': { const x = obj(R(res?.get('XObject'))?.get(A[0]?.n)); if (x?.roh && x.v.get('Subtype')?.n === 'Form' && tief < 5) await inhalt(latin(await stromDaten(x)), R(x.v.get('Resources')) || res, mal(R(x.v.get('Matrix')) || [1, 0, 0, 1, 0, 0], st.m), out, tief + 1); break; }
        case 'ID': { const e = s.slice(L.p).search(/\sEI\s/); L.p = e < 0 ? s.length : L.p + e + 3; break; } // eingebettetes Bild übergehen
      }
      A = [];
    }
  }
  const seiten = [], geh = async (v, erbe) => {
    const k = R(v); if (!k?.get) return; const res = R(k.get('Resources')) || erbe;
    if (k.get('Kids')) { for (const x of R(k.get('Kids'))) await geh(x, res); return; }
    const T = []; let s = ''; for (const c of [k.get('Contents')].flat().flatMap(c => { const a = R(c); return Array.isArray(a) ? a : [c]; })) { const o = obj(c); if (o?.roh) s += latin(await stromDaten(o)) + '\n'; }
    await inhalt(s, res, [1, 0, 0, 1, 0, 0], T); seiten.push(zeilenBauen(T));
  };
  const kat = [...O.values()].find(o => o.v?.get?.('Type')?.n === 'Catalog'); if (!kat) throw new Error('PDF nicht lesbar');
  await geh(kat.v.get('Pages'), null);
  return seiten;
}
function zeilenBauen(T) { // Textstücke zu Zeilen (gleiche Höhe) und Wörtern (kleiner Abstand) zusammensetzen
  T.sort((a, b) => b.y - a.y || a.x - b.x); const Z = [];
  for (const t of T) { const z = Z[Z.length - 1]; if (z && Math.abs(z.y - t.y) < Math.max(1.5, Math.min(z.h, t.h) * 0.3)) z.T.push(t); else Z.push({ y: t.y, h: t.h, T: [t] }); }
  return Z.map(z => {
    const w = []; z.T.sort((a, b) => a.x - b.x);
    for (const t of z.T) { const v = w[w.length - 1]; if (v && t.x - v.x2 < t.h * 0.15 && !/\s$/.test(v.t) && !/^\s/.test(t.t)) { v.t += t.t; v.x2 = t.x2; } else w.push({ x: t.x, x2: t.x2, t: t.t }); }
    w.forEach(v => { v.t = v.t.replace(/[\s\u00a0]+/g, ' ').trim(); });
    return { y: z.y, w, t: w.map(v => v.t).join(' ') };
  });
}
