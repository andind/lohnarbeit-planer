# IM-Wetter – Anleitung (v1.2, 01.01.2027)

Auswertung der eigenen Wetterstation (Davis, Schüpfen) ab Dezember 2013 – Ersatz für die Excel-Mappe «Daten Wetterstation» / «Wetterstation Schüpfen Auswertung».
Adresse: `…/lohnarbeit-planer/wetter/` oder über die Startseite IM-Programme. Eigene Daten (Korrekturen, Einstellungen): Dropbox `/wetter.json`.

**Woher die Werte kommen** (schreibt der NAS-Dienst jd-sync ab v81, das Programm liest nur):
- **Meteoplug = Hauptquelle** (`/wetter-daten.json`): gleiche Tabelle wie früher die Excel-Abfrage, stündlich. Kette: Station → WeatherLink Live → weatherBox (Meteobridge) → Meteoplug. Seit 2013 gleich gerechnet, darum über die Jahre vergleichbar.
- **WeatherLink Live direkt**: jede Minute ein Messwert → 10-Minuten-Werte (`/wetter-intervall/JJJJ-MM.json`, für das Spritzwetter) und eigene Tageswerte (Reserve und Vergleich). Fehlt bei Meteoplug ein Wert, wird der von WeatherLink genommen – **blau** markiert (abschaltbar unter *Mehr*).
- **Excel-Mappe** (`/wetter-import.json`, einmalig unter *Mehr › Excel-Mappe übernehmen*): gilt nur, wo Meteoplug nichts hat – **grau**.

1. **Übersicht** – Jahr wählen. Kennzahlen im Vergleich zum Mittel der Referenzjahre (laufendes Jahr immer für den gleichen Zeitraum), Rang beim Regen, Hinweise zur Datenlieferung, Diagramme. **Höchstwerte** je Messgrösse seit Beginn der Aufzeichnung und im gewählten Jahr, mit Datum (Temperatur Min und Blatttemperatur: tiefster Wert); **Wert anklicken = Rangliste** der Tage (höchstens 100, ganze Aufzeichnung oder gewähltes Jahr je nach Spalte); Datum anklicken = Tag ansehen und Messfehler korrigieren, «prüfen» = Tag mit Prüfhinweis.
2. **Monate** – Auswertung wählen (Regensumme, Frosttage, Bodentemperatur Ø …): Tabelle Jahr × Monat mit Farbe, Diagramm Jahr A/B/Ø.
3. **Jahre** – alle Kennzahlen je Jahr.
4. **Verlauf** – Regensumme seit 1. Januar (mit Spannweite der Referenzjahre, Rang, «trockenstes Jahr seit …») oder Saisonvergleich einer beliebigen Messgrösse. **🖼 Bild für Social Media**: PNG 4:5, 1:1 oder 9:16, Titel änderbar.
5. **Tage** – Tageswerte eines Monats oder nur Tage mit Prüfhinweis, korrigierte oder WeatherLink-Tage. **Zeile anklicken = korrigieren**: Zahl = Ersatzwert, «-» = Messwert ungültig, leer = Wert der Quelle. Korrekturen bleiben dauerhaft (auch bei jedem neuen Import). «＋ Tag korrigieren» ergänzt auch fehlende Tage.
6. **Spritzwetter** – 10-Minuten-Werte eines Tages, gute Zeitfenster nach den eigenen Grenzen (Wind Ø ≤ 10 km/h, Böen ≤ 15 km/h, Temperatur ≤ 20 °C; änderbar).
7. **Quellen** – Stand von Meteoplug und WeatherLink, Vergleich je Messgrösse (WeatherLink − Meteoplug) und die letzten Tage nebeneinander. «Meteoplug jetzt holen» bittet den NAS-Dienst um einen sofortigen Abruf.
8. **Mehr** – Referenzperiode, Schwellen, Spritzwetter-Grenzen, Prüfhinweise, Excel-Mappe übernehmen, Export als Excel, Dropbox, Datensicherung.

**Sicherung:** NAS-Dienst jd-sync ab v81 (täglich `/wetter.json` und `/wetter-daten.json`); die Minutenwerte der Station bleiben zusätzlich auf dem NAS (`data/wetter/min/`).
