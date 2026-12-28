# IM-Rindermast – Anleitung (v1.6, 28.12.2026)

Wertet die Rindviehmast aus den Mails von Anicom (Zukauf, Schlachtung) und Granovit (Wägungen) aus.
Adresse: `…/lohnarbeit-planer/mast/` oder über die Startseite IM-Programme. Daten: Dropbox `/mast.json`.

1. **Belege** – Mails (`.msg`, `.eml`) oder die PDF ins Fenster ziehen, auch viele auf einmal. Jeder Beleg zählt nur einmal. Stimmt etwas nicht mit dem Total auf dem Beleg überein, erscheint «prüfen».
2. **Übersicht** – Kennzahlen, was zu tun ist (Tiere anmelden, Verbleib offen, Einkauf fehlt) und Diagramme.
3. **Im Stall** – alle Tiere mit Gewicht, Zunahme und Schlachtprognose. Spaltentitel antippen = sortieren, Zeile antippen = Lebenslauf des Tiers. «Gr.» = Gruppennummer der letzten Wägung. Ist ein Tier noch keine 150 Tage auf dem Betrieb, steht darunter klein «150 T. ab …»; im Schlachtplan orange, wenn die geplante Woche zu früh ist.
   - *Tier nicht gewogen:* «Gewichte schätzen» zeigt alle Tiere, die am gewählten Tag nicht gewogen sind; Schätzung in kg eintragen, leeres Feld löscht sie wieder. Auch beim einzelnen Tier und bei der Wägung unter Belege. Geschätzte Gewichte tragen überall ein «≈». Eine echte Wägung vom gleichen Tag geht vor.
4. **Schlachtplan** – links die Tiere, die noch nicht eingeteilt sind, rechts die Schlachtgruppen je Kalenderwoche.
   - *Eigene Reihenfolge:* Tier am Griff ⠿ ziehen (Maus oder Finger). «Neu ordnen nach…» sortiert alle nach Schlachtreife, Gewicht, Zunahme, Taxierung oder Alter.
   - *Gruppe:* «+ Neue Gruppe», Woche wählen; vorgeschlagen sind alle Tiere, die dann etwa reif sind. Danach Tiere hinein-, heraus- oder zwischen Gruppen ziehen, oder ankreuzen und «Verschieben nach…».
   - *Kalender:* oben steht die aktuelle Kalenderwoche. Anklicken öffnet einen Kalender mit den Kalenderwochen; geplante Gruppen stehen bei ihrer Woche, anklicken öffnet die Gruppe.
   - *Gruppennummer ändern:* Zahl in der Spalte «Gr.» anklicken, oder mehrere Tiere ankreuzen und «Gruppennummer ändern». Gilt, bis eine neuere Wägung eingelesen ist; «war 2» zeigt die gewogene Nummer. Über den freien Tieren steht die Anzahl je Gruppe.
   - *Drucken / Teilen:* Liste einer oder mehrerer Schlachtgruppen mit Kästchen zum Abhaken, als Ausdruck, PDF oder Excel oder direkt geteilt. Ohne Preise.
   - *Status:* je Gruppe «Status fehlt», «provisorisch» oder «angemeldet», direkt oben in der Gruppe wählen. Klein darunter steht zur Information, wann die Tiere laut Granovit 300 bis 320 kg Schlachtgewicht erreichen.
   - *Nach der Schlachtung* erscheinen Schlachtgewicht und Erlös in der Gruppe, sobald die Abrechnung eingelesen ist. Ganz geschlachtete Gruppen stehen unten.
5. **Auswertung** – nach Durchgang, Schlachtung, Schlachthof, Rasse, Fleischigkeit, Fettklasse, Schlachtgewicht oder einzelnen Tieren; Export als Excel.
6. **Fehlt ein Beleg** – Tier öffnen und Einkauf oder Abgang von Hand eintragen. Kommt der Beleg später, gilt der Beleg.
7. **Mehr** – Futter- und weitere Kosten, Grenzwerte, Dropbox, Datensicherung.

**Marge:** Erlös minus Einkauf, ohne erfasste Kosten also vor Futter und Stall. Das Einkaufsgewicht ist bei Anicom meist der Durchschnitt der Gruppe.
**Geschätzt** sind das Lebendgewicht heute und am Schlachttag (letzte Wägung plus letzte Tageszunahme) und damit die Ausbeute.
**Schätzung im Schlachtplan:** letzte Wägung plus letzte Tageszunahme bis Mitte der geplanten Woche, mal Ausbeute der eigenen geschlachteten Tiere mit gleicher Taxierung. Der Erlös rechnet mit dem eigenen Erlös pro kg der letzten 180 Tage und dem Preisabzug, den es über dem oberen Schlachtgewicht gab.
**Sicherung:** NAS-Dienst jd-sync ab v80 (täglich); von Hand unter *Mehr › Daten*.
