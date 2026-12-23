# IM-Programme – Arbeitsnotizen für die Weiterentwicklung

Programme von Andreas Indermühle, «Indermühle Lohnarbeiten · Maschinenvermietung», Schüpfen. Alles auf Deutsch (Schweizer Schreibweise, «ss»).
Diese Datei beschreibt den **heutigen Stand, die Regeln und die festgelegten Entscheidungen**. Die frühere, ausführliche Fassung mit allen
Versionsnotizen liegt in `doku/arbeitsnotizen-archiv.md` (nur zum Nachschlagen, nicht mehr ergänzen); die Geschichte steht in den
Commit-Nachrichten und in den Docs «Entstehungsgeschichte» / «Programmbeschrieb» / «Programmbeschrieb IM-Applikationskarten» (vom Wochenabschluss nachgeführt).

## Programme

| Programm | Ordner | Version (Ort) | Daten in Dropbox | localStorage |
|---|---|---|---|---|
| **IM-Verwaltung** (früher IM-Verwalter / Lohnarbeit-Planer) | `/` (app.js, imv/, kulturen.js, betrieb.js) | `APP_VERSION`/`APP_STAND` in app.js, `CACHE 'lohnarbeit-vNN'` in sw.js | `/planung.json` | `lp_*` |
| **IM-Faktura** (Rechnungen, QR, Buchungen AgroOffice, **Kunden**) | `faktura/` | `APP_VERSION` in faktura/app.js, `CACHE` in sw.js | `/faktura.json`, Eingang `/faktura-eingang/` | `mf_*` |
| **IM-Vermietung** (Maschinenvermietung) | `vermietung/` | `APP_VERSION`/`APP_STAND` in vermietung/app.js, `CACHE` | `/vermietung.json` | `mv_*` |
| **IM-Teile** (Teilebestellungen, seit 23.12.2026) | `teile/` (mail.js, pdf.js, app.js) | `APP_VERSION`/`APP_STAND` in teile/app.js, `CACHE` | `/teile.json` | `tt_*` |
| **IM-Rindermast** (Auswertung Rindviehmast, seit 23.12.2026) | `mast/` (pdf-lesen.js, belege.js, auswertung.js, app.js) | `APP_VERSION`/`APP_STAND` in mast/app.js, `CACHE` | `/mast.json` | `rm_*` |
| **IM-Applikationskarten** (Rx-Karten, Feldgrenzen) | `applikationskarte/` | `VERSION` in index.html, `CACHE 'appkarte-vX.Y'` | `/applikationskarten.json` | `appkarte.*` |
| **IM-Feldbereinigung** (Felder/Grenzen im Operations Center aufräumen, nur PC) | `feldbereinigung/` | `VERSION`/`STAND` in index.html (kein Service Worker) | `/feldbereinigung.json` | `feldber.*` |
| **Startseite IM-Programme** | `start/` | `VERSION`/`STAND` in index.html, `CACHE 'imstart-vX.Y'` | keine (liest nur) | `imstart_*` |
| **IM-Vermessung** (Android-Tablet-App: Grenzsteinsuche mit RTK/u-blox, Aufnahmen, Linien/Flächen) | **nicht im Repository** (eigenes Android-Projekt, APK) | `AppInfo.VERSION` | `/vermessung.json` (schreibt), `/jd-upload/` (Feldgrenzen), liest `jd-sync.json`/`jd-feldgrenzen.json` | – |
| Gemeinsamer Code | `gemeinsam/im-basis.js` | `IM_BASIS` | – | – |
| NAS-Dienst **jd-sync** | `nas-dienst/jd-sync/` | `VERSION`/`STAND` in app/server.js | `jd-*.json`, `/jd-upload/`, `/jd-ertrag/`, `/Sicherungen/` | – |
| NAS-Dienst **im-web** (Plan B / Notbetrieb) | `nas-dienst/im-web/` | `VERSION` in daten/server.js + Kopfzeilen | – | `im_nas` |
| Automatische Tests | `tests/` | `tests/LIESMICH.md` | – | – |

- Programmnamen seit v129 «IM-Verwaltung» usw.; **Ordner, Dateien, Adressen und Speicher-Schlüssel bleiben bewusst alt** (`lp_*`, `lohnarbeit-vNN`, `applikationskarte/`), damit installierte Apps weiterlaufen.
- Öffentliche Seite `info/index.html` (Deutsch/Englisch) für den John-Deere-Production-Antrag: Zweck, genutzte JD-Daten und Scopes, Datenschutz, Kontakt. **Bei neuen JD-Schnittstellen dort nachführen.** Kein JD-Logo (Sandbox-Regel). JD-App auf developer.deere.com heisst seit 10.12.2026 «IM-Verwaltung» (vorher «Auswertungsprogramm Lohnarbeiten», Production freigegeben 11.12.2026, API-Lizenzvertrag IC-186621 ohne Versicherungsklausel, Ticket 4749309); File Transfers ist weder lizenziert noch umgesetzt – erst auf der Info-Seite nennen, wenn eingebaut.

