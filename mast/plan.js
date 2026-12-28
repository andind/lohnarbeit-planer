/* IM-Rindermast – Schlachtplan: eigene Reihenfolge der Tiere und Gruppen mit geplanter Kalenderwoche (Berechnung in auswertung.js).
   Verschieben: am Griff ⠿ ziehen (Maus und Finger), Pfeiltasten auf dem Griff, oder ankreuzen und Gruppe wählen. */
'use strict';
const WAHL = new Set(); // angekreuzte Tiere
const GSTATUS = { fehlt: ['fehlt', 'warn'], prov: ['provisorisch', 'info'], ang: ['angemeldet', 'ok'] }; // Status der Schlachtgruppe, ohne Angabe = fehlt
const gStatus = g => GSTATUS[g.status] || GSTATUS.fehlt;
let planZug = null; // laufendes Ziehen
const kwSpanne = kw => { const e = tagPlus(kw, 6); return `${kw.slice(8)}.${kw.slice(5, 7)}. bis ${fmtDate(e)}`; };
const SORTEN = { reif: ['Schlachtreife', t => t.reif || '9999', 1], kg: ['Gewicht', t => t.kgBis || 0, -1], zunahme: ['Zunahme', t => t.tzwL || 0, -1], tax: ['Taxierung', t => 'C H +T T -T A X'.split(' ').indexOf(t.l?.tax || '') + 1 || 99, 1], alter: ['Alter', t => t.alter || 0, -1], gruppe: ['Gruppe der Wägung', t => t.gruppe || '9', 1] };
function plan() { // Gruppen, freie Tiere und Schätzmodell zum aktuellen Stand
  const T = Store.tiere(), c = Store.cfg(), M = schlachtModell(T, c), heute = todayIso();
  T.forEach(t => { if (t.status === 'stall') t.reif = reifWoche(t, M, c, heute); });
  const P = planBauen(Store.data.gruppen, T, t => t.reif), wo = new Map(P.G.flatMap(g => g.T.map(t => [t.om, g])));
  return { ...P, T, M, c, heute, wo };
}
const planOffen = P => P.G.filter(g => !g.fertig);
const sgChip = (p, unter = true) => !p ? '' : `${chip(`${p.unsicher ? '≈ ' : ''}${fmtN(p.sg)} kg`, p.schwer ? 'warn' : p.leicht && unter ? 'info' : 'ok')}${p.schwer ? '<div class="nr">zu schwer</div>' : p.leicht && unter ? '<div class="nr">noch leicht</div>' : ''}`;
function gruppenSumme(g, P) { // Schätzung für die Tiere, die noch im Stall sind
  const L = g.T.filter(t => t.status === 'stall').map(t => prognose(t, schlachtTag(g.kw), P.M, P.c)).filter(Boolean);
  return { n: g.T.length, sg: schnitt(L.map(p => p.sg)), kg: PS(L.map(p => p.kg)), erloes: PS(L.map(p => p.erloes || 0)), schwer: L.filter(p => p.schwer).length, leicht: L.filter(p => p.leicht).length, frueh: g.T.filter(t => t.voll && schlachtTag(g.kw) < t.voll).length, ohne: g.T.filter(t => t.status === 'stall').length - L.length };
}
const griff = t => `<td class="cb"><button type="button" class="griff" data-griff="${esc(t.om)}" title="Ziehen oder mit den Pfeiltasten verschieben" aria-label="Tier ${esc(t.kurz)} verschieben">⠿</button></td>`;
const kreuz = t => `<td class="cb"><input type="checkbox" data-in="wahl" value="${esc(t.om)}" ${WAHL.has(t.om) ? 'checked' : ''} aria-label="Tier ${esc(t.kurz)} auswählen"></td>`;
const tierZelle = (t, am, zusatz = '') => `<td><button type="button" class="link" data-act="tier" data-id="${esc(t.om)}"><b>${esc(t.kurz)}</b></button><div class="nr">${esc(t.rasse)}</div>${jungHinweis(t, am)}${zusatz}</td><td class="c">${t.status === 'stall' ? `<button type="button" class="link grnr" data-act="nummer" data-id="${esc(t.om)}" aria-label="Gruppe von Tier ${esc(t.kurz)} ändern">${esc(t.gruppe || '–')}</button>` : esc(t.gruppe)}${grWar(t)}</td>`;
const grWar = t => t.gruppe !== t.grpW ? `<div class="nr" data-tip="Bei der letzten Wägung ${esc(grName(t.grpW))}, danach von Hand geändert">war ${esc(t.grpW || '–')}</div>` : '';
const wiegeZelle = t => `<td class="n">${t.l ? `${kgText(t)}<div class="nr">${istSchaetzung(t) ? 'geschätzt' : t.tzwL ? fmtN(t.tzwL) + ' g/Tag' : '1× gewogen'}</div>` : ''}</td>`;

