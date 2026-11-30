'use strict';
/* Nachgebildete Dropbox für die Tests (Tests v1.1, 30.11.2026) – nur im Speicher, ohne Netz.
   Kann von mehreren Testumgebungen gleichzeitig benutzt werden: so lassen sich zwei Geräte nachstellen,
   die abwechselnd speichern. Nachgebildet sind nur die Befehle, die die IM-Programme benutzen. */
function dropboxErsatz() {
  const files = new Map();          // Pfad in Kleinbuchstaben → { path, text, rev }
  const log = [];                   // aufgerufene Befehle, z. B. 'files/upload'
  let n = 0;
  const hooks = { vorUpload: null, tokenGueltig: t => /^A/.test(t) };
  const antw = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fehler = s => antw(409, { error_summary: s });
  const neueRev = () => 'r' + (++n).toString(16).padStart(9, '0');
  const text = b => b == null ? '' : typeof b === 'string' ? b : b instanceof URLSearchParams || b.constructor?.name === 'URLSearchParams' ? String(b) : Buffer.from(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b).toString('utf8');
  const kopf = (h, k) => { if (!h) return undefined; const e = Object.entries(h).find(([x]) => x.toLowerCase() === k.toLowerCase()); return e && e[1]; };

  async function fetch(url, opt = {}) {
    url = String(url); const h = opt.headers || {}, befehl = url.replace(/^https:\/\/[^/]+\/(2\/)?/, '');
    log.push(befehl);
    if (befehl === 'oauth2/token') {
      const p = new URLSearchParams(text(opt.body));
      if (p.get('grant_type') === 'refresh_token' && p.get('refresh_token') === 'ungueltig') return antw(400, { error: 'invalid_grant' });
      return antw(200, { access_token: 'A' + (++n), expires_in: 14400, refresh_token: p.get('grant_type') === 'authorization_code' ? 'R-neu' : undefined });
    }
    const tok = String(kopf(h, 'Authorization') || '').replace(/^Bearer /, '');
    if (!hooks.tokenGueltig(tok)) return antw(401, { error_summary: 'invalid_access_token/' });
    const arg = kopf(h, 'Dropbox-API-Arg') ? JSON.parse(kopf(h, 'Dropbox-API-Arg')) : (opt.body && befehl !== 'files/upload' ? JSON.parse(text(opt.body)) : {});
    const pfad = String(arg.path || ''), key = pfad.toLowerCase();
    switch (befehl) {
      case 'users/get_current_account': return antw(200, { name: { display_name: 'Test' } });
      case 'auth/token/revoke': return antw(200, null);
      case 'files/get_metadata': { const f = files.get(key); return f ? antw(200, { '.tag': 'file', path_display: f.path, rev: f.rev }) : fehler('path/not_found/'); }
      case 'files/download': {
        const f = pfad.startsWith('rev:') ? [...files.values()].find(x => x.rev === pfad.slice(4)) : files.get(key);
        return f ? antw(200, f.text) : fehler('path/not_found/');
      }
      case 'files/upload': {
        if (hooks.vorUpload) { const fn = hooks.vorUpload; hooks.vorUpload = null; fn(pfad); } // z. B. anderes Gerät speichert genau jetzt
        const f = files.get(key), mode = arg.mode || 'add';
        if (mode === 'add' && f) return fehler('path/conflict/file/');
        if (mode && mode['.tag'] === 'update' && (!f || f.rev !== mode.update)) return fehler('path/conflict/file/');
        const neu = { path: pfad, text: text(opt.body), rev: neueRev() }; files.set(key, neu);
        return antw(200, { path_display: pfad, rev: neu.rev });
      }
      case 'files/list_folder': {
        const pre = key.replace(/\/$/, '') + '/';
        return antw(200, { entries: [...files.values()].filter(f => f.path.toLowerCase().startsWith(pre)).map(f => ({ '.tag': 'file', name: f.path.split('/').pop(), path_display: f.path, path_lower: f.path.toLowerCase() })), has_more: false });
      }
      case 'files/delete_v2': return files.delete(key) ? antw(200, { metadata: { path_display: pfad } }) : fehler('path_lookup/not_found/');
    }
    return antw(404, 'unbekannt: ' + befehl);
  }
  return {
    fetch, files, log, hooks,
    lege(path, obj) { files.set(path.toLowerCase(), { path, text: JSON.stringify(obj), rev: neueRev() }); },
    lies(path) { const f = files.get(path.toLowerCase()); return f ? JSON.parse(f.text) : null; }
  };
}
module.exports = { dropboxErsatz };
