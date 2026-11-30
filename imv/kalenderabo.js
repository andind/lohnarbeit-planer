/* IM-Verwaltung – Kalenderabo: Planung als .ics in Dropbox
   Teil der IM-Verwaltung seit v166 (vorher in app.js). Ladereihenfolge siehe index.html: config.js, gemeinsam/im-basis.js,
   app.js, imv/faktura.js, imv/spritzen.js, imv/auftragsliste.js, imv/myjohndeere.js, imv/abrechnung.js, imv/vorbestellung.js,
   imv/kalenderabo.js, imv/ruebensamen.js, imv/start.js, kulturen.js, betrieb.js – alle teilen dieselben globalen Namen. */
'use strict';

/* ================= Kalenderabo: Planung als .ics in Dropbox (für Outlook, iPhone, Google) ================= */
// Einstellung (in cfg, gilt für alle Geräte): ics = { on, link } ; jedes Gerät schreibt nach dem Abgleich planung.ics, wenn sich etwas geändert hat
const ICS_PATH = () => (CFG.dataPath || '/planung.json').replace(/[^/]*$/, '') + 'planung.ics';
const icsCfg = () => Store.cfg().ics || {};
const icsEsc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// Zeilen nach RFC 5545 auf 75 Bytes falten (UTF-8-sicher)
function icsFold(line) {
  const enc = new TextEncoder(); if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = '', n = 0, lim = 75;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > lim) { out.push(cur); cur = ' '; n = 1; lim = 75; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n');
}
const icsUtc = (iso, min) => { const d = parseDate(iso); d.setMinutes(min); return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
function icsBuild() {
  const von = isoDate(addDays(new Date(), -60));
  const list = Store.all('auftraege').filter(a => a.datum && a.datum >= von);
  const groups = new Map(); list.forEach(a => { const k = a.datum + '|' + (a.maschine || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a.id); });
  const ev = [];
  groups.forEach((ids, k) => {
    const [d, mid] = k.split('|'), items = schedule(d, mid).items, m = maschine(mid);
    items.filter(it => ids.includes(it.a.id)).forEach(it => {
      const a = it.a, st = statusOf(a), done = st === 'erledigt' || st === 'verrechnet';
      const prods = prodList(a).map(p => `• ${p.name}${p.menge != null ? ` ${fmtNum(p.menge)} ${p.einheit || prodUnit(p.name)}/ha` : ''}${p.menge != null && a.flaeche ? ` (total ${fmtNum(r2(p.menge * a.flaeche))} ${p.einheit || prodUnit(p.name)})` : ''}`);
      const desc = [`Auftrag ${a.nr || ''} · ${STATUS[st]}`, m ? `Maschine: ${m.name}` : 'Maschine: –', [a.arbeit, a.kultur].filter(Boolean).join(' · '),
        a.flaeche ? `Fläche: ${fmtNum(a.flaeche)} ha` : '', dauerOf(a) ? `Dauer: ${hrs(dauerOf(a))}` : '', a.stadium ? `Stadium: ${a.stadium}` : '',
        prods.length ? 'Mittel:\n' + prods.join('\n') : '', a.wasser && isSpray(a) ? `Wasser: ${fmtNum(a.wasser)} l/ha` : '', a.notiz ? `Bemerkung: ${a.notiz}` : ''].filter(Boolean).join('\n');
      const upd = new Date(a.upd || Date.now()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      // Mehrtägig in der Arbeitszeit: ein Termin pro Tag; durchgehend: ein Termin über alle Tage
      const segs = [{ iso: a.datum, s: it.start, e: Math.max(it.start + 15, it.az ? it.end : (it.rawEnd ?? it.end)) }];
      if (it.az && it.rest > 0) for (let n = 1; n <= SCHED_MAXD; n++) {
        const iso = isoDate(addDays(parseDate(a.datum), n)), c = schedule(iso, mid).carry.find(x => x.a.id === a.id); if (!c) break;
        segs.push({ iso, s: c.start, e: c.end }); if (!(c.rest > 0)) break;
      }
      segs.forEach((g, i) => ev.push(['BEGIN:VEVENT', `UID:${a.id}${i ? '-' + (i + 1) : ''}@lohnarbeit-planer`, `DTSTAMP:${upd}`, `LAST-MODIFIED:${upd}`,
        `DTSTART:${icsUtc(g.iso, g.s)}`, `DTEND:${icsUtc(g.iso, g.e)}`,
        `SUMMARY:${icsEsc(`${done ? '✓ ' : ''}${kfText(a)} – ${a.arbeit || 'Auftrag'}${m ? ' (' + (m.kurz || m.name) + ')' : ''}${segs.length > 1 ? ` · Tag ${i + 1}/${segs.length}` : ''}`)}`,
        m ? `LOCATION:${icsEsc(m.name)}` : '', `DESCRIPTION:${icsEsc(desc)}`, `CATEGORIES:${icsEsc(a.arbeit || 'Auftrag')}`,
        `STATUS:${done ? 'CONFIRMED' : 'TENTATIVE'}`, 'TRANSP:OPAQUE', 'END:VEVENT'].filter(Boolean)));
    });
  });
  ev.sort((x, y) => x[4].localeCompare(y[4]));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Indermuehle Lohnarbeiten//IM-Verwaltung//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:IM-Verwaltung Planung', 'X-WR-TIMEZONE:Europe/Zurich', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', ...ev.flat(), 'END:VCALENDAR'];
  return { text: lines.map(icsFold).join('\r\n') + '\r\n', n: ev.length };
}
const icsHash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };
// nach jedem erfolgreichen Abgleich: Kalender schreiben, wenn eingeschaltet und geändert
async function icsWrite(force) {
  if (!icsCfg().on || !Auth.hasSession()) return;
  const { text, n } = icsBuild(), h = icsHash(text);
  if (!force && ls('lp_icsHash') === h) return;
  const r = await Drive.req('https://content.dropboxapi.com/2/files/upload', { headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': dbxArg({ path: ICS_PATH(), mode: 'overwrite', mute: true }) }, body: new TextEncoder().encode(text) });
  if (!r.ok) throw new Error('Kalender: ' + (await Drive.errSummary(r) || r.status));
  ls('lp_icsHash', h); ls('lp_icsAt', new Date().toISOString()); ls('lp_icsN', String(n));
}
// Freigabe-Link über die Dropbox-API (klappt nur, wenn die Dropbox-App die Berechtigung «sharing.write» hat)
async function icsShareLink() {
  const api = (u, body) => Drive.req(u, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let r = await api('https://api.dropboxapi.com/2/sharing/create_shared_link_with_settings', { path: ICS_PATH(), settings: { requested_visibility: 'public', audience: 'public', access: 'viewer' } });
  let j = await r.json().catch(() => ({}));
  if (!r.ok && /shared_link_already_exists/.test(j.error_summary || '')) {
    r = await api('https://api.dropboxapi.com/2/sharing/list_shared_links', { path: ICS_PATH(), direct_only: true }); j = await r.json().catch(() => ({}));
    if (r.ok && j.links && j.links[0]) return j.links[0].url;
  }
  if (r.ok && j.url) return j.url;
  const e = new Error(j.error_summary || ('HTTP ' + r.status)); e.scope = /missing_scope|not_permitted|insufficient/.test(j.error_summary || ''); throw e;
}
// Dropbox-Freigabelink → direkte Adresse für das Kalenderabo
function icsSubUrl(link) {
  if (!link) return '';
  try { const u = new URL(link.trim()); u.searchParams.delete('dl'); u.searchParams.delete('raw'); u.searchParams.set('dl', '1'); return u.toString(); } catch { return ''; }
}
function icsPanel() {
  const c = icsCfg(), at = ls('lp_icsAt'), n = ls('lp_icsN'), sub = icsSubUrl(c.link);
  return `<div class="panel" id="icsPanel"><h2>Kalenderabo (Outlook)</h2>
    <label class="tog"><input type="checkbox" data-in="icsOn" ${c.on ? 'checked' : ''}> Planung als Kalender «planung.ics» in Dropbox bereitstellen</label>
    ${c.on ? `<p class="nr" style="margin:6px 0 10px">Wird nach jedem Abgleich aktualisiert (eingeplante Aufträge ab 60 Tagen zurück).${at ? ` Zuletzt geschrieben: ${new Date(at).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}${n ? ` · ${n} Termine` : ''}.` : ''} <a href="#" data-act="icsNow">Jetzt schreiben</a></p>
      <div class="btns" style="margin-bottom:8px"><button type="button" class="btn" data-act="icsLink">Freigabe-Link erstellen</button></div>
      <label class="fld"><span>Dropbox-Freigabelink der Datei planung.ics</span><input class="input" data-in="icsLink" value="${esc(c.link || '')}" placeholder="https://www.dropbox.com/scl/fi/…/planung.ics?…"></label>
      ${sub ? `<label class="fld"><span>Adresse für das Kalenderabo</span><div class="withbtn"><input class="input" readonly value="${esc(sub)}" id="icsSub"><button type="button" class="btn" data-act="icsCopy">Kopieren</button></div></label>
      <div class="nr icshow"><b>Outlook (Windows, neues Outlook / Outlook im Web):</b> Kalender › Kalender hinzufügen › <i>Aus dem Internet abonnieren</i> › Adresse einfügen › Name «IM-Verwaltung Planung» › Importieren.<br>
        <b>Klassisches Outlook:</b> Kalender › Kalender hinzufügen › <i>Aus dem Internet…</i> › Adresse einfügen › OK › Ja.<br>
        Outlook holt Änderungen selbst ab, je nach Version alle paar Stunden. Der Kalender ist nur zum Lesen.</div>` : '<p class="nr">Freigabe-Link erstellen (oder in Dropbox bei der Datei «planung.ics» › Teilen › Link kopieren) und hier einfügen.</p>'}` : ''}
  </div>`;
}