// Schlachtprognose von Granovit, nur zur Information: Woche mit 300 kg bis Woche mit 320 kg Schlachtgewicht
const granovitTier = t => t.status === 'stall' && t.p300 ? `<div class="nr gran" data-tip="Schlachtprognose Granovit: 300 bis 320 kg Schlachtgewicht">Granovit ${kwText(t.p300)}${t.p320 && t.p320 !== t.p300 ? '–' + kwText(t.p320).slice(3) : ''}</div>` : '';
function granovitGruppe(g) {
  const S = g.T.filter(t => t.status === 'stall'), D = S.map(t => t.p300).filter(Boolean).map(montag).sort(), a = D[0], e = D[D.length - 1], ohne = S.length - D.length; if (!D.length) return '';
  return `<p class="nr">Granovit: 300 kg Schlachtgewicht ${a === e ? `in ${kwText(a)} (${kwSpanne(a)})` : `von ${kwText(a)} bis ${kwText(e)} (${fmtDate(a)} bis ${fmtDate(tagPlus(e, 6))})`}${ohne ? `, ${ohne} ${ohne === 1 ? 'Tier' : 'Tiere'} ohne Termin` : ''}</p>`;
}
const statusWahl = g => `<select class="input gstat ${gStatus(g)[1]}" data-in="gstatus" data-id="${esc(g.id)}" aria-label="Status der Gruppe ${kwText(g.kw)}">${Object.entries(GSTATUS).map(([k, v]) => `<option value="${k}" ${gStatus(g) === v ? 'selected' : ''}>${k === 'fehlt' ? 'Status fehlt' : v[0]}</option>`).join('')}</select>`;
function gruppeHtml(g, P) {
  const s = gruppenSumme(g, P), da = g.T.filter(t => t.status === 'stall'), vorbei = !g.fertig && g.kw < montag(P.heute), G = g.T.filter(t => t.schl), D = [...new Set(G.map(t => t.schl.d))].sort(), sg = schnitt(G.map(t => t.schl.sg));
  const zeile = (t, i) => {
    const p = t.status === 'stall' ? prognose(t, schlachtTag(g.kw), P.M, P.c) : null, k = t.schl, st = k ? `${chip('geschlachtet', 'done')}<div class="nr">${fmtDate(k.d)}</div>` : t.status === 'stall' ? '' : chip(t.abg ? t.abg.grund : 'Abrechnung fehlt', 'bad');
    return `<tr data-om="${esc(t.om)}">${g.fertig ? '' : kreuz(t) + griff(t)}<td class="n nr0">${i + 1}</td>${tierZelle(t, schlachtTag(g.kw), granovitTier(t))}${wiegeZelle(t)}<td class="hm">${esc(k?.tax || t.l?.tax || '')}</td><td class="n">${p ? sgChip(p) : k?.sg ? fmtN(k.sg, 1) + ' kg' : ''}${st}</td><td class="n hm">${k ? chf(k.erloes) : p?.erloes ? fmtN(p.erloes) : ''}</td></tr>`;
  };
  return `<div class="panel grp" data-ziel="${esc(g.id)}"><div class="gkopf"><h2>${kwText(g.kw)} <small>${kwSpanne(g.kw)}</small></h2>${vorbei ? chip('Woche vorbei', 'warn') : ''}${g.fertig ? '' : statusWahl(g)}<button type="button" class="btn small" data-act="gruppe" data-id="${esc(g.id)}">Bearbeiten</button>${da.length ? `<button type="button" class="btn small" data-act="liste" data-id="${esc(g.id)}">Drucken / Teilen</button>` : ''}</div>
    ${g.bem ? `<p>${esc(g.bem)}</p>` : ''}<p><b>${g.T.length} ${g.T.length === 1 ? 'Tier' : 'Tiere'}</b>${G.length ? ` · geschlachtet ${G.length}, am ${D.map(fmtDate).join(' und ')}, Ø ${fmtN(sg, 1)} kg, Erlös ${chf(PS(G.map(t => t.schl.erloes || 0)))}` : ''}${s.sg ? ` · ${G.length ? 'noch im Stall ' + da.length + ', ' : ''}Ø ${fmtN(s.sg)} kg Schlachtgewicht, zusammen ${fmtN(s.kg)} kg lebend, Erlös etwa Fr. ${fmtN(Math.round(s.erloes / 100) * 100)}` : ''}${s.schwer ? ' ' + chip(`${s.schwer} zu schwer`, 'warn') : ''}${s.leicht ? ' ' + chip(`${s.leicht} noch leicht`, 'info') : ''}${s.frueh ? ' ' + chip(`${s.frueh} unter ${MIN_TAGE} Tagen`, 'warn') : ''}</p>${granovitGruppe(g)}
    <div class="tw"><table class="dtab"><thead><tr>${g.fertig ? '' : '<th class="cb"></th><th class="cb"></th>'}<th class="n nr0">Nr.</th><th>Tier</th><th class="c" data-tip="Gruppennummer aus der letzten Wägung. Nummer anklicken = ändern">Gr.</th><th class="n">Gewogen</th><th class="hm">Tax.</th><th class="n">SG ${g.fertig ? '' : kwText(g.kw)}</th><th class="n hm">Erlös</th></tr></thead><tbody data-liste="${esc(g.id)}">${g.T.map(zeile).join('') || '<tr class="leer"><td colspan="9">Tiere hierher ziehen</td></tr>'}</tbody></table></div></div>`;
}
function viewPlan() {
  const P = plan(), f = App.f, c = P.c, kopf = `<h1>Schlachtplan</h1><button type="button" class="btn" data-act="kalender" title="Kalender mit Kalenderwochen öffnen"><span class="hide-sm">Heute</span>${kwText(P.heute)} · ${fmtDate(P.heute)}</button>`, tb = kopf + '<button class="btn primary" data-act="gruppeNeu">+ Neue Gruppe</button>';
  if (!P.T.length) return { tb: kopf, html: `<p class="empty">${leerText}</p>` };
  const imPlan = new Set([...P.frei, ...planOffen(P).flatMap(g => g.T)].map(t => t.om)); [...WAHL].forEach(om => { if (!imPlan.has(om)) WAHL.delete(om); });
  const W = f.bisW ?? '12', bis = W ? montag(tagPlus(P.heute, 7 * W)) : '9999', L = P.frei.filter(t => t.reif && t.reif <= bis), offen = planOffen(P), alt = P.G.filter(g => g.fertig).reverse();
  const zeile = t => { const p = prognose(t, P.heute, P.M, c), gr = fenster(t); return `<tr data-om="${esc(t.om)}">${kreuz(t)}${griff(t)}<td class="n nr0">${P.frei.indexOf(t) + 1}</td>${tierZelle(t)}${wiegeZelle(t)}<td class="hm">${esc(t.l?.tax || '')}</td><td class="n hm">${p ? (p.unsicher ? '≈ ' : '') + fmtN(p.sg) + ' kg' : ''}</td><td><b>${t.tzwL && !istSchaetzung(t) ? '' : '≈ '}${kwText(t.reif)}</b>${t.p300 ? `<div class="nr">Granovit ${esc(gr)}</div>` : ''}</td></tr>`; };
  const wahl = WAHL.size ? `<div class="wahl"><b>${WAHL.size} ausgewählt</b><select class="input" data-in="wohin" aria-label="Verschieben nach"><option value="">Verschieben nach…</option>${offen.map(g => `<option value="${esc(g.id)}">Gruppe ${kwText(g.kw)}${g.bem ? ', ' + esc(g.bem) : ''} (${g.T.length})</option>`).join('')}<option value="neu">Neue Gruppe…</option><option value="reihe">Noch nicht eingeteilt</option></select><button type="button" class="btn small" data-act="nummer">Gruppennummer ändern</button><button type="button" class="btn small" data-act="wahlLeer">Auswahl aufheben</button></div>` : '';
  const M = P.M, grund = M.n ? `Schlachtgewicht = letzte Wägung plus Tageszunahme bis Mitte der Woche, mal Ausbeute deiner ${M.n} geschlachteten Tiere je Taxierung (C ${fmtN(M.ausb('C'), 1)} %, H ${fmtN(M.ausb('H'), 1)} %, +T ${fmtN(M.ausb('+T'), 1)} %).${M.fehler ? ` Bei diesen Tieren lag die Schätzung im Mittel ${fmtN(M.fehler)} kg daneben.` : ''} ${M.nAbzug ? `Über ${fmtN(c.sgMax)} kg gab es im Mittel Fr. ${chf(M.abzug)} weniger pro kg, das ist beim Erlös eingerechnet.` : ''} «≈» heisst: Gewicht geschätzt, oder erst einmal gewogen und mit der mittleren Zunahme der Herde gerechnet. Schlachtreif heisst ${fmtN(c.sgZiel)} kg Schlachtgewicht (änderbar unter Mehr). Erlös ${mwstText()}, mit Prämie und nach Abzügen.` : 'Für die Schätzung des Schlachtgewichts braucht es Schlachtabrechnungen von Tieren, die vorher gewogen wurden. Reihenfolge und Gruppen gehen auch ohne.';
  return { tb, html: `<div class="cols plan"><div class="panel" data-ziel="reihe"><div class="gkopf"><h2>Noch nicht eingeteilt <small>${L.length}${L.length < P.frei.length ? ` von ${P.frei.length}` : ''} Tiere</small></h2></div>
      ${P.frei.length ? `<div class="chips grzahl">${zaehlen(P.frei).map(([n, x]) => { const k = L.filter(t => t.gruppe === n).length; return `<span class="chip">${esc(grName(n))}: <b>${x}</b> ${x === 1 ? 'Tier' : 'Tiere'}${k < x ? ` (${k} angezeigt)` : ''}</span>`; }).join('')}</div>` : ''}
      <div class="filters"><select class="input" data-in="bisW" aria-label="Schlachtreif bis">${[['4', 'Reif in 4 Wochen'], ['8', 'Reif in 8 Wochen'], ['12', 'Reif in 12 Wochen'], ['20', 'Reif in 20 Wochen'], ['', 'Alle Tiere']].map(([v, l]) => `<option value="${v}" ${W === v ? 'selected' : ''}>${l}</option>`).join('')}</select><select class="input" data-in="ordnen" aria-label="Neu ordnen"><option value="">Neu ordnen nach…</option>${Object.entries(SORTEN).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></div>
      <div class="tw"><table class="dtab"><thead><tr><th class="cb"></th><th class="cb"></th><th class="n nr0">Nr.</th><th>Tier</th><th class="c" data-tip="Gruppennummer aus der letzten Wägung. Nummer anklicken = ändern">Gr.</th><th class="n">Gewogen</th><th class="hm">Tax.</th><th class="n hm">SG heute</th><th>Schlachtreif</th></tr></thead><tbody data-liste="reihe">${L.map(zeile).join('') || `<tr class="leer"><td colspan="9">${P.frei.length ? 'In dieser Zeit wird kein weiteres Tier schlachtreif.' : 'Alle Tiere sind eingeteilt.'}</td></tr>`}</tbody></table></div></div>
    <div>${offen.map(g => gruppeHtml(g, P)).join('') || '<div class="panel"><h2>Noch keine Gruppe</h2><p>Mit «+ Neue Gruppe» eine Kalenderwoche wählen. Das Programm schlägt die Tiere vor, die dann schlachtreif sind.</p></div>'}
    ${alt.length ? `<details class="alt" ${f.altAuf ? 'open' : ''}><summary>Geschlachtete Gruppen (${alt.length})</summary>${alt.map(g => gruppeHtml(g, P)).join('')}</details>` : ''}</div></div><p class="erkl">${grund}</p>${wahl}` };
}

