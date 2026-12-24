"""Browser-Rauchtest der IM-Programme (Tests v1.2) – zusätzlich zu node tests/pruefen.js, wenn ein Browser verfügbar ist.

Aufruf:   python3 tests/browser-rauchtest.py
Braucht:  Python 3 mit Playwright und Chromium (pip install playwright && python3 -m playwright install chromium)

Öffnet IM-Verwaltung, IM-Vermietung, IM-Faktura und die Startseite in einem echten Chromium (ohne Bildschirm).
Die Dropbox wird nur nachgebildet (keine echten Daten, kein Netz nötig). Geprüft wird:
  - das Programm startet ohne Fehler (pageerror, console.error ausser erwarteten 4xx-Antworten)
  - der Abgleich legt die Datendatei an und zeigt «Dropbox hh:mm»
  - IM-Verwaltung: jede Ansicht und jeder Spritzen-Reiter, Reiter anklicken, Auftrag öffnen
Ende mit Code 1, wenn etwas fehlschlägt. Am Repository wird nichts geändert.
"""
import asyncio, json, os, sys, tempfile, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def server_starten():
    d = tempfile.mkdtemp(prefix='im-rauch-')
    os.symlink(ROOT, os.path.join(d, 'lohnarbeit-planer'))  # gleicher Pfad wie auf GitHub Pages
    class Leise(SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Leise, directory=d))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}/lohnarbeit-planer/'


SEED_IMV = """(() => {
  Store.setCfg({ rsOn: true, ebOn: true });
  const m = (Store.data.maschinen || [])[0], t = todayIso();
  Store.data.kunden.push({ id: 'k1', name: 'Muster Hans', ort: 'Schüpfen', upd: 1 });
  Store.data.auftraege.push({ id: 'a1', nr: 1, kunde: 'k1', arbeit: 'Mulchen', kultur: 'Weizen', flaeche: 2.5, datum: t, start: 480, status: 'geplant', maschine: m && m.id, upd: 1 },
    { id: 'a2', nr: 2, kunde: 'k1', arbeit: 'Grubbern', flaeche: 1.2, status: 'offen', wunsch: t, upd: 1 });
  Store.save();
})()"""


async def programm(b, base, url, pre, fehler):
    from playwright.async_api import Route
    ctx = await b.new_context(viewport={'width': 1600, 'height': 1000}, service_workers='block')
    files = {}

    async def dropbox(r: Route):
        u, h = r.request.url, r.request.headers
        if 'oauth2/token' in u:
            return await r.fulfill(json={'access_token': 'A1', 'expires_in': 14400})
        if 'get_metadata' in u:
            p = json.loads(r.request.post_data)['path']
            if p in files: return await r.fulfill(json={'rev': files[p][1], 'server_modified': '2026-01-01T00:00:00Z'})
            return await r.fulfill(status=409, json={'error_summary': 'path/not_found/'})
        if 'files/upload' in u:
            a = json.loads(h['dropbox-api-arg']); files[a['path']] = (r.request.post_data, 'r%d' % (len(files) + 1))
            return await r.fulfill(json={'rev': files[a['path']][1]})
        if 'files/download' in u:
            a = json.loads(h['dropbox-api-arg'])
            for k, (t, rev) in files.items():
                if a['path'] in (k, 'rev:' + rev): return await r.fulfill(body=t)
            return await r.fulfill(status=409, json={'error_summary': 'path/not_found/'})
        if 'list_folder' in u: return await r.fulfill(json={'entries': [], 'has_more': False})
        return await r.fulfill(status=409, json={'error_summary': 'other/'})

    await ctx.route('https://*.dropboxapi.com/**', dropbox)
    await ctx.add_init_script(f"localStorage.setItem('{pre}_tok', JSON.stringify({{access:'A0',refresh:'R',exp:Date.now()+3600e3}}))")
    pg = await ctx.new_page(); err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    await pg.goto(base + url); await pg.wait_for_timeout(2000)
    name = {'': 'IM-Verwaltung', 'vermietung/': 'IM-Vermietung', 'faktura/': 'IM-Faktura', 'teile/': 'IM-Teile', 'mast/': 'IM-Rindermast', 'wetter/': 'IM-Wetter', 'start/': 'Startseite'}[url]
    if pre != 'imstart':
        await pg.evaluate('Sync.schedule(10)'); await pg.wait_for_timeout(1500)
        txt = await pg.evaluate("document.querySelector('#syncText')?.textContent || ''")
        if not txt.startswith('Dropbox '): fehler.append(f'{name}: Abgleich zeigt «{txt}»')
        if not files: fehler.append(f'{name}: Datendatei wurde nicht angelegt')
    if pre == 'lp':
        await pg.evaluate(SEED_IMV)
        for v in await pg.evaluate('Object.keys(Views)'):
            await pg.evaluate(f"App.lastView = null; App.go('{v}')")
        for t in ['plan', 'programme', 'journal', 'abrechnung', 'nachweis', 'vorbestellung', 'stamm']:
            await pg.evaluate(f"App.spray.tab = '{t}'; App.lastView = null; App.go('spritzen')")
        for btn in await pg.query_selector_all('#tabs button[data-view]'):
            if await btn.is_visible(): await btn.click(); await pg.wait_for_timeout(100)
        await pg.evaluate("App.filter.aview = 'karten'; App.go('auftraege')"); await pg.wait_for_timeout(200)
        card = await pg.query_selector('[data-id="a2"]')
        if card: await card.click(); await pg.wait_for_timeout(300)
        if not await pg.evaluate('Dlg.el.open'): fehler.append('IM-Verwaltung: Auftragsfenster öffnet nicht')
    fehler += [f'{name}: {e}' for e in err]
    print(f"  {'✓' if not err else '✗'} {name}: Start{', Abgleich' if pre != 'imstart' else ''}{', Ansichten und Bedienung' if pre == 'lp' else ''}")
    await ctx.close()


async def main():
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        print('Playwright fehlt – Browser-Rauchtest übersprungen (pip install playwright && python3 -m playwright install chromium)')
        return 0
    srv, base = server_starten(); fehler = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        print('■ Browser-Rauchtest')
        for url, pre in [('', 'lp'), ('vermietung/', 'mv'), ('faktura/', 'mf'), ('teile/', 'tt'), ('mast/', 'rm'), ('wetter/', 'wx'), ('start/', 'imstart')]:
            await programm(b, base, url, pre, fehler)
        await b.close()
    srv.shutdown()
    for f in fehler: print('    ' + f)
    print(f"\nBrowser-Rauchtest: {'in Ordnung' if not fehler else str(len(fehler)) + ' Fehler'}.")
    return 1 if fehler else 0

sys.exit(asyncio.run(main()))