## Technik
- Reine Web-Apps (HTML/JS/CSS, **keine Fremdbibliotheken**, ausser den Karten-Bibliotheken von IM-Applikationskarten – seit v1.37 **lokal** in `applikationskarte/lib/`, Schriften in `gemeinsam/schriften/`; **nie wieder von unpkg/CDN/Google Fonts laden**), PWAs; laufen auf Windows-PC, iPhone, iPad mini, Galaxy Tab Active3.
- Hosting GitHub Pages aus `andind/lohnarbeit-planer` (Branch `main`, **öffentlich**). Die Programme brauchen **relative Pfade** – nie feste `andind.github.io`-Adressen in den Code (sonst läuft der Notbetrieb vom NAS nicht).
- Daten lokal im Browser + Abgleich mit Dropbox (App-Ordner, OAuth PKCE ohne Server, alle Programme **dieselbe Dropbox-App**, je Programm eine Redirect-URI `…/<ordner>/` in der Dropbox App Console, für den Notbetrieb zusätzlich `http://localhost:8788/lohnarbeit-planer/…`).
- `config.js` jedes Programms enthält den Dropbox-App-Key – **nie überschreiben**. **Nie Zugangsdaten ins Repository** (Client-ID/Secret, Tokens, Telegram, NAS-Schlüssel liegen nur auf dem NAS in `data/` bzw. docker-compose.yml).
- **Abgleich**: Datensätze `{id, upd}` je Sammlung (`COLL`); `mergeData` – neuere `upd` gewinnt, Löschen als Löschvermerk; Hochladen mit `mode update rev`, bei Konflikt neu laden und zusammenführen (bis 4 Durchgänge).
- **Gemeinsame Dropbox-Anmeldung**: `imTokUebernehmen(eigenerSchlüssel)` übernimmt ohne eigene Anmeldung die eines anderen Programms (`IM_TOK_KEYS` lp_tok, mf_tok, mv_tok, imstart_tok, appkarte.dbx.tok, feldber.dbx.tok); abgelehnter Refresh-Token → `imTokUngueltig` (`im_tok_bad`); Abmelden = `imTokAbmelden` (alle Programme). IM-Applikationskarten und IM-Feldbereinigung haben eine **Kopie** dieser Funktionen – bei Änderungen beide Stellen nachführen.
- Manifest-`id` immer der volle Pfad (`/lohnarbeit-planer/<ordner>/`), **nie `"./"`** (Chrome löst gegen den Ursprung auf → zwei Apps mit gleicher ID). **Geltungsbereich (`scope`) der IM-Verwaltung = `./index.html`** (v172, `id` bleibt `/lohnarbeit-planer/`): mit `scope ./` umfasste ihre App alle Unterordner, und die anderen Programme liessen sich nicht installieren («App ist bereits installiert»). `imvAdresse()` schreibt `…/lohnarbeit-planer/` auf `…/index.html` um (auch nach der Dropbox-Anmeldung). Kein `scope` eines Programms darf den Ordner eines anderen enthalten (Test `programme-start`).
- Programme verlinken die Startseite (Symbol links in der Titelleiste bzw. «⌂»); jedes Programm bleibt direkt erreichbar.

### NAS-Dienst jd-sync (Synology DS223j, Docker, Node 20, `nas-dienst/jd-sync/`)
- Andreas kopiert den Ordner selbst aufs NAS (als ZIP ohne `data/`); `docker-compose.yml` dort nicht überschreiben.
- Gleicht MyJohnDeere ab → Dropbox `jd-sync.json` (Kunden, Felder, Vermessungen mit Grenz-IDs), `jd-arbeiten.json` (Arbeitsgänge), `jd-feldgrenzen.json` (Geometrie der Vermessungen je Feld-ID, GeoJSON `[lon,lat]`), `jd-grenzen.json` (virtuelle Feldgrenzen aus der Bedeckung). Anfrage über `jd-sync-request.json`. Mindestversion in der IM-Verwaltung `NAS_MIN`.
- **Bedeckungskarte** je Arbeitsgang über die Operations Data Export API (`oxRequest`, SHAPEFILE/Point/EachSection, METRIC; Rückfall `/fieldOps` bis Nov. 2027): Fläche ohne Überlappungen `haB` (Raster, Lücken < 10 m² innerhalb zählen als bearbeitet), virtuelle Feldgrenze (`gridBoundary`, WGS84-Ellipsoid `geoK`); `COV_G` erhöhen = alle Karten neu. Speicherarm (Stream-dbf, Typed Arrays) und mit **Absturz-Schutz** (`data/bedeckung-aktiv.json` → nach 2 Abstürzen überspringen).
- **eTags** (`x-deere-signature`, `data/etags.json`, alle 7 Tage Volllauf).
- **Ertragskarten** nur für ausgewählte Kunden (`cfg.ertragKunden`, ab `cfg.ertragSeit`), Raster 5 m, Dropbox `/jd-ertrag/<opId>.json` + `index.json`; ältere Ernten als `nurErtrag` (nicht in Statistik).
- **Aufträge aus den Programmen** über Dropbox `/jd-upload/<id>.json` (jede Minute): `rx` (+ZIP → Files API), `grenze` (Feldgrenze speichern, GeoJSON RFC 7946: Ringe geschlossen, Aussenring gegen den Uhrzeigersinn; Grenzname je Feld eindeutig), `grenze-status` (aktiv/archiviert/wiederherstellen), `feld` (Feld anlegen, nur bei bestehendem Kunden/Betrieb). Ergebnis `<id>.status.json`, das Programm liest und löscht es. **Felder werden nur angelegt, nie archiviert/zusammengeführt** (Entscheid 16.11.2026 – von Hand im Operations Center).
- **Datensicherung aller IM-Programme** (`sicherungsPlan()`): jede Datendatei täglich (nur bei Änderung) auf NAS und Dropbox `/Sicherungen/`, Excel-Sicherungen, IM-Faktura Jahressicherungen **mindestens 10 Jahre**, `/faktura-eingang` als ZIP, JD-Daten wöchentlich; Plausibilität (−20 % → Warnung); programmübergreifende Prüfung der Verknüpfungen; Status `/Sicherungen/status.json`, angezeigt in IMV/IM-Vermietung/IM-Faktura (`sichHtml`) und auf der Startseite. **Neues Programm oder neue Datendatei → in `sicherungsPlan()` und ANLEITUNG-NAS.md eintragen.** Zugangsdaten nie in die Dropbox.
- **Dropbox-Zugriffe** (`dbxTry`, v78): Herunterladen/Hochladen/Ordner lesen bei Netzfehlern («fetch failed») und 429/5xx bis 3× (nach 15 s und 45 s), Zeitlimit 5 min, Meldung mit Ursache (ECONNRESET usw.).
- **Telegram**-Meldungen bei Fehlern (Sicherung, Datenprüfung, Abgleich ≥ 3× fehlgeschlagen, `/jd-upload`), je Thema nur bei Änderung.
- JD-Doku (developer.deere.com) nur im integrierten Browser lesbar (per JS aufgebaut).