/* ---------- Kalender mit Kalenderwochen ---------- */
const KAL_MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const monatPlus = (m, n) => { const x = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n; return `${Math.floor(x / 12)}-${pad(x % 12 + 1)}`; };
function monatsWochen(m) { // Montage aller Wochen, die Tage dieses Monats enthalten
  const W = [], ende = monatPlus(m, 1) + '-01'; for (let k = montag(m + '-01'); k < ende; k = tagPlus(k, 7)) W.push(k); return W;
}
function monatHtml(m, heute, G) {
  const zeile = k => {
    const tage = Array.from({ length: 7 }, (_, i) => tagPlus(k, i)), g = G.filter(x => x.kw === k);
    return `<tr class="${k === montag(heute) ? 'jetzt' : ''}"><th scope="row">${kwText(k)}</th>${tage.map(d => `<td class="${d.slice(0, 7) !== m ? 'fremd' : ''}${d === heute ? ' heute' : ''}"${d === heute ? ' aria-current="date"' : ''}><span>${+d.slice(8)}</span></td>`).join('')}<td class="kgr">${g.map(x => `<button type="button" class="chip ${x.fertig ? 'done' : gStatus(x)[1]}" data-act="gruppe" data-id="${esc(x.id)}" title="Schlachtgruppe ${kwText(x.kw)}, ${x.fertig ? 'geschlachtet' : 'Status ' + gStatus(x)[0]}">${x.T.length} ${x.T.length === 1 ? 'Tier' : 'Tiere'}</button>`).join('')}</td></tr>`;
  };
  return `<div><h3>${KAL_MONATE[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}</h3><table class="kal"><thead><tr><th>Woche</th>${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(t => `<th>${t}</th>`).join('')}<th></th></tr></thead><tbody>${monatsWochen(m).map(zeile).join('')}</tbody></table></div>`;
}
function kalenderDlg(ab) { // drei Monate, blättern um je einen
  const P = plan(), m = ab || P.heute.slice(0, 7), b = (n, t, l) => `<button type="button" class="btn" data-act="kalender" data-id="${n}" aria-label="${l}">${t}</button>`;
  openDlg(`Heute ${kwText(P.heute)} (${kwSpanne(montag(P.heute))})`, `<div class="kals">${[0, 1, 2].map(n => monatHtml(monatPlus(m, n), P.heute, P.G)).join('')}</div>`,
    `${b(monatPlus(m, -1), '‹ Zurück', 'Einen Monat zurück')}${b(P.heute.slice(0, 7), 'Heute', 'Zum aktuellen Monat')}${b(monatPlus(m, 1), 'Weiter ›', 'Einen Monat weiter')}<span class="spacer"></span><button type="button" class="btn hm" data-act="dlgClose">Schliessen</button>`, { wide: true });
}

