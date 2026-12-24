/* IM-Wetter – Diagramme als SVG (ohne Bibliothek) und Bild für Social Media (PNG über canvas)
   Farben über CSS-Klassen (hell/dunkel), im Bild fest. Jede Reihe hat einen Namen in der Legende; Werte beim Darüberfahren (data-tip). */
'use strict';

function achseTeile(min, max, n = 5) {
  if (!(isFinite(min) && isFinite(max))) { min = 0; max = 1; }
  if (max === min) { max += 1; min -= min > 0 ? Math.min(1, min) : 1; }
  const roh = (max - min) / n, p = 10 ** Math.floor(Math.log10(roh)), s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= roh);
  const a = Math.floor(min / s + 1e-9) * s, e = Math.ceil(max / s - 1e-9) * s, T = [];
  for (let v = a; v <= e + s * 1e-6; v += s) T.push(Math.round(v / s) * s);
  return T;
}
const fmtAchse = v => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('de-CH') : String(Math.round(v * 100) / 100).replace('.', '.');
/* Linien/Säulen über eine gemeinsame x-Achse.
   o = { n, xLabel(i) → Text oder '', xTip(i), serien: [{ name, v: [], art: 'linie'|'saeule'|'band', cls, v2 (bei band: obere Grenze) }],
         h, fmt, nullLinie, grenzen: [{ y, text }], titel } */