### NAS-Dienst im-web (Plan B, falls GitHub oder Dropbox ausfällt; `nas-dienst/im-web/`)
- Container `im-web` (nginx, Port 8788) liefert die Programme unter `/lohnarbeit-planer/…` aus; `im-web-update` holt alle 15 min den Stand von GitHub (`/nas-stand.json`). Gesperrt: `.git`, `nas-dienst/`, `CLAUDE.md`.
- **Notbetrieb nur an Windows-PCs** im Heimnetz/über WireGuard (Entscheid 25.11.2026; Regel **«alle Geräte im Notbetrieb oder keines»**): `im-web-pc-einrichten.cmd` leitet localhost:8788 → NAS:8788 weiter, weil PKCE (`crypto.subtle`) und Service Worker einen sicheren Ursprung brauchen.
- **Datenquelle NAS**: Container `im-daten` (`daten/server.js`, intern Port 8790, nginx `/im-daten/`) bildet die genutzten Dropbox-Befehle nach (token, get_current_account, revoke, get_metadata, download inkl. `rev:`, upload add/overwrite/update, list_folder(+continue), delete_v2) auf dem Cloud-Sync-Ordner; Schlüssel im Header `X-IM-Schluessel`. Im Browser leitet `IM_NAS` (im-basis.js) `fetch` auf `/im-daten/` um, wenn auf der Startseite eingeschaltet – Programmcode unverändert, roter Balken «Zurück zu Dropbox». Nicht dabei: IM-Applikationskarten, IM-Feldbereinigung, Kalender-Abo.
- **Neue Dropbox-Befehle in den Programmen → auch in `daten/server.js` und `tests/dropbox-ersatz.js` nachbilden.**

### Wöchentliche Aufgabe «IM-Programme Wochenabschluss» (So 21:00)
Führt die Docs «Entstehungsgeschichte», «Programmbeschrieb» (IM-Verwaltung), «Programmbeschrieb IM-Applikationskarten» und den Sicherheitsbericht nach, prüft Anleitungen, Sicherungsplan, Notbetrieb, Gesamtprüfung, Codequalität und Sicherheit (nur lesen) und sendet das Gesamtpaket (1_IM-Programme, 2_NAS-Dienst jd-sync + im-web, 3_Dokumentation mit vier PDF) als ZIP. Beschrieb (Claude Doc): https://claude.ai/artifact/3KLEbCKw7s1fBmaWz5o1ro

### Sicherheit (Sicherheitsbericht 12.12.2026, wöchentlich geprüft im Wochenabschluss)
- Repository ist **öffentlich**: **keine Kundendaten** (Namen, Adressen, E-Mail, Einsätze – auch nicht als Beispiel/Startdaten; Beispiele nur «Muster Hans, Dorfstrasse 1, …@example.ch»), keine Zugangsdaten. `vermietung/startdaten.json` wurde am 12.12.2026 samt Git-Geschichte entfernt (v170).
- **Content-Security-Policy** in jeder index.html, Regeln nur in `werkzeuge/csp.js` (je Seite erlaubte Adressen für fetch/Bilder). **Nach jeder Änderung an einem eingebetteten `<script>`** (Startseite, IM-Applikationskarten, IM-Feldbereinigung, info/) `node werkzeuge/csp.js` ausführen – sonst blockiert der Browser das Skript (Test `sicherheit` meldet es). Neue externe Adresse → dort eintragen. Keine `onclick=`-Attribute im HTML (würden blockiert).
- GitHub Pages liefert `CLAUDE.md`, `doku/`, `nas-dienst/`, `tests/`, `werkzeuge/`, `package*.json`, `eslint.config.js` **nicht** aus (`_config.yml` › exclude; kein `.nojekyll` anlegen). Neue interne Ordner dort eintragen. Notfallblatt (Claude Doc): https://claude.ai/artifact/93NZGb34unPkdo5ozCR3Uw
- NAS-Dienste: Node-Image mind. **node:24-alpine** (docker-compose.yml steht auf dem NAS – Andreas ändert die Zeile von Hand); jd-sync nimmt POST nur von der eigenen Seite (`herkunftOk`), sperrt nach 10 falschen Passwörtern 15 min, Rückleitung von John Deere nur mit `state`; im-daten vergleicht den Schlüssel zeitkonstant und sperrt ebenfalls. Passwort/Schlüssel mind. 16 Zeichen (sonst Warnung). Ports nie am Router freigeben (nur WireGuard).

