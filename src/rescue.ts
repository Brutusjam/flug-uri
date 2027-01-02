import * as THREE from 'three';
import { EAGLE_SCALE, type Eagle } from './eagle';
import { CHILD, Figure, PARENT, figureMaterial } from './figure';
import type { Flight } from './flight';
import { Gulls } from './gulls';
import type { Journey } from './journey';
import { TriangleSoup, type V3 } from './mesh';
import type { Zone } from './radar';
import type { Sound } from './sound';
import { Echo, patience } from './trace';
import type { Walker } from './walk';
import type { World } from './world';

/** Zeit in Sekunden, grosszügig bemessen */
const TIME = 180;
/** So weit hört man die Rufe */
const HEAR = 2000;
/** So nah muss man sein, um das Kind auf dem Wasser zu sehen */
const SIGHT = 520;
/** Ab dieser Höhe über Meer ist das Kind vom Adler aus kaum mehr zu sehen */
const HIGH = 780;
/** Suchkreis: erscheint nach so vielen Sekunden und schrumpft dann in dieser Zeit vom grossen zum kleinen Radius */
const CIRCLE = { after: 75, shrink: 200, big: 1300, small: 380 };

/** Nur der Urnersee: vom Reussdelta bis zur Linie Treib–Brunnen, ohne die Arme Richtung Gersau und Beckenried */
const urnersee = (x: number, z: number) => {
  const e = x + 2690000, n = 1195000 - z;
  return n < 1204750 + (e - 2687500) * 0.42 && (n < 1203000 || e > 2687400);
};

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

/** Rettungsboot, 7 m lang, Bug nach -z, Ursprung auf der Wasserlinie */
function boat() {
  const s = new TriangleSoup();
  const RED: V3 = [0.86, 0.24, 0.17], WHITE: V3 = [0.96, 0.95, 0.91], DECK: V3 = [0.72, 0.68, 0.6], GLASS: V3 = [0.3, 0.45, 0.53];
  // Querschnitte: z, halbe Breite oben, Höhe des Randes
  const ribs = [[3.4, 1.15, 0.75], [1.2, 1.28, 0.75], [-1.2, 1.2, 0.85], [-2.6, 0.72, 1.02], [-3.6, 0.03, 1.2]];
  for (let i = 0; i < ribs.length - 1; i++)
    for (const k of [1, -1]) {
      const [z0, w0, h0] = ribs[i], [z1, w1, h1] = ribs[i + 1];
      const n = new THREE.Vector3(1, -0.1, (w1 - w0) / (z0 - z1) === 0 ? 0 : -(w0 - w1) / (z0 - z1)).normalize().toArray() as V3;
      n[0] *= k;
      const p = (z: number, w: number, y: number): V3 => [w * k, y, z];
      s.quad(p(z0, w0 * 0.72, -0.5), p(z1, w1 * 0.72, -0.5), p(z1, w1 * 0.92, h1 * 0.45), p(z0, w0 * 0.92, h0 * 0.45), n, RED);
      s.quad(p(z0, w0 * 0.92, h0 * 0.45), p(z1, w1 * 0.92, h1 * 0.45), p(z1, w1, h1), p(z0, w0, h0), n, WHITE);
      s.quad([0, 0.5, z0], [0, 0.5, z1], p(z1, w1 * 0.95, 0.5), p(z0, w0 * 0.95, 0.5), [0, 1, 0], DECK);
    }
  s.add(box(2.2, 0.75, 0.08), at(0, 0.35, 3.4), WHITE);
  s.add(box(1.3, 0.75, 1.5), at(0, 0.9, -0.9), WHITE);
  s.add(box(1.22, 0.6, 1.35), at(0, 1.55, -0.85), GLASS);
  s.add(box(1.5, 0.1, 1.8), at(0, 1.9, -0.8), RED);
  s.add(box(0.5, 0.75, 0.4), at(0, 0.75, 3.55), [0.2, 0.22, 0.25]);
  s.add(new THREE.SphereGeometry(0.13, 10, 8), at(0, 2.05, -0.8), [0.35, 0.65, 0.95]);
  return s.geometry();
}

