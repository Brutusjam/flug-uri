/** Rätsel für «Gipfel suchen»: Name wie in swissNAMES3D, Rätsel, Wissenswertes nach dem Lösen. Lage und Höhe sind mit den Daten von swisstopo geprüft. */
export interface Riddle { n: string; file: string; ask: string; fact: string }

export const RIDDLES: Riddle[] = [
  { n: 'Dammastock', file: 'dammastock', ask: 'Höher als ich ist im ganzen Kanton Uri keiner. Das Eis an meiner Ostseite schmilzt, und das Wasser fliesst in den Göscheneralpsee.', fact: 'Über den Dammastock verläuft die Grenze zwischen Uri und dem Wallis.' },
  { n: 'Bristen', file: 'bristen', ask: 'Ein Dorf am Eingang zum Maderanertal heisst genau gleich wie ich. Schau vom Dorf aus nach Süden und weit hinauf!', fact: 'Der Bristen wurde 1823 zum ersten Mal bestiegen.' },
  { n: 'Gross Windgällen', file: 'windgaellen', ask: 'Ich stehe zwischen dem Schächental und dem Maderanertal. Im Westen liegt mir das Seewli zu Füssen, im Süden der Golzerensee.', fact: 'Gleich westlich steht die kleine Schwester, die Chli Windgällen.' },
  { n: 'Uri Rotstock', file: 'urirotstock', ask: 'In meinem Namen stecken ein Kanton und eine Farbe. Du findest mich südlich von Isenthal, weit hinten im Isental.', fact: 'Der Uri Rotstock steht auf dem Gebiet der Gemeinde Isenthal.' },
  { n: 'Gross Spannort', file: 'spannort', ask: 'Ich stehe über dem hintersten Erstfeldertal, noch weiter westlich als der Obersee. Rund um meinen Felskopf liegt Eis.', fact: 'Das Gross Spannort liegt zwischen Erstfeld und Engelberg.' },
  { n: 'Krönten', file: 'kroenten', ask: 'Zwei Felstürme sitzen wie eine Krone auf meinem Kopf. Unter mir im Norden schimmert der Obersee.', fact: 'Zwischen den beiden Gipfeltürmen klafft eine rund 10 m tiefe Scharte.' },
  { n: 'Clariden', file: 'clariden', ask: 'Auf meinem Grat treffen sich Uri und Glarus. Der Klausenpass liegt nordwestlich von mir, der Urnerboden nördlich.', fact: 'Auf dem Claridenfirn wird seit 1914 jedes Jahr gemessen, wie viel Schnee und Eis dazukommt oder schmilzt.' },
  { n: 'Gross Düssi', file: 'duessi', ask: 'Ich bewache das hinterste Ende des Maderanertals. Nordwestlich unter mir liegt der Hüfisee.', fact: 'Vom Gross Düssi zum Hüfisee geht es rund 1600 m hinunter.' },
  { n: 'Fleckistock', file: 'fleckistock', ask: 'Ein Fleck steckt in meinem Namen. Ich stehe südlich vom Meiental und südöstlich vom Sustenpass.', fact: 'Der Fleckistock hat noch einen zweiten Namen: Rot Stock.' },
  { n: 'Salbitschijen', file: 'salbitschijen', ask: 'Meine Felsgrate sind bei Kletterern berühmt, und in der Nähe hängt eine 90 m lange Brücke. Such mich westlich von Göschenen.', fact: 'Die Hängebrücke liegt am Weg zwischen der Salbithütte und der Voralphütte.' },
  { n: 'Gitschen', file: 'gitschen', ask: 'Von Seedorf aus stehe ich im Westen, von Flüelen aus im Südwesten. Meine Felswand schaut direkt ins Reusstal.', fact: 'Vom Gitschen nach Seedorf geht es auf gut 3 km rund 2000 m hinunter.' },
  { n: 'Niderbauen Chulm', file: 'niderbauen', ask: 'Ich bin kein Riese, nicht einmal 2000 m hoch. Dafür schaue ich auf Seelisberg und auf den Urnersee hinunter.', fact: 'Hier sind oft Gleitschirme unterwegs.' },
  { n: 'Diepen', file: 'diepen', ask: 'Ich stehe über der Ostseite des Urnersees, südöstlich von Sisikon und nordöstlich von Flüelen. Hinter mir im Osten liegt der Spilauer See.', fact: 'Vom Diepen zum Urnersee geht es fast 1800 m hinunter.' },
  { n: 'Glatten', file: 'glatten', ask: 'Über den Pass südlich von mir fahren im Sommer Postautos und Velos. Im Osten liegt die grösste Alp der Schweiz.', fact: 'Der Pass ist der Klausenpass, die Alp ist der Urnerboden.' },
  { n: 'Gemsstock', file: 'gemsstock', ask: 'Ein Bergtier steckt in meinem Namen. Im Winter bringt eine Luftseilbahn die Leute von Andermatt zu mir herauf.', fact: 'Unterwegs steigt man auf der Gurschenalp in die zweite Bahn um.' },
  { n: 'Badus', file: 'badus', ask: 'An meinem Fuss, schon im Kanton Graubünden, beginnt ein grosser Fluss. Er fliesst bis in die Nordsee. Der Oberalppass liegt nördlich von mir.', fact: 'Der Fluss ist der Rhein. Der Tomasee am Badus gilt als seine Quelle.' },
  { n: 'Pizzo Centrale', file: 'centrale', ask: 'Mir fehlt nur ein einziger Meter, dann wäre ich 3000 m hoch. Mein Name ist italienisch, und südwestlich unter mir liegt der Lago della Sella.', fact: '«Centrale» heisst auf Deutsch «zentral», also in der Mitte.' },
  { n: 'Pizzo Lucendro', file: 'lucendro', ask: 'Ein Stausee beim Gotthardpass trägt den gleichen Namen wie ich. Vom See aus stehe ich im Südwesten.', fact: 'Der See heisst Lago di Lucendro.' },
];