## Arbeitsweise
- **Nur eine Sitzung gleichzeitig** arbeitet am Repository (am 19.11.2026 haben zwei Sitzungen dieselben Versionen vergeben). **Vor dem Vergeben einer Versionsnummer** `git fetch && git log origin/main -5`, höchste Nummer je Programm nehmen; vor dem Hochladen `git pull --rebase`. Arbeitet Andreas gleichzeitig in einem anderen Chat: hier nur lesen und warten.
- **Bei jedem Update**: Version des Programms **und** `CACHE` in seiner `sw.js` erhöhen (IMV auch bei Änderungen nur in `imv/`). Commit-Nachricht `vNN: <Modul> – <Änderung>` bzw. `IM-Faktura v1.xx: …`, `jd-sync vNN: …`, `im-web v1.x: …`. Im Chat bei jeder Datei die Version dazuschreiben. Anleitung (`ANLEITUNG.md`-Tabelle, Programm-ANLEITUNG) nachführen.
- **Gemeinsamer Code `gemeinsam/im-basis.js`** (geladen nach `config.js` in IMV, IM-Vermietung, IM-Faktura, Startseite): `$`/`$$`, `esc`, `ls`, `dbxArg`, `toast`, `frage`/`meldung`, `download`, Excel (`zipStore`/`xSheet`/`xlsxBlob`), Sicherungsstatus (`SICH`/`sichLoad`/`sichHtml`), Anmeldung (`imTok…`), Notbetrieb (`IM_NAS`) und **Dropbox-Anmeldung, Dateizugriff und Abgleich**: `imDropbox({ pre, datei, nachAbmelden, vorRedirect })` → `{ Auth, Drive }` (`load`/`save`/`loadPath`/`readJson`/`writeJson`/`listFolder`/`deletePath`/`rpc`/`req`), `imSync({ pre, Auth, Drive, daten, uebernehmen, danach, beiAnmeldefehler })` → `Sync`. In den Programmen nur die Abweichungen (IMV: `Store.migrate`/Undo/Kalenderabo; IM-Vermietung: Microsoft-Anmeldung über `vorRedirect`, Kunden aus IM-Faktura). **Dort nichts davon nochmals definieren** (doppelte `const` = Programm startet nicht). Bei Änderung: `IM_BASIS` erhöhen, `?v=` in den vier `index.html` und in allen vier `sw.js` (`FILES`) anpassen und alle vier `CACHE` erhöhen. IM-Applikationskarten und IM-Feldbereinigung sind bewusst Einzeldateien.
- **Gesamtprüfung vor jedem Hochladen** (Qualität v1.0, 12.12.2026): **`npm run pruefen`** (= `node werkzeuge/qualitaet.js`; `npm run pruefen:schnell` ohne Browser). Reihenfolge: 1 Syntax (jede Datei, jedes eingebettete `<script>`, jedes Programm zusammengehängt in der Ladereihenfolge seiner index.html) → 2 Gemeinsamer Code (kein Programm definiert Namen aus `im-basis.js` nochmals) → 3 ESLint → 4 Prettier → 5 `node tests/pruefen.js` → 6 Browser-Rauchtest. Ende «✓ Alle Prüfungen bestanden» = hochladen; sonst zuerst beheben. Dieselbe Prüfung läuft auf GitHub bei jedem Push (`.github/workflows/pruefen.yml`, nur prüfen, keine Secrets, keine Bereitstellung).
  - **Werkzeuge**: Node **≥ 22.13** (empfohlen 24, wie auf dem NAS), einmal `npm ci` im Repository (Pakete nur für die Entwicklung: eslint, @eslint/js, globals, prettier – Versionen fest in `package-lock.json`; `node_modules/` nicht ins Repository). Die Programme selbst brauchen keine Pakete.
  - **ESLint** (`eslint.config.js`): liest je Programm die Ladereihenfolge aus der index.html und kennt so alle globalen Namen des gemeinsamen Browser-Kontexts; eingebettete Skripte prüft `qualitaet.js` als `<ordner>/index.html.js` (Zeilen = Zeilen der index.html). `im-basis.js` darf vom Programm nur `CFG`, `mergeData`, `sameData` voraussetzen. **Fehler** (z. B. `no-undef`, doppelte Schlüssel, unerreichbarer Code, `eval`) = Prüfung ✗; **Hinweise** (unbenutzte lokale Variablen, `==`, leere Blöcke) werden gezählt, `--alle-hinweise` listet sie. Ausnahmen nur mit `// eslint-disable-next-line <regel> -- Begründung`. Keine automatischen Korrekturen (`--fix`) über das ganze Repository.
  - **Prettier** (`.prettierrc.json`): gilt nur für die in `.prettierignore` mit `!` freigegebenen Dateien (Werkzeuge, Konfiguration, Workflow). **Bestehende Programmdateien werden bewusst nicht umformatiert.** Neue Dateien dort freigeben und `npx prettier --write <datei>`.
- **Syntaxprüfung** von Hand (in der Gesamtprüfung enthalten): `cat config.js gemeinsam/im-basis.js app.js imv/*.js kulturen.js betrieb.js > /tmp/x.js && node --check /tmp/x.js` (entsprechend für vermietung/ und faktura/) – findet doppelte Deklarationen.
- **Automatische Tests**: **`node tests/pruefen.js`** vor jedem Hochladen (inkl. `sicherheit`: Zugangsdaten, Kundendaten, CSP, NAS-Schutz), alle Prüfungen müssen ✓ sein (Code 1 bei Fehler; `node tests/pruefen.js faktura` = nur passende Dateien).
  - `tests/umgebung.js` lädt die **echten Programmdateien unverändert** in eine Node-«vm»-Umgebung mit Browser-Ersatz: `lade(dateien, { dom, fetch, stumm })`, `ladeFaktura()`, `IMV_DATEIEN` (aus index.html gelesen); Zugriff `U.get('calc')`, `U.run('…')`. Werte aus der vm vergleicht `gleich` per JSON (andere Realm).
  - Testdateien `tests/*.test.js` mit `gruppe()`, `pruefe(name, fn)` (fn darf async sein), `gleich`, `ungefaehr` (±0.0049), `wahr`, `wirft`.
  - Vorhanden: `faktura-rechnung` (calc, MWST, Rundung 5 Rp., Rabatte, Steuerart), `faktura-qr` (QR-Referenz, IBAN, SPC 0200, Swico), `faktura-adresse` (Adresse aus einer Zeile), `faktura-buchung` (Beleg-Nr., Konten, Zahlungen, Buchungen über 1090, Abacus-XML, mergeData), `dropbox-abgleich` (IMV, IM-Vermietung, IM-Faktura **ganz geladen** gegen die nachgebildete Dropbox `tests/dropbox-ersatz.js`: zwei Geräte, Konflikt, Tokens, Abmelden, Dateizugriff), `programme-start` (jedes Programm in der Reihenfolge seiner index.html geladen, jede Ansicht aufgebaut; Dateien in index.html/sw.js; `?v=` von im-basis überall gleich).
  - Zusätzlich **`python3 tests/browser-rauchtest.py`** (Playwright/Chromium, falls vorhanden): Start, Abgleich, alle Ansichten und Bedienung im echten Browser. Bei grösseren Umbauten laufen lassen.
  - **Sollwerte von Hand rechnen, nie aus dem Programm übernehmen.** Bei Änderungen an Rechnung, QR, Buchung, Abgleich oder Dropbox-Zugriff passende Prüfung ergänzen/anpassen (Begründung im Commit). Neues Programm: eigenes `ladeXyz()`.
- **IM-Verwaltung ist auf mehrere Dateien verteilt** (seit v166, ohne Module/Imports, alle teilen die globalen Namen), Ladereihenfolge in `index.html` und `sw.js` (`FILES`): `app.js` (Kern) → `imv/faktura.js`, `spritzen.js`, `auftragsliste.js`, `myjohndeere.js`, `abrechnung.js`, `vorbestellung.js`, `kalenderabo.js`, `ruebensamen.js`, `start.js` → `kulturen.js`, `betrieb.js`. **Regel:** Code, der beim Laden sofort läuft (oberste Ebene, Objekt-Initialisierung wie `Views`, IIFE), darf nur Funktionen aus derselben oder früheren Dateien aufrufen – deshalb setzt `imv/start.js` zuerst `Views.spritzen/jdbericht/abrechnung/rueben`. Neue Datei → in index.html **und** sw.js eintragen.
- Ausprobieren im Browser: Playwright (Chromium) mit `python3 -m http.server` im Elternordner (Pfad `/lohnarbeit-planer/…`), Dropbox über Routen nachgebildet.
- Neue Programme: in `PROG` und `KZ` der Startseite, in `sicherungsPlan()` des NAS-Dienstes, in `IM_TOK_KEYS` (falls eigene Anmeldung) und in `ANLEITUNG.md` eintragen.