/** Schwimmring in Rot und Weiss */
function ring() {
  const s = new TriangleSoup();
  for (let i = 0; i < 8; i++) s.add(new THREE.TorusGeometry(0.34, 0.1, 8, 4, Math.PI / 4), at(0, 0, 0, Math.PI / 2, 0, (i * Math.PI) / 4), i % 2 ? [0.97, 0.96, 0.92] : [0.9, 0.28, 0.2]);
  return s.geometry();
}

/**
 * Challenge «Kind im Urnersee».
 * swim: das Kind ist im See, die Zeit läuft; carry: hängt am Adler;
 * ashore: läuft zur Familie; boat: Seerettung holt es; gone: gerade nichts zu tun.
 */
export class Rescue extends THREE.Group {
  state: 'swim' | 'carry' | 'ashore' | 'boat' | 'gone' = 'gone';
  /** Wie oft das Kind schon gerettet wurde */
  saved = 0;
  onDone: (title: string, name: string, detail: string) => void = () => {};
  note = '';
  private readonly child = new Figure(CHILD);
  private readonly parentFigure = new Figure(PARENT);
  private readonly mat = figureMaterial();
  private readonly ring = new THREE.Mesh(ring(), this.mat);
  private readonly boat = new THREE.Mesh(boat(), this.mat);
  private readonly gulls = new Gulls();
  private readonly drops: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  private readonly spots: THREE.Vector2[] = [];
  private readonly spot = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly family = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly pin = new THREE.Vector3();
  private clock = 0;
  private time = 0;
  private used = 0;
  private nextCry = 0;
  private retryFor = 0;
  private dropFor = 0;
  private boatDir = 0;
  private run = 0;

  constructor(
    private readonly world: World,
    private readonly journey: Journey,
    private readonly flight: Flight,
    private readonly walker: Walker,
    private readonly eagle: Eagle,
    private readonly sound: Sound,
  ) {
    super();
    this.child.scale.setScalar(0.78);
    this.parentFigure.scale.setScalar(1.14);
    this.add(this.child, this.parentFigure, this.ring, this.boat, this.gulls);
    const drop = new TriangleSoup().add(new THREE.IcosahedronGeometry(0.2, 0), new THREE.Matrix4(), [0.86, 0.96, 0.97]).geometry();
    for (let i = 0; i < 70; i++) {
      const mesh = new THREE.Mesh(drop, this.mat);
      mesh.visible = false;
      this.drops.push({ mesh, v: new THREE.Vector3() });
      this.add(mesh);
    }
    // Stellen im See mit genug Wasser rundherum
    const { mid } = world;
    for (let x = mid.meta.x0 + 900; x < mid.x1 - 900; x += 130)
      for (let z = mid.meta.z0 + 900; z < 900; z += 130) {
        const ok = (px: number, pz: number) => mid.cover(px, pz)[3] > 200 && Math.abs(mid.height(px, pz) - 434) < 2.5;
        let all = urnersee(x, z) && world.near.contains(x, z, 900) && ok(x, z);
        for (let i = 0; i < 12 && all; i++) all = ok(x + Math.cos(i * 0.524) * 110, z + Math.sin(i * 0.524) * 110);
        if (all) this.spots.push(new THREE.Vector2(x, z));
      }
    this.put('gone');
  }

  private lake(x: number, z: number) {
    return this.world.near.cover(x, z)[3] > 200 && Math.abs(this.world.height(x, z) - 434) < 2.5;
  }

  /** Flaches Ufer für die Familie */
  private shore(x: number, z: number, r0: number) {
    return this.journey.search(x, z, r0, 900, 0.3, (px, pz) => {
      if (this.world.height(px, pz) > 445) return false;
      let wet = false;
      for (let i = 0; i < 8 && !wet; i++) wet = this.lake(px + Math.cos(i * 0.785) * 22, pz + Math.sin(i * 0.785) * 22);
      return wet;
    });
  }

  private setGoal(p: THREE.Vector3) {
    this.goal.copy(p);
    // Familie ein paar Schritte daneben
    for (let i = 0; i < 12; i++) {
      const x = p.x + Math.cos(i * 0.524 + 0.4) * 7, z = p.z + Math.sin(i * 0.524 + 0.4) * 7;
      this.family.set(x, this.world.height(x, z), z);
      if (this.walker.standable(x, z) && Math.abs(this.family.y - p.y) < 2.5) break;
    }
  }

