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


async def flugplan(b, base, fehler):
    """IM-Flugplan (v1.5): Feld wählen, Werte ändern, Route speichern, Gebiet zeichnen – Format der Fernbedienung RC Pro, erfundene Felder."""
    import io, zipfile
    ring = lambda x, y, dx, dy: [[[[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]]]]
    daten = {
        '/jd-sync.json': {'format': 'jd-sync', 'stand': '2026-12-28T06:00:00Z', 'clients': [{'id': 'k1', 'name': 'Muster Hans'}, {'id': 'k2', 'name': 'Beispiel Anna'}], 'farms': [],
                          'fields': [{'id': 'f1', 'name': 'Hinter Hof', 'client': 'k1', 'flaeche': 4.2}, {'id': 'f2', 'name': 'Längmatt', 'client': 'k2', 'flaeche': 2.1}, {'id': 'f3', 'name': 'Ohne Grenze', 'client': 'k2'}]},
        '/jd-feldgrenzen.json': {'format': 'jd-feldgrenzen', 'stand': '2026-12-28T06:00:00Z', 'fields': {
            'f1': [{'id': 'g2', 'name': 'Alt', 'aktiv': False, 'ha': 4.0, 'geo': ring(7.40, 47.0, .0038, .0013)}, {'id': 'g1', 'name': 'Neu', 'aktiv': True, 'ha': 4.2, 'geo': ring(7.40, 47.0, .0040, .0013)}],
            'f2': [{'id': 'g3', 'name': 'Grenze', 'aktiv': True, 'ha': 2.1, 'geo': ring(7.42, 47.01, .0014, .0018)}]}}}
    ctx = await b.new_context(viewport={'width': 960, 'height': 480}, accept_downloads=True, has_touch=True, permissions=['geolocation'], geolocation={'latitude': 47.011, 'longitude': 7.4205})
    ablage = {'d': None, 'n': 0}  # /flugplan.json, für beide Geräte

    async def dropbox(r):
        u = r.request.url
        if 'files/upload' in u:
            a = json.loads(r.request.headers['dropbox-api-arg']); m = a['mode']; rev = f"rf{ablage['n']}"
            if a['path'] != '/flugplan.json' or (m == 'add' and ablage['d'] is not None) or (m != 'add' and m['update'] != rev): return await r.fulfill(status=409, json={'error_summary': 'path/conflict/file/'})
            ablage['d'] = json.loads(r.request.post_data); ablage['n'] += 1; return await r.fulfill(json={'rev': f"rf{ablage['n']}"})
        a = json.loads(r.request.headers.get('dropbox-api-arg') or r.request.post_data or '{}'); p = a.get('path', '')
        if ablage['d'] is not None and p in ('/flugplan.json', f"rev:rf{ablage['n']}"): return await r.fulfill(json={'rev': f"rf{ablage['n']}"} if 'get_metadata' in u else ablage['d'])
        a = json.loads(r.request.headers.get('dropbox-api-arg') or r.request.post_data or '{}'); p = a.get('path', '').replace('rev:', '')
        if p not in daten: return await r.fulfill(status=409, json={'error_summary': 'path/not_found/'})
        return await r.fulfill(json={'rev': p} if 'get_metadata' in r.request.url else daten[p])
    err = []

    async def geraet(cx):
        await cx.route('https://*.dropboxapi.com/**', dropbox)
        async def hoehen(r):  # swisstopo-Höhen: erfundener Hang, 1 m je 20 m nach Norden
            L = json.loads(r.request.post_data)['coordinates']; await r.fulfill(json=[{'easting': e, 'northing': n, 'dist': 0, 'alts': {'COMB': 500 + (n - L[0][1]) / 20}} for e, n in L])
        await cx.route('https://api3.geo.admin.ch/**', hoehen); await cx.route('https://wmts.geo.admin.ch/**', lambda r: r.abort())
        await cx.add_init_script("if (!localStorage.getItem('fp_tok')) localStorage.setItem('fp_tok', JSON.stringify({access:'A0',refresh:'R',exp:Date.now()+3600e3}))")
        await cx.add_init_script('HTMLDialogElement.prototype.showModal = undefined')  # wie ein Firefox ohne <dialog> (RC Pro)
        s = await cx.new_page(); s.set_default_timeout(8000)
        s.on('pageerror', lambda e: err.append(str(e)))
        s.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        return s
    pg = await geraet(ctx)

    def soll(ok, text):
        if not ok: err.append(text)
    try:
        await pg.goto(base + 'flugplan/'); await pg.wait_for_function("document.querySelector('#syncText').textContent.startsWith('Felder vom')")
        soll(await pg.is_disabled('#bSpeichern'), 'Speichern ohne Feld möglich')
        await pg.click('#bFeld'); await pg.fill('#fSuche', 'muster hof'); soll(await pg.locator('.zeile').count() == 1, 'Suche «muster hof»'); await pg.click('.zeile')
        soll(await pg.locator('#sGrz option').count() == 2 and 'Neu' in await pg.locator('#sGrz option:checked').inner_text(), 'aktive Grenze nicht vorgewählt')

        async def speichern():
            async with pg.expect_download() as d: await pg.click('#bSpeichern')
            d = await d.value; z = zipfile.ZipFile(io.BytesIO(open(await d.path(), 'rb').read())); await pg.click('#dlg [data-zu]')
            return d.suggested_filename, z.read('wpmz/template.kml').decode(), z.namelist()
        n, x, l = await speichern()
        soll(n == 'Hinter_Hof_80m.kmz' and l == ['wpmz/template.kml', 'wpmz/waylines.wpml'], f'Datei {n} {l}'); soll('realTimeFollowSurface' in x, 'Düngung ohne Geländefolge')
        await pg.click('#zweck [data-z=unkraut]'); n, x, l = await speichern(); soll(n == 'Hinter_Hof_25m.kmz' and 'relativeToStartPoint' in x, 'Unkraut 25 m: ' + n)
        await pg.click('#einst summary'); await pg.select_option('#sModus', 'agl'); soll(await pg.is_disabled('#bSpeichern'), 'AGL unter 30 m lässt sich speichern')
        await pg.click('[data-k=h][data-d="1"]'); soll(await pg.input_value('#w_h') == '30' and await pg.is_enabled('#bSpeichern'), 'Höhe + auf 30 m'); await pg.click('#bStd')
        await pg.click('#zweck [data-z=duengung]'); soll('Tempo 80' in await pg.inner_text('#kurz') and '5.7' in await pg.inner_text('#kurz'), 'Tempo 80 %: ' + await pg.inner_text('#kurz'))
        n, x, l = await speichern(); soll('autoFlightSpeed>5.73' in x, 'Tempo 80 % fehlt in der Datei'); await pg.click('[data-k=p][data-d="1"]'); soll('Tempo 90' in await pg.inner_text('#kurz'), 'Tempo +'); await pg.click('#bStd'); soll('Tempo 80' in await pg.inner_text('#kurz'), 'Vorgabe Tempo'); await pg.click('#zweck [data-z=unkraut]')
        await pg.click('#cInnen'); soll('5\u00a0m Abstand' in await pg.inner_text('#kurz') and await pg.is_hidden('#sModus'), 'Im Feld bleiben: Anzeige'); n, x, l = await speichern()
        soll(n == 'Hinter_Hof_25m_innen.kmz' and '<wpml:templateType>waypoint<' in x and 'realTimeFollowSurface' not in x, 'Im Feld bleiben: ' + n)
        await pg.click('#cGel'); await pg.wait_for_function("document.querySelector('#gelTxt').textContent.startsWith('Startpunkt setzen')"); soll(await pg.is_disabled('#bSpeichern'), 'Geländefolge ohne Startpunkt')
        await pg.click('#bStartOrt'); await pg.wait_for_function("document.querySelector('#gelTxt').textContent.includes('zu weit')")
        await pg.click('#bStart'); box = await pg.locator('#map').bounding_box(); await pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); await pg.wait_for_selector('#bSpeichern:enabled'); n, x, l = await speichern()
        import re
        soll(n == 'Hinter_Hof_25m_innen_gelaende.kmz' and len(set(re.findall('<wpml:height>([^<]+)', x))) > 5 and 'Gelände unter der Route' in await pg.inner_text('#kontrolle'), 'Geländefolge: ' + n)
        soll(any(' m' in t for t in await pg.locator('.wpNr').all_inner_texts()), 'Wegpunkte ohne Nummer und Höhe'); soll(await pg.evaluate("document.querySelector('#schritte').contains(document.querySelector('#bSpeichern'))"), 'Knöpfe scrollen nicht mit')
        await pg.click('#cGel'); await pg.click('#cInnen')
        await pg.click('#bFeld'); await pg.click('#fNah'); await pg.wait_for_selector('text=Nächstgelegene Felder')
        soll((await pg.locator('.zeile').first.inner_text()).startswith('Längmatt'), 'nächstes Feld'); await pg.click('#dlg [data-zu]')
        await pg.evaluate('Karte.map.setView([47.0109, 7.4207], 17)'); await pg.wait_for_timeout(500)
        soll('Längmatt' in await pg.locator('.fName').all_inner_texts(), 'Feldnamen fehlen auf der Karte')
        box = await pg.locator('#map').bounding_box(); await pg.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        soll('Längmatt' in await pg.inner_text('#bFeld'), 'Antippen wählt das Feld nicht'); await pg.wait_for_timeout(500)
        await pg.click('#bZeichnen')
        for x0, y0 in [(80, 60), (300, 60), (300, 200), (80, 200)]: await pg.click('#map', position={'x': x0, 'y': y0})
        await pg.click('#bFertig'); await pg.fill('#gName', 'Müller Süd/West'); await pg.click('#gOk'); n, x, l = await speichern(); soll(n == 'Mueller_Sued_West_25m.kmz', 'gezeichnetes Gebiet: ' + n)
        # Geplante Routen: am PC ablegen, auf der Fernbedienung öffnen, speichern, ändern, löschen
        pcx = await b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pc = await geraet(pcx)
        bereit = "document.querySelector('#syncText').textContent.startsWith('Felder vom')"
        await pc.goto(base + 'flugplan/'); await pc.wait_for_function(bereit)
        await pc.click('#bFeld'); await pc.fill('#fSuche', 'hinter'); await pc.click('.zeile'); await pc.click('#einst summary'); await pc.click('[data-k=h][data-d="-1"]'); await pc.click('#cInnen'); await pc.click('#cGel'); await pc.wait_for_function("App.feld.gel"); await pc.evaluate('App.startSetzen([7.402, 47.0006])')
        await pc.click('#bAblegen'); await pc.fill('#pName', 'Hinter Hof 2. Gabe'); await pc.fill('#pBem', 'vor <b>2.</b> Gabe'); await pc.click('#pOk'); await pc.wait_for_function("!localStorage.getItem('fp_dirty')")
        soll(len(ablage['d']['routen']) == 1 and ablage['d']['routen'][0]['w']['h'] == 75, 'Route nicht in der Dropbox')
        linien = 'JSON.stringify(App.rs.map(r => [r.linien, r.H]))'; am_pc = await pc.evaluate(linien)
        await pg.click('#bPlaene'); await pg.wait_for_selector('.planzeile'); soll('vor <b>2.</b> Gabe' in await pg.inner_text('.planzeile'), 'Bemerkung: ' + await pg.inner_text('.planzeile'))
        await pg.click('.planzeile .zeile'); soll(await pg.evaluate(linien) == am_pc and len(am_pc) > 100, 'Fluglinien auf beiden Geräten verschieden'); n, x, l = await speichern(); soll(n == 'Hinter_Hof_2_Gabe_75m_innen_gelaende.kmz', 'KMZ der geplanten Route: ' + n)
        soll(json.loads(await pg.evaluate("localStorage.getItem('fp_werte')"))['duengung'].get('h') is None, 'geöffnete Route ändert die Vorgaben des Geräts')
        await pg.reload(); await pg.wait_for_function(bereit); soll('2. Gabe' in await pg.inner_text('#planTxt') and await pg.input_value('#w_h') == '75', 'geöffnete Route nach Neustart weg')
        await pg.click('#einst summary'); await pg.click('[data-k=h][data-d="1"]'); soll('noch nicht abgelegt' in await pg.inner_text('#planTxt'), 'Änderung nicht angezeigt')
        await pg.click('#bAblegen'); await pg.click('#pOk'); await pg.wait_for_function("!localStorage.getItem('fp_dirty')")
        await pc.click('#syncBtn'); await pc.wait_for_function("document.querySelector('#w_h').value === '80'")  # PC übernimmt die Änderung
        daten['/jd-feldgrenzen.json']['fields']['f1'][1]['geo'] = ring(7.40, 47.0, .0042, .0013)
        await pc.evaluate("Daten.geo.rev = 'alt'"); await pc.click('#syncBtn'); await pc.wait_for_selector('#bGrzNeu'); soll('seither geändert' in await pc.inner_text('#planHinw'), 'Hinweis Feldgrenze')
        await pc.click('#bGrzNeu'); soll(await pc.is_hidden('#planHinw') and await pc.inner_text('#bAblegen') == 'Änderung ablegen', 'neue Grenze nicht übernommen')
        # ohne Internet ablegen, danach abgleichen
        await ctx.set_offline(True); await pg.click('#bAblegen'); await pg.fill('#pName', 'Offline'); await pg.click('#pNeu'); await pg.wait_for_function("document.querySelector('#syncText').textContent.includes('noch nicht in der Dropbox')")
        await ctx.set_offline(False); await pg.wait_for_function("!localStorage.getItem('fp_dirty')"); soll(len(ablage['d']['routen']) == 2, 'offline abgelegte Route fehlt')
        await pc.click('#bPlaene'); await pc.wait_for_function("document.querySelectorAll('.planzeile').length === 2"); soll('Offline' in await pc.locator('.planzeile').first.inner_text(), 'neuste nicht zuoberst')
        await pc.locator('[data-weg]').first.click(); await pc.click('#pNein'); soll(await pc.locator('.planzeile').count() == 2, 'Abbrechen löscht'); await pc.locator('[data-weg]').first.click(); await pc.click('#pJa')
        await pc.wait_for_function("!localStorage.getItem('fp_dirty')"); soll(await pc.locator('.planzeile').count() == 1, 'Löschen')
        await pg.click('#syncBtn'); await pg.wait_for_function("document.querySelector('#planBox').hidden"); soll('(1)' in await pg.inner_text('#bPlaene'), 'Löschen kommt nicht an')
        soll(await pg.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), 'Seite grösser als der Bildschirm'); await pcx.close()
        await pg.evaluate("ls('fp_werte', JSON.stringify({ zweck: 'unkraut', duengung: {}, unkraut: {} })); App.werteLaden(); App.setFeld(App.letzte.find(f => f.name.startsWith('Müller')))")
        await ctx.unroute('https://*.dropboxapi.com/**'); await ctx.route('https://*.dropboxapi.com/**', lambda r: r.abort())
        await pg.reload(); await pg.wait_for_timeout(800); soll('Müller' in await pg.inner_text('#bFeld') and await pg.is_enabled('#bSpeichern'), 'letztes Gebiet nach Neustart weg')
        await pg.click('#bFeld'); soll(await pg.locator('.zeile').count() == 6, 'Felder ohne Dropbox nicht auf dem Gerät'); await pg.click('#dlg [data-zu]')
        soll(await pg.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), 'Seite grösser als der Bildschirm')
    except Exception as e: err.append(str(e).split('\n')[0])
    fehler += [f'IM-Flugplan: {e}' for e in err]
    print(f"  {'✓' if not err else '✗'} IM-Flugplan: Feld wählen, Werte, Speichern, Standort, Antippen, Zeichnen, geplante Routen mit zwei Geräten, ohne Dropbox")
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
        await flugplan(b, base, fehler)
        await b.close()
    srv.shutdown()
    for f in fehler: print('    ' + f)
    print(f"\nBrowser-Rauchtest: {'in Ordnung' if not fehler else str(len(fehler)) + ' Fehler'}.")
    return 1 if fehler else 0

sys.exit(asyncio.run(main()))