function diagramm(o) {
  const n = o.n, W = 760, H = o.h || 260, L = 46, R = 12, O = 14, U = H - 28, S = o.serien.filter(s => s && s.v && s.v.some(x => x != null));
  if (!S.length) return '<p class="empty">Keine Werte für diese Auswahl.</p>';
  const alle = S.flatMap(s => s.art === 'band' ? [...s.v, ...s.v2] : s.v).filter(x => x != null).concat((o.grenzen || []).map(g => g.y));
  const hatSaeule = S.some(s => s.art === 'saeule');
  let mn = Math.min(...alle), mx = Math.max(...alle); if (hatSaeule || o.nullLinie) { mn = Math.min(0, mn); mx = Math.max(0, mx); }
  const T = achseTeile(mn, mx), a = T[0], e = T[T.length - 1], bx = (W - L - R) / n, x = i => L + bx * (i + 0.5), y = v => U - (U - O) * (v - a) / (e - a || 1);
  const fmt = o.fmt || fmtAchse, out = [`<svg class="dia" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.titel || '')}">`];
  T.forEach(t => out.push(`<line class="gl${t === 0 && a < 0 ? ' null' : ''}" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${fmtAchse(t)}</text>`));
  let frei = -99;
  for (let i = 0; i < n; i++) { const l = o.xLabel(i); if (l && x(i) - frei > 34) { out.push(`<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`); frei = x(i); } }
  const sae = S.filter(s => s.art === 'saeule'), sb = Math.min(26, bx * 0.8 / Math.max(1, sae.length));
  for (const s of S) {
    if (s.art === 'band') {
      const oben = [], unten = [];
      for (let i = 0; i < n; i++) if (s.v[i] != null && s.v2[i] != null) { oben.push(`${x(i).toFixed(1)} ${y(s.v2[i]).toFixed(1)}`); unten.unshift(`${x(i).toFixed(1)} ${y(s.v[i]).toFixed(1)}`); }
      if (oben.length > 1) out.push(`<path class="band ${s.cls || ''}" d="M${oben.join('L')}L${unten.join('L')}Z"/>`);
    } else if (s.art === 'saeule') {
      const k = sae.indexOf(s);
      for (let i = 0; i < n; i++) { const v = s.v[i]; if (v == null) continue; const x0 = x(i) - sb * sae.length / 2 + sb * k, y0 = y(Math.max(0, v)), h = Math.abs(y(v) - y(0)); out.push(`<rect class="sae ${s.cls || ''}" x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${Math.max(1, sb - 2).toFixed(1)}" height="${Math.max(0.5, h).toFixed(1)}" rx="2"/>`); }
    }
  }
  (o.grenzen || []).forEach(g => out.push(`<line class="grenze" x1="${L}" x2="${W - R}" y1="${y(g.y).toFixed(1)}" y2="${y(g.y).toFixed(1)}"/><text class="grenze" x="${W - R - 4}" y="${(y(g.y) - 5).toFixed(1)}" text-anchor="end">${esc(g.text)}</text>`));
  for (const s of S.filter(s => s.art !== 'band' && s.art !== 'saeule')) {
    let d = '', auf = false;
    for (let i = 0; i < n; i++) { const v = s.v[i]; if (v == null) { auf = false; continue; } d += `${auf ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; auf = true; }
    out.push(`<path class="li ${s.cls || ''}" d="${d}"/>`);
    if (s.punkte) for (let i = 0; i < n; i++) if (s.v[i] != null) out.push(`<circle class="pt ${s.cls || ''}" cx="${x(i).toFixed(1)}" cy="${y(s.v[i]).toFixed(1)}" r="3.5"/>`);
  }
  for (let i = 0; i < n; i++) { // Werte beim Darüberfahren
    const z = S.map(s => s.art === 'band' ? (s.v[i] != null ? `${s.name}: ${fmt(s.v[i])} bis ${fmt(s.v2[i])}` : '') : s.v[i] != null ? `${s.name}: ${fmt(s.v[i])}` : '').filter(Boolean);
    if (z.length) out.push(`<rect class="hit" x="${(L + bx * i).toFixed(1)}" y="${O}" width="${bx.toFixed(2)}" height="${U - O}" data-tip="${esc([o.xTip ? o.xTip(i) : o.xLabel(i), ...z].join('\n'))}"/>`);
  }
  out.push('</svg>');
  return out.join('') + `<div class="legende">${S.map(s => `<span><i class="lg ${s.art} ${s.cls || ''}"></i>${esc(s.name)}</span>`).join('')}${(o.grenzen || []).length ? '<span><i class="lg grenze"></i>Grenze</span>' : ''}</div>`;
}

/* ---------- Bild für Social Media (Regenverlauf) ----------
   o = { breite, hoehe, kopf, titel, gross, zeile1, zeile2, n, xLabel, a (Reihe Jahr), aName, mit, min, max, refName, fuss, markierung: { von, bis, text } } */
function bildSvg(o) {
  const W = o.breite, H = o.hoehe, P = 78, BL = '#1F5FD6', INK = '#1B2430', MU = '#6B7280', BAND = '#C9D6EA', BG = '#F7F5F0', F = "Segoe UI, -apple-system, Helvetica, Arial, sans-serif";
  const t = (x, yy, s, txt, a = '') => `<text x="${x}" y="${yy}" font-family="${F}" font-size="${s}" ${a}>${esc(txt)}</text>`;
  const ky = 160 + o.titel.length * 66 + 60, top = ky + 130, L = 150, R = W - 60, U = H - 120, n = o.n;
  const alle = [...o.a, ...o.max, ...o.min, ...o.mit].filter(v => v != null), T = achseTeile(0, Math.max(...alle) * 1.02, 6), e = T[T.length - 1];
  const x = i => L + (R - L) * i / (n - 1), y = v => U - (U - top - 30) * v / e;
  const pfad = v => { let d = '', auf = false; v.forEach((w, i) => { if (w == null) { auf = false; return; } d += `${auf ? 'L' : 'M'}${x(i).toFixed(1)} ${y(w).toFixed(1)}`; auf = true; }); return d; };
  const oben = [], unten = []; o.min.forEach((v, i) => { if (v != null && o.max[i] != null) { oben.push(`${x(i).toFixed(1)} ${y(o.max[i]).toFixed(1)}`); unten.unshift(`${x(i).toFixed(1)} ${y(v).toFixed(1)}`); } });
  let li = o.a.length - 1; while (li >= 0 && o.a[li] == null) li--;
  const g = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${BG}"/>`,
    t(P, 92, 26, o.kopf, `fill="${BL}" font-weight="700" letter-spacing="0.5"`),
    ...o.titel.map((z, i) => t(P, 160 + i * 66, 58, z, `fill="${INK}" font-weight="700"`))];
  g.push(t(P, ky + 34, 96, o.gross, `fill="${BL}" font-weight="800"`), t(W * 0.5, ky - 4, 30, o.zeile1, `fill="${INK}" font-weight="700"`), t(W * 0.5, ky + 40, 30, o.zeile2, `fill="${MU}"`));
  T.forEach(v => g.push(`<line x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}" stroke="#DDD8CE" stroke-width="2"/>`, t(L - 16, y(v) + 9, 26, fmtAchse(v), `fill="${MU}" text-anchor="end"`)));
  g.push(t(L - 16, top - 6, 22, 'mm', `fill="${MU}" text-anchor="end"`));
  for (let m = 0; m < 12; m++) { const i = Math.round(tageZw('2024-01-01', `2024-${String(m + 1).padStart(2, '0')}-01`) * (n - 1) / 365); g.push(t(x(i) + 4, U + 40, 26, 'JFMAMJJASOND'[m], `fill="${MU}"`)); }
  if (oben.length > 1) g.push(`<path d="M${oben.join('L')}L${unten.join('L')}Z" fill="${BAND}" opacity="0.85"/>`);
  g.push(`<path d="${pfad(o.mit)}" fill="none" stroke="#3D4652" stroke-width="5" stroke-dasharray="11 7"/>`, `<path d="${pfad(o.a)}" fill="none" stroke="${BL}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (li >= 0) g.push(`<circle cx="${x(li)}" cy="${y(o.a[li])}" r="15" fill="${BL}" stroke="#fff" stroke-width="5"/>`);
  if (o.markierung && li >= 0) { // z. B. «125 Tage trockenstes Jahr»
    const a = o.markierung.von, b = li, ya = U - 70;
    g.push(`<path d="M${x(a)} ${ya}V${y(o.a[a]) + 14}M${x(b)} ${ya}V${y(o.a[b]) + 18}" stroke="${BL}" stroke-width="3" stroke-dasharray="3 5"/>`,
      `<path d="M${x(a) + 12} ${ya - 7}L${x(a)} ${ya}L${x(a) + 12} ${ya + 7}M${x(a)} ${ya}H${x(b)}M${x(b) - 12} ${ya - 7}L${x(b)} ${ya}L${x(b) - 12} ${ya + 7}" stroke="${BL}" stroke-width="3" fill="none"/>`,
      t((x(a) + x(b)) / 2, ya - 14, 22, o.markierung.text, `fill="${BL}" font-weight="700" text-anchor="middle"`), t(x(a), ya + 30, 22, o.markierung.vonText, `fill="${BL}" text-anchor="middle"`), t(x(b), ya + 30, 22, 'heute', `fill="${BL}" text-anchor="middle"`));
  }
  const lg = [[`<rect width="44" height="22" fill="${BAND}"/>`, o.refName.replace('Mittel', 'Spannweite')], [`<path d="M0 11H44" stroke="#3D4652" stroke-width="5" stroke-dasharray="11 7"/>`, o.refName], [`<path d="M0 11H44" stroke="${BL}" stroke-width="11" stroke-linecap="round"/>`, o.aName]];
  lg.forEach(([s, txt], i) => g.push(`<g transform="translate(${L + 20} ${top + 2 + i * 44})">${s}</g>`, t(L + 82, top + 22 + i * 44, 26, txt, `fill="${INK}"`)));
  g.push(t(P, H - 40, 22, o.fuss, `fill="${MU}"`), '</svg>');
  return g.join('');
}
async function svgZuPng(svg, breite, hoehe) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.decoding = 'async';
    await new Promise((ok, err) => { img.onload = ok; img.onerror = () => err(new Error('Bild konnte nicht gezeichnet werden')); img.src = url; });
    const c = document.createElement('canvas'); c.width = breite; c.height = hoehe; c.getContext('2d').drawImage(img, 0, 0, breite, hoehe);
    return await new Promise(ok => c.toBlob(ok, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