  /** Setzt das Kind irgendwo in den See. */
  private async place() {
    const list = [...this.spots].sort(() => Math.random() - 0.5);
    for (const p of list.slice(0, 40)) {
      this.world.near.pins = [];
      await this.world.near.load(p.x, p.y, 1000);
      const goal = this.shore(p.x, p.y, 110);
      if (!goal) continue;
      this.spot.set(p.x, this.world.height(p.x, p.y), p.y);
      this.setGoal(goal);
      return true;
    }
    return false;
  }

  /** Das Kind ist entdeckt: erst dann läuft die Zeit, und Wegweiser und Radar zeigen es */
  seen = false;
  private readonly echo = new Echo();
  private look = 0;
  /** Lage des Suchkreises: Richtung und Abstand seiner Mitte vom Kind, als Anteil am Radius */
  private readonly off = new THREE.Vector2();
  private readonly circle: Zone = { x: 0, z: 0, r: 0 };
  /** Sekunden zu hoch über dem See, und wie lange der Hinweis noch steht */
  private high = 0;
  private tip = 0;
  /** Liegt der Ort über dem See oder nahe am Ufer? */
  readonly overLake = (x: number, z: number) => this.spots.some((s) => Math.hypot(s.x - x, s.y - z) < 500);

  private discover(cam: THREE.Camera) {
    const d = this.spot.distanceTo(cam.position);
    if (d > SIGHT * Math.min(1.6, patience(this.time))) return false;
    this.v.copy(this.spot).applyMatrix4(cam.matrixWorldInverse);
    if (this.v.z > 0 || Math.abs(this.v.x) > -this.v.z * 0.8 || Math.abs(this.v.y) > -this.v.z * 0.48) return false;
    for (let k = 1; k < 16; k++) {
      this.v.lerpVectors(cam.position, this.spot, k / 16);
      if (this.world.height(this.v.x, this.v.z) > this.v.y + 1) return false;
    }
    return true;
  }

  private put(state: Rescue['state']) {
    this.state = state;
    this.time = 0;
    this.journey.cargo = state === 'carry' ? this.goal : null;
    this.flight.prey = state === 'swim' && this.seen ? this.spot : null;
    const afloat = state === 'swim';
    this.ring.visible = afloat || state === 'boat';
    this.boat.visible = state === 'boat';
    this.child.visible = state !== 'gone';
    this.parentFigure.visible = afloat || state === 'carry' || state === 'ashore';
    if (state !== 'carry') {
      if (this.child.parent !== this) this.add(this.child);
      this.child.scale.setScalar(0.78);
    }
  }

  private begin() {
    this.retryFor = 0;
    this.used = 0;
    this.nextCry = 0;
    this.won = false;
    this.off.set(Math.random() * Math.PI * 2, 0.45 + Math.random() * 0.35);
    this.high = -9;
    this.tip = 0;
    this.gulls.gather(this.spot);
    this.put('swim');
  }

  /** Setzt ein Kind in den See und startet die Zeit. Gibt seinen Ort zurück. */
  async start() {
    const found = await this.place();
    this.active = true;
    this.seen = false;
    this.echo.left = 0;
    if (found) this.begin();
    return this.spot;
  }
  stop() {
    this.active = false;
    this.retryFor = 0;
    this.put('gone');
  }
  /** Läuft die Aufgabe «Rettung»? */
  active = false;
  /** Nach dem Ende an neuer Stelle beginnen */
  onAgain = () => {};

  /** Taste H */
  act() {
    if (!this.offer[1]) return;
    if (this.retryFor > 0) this.begin();
    else this.onAgain();
  }

