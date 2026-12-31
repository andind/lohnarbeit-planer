"""Browser-Rauchtest der IM-Programme (Tests v1.2) – zusätzlich zu node tests/pruefen.js, wenn ein Browser verfügbar ist.

Aufruf:   python3 tests/browser-rauchtest.py
Braucht:  Python 3 mit Playwright und Chromium (pip install playwright && python3 -m playwright install chromium)

Öffnet die Programme und die Startseite in einem echten Chromium (ohne Bildschirm).
Die Dropbox wird nur nachgebildet (keine echten Daten, kein Netz nötig). Geprüft wird:
  - das Programm startet ohne Fehler (pageerror, console.error ausser erwarteten 4xx-Antworten)
  - der Abgleich legt die Datendatei an und zeigt «Dropbox hh:mm»
  - IM-Verwaltung: jede Ansicht und jeder Spritzen-Reiter, Reiter anklicken, Auftrag öffnen
Ende mit Code 1, wenn etwas fehlschlägt. Am Repository wird nichts geändert.
"""
import asyncio, json, os, sys, tempfile, threading, functools, struct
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
        await cx.route('https://api3.geo.admin.ch/**', hoehen)
        async def parzelle(r):  # erfundene Parzellen: je 0.001° breit, 0.001° hoch, Nummer 101 und 102
            x = float(r.request.url.split('geometry=')[1].split(',')[0]); i = int((x - 7.46) * 1000)
            await r.fulfill(json={'results': [{'id': i, 'properties': {'number': str(101 + i), 'egris_egrid': f'CH{i}'}, 'geometry': {'type': 'Polygon', 'coordinates': ring(7.46 + i / 1000, 47.03, .001, .001)[0]}}]})
        await cx.route('https://api3.geo.admin.ch/**/identify**', parzelle)
        await cx.route('https://wfs.geodienste.ch/**', lambda r: r.fulfill(json={'features': [{'properties': {'Art': 'Acker_Wiese_Weide'}, 'geometry': {'type': 'Polygon', 'coordinates': ring(7.4601, 47.0299, .003, .002)[0]}}, {'properties': {'Art': 'Strasse_Weg'}, 'geometry': {'type': 'Polygon', 'coordinates': ring(7.4599, 47.0299, .0002, .002)[0]}}]}))
        await cx.route('https://wmts.geo.admin.ch/**', lambda r: r.abort())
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
        # Parzellen antippen: zwei Nachbarn, die erste mit 10 m Weg am Rand; Kunde ohne MyJohnDeere
        await pg.evaluate('Karte.map.setView([47.0309, 7.4614], 17, { animate: false })'); await pg.click('#bParz'); soll(await pg.is_disabled('#bFertig') and await pg.is_hidden('#bZurueck'), 'Parzellen: Knöpfe')
        tipp = lambda x: pg.evaluate(f"Karte.map.fire('click', {{ latlng: L.latLng(47.0305, {x}) }})"); fertig = "document.querySelector('#zTxt').textContent.startsWith('%s')"
        await tipp(7.4605); await pg.wait_for_function(fertig % '1 Parzelle · 0.7'); await tipp(7.4615); await pg.wait_for_function(fertig % '2 Parzellen · 1.6'); await tipp(7.4615); await pg.wait_for_function(fertig % '1 Parzelle · 0.7'); await tipp(7.4615); await pg.wait_for_function(fertig % '2 Parzellen · 1.6')
        ganz = await pg.inner_text('#zTxt'); soll('von 1.69 ha' in ganz, 'Parzellen: ' + ganz); await pg.click('#cAgri'); soll('1.69 ha' in await pg.inner_text('#zTxt') and 'von' not in await pg.inner_text('#zTxt'), 'ganze Parzellen'); await pg.click('#cAgri')
        await pg.click('#bFertig'); soll(await pg.input_value('#gName') == 'Parz. 101, 102', 'Name aus Parzellen'); await pg.fill('#gName', 'Hang'); await pg.fill('#gKunde', 'Neukunde Ruth'); await pg.click('#gOk')
        soll('Neukunde Ruth' in await pg.inner_text('#bFeld') and await pg.is_enabled('#bSpeichern') and await pg.evaluate("App.feld.geo.type") == 'Polygon', 'Feld aus Parzellen'); n, x, l = await speichern(); soll(n == 'Hang_25m.kmz', 'KMZ aus Parzellen: ' + n)
        await pg.click('#bEigen'); await pg.fill('#gName', 'Rain'); await pg.click('#gOk'); soll('Rain' in await pg.inner_text('#bFeld'), 'Umbenennen'); await pg.wait_for_function("!localStorage.getItem('fp_dirty')")
        # Geplante Routen: am PC ablegen, auf der Fernbedienung öffnen, speichern, ändern, löschen
        pcx = await b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pc = await geraet(pcx)
        bereit = "document.querySelector('#syncText').textContent.startsWith('Felder vom')"
        await pc.goto(base + 'flugplan/'); await pc.wait_for_function(bereit)
        await pc.click('#bFeld'); await pc.fill('#fSuche', 'hinter'); await pc.click('.zeile'); await pc.click('#einst summary'); await pc.click('[data-k=h][data-d="-1"]'); await pc.click('#cInnen'); await pc.click('#cGel'); await pc.wait_for_function("App.feld.gel"); await pc.evaluate('App.startSetzen([7.402, 47.0006])')
        await pc.click('#bAblegen'); await pc.fill('#pName', 'Hinter Hof 2. Gabe'); await pc.fill('#pBem', 'vor <b>2.</b> Gabe'); await pc.click('#pOk'); await pc.wait_for_function("!localStorage.getItem('fp_dirty')")
        routen = lambda: [x for x in ablage['d']['routen'] if x.get('art') != 'flaeche' and not x.get('del')]; eigene = lambda: [x for x in ablage['d']['routen'] if x.get('art') == 'flaeche']
        soll(len(routen()) == 1 and routen()[0]['w']['h'] == 75, 'Route nicht in der Dropbox'); soll(sorted((x['name'], x['kunde']) for x in eigene()) == [('Müller Süd/West', ''), ('Rain', 'Neukunde Ruth')], f'eigene Felder in der Dropbox: {eigene()}')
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
        # eigenes Feld am PC suchen und löschen
        await pc.click('#bPlanZu'); await pc.click('#bFeld'); await pc.fill('#fSuche', 'ruth rain'); soll(await pc.inner_text('.zeile .herk') == 'IM-Flugplan', 'Herkunft eigenes Feld'); await pc.fill('#fSuche', 'ngmatt'); soll(await pc.inner_text('.zeile .herk') == 'John Deere', 'Herkunft John Deere'); await pc.fill('#fSuche', 'ruth rain'); await pc.click('.zeile'); await pc.click('#bEigen'); await pc.click('#gWeg'); await pc.click('#gNein'); soll('Rain' in await pc.inner_text('#bFeld'), 'Abbrechen löscht Feld')
        await pc.click('#bEigen'); await pc.click('#gWeg'); await pc.click('#gJa'); await pc.wait_for_function("!localStorage.getItem('fp_dirty')"); soll('Feld wählen' in await pc.inner_text('#bFeld') and len([x for x in eigene() if not x.get('del')]) == 1, 'eigenes Feld löschen')
        await pg.click('#syncBtn'); await pg.wait_for_function("!App.letzte.some(f => f.name === 'Rain')"); soll(await pg.evaluate("!Karte.F.some(f => f.name === 'Rain')"), 'gelöschtes Feld noch auf der Karte')
        # ohne Internet ablegen, danach abgleichen
        await ctx.set_offline(True); await pg.click('#bAblegen'); await pg.fill('#pName', 'Offline'); await pg.click('#pNeu'); await pg.wait_for_function("document.querySelector('#syncText').textContent.includes('noch nicht in der Dropbox')")
        await ctx.set_offline(False); await pg.wait_for_function("!localStorage.getItem('fp_dirty')"); soll(len(routen()) == 2, 'offline abgelegte Route fehlt')
        await pc.click('#bPlaene'); await pc.wait_for_function("document.querySelectorAll('.planzeile').length === 2"); soll('Offline' in await pc.locator('.planzeile').first.inner_text(), 'neuste nicht zuoberst')
        await pc.locator('[data-weg]').first.click(); await pc.click('#pNein'); soll(await pc.locator('.planzeile').count() == 2, 'Abbrechen löscht'); await pc.locator('[data-weg]').first.click(); await pc.click('#pJa')
        await pc.wait_for_function("!localStorage.getItem('fp_dirty')"); soll(await pc.locator('.planzeile').count() == 1, 'Löschen')
        await pg.click('#syncBtn'); await pg.wait_for_function("document.querySelector('#planBox').hidden"); soll('(1)' in await pg.inner_text('#bPlaene'), 'Löschen kommt nicht an')
        soll(await pg.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), 'Seite grösser als der Bildschirm'); await pcx.close()
        await pg.evaluate("ls('fp_werte', JSON.stringify({ zweck: 'unkraut', duengung: {}, unkraut: {} })); App.werteLaden(); App.setFeld(App.letzte.find(f => f.name.startsWith('Müller')))")
        await ctx.unroute('https://*.dropboxapi.com/**'); await ctx.route('https://*.dropboxapi.com/**', lambda r: r.abort())
        await pg.reload(); await pg.wait_for_timeout(800); soll('Müller' in await pg.inner_text('#bFeld') and await pg.is_enabled('#bSpeichern'), 'letztes Gebiet nach Neustart weg')
        await pg.click('#bFeld'); soll(await pg.locator('.zeile').count() == 7, 'Felder ohne Dropbox nicht auf dem Gerät'); await pg.click('#dlg [data-zu]')
        soll(await pg.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), 'Seite grösser als der Bildschirm')
    except Exception as e: err.append(str(e).split('\n')[0])
    fehler += [f'IM-Flugplan: {e}' for e in err]
    print(f"  {'✓' if not err else '✗'} IM-Flugplan: Feld wählen, Werte, Speichern, Standort, Antippen, Zeichnen, Parzellen, eigene Felder, geplante Routen mit zwei Geräten, ohne Dropbox")
    await ctx.close()


