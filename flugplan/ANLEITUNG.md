# IM-Flugplan – Anleitung (v1.8, 29.12.2026)

Flugrouten für die DJI Mavic 3M direkt auf der Fernbedienung (RC Pro Enterprise) erstellen und in DJI Pilot 2 importieren.
Adresse: `…/lohnarbeit-planer/flugplan/` oder über die Startseite IM-Programme. Läuft auch auf Handy, Tablet und PC.

**Einrichten auf der Fernbedienung:** Adresse im Browser öffnen, Browser-Menü › «App installieren» (oder «Zum Startbildschirm»).
Ist IM-Applikationskarten dort im gleichen Browser schon bei Dropbox angemeldet, übernimmt IM-Flugplan die Anmeldung. Sonst oben rechts
«Bei Dropbox anmelden»; dafür muss in der Dropbox App Console (*Settings › OAuth 2 › Redirect URIs*) `https://andind.github.io/lohnarbeit-planer/flugplan/` eingetragen sein.

1. **Feld** – auf der Karte antippen (alle Feldgrenzen aus MyJohnDeere sind hellblau eingezeichnet, Namen beim Hineinzoomen, das gewählte Feld ist gelb), suchen (Feld oder Kunde), «In meiner Nähe» oder eines der zuletzt benutzten. Vorgewählt ist die aktive Feldgrenze aus MyJohnDeere; bei mehreren Grenzen lässt sich eine andere wählen. «Gebiet zeichnen»: Ecken der Reihe nach antippen, Ecken lassen sich ziehen, «Fertig».
2. **Zweck** – «Düngung / Biomasse» (80 m, AGL) oder «Unkraut» (25 m, relativ zum Startpunkt). Unter «Einstellungen ändern»: Flughöhe, Überlappung, Geschwindigkeit in % der höchsten (Vorgabe 80 %; 100 % = so schnell, wie die Überlappung es zulässt; langsamer fliegen ändert Bildzahl und Überlappung nicht, nur die Flugzeit), Rand, sichere Startflughöhe, Kurswinkel (leer = wenigste Wenden), Höhenmodus. Die Werte bleiben je Zweck auf dem Gerät. AGL geht in Pilot 2 erst ab 30 m.
   **«Im Feld bleiben»** (Vorgabe aus): zuerst eine Runde innen der Feldgrenze entlang, danach die Bahnen im Innern. Die Route bleibt überall mindestens den eingestellten Abstand (Vorgabe 5 m) von Grenze und Aussparungen weg, auch bei Einbuchtungen und Wenden. Die Drohne hält an jedem Eckpunkt an, der Flug dauert darum länger. Der Abstand der Auslösungen ist auf ganze Meter abgerundet, weil Pilot 2 nur ganze Meter kennt; das Tempo ist darauf abgestimmt (höchstens ein Bild alle 2 Sekunden). Die Höhe gilt ab Startpunkt, ohne Geländefolge: im Feld an der höchsten Stelle starten. **Nicht geschützt** sind An- und Rückflug sowie Bäume, Masten und Leitungen im Feld oder Äste, die weiter als der Abstand hereinragen. Dateiname endet mit `_innen`.
   **«Gelände folgen»** (nur mit «Im Feld bleiben», Vorgabe aus): jeder Wegpunkt bekommt eine eigene Höhe aus dem Höhenmodell von swisstopo, so bleibt die Drohne auf der eingestellten Flughöhe über dem Boden (Abweichung höchstens 5 % der Flughöhe, mindestens 1.5 m). Dazu den Startpunkt setzen (auf der Karte oder «Start = Standort», höchstens rund 50 m neben dem Feld) und **genau dort starten**: steht die Drohne beim Start 5 m höher oder tiefer als beim Punkt S, fliegt sie überall 5 m höher oder tiefer. Bäume, Masten und Leitungen sind im Höhenmodell nicht enthalten. Die Höhen werden je Feld einmal aus dem Internet geladen und mit der geplanten Route abgelegt. In Pilot 2 vor dem ersten Flug prüfen, dass die Wegpunkte verschiedene Höhen haben. Dateiname endet mit `_innen_gelaende`.
3. **Kontrolle** – Fluglinien auf dem Luftbild (grüner Punkt = Beginn, weisse Punkte = Wegpunkte mit Nummer, bei «Gelände folgen» mit Höhe ab Startpunkt; beim Hineinzoomen erscheinen alle Nummern), Flugzeit, Auslösungen, Auflösung, Tempo und Sonne über 30°. Zeiten und Anzahl sind geschätzt.
4. **KMZ speichern** – KMZ-Datei im Ordner «Download». In Pilot 2: «Flugroute» › «Route importieren (KMZ/KML)». Mehrere Teilflächen geben mehrere Dateien.

**Am PC planen, auf der Fernbedienung holen:** «Route ablegen» speichert Gebiet und Einstellungen mit Name und Bemerkung (z. B. «vor 2. Gabe») in der Dropbox. Auf jedem anderen Gerät steht die Route unter «Geplante Routen», neuste zuoberst: antippen, prüfen, «KMZ speichern», in Pilot 2 importieren. Geht in beide Richtungen.
- Geöffnete Route: Werte ändern und «Änderung ablegen», oder «Als neue Route». Die Vorgaben des Geräts bleiben davon unberührt. «Schliessen» oder ein anderes Feld wählen beendet sie. Ändern zwei Geräte die gleiche Route, gilt die spätere Änderung.
- «Löschen» in der Liste, mit Rückfrage, gilt auf allen Geräten.
- Hat sich die Feldgrenze in MyJohnDeere seither geändert, steht das in der Liste und bei der Route. Es gilt die abgelegte Grenze, bis «Neue Grenze übernehmen» gedrückt ist.
- Alle Geräte müssen die gleiche Version haben (mit «Gelände folgen» mindestens v1.6, ältere fliegen sonst ohne Geländefolge). Die Fluglinien rechnet jedes Gerät selber aus den abgelegten Angaben.

**Vor jedem Flug** in Pilot 2 prüfen: Lage, Flughöhe, Hindernisse. Von Hand einstellen: RTK, Rückkehrhöhe, Weissabgleich. Aussparungen im Feld werden überflogen (ausser mit «Im Feld bleiben»). Luftraum und Flugverbotszonen prüft IM-Flugplan nicht.

**Ohne Internet:** Einmal geladene Felder, Grenzen und geplante Routen bleiben auf dem Gerät. Ohne Internet abgelegte Routen gehen in die Dropbox, sobald IM-Flugplan wieder Internet hat. Luftbild und Landeskarte sind nur für bereits angesehene Ausschnitte vorhanden.

**Daten:** geplante Routen in `/flugplan.json`, täglich gesichert vom NAS-Dienst ab jd-sync v82. Liest `/jd-sync.json` und `/jd-feldgrenzen.json` (NAS-Dienst jd-sync). Übrige Werte und zuletzt benutzte Gebiete nur auf dem Gerät.
