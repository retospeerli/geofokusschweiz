# GeoFokus Schweiz · 1.1.0

Vier Werkzeuge für den Geografieunterricht von Reto Speerli. Die App läuft als statische Website. Der Browser verarbeitet den Kartenausschnitt, erstellt Druckdateien und berechnet die 3D-Modelle.

## Starten

Für GitHub Pages das ZIP entpacken und den **Inhalt** mitsamt den Unterordnern in das veröffentlichte Verzeichnis übernehmen. Dort muss die Datei `index.html` direkt neben den Ordnern `karte`, `memory`, `hoehenprofil` und `relief` liegen. Relative Pfade erlauben einen beliebigen Repository-Namen. Bei einem Upload im Browser die grossen Ordner bei Bedarf nacheinander hochladen. Die fünf Binärdateien in `downloads/memory` bleiben zusammen.

Lokal im entpackten Verzeichnis mit Python 3 starten.

```sh
python -m http.server 8000
```

[Startseite öffnen](http://localhost:8000/). Ein Doppelklick auf die HTML-Datei genügt wegen der Browserregeln für ES-Module und lokale Abrufe nicht. Die App benötigt keinen Build-Schritt. Karten, Ortsabfragen, externe Verkehrsnetze und aktuelle Höhendaten benötigen Internetzugang.

## Wo ändere ich was?

| Aufgabe | Einstieg und zuständige Unterordner |
| --- | --- |
| Startseite und Beschriftungen | `index.html`, Layout und Abbildungen unter `start/` |
| Gemeinsame Navigation | `gemeinsam/navigation.js` mit der Liste der vier Bereiche |
| Karte | `karte/index.html`, Start und Ereignisse in `karte/app.js` |
| Bildschirmzoom und Kartenbild | `karte/ansicht/` und `karte/grundlagen/` |
| Gemeinden, Kantone, Landesgrenze | `karte/gebiete/` |
| Luftbild und Verwischen | `karte/luftbild/` und `karte/luftbild/pinsel/` |
| Koordinatennetz | `karte/koordinaten/` |
| Zeichnen und Spielfiguren | `karte/zeichnen/eingabe.mjs`, `projekt.mjs`, `spiel.mjs` und `ausgabe.mjs` |
| Eisenbahn, Tram und Seilbahn | `karte/zeichnen/bahn/` mit eigener Beschreibung in `BAHN.md` |
| Strasse, Fussweg und Schiff | `karte/zeichnen/routen/` |
| Kartendruck | `karte/druck/` mit Unterordnern für PDF und Originalraster |
| Höhenstufen für Kartonmodelle | `karte/hoehenlinien/` |
| Memory aus eigenen Ausschnitten | `memory/index.html`, dazu `einstellungen/`, `karte/`, `auswahl/` und `export/` |
| Eigenes Foto-Memory gestalten | `memory/signaturen-memory.html` und `memory/signaturen/` |
| Fertiges Memory mit 123 Paaren | `downloads/download.js` und `downloads/memory/` |
| Höhenprofil-Arbeitsblatt | `hoehenprofil/index.html`, `start.mjs` und `profil.css` |
| 3D-Ausschnitt und Drehung | `relief/auswahl/`, `relief/koordinaten/` und `relief/ortssuche/` |
| Geländedaten, Lücken, Gebäude | `relief/hoehen/` und `relief/gebaeude/` |
| Modell, Vorschau und STL | `relief/modell/`, `relief/vorschau/` und `relief/stl/` |

## Schrittweise weiterentwickeln

Die Seiten laden nur die Bibliotheken, die sie selbst benötigen. Karte und Relief haben jeweils einen eigenen Zustand in `basis/kontext.mjs`. Dort stehen die DOM-Referenzen und der veränderliche Zustand `appState`. Die Dateien `app.js` verbinden die Bedienelemente mit den Fachmodulen. Das Memory lädt seine klassischen Skripte in der in `memory/index.html` festgelegten Reihenfolge.

Das Höhenprofil verwendet dieselbe Kartenoberfläche wie die Karte. Der Einstieg liest aus `karte/index.html` nur das Hauptfenster, ordnet die Profilbedienung zuerst an und lädt danach die Kartenlogik. Beim Umbau des Kartenformulars müssen die IDs von Karte, Ausschnitt, Massstab und Profil erhalten bleiben. Eine gezeichnete Route erhält in der Karten-App weiterhin ihr eigenes Wegprofil.

**Die sieben Dateien in `hoehenprofil/engine/` sind die unveränderte, freigegebene Fassung.** Für eine reine Änderung am Menü genügt `hoehenprofil/start.mjs` oder `profil.css`. Die lokal mitgeführten Rechenmodule isolieren das Arbeitsblatt von Änderungen an der übrigen Höhenlinienberechnung.

Das fertige Memory ist vom Generator unabhängig. Beim Klick lädt der Browser fünf aufeinanderfolgende Teile und fügt sie ohne erneutes Komprimieren zusammen. Die Originaldateien einschliesslich Quellenliste bleiben erhalten. Der erste Aufruf der Startseite lädt die 97,5 MB nicht. Für einen Austausch stehen die Dateigrössen und der Downloadname in `downloads/download.js`.

## Prüfen

Mit Node.js 24 im Projektordner alle Tests starten.

```sh
node --test
```

Für einen einzelnen Bereich z. B. `node --test karte/tests/bahn.test.mjs`. Die Integrationstests vergleichen die freigegebenen Profildateien und das Memory mit den hinterlegten Prüfsummen. Nach Änderungen an der Navigation zusätzlich alle vier Direktlinks auf einem lokalen Webserver öffnen.

## Herkunft

- Kartenstand der App 3.15 mit Zeichnen, lokalem Bahnnetz und Profil aus 3.8.4. Memory-Generator 1.3 und Relief-Generator 9.4.
- Landeskarte, SWISSIMAGE, swissALTI³D, swissALTIRegio und swissBUILDINGS³D © swisstopo. Die Startseite zeigt einen Ausschnitt bei Wädenswil. Die beiden schematischen Grafiken dienen der Navigation.
- Schweizer Bahnnetz und Haltestellen © Bundesamt für Verkehr. Details in `karte/zeichnen/bahn/BAHN.md`. Weitere Verkehrswege © OpenStreetMap-Mitwirkende.
- Für Bildkarten gelten die Nachweise in `Quellen.csv` im heruntergeladenen Memory. Beim Weitergeben mitliefern.
- Drittbibliotheken sind unter `bibliotheken/` gebündelt. Die Lizenztexte stehen in `bibliotheken/lizenzen/`. Die getrennten Versionen von GeoTIFF und Proj4 erhalten die Kompatibilität der Ausgangsprogramme.
