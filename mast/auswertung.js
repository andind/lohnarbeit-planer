/* IM-Rindermast – Berechnungen (ohne Bildschirm). Grundlage sind nur die Belege und Wägungen, nichts wird doppelt gespeichert.
   tiereBauen(daten, cfg, heute) → alle Tiere mit Lebenslauf · kennzahlen(L) → Durchschnitte einer Gruppe · gruppieren(L, nach, cfg) */
'use strict';
const PS = L => L.reduce((s, x) => s + x, 0), schnitt = L => { const M = L.filter(x => x != null && !isNaN(x)); return M.length ? PS(M) / M.length : null; };
const ohneMwst = (b, satz) => b / (1 + (satz || 0) / 100);

// Abzüge einer Schlachtabrechnung auf die Tiere: Kosten je Stück gleichmässig, Beanstandungen auf das betroffene Tier
// (laut Beilage des Schlachthofs, sofern deren Summe mit der Abrechnung übereinstimmt, sonst gleichmässig)
function abzuege(b) {
  const n = b.tiere.length, je = b.posten.filter(p => p.n === n && !/konfiskat|haut/i.test(p.t)), rest = b.posten.filter(p => !je.includes(p)), R = PS(rest.map(p => p.betrag)), bf = b.befunde || {};
  const genau = Math.abs(PS(Object.values(bf).flat().map(x => x.b)) + R) < 0.021, satz = rest[0]?.mwst ?? 2.6, A = {};
  b.tiere.forEach(t => {
    const r = genau ? -PS((bf[t.om] || []).map(x => x.b)) : R / n;
    A[t.om] = { inkl: PS(je.map(p => p.betrag)) / n + r, exkl: PS(je.map(p => ohneMwst(p.betrag, p.mwst))) / n + ohneMwst(r, satz), befund: bf[t.om] || [], kosten: PS(je.map(p => p.betrag)) / n, beanst: r };
  });
  return { A, genau: genau || !rest.length };
}

