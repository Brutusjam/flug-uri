import * as THREE from 'three';
import { EAGLE_SCALE, RIDER, SEAT, STAND } from './eagle';
import type { Controls, Flight } from './flight';
import type { Houses } from './houses';
import type { Sound } from './sound';
import type { Trees } from './trees';
import type { Walker } from './walk';
import type { World } from './world';

/** Bis zu dieser Höhe über Boden kann man landen */
const LOW = 150;
/** Grösste Steigung eines Landeplatzes */
const FLAT = 0.55;
const EDGE = 700;
/** So nah muss man zum Aufsteigen beim Adler sein */
const REACH = 4.2;

/**
 * Wo die Figur und der Adler gerade sind:
 * ride reiten, land anfliegen, off absteigen, foot zu Fuss, on aufsteigen.
 * Zu Fuss ist der Adler: rest noch am Boden, circle am Himmel, come im Anflug, wait bereit.
 */
export class Journey {
  mode: 'ride' | 'land' | 'off' | 'foot' | 'on' = 'ride';
  bird: 'rest' | 'circle' | 'come' | 'wait' = 'circle';
  /** 0 fliegt, 1 steht mit gefalteten Flügeln */
  perch = 0;
  /** Standort der Figur, beim Reiten unter dem Adler */
  readonly feet = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  /** Empfindlichkeit der Maus, mit Zoom feiner */
  lookGain = 1;
  private landing: THREE.Vector3 | null = null;
  private time = 0;
  private angle = 0;
  private lookAt = 0;
  private launch = 0;
  private leash = 60;
  private message = '';
  private messageFor = 0;
  /** Der Adler kreist hoch oben, um Tiere nicht zu stören */
  high = false;
  /** Getragenes Kind: Landen geht nur am Ziel */
  cargo: THREE.Vector3 | null = null;
  /** Bevorzugter Landeplatz beim Ziel einer Aufgabe */
  pad: THREE.Vector3 | null = null;

  constructor(
    private readonly world: World,
    private readonly flight: Flight,
    private readonly walker: Walker,
    private readonly houses: Houses,
    private readonly trees: Trees,
    private readonly sound: Sound,
  ) {
    this.feet.copy(flight.pos);
  }

  get onFoot() { return this.mode === 'foot' || this.mode === 'off' || this.mode === 'on'; }
  get riding() { return this.mode === 'ride' || this.mode === 'land'; }
  get airborne() { return this.mode === 'off' || this.mode === 'on' || (this.mode === 'foot' && !this.walker.grounded); }

  /** Hinweis am oberen Rand */
  get note() {
    if (this.messageFor > 0) return this.message;
    if (this.mode !== 'foot') return '';
    return { '': '', steil: 'Hier ist es zu steil.', wasser: 'Hier ist das Wasser zu tief.', rand: 'Hier endet das Gebiet.' }[this.walker.blocked];
  }
  /** Taste und Text der möglichen Aktion */
  get offer(): [string, string] {
    if (this.mode === 'ride') return this.landing ? ['E', this.cargo ? 'Kind absetzen' : 'Landen'] : ['', ''];
    if (this.mode !== 'foot') return ['', ''];
    const d = Math.hypot(this.flight.pos.x - this.feet.x, this.flight.pos.z - this.feet.z);
    if (this.bird === 'wait') return d < REACH ? ['E', 'Aufsteigen'] : ['E', `Näher rufen, der Adler wartet ${Math.round(d)} m entfernt`];
    if (this.bird === 'come') return ['', 'Der Adler kommt'];
    return d < REACH && this.bird === 'rest' ? ['E', 'Aufsteigen'] : ['E', 'Adler rufen'];
  }

  say(text: string, seconds = 2.6) {
    this.message = text;
    this.messageFor = seconds;
  }

  reset() {
    this.flight.reset();
    this.mode = 'ride';
    this.bird = 'circle';
    this.perch = this.messageFor = 0;
    this.landing = this.cargo = this.pad = null;
    this.walker.speed = 0;
    this.feet.copy(this.flight.pos);
  }

