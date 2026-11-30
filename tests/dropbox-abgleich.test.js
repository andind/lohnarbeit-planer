'use strict';
/* Dropbox-Anmeldung, Dateizugriff und Abgleich (gemeinsam/im-basis.js: imDropbox/imSync) – für IM-Verwaltung,
   IM-Vermietung und IM-Faktura je mit dem echten, vollständig geladenen Programm gegen eine nachgebildete Dropbox.
   Zwei «Geräte» = zwei getrennte Testumgebungen mit derselben Dropbox. */
const { lade } = require('./umgebung.js');
const { dropboxErsatz } = require('./dropbox-ersatz.js');

const PROGRAMME = [
  { name: 'IM-Verwaltung', pre: 'lp', datei: '/planung.json', dateien: ['config.js', 'gemeinsam/im-basis.js', 'app.js', 'kulturen.js', 'betrieb.js'] },
  { name: 'IM-Vermietung', pre: 'mv', datei: '/vermietung.json', dateien: ['vermietung/config.js', 'gemeinsam/im-basis.js', 'vermietung/app.js'] },
  { name: 'IM-Faktura', pre: 'mf', datei: '/faktura.json', dateien: ['faktura/config.js', 'gemeinsam/im-basis.js', 'faktura/qr.js', 'faktura/lib.js', 'faktura/app.js', 'faktura/druck.js', 'faktura/import.js', 'faktura/buchung.js', 'faktura/eingang.js', 'faktura/ansichten.js'] }
];
const warte = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const ruhig = fn => async (...a) => { const w = console.warn, e = console.error, l = console.log; console.warn = console.error = () => { }; try { return await fn(...a); } finally { console.warn = w; console.error = e; } };

// Ein Gerät: Programm laden (Start läuft ohne Anmeldung durch), dann mit gültigem Zugang anmelden
const geraet = ruhig(async (P, DB, tok = { access: 'A0', refresh: 'R', exp: Date.now() + 3600e3 }) => {
  const U = lade(P.dateien, { dom: true, fetch: (u, o) => /dropbox/.test(String(u)) ? DB.fetch(u, o) : Promise.reject(new Error('kein Netz im Test')) });
  U.run(`window.APP_CONFIG = window.APP_CONFIG || {}; CFG.appKey = 'testkey1234'; CFG.dataPath = '${P.datei}';`);
  await warte();
  if (tok) U.ctx.localStorage.setItem(P.pre + '_tok', JSON.stringify(tok));
  U.kunde = (id, upd = Date.now()) => U.run(`Store.data.kunden = (Store.data.kunden || []).filter(x => x.id !== '${id}').concat([{ id: '${id}', name: 'Kunde ${id}', upd: ${upd} }]); Store.save(); ls('${P.pre}_dirty', '1');`); // wie Sync.schedule, ohne Zeitgeber
  U.ids = () => (U.run('Store.data.kunden') || []).map(k => k.id).filter(x => /^t/.test(x)).sort();
  U.sync = ruhig(() => U.run('Sync.run()'));
  return U;
});
const idsIn = (DB, P) => ((DB.lies(P.datei) || {}).kunden || []).map(k => k.id).filter(x => /^t/.test(x)).sort();

