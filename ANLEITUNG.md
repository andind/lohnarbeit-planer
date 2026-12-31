# IM-Programme – Anleitung (Stand 28.12.2026)

Alle Programme liegen in diesem Repository und laufen über GitHub Pages (`https://andind.github.io/lohnarbeit-planer/…`).
Alle nutzen **dieselbe Dropbox-App** (gleicher App key in jeder `config.js`, je Programm eine eigene Redirect-URI).

| Programm | Ordner / Adresse | Version | Daten in der Dropbox | Anleitung |
|---|---|---|---|---|
| **Startseite IM-Programme** (alle Programme mit Kennzahlen, Hinweise, Sicherungsstand) | `start/` | v1.11 | keine eigenen (liest nur) | unten |
| IM-Verwaltung (Planung, Aufträge, Spritzen, Betrieb, Bericht, Abrechnung) | `/` | v172 | `/planung.json` | `3_Dokumentation/IM-Verwaltung_Anleitung.pdf` im Gesamtpaket |
| IM-Faktura (Rechnungen, QR, Buchungen AgroOffice, **Kunden**) | `faktura/` | v1.48 | `/faktura.json` | `faktura/ANLEITUNG.md` |
| IM-Vermietung (Maschinenvermietung) | `vermietung/` | v1.29 | `/vermietung.json` | `vermietung/ANLEITUNG.md` |
| IM-Teile (Teilebestellungen aus Mails übernehmen und abrechnen) | `teile/` | v1.1 | `/teile.json` | `teile/ANLEITUNG.md` |
| IM-Rindermast (Zukauf, Wägungen und Schlachtungen der Rindviehmast auswerten, Schlachtungen planen) | `mast/` | v1.6 | `/mast.json` | `mast/ANLEITUNG.md` |
| IM-Wetter (Wetterstation: Auswertung ab 2013, Korrekturen, Spritzwetter, Bild für Social Media) | `wetter/` | v1.0 | `/wetter.json` (liest `/wetter-daten.json`, `/wetter-intervall/`) | `wetter/ANLEITUNG.md` |
| IM-Applikationskarten (Rx-Karten, Feldgrenzen) | `applikationskarte/` | v1.48 | `/applikationskarten.json` | `applikationskarte/ANLEITUNG.txt` |
| IM-Flugplan (Flugrouten für die Mavic 3M, direkt auf der Fernbedienung RC Pro) | `flugplan/` | v1.10 | `/flugplan.json` (liest `/jd-sync.json`, `/jd-feldgrenzen.json`, Geländehöhen und Parzellen von swisstopo, Bodenbedeckung von geodienste.ch) | `flugplan/ANLEITUNG.md` |
| IM-Feldbereinigung (Felder/Grenzen im Operations Center aufräumen, nur PC) | `feldbereinigung/` | v1.7 | `/feldbereinigung.json` | `feldbereinigung/ANLEITUNG.txt` |
| NAS-Dienst jd-sync (MyJohnDeere, Aufträge an JD, **Datensicherung aller Programme**, Wetterstation) | `nas-dienst/jd-sync/` (auf dem Synology-NAS) | v82 | `jd-*.json`, `wetter-daten.json`, `Sicherungen/` | `nas-dienst/jd-sync/ANLEITUNG-NAS.md` |
| NAS-Dienst im-web (Notbetrieb: Programme und Daten vom NAS) | `nas-dienst/im-web/` (auf dem Synology-NAS) | v1.3 | – (Cloud-Sync-Ordner) | `nas-dienst/im-web/ANLEITUNG-NAS.md` |

**Datensicherung:** übernimmt der NAS-Dienst für alle Programme (täglich, NAS + Dropbox › Sicherungen, mit Jahressicherungen;
IM-Faktura mindestens 10 Jahre). Jedes Programm zeigt unter *Mehr* den letzten Stand. Details: `ANLEITUNG-NAS.md` › Datensicherung.

**Gemeinsamer Code:** `gemeinsam/im-basis.js` (Meldungen, Rückfragen, Excel, Sicherungsstatus) nutzen IM-Verwaltung, IM-Vermietung und IM-Faktura – bei Updates immer mit hochladen.

**Sicherheit (seit 12.12.2026):** Alle Programme laden nur noch Dateien vom eigenen Server (Bibliotheken und Schriften liegen im
Repository) und dürfen Daten nur an die bekannten Dienste senden (Content-Security-Policy, gepflegt mit `node werkzeuge/csp.js`).
Im öffentlichen Repository stehen keine Zugangsdaten und keine Kundendaten – die Tests (`tests/sicherheit.test.js`) prüfen das.
Wichtig von Hand: Zwei-Faktor-Anmeldung bei GitHub, Dropbox, John Deere, Microsoft und Synology; DSM aktuell halten; am Router nur WireGuard
offen. Details und Massnahmen im Sicherheitsbericht (Gesamtpaket › 3_Dokumentation).

**Meldungen aufs Handy:** der NAS-Dienst meldet Probleme über Telegram (Einrichtung in `ANLEITUNG-NAS.md`). **Dritte Kopie:** Hyper Backup auf USB-Festplatte (ebenda).

**Startseite IM-Programme** (`https://andind.github.io/lohnarbeit-planer/start/`): Kacheln für alle Programme mit Version und
Kennzahlen (offene Aufträge, Entwürfe, offene und überfällige Rechnungen, offene Einsätze …), eine Liste offener Punkte aus allen Programmen
(wartende Abrechnungen im Eingang von IM-Faktura, Aufträge an MyJohnDeere, die hängen, alter Abgleich, Fehler der Sicherung und der Prüfung
der Verknüpfungen) und der Sicherungsstand. Sie ändert keine Daten. Jedes Programm bleibt direkt über seine Adresse und als installierte App
erreichbar; das Symbol oben links (bzw. ⌂) in jedem Programm führt zur Startseite. Als App installieren wie die anderen Programme.
Unter *Einstellungen* die Adresse der NAS-Statusseite eintragen (nur im eigenen Netz erreichbar), dann führt die Kachel «NAS-Dienst» dorthin.

**Eine Anmeldung für alle:** Ist ein IM-Programm auf einem Gerät bei Dropbox angemeldet, übernehmen die anderen diese Anmeldung beim Start.
Abmelden gilt für alle Programme auf diesem Gerät. Wer sich direkt auf der Startseite anmelden will, trägt in der Dropbox App Console
(*Settings › OAuth 2 › Redirect URIs*) zusätzlich `https://andind.github.io/lohnarbeit-planer/start/` ein.

**Updates:** Dateien ersetzen, `config.js` nie überschreiben, Version und `CACHE` in `sw.js` des Programms erhöhen.