def ndvi_tif():
    """Kleines Index-GeoTIFF (ein Kanal, Kommazahlen, WGS84) über dem erfundenen Feld."""
    n = 16; daten = struct.pack(f'<{n * n}f', *[.2 + .6 * i / n for j in range(n) for i in range(n)])
    felder = [(256, 3, [n]), (257, 3, [n]), (258, 3, [32]), (259, 3, [1]), (262, 3, [1]), (273, 4, None), (277, 3, [1]), (278, 3, [n]), (279, 4, [len(daten)]), (339, 3, [3]),
              (33550, 12, [.004 / n, .0013 / n, 0]), (33922, 12, [0, 0, 0, 7.40, 47.0013, 0]), (34735, 3, [1, 1, 0, 2, 1024, 0, 1, 2, 2048, 0, 1, 4326])]
    pos = 8 + 2 + 12 * len(felder) + 4; zusatz = b''; ifd = struct.pack('<H', len(felder)); start = pos + sum(struct.calcsize(f"<{len(w)}{ {3: 'H', 12: 'd'}[t]}") for _, t, w in felder if w and len(w) > 1)
    for tag, t, w in felder:
        w = w or [start]; roh = struct.pack(f"<{len(w)}{ {3: 'H', 4: 'I', 12: 'd'}[t]}", *w)
        if len(roh) > 4: ifd += struct.pack('<HHII', tag, t, len(w), pos + len(zusatz)); zusatz += roh
        else: ifd += struct.pack('<HHI', tag, t, len(w)) + roh.ljust(4, b'\0')
    return struct.pack('<2sHI', b'II', 42, 8) + ifd + struct.pack('<I', 0) + zusatz + daten


