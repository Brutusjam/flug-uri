# Flug über Uri

Eine Webapp, in der du als Steinadler über den Kanton Uri fliegst und Berge, Täler und Orte entdeckst. Gemalt wirkender Look, echtes Gelände und echte Namen von swisstopo.

**Stand: Etappe 1.** Urnersee, Altdorf und unteres Reusstal bis Amsteg. Entdeckte Orte bleiben erhalten, bis die Seite neu geladen wird.

## Starten

Voraussetzung ist [Node.js](https://nodejs.org) 22 oder neuer. Unter Windows `start.cmd` doppelklicken. Sonst:

```
npm install
npm run fliegen
```

## Steuerung

| Eingabe | Wirkung |
| --- | --- |
| `A` `D` oder `←` `→` | Kurve |
| `W` `S` oder `↑` `↓` | steigen, sinken |
| Leertaste | Flügelschlag |
| Umschalt | Sturzflug |
| linke Maustaste halten | der Adler folgt dem Mauszeiger |
| Mausrad | Abstand der Kamera |
| `Esc` | Pause |
| `R` | zurück zum Start |

## Entwicklung

- `npm run dev` startet die Entwicklungsversion, `npm run build` prüft die Typen und baut nach `dist`.
- `npm run data` erzeugt `public/data` neu aus den swisstopo-Daten. Das Gebiet steht oben in `scripts/build-data.mjs`.

| Datei | Aufgabe |
| --- | --- |
| `src/world.ts`, `src/terrain.worker.ts` | Daten laden, Normalen und Schatten berechnen |
| `src/terrain.ts` | Gelände und Wasser, Detailstufen nach Entfernung |
| `src/trees.ts`, `src/houses.ts`, `src/sky.ts`, `src/eagle.ts` | Wald, Häuser, Himmel, Adler |
| `src/flight.ts` | Flugverhalten und Eingabe |
| `src/labels.ts` | Beschriftung und Entdecken |

## Quellen

Abgeleitet von Daten des Bundesamts für Landestopografie swisstopo (swissALTIRegio, Basiskarte als Vektorkacheln, swissBOUNDARIES3D, swissNAMES3D), genutzt nach den [Nutzungsbedingungen für kostenlose Geodaten](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste). © swisstopo

Quellenangabe zu swissALTIRegio: Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli, A. Battistini, G. Dotta (2023). TINITALY, a digital elevation model of Italy with a 10 meters cell size (Version 1.1). Istituto Nazionale di Geofisica e Vulcanologia (INGV). https://doi.org/10.13127/tinitaly/1.1; DGM Österreich, geoland.at; DGM1, Bayerische Vermessungsverwaltung – www.geodaten.bayern.de; DGM 1 Baden-Württemberg: LGL, www.lgl-bw.de, dl-de/by-2-0; RGEAlti, Institut National de l’information géographique et forestière, données originales téléchargées sur https://geoservices.ign.fr/rgealti#telechargement5m, mise à jour du juillet 2023

Schriften: Alegreya und Alegreya Sans (SIL Open Font License).