  /** Setzt den Adler mit freier Sicht `far` Meter vor ein Ziel, `up` Meter höher, Blick zum Ziel. `side`: möglichst von dieser Seite her. */
  approach(to: THREE.Vector3, far: number, up: number, side?: THREE.Vector3) {
    this.reset();
    const { world, flight } = this;
    let best = -Infinity;
    const turn = Math.random() * 6.28, from = side ? Math.atan2(to.x - side.x, -(to.z - side.z)) : 0;
    for (let i = 0; i < 24; i++) {
      const a = turn + (i / 24) * Math.PI * 2, x = to.x - Math.sin(a) * far, z = to.z + Math.cos(a) * far;
      if (!world.near.contains(x, z, EDGE + 150)) continue;
      const y = Math.min(3900, Math.max(to.y + up, world.height(x, z) + 160));
      let free = 160;
      for (let k = 0; k < 24; k++) {
        const f = k / 26;
        free = Math.min(free, y + (to.y + 30 - y) * f - world.height(x + (to.x - x) * f, z + (to.z - z) * f));
      }
      // lieber nicht viel zu hoch beginnen
      const score = free - Math.max(0, y - to.y - up) * 0.3 + (side ? Math.cos(a - from) * 90 : 0);
      if (score > best) { best = score; flight.pos.set(x, y, z); flight.yaw = a; }
    }
    this.feet.copy(flight.pos);
  }

  /**
   * Beginn einer Suche: irgendwo zwischen `near` und `far` Metern vom Ziel, mit freiem Flugweg
   * und Blick in eine andere Richtung. `above`: Mindesthöhe über Meer, `ok`: Wahl des Orts.
   */
  depart(to: THREE.Vector3, near: number, far: number, above = 0, ok = (_x: number, _z: number) => true) {
    this.reset();
    const { world, flight } = this;
    let best = -Infinity;
    for (let t = 0, tried = 0; t < 1500 && tried < 60; t++) {
      const way = Math.random() * 6.283, d = near + Math.random() * (far - near), x = to.x + Math.cos(way) * d, z = to.z + Math.sin(way) * d;
      if (!world.near.contains(x, z, EDGE + 300) || !ok(x, z)) continue;
      tried++;
      const y = Math.min(3700, Math.max(above, world.height(x, z) + 280));
      // verdeckt ein Berg das Ziel, umso besser
      let hidden = false;
      for (let k = 1; k < 20 && !hidden; k++) hidden = world.height(x + ((to.x - x) * k) / 20, z + ((to.z - z) * k) / 20) > y + ((to.y - y) * k) / 20 + 20;
      const straight = Math.atan2(to.x - x, -(to.z - z));
      for (let i = 0; i < 8; i++) {
        const a = straight + 1 + Math.random() * (Math.PI * 2 - 2);
        let free = 260;
        for (let s = 100; s <= 1700; s += 100) {
          const px = x + Math.sin(a) * s, pz = z - Math.cos(a) * s;
          free = Math.min(free, world.near.contains(px, pz, EDGE) ? y - world.height(px, pz) : -200);
        }
        const score = free + (hidden ? 90 : 0) - Math.max(0, y - world.height(x, z) - 900) * 0.2;
        if (score > best) { best = score; flight.pos.set(x, y, z); flight.yaw = a; }
      }
    }
    if (best === -Infinity) return this.approach(to, near, 400);
    this.feet.copy(flight.pos);
  }

  jump() {
    if (this.mode === 'foot') this.walker.jump();
  }

  /** Taste E */
  act() {
    const { flight } = this;
    if (this.mode === 'ride') {
      const high = flight.pos.y - this.world.height(flight.pos.x, flight.pos.z);
      const spot = this.ahead();
      if (!spot && this.cargo) return this.say('Bring das Kind zur Familie am Ufer.');
      if (!spot) return this.say(high > LOW ? 'Flieg tiefer, um zu landen.' : 'Hier ist kein flacher Platz zum Landen.');
      this.spot.copy(spot);
      flight.forward(this.vel).multiplyScalar(flight.speed);
      this.time = 0;
      this.mode = 'land';
    } else if (this.mode === 'foot') {
      const near = Math.hypot(flight.pos.x - this.feet.x, flight.pos.z - this.feet.z) < REACH;
      if ((this.bird === 'wait' || this.bird === 'rest') && near) this.mount();
      else if (this.bird === 'wait') this.come(null);
      else if (this.bird === 'circle' || this.bird === 'rest') this.call();
    }
  }

  // ---------- Landeplätze

