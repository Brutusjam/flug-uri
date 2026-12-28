# Flug über Uri

Eine Webapp, in der Ina oder Julian auf einem Steinadler über den Kanton Uri fliegt, landet, zu Fuss weiterwandert und Berge, Täler und Orte entdeckt. Gemalt wirkender Look, echtes Gelände und echte Namen von swisstopo.

**Stand:** Etappe 1 mit Reiten und Wandern. Urnersee, Altdorf und unteres Reusstal bis Amsteg. Entdeckte Orte bleiben erhalten, bis die Seite neu geladen wird.

## Starten

Voraussetzung ist [Node.js](https://nodejs.org) 22 oder neuer. Unter Windows `start.cmd` doppelklicken. Sonst:

```
npm install
npm run fliegen
```

## Ina oder Julian

Im Menü wählst du, wer auf dem Adler reitet. Beide können dasselbe. Mit `Esc` kommst du jederzeit zurück ins Menü und kannst wechseln. Der Browser merkt sich die Wahl.

## Steuerung

| Eingabe | Auf dem Adler | Zu Fuss |
| --- | --- | --- |
| `A` `D` oder `←` `→` | Kurve | seitwärts gehen |
| `W` `S` oder `↑` `↓` | steigen, sinken | vor und zurück |
| Leertaste | Flügelschlag | springen |
| Umschalt | Sturzflug | rennen |
| `E` | landen und absteigen | Adler rufen, aufsteigen |
| linke Maustaste halten | der Adler folgt dem Mauszeiger | umschauen |
| Mausrad | Abstand der Kamera | Abstand der Kamera |
| `Esc` | Pause | Pause |
| `R` | zurück zum Start | zurück zum Start |

Gelandet wird überall, wo es flach genug ist: nicht an steilen Hängen, im Wasser, im dichten Wald oder auf Dächern. Beim Wandern kreist der Adler am Himmel und landet auf den Pfiff beim nächsten flachen Platz.

## Challenges

**Kind im Urnersee:** Irgendwo auf dem See ruft ein Kind um Hilfe. Mit `H` nimmst du an. Flieg tief über das Wasser, der Adler greift das Kind, und setze es mit `E` bei der Familie am Ufer ab. Reicht die Zeit nicht, übernimmt die Seerettung. Nach der Rettung kannst du die Challenge in der Pause erneut starten.

## Tiere beobachten

Steinböcke und Gämsen leben oben an den Felsen, Murmeltiere auf den Alpwiesen. Sobald eine Gruppe in der Nähe ist, zeigt eine Marke zu ihr. Lande mit Abstand, schleiche mit `C` und fotografiere mit `F` und der Leertaste. Rennen, zu nahes Herangehen und ein tief fliegender Adler verscheuchen die Tiere. Deine Bilder liegen im Tierbuch (`B`) und bleiben im Browser auf deinem Computer gespeichert, die letzten vier je Tierart.

## Wetter und Tageszeit

Sonne, Regen, Gewitter, Talnebel, Schnee in der Höhe und Föhn lösen sich langsam ab. Ein Tag dauert rund 30 Minuten, mit Morgenlicht, Alpenglühen und einer kurzen, hellen Nacht. Im Menü lassen sich Wetter und Tageszeit fest wählen. Beides ändert nur Bild und Ton, der Adler fliegt immer gleich.

## Schwächere Computer

Die App passt die Auflösung laufend an die Rechenleistung an. Genügt das nicht, schaltet sie nach einigen Sekunden auf eine sparsame Stufe: einfacheres Gras, weniger ferne Bäume und einfachere Spiegelungen im See. Neu laden setzt sie zurück.

## Töne

Für Hilferuf, Aufnehmen und Absetzen des Kindes spielt die App die Aufnahmen `hilfe.mp3`, `pickup.mp3` und `absetzen.mp3` aus `public/ton`. Fehlt eine Datei, ersetzt sie ein im Browser erzeugtes Geräusch. Alle übrigen Töne entstehen im Browser.

## Entwicklung

- `npm run dev` startet die Entwicklungsversion, `npm run build` prüft die Typen und baut nach `dist`.
- `npm run data` erzeugt `public/data` neu aus den swisstopo-Daten und lädt dafür beim ersten Mal rund 500 MB. Das Gebiet steht oben in `scripts/build-data.mjs`.
- `scripts/build-tell.mjs` wandelt Beats 3D-Modell des Telldenkmals in `public/data/tell.bin` um.

| Datei | Aufgabe |
| --- | --- |
| `src/world.ts`, `src/terrain.worker.ts` | Daten laden, Normalen und Schatten berechnen |
| `src/terrain.ts` | Gelände und Wasser, Detailstufen nach Entfernung |
| `src/trees.ts`, `src/houses.ts`, `src/sky.ts`, `src/eagle.ts` | Wald, Häuser, Himmel, Adler |
| `src/flight.ts` | Flugverhalten und Eingabe |
| `src/journey.ts` | Reiten, Landen, Absteigen, Adler rufen |
| `src/walk.ts`, `src/figure.ts`, `src/sculpt.ts` | Gehen mit Hindernissen, Figuren und Bewegungen, geformte Flächen |
| `src/rider.ts` | Auswahl von Ina oder Julian |
| `src/homes.ts`, `src/landmarks.ts` | Fenster, Läden und Balkone aus der Nähe, Telldenkmal und Tellskapelle |
| `src/rescue.ts`, `src/sound.ts` | Challenge «Kind im Urnersee», Geräusche |
| `src/grass.ts`, `src/detail.ts` | Gras und scharfe Wege in der Nähe |
| `src/labels.ts` | Beschriftung und Entdecken |

## Quellen

Abgeleitet von Daten des Bundesamts für Landestopografie swisstopo (swissALTI3D, swissALTIRegio, Basiskarte als Vektorkacheln, swissBOUNDARIES3D, swissNAMES3D), genutzt nach den [Nutzungsbedingungen für kostenlose Geodaten](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste). © swisstopo

Quellenangabe zu swissALTIRegio: Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli, A. Battistini, G. Dotta (2023). TINITALY, a digital elevation model of Italy with a 10 meters cell size (Version 1.1). Istituto Nazionale di Geofisica e Vulcanologia (INGV). https://doi.org/10.13127/tinitaly/1.1; DGM Österreich, geoland.at; DGM1, Bayerische Vermessungsverwaltung – www.geodaten.bayern.de; DGM 1 Baden-Württemberg: LGL, www.lgl-bw.de, dl-de/by-2-0; RGEAlti, Institut National de l’information géographique et forestière, données originales téléchargées sur https://geoservices.ign.fr/rgealti#telechargement5m, mise à jour du juillet 2023

Schriften: Alegreya und Alegreya Sans (SIL Open Font License).