/* ---------- Gruppe anlegen und bearbeiten ---------- */
function gruppeDlg(id, vorwahl) {
  const P = plan(), g = P.G.find(x => x.id === id), h = montag(P.heute), fest = g ? g.T.filter(t => t.status !== 'stall') : [];
  const vor = (vorwahl || []).map(om => P.T.find(t => t.om === om)).filter(t => t?.status === 'stall'), X = [...(g ? g.T.filter(t => t.status === 'stall') : vor), ...P.frei.filter(t => !vor.includes(t))];
  const belegt = new Set(planOffen(P).map(x => x.kw)), R = P.frei.map(t => t.reif).filter(Boolean).sort();
  const start = g?.kw || (vor.length ? vor.map(t => t.reif).filter(Boolean).sort()[Math.floor((vor.length - 1) / 2)] : R.find(k => !belegt.has(k))) || h, K = [...new Set([...Array.from({ length: 40 }, (_, i) => tagPlus(h, 7 * i)), start])].sort();
  const an = new Set((g ? g.T : vor).map(t => t.om)); let selbst = !!g || vor.length > 0; // vorschlagen nur, bis etwas von Hand gewählt ist
  openDlg(g ? `Gruppe ${kwText(g.kw)}` : 'Neue Schlachtgruppe', `<div class="two gfeld"><label class="fld"><span>Geplante Kalenderwoche</span><select class="input" name="kw">${K.map(k => `<option value="${k}" ${k === start ? 'selected' : ''}>${kwText(k)} (${kwSpanne(k)})</option>`).join('')}</select></label><label class="fld"><span>Bemerkung</span><input class="input" name="bem" value="${esc(g?.bem || '')}" placeholder="z. B. Schlachthof"></label></div><div id="gWahl"></div>`,
    `${g ? `<button type="button" class="btn danger" data-act="gruppeDel" data-id="${esc(g.id)}">Löschen</button>` : ''}<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Speichern</button>`, { wide: true, onSubmit: fd => {
      const neu = X.filter(t => an.has(t.om)).map(t => t.om), z = g?.id || 'g-' + Date.now().toString(36), A = new Set(neu);
      const L = [...(g ? g.T.map(t => t.om).filter(om => A.has(om) || fest.some(t => t.om === om)) : []), ...neu.filter(om => !g?.T.some(t => t.om === om))];
      const alt = g ? Store.get('gruppen', g.id) : { id: z }; WAHL.clear();
      Store.putMany('gruppen', [...planVerschieben(P, neu, z).filter(r => r.id !== z), { ...alt, kw: fd.get('kw'), bem: (fd.get('bem') || '').trim(), tiere: L }], { silent: true });
    } });
  const kw = $('#dlgForm [name=kw]');
  const zeigen = () => {
    const d = schlachtTag(kw.value), Q = new Map(X.map(t => [t.om, prognose(t, d, P.M, P.c)]));
    if (!selbst) { an.clear(); P.frei.forEach(t => { if (Q.get(t.om)?.sg >= P.c.sgZiel - 10) an.add(t.om); }); }
    const S = X.filter(t => an.has(t.om)).map(t => Q.get(t.om)).filter(Boolean), sc = $('#gWahl .dscroll')?.scrollTop || 0;
    $('#gWahl').innerHTML = `<p><b>${an.size} Tiere gewählt</b>${S.length ? `, Ø ${fmtN(schnitt(S.map(p => p.sg)))} kg Schlachtgewicht, Erlös etwa Fr. ${fmtN(Math.round(PS(S.map(p => p.erloes || 0)) / 100) * 100)}` : ''}${selbst ? '' : `. <span class="muted">Vorschlag: alle Tiere ab ${fmtN(P.c.sgZiel - 10)} kg.</span>`}</p>
      ${fest.length ? `<p class="muted">Bereits weg und fest in der Gruppe: ${fest.map(t => esc(t.kurz)).join(', ')}</p>` : ''}
      <div class="dscroll"><table class="dtab"><thead><tr><th class="cb"></th><th>Tier</th><th class="c" data-tip="Gruppennummer aus der letzten Wägung">Gr.</th><th class="n">Gewogen</th><th class="hm">Tax.</th><th class="n">SG ${kwText(kw.value)}</th><th class="n hm">Erlös</th><th>Schlachtreif</th></tr></thead><tbody>${X.map(t => { const p = Q.get(t.om); return `<tr><td class="cb"><input type="checkbox" value="${esc(t.om)}" ${an.has(t.om) ? 'checked' : ''} aria-label="Tier ${esc(t.kurz)}"></td><td><b>${esc(t.kurz)}</b><div class="nr">${esc(t.rasse)}</div>${jungHinweis(t, d)}</td><td class="c">${esc(t.gruppe)}${grWar(t)}</td>${wiegeZelle(t)}<td class="hm">${esc(t.l?.tax || '')}</td><td class="n">${sgChip(p)}</td><td class="n hm">${p?.erloes ? fmtN(p.erloes) : ''}</td><td>${kwText(t.reif)}</td></tr>`; }).join('')}</tbody></table></div>`;
    $('#gWahl .dscroll').scrollTop = sc;
  };
  kw.onchange = zeigen;
  $('#gWahl').onchange = ev => { const x = ev.target; selbst = true; if (x.checked) an.add(x.value); else an.delete(x.value); zeigen(); $(`#gWahl input[value="${x.value}"]`)?.focus(); };
  zeigen();
}
async function gruppeLoeschen(id) {
  const g = plan().G.find(x => x.id === id); if (!g) return;
  if (await frage(`Gruppe ${kwText(g.kw)} mit ${g.T.length} Tieren löschen? Die Tiere im Stall sind danach wieder «Noch nicht eingeteilt».`, { ok: 'Ja, löschen', gefahr: true })) { Store.remove('gruppen', id); closeDlg(); }
}
function planSetzen(oms, ziel, vor) {
  const R = planVerschieben(plan(), oms, ziel, vor); if (R.length) Store.putMany('gruppen', R, { silent: true }); App.render();
}
async function planOrdnen(k) {
  const P = plan(), [name, f, r] = SORTEN[k];
  if (Store.get('gruppen', 'reihe') && !await frage(`Alle noch nicht eingeteilten Tiere nach «${name}» ordnen? Deine eigene Reihenfolge wird ersetzt.`, { ok: 'Neu ordnen' })) { App.render(); return; }
  const L = [...P.frei].sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * r; }); Store.put('gruppen', { id: 'reihe', tiere: L.map(t => t.om) });
}
function planExcel(r) {
  const P = plan(), Z = (g, t, i) => { const p = t.status === 'stall' ? prognose(t, schlachtTag(g ? g.kw : P.heute), P.M, P.c) : null; return [g ? kwText(g.kw) : 'nicht eingeteilt', g ? fmtDate(g.kw) : '', !g ? '' : g.fertig ? 'geschlachtet' : gStatus(g)[0], g?.bem || '', i + 1, t.om, t.rasse, t.gruppe, fmtDate(t.voll), fmtDate(t.l?.d), r(t.l?.kg, 0), r(t.tzwL, 0), t.l?.tax || '', istSchaetzung(t) ? 'ja' : '', kwText(t.reif), kwText(t.p300), kwText(t.p320), r(p?.kg, 0), r(p?.sg, 0), r(p?.erloes, 0), fmtDate(t.schl?.d), r(t.schl?.sg, 1), r(t.schl?.erloes)]; };
  return { name: 'Schlachtplan', rows: [['Geplante KW', 'Woche ab', 'Status', 'Bemerkung', 'Nr.', 'Ohrmarke', 'Rasse', 'Gruppe', '150 Tage ab', 'Letzte Wägung', 'Gewicht kg', 'Zunahme g/Tag', 'Taxierung', 'Gewicht geschätzt', 'Schlachtreif', 'Granovit 300 kg', 'Granovit 320 kg', 'Lebend geschätzt', 'Schlachtgewicht geschätzt', 'Erlös geschätzt', 'Geschlachtet', 'Schlachtgewicht', 'Erlös'], ...P.G.flatMap(g => g.T.map((t, i) => Z(g, t, i))), ...P.frei.map((t, i) => Z(null, t, i))] };
}

