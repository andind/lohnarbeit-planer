# Automatische Tests der IM-Programme

Stand 12.12.2026 · Tests v1.3

Die Tests prüfen die heiklen Berechnungen, ohne dass ein Browser oder die Dropbox nötig ist. Sie laden dafür die
echten Programmdateien, ohne sie zu verändern.

```
node tests/pruefen.js            alle Tests
node tests/pruefen.js faktura    nur IM-Faktura
npm run pruefen                  Gesamtprüfung: Syntax, gemeinsamer Code, ESLint, Prettier, diese Tests, Browser-Rauchtest
```

**Gesamtprüfung** (`werkzeuge/qualitaet.js`, seit 12.12.2026): Voraussetzung Node ≥ 22.13 (empfohlen 24) und einmal `npm ci`;
für den Browser-Rauchtest Python mit Playwright (`pip install playwright` und `python -m playwright install chromium`).
Jeder Schritt meldet ✓/✗; bei ✗ steht darunter die Datei mit Zeile. Vorgehen bei Fehlern: Syntax/gemeinsamer Code/ESLint-Fehler
sind echte Fehler im Code – beheben. Prettier ✗ = eine freigegebene Datei ist nicht formatiert – `npx prettier --write <datei>`.
Test ✗ = eine Berechnung, der Abgleich oder ein Programmstart hat sich geändert – Ursache klären, den Test nicht einfach anpassen.
Dieselbe Prüfung läuft auf GitHub bei jedem Push (Reiter «Actions», Workflow «Pruefen»).

Voraussetzung: Node.js (ab Version 18). Am Schluss steht «… Prüfungen in Ordnung, 0 fehlerhaft». Bei einem Fehler zeigt
die Liste, welche Prüfung was erwartet hat.

| Datei | Prüft |
|---|---|
| `faktura-rechnung.test.js` | Rechnungsbetrag, MWST je Satz, Rundung auf 5 Rappen, Preise inkl./exkl. MWST, Gutschriften, Rabatte (Position, Block, ganze Rechnung), Steuerart und Urproduzent |
| `faktura-qr.test.js` | QR-Referenz mit Prüfziffer (SIX-Beispiel), IBAN/QR-IBAN, Zeilen des Zahlteils (SPC 0200), Swico-Rechnungsinformationen, QR-Code |
| `faktura-adresse.test.js` | Adresse aus einer Zeile einfügen (Anrede, Name, Vorname, Strasse Nr., PLZ, Ort, E-Mail; Telefon, PLZ+Ort in einer Zelle, Land vor der PLZ) |
| `faktura-buchung.test.js` | Beleg-Nr. für AgroOffice, zulässige Konten, Aufteilung von Voll-, Teil- und Überzahlungen, Buchungen über Konto 1090 mit MWST-Codes, XML-Export, Mahngebühren, Datenabgleich zwischen Geräten |
| `dropbox-abgleich.test.js` | Dropbox-Anmeldung und Abgleich von IM-Verwaltung, IM-Vermietung und IM-Faktura (ganze Programme geladen) gegen eine nachgebildete Dropbox: zwei Geräte speichern abwechselnd, Konflikt beim gleichzeitigen Speichern, neuere Änderung gewinnt, Erneuern und Übernehmen der Anmeldung, Abmelden, Dateien/Ordner lesen, schreiben, löschen |
| `programme-start.test.js` | Jedes Programm startet mit allen Dateien in der Reihenfolge seiner index.html, jede Ansicht lässt sich aufbauen (IM-Verwaltung: alle Ansichten, Spritzen- und Stammdaten-Reiter); jede Datei steht in index.html und sw.js; gleiche Version des gemeinsamen Codes überall; Startseite kennt alle Programme |
| `sicherheit.test.js` | Öffentliches Repository ohne Zugangsdaten und ohne Kundendaten (Adresslisten, fremde E-Mail-Adressen), nur Platzhalter in docker-compose.yml; Content-Security-Policy in jeder Seite aktuell (`werkzeuge/csp.js`), keine Dateien von fremden Servern, Bibliotheken von IM-Applikationskarten lokal; NAS-Dienste mit Node ≥ 22, jd-sync mit Herkunftsprüfung, Sperre und state-Prüfung, im-daten mit Sperre |
| `browser-rauchtest.py` | zusätzlich im echten Browser (Chromium, Playwright): Start ohne Fehler, Abgleich mit nachgebildeter Dropbox, IM-Verwaltung alle Ansichten, Reiter anklicken, Auftrag öffnen. Aufruf `python3 tests/browser-rauchtest.py` (übersprungen, wenn Playwright fehlt) |
| `dropbox-ersatz.js` | nachgebildete Dropbox im Speicher (ohne Netz) |
| `umgebung.js` | lädt die Programmdateien in eine Testumgebung |
| `pruefen.js` | führt alle Tests aus und zeigt das Ergebnis |

Die Sollwerte in den Tests sind von Hand gerechnet. Ändert sich eine Berechnung bewusst, wird der Test mit Begründung angepasst.