async def applikationskarte(b, base, fehler):
    """IM-Applikationskarten (ab v1.46, vier Schritte): vom Feld über Ertragskarte und Zonen bis zum Senden, «Nur Feldgrenze», Handy. Erfundene Felder."""
    ring = lambda x, y, dx, dy: [[[[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]]]]
    w, h = 64, 32
    dateien = {
        '/jd-sync.json': {'format': 'jd-sync', 'stand': '2026-12-28T06:00:00Z', 'clients': [{'id': 'k1', 'name': 'Muster Hans'}, {'id': 'k2', 'name': 'Beispiel Anna'}], 'farms': [{'id': 'b1', 'name': 'Hof Muster', 'client': 'k1'}],
                          'fields': [{'id': 'f1', 'name': 'Hinter Hof', 'client': 'k1', 'farm': 'b1', 'flaeche': 4.2}, {'id': 'f2', 'name': 'Längmatt', 'client': 'k2', 'flaeche': 2.1}]},
        '/jd-feldgrenzen.json': {'format': 'jd-feldgrenzen', 'stand': '2026-12-28T06:00:00Z', 'fields': {
            'f1': [{'id': 'g2', 'name': 'Alt', 'aktiv': False, 'ha': 4.0, 'geo': ring(7.40, 47.0, .0038, .0013)}, {'id': 'g1', 'name': 'Neu', 'aktiv': True, 'ha': 4.2, 'geo': ring(7.40, 47.0, .0040, .0013)}],
            'f2': [{'id': 'g3', 'name': 'Grenze', 'aktiv': True, 'ha': 2.1, 'geo': ring(7.42, 47.01, .0014, .0018)}]}},
        '/jd-ertrag/index.json': {'format': 'jd-ertrag-index', 'ernten': [{'id': 'e1', 'field': 'f1', 'start': '2026-07-20T10:00:00Z', 'crop': 'Weizen', 'ha': 4.2, 'mittel': 7, 'einheit': 't/ha'}]},
        '/jd-ertrag/e1.json': {'w': w, 'h': h, 'lon0': 7.3999, 'lat0': 47.0014, 'dlon': .0042 / w, 'dlat': .0015 / h, 'cell': 5, 'unit': 't/ha', 'vals': [5 + 4 * i / w for j in range(h) for i in range(w)]}}
    rev, err = {k: 1 for k in dateien}, []

    async def dropbox(r):
        u = r.request.url; a = json.loads(r.request.headers.get('dropbox-api-arg') or r.request.post_data or '{}'); pf = a.get('path', '')
        if 'files/upload' in u:
            rev[pf] = rev.get(pf, 0) + 1
            try: dateien[pf] = json.loads(r.request.post_data)
            except Exception: dateien[pf] = '(binär)'
            return await r.fulfill(json={'rev': f'{pf}#{rev[pf]}'})
        if pf.startswith('rev:'): pf = pf[4:].split('#')[0]
        if pf not in dateien: return await r.fulfill(status=409, json={'error_summary': 'path/not_found/'})
        return await r.fulfill(json={'rev': f'{pf}#{rev[pf]}'} if 'get_metadata' in u else dateien[pf])

    async def geraet(**kw):
        cx = await b.new_context(service_workers='block', accept_downloads=True, **kw)
        await cx.route(lambda u: not u.startswith(base), lambda r: r.abort()); await cx.route('https://*.dropboxapi.com/**', dropbox)
        await cx.add_init_script("if (!localStorage.getItem('appkarte.dbx.tok')) localStorage.setItem('appkarte.dbx.tok', JSON.stringify({access:'A0',refresh:'R',exp:Date.now()+3600e3})); delete window.showSaveFilePicker; delete window.showDirectoryPicker")
        s = await cx.new_page(); s.set_default_timeout(6000)
        s.on('pageerror', lambda e: err.append(str(e)))
        s.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        await s.goto(base + 'applikationskarte/'); await s.wait_for_function("document.querySelector('#standTxt').textContent.startsWith('Dropbox ') && JD.geo && YK.index")
        return s

    def soll(ok, text):
        if not ok: err.append(text)
    kopf = lambda s, i: s.inner_text(f'[data-schritt="{i}"] .kopf')
    passt = "(() => { const p = document.querySelector('#panel').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight && ![...document.querySelectorAll('#schritte *')].some(e => e.offsetParent && e.getBoundingClientRect().right > p.right + 1); })()"
    try:
        pg = await geraet(viewport={'width': 1440, 'height': 900})
        await pg.click('#bFeld'); await pg.fill('#feldQ', 'muster'); soll(await pg.locator('.zeile').count() == 1, 'Feldsuche'); await pg.click('.zeile')
        soll('Hinter Hof' in await pg.inner_text('#bFeld') and 'Fläche 4.3' in await pg.inner_text('#fieldInfo'), 'Feld wählen lädt die aktive Grenze nicht: ' + await pg.inner_text('#fieldInfo'))
        soll(await pg.evaluate('S.betrieb') == 'Hof Muster', 'Betrieb nicht übernommen'); soll(not await pg.is_visible('#nfRow'), 'Feld zuordnen trotz John-Deere-Feld sichtbar')
        await pg.click('#jdFeldRow summary'); soll(await pg.locator('.grzi').count() == 2, 'Feldgrenzen in MyJohnDeere fehlen')
        await pg.check('#cVg'); soll(await pg.is_visible('#iVgBreite') and 'ha' in await pg.inner_text('#vgHa'), 'Vorgewende'); await pg.uncheck('#cVg'); soll(await pg.evaluate(passt), 'Schritt 1 läuft über')
        await pg.click('[data-weiter="1"]'); await pg.click('[data-q="ertrag"]'); await pg.check('[data-yk]'); await pg.click('#bYkShow'); await pg.wait_for_selector('#idxSec', state='visible')
        soll('Weizen' in await pg.inner_text('#idxTitle') and not await pg.evaluate('pzPref.zonen') and await pg.evaluate('pzPref.idx'), 'Ertragskarte: Bild ohne Zonen erwartet'); await pg.click('#bKbAdd'); await pg.click('[data-q="kombi"]'); soll(await pg.locator('.kbi').count() == 1, 'Kombination')
        for q in ('sat', 'drohne'): await pg.click(f'[data-q="{q}"]'); soll(await pg.evaluate(passt), f'Schritt 2 {q} läuft über')
        await pg.click('[data-weiter="2"]'); soll(await pg.evaluate('pzPref.zonen && !pzPref.idx'), 'Schritt 3: Zonen ohne Bild erwartet')
        await pg.fill('#iProdukt', 'Dünger 27 %'); await pg.click('#bS2Zones'); soll(await pg.locator('.z').count() >= 3, 'Zonen erstellen'); n = await pg.evaluate('S.zones.length')
        await pg.click('#bS2Zones'); await pg.click('#bS2ReplYes'); soll(await pg.evaluate('S.zones.length') == n, 'Zonen ersetzen'); await pg.check('#cZr'); soll(await pg.is_visible('#iZrAz') and await pg.evaluate(passt), 'In Fahrtrichtung'); await pg.uncheck('#cZr')
        await pg.click('#bZonePoly'); await pg.click('#bFinish'); await pg.click('#bCancel')  # «Fertig» darf nicht verdeckt sein (Legende)
        await pg.click('#bZoneRect'); soll(await pg.is_visible('#drawbar'), 'Zeichnen'); m = await pg.locator('#map').bounding_box()
        await pg.mouse.click(m['x'] + 400, m['y'] + 420); await pg.mouse.move(m['x'] + 480, m['y'] + 470); await pg.mouse.click(m['x'] + 500, m['y'] + 480); await pg.wait_for_timeout(200); soll(await pg.evaluate('S.zones.length') == n + 1, 'Rechteck zeichnen')
        await pg.click('[data-weiter="3"]'); soll('ha' in await pg.inner_text('#sHa') and f'{n + 1} Zonen · Dünger' in await kopf(pg, 2), 'Kontrolle: ' + await kopf(pg, 2))
        await pg.click('#bSendOC'); await pg.click('#askBtns [value="save"]'); await pg.wait_for_selector('.upit')
        auftrag = [v for k, v in dateien.items() if k.startswith('/jd-upload/') and k.endswith('.json')]; soll(len(auftrag) == 1 and auftrag[0]['art'] == 'rx' and auftrag[0]['feldId'] == 'f1', 'Auftrag /jd-upload'); soll('übertragen' in await pg.inner_text('#bStand'), 'Knopf oben rechts zeigt die Übertragung nicht')
        async with pg.expect_download() as d: await pg.click('#bExport')
        soll((await d.value).suggested_filename.endswith('.zip'), 'Export als Datei'); await pg.wait_for_timeout(500); soll(len(dateien.get('/applikationskarten.json', {}).get('projekte', [])) == 1, 'Karte nicht in der Dropbox')
        await pg.click('#bKarte'); soll(await pg.evaluate('map.hasLayer(lk) && !map.hasLayer(luft)'), 'Landeskarte'); await pg.click('#bKarte'); soll(await pg.evaluate('!map.hasLayer(lk) && !map.hasLayer(luft) && fieldLayer.options.color') == '#1d211e' and await pg.inner_text('#bKarte') == 'Luftbild', 'Hintergrund aus')
        await pg.click('#bKarte'); soll(await pg.evaluate('map.hasLayer(luft) && fieldLayer.options.color') == '#ffffff', 'Luftbild'); await pg.click('#bKarte')
        # Ebenen (v1.48): Feldgrenze, Grundlage und GeoTIFF schalten, Wahl bleibt beim Schrittwechsel, Reihenfolge wird gemerkt
        await pg.click('#bEbenen'); soll(not await pg.locator('#cLk').count() and await pg.is_disabled('#cOrtho'), 'Ebenen: Landeskarte weg, GeoTIFF ohne Bild gesperrt')
        await pg.uncheck('#cGrz'); soll(not await pg.evaluate('map.hasLayer(fieldLayer)'), 'Feldgrenze ausblenden'); await pg.check('#cGrz'); soll(await pg.evaluate('map.hasLayer(fieldLayer)'), 'Feldgrenze einblenden')
        await pg.check('#cIdxL'); await pg.evaluate('schrittAuf(2); schrittAuf(3)'); soll(await pg.evaluate('map.hasLayer(s2Layer) && map.hasLayer(previewLayer)'), 'Grundlage von Hand bleibt nicht')
        z = "k => +map.getPane(k).style.zIndex"; soll(await pg.evaluate(f"({z})('zonen') > ({z})('idx')"), 'Standard-Reihenfolge')
        await pg.click('[data-eb="idx"] [data-r="-1"]'); soll(await pg.evaluate(f"({z})('idx') > ({z})('zonen') && ({z})('grz') > ({z})('idx')") and await pg.evaluate("localStorage['appkarte.ebenen']") == '["grz","idx","zonen","bb","parz","ortho"]', 'Reihenfolge ändern')
        await pg.evaluate("stopEdit(); map.fitBounds(zoneLayers.get(S.zones[0].id).getBounds()); select(null)"); await pg.wait_for_timeout(500)
        soll(await pg.evaluate("(() => { const m = document.querySelector('#map').getBoundingClientRect(), c = turf.pointOnFeature(feat(S.zones[0].geom)).geometry.coordinates, p = map.latLngToContainerPoint([c[1], c[0]]), e = document.elementFromPoint(m.left + p.x, m.top + p.y); return e.matches('path.leaflet-interactive'); })()"), 'Zone unter der Grundlage nicht anklickbar')
        await pg.set_input_files('#fOr', files=[{'name': 'test_ndvi.tif', 'mimeType': 'image/tiff', 'buffer': ndvi_tif()}]); await pg.wait_for_function("!document.querySelector('#cOrtho').disabled")
        soll('test_ndvi.tif' in await pg.inner_text('#eb_ortho') and await pg.evaluate('map.hasLayer(ortho.layer)'), 'GeoTIFF laden'); await pg.uncheck('#cOrtho'); soll(not await pg.evaluate('map.hasLayer(ortho.layer)'), 'GeoTIFF ausblenden')
        await pg.click('#bEbStd'); soll(await pg.evaluate("map.hasLayer(ortho.layer) && !map.hasLayer(s2Layer) && ebFolge.join() === EB_STD.join()"), 'Standard wiederherstellen'); await pg.evaluate('orRemove()'); await pg.click('#bEbenen'); soll(not await pg.is_visible('#ebenen'), 'Ebenen schliessen')
        await pg.click('#bStand'); soll('2 Kunden' in await pg.inner_text('#jdInfo') and await pg.is_visible('#bJdReq'), 'Fenster MyJohnDeere'); await pg.keyboard.press('Escape'); soll(not await pg.is_visible('#wStand'), 'Escape schliesst das Fenster nicht')
        await pg.click('[data-m="grenze"]'); soll(not await pg.is_visible('[data-schritt="2"]') and await pg.is_visible('#bFieldExport') and await pg.is_visible('#bGrzSave') and not await pg.is_visible('#bExport'), '«Nur Feldgrenze»')
        await pg.click('#bGrzSave'); soll(await pg.is_visible('#grzName'), 'Feldgrenze speichern'); await pg.click('#bGrzSaveYes'); await pg.wait_for_timeout(300); soll(any(isinstance(v, dict) and v.get('art') == 'grenze' for v in dateien.values()), 'Auftrag Feldgrenze')
        await pg.click('[data-m="rx"]'); await pg.click('[data-schritt="2"] .kopf'); await pg.fill('#iProdukt', 'geändert'); await pg.click('[data-schritt="0"] .kopf'); await pg.click('#bFeld'); await pg.click('.zeile:has-text("Längmatt")'); await pg.click('#askBtns [value="no"]'); await pg.wait_for_timeout(300)
        soll('Längmatt' in await pg.inner_text('#bFeld') and await pg.evaluate('S.zones.length') == 0 and 'Fläche' in await pg.inner_text('#fieldInfo'), 'Feldwechsel')
        soll(await pg.evaluate('S.betrieb') != 'Hof Muster', 'Betrieb des vorherigen Kunden behalten')
        # neues Feld erfassen: zuerst der Kunde; Abbrechen ändert nichts; bestehender Name nimmt das Feld aus MyJohnDeere
        async def neu(kunde, feld):
            await pg.click('#bFeld'); await pg.click('#bFeldNeu'); soll(not await pg.is_visible('#neuFeld'), 'Neues Feld: zuerst der Kunde'); await pg.fill('#neuQ', kunde); await pg.press('#neuQ', 'Enter'); await pg.fill('#neuFeld', feld); await pg.press('#neuFeld', 'Enter'); await pg.wait_for_timeout(150)
        await pg.click('[data-schritt="2"] .kopf'); await pg.fill('#iProdukt', 'nochmals'); await pg.click('[data-schritt="0"] .kopf')
        auftraege = lambda: [v for k, v in dateien.items() if k.startswith('/jd-upload/') and isinstance(v, dict) and v.get('art') == 'feld']
        await neu('muster', 'Neuland'); await pg.click('#askBtns [value="cancel"]'); await pg.wait_for_timeout(150); soll(await pg.evaluate("S.feld === 'Längmatt' && S.kunde === 'Beispiel Anna'") and not auftraege(), 'Neues Feld: Abbrechen'); await pg.keyboard.press('Escape')
        await neu('muster', 'Neuland'); await pg.click('#askBtns [value="no"]'); await pg.wait_for_selector('#nfRow', state='visible'); soll(await pg.evaluate("S.feld === 'Neuland' && !S.field && S.kunde === 'Muster Hans' && S.betrieb === 'Hof Muster'") and 'Neuland' in await pg.inner_text('#bFeld'), 'Neues Feld erfassen')
        soll(len(auftraege()) == 1 and auftraege()[0]['kunde'] == 'Muster Hans' and auftraege()[0]['betrieb'] == 'Hof Muster' and 'grenze' not in auftraege()[0] and 'wird in MyJohnDeere angelegt' in await pg.inner_text('#nfInfo') and not await pg.is_visible('#bZuordnen'), 'Auftrag neues Feld')
        await neu('Muster', 'neuland'); await pg.wait_for_timeout(150); soll(len(auftraege()) == 1, 'Neues Feld doppelt angelegt')
        await pg.evaluate("upSave(upAll().map(x => x.art === 'feld' ? { ...x, status: 'fehler', meldung: 'Testfehler' } : x)); nfUI()"); soll('Testfehler' in await pg.inner_text('#nfInfo') and await pg.is_visible('#bZuordnen'), 'Fehler beim Anlegen')
        await pg.evaluate("upSave(upAll().map(x => x.art === 'feld' ? { ...x, status: 'ok' } : x)); JD.stamm.fields.push({ ...JD.stamm.fields.find(f => f.id === 'f1'), id: 'f9', name: 'Neuland' }); jdFieldCheck(false)"); soll(await pg.evaluate("JD.field.id === 'f9'") and not await pg.is_visible('#nfRow'), 'Neues Feld nach dem Abgleich'); await pg.evaluate("JD.stamm.fields.pop(); resetKeep()")
        await neu('Beispiel', 'längmatt'); soll(await pg.evaluate('JD.field.id === "f2" && !!S.field') and len(auftraege()) == 1, 'Bestehendes Feld wird nicht verwendet')
        await pg.click('#bFeld'); await pg.click('#bFeldNeu'); await pg.fill('#neuQ', 'Fremd Kurt'); soll(await pg.locator('#neuKunden .zeile').count() == 0 and 'Operations Center' in await pg.inner_text('#neuKunden'), 'Kunde ausserhalb MyJohnDeere'); await pg.keyboard.press('Escape')
        # ältere Karte mit Kunde ausserhalb MyJohnDeere: öffnen, nie mit fremdem Feld verknüpfen, ausgeben nach Rückfrage, zuordnen ohne Verlust
        await pg.evaluate("window.alt = JSON.parse(JSON.stringify(S)); loadState({ ...alt, kunde: 'Fremd Kurt', feld: 'Hinter Hof', modus: 'grenze' }); window.ha2 = areaHa(feat(S.field))"); soll(await pg.evaluate("S.kunde === 'Fremd Kurt' && !JD.field && !!S.field") and await pg.is_visible('#bZuordnen'), 'Ältere Karte öffnen')
        await pg.evaluate('schrittAuf(3)'); await pg.click('#bFieldExport')
        async with pg.expect_download(): await pg.click('#askBtns [value="ok"]')
        await pg.click('#bFieldExport'); await pg.click('#askBtns [value="zu"]'); await pg.wait_for_selector('#zuInfo', state='visible'); await pg.click('.zeile:has-text("Hinter Hof")'); await pg.wait_for_timeout(200); soll(await pg.evaluate("JD.field.id === 'f1' && S.kunde === 'Muster Hans' && areaHa(feat(S.field)) === ha2"), 'Ältere Karte zuordnen'); await pg.click('[data-m="rx"]'); await pg.evaluate('schrittAuf(0)')
        # Grenze aus Datei: Name ist nur Vorschlag, die Grenze bleibt beim Zuordnen, auch bei anderem Kunden
        gj = json.dumps({'type': 'Feature', 'properties': {'name': 'Feld aus Datei'}, 'geometry': {'type': 'Polygon', 'coordinates': ring(7.43, 47.02, .002, .001)[0]}}).encode()
        for ziel in ('neu', 'liste'):
            await pg.evaluate("resetKeep()"); await pg.set_input_files('#fField', files=[{'name': 'x.geojson', 'mimeType': 'application/json', 'buffer': gj}]); await pg.wait_for_function('!!S.field'); await pg.evaluate("window.ha1 = areaHa(feat(S.field))")
            if ziel == 'neu':
                await pg.click('#bFeld'); await pg.click('#bFeldNeu'); await pg.click('#neuKunden .zeile:has-text("Muster Hans")'); soll(await pg.input_value('#neuFeld') == 'Feld aus Datei' and await pg.is_checked('#cNeuGrz'), 'Name aus der Datei als Vorschlag'); await pg.click('#bNeuOk'); await pg.wait_for_selector('#nfRow', state='visible'); soll(len(auftraege()[-1].get('grenze', {}).get('geo', [])) == 1, 'Grenze im Auftrag')
            else: await pg.click('#bFeld'); await pg.click('.zeile:has-text("Längmatt")')
            await pg.wait_for_timeout(200); soll(await pg.evaluate("areaHa(feat(S.field)) === ha1 && !S.feldVorl && S.feld") == ('Feld aus Datei' if ziel == 'neu' else 'Längmatt'), f'Grenze aus Datei zuordnen ({ziel})')
        # Aufruf aus der IM-Verwaltung
        iv = await geraet(viewport={'width': 1100, 'height': 760}); await iv.goto(base + 'applikationskarte/?kunde=Muster%20Hans&feld=Hinter%20Hof&fid=f1'); await iv.wait_for_function("JD.field && S.field"); soll('Hinter Hof' in await iv.inner_text('#bFeld') and await iv.evaluate('S.kunde + S.betrieb') == 'Muster HansHof Muster', 'Aufruf aus der IM-Verwaltung'); await iv.close()
        # Grenze ohne Kunde und Feld bleibt beim Wählen des Feldes erhalten
        await pg.evaluate("S.kunde = S.feld = ''; syncForm(); render(); window.ha0 = areaHa(feat(S.field))"); await pg.click('#bFeld'); await pg.click('.zeile:has-text("Hinter Hof")'); await pg.wait_for_timeout(200); soll(await pg.evaluate('areaHa(feat(S.field)) === ha0 && S.feld === "Hinter Hof"'), 'gezeichnete Grenze beim Feldwählen verloren')
        # zweites Gerät: Handy hochkant, gespeicherte Karte öffnen
        hy = await geraet(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); await hy.wait_for_function('projAll().length === 1')
        await hy.click('#bOpen'); await hy.click('button.o'); soll(f'{n + 1} Zonen' in await kopf(hy, 2), 'Karte auf dem Handy öffnen')
        for i in range(4):
            if i: await hy.click(f'[data-schritt="{i}"] .kopf')
            soll(await hy.evaluate(passt), f'Handy: Schritt {i + 1} läuft über')
        soll((await hy.locator('#map').bounding_box())['height'] > 300, 'Handy: Karte zu klein'); await hy.click('#bFieldZoom'); await hy.click('#search', position={'x': 190, 'y': 20}); await hy.click('#bKarte'); await hy.click('#bEbenen'); await hy.click('#bEbStd'); soll(await hy.evaluate("(() => { const r = document.querySelector('#ebenen').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()"), 'Handy: Ebenen ausserhalb')
        await hy.set_viewport_size({'width': 844, 'height': 390}); await hy.wait_for_timeout(200); soll(await hy.evaluate(passt), 'Handy quer läuft über'); await hy.click('#bEbenen'); await hy.click('#bFieldZoom'); await hy.click('#search', position={'x': 120, 'y': 20})
    except Exception as e: err.append(' '.join(str(e).split('\n')[:3]))
    fehler += [f'IM-Applikationskarten: {e}' for e in err]
    print(f"  {'✓' if not err else '✗'} IM-Applikationskarten: Feld, Ertragskarte, Zonen, Senden, Export, «Nur Feldgrenze», Feldwechsel, Karte auf dem Handy öffnen")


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
        await applikationskarte(b, base, fehler)
        await b.close()
    srv.shutdown()
    for f in fehler: print('    ' + f)
    print(f"\nBrowser-Rauchtest: {'in Ordnung' if not fehler else str(len(fehler)) + ' Fehler'}.")
    return 1 if fehler else 0

sys.exit(asyncio.run(main()))
