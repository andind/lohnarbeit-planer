/* IM-Rindermast – geschätzte Waaggewichte nachtragen, wenn ein Tier nicht gewogen werden konnte.
   Gespeichert je Tier als tiere-Eintrag sw: [{ d: Datum, kg }]; eine echte Wägung vom gleichen Tag geht immer vor (tiereBauen in auswertung.js). */
'use strict';
const istSchaetzung = t => !!t.l?.sch;
const kgText = t => t.l ? `${istSchaetzung(t) ? '≈ ' : ''}${fmtN(t.l.kg)} kg` : '';
function erwartet(t, d, zunahme) { // { kg, vor }: letzte echte Wägung (sonst Einkaufsgewicht) plus Zunahme bis zum Tag d
  const W = t.W.filter(w => !w.sch && w.d < d), a = W[W.length - 1] || (t.kauf?.kg > 1 && t.start && t.start < d ? { d: t.start, kg: t.kauf.kg } : null), v = W[W.length - 2]; if (!a) return { kg: null, vor: null };
  const z = a.tzw || (v ? (a.kg - v.kg) / tageZw(v.d, a.d) * 1000 : zunahme); return { kg: z ? a.kg + z * tageZw(a.d, d) / 1000 : null, vor: a };
}
function nichtGewogen(T, d) { // Tiere, die am Tag d auf dem Betrieb waren und nicht gewogen sind
  return T.filter(t => (t.start || t.W[0]?.d || '9') <= d && !((t.schl?.d || t.abg?.d || '9') <= d) && !t.W.some(w => w.d === d && !w.sch)).sort((a, b) => a.gruppe.localeCompare(b.gruppe, 'de', { numeric: true }) || a.kurz.localeCompare(b.kurz));
}
function schaetzungSetzen(d, werte) { // werte: Map Ohrmarke → kg, null = Schätzung dieses Tages löschen
  const M = new Map(Store.tiere().map(t => [t.om, t])), R = [];
  werte.forEach((kg, om) => {
    const h = M.get(om)?.hand || { id: om, bem: '' }, alt = (h.sw || []).find(x => x.d === d)?.kg ?? null; if (!M.has(om) || alt === kg) return;
    R.push({ ...h, sw: [...(h.sw || []).filter(x => x.d !== d), ...(kg == null ? [] : [{ d, kg }])].sort((a, b) => a.d.localeCompare(b.d)) });
  });
  if (R.length) Store.putMany('tiere', R, { silent: true }); return R.length;
}
function schaetzDlg(d0, om) { // ohne om: alle Tiere, die an diesem Tag nicht gewogen sind
  const T = Store.tiere(), z = schlachtModell(T, Store.cfg()).zunahme, heute = todayIso(), W = Store.all('waegungen').map(x => x.datum).sort(), eines = om && T.find(t => t.om === om), neu = new Map();
  openDlg(eines ? `Gewicht schätzen, Tier ${eines.kurz}` : 'Gewichte schätzen', `<label class="fld"><span>Datum der Wägung</span><input class="input" type="date" id="sDat" max="${heute}" value="${esc(d0 || W[W.length - 1] || heute)}"></label><div id="sListe"></div>`,
    '<span class="spacer"></span><button type="button" class="btn" data-act="dlgClose">Abbrechen</button><button class="btn primary">Speichern</button>', { wide: !eines, onSubmit: async () => {
      const d = $('#sDat').value; if (!d || d > heute) { await meldung('Bitte ein gültiges Datum wählen, nicht in der Zukunft.'); return false; }
      const R = new Map(); for (const i of $$('#sListe input[data-om]')) { const v = i.value.trim(), kg = v ? num(v) : null; if (v && !(kg >= 50 && kg <= 1500)) { await meldung(`«${v}» ist kein gültiges Gewicht (50 bis 1500 kg).`); return false; } R.set(i.dataset.om, kg); }
      const n = schaetzungSetzen(d, R); if (n) toast(n === 1 ? 'Schätzung gespeichert' : `${n} Schätzungen gespeichert`, 2500);
    } });
  const zunahme = (t, d, kg) => { const a = erwartet(t, d, z).vor; return a && kg && tageZw(a.d, d) >= SCHAETZ_TAGE ? (kg - a.kg) / tageZw(a.d, d) * 1000 : null; };
  const zTxt = g => g == null ? '' : g < 600 || g > 2200 ? chip(`${fmtN(g)} g`, 'warn') : `${fmtN(g)} g`;
  const zeigen = () => {
    const d = $('#sDat').value, L = !d || d > heute ? [] : eines ? nichtGewogen([eines], d) : nichtGewogen(T, d), echt = eines?.W.find(w => w.d === d && !w.sch);
    $('#sListe').innerHTML = L.length ? `<p class="muted">${eines ? '' : `${L.length} ${L.length === 1 ? 'Tier war' : 'Tiere waren'} an diesem Tag auf dem Betrieb und ${L.length === 1 ? 'ist' : 'sind'} nicht gewogen. `}Leer lassen, was du nicht schätzen willst. Grau steht das erwartete Gewicht aus der letzten Wägung und Zunahme.</p>
      <div class="tw"><table class="dtab"><thead><tr><th>Tier</th><th class="c hm">Gr.</th><th class="n">Zuletzt</th><th class="n">Schätzung kg</th><th class="n">g/Tag</th></tr></thead><tbody>${L.map(t => {
        const e = erwartet(t, d, z), alt = (t.hand?.sw || []).find(x => x.d === d)?.kg, v = neu.get(t.om) ?? (alt != null ? String(alt) : '');
        return `<tr><td><b>${esc(t.kurz)}</b>${t.status === 'offen' ? '<div class="nr">Verbleib offen</div>' : `<div class="nr">${esc(t.rasse)}</div>`}</td><td class="c hm">${esc(t.gruppe)}</td><td class="n">${e.vor ? `${fmtN(e.vor.kg)} kg<div class="nr">${fmtDate(e.vor.d)}</div>` : ''}</td><td class="n"><input class="input skg" inputmode="decimal" data-om="${esc(t.om)}" value="${esc(v)}" placeholder="${e.kg ? Math.round(e.kg) : ''}" aria-label="Geschätztes Gewicht von Tier ${esc(t.kurz)}"></td><td class="n" data-z>${zTxt(zunahme(t, d, num(v)))}</td></tr>`;
      }).join('')}</tbody></table></div>` : `<p class="empty">${echt ? `An diesem Tag gewogen: ${fmtN(echt.kg)} kg. Die Wägung gilt.` : d && d <= heute ? eines ? 'Das Tier war an diesem Tag nicht auf dem Betrieb.' : 'An diesem Tag sind alle Tiere gewogen.' : 'Bitte ein Datum wählen, nicht in der Zukunft.'}</p>`;
  };
  $('#sDat').onchange = zeigen;
  $('#sListe').oninput = ev => { const i = ev.target; if (!i.dataset.om) return; neu.set(i.dataset.om, i.value); i.closest('tr').querySelector('[data-z]').innerHTML = zTxt(zunahme(T.find(t => t.om === i.dataset.om), $('#sDat').value, num(i.value))); };
  zeigen();
}