/* ---------- Ziehen mit Maus und Finger ---------- */
function zugZiel(x, y) { // Liste und Tier, vor dem eingefügt wird
  const e = document.elementFromPoint(x, y), k = e?.closest('[data-ziel]'), l = k?.querySelector('tbody[data-liste]'); if (!l) return null;
  const Z = [...l.querySelectorAll('tr[data-om]')], v = Z.find(z => { const b = z.getBoundingClientRect(); return y < b.top + b.height / 2; });
  return { ziel: l.dataset.liste, vor: v?.dataset.om || null, zeile: v || Z[Z.length - 1] || l.querySelector('tr'), unten: !v, letzte: Z[Z.length - 1]?.dataset.om };
}
function zugMarke(z) { $$('.vor, .nach').forEach(e => e.classList.remove('vor', 'nach')); z?.zeile?.classList.add(z.unten ? 'nach' : 'vor'); }
function zugEnde(setzen) {
  const p = planZug; planZug = null; if (!p) return; cancelAnimationFrame(p.raf); p.bild?.remove(); zugMarke(null); document.body.classList.remove('ziehtTier'); if (!p.bild) return;
  if (!setzen || !p.z) { App.render(); return; }
  let vor = p.z.vor; if (!vor && p.z.ziel === 'reihe' && p.z.letzte) { const L = plan().frei.map(t => t.om); vor = L[L.indexOf(p.z.letzte) + 1]; } // hinter das letzte sichtbare Tier, nicht hinter die ausgeblendeten
  if (p.oms.length === 1 && vor === p.oms[0]) { App.render(); return; }
  planSetzen(p.oms, p.z.ziel, vor);
}
document.addEventListener('pointerdown', ev => {
  const g = ev.target.closest?.('[data-griff]'); if (!g || ev.button > 0 || planZug) return;
  const om = g.dataset.griff; planZug = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, oms: WAHL.has(om) ? [...$$('tr[data-om]')].map(z => z.dataset.om).filter(o => WAHL.has(o)) : [om], text: g.closest('tr').querySelector('b').textContent };
});
document.addEventListener('pointermove', ev => {
  const p = planZug; if (!p || ev.pointerId !== p.id) return;
  if (!p.bild) {
    if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 5) return;
    p.bild = document.createElement('div'); p.bild.className = 'zugbild'; p.bild.textContent = p.oms.length > 1 ? `${p.oms.length} Tiere` : `Tier ${p.text}`; document.body.append(p.bild); document.body.classList.add('ziehtTier');
    const rollen = () => { const c = $('#content'), b = c.getBoundingClientRect(), d = p.y < b.top + 50 ? -10 : p.y > b.bottom - 50 ? 10 : 0; if (d) { c.scrollTop += d; p.z = zugZiel(p.x, p.y); zugMarke(p.z); } p.raf = requestAnimationFrame(rollen); }; rollen();
  }
  p.x = ev.clientX; p.y = ev.clientY; p.bild.style.left = p.x + 14 + 'px'; p.bild.style.top = p.y - 18 + 'px'; p.z = zugZiel(p.x, p.y); zugMarke(p.z);
});
document.addEventListener('pointerup', ev => { if (planZug?.id === ev.pointerId) zugEnde(true); });
document.addEventListener('pointercancel', ev => { if (planZug?.id === ev.pointerId) zugEnde(false); });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && planZug) { zugEnde(false); return; }
  const om = ev.target.dataset?.griff; if (!om || !['ArrowUp', 'ArrowDown'].includes(ev.key)) return; ev.preventDefault();
  const l = ev.target.closest('tbody'), Z = [...l.querySelectorAll('tr[data-om]')].map(z => z.dataset.om), i = Z.indexOf(om), j = i + (ev.key === 'ArrowUp' ? -1 : 1); if (j < 0 || j >= Z.length) return;
  const V = l.dataset.liste === 'reihe' ? plan().frei.map(t => t.om) : Z; planSetzen([om], l.dataset.liste, j < i ? Z[j] : V[V.indexOf(Z[j]) + 1]); $(`[data-griff="${om}"]`)?.focus();
});
document.addEventListener('toggle', ev => { if (ev.target.classList?.contains('alt')) { App.f.altAuf = ev.target.open; App.saveUi(); } }, true);
