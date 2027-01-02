# Uri – Abenteuer in den Bergen

*Flieg mit dem Adler*

Eine Webapp, in der Ina oder Julian auf einem Steinadler über den Kanton Uri fliegt, landet, zu Fuss weiterwandert und Berge, Täler und Orte entdeckt. Gemalt wirkender Look, echtes Gelände und echte Namen von swisstopo.

**Stand:** der ganze Kanton Uri, vom Urnersee bis zu den Pässen und vom Isental bis zum Urnerboden, dazu der Gotthard bis Airolo. Entdeckte Orte bleiben erhalten, bis die Seite neu geladen wird. Angeschrieben sind nur die grösseren Berge, Alpen, Gewässer und Dörfer sowie die Strassenpässe und Haupttäler, zusammen 168 Orte.

## Starten

Voraussetzung ist [Node.js](https://nodejs.org) 22 oder neuer. Unter Windows `start.cmd` doppelklicken. Sonst:

```
npm install
npm run fliegen
```

## Startbild

Zuerst erscheint das Startbild, mit «Bereit» geht es ins Menü. Das Bild liegt in `src/bilder/startbild.webp`, der Titel ist Teil des Bildes.

## Menü

Beim Start und jederzeit mit `Esc` öffnet sich das Menü:

- **Aufgaben:** «Frei erkunden», «Rettung im Urnersee», «Tierbeobachtung», «Wanderer im Nebel», «Milch von der Alp» oder «Gipfel suchen». Jede Aufgabe beginnt mit einer Suche.
- **Figur:** Ina oder Julian. Beide können dasselbe.
- **Wetter:** Wetter und Tageszeit fest wählen oder von selbst wechseln lassen.
- **Karte** (`K`): das Gebiet von oben, mit deinem Standort, den entdeckten Orten und dem Ziel der Aufgabe.
- **Tierbuch** (`B`): deine Bilder der Tiere.
- **Tasten:** die Tastaturbelegung.
- **Einstellungen:** Lautstärke, Grafikstufe und Beschriftung.

Der Browser merkt sich Figur, Wetter und Einstellungen.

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
| `Esc` | Menü | Menü |
| `K` | Karte | Karte |
| `R` | Aufgabe neu starten | Aufgabe neu starten |

Gelandet wird überall, wo es flach genug ist: nicht an steilen Hängen, im Wasser, im dichten Wald oder auf Dächern. Beim Wandern kreist der Adler am Himmel und landet auf den Pfiff beim nächsten flachen Platz.

## Radar

Unten links zeigt eine kleine runde Karte die Umgebung. Oben ist immer die Blickrichtung, «N» am Rand zeigt nach Norden. Das Kind im See und die Familie erscheinen als genauer Punkt. Tiere und verirrte Wanderer erscheinen nur als Suchkreis. Liegt das Ziel weiter weg, weist ein goldenes Dreieck am Rand die Richtung. In den Einstellungen lässt sich das Radar ausschalten.

## Aufgaben

**Frei erkunden:** Fliegen und wandern ohne Auftrag. Die Tiere leben trotzdem in den Bergen.

**Rettung im Urnersee:** Ein Kind treibt im Urnersee. Über ihm kreisen Möwen, die du von weitem siehst, und «Hilfe!» zeigt die ungefähre Richtung. Suchst du länger, erscheint auf dem Radar ein Suchkreis, der langsam kleiner wird. Die Zeit läuft erst, wenn du das Kind entdeckt hast. Flieg tief über das Wasser, der Adler greift das Kind, und setze es mit `E` bei der Familie am Ufer ab. Reicht die Zeit nicht, übernimmt die Seerettung. Mit `H` geht es nochmals los.

**Tierbeobachtung:** Wähle Steinböcke, Gämsen, Murmeltiere oder «Egal welche». Ein goldenes Licht steht über den Tieren, eine Marke zeigt Richtung und Entfernung und im Anflug einen Landeplatz. Am oberen Rand steht immer der nächste Schritt. In der Nähe schweben kleine Rauten über den Tieren. Schleiche mit `C` und fotografiere mit `F` und der Leertaste. Rennen, zu nahes Herangehen und ein tief fliegender Adler verscheuchen die Tiere. Die letzten vier Bilder je Tierart bleiben im Browser auf deinem Computer gespeichert.

**Wanderer im Nebel:** Zwei Wanderer haben sich im Nebelmeer verirrt. Flieg zum goldenen Licht, lande im Nebel und such zu Fuss. Die Gruppe ruft und gibt sechs Lichtzeichen in der Minute, wie beim alpinen Notsignal. Mit `H` rufst du selbst, dann antwortet sie gleich. «Hallo!» im Bild zeigt die ungefähre Richtung, so geht es auch ohne Ton. Hast du die beiden gefunden, folgen sie dir hinauf bis über den Nebel. Du hast fünf Minuten Zeit. Reicht das nicht, übernimmt die Bergrettung. Die Orte sind über das ganze Gebiet verteilt.

**Milch von der Alp:** Auf einer von 35 Alpen steht frische Milch bereit. Bekannt sind nur Name, Höhe und Gegend, `K` zeigt sie auf der Karte. Kuhglocken und Rauch führen dich zur Alpkäserei. Lande, nimm mit `H` die Milchkanne von der Rampe und flieg sie zur Käserei in Altdorf, Erstfeld, Andermatt oder Airolo. Die Zeit läuft erst, wenn du die Kanne hast. Reicht sie nicht, füllt man dir auf derselben Alp eine frische. Alpen, Hütten und Orte sind echt, die Käsereien darin sind für das Spiel erfunden.

**Gipfel suchen:** Ein Berg stellt sich mit einem Rätsel vor. Überlege, welcher es ist, und flieg hin. Mit `H` gibt es Hinweise: zuerst Höhe und Richtung, dann ein Bild. Die Namen der Gipfel sind währenddessen verborgen, auch auf der Karte, und das Radar zeigt kein Ziel. Dörfer, Seen, Täler und Pässe bleiben angeschrieben. Fliegst du zu einem falschen Berg, erfährst du seinen Namen. Es gibt 18 Rätsel und keine Zeitgrenze.

## Wetter und Tageszeit

Sonne, Regen, Gewitter, Talnebel, Schnee in der Höhe und Föhn lösen sich langsam ab. Ein Tag dauert rund 30 Minuten, mit Morgenlicht, Alpenglühen und einer kurzen, hellen Nacht. Im Menü lassen sich Wetter und Tageszeit fest wählen. Beides ändert nur Bild und Ton, der Adler fliegt immer gleich.

## Schwächere Computer

Die App passt die Auflösung laufend an die Rechenleistung an. Genügt das nicht, schaltet sie nach einigen Sekunden auf eine sparsame Stufe: einfacheres Gras, weniger ferne Bäume und einfachere Spiegelungen im See. Neu laden setzt sie zurück. In den Einstellungen kannst du «Schön» oder «Sparsam» fest wählen.

## Töne

Für Hilferuf, Aufnehmen und Absetzen des Kindes spielt die App die Aufnahmen `hilfe.mp3`, `pickup.mp3` und `absetzen.mp3` aus `public/ton`. Bei den Wanderern im Nebel ruft die Spielfigur mit `hallo.mp3`, die Gruppe mit `wanderer.mp3`. Auf der Alp läuft `glocken.mp3` als Schleife, laut und deutlich in der Nähe, leise und dumpf aus der Ferne. Diese Aufnahme stammt von Pixabay und liegt nicht im Repository; ohne sie fehlt auch ihre Quellenangabe im Spiel. Fehlt eine Datei, ersetzt sie ein im Browser erzeugtes Geräusch. Alle übrigen Töne entstehen im Browser.

## Entwicklung

- `npm run dev` startet die Entwicklungsversion, `npm run build` prüft die Typen und baut nach `dist`.
- `npm run data` erzeugt `public/data` neu aus den swisstopo-Daten und lädt dafür beim ersten Mal rund 2 GB. Das Gebiet steht oben in `scripts/build-data.mjs`.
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
| `src/rescue.ts`, `src/gulls.ts`, `src/sound.ts` | Challenge «Kind im Urnersee», Geräusche |
| `src/lost.ts` | Aufgabe «Wanderer im Nebel» |
| `src/milk.ts` | Aufgabe «Milch von der Alp» |
| `src/summit.ts`, `src/riddles.ts` | Aufgabe «Gipfel suchen», Rätseltexte |
| `src/dairy.ts` | Käsereien mit Leuten, Kühen, Rampe, Tafel und Rauch, dazu die Milchkanne |
| `src/grass.ts`, `src/detail.ts` | Gras und scharfe Wege in der Nähe |
| `src/map.ts`, `src/radar.ts` | Karte im Menü und Radar im Spiel |
| `src/labels.ts` | Beschriftung und Entdecken |

## Quellen

Abgeleitet von Daten des Bundesamts für Landestopografie swisstopo (swissALTI3D, swissALTIRegio, Basiskarte als Vektorkacheln, swissBOUNDARIES3D, swissNAMES3D), genutzt nach den [Nutzungsbedingungen für kostenlose Geodaten](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste). © swisstopo

Quellenangabe zu swissALTIRegio: Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli, A. Battistini, G. Dotta (2023). TINITALY, a digital elevation model of Italy with a 10 meters cell size (Version 1.1). Istituto Nazionale di Geofisica e Vulcanologia (INGV). https://doi.org/10.13127/tinitaly/1.1; DGM Österreich, geoland.at; DGM1, Bayerische Vermessungsverwaltung – www.geodaten.bayern.de; DGM 1 Baden-Württemberg: LGL, www.lgl-bw.de, dl-de/by-2-0; RGEAlti, Institut National de l’information géographique et forestière, données originales téléchargées sur https://geoservices.ign.fr/rgealti#telechargement5m, mise à jour du juillet 2023

Kuhglocken: Sound Effect by [Mind OOO](https://safesearch.pixabay.com/de/users/mind_out_of_office-43416454/?utm_source=link-attribution&utm_medium=referral&utm_campaign=music&utm_content=232255) from [Pixabay](https://safesearch.pixabay.com/sound-effects//?utm_source=link-attribution&utm_medium=referral&utm_campaign=music&utm_content=232255), mit eigenen Glocken, Wind und Bach gemischt.

Schriften: Alegreya und Alegreya Sans (SIL Open Font License).