## Dateien der IM-Verwaltung
| Datei | Inhalt |
|---|---|
| `app.js` | Kern: Konstanten (`APP_VERSION`, `COLL`), Hilfsfunktionen, `Store`, `Undo`, Dropbox (über im-basis), abgeleitete Angaben, Listen, Zeitachse, `App`, `Views` (Aufträge, Planung, Kunden, Maschinen, Mehr), `Dlg`, `Combo`, Zoom, Mehrfachauswahl, Tagesplan als Bild |
| `imv/faktura.js` | An IM-Faktura senden (Spritzen › Abrechnung, Verwaltung › Abrechnung, Erfassung je Eintrag `fkEntry`…`fkSend`) |
| `imv/spritzen.js` | Modul Spritzen (Planung, Erfassung, Produkte mit Preisverlauf, Import Preisliste, Inventar, Parzellen, Abrechnung, ÖLN-Nachweis) |
| `imv/auftragsliste.js` | Aufträge als Liste, Mehrfachauswahl Status, Planung als PDF/Bild, Ziehen mit dem Finger, Excel-Export aller Daten |
| `imv/myjohndeere.js` | Kunden/Felder/Vermessungen aus `jd-sync.json`, Bericht der Arbeitsgänge, Korrekturen, Spalten |
| `imv/abrechnung.js` | Verwaltung › Abrechnung (Aufträge + Arbeitsgänge, verknüpfte Einträge, Detail, Summen), Zoom Planung, Anzeigegrösse, Versionsanzeige |
| `imv/vorbestellung.js` | Spritzen › Vorbestellung, Spritzprogramme (Kultur erraten, Kopieren, Spritzaufträge, Import .json) |
| `imv/kalenderabo.js` | Planung als `.ics` in Dropbox |
| `imv/ruebensamen.js` | Saisonmodul Rübensamen |
| `imv/start.js` | Ereignisse (Klicks, Tasten), Start (`init`), Datensicherung Excel, Datenprüfung |
| `kulturen.js` | zentrale Kulturliste mit zwei Ebenen (Oberbegriff / genaue Kultur), Assistent «Kulturen ordnen» |
| `betrieb.js` | Modul «Eigener Betrieb» (Fruchtfolge, Zwischenfrüchte, Düngung, Bodenproben, Stammdaten) |
| `index.html`, `styles.css`, `sw.js`, `manifest.webmanifest`, Icons, `logo.jpg` (Briefkopf) | |

## Module der IM-Verwaltung (Reiter)
- **Planung** – Maschinen nebeneinander, 24h-Zeitachse, Andocken ohne Überlappung, Mehrfachauswahl, Tagesplan pro Maschine als Bild, mehrtägige Aufträge, Kalenderabo `planung.ics`.
- **Aufträge** – Kunde, Arbeit, Kultur, Feld, Wunschdatum, Fläche, Bemerkungen; Karten oder Liste mit Filter/Export.
- **Spritzen** – Planung, Spritzprogramme, Journal, Abrechnung, ÖLN-Nachweis, Vorbestellung, Stammdaten (Nachfolger von Access «ErfassungPS»).
- **Rübensamen** – Saisonmodul, ein-/ausschaltbar (`rsOn`). Spalte Bemerkung in der Bestellung je Sorte (`rec.bem[key]`, v168) und in Flächen & Saat je Kunde (`r.notiz`, direkt eintippen, v169), beide auch im Druck/Excel. Flächen & Saat: «Total ha» direkt hinter dem Kunden, Kunden ohne Fläche gelb (`rsleer`) mit Hinweis «N Kunden noch ohne Bestellung» (v171). **Betrieb** – Eigener Betrieb, ein-/ausschaltbar (`ebOn`), ersetzt Excel «Düngungs- und Anbauplanung».
- **Verwaltung** – Bericht (JD-Arbeitsgänge), Abrechnung (Aufträge + MyJohnDeere), Kunden.
- **Mehr** – Maschinen, Einstellungen, Dropbox, Datensicherung, Datenprüfung, Version.

## Festgelegte Entscheidungen

### Allgemein (alle Programme)
- **Aussehen einheitlich** wie die IM-Verwaltung: Titelleiste 59 px, Seitenleiste 96 px (Knöpfe 72 px, Schrift 12 px). **Zoom nie das ganze Fenster**: nur die Daten (`--vz`, Standard 115 % ab 700 px Breite, Handy 100 %, je Ansicht gemerkt), Titelleiste −/%/+, Ctrl+Mausrad, Ctrl +/−/0; Planung zoomt den Kalender (`App.zoom`). Viewport `maximum-scale=1`.
- **Grosse Meldungen** `toast` (18 px, 4–9 s je nach Länge). **Kein `confirm`/`alert`**: nur `frage(text, { ok, nein, gefahr })` (Promise) und `meldung(text)`; bei Löschen/Stornieren roter Knopf «Ja, löschen …», Fokus auf Abbrechen. Dialog-Rahmen warten auf ein Promise aus `onSubmit` (false = offen lassen).
- Grosse Datentabellen in `.dscroll` (Kopfzeilen fixiert); Bericht/Abrechnung im Rahmen `.dfit` (Höhe = restlicher Platz, `dfitUpd`/`dfitObserve`). Spaltenbreite ziehen mit `colZ(t)`.
- Ausdrucke für Kunden: Logo mit Adresse; Ausdrucke Eigener Betrieb: Betriebsadresse statt Logo.
- **Datensicherung nur über den NAS-Dienst** (siehe oben); die Programme zeigen nur den Stand.
- **Entfernt am 19.11.2026 (v161) – nicht wieder einbauen:** IMV «Export für Excel / Rechnung» (CSV), Datenbereiche «personal»/«pausen», alte Applikationskarten `rx-…` (beim Start bereinigt, in den Sicherungen erhalten), IM-Vermietung Abrechnungsliste (Druck/Excel), IM-Faktura Import › Abrechnungsliste und Hilfskonto-Variante 99xx, NAS-Sonderbehandlung alter Excel-Namen.

