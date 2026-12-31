import * as THREE from 'three';
import type { Flight } from './flight';
import type { Journey } from './journey';
import type { Zone } from './radar';
import { type Riddle, RIDDLES } from './riddles';
import type { Sound } from './sound';
import type { Place, World } from './world';

/** So nah muss man dem Gipfel kommen: waagrecht, senkrecht */
const NEAR = 700, HIGH = 550;
/** Der nächste Gipfel liegt mindestens so weit weg */
const APART = 5000;
const WIND = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
const PICTURES = import.meta.glob<string>('./bilder/gipfel/*.jpg', { eager: true, import: 'default', query: '?url' });

/** Challenge «Gipfel suchen»: Rätsel lösen und zum richtigen Berg fliegen. Drei Hinweise, keine Zeit, Gipfelnamen bleiben verborgen. */
export class Summit {
  active = false;
  note = '';
  /** Hinweise: 1 Rätsel, 2 dazu Richtung und Höhe, 3 dazu ein Bild */
  hints = 1;
  solved = 0;
  readonly left = null;
  readonly target = null;
  readonly zone: Zone | null = null;
  onDone: (title: string, name: string, detail: string) => void = () => {};
  private done = false;
  private time = 0;
  private riddle: Riddle | null = null;
  private place: Place | null = null;
  private todo: Riddle[] = [];
  /** Gipfel, die man bei dieser Suche schon überprüft hat */
  private readonly checked = new Set<Place>();
  private readonly card = document.getElementById('clue')!;
  private readonly peaks: Place[];

  constructor(world: World, private readonly journey: Journey, private readonly flight: Flight, private readonly sound: Sound) {
    this.peaks = world.places.filter((p) => p.k === 'peak' && p.find);
  }

  private get hero() { return this.journey.onFoot ? this.journey.feet : this.flight.pos; }
  private at(r: Riddle) { return this.peaks.find((p) => p.n === r.n)!; }

  private near(p: Place) { return Math.hypot(p.x - this.hero.x, p.z - this.hero.z) < NEAR && Math.abs(p.y - this.hero.y) < HIGH; }

  /** Wählt einen Gipfel, der noch nicht dran war und nicht in der Nähe liegt. */
  start() {
    if (!this.todo.length) this.todo = RIDDLES.filter((r) => r !== this.riddle);
    const { hero } = this, far = (r: Riddle) => r !== this.riddle && Math.hypot(this.at(r).x - hero.x, this.at(r).z - hero.z) > APART;
    let from = this.todo.filter(far);
    if (!from.length) from = RIDDLES.filter(far);
    this.riddle = from[Math.floor(Math.random() * from.length)];
    this.todo = this.todo.filter((r) => r !== this.riddle);
    this.place = this.at(this.riddle);
    this.checked.clear();
    this.active = true;
    this.done = false;
    this.hints = 1;
    this.time = 0;
    this.fill();
    const { x, y, z } = this.place;
    return new THREE.Vector3(x, y, z);
  }
  stop() {
    this.active = false;
    this.done = false;
    this.note = '';
    this.fill();
  }

  /** Dieser Name bleibt während der Suche verborgen */
  hides(p: Place) { return this.active && !this.done && p.k === 'peak' && !this.checked.has(p); }

  get title() { return !this.active ? '' : this.done ? '' : 'Such den Gipfel aus dem Rätsel'; }
  get status() { return !this.active ? '' : this.done ? `Gefunden: ${this.place!.n}.` : `Rätsel: ${this.riddle!.ask}`; }
  get offer(): [string, string] {
    if (!this.active) return ['', ''];
    return this.done && this.time > 3 && this.time < 60 ? ['H', 'Nächster Gipfel'] : ['', ''];
  }
  /** Taste H */
  act() {
    if (!this.active) return;
    if (this.done) {
      if (this.offer[1]) this.start();
    } else if (this.hints < 3) {
      this.hints++;
      this.fill();
    }
  }

  private wind() {
    const { x, z } = this.hero, p = this.place!;
    return WIND[(Math.round(Math.atan2(p.x - x, z - p.z) / (Math.PI / 4)) + 8) % 8];
  }
  private fill() {
    const { card, riddle: r, place: p } = this;
    card.hidden = !this.active;
    if (!this.active || !r || !p) return;
    const el = <T extends keyof HTMLElementTagNameMap>(tag: T, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
    if (this.done) return card.replaceChildren(el('strong', p.n), el('p', `${p.y} m ü. M. ${r.fact}`));
    card.replaceChildren(el('strong', 'Wer bin ich?'), el('p', r.ask));
    if (this.hints > 1) card.append(el('p', '', 'way'));
    if (this.hints > 2) card.append(Object.assign(el('img'), { src: PICTURES[`./bilder/gipfel/${r.file}.jpg`], alt: 'Bild des gesuchten Gipfels', width: 480, height: 270 }));
    if (this.hints < 3) {
      const more = el('p', '', 'more');
      more.append(el('kbd', 'H'), this.hints === 1 ? ' Hinweis: Höhe und Richtung' : ' Hinweis: Bild');
      card.append(more);
    }
    this.turn();
  }
  private turn() {
    const way = this.card.querySelector('.way'), text = `Ich bin ${this.place!.y} m hoch. Von dir aus stehe ich im ${this.wind()}.`;
    if (way && way.textContent !== text) way.textContent = text;
  }

  update(dt: number) {
    this.note = '';
    if (!this.active) return;
    this.time += dt;
    if (this.done) return;
    this.turn();
    for (const p of this.peaks) {
      if (this.checked.has(p) || !this.near(p)) continue;
      this.checked.add(p);
      if (p !== this.place) {
        // Der Berg, bei dem man beginnt, ist kein Fehlversuch
        if (this.time > 1) this.journey.say(`Hier ist ${p.n}. Das ist nicht der gesuchte Gipfel.`, 5);
        continue;
      }
      this.done = true;
      this.time = 0;
      this.solved++;
      this.sound.found();
      this.fill();
      this.journey.say('Richtig geraten!', 3);
      this.onDone('Gipfel gefunden', p.n, `${p.y} m ü. M.`);
      return;
    }
  }
}