  get offer(): [string, string] {
    if (!this.active) return ['', ''];
    if (this.retryFor > 0) return this.journey.mode === 'ride' ? ['H', 'Nochmals versuchen'] : ['', ''];
    if (this.state === 'ashore' && this.time > 3 && this.time < 30) return ['H', 'Nochmals retten'];
    return this.state === 'gone' && !this.won ? ['H', 'Nochmals versuchen'] : ['', ''];
  }
  private won = false;
  get title() {
    return { swim: !this.seen ? 'Such das Kind auf dem Urnersee' : 'Hol das Kind im Tiefflug aus dem See', carry: 'Bring das Kind zur Familie ans Ufer', ashore: '', boat: '', gone: '' }[this.state];
  }
  get left() {
    return (this.state === 'swim' && this.seen) || this.state === 'carry' ? Math.max(0, TIME - this.used) : null;
  }
  /** Auf dem Radar: nach längerer Suche ein Suchkreis, nach dem Entdecken ein genauer Punkt */
  get zone(): Zone | null {
    if (this.state === 'swim' && !this.seen) {
      if (this.time < CIRCLE.after) return null;
      const r = THREE.MathUtils.lerp(CIRCLE.big, CIRCLE.small, Math.min(1, (this.time - CIRCLE.after) / CIRCLE.shrink)), d = r * this.off.y;
      return Object.assign(this.circle, { x: this.spot.x + Math.cos(this.off.x) * d, z: this.spot.z + Math.sin(this.off.x) * d, r });
    }
    const p = this.state === 'swim' ? this.seen && this.spot : this.state === 'carry' ? this.family : null;
    return p ? { x: p.x, z: p.z, r: 0 } : null;
  }
  get target(): { at: THREE.Vector3; text: string; call?: boolean } | null {
    if (this.state === 'swim' && !this.seen) return this.echo.left > 0 ? { at: this.echo.at, text: '«Hilfe!»', call: true } : null;
    if (this.state === 'swim') return { at: this.pin.copy(this.spot).setY(this.spot.y + 2.5), text: 'Kind' };
    return this.state === 'carry' ? { at: this.pin.copy(this.family).setY(this.family.y + 2.6), text: 'Familie' } : null;
  }

  private splash() {
    this.dropFor = 1.6;
    for (const { mesh, v } of this.drops) {
      const a = Math.random() * 6.283, r = 1.5 + Math.random() * 4;
      mesh.visible = true;
      mesh.position.copy(this.spot);
      mesh.scale.setScalar(0.5 + Math.random());
      // ein Teil der Gischt fliegt mit dem Adler mit
      const along = Math.random() * this.flight.speed * 0.9;
      v.set(Math.cos(a) * r + Math.sin(this.flight.yaw) * along, 5 + Math.random() * 7, Math.sin(a) * r - Math.cos(this.flight.yaw) * along);
    }
    this.sound.pickUp();
  }

