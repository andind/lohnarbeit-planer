# IM-Flugplan – Anleitung (v1.4, 29.12.2026)

Flugrouten für die DJI Mavic 3M direkt auf der Fernbedienung (RC Pro Enterprise) erstellen und in DJI Pilot 2 importieren.
Adresse: `…/lohnarbeit-planer/flugplan/` oder über die Startseite IM-Programme. Läuft auch auf Handy, Tablet und PC.

**Einrichten auf der Fernbedienung:** Adresse im Browser öffnen, Browser-Menü › «App installieren» (oder «Zum Startbildschirm»).
Ist IM-Applikationskarten dort im gleichen Browser schon bei Dropbox angemeldet, übernimmt IM-Flugplan die Anmeldung. Sonst oben rechts
«Bei Dropbox anmelden»; dafür muss in der Dropbox App Console (*Settings › OAuth 2 › Redirect URIs*) `https://andind.github.io/lohnarbeit-planer/flugplan/` eingetragen sein.

1. **Feld** – auf der Karte antippen (alle Feldgrenzen aus MyJohnDeere sind hellblau eingezeichnet, Namen beim Hineinzoomen, das gewählte Feld ist gelb), suchen (Feld oder Kunde), «In meiner Nähe» oder eines der zuletzt benutzten. Vorgewählt ist die aktive Feldgrenze aus MyJohnDeere; bei mehreren Grenzen lässt sich eine andere wählen. «Gebiet auf der Karte zeichnen»: Ecken der Reihe nach antippen, Ecken lassen sich ziehen, «Fertig».
2. **Zweck** – «Düngung / Biomasse» (80 m, AGL) oder «Unkraut» (25 m, relativ zum Startpunkt). Unter «Einstellungen ändern»: Flughöhe, Überlappung, Geschwindigkeit in % der höchsten (Vorgabe 80 %; 100 % = so schnell, wie die Überlappung es zulässt; langsamer fliegen ändert Bildzahl und Überlappung nicht, nur die Flugzeit), Rand, sichere Startflughöhe, Kurswinkel (leer = wenigste Wenden), Höhenmodus. Die Werte bleiben je Zweck auf dem Gerät. AGL geht in Pilot 2 erst ab 30 m.
   **«Im Feld bleiben»** (Vorgabe aus): zuerst eine Runde innen der Feldgrenze entlang, danach die Bahnen im Innern. Die Route bleibt überall mindestens den eingestellten Abstand (Vorgabe 5 m) von Grenze und Aussparungen weg, auch bei Einbuchtungen und Wenden. Die Drohne hält an jedem Eckpunkt an, der Flug dauert darum länger. Die Höhe gilt ab Startpunkt, ohne Geländefolge: im Feld an der höchsten Stelle starten. **Nicht geschützt** sind An- und Rückflug sowie Bäume, Masten und Leitungen im Feld oder Äste, die weiter als der Abstand hereinragen. Dateiname endet mit `_innen`.
3. **Kontrolle** – Fluglinien auf dem Luftbild (grüner Punkt = Beginn), Flugzeit, Auslösungen, Auflösung, Tempo und Sonne über 30°. Zeiten und Anzahl sind geschätzt.
4. **Flugroute speichern** – KMZ-Datei im Ordner «Download». In Pilot 2: «Flugroute» › «Route importieren (KMZ/KML)». Mehrere Teilflächen geben mehrere Dateien.

**Vor jedem Flug** in Pilot 2 prüfen: Lage, Flughöhe, Hindernisse. Von Hand einstellen: RTK, Rückkehrhöhe, Weissabgleich. Aussparungen im Feld werden überflogen (ausser mit «Im Feld bleiben»). Luftraum und Flugverbotszonen prüft IM-Flugplan nicht.

**Ohne Internet:** Einmal geladene Felder und Grenzen bleiben auf dem Gerät. Luftbild und Landeskarte sind nur für bereits angesehene Ausschnitte vorhanden.

**Daten:** liest nur `/jd-sync.json` und `/jd-feldgrenzen.json` (NAS-Dienst jd-sync). Keine eigene Datendatei in der Dropbox, darum auch keine Datensicherung nötig.