const MIN_TAGE = 150; // Mindestdauer auf dem Betrieb: bei Tieren im Stall, die noch nicht so lange da sind, steht ein Hinweis
const SCHAETZ_TAGE = 14; // Zunahme aus einem geschätzten Gewicht erst über so viele Tage, sonst verfälscht schon ein kleiner Schätzfehler sie stark
function tiereBauen(D, cfg, heute) {
  const M = new Map(), T = om => { if (!M.has(om)) M.set(om, { om, id: om, kurz: om.split('.')[2], W: [], rasse: '', geb: '' }); return M.get(om); };
  const lebt = L => (L || []).filter(x => !x.del), geld = (b, satz) => cfg.inkl ? b : ohneMwst(b, satz);
  const waeg = lebt(D.waegungen).sort((a, b) => a.datum.localeCompare(b.datum)), letzte = waeg[waeg.length - 1];
  const TW = [...new Set(waeg.flatMap(w => [w.datum, ...w.historie.map(h => h.d)]))], tag = d => TW.find(x => Math.abs(tageZw(x, d)) <= 3) || d; // Granovit zählt über die Zeitumstellung einen Tag zu wenig
  for (const w of waeg) for (const x of w.tiere) {
    const t = T(x.om); t.rasse = x.rasse || t.rasse; t.geb = t.geb || (x.alter ? tagPlus(w.datum, -x.alter) : ''); if (x.einst) t.einst = x.einst;
    t.W.push({ d: w.datum, kg: x.kg, tzw: x.tzw || null, tax: x.tax || '', gruppe: x.gruppe, bem: x.bem || '' });
    // Vorherige und erste Wägung stehen auch im Rapport – nützlich, wenn der ältere Rapport nicht eingelesen ist
    if (x.lkg && x.tage) t.W.push({ d: tag(tagPlus(w.datum, -x.tage)), kg: x.lkg, ab: true });
    if (x.tageE > x.tage) t.W.push({ d: tag(tagPlus(w.datum, -x.tageE)), kg: Math.round(x.kg - x.tzwE * x.tageE / 1000), ab: true });
  }
  for (const b of lebt(D.belege)) {
    if (b.art === 'kauf') { const z = PS(b.posten.map(p => geld(p.betrag, p.mwst))) / (b.tiere.length || 1); b.tiere.forEach(x => { const t = T(x.om); t.kauf = { d: b.lief, nr: b.nr, bid: b.id, kg: x.kg, preis: x.preis, betrag: geld(x.betrag, x.mwst) + z, garantie: x.garantie }; }); }
    if (b.art === 'gutschrift') b.tiere.forEach(x => { T(x.om).abg = { d: b.lief, grund: 'Rückvergütung', nr: b.nr, bid: b.id, betrag: geld(x.betrag, x.mwst) }; });
    if (b.art === 'schlacht') {
      const { A } = abzuege(b);
      b.tiere.forEach(x => { const a = A[x.om], ab = cfg.inkl ? a.inkl : a.exkl, br = geld(x.betrag, x.mwst), pr = geld(x.praemie || 0, x.mwst); T(x.om).schl = { d: b.lief, nr: b.nr, bid: b.id, ort: b.ort, tax: x.tax, sg: x.kg, preis: x.preis, bez: x.bez, grund: br, praemie: pr, abzug: ab, erloes: br + pr + ab, befund: a.befund, alter: b.alter?.[x.om] }; });
    }
  }
  for (const h of lebt(D.tiere)) { // von Hand ergänzt: gilt nur, wo kein Beleg vorliegt
    const t = T(h.id); t.hand = h; t.bem = h.bem || '';
    if (!t.kauf && (h.kDatum || h.kBetrag != null)) t.kauf = { d: h.kDatum || t.einst || '', kg: h.kKg ?? null, betrag: h.kBetrag != null ? geld(h.kBetrag, 2.6) : null, hand: true };
    if (!t.schl && !t.abg && h.aDatum) { if (h.aArt === 'geschlachtet') t.schl = { d: h.aDatum, ort: '', tax: '', sg: h.aKg ?? null, erloes: h.aBetrag != null ? geld(h.aBetrag, 2.6) : null, abzug: 0, praemie: 0, befund: [], hand: true }; else t.abg = { d: h.aDatum, grund: h.aArt || 'Abgang', betrag: h.aBetrag != null ? geld(h.aBetrag, 2.6) : 0, hand: true }; }
  }
  for (const t of M.values()) {
    const weg = t.schl?.d || t.abg?.d || '9'; (t.hand?.sw || []).forEach(x => { if (x.d <= weg) t.W.push({ d: x.d, kg: x.kg, sch: true }); }); // Schätzungen: am gleichen Tag gilt die echte Wägung
    const rang = w => w.sch ? 2 : w.ab ? 1 : 0, E = new Map(); t.W.sort((a, b) => rang(a) - rang(b)).forEach(w => { if (!E.has(w.d)) E.set(w.d, w); }); t.W = [...E.values()].sort((a, b) => a.d.localeCompare(b.d));
    const e = t.W[0], l = t.W[t.W.length - 1], v = t.W[t.W.length - 2]; t.l = l || null;
    t.start = t.kauf?.d || t.einst || ''; t.rasse = t.rasse || 'unbekannt';
    if (!t.geb && t.schl?.alter) t.geb = tagPlus(t.schl.d, -t.schl.alter);
    if (l?.sch) l.tax = t.W.filter(w => w.tax).pop()?.tax || ''; // Taxierung der letzten echten Wägung gilt weiter
    const zun = (a, b) => b.tzw ?? (a ? (b.kg - a.kg) / tageZw(a.d, b.d) * 1000 : null), kurz = l?.sch && v && tageZw(v.d, l.d) < SCHAETZ_TAGE; // Schätzung kurz nach einer Wägung: die bisherige Zunahme gilt weiter
    t.tzwL = !l ? null : kurz ? zun(t.W[t.W.length - 3], v) : zun(v, l); t.tzw = l && e !== l ? (l.kg - e.kg) / tageZw(e.d, l.d) * 1000 : null;
    const ende = t.schl?.d || t.abg?.d;
    t.status = t.schl ? 'geschlachtet' : t.abg ? 'abgang' : letzte && !(t.l?.d >= letzte.datum) && (!t.start || t.start <= letzte.datum) ? 'offen' : 'stall';
    const bis = ende || (t.status === 'stall' ? heute : t.l?.d || '');
    t.tage = t.start && bis ? tageZw(t.start, bis) : null; t.alter = t.geb && bis ? tageZw(t.geb, bis) : null;
    t.voll = t.status === 'stall' && t.tage != null && t.tage < MIN_TAGE ? tagPlus(t.start, MIN_TAGE) : ''; // Tag, an dem die Mindestdauer erreicht ist
    const wg = t.W.filter(w => w.gruppe).pop(); t.grpW = wg?.gruppe || ''; t.grpD = wg?.d || ''; // Gruppennummer der letzten Wägung
    t.gruppe = t.hand?.grp && t.grpD <= (t.hand.grpAb || '') ? t.hand.grp : t.grpW; // von Hand geändert: gilt bis zur nächsten Wägung
    if (l && t.status !== 'offen' && bis >= l.d) t.kgBis = l.kg + (t.tzwL ?? 0) * tageZw(l.d, bis) / 1000; // geschätztes Lebendgewicht (letzte Zunahme weitergerechnet)
    if (t.schl) {
      const s = t.schl; t.nettoZ = s.sg && t.alter ? s.sg / t.alter * 1000 : null; t.ausb = s.sg && t.kgBis && t.tzwL != null && !l?.sch ? s.sg / t.kgBis * 100 : null; t.erlKg = s.sg && s.erloes != null ? s.erloes / s.sg : null;
    }
    t.kosten = (cfg.kostenTag || 0) * (t.tage || 0) + (cfg.kostenTier || 0);
    const erl = t.schl ? t.schl.erloes : t.abg ? t.abg.betrag : null;
    t.marge = erl != null && t.kauf?.betrag != null ? erl - t.kauf.betrag - t.kosten : null;
    if (t.status === 'stall' && letzte && t.tzwL && t.W.some(w => w.d === letzte.datum && !w.sch)) { const p = letzte.prog?.[t.om] || {}; t.p300 = p[300] === 'ueber' ? letzte.datum : p[300] || ''; t.p320 = p[320] === 'ueber' ? letzte.datum : p[320] || ''; }
  }
  return [...M.values()];
}