### IM-Teile
- GRANIT-Bestätigungsmails lesen (`mail.js`: .msg/.eml/HTML/Text ohne Bibliothek, `granitLesen`), Positionen für **einen** Abnehmer anhaken, Abrechnung **ohne MWST**, nur PDF (`pdf.js`, **ohne Logo/Briefkopf**, nur Name «Andreas Indermühle», da keine offizielle Rechnung), **keine Übergabe an IM-Faktura**; Kramp wird von Hand erfasst (Mails ohne Preise) – Entscheide 23.12.2026.
- Versandanteil = echte Versandkosten der Mail × angehakter Warenwert / ganzer Warenwert, Zuschläge zählen nicht zum Warenwert; Zuschläge werden beim Artikel eingetragen (Mail nennt nur das Total).
- Artikelnummer verlinkt auf `granit-parts.com/e/product/<Nr. mit - statt Leerzeichen und />?locale=de` (`artLink`, v1.1), **nicht** auf die Shopsuche (liefert bei unbekannten Nummern falsche Artikel). Einige Artikel (z. B. Sets) haben keine öffentliche Seite.
- Bestellung-ID = `lieferant-nr` (keine Doppel über mehrere Geräte); Abrechnung ist ein Schnappschuss, Storno gibt die Positionen frei, Nummer wird nicht wiederverwendet. Name/Adresse des Abnehmers nur in den Daten, nie im Repository.
- `tt_tok` steht **nicht** in `IM_TOK_KEYS` (im-basis.js unverändert gelassen): IM-Teile übernimmt Anmeldungen und räumt `tt_tok` selbst auf. Bei der nächsten Änderung an im-basis.js dort aufnehmen.

### IM-Rindermast
- Liest Mails (.msg/.eml) und PDF **ohne Bibliothek** (`pdf-lesen.js`: CFB, MIME, PDF mit FlateDecode/ObjStm/ToUnicode, Text mit Lage). `belege.js` erkennt: Anicom Rechnung (Zukauf) und Abrechnung (Schlachtung bzw. Rückvergütung ohne CH-TAX), Produzentenabrechnung Bell/Micarna (Scan mit Texterkennung, nur Beanstandungen je Tier und Alter), Granovit «Wägeauswertung einfach» und Schlachtprognose. Übergangen: Einzahlungsschein (`rechnung_vesr`), Begleitdokument, Verfügung Fleischkontrolle, «Wägeauswertung Protokoll» (gleiche Zahlen).
- **Belege sind die einzige Quelle**: gespeichert werden nur Belege (`R-<Nr>`/`A-<Nr>`), Wägungen (`W-<Datum>`) und Handeinträge je Ohrmarke (`tiere`, gelten nur ohne Beleg); der Lebenslauf je Tier wird immer neu gerechnet (`tiereBauen`), Schlüssel = Ohrmarke.
- Geburtsdatum = Wägedatum minus Alter; frühere Wägungen aus «Seit letzter/1. Wägung» ergänzt (Granovit zählt über die Zeitumstellung einen Tag zu wenig → auf bekannte Wägedaten ±3 Tage gerückt).
- Beträge auf den Belegen sind **inkl. MWST**; Anzeige umschaltbar, Vorgabe exkl. (MWST-pflichtig, effektiv). Abzüge je Stück gleichmässig, Beanstandungen auf das betroffene Tier, wenn die Summe der Beilage mit der Abrechnung übereinstimmt. Marge = Erlös − Einkauf (− Kosten unter Mehr), nur mit bekanntem Einkauf.
- `rm_tok` steht wie `tt_tok` nicht in `IM_TOK_KEYS`. Ohrmarken, Preise und echte Belege **nie** ins Repository (Tests nur mit erfundenen).

### IM-Verwaltung – Stammdaten und Kulturen
- Kunden und Felder werden in **MyJohnDeere** gepflegt, im Programm nicht bearbeitbar; nur Kunden und Felder werden synchronisiert. Eigene Parzellen = Felder des Kunden «Andreas Indermühle».
- Pflanzenschutz-Parzellen separat, mehrere pro Kundenfeld; Parzellen von Spritzen und Eigenem Betrieb sind **eine gemeinsame Liste**.
- Kulturen: Aufträge Oberbegriff (Silomais/Körnermais → Mais); Pflanzenschutz und Betrieb genaue Kultur. Arbeiten Rüben roden/säen (`RUEBEN_ARBEIT`) → Kultur automatisch Zuckerrüben. Auswahl «Arbeit» nur mit Arbeitsarten aktiver Maschinen (`Lists.aktiveArbeiten`).
- Kein Modul Fahrer/Personal, keine Pausen-Funktion, keine Spracherfassung. Keine Stecknadeln, Karten-Links, Adressen oder Telefonnummern in Planung, Auftragskarten und Kundenliste.
- Excel-Importe entfernt (v93) – **ausser** Import Spritzprogramme (.json) und **Preisliste Pflanzenschutzmittel** (jährlich gebraucht, nicht entfernen; Produkt, Zulassungsnr., Preis netto, Einheit, gültig ab; Abwahl wird gemerkt).
- Pflanzenschutz älter als 3 Jahre (`PS_ALT_JAHRE`): Datenprüfung übergeht ihn; «Als Text speichern» löst die Verknüpfungen.
- **Keine Applikationskarten/Feldgrenzen-Erstellung in der IM-Verwaltung** (dafür IM-Applikationskarten). Einzige Änderungen in MyJohnDeere aus der IMV: Vermessung «Aktiv setzen» (`grzAktivSetzen` → Auftrag `grenze-status`). «🗺 In IM-Applikationskarten öffnen» übergibt `?kunde=&feld=&fid=`.