for (const P of PROGRAMME) {
  gruppe(P.name + ' · Dropbox-Abgleich');

  pruefe('Erster Abgleich: Datei fehlt in Dropbox → lokale Daten werden angelegt (Modus «add»)', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB);
    A.kunde('t1'); await A.sync();
    gleich(idsIn(DB, P), ['t1']); gleich(A.run('Sync.state'), 'ok'); wahr(!A.ctx.localStorage.getItem(P.pre + '_dirty'), 'dirty gelöscht');
  });

  pruefe('Zwei Geräte speichern abwechselnd → beide haben am Schluss alles, nichts geht verloren', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB), B = await geraet(P, DB);
    A.kunde('t1'); await A.sync();
    B.kunde('t2'); await B.sync();
    gleich(B.ids(), ['t1', 't2'], 'Gerät B'); gleich(idsIn(DB, P), ['t1', 't2'], 'Dropbox');
    await A.sync(); gleich(A.ids(), ['t1', 't2'], 'Gerät A');
  });

  pruefe('Neuere Änderung gewinnt (upd), ältere wird nicht zurückgeschrieben', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB), B = await geraet(P, DB);
    A.kunde('t1', 1000); await A.sync(); await B.sync();
    B.run(`Store.data.kunden.find(k => k.id === 't1').name = 'neu'; Store.data.kunden.find(k => k.id === 't1').upd = 2000;`); await B.sync();
    await A.sync(); gleich(A.run(`Store.data.kunden.find(k => k.id === 't1').name`), 'neu');
  });

  pruefe('Konflikt: anderes Gerät speichert genau dazwischen → neu laden, zusammenführen, nochmals speichern', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB), B = await geraet(P, DB);
    A.kunde('t1'); await A.sync(); await B.sync();
    B.kunde('t2');
    DB.hooks.vorUpload = () => { const d = DB.lies(P.datei); d.kunden.push({ id: 't3', name: 'von Gerät C', upd: Date.now() }); DB.lege(P.datei, d); };
    await B.sync();
    gleich(idsIn(DB, P), ['t1', 't2', 't3'], 'Dropbox'); gleich(B.ids(), ['t1', 't2', 't3'], 'Gerät B');
    wahr(DB.log.filter(x => x === 'files/upload').length >= 3, 'zweiter Speicherversuch');
  });

  pruefe('Abgelaufener Zugang wird mit dem Refresh-Token erneuert', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB, { access: 'A0', refresh: 'R', exp: 0 });
    A.kunde('t1'); await A.sync();
    wahr(DB.log.includes('oauth2/token'), 'Token erneuert'); gleich(idsIn(DB, P), ['t1']);
    wahr(JSON.parse(A.ctx.localStorage.getItem(P.pre + '_tok')).exp > Date.now(), 'neuer Zugang gespeichert');
  });

  pruefe('Abgelehnter Refresh-Token → Anmeldung eines anderen IM-Programms wird übernommen', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB, { access: 'A0', refresh: 'ungueltig', exp: 0 });
    const anderes = P.pre === 'mf' ? 'lp_tok' : 'mf_tok';
    A.ctx.localStorage.setItem(anderes, JSON.stringify({ access: 'A9', refresh: 'R2', exp: Date.now() + 3600e3 }));
    A.kunde('t1'); await A.sync();
    gleich(idsIn(DB, P), ['t1']); wahr(A.ctx.localStorage.getItem('im_tok_bad').includes('ungueltig'), 'abgelehnter Token gemerkt');
  });

  pruefe('Zugang vom Server abgelehnt (401) → Zustand «Anmelden», Daten bleiben lokal', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB);
    DB.hooks.tokenGueltig = () => false;
    A.kunde('t1'); await A.sync();
    gleich(A.run('Sync.state'), 'login'); gleich(A.ids(), ['t1']); wahr(A.ctx.localStorage.getItem(P.pre + '_dirty'), 'noch nicht gespeichert');
  });

  pruefe('Ohne Anmeldung kein Netzzugriff', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB, null);
    A.run(`imTokAbmelden()`); A.kunde('t1'); await A.sync();
    gleich(DB.log.length, 0); gleich(idsIn(DB, P), []);
  });

  pruefe('Abmelden entfernt die Anmeldung aller IM-Programme auf dem Gerät', async () => {
    const DB = dropboxErsatz(), A = await geraet(P, DB);
    const andere = ['lp_tok', 'mv_tok', 'mf_tok'].filter(k => k !== P.pre + '_tok').concat('imstart_tok');
    andere.forEach(k => A.ctx.localStorage.setItem(k, '{"refresh":"x"}'));
    await ruhig(() => A.run('Auth.logout()'))();
    wahr([P.pre + '_tok', ...andere].every(k => !A.ctx.localStorage.getItem(k)), 'alle Anmeldungen entfernt');
    wahr(DB.log.includes('auth/token/revoke'), 'Zugang bei Dropbox widerrufen');
  });
}

gruppe('Dropbox-Dateizugriff (gemeinsam für alle Programme)');

pruefe('loadPath/readJson/writeJson, Ordner auflisten und löschen (IM-Faktura Eingang)', async () => {
  const P = PROGRAMME[2], DB = dropboxErsatz(), A = await geraet(P, DB);
  DB.lege('/planung.json', { kunden: [{ id: 'k' }] });
  gleich(await A.run(`Drive.loadPath('/planung.json')`), { kunden: [{ id: 'k' }] });
  gleich(await A.run(`Drive.loadPath('/fehlt.json')`), null);
  let fehlt = false; try { await A.run(`Drive.readJson('/fehlt.json')`); } catch { fehlt = true; } wahr(fehlt, 'readJson meldet fehlende Datei');
  await A.run(`Drive.writeJson('/faktura-eingang/a1.json', { id: 'a1' })`); await A.run(`Drive.writeJson('/Faktura-Eingang/a2.json', { id: 'a2' })`);
  const L = await A.run(`Drive.listFolder('/faktura-eingang')`); gleich(L.map(f => f.name).sort(), ['a1.json', 'a2.json']);
  await A.run(`Drive.deletePath('/faktura-eingang/a1.json')`);
  gleich((await A.run(`Drive.listFolder('/faktura-eingang')`)).length, 1);
  gleich(await A.run(`Drive.listFolder('/gibts-nicht')`), []);
});

pruefe('Umlaute im Dateinamen werden für Dropbox als \\u-Folge gesendet (dbxArg)', async () => {
  const P = PROGRAMME[0], DB = dropboxErsatz(), A = await geraet(P, DB);
  wahr(/^[\x00-\x7f]*$/.test(A.run(`dbxArg({ path: '/Rübensamen/Ä.json' })`)), 'nur ASCII');
  await A.run(`Drive.writeJson('/Rübensamen/Ä.json', { ok: 1 })`); gleich(DB.lies('/Rübensamen/Ä.json'), { ok: 1 });
});