function kennzahlen(L) { // Durchschnitte der geschlachteten Tiere; margeSum zählt auch Abgänge (verendet, rückvergütet)
  const G = L.filter(t => t.schl), a = L.filter(t => t.marge != null), m = a.filter(t => t.schl), s = f => schnitt(G.map(f)), P = G.filter(t => t.schl.sg && t.schl.erloes != null), kg = PS(P.map(t => t.schl.sg)), tg = PS(m.map(t => t.tage || 0));
  return { n: G.length, sg: s(t => t.schl.sg), alter: s(t => t.alter), tage: s(t => t.tage), tzw: s(t => t.tzw), nettoZ: s(t => t.nettoZ), ausb: s(t => t.ausb), preis: PS(P.map(t => t.schl.preis ? t.schl.sg : 0)) ? PS(P.map(t => (t.schl.preis || 0) * t.schl.sg)) / PS(P.map(t => t.schl.preis ? t.schl.sg : 0)) : null, erlKg: kg ? PS(P.map(t => t.schl.erloes)) / kg : null, erloes: s(t => t.schl.erloes), abzug: s(t => t.schl.hand ? null : t.schl.abzug), beanst: G.filter(t => t.schl.befund.length).length,
    nM: m.length, kauf: schnitt(m.map(t => t.kauf.betrag)), marge: schnitt(m.map(t => t.marge)), nA: a.length, margeSum: PS(a.map(t => t.marge)), margeTag: tg ? PS(m.map(t => t.marge)) / tg : null };
}
const dtKurz = d => d ? `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '';
const NACH = {
  durchgang: ['Durchgang', t => t.start, dtKurz], lieferung: ['Schlachtung', t => t.schl?.d, dtKurz], ort: ['Schlachthof', t => t.schl?.ort || 'unbekannt'], rasse: ['Rasse', t => t.rasse],
  tax: ['Fleischigkeit', t => t.schl?.tax?.replace(/\d/g, '') || 'unbekannt'], fett: ['Fettklasse', t => t.schl?.tax?.replace(/\D/g, '') || 'unbekannt'],
  gewicht: ['Schlachtgewicht', (t, c) => { const s = t.schl?.sg, g = c.sgMax; return s == null ? '' : s > g ? `4|über ${g} kg` : s >= g - 20 ? `3|${g - 20} bis ${g} kg` : s >= g - 40 ? `2|${g - 40} bis ${g - 20} kg` : `1|unter ${g - 40} kg`; }, k => k.split('|')[1] || 'unbekannt']
};
function gruppieren(L, nach, cfg) {
  const [, f, name = x => x] = NACH[nach], M = new Map();
  L.forEach(t => { const k = f(t, cfg) || ''; if (!M.has(k)) M.set(k, []); M.get(k).push(t); });
  const ord = nach === 'tax' ? x => 'C H +T T -T A X'.split(' ').indexOf(x) : null;
  return [...M].sort((a, b) => ord ? ord(a[0]) - ord(b[0]) : a[0].localeCompare(b[0], 'de')).map(([k, X]) => ({ k, name: name(k) || 'unbekannt', T: X, z: kennzahlen(X), ein: X.length, stall: X.filter(t => t.status === 'stall').length, abg: X.filter(t => t.status === 'abgang').length, offen: X.filter(t => t.status === 'offen').length }));
}

/* ================= Schlachtplanung =================
   schlachtModell(T, cfg) lernt aus den eigenen Schlachtabrechnungen: Ausbeute je Fleischigkeit (letzte Taxierung vor der Schlachtung), Erlös pro kg
   und Preisabzug für zu schwere Tiere. prognose(t, d, M, cfg) = Gewicht und Erlös eines Tiers, wenn es am Tag d geschlachtet wird. */
const GEGLAETTET = 3; // so viele gedachte Durchschnittstiere zählen je Klasse mit, damit einzelne Tiere den Wert nicht verzerren
function schlachtModell(T, cfg) {
  const G = T.filter(t => t.schl && t.ausb), kl = t => t.l?.tax || '', je = (L, f) => { // Mittel je Klasse, bei wenigen Tieren Richtung Gesamtmittel
    const m = schnitt(L.map(f)); return (tax, ohne) => { const X = L.filter(t => t !== ohne && tax && kl(t) === tax), M = ohne ? schnitt(L.filter(t => t !== ohne).map(f)) : m; return M == null ? null : (PS(X.map(f)) + GEGLAETTET * M) / (X.length + GEGLAETTET); };
  };
  const ausb = je(G, t => t.ausb), P = T.filter(t => t.schl?.sg && t.schl.erloes != null), neu = P.map(t => t.schl.d).sort().pop(), J = P.filter(t => t.schl.d >= tagPlus(neu, -180));
  const D = []; // Preisabzug über dem oberen Schlachtgewicht: gleiche Lieferung, gleiche Fleischigkeit
  for (const t of P) if (t.schl.sg > cfg.sgMax && t.schl.preis) {
    const f = x => x.schl.tax.replace(/\d/g, ''), V = P.filter(x => x.schl.nr === t.schl.nr && x.schl.preis && x.schl.sg <= cfg.sgMax && f(x) === f(t)); if (V.length) D.push(schnitt(V.map(x => x.schl.preis)) - t.schl.preis);
  }
  const abz = Math.max(0, schnitt(D) || 0), S = T.filter(t => t.status === 'stall' && t.tzwL && !t.l.sch);
  return { n: G.length, ausb, erlKg: je(J.filter(t => t.schl.sg <= cfg.sgMax), t => t.erlKg), abzug: cfg.inkl ? abz : ohneMwst(abz, 2.6), nAbzug: D.length, zunahme: schnitt(S.map(t => t.tzwL)),
    fehler: G.length > 2 ? schnitt(G.map(t => Math.abs(t.schl.sg - ausb(kl(t), t) * t.kgBis / 100))) : null }; // jedes Tier aus den übrigen vorausgesagt
}
function prognose(t, d, M, cfg) {
  const z = t.tzwL || M.zunahme, a = M.ausb(t.l?.tax), kg = t.l && z ? t.l.kg + z * tageZw(t.l.d, d) / 1000 : null; if (kg == null || a == null) return null;
  const sg = kg * a / 100, e = M.erlKg(t.l.tax), schwer = sg > cfg.sgMax;
  return { kg, sg, erloes: e == null ? null : sg * (e - (schwer ? M.abzug : 0)), schwer, leicht: sg < cfg.sgZiel - 20, unsicher: !t.tzwL || !!t.l.sch };
}
const schlachtTag = kw => tagPlus(kw, 2); // gerechnet wird auf den Mittwoch der Woche
function reifWoche(t, M, cfg, heute) { // Woche (Montag), in der das Tier das Zielgewicht erreicht, frühestens diese Woche
  const z = t.tzwL || M.zunahme, a = M.ausb(t.l?.tax); if (!t.l || !(z > 0) || !a) return '';
  const m = montag(tagPlus(t.l.d, Math.round((cfg.sgZiel / a * 100 - t.l.kg) / z * 1000))), h = montag(heute); return m < h ? h : m;
}
// Gruppen { id, kw (Montag), bem, tiere: [Ohrmarken] } und eigene Reihenfolge { id: 'reihe', tiere } → jedes Tier genau einmal
function planBauen(gruppen, T, reif = () => '') {
  const L = (gruppen || []).filter(g => !g.del), M = new Map(T.map(t => [t.om, t])), wo = new Map();
  L.filter(g => g.id !== 'reihe').sort((a, b) => (b.upd || 0) - (a.upd || 0)).forEach(g => g.tiere.forEach(om => { if (M.has(om) && !wo.has(om)) wo.set(om, g.id); })); // auf zwei Geräten verschieden eingeteilt: die neuere Gruppe gilt
  const G = L.filter(g => g.id !== 'reihe').map(g => { const X = [...new Set(g.tiere)].filter(om => wo.get(om) === g.id).map(om => M.get(om)); return { ...g, T: X, fertig: X.length > 0 && X.every(t => t.schl || t.abg) }; }).sort((a, b) => a.kw.localeCompare(b.kw) || a.id.localeCompare(b.id));
  const R = new Map((L.find(g => g.id === 'reihe')?.tiere || []).map((om, i) => [om, i])), s = t => reif(t) || '9999';
  const F = T.filter(t => t.status === 'stall' && !wo.has(t.om)), frei = F.filter(t => R.has(t.om)).sort((a, b) => R.get(a.om) - R.get(b.om));
  F.filter(t => !R.has(t.om)).sort((a, b) => s(a).localeCompare(s(b)) || (b.kgBis || 0) - (a.kgBis || 0) || a.om.localeCompare(b.om)).forEach(t => { // noch ohne eigenen Platz: nach Schlachtreife einreihen
    const i = frei.findIndex(x => s(x) > s(t)); frei.splice(i < 0 ? frei.length : i, 0, t);
  });
  return { G, frei };
}
// Tiere oms in die Liste ziel ('reihe' oder Gruppe) vor das Tier vor setzen (ohne vor: ans Ende) → geänderte Datensätze
function planVerschieben(P, oms, ziel, vor) {
  const W = new Set(oms), rein = L => { const R = L.filter(om => !W.has(om)); let i = -1; if (vor) for (let k = L.indexOf(vor); k >= 0 && k < L.length; k++) if (!W.has(L[k])) { i = R.indexOf(L[k]); break; } R.splice(i < 0 ? R.length : i, 0, ...oms); return R; }, aus = [];
  for (const g of P.G) { const L = g.T.map(t => t.om), N = g.id === ziel ? rein(L) : L.filter(om => !W.has(om)); if (N.join() !== L.join()) { const { T, fertig, ...r } = g; aus.push({ ...r, tiere: N }); } }
  if (ziel === 'reihe') aus.push({ id: 'reihe', tiere: rein(P.frei.map(t => t.om)) });
  return aus;
}