### IM-Verwaltung – Eigener Betrieb
- **Keine Zuordnung von Teilflächen** (v97 versucht, v98 entfernt). Pro Parzelle nur Richtung oben/unten (`ro`, `ru`), Zuordnung rein visuell über die Reihenfolge der Hauptkulturen (`pos`, ▲▼); Feld `teil` = Namenszusatz.
- Überschneidungen (`ebOverlaps`): nur mehrjährige Kulturen/Dauerkulturen laufen über Jahre weiter; teilweise belegte Parzelle ist keine Überschneidung, wenn beide Flächen Platz haben. Fruchtfolge nur mit Kulturen aus Betrieb › Stammdaten; Reihenfolge der Parzellen mit ▲▼ (`ebParzMoveGrp`); vergangene Jahre gesperrt (`ebLocked`, Freigabe bis Neustart).
- Archiv 2005–2015 aus Excel «Fruchtefolgerapport»: `archiv: true`, Schläge `txt: true` (Kultur nur Text, keine Logik, Datenprüfung übergeht sie).

### IM-Verwaltung – Flächen, Bericht und Abrechnung
- Flächen **nie aus Feldgrenzen**. Standard ist die **bedeckte Fläche** `haB` aus der Bedeckungskarte; Maschinenfläche nur zur Information.
- **«ha Auftrag»** in der Abrechnung (alle Summen, `abHaSum`): 1. effektiv **genau** (✓), 2. Bericht bedeckt (B), 3. effektiv ohne «genau» (E), 4. Planung (P); Markierung nur in dieser Spalte. Einträge ohne Bedeckung standardmässig ausgeblendet. Spritzen › Abrechnung dagegen immer Fläche aus dem Auftrag (`flOf`).
- Fertigmeldung: «Fläche effektiv» standardmässig leer (nur eintragen, wenn genau bekannt), Häkchen «genaue Fläche» massgebend; Feld änderbar (nur Felder des Kunden).
- Karte im Detail (swisstopo-WMTS, ohne Bibliothek) mit virtueller Feldgrenze und Vermessung zum Vergleich; «⬇ Als GeoJSON speichern».
- **Doppelt gelieferte Arbeitsgänge** (gleiche Art, Beginn, Ende, Kunde, Feld): `jdbApply` behält einen (Bedeckung > Grenze > abgerechnet). **Arbeitsgang korrigieren** (Kunde/Feld/Kultur) nur in der IMV (`jdkorr-<opId>`, jede Änderung mit Rückfrage), MyJohnDeere bleibt unverändert.
- **Verknüpfte Einträge** (v164): mehrere Aufträge/Arbeitsgänge desselben Kunden = ein Eintrag (`abgrp-<id>`), Flächen/Stunden summiert; die 1:1-Verknüpfung `o.jdLink` bleibt daneben.
- Neuzeichnen derselben Ansicht (`App.render`, z. B. Ankreuzen in Bericht/Abrechnung) behält die Scroll-Lage von `.dscroll`/`.dfit`/`.tscroll` und der Seite (v167); nur beim Wechsel der Ansicht beginnt sie oben.
- «Als abgerechnet markieren» / «Wieder offen» immer mit Rückfrage (`abrFrage`). Spritzen › Abrechnung fragt nach Druck/CSV, ob erledigte Aufträge «verrechnet» werden.

### IM-Verwaltung → IM-Faktura
- **Kunden werden in IM-Faktura verwaltet** (Entscheid 19.11.2026); IMV-Kunden bleiben aus MyJohnDeere, Übergabe mit `kunde.imvId`, IM-Faktura verknüpft über `imvIds`.
- Senden **nur** aus Spritzen › Abrechnung und Verwaltung › Abrechnung (nicht aus Aufträgen/Planung). Übergabe `/faktura-eingang/<id>.json`, danach Aufträge «verrechnet» + `o.fakt`, Hinweis «IM-F»; erneutes Senden mit Warnung. Die Rechnungsnummer kommt nicht zurück.
- Sendefenster/Detail: Kunde in IM-Faktura, je Eintrag Menge, Einheit, **Artikel** (nur Artikel der Arbeit, `a.arbeiten`), Preis, Bemerkung (Vorgabe Kultur); Strohhäckseln bei Dreschen; Zusatzartikel; Entwurf `fkpos-…`. **Ohne Artikel keine Übergabe** (`fkMissing`).
- Positionen: `datum`, `bez` = Artikeltitel, `bem` **ohne Feldnamen** (intern), `kultur` (IM-Faktura kann sie je Artikel ausblenden). Spritzarbeiten = **Art. 30** (ha × Spritzpreis des Kunden), Mittel = **ein Posten Art. 52** mit der Abrechnung Spritzarbeiten als Beilage (genau wie der Ausdruck), Zeitraum `von`/`bis`.
- Auftrag löschen nur mit ausführlicher Rückfrage; danach «rückgängig mit ↶».