  private callBoat() {
    // aus der Richtung mit dem längsten freien Wasserweg
    let best = -1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      let d = 0;
      while (d < 220 && this.lake(this.spot.x + Math.cos(a) * (d + 10), this.spot.z + Math.sin(a) * (d + 10))) d += 10;
      if (d > best) { best = d; this.boatDir = a; }
    }
    this.run = Math.max(60, best);
    this.put('boat');
    this.sound.horn(...this.ear(this.spot, 1800));
  }

  private viewer?: THREE.Camera;
  /** Lautstärke und Richtung eines Geräusches */
  private ear(p: THREE.Vector3, reach: number): [number, number] {
    if (!this.viewer) return [0, 0];
    const d = p.distanceTo(this.viewer.position);
    this.v.copy(p).applyMatrix4(this.viewer.matrixWorldInverse).normalize();
    return [Math.max(0, 1 - d / reach) ** 1.4 * 0.9, this.v.x * 0.8];
  }

  update(dt: number, cam: THREE.Camera) {
    this.viewer = cam;
    const { flight, journey, spot } = this;
    this.time += dt;
    this.retryFor = Math.max(0, this.retryFor - dt);
    this.note = '';
    const hero = journey.onFoot ? journey.feet : flight.pos;

    if (this.state === 'swim') {
      if (!this.seen && this.time < 9) this.note = 'Ein Kind treibt im Urnersee. Über ihm kreisen Möwen. Halte Ausschau und horch auf Hilferufe.';
      this.nextCry -= dt;
      if (this.nextCry < 0) {
        this.nextCry = 4.5 + Math.random() * 2.5;
        this.sound.cry(...this.ear(spot, HEAR * (this.seen ? 1 : patience(this.time))));
        const d = spot.distanceTo(hero);
        if (!this.seen && d < HEAR * 0.85 * patience(this.time)) this.echo.ring(hero, spot, 0.06 + (0.5 * d) / HEAR / patience(this.time), 2);
      }
    }
    this.echo.left -= dt;
    this.tip -= dt;
    if (this.state === 'swim' && !this.seen && this.tip > 0) this.note = 'Von so hoch oben siehst du das Kind nicht. Flieg tiefer über den See.';
    if (this.state === 'swim' && !this.seen && (this.look -= dt) < 0) {
      this.look = 0.2;
      // zu hoch über dem See: ab und zu daran erinnern
      if (journey.mode === 'ride' && flight.pos.y > HIGH && this.overLake(flight.pos.x, flight.pos.z)) {
        if ((this.high += 0.2) > 6) { this.high = -16; this.tip = 6; }
      } else { this.high = Math.min(this.high, 0) + 0.1; this.tip = 0; }
      if (this.discover(cam)) {
        this.seen = true;
        flight.prey = spot;
        this.sound.found();
        journey.say('Dort ist das Kind! Flieg tief übers Wasser und hol es.', 5);
      }
    }
    if ((this.state === 'swim' && this.seen) || this.state === 'carry') {
      this.used += dt;
      if (this.used >= TIME) {
        if (this.state === 'carry') {
          // Das Kind steigt sicher ins Boot um, das unter dem Adler wartet
          this.eagle.updateMatrixWorld(true);
          const near = this.spots.reduce((a, b) => (Math.hypot(a.x - flight.pos.x, a.y - flight.pos.z) < Math.hypot(b.x - flight.pos.x, b.y - flight.pos.z) ? a : b));
          spot.set(near.x, this.world.height(near.x, near.y), near.y);
        }
        journey.say('Die Zeit ist um. Die Seerettung übernimmt, dem Kind geht es gut.');
        this.callBoat();
        this.retryFor = 30;
        return;
      }
    }
    if (this.state === 'swim' && journey.mode === 'ride') {
      const flat = Math.hypot(flight.pos.x - spot.x, flight.pos.z - spot.z);
      if (flat < 11 && flight.pos.y - spot.y < 9.5) {
        this.splash();
        this.put('carry');
        // jetzt sind die Bäume am Ufer geladen: Platz nochmals prüfen
        if (!journey.landable(this.goal.x, this.goal.z, 0.35)) {
          const other = this.shore(this.goal.x, this.goal.z, 5);
          if (other) this.setGoal(other);
        }
        journey.say('Festhalten! Der Adler hat das Kind.');
      }
      if (flat < 420 && flight.pos.y - spot.y > 90) this.note = 'Flieg tiefer, dicht über das Wasser.';
    }
    if (this.state === 'carry') {
      const flat = Math.hypot(flight.pos.x - this.goal.x, flight.pos.z - this.goal.z);
      if ((journey.mode === 'land' && flat < 5) || journey.onFoot) {
        this.child.getWorldPosition(this.from);
        const seconds = Math.round(this.used);
        this.put('ashore');
        this.saved++;
        this.won = true;
        this.sound.setDown();
        this.onDone('Gerettet', 'Kind im Urnersee', `Zeit ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
      }
    }
    if (this.state === 'ashore' && this.time > 25 && hero.distanceTo(this.family) > 250) this.put('gone');
    if (this.state === 'boat' && this.time > 40) {
      this.put('gone');
    }
  }

  /** Bewegt Kind, Familie und Boot; läuft auch in der Pause leise weiter. */
  animate(dt: number) {
    this.clock += dt;
    const { child, spot, clock: t } = this;
    this.gulls.animate(dt, this.state === 'swim');
    const bob = Math.sin(t * 1.7) * 0.06;
    const face = (f: THREE.Object3D, p: THREE.Vector3) => (f.rotation.y = -Math.atan2(p.x - f.position.x, -(p.z - f.position.z)));
    const sun = (p: THREE.Vector3) => this.world.near.sunlit(p.x, p.z);

    if (this.state === 'swim') {
      child.position.set(spot.x, spot.y - 0.64 + bob, spot.z);
      face(child, this.flight.pos);
      child.setLight(sun(spot));
      child.animate(dt, { speed: 0, riding: false, airborne: false, wind: 0, wave: 1 });
      this.ring.position.set(spot.x, spot.y + 0.03 + bob, spot.z);
      this.ring.rotation.set(Math.sin(t * 1.3) * 0.08, t * 0.1, Math.cos(t * 1.5) * 0.08);
    } else if (this.state === 'carry') {
      if (child.parent !== this.eagle) this.eagle.add(child);
      const s = 0.78 / EAGLE_SCALE;
      child.scale.setScalar(s);
      // vom Wasser hinauf in die Fänge
      const up = Math.min(1, this.time / 0.35);
      child.position.copy(this.eagle.worldToLocal(this.v.set(spot.x, spot.y - 0.64, spot.z))).lerp(this.v.set(0, -0.09 - 1.62 * s, 0.02), up * (2 - up));
      child.rotation.set(0.25 + Math.sin(t * 2.1) * 0.08, 0, Math.sin(t * 1.6) * 0.07);
      child.setLight(1);
      child.animate(dt, { speed: 0, riding: false, airborne: true, wind: 0.6, wave: 0.9 });
    } else if (this.state === 'ashore') {
      // vom Adler hinunter, dann zur Familie laufen
      const down = Math.min(1, this.time / 0.7);
      const side = this.v.set(this.goal.x, 0, this.goal.z).lerp(this.family, 0.3);
      const walk = THREE.MathUtils.clamp((this.time - 0.9) / 1.6, 0, 1);
      const x = THREE.MathUtils.lerp(this.from.x, side.x, down), z = THREE.MathUtils.lerp(this.from.z, side.z, down);
      child.position.set(THREE.MathUtils.lerp(x, this.family.x, walk * 0.8), 0, THREE.MathUtils.lerp(z, this.family.z, walk * 0.8));
      const ground = this.world.height(child.position.x, child.position.z);
      const hop = walk === 1 ? Math.abs(Math.sin(t * 5)) * 0.16 : 0;
      child.position.y = THREE.MathUtils.lerp(Math.max(this.from.y, ground), ground, down) + hop;
      child.rotation.set(0, 0, 0);
      face(child, this.family);
      child.setLight(sun(child.position));
      child.animate(dt, { speed: walk > 0 && walk < 1 ? 3 : 0, riding: false, airborne: down < 1, wind: 0, wave: walk === 1 ? 1 : 0 });
    } else if (this.state === 'boat') {
      // heranfahren, Kind an Bord nehmen, wegfahren
      const T = this.time, come = 9, stay = 4;
      const ease = (k: number) => k * k * (3 - 2 * k);
      const far = this.run;
      const dist = T < come ? THREE.MathUtils.lerp(far, 2.2, ease(T / come)) : T < come + stay ? 2.2 : THREE.MathUtils.lerp(2.2, far, ease(Math.min(1, (T - come - stay) / 14)));
      const turn = ease(THREE.MathUtils.clamp((T - come - stay * 0.5) / 5, 0, 1));
      this.boat.position.set(spot.x + Math.cos(this.boatDir) * dist, spot.y + bob, spot.z + Math.sin(this.boatDir) * dist);
      this.boat.rotation.set(0.03 * Math.sin(t * 1.4), Math.atan2(Math.cos(this.boatDir), Math.sin(this.boatDir)) + turn * Math.PI, 0.04 * Math.sin(t * 1.1));
      const aboard = ease(THREE.MathUtils.clamp((T - come) / 1.2, 0, 1));
      this.boat.updateMatrixWorld();
      this.v.set(0, 0.52, 1.7).applyMatrix4(this.boat.matrixWorld);
      child.position.set(spot.x, spot.y - 0.64 + bob, spot.z).lerp(this.v, aboard);
      child.position.y += Math.sin(aboard * Math.PI) * 0.7;
      child.rotation.set(0, this.boat.rotation.y, 0);
      child.setLight(1);
      child.animate(dt, { speed: 0, riding: false, airborne: false, wind: 0.2, wave: aboard < 1 ? 1 : T > come + stay ? 0.8 : 0 });
      this.ring.visible = aboard === 0;
      this.ring.position.set(spot.x, spot.y + 0.03 + bob, spot.z);
      if (T > come + stay + 14) this.boat.visible = child.visible = false;
    }
    if (this.parentFigure.visible) {
      this.parentFigure.position.copy(this.family);
      face(this.parentFigure, this.state === 'ashore' ? child.position : this.state === 'carry' ? this.flight.pos : spot);
      this.parentFigure.setLight(sun(this.family));
      this.parentFigure.animate(dt, { speed: 0, riding: false, airborne: false, wind: 0, wave: this.state === 'ashore' && this.time > 2.6 ? 0 : 1 });
    }
    if (this.dropFor > 0) {
      this.dropFor -= dt;
      for (const { mesh, v } of this.drops) {
        v.y -= 14 * dt;
        mesh.position.addScaledVector(v, dt);
        mesh.visible = this.dropFor > 0 && mesh.position.y > spot.y - 0.2;
      }
    }
  }
}