  /** Flach, trocken, frei von Wald, Bäumen und Häusern */
  landable(x: number, z: number, flat = FLAT) {
    const { world, walker } = this;
    if (!world.near.contains(x, z, EDGE + 10) || walker.water(x, z) || walker.slope(x, z) > flat || world.near.cover(x, z)[0] > 110) return false;
    if (this.houses.top(x, z, 7) > -Infinity) return false;
    const y = world.height(x, z);
    for (let i = 0; i < 8; i++) {
      const px = x + Math.cos(i * 0.785) * 3.2, pz = z + Math.sin(i * 0.785) * 3.2;
      if (walker.water(px, pz) || Math.abs(world.height(px, pz) - y) > 3.2 * flat * 1.25) return false;
    }
    this.tmp.set(x, y, z);
    this.trees.pushOut(this.tmp, 2.6);
    return this.tmp.x === x && this.tmp.z === z;
  }

  /** Schiebt einen Punkt aus Bäumen und Häusern heraus */
  clear(p: THREE.Vector3, r: number) {
    this.trees.pushOut(p, r);
    this.houses.pushOut(p, r);
  }

  /** Nächster Platz rund um einen Punkt, der `ok` erfüllt */
  search(x: number, z: number, r0: number, r1: number, flat: number, ok: (x: number, z: number) => boolean) {
    for (let r = r0; r <= r1; r += Math.max(3, r * 0.12)) {
      const n = r === 0 ? 1 : Math.min(28, Math.max(8, Math.round(r * 0.9)));
      for (let i = 0; i < n; i++) {
        const a = ((i + (r % 2) * 0.5) / n) * Math.PI * 2;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.landable(px, pz, flat) && ok(px, pz)) return new THREE.Vector3(px, this.world.height(px, pz), pz);
      }
    }
    return null;
  }

  private ahead() {
    const { pos, yaw, speed } = this.flight;
    if (this.cargo) return Math.hypot(this.cargo.x - pos.x, this.cargo.z - pos.z) < 280 && pos.y - this.cargo.y < 200 ? this.cargo : null;
    const { pad } = this;
    if (pad && Math.hypot(pad.x - pos.x, pad.z - pos.z) < 260 && pos.y - pad.y < 200) return pad.setY(this.world.height(pad.x, pad.z));
    if (pos.y - this.world.height(pos.x, pos.z) > LOW) return null;
    const d = Math.min(70, speed * 0.8);
    return this.search(pos.x + Math.sin(yaw) * d, pos.z - Math.cos(yaw) * d, 0, 170, FLAT, (x, z) => {
      const y = this.world.height(x, z);
      return y < pos.y + 5 && pos.y - y < LOW * 1.5;
    });
  }

  /** Kann die Figur in gerader Linie dorthin gehen? */
  walkable(x: number, z: number, a = this.feet) {
    const d = Math.hypot(x - a.x, z - a.z);
    const n = Math.ceil(d / 1.5);
    let last = this.world.height(a.x, a.z);
    for (let i = 1; i <= n; i++) {
      const px = a.x + ((x - a.x) * i) / n, pz = a.z + ((z - a.z) * i) / n;
      const h = this.world.height(px, pz);
      if (this.walker.water(px, pz) || h - last > (d / n) * 1.05 || last - h > (d / n) * 1.4) return false;
      last = h;
    }
    return true;
  }

  private call() {
    const { x, z } = this.feet;
    const walk = (px: number, pz: number) => this.walkable(px, pz);
    const spot = this.search(x, z, 3.2, 400, FLAT, walk) ?? this.search(x, z, 3.2, 90, 1, walk);
    this.come(spot);
  }

  /** Kommt man zu Fuss nicht zum Adler, holt er die Figur dort ab, wo sie steht. */
  private come(at: THREE.Vector3 | null) {
    const { x, z } = this.feet;
    let spot = at;
    for (let i = 0; i < 16 && !spot; i++) {
      const px = x + Math.cos(i * 0.4) * 2.8, pz = z + Math.sin(i * 0.4) * 2.8;
      if (!this.walker.water(px, pz) && this.houses.top(px, pz, 2) === -Infinity) spot = new THREE.Vector3(px, this.world.height(px, pz), pz);
    }
    if (!spot) return this.say('Der Adler findet hier keinen Landeplatz. Geh ein Stück weiter.');
    this.sound.whistle();
    this.spot.copy(spot);
    const d = Math.hypot(spot.x - x, spot.z - z);
    this.leash = Math.max(60, d * 1.5);
    if (d > 25) this.say('Der Adler landet beim nächsten flachen Platz.');
    this.bird = 'come';
    this.time = 0;
  }

  // ---------- Auf- und Absteigen

  /** Sitzplatz des stehenden Adlers auf Fusshöhe der Figur */
  private seat(out: THREE.Vector3) {
    const { pos, yaw } = this.flight, ahead = -SEAT.z * EAGLE_SCALE;
    return out.set(pos.x + Math.sin(yaw) * ahead, pos.y + RIDER, pos.z - Math.cos(yaw) * ahead);
  }

  private dismount() {
    const { yaw, pos } = this.flight;
    this.seat(this.from);
    // auf der Seite absteigen, die besser begehbar ist
    let best = Infinity;
    for (const k of [1, -1]) {
      const x = pos.x + Math.cos(yaw) * 1.6 * k, z = pos.z + Math.sin(yaw) * 1.6 * k;
      const cost = (this.walker.standable(x, z) ? 0 : 100) + Math.abs(this.world.height(x, z) - this.spot.y);
      if (cost < best) { best = cost; this.to.set(x, this.world.height(x, z), z); }
    }
    this.walker.place(this.to.x, this.to.z, yaw);
    this.feet.copy(this.from);
    this.mode = 'off';
    this.bird = 'rest';
    this.time = 0;
  }

  private mount() {
    this.from.copy(this.feet);
    this.mode = 'on';
    this.time = 0;
    this.walker.speed = 0;
    // zum Abheben in die Richtung drehen, in der das Gelände am wenigsten ansteigt
    let best = Infinity;
    const { pos, yaw } = this.flight;
    for (let i = 0; i < 16; i++) {
      const off = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8;
      const h = Math.max(...[30, 70, 130].map((d) => (this.world.height(pos.x + Math.sin(yaw + off) * d, pos.z - Math.cos(yaw + off) * d) - pos.y) / d));
      const cost = Math.max(0, h) + Math.abs(off) * 0.05;
      if (cost < best) { best = cost; this.launch = yaw + off; }
    }
  }

  // ---------- Bewegung

  /** Steuert den Adler von selbst zu einem Punkt. */
  private steer(dt: number, target: THREE.Vector3, cap: number, settle: boolean) {
    const { flight, world, vel } = this;
    const { pos } = flight;
    const dx = target.x - pos.x, dz = target.z - pos.z;
    const h = Math.hypot(dx, dz);
    const aimY = target.y + (settle ? Math.max(0, Math.min(50, (h - 5) * 0.3)) : 0);
    const v = Math.min(cap, 0.75 * h + 0.3);
    let vy = Math.max(-cap * 0.7, Math.min(cap * 0.6, (aimY - pos.y) * 1.1));
    for (const t of [0, 0.7, 1.5]) {
      const x = pos.x + vel.x * t, z = pos.z + vel.z * t;
      const near = settle && Math.hypot(target.x - x, target.z - z) < 14;
      const g = Math.max(world.height(x, z) + (near ? 0 : world.near.cover(x, z)[0] > 110 ? 28 : 7), near ? -Infinity : this.houses.top(x, z, 5) + 5);
      if (pos.y < g) vy = Math.max(vy, (g - pos.y) * 1.6);
    }
    const e = 1 - Math.exp(-dt * 2.4);
    vel.x += ((h > 0.01 ? (dx / h) * v : 0) - vel.x) * e;
    vel.z += ((h > 0.01 ? (dz / h) * v : 0) - vel.z) * e;
    vel.y += (vy - vel.y) * e;
    pos.addScaledVector(vel, dt);
    pos.y = Math.max(pos.y, world.height(pos.x, pos.z) + STAND);
    const s = Math.hypot(vel.x, vel.z);
    flight.speed = vel.length();
    let turn = 0;
    if (s > 1.5) {
      const off = Math.atan2(vel.x, -vel.z) - flight.yaw;
      turn = Math.max(-2.6, Math.min(2.6, Math.atan2(Math.sin(off), Math.cos(off)) * 3));
      flight.yaw += turn * dt;
    }
    flight.bank += (turn * 0.32 * Math.min(1, s / 12) - flight.bank) * e;
    const want = s > 6 ? Math.atan2(vel.y, s) * 0.8 : 0.12;
    flight.pitch += (want - flight.pitch) * e;
    flight.diving *= 1 - e;
    // bremst mit kräftigen Schlägen, segelt sonst
    const beat = (settle && h < 30) || vel.y > 2 ? 1 : 0;
    flight.flapping += (beat - flight.flapping) * e;
    return settle && h < 0.6 && pos.y < target.y + 0.5;
  }

  private touchDown() {
    const { flight } = this;
    flight.pos.copy(this.spot);
    flight.bank = flight.flapping = flight.speed = 0;
    this.vel.set(0, 0, 0);
  }

  update(dt: number, c: Controls) {
    const { flight, walker } = this;
    this.messageFor -= dt;
    this.time += dt;
    const drag = c.takeDrag();
    const down = this.mode === 'off' || this.mode === 'on' || (this.mode === 'foot' && (this.bird === 'rest' || this.bird === 'wait'));
    this.perch = Math.max(0, Math.min(1, this.perch + (down && this.mode !== 'on' ? dt / 0.6 : -dt / 0.5)));

    if (this.mode === 'ride') {
      flight.update(dt, c);
      this.feet.copy(flight.pos);
      if ((this.lookAt -= dt) < 0) {
        this.lookAt = 0.25;
        this.landing = flight.rise < 1 ? null : this.ahead();
      }
      return;
    }
    if (this.mode === 'land') {
      this.tmp.copy(this.spot).y += STAND;
      const target = this.tmp.clone();
      // nach langer Suche sicher aufsetzen, auch wenn der Anflug nicht sauber endet
      if (this.steer(dt, target, 60, true) || this.time > 14) {
        this.spot.copy(target);
        this.touchDown();
        this.dismount();
      }
      this.feet.copy(flight.pos);
      return;
    }
    if (this.mode === 'off') {
      flight.pitch *= 1 - Math.min(1, dt * 6);
      const t = Math.max(0, Math.min(1, (this.time - 0.45) / 0.55));
      this.feet.lerpVectors(this.from, this.to, t).y += Math.sin(t * Math.PI) * 0.7;
      if (t === 1) {
        this.mode = 'foot';
        this.time = 0;
      }
      return;
    }
    if (this.mode === 'on') {
      const t = Math.min(1, this.time / 0.55);
      this.seat(this.to);
      this.feet.lerpVectors(this.from, this.to, t).y += Math.sin(t * Math.PI) * 0.8;
      const off = Math.atan2(Math.sin(flight.yaw - walker.yaw), Math.cos(flight.yaw - walker.yaw));
      walker.yaw += off * Math.min(1, dt * 9);
      const turn = Math.atan2(Math.sin(this.launch - flight.yaw), Math.cos(this.launch - flight.yaw));
      flight.yaw += Math.max(-3 * dt, Math.min(3 * dt, turn));
      if (t === 1 && Math.abs(turn) < 0.02) {
        this.mode = 'ride';
        this.landing = null;
        flight.speed = 14;
        flight.pitch = 0.35;
        flight.rise = 0;
        flight.flapping = 1;
        flight.diving = flight.bank = 0;
      }
      return;
    }

    // ---------- zu Fuss
    walker.look(...drag, this.lookGain);
    walker.update(dt, { walk: c.walk, run: c.dive });
    this.feet.copy(walker.pos);
    const away = Math.hypot(flight.pos.x - this.feet.x, flight.pos.z - this.feet.z);
    if (this.bird === 'rest') {
      flight.flapping = 0;
      if (this.time > 2.2) this.bird = 'circle';
    } else if (this.bird === 'wait') {
      flight.pitch *= 1 - Math.min(1, dt * 6);
      if (away > this.leash) this.bird = 'circle';
    } else if (this.bird === 'come') {
      const target = this.tmp.copy(this.spot).setY(this.spot.y + STAND).clone();
      if (this.steer(dt, target, 45, true) || this.time > 20) {
        this.spot.copy(target);
        this.touchDown();
        this.bird = 'wait';
      }
    } else {
      this.angle += dt * 0.42;
      const wide = this.high ? 95 : 46;
      const x = this.feet.x + Math.cos(this.angle) * wide, z = this.feet.z + Math.sin(this.angle) * wide;
      this.steer(dt, new THREE.Vector3(x, Math.max(this.feet.y + (this.high ? 170 : 34), this.world.height(x, z) + (this.high ? 145 : 24)), z), this.high ? 42 : 24, false);
    }
  }
}