### IM-Faktura (Ersatz für AgroFaktura)
- Rechnung mit Schweizer **QR-Zahlteil** (eigener Encoder `qr.js`, SPC 0200, nur strukturierte Adressen, QR-IBAN + QR-Referenz Mod10, Swico S1), MWST effektiv je Position, Rundung 5 Rp., eigener Seitenumbruch (`druck.js`); **kein perforiertes Papier** (Schnittlinien mit ✂), Rechnung und Beilagen in einem Druckauftrag. «Beleg drucken» = ohne Zahlteil für die Ablage.
- Buchhaltung **AgroOffice** (Abacus «XML-Buchungen»): Andreas bucht nur **Zahlungseingänge** (Debitoren per 31.12.): je Zahlung Zahlungskonto an **Hilfskonto 1090** (Total), dann 1090 an Erfolgskonto je Konto/MWST-Code. AgroOffice nimmt nur Konten **1000–8999 und 9910/9911** an (99xx-Hilfskonten abgelehnt) und Beleg-Nr. nur als **Zahl**: Präfix 2 + Rechnungs-Nr. auf 4 Stellen (Rechnung 2 = 20002). Text «IM-<Nr.> <Kunde> · <n>x <Konto>», max. 80 Zeichen. Mahngebühren 3600, Überzahlung 9910.
- **MWST-Code = Ziffer der ESTV-Abrechnung** (303/313/343, 235, 205, ohne MWST 220/221/225/230/280/900/910/99, Vorsteuer 400/405); Steuerart je Position wie AgroFaktura (Ertrag/Aufwand, Urproduzent: Rechnung 0 %, Buchung 2.6 % Vorsteuer). **Abschliessen nur mit Konto und Code** je Position (Ausnahme Aufwand ohne Vorsteuer); Konten aus `KONTENPLAN` (AgroOffice).
- Entwürfe speichern automatisch, je Kunde zusammengeführt; **Entwürfe werden nie gelöscht, sondern storniert und archiviert** (zurückholbar); reservierte Nummern werden nie neu vergeben. Abgeschlossene Rechnung «zurück zu Entwurf» nur ohne Zahlungen (gleiche Nummer und Referenz). Teil-Abschluss markierter Positionen möglich.
- Formular: Kopf nur «Ort, Datum», Betreff intern, Positionen mit Datum, Bezeichnung = Artikeltitel, Bemerkung, Artikelbeschreibung; Abrechnungsperiode automatisch (erstes/letztes Datum); Zusatzleistungen hängen an ihrer Hauptposition (`p.zu`); Rabatte je Position, Zwischensumme mit Blockrabatt, Rabatt auf alles; Kultur je Artikel ausblendbar (`a.ohneKultur`).
- Eingang aus IMV/IM-Vermietung (`Eingang.check`), Kundenzuordnung über Verknüpfung (`fkId`/`imvId`/`vmId`), sonst Nr./gleicher Name; Kundenliste aus AgroOffice importierbar.
- **Adresse einfügen** im Rechnungskopf (v1.47): eine Zeile mit Tabulatoren (Anrede, Name, Vorname, Strasse Nr., PLZ, Ort, E-Mail, Telefon optional) → `adrParse` (import.js) → gleicher/ähnlicher Name (`matchKunde`) = Rückfrage «diesen Kunden nehmen» (abweichende Adresse optional aktualisieren), sonst Kundenfenster vorausgefüllt (`kundeDialog(…, { vorlage })`); Kunde hat Feld **Anrede** (gedruckt über `adrBlock`). Name wie AgroOffice «Name Vorname».

### IM-Vermietung
- Eigenständig, eigene Daten; **Kunden kommen aus IM-Faktura** (`FK.sync`, nur lesen; Name/Nr./Adresse dort gesperrt, Namensvarianten bleiben eigen; Neukunden legt IM-Faktura beim Senden an). Abgerechnet wird nur über «📤 An IM-Faktura» (Art. 100 «Maschinenmiete gemäss Rapport», Rapport 1:1 als Beilage).
- Einsätze aus Microsoft-Forms-Excel (Freigabelink, Microsoft-Anmeldung PKCE, Tenant `consumers`) oder Einsatzheft-Scan (Claude-API direkt aus dem Browser, Schlüssel nur lokal `mv_apikey`); Prüfliste mit Dublettenerkennung und lernenden Namensvarianten.
- Status offen/abgerechnet/storniert (storniert zählt nirgends); **keine Status-Knöpfe direkt in der Zeile** (Details öffnen); Auswahl auf Zeilenebene; Rapport ohne Adressblock und ohne Seitenzahlen; nach Rapport-Druck Rückfrage «abgerechnet?». «Alle Einsätze der Kunden abgerechnet» endgültig entfernt.

### IM-Applikationskarten und IM-Feldbereinigung
- **IM-Applikationskarten**: eigenständig (eine `index.html`, turf), Feldgrenze und Zonen (Sentinel-2 NDVI/NDRE, Drohnen-GeoTIFF, Ertragskarten aus `/jd-ertrag/`, Kombination), Export für Operations Center/USB (`Rx/`), Senden und Feldgrenzen speichern über `/jd-upload`. Gespeicherte Karten `/applikationskarten.json` (je Karte neuerer `saved` gewinnt). Eigener Entwurf `appkarte.app.entwurf`. Updates: `index.html` + `CACHE`, keine IMV-Version nötig.
- **IM-Vermessung → IM-Applikationskarten** (Entscheid 12.12.2026, «Weg 2»): Die Tablet-App schreibt Linien/Flächen nach Dropbox `/vermessung.json` (`format:'im-vermessung'`, `grenzen:[{id, upd, name, typ:'flaeche'|'linie', layer, notiz, ha, flaecheM2, laengeM, erfasst, geo (WGS84 RFC 7946), lv95:[[E,N,H,Genauigkeit,Lösung,Zeit]]}]`, Löschvermerk `{id, upd, geloescht:true}`, neuere `upd` gewinnt, mehrere Tablets). IM-Applikationskarten liest nur («Aus IM-Vermessung» → Feldgrenze → «In MyJohnDeere speichern …»), übernommene merkt sie sich lokal (`appkarte.vm.taken`). **Ab IM-Vermessung 1.8.0** lädt die App Flächen auch **direkt** als Feldgrenze hoch: Kunde/Feld aus `jd-sync.json` (Vorschlag nach Lage über `jd-feldgrenzen.json`), Auftrag `/jd-upload/<id>.json` mit `art:'grenze'` bzw. `art:'feld'` (neues Feld + Grenze) im gleichen Format wie IM-Applikationskarten (`von:'IM-Vermessung …'`), Rückmeldung `<id>.status.json` liest und löscht die App. Keine Änderung am NAS-Dienst nötig. Dropbox-Anmeldung der App: gleiche Dropbox-App, PKCE ohne Redirect (Code einfügen). Gesichert vom NAS-Dienst (`vs`, ab v76).
- **IM-Feldbereinigung** (nur PC): Vorschläge doppelter/angrenzender Felder, Feldgrenzen bereinigen (inaktive archivieren, aktiv setzen) über `grenze-status`; **Feldgrenzen ändert das Programm, Felder nur neu anlegen** – archivieren/zusammenführen immer von Hand im Operations Center. `?demo` = Beispieldaten.

### Startseite
- Nur lesen: Kacheln `PROG` (Version aus den `sw.js`-Cachenamen), Kennzahlen `KZ` je Programm (IM-Faktura offene Rechnungen über `fkCalc` = Kopie von `calc`, gleich wie im NAS-Dienst), Hinweise (wartende Übergaben, Sicherungsstand), Schalter Notbetrieb (`nasBox`, nur vom NAS aus).
