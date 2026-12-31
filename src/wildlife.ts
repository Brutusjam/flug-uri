import * as THREE from 'three';
import { Animal, type Kind } from './animal';
import { figureMaterial } from './figure';
import type { Flight } from './flight';
import type { Journey } from './journey';
import { random } from './mesh';
import type { Sound } from './sound';
import type { Walker } from './walk';
import type { World } from './world';

export const NAMES: Record<Kind, [string, string]> = {
  steinbock: ['Steinbock', 'Steinböcke'],
  gaemse: ['Gämse', 'Gämsen'],
  murmeltier: ['Murmeltier', 'Murmeltiere'],
};

interface Rule { count: number; size: number; low: number; high: number; flat: number; rock: number; ear: number }
/** Anzahl Gruppen, Tiere je Gruppe, Höhenlage, Hangneigung, Fels in der Nähe, Hörweite im Verhältnis */
const RULES: Record<Kind, Rule> = {
  steinbock: { count: 9, size: 5, low: 1750, high: 2700, flat: 0.75, rock: 1.25, ear: 1 },
  gaemse: { count: 10, size: 5, low: 1250, high: 2250, flat: 0.75, rock: 1.05, ear: 1.1 },
  murmeltier: { count: 11, size: 4, low: 1400, high: 2300, flat: 0.45, rock: 0, ear: 0.75 },
};
/** So weit reicht die Aufmerksamkeit der Tiere in Metern */
const HEARD = { still: 9, sneak: 17, walk: 44, run: 95 };
/** Näher darf der Adler nicht kommen */
const EAGLE = 120;
const SHOW = 1100;

interface Beast { a: Animal; x: number; z: number; tx: number; tz: number; yaw: number; wait: number; hole: THREE.Vector2; hidden: number }
interface Herd {
  kind: Kind;
  at: THREE.Vector3;
  home: THREE.Vector3;
  beasts: Beast[];
  group: THREE.Group;
  /** 0 ruhig, 1 flüchtet */
  alarm: number;
  fleeing: number;
  whistled: boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Steinböcke, Gämsen und Murmeltiere: äsen, horchen auf, flüchten. */
export class Wildlife extends THREE.Group {
  readonly herds: Herd[] = [];
  /** Nächste Gruppe in Sichtweite */
  near: Herd | null = null;
  distance = Infinity;
  private readonly mound = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 6), figureMaterial());
  private fled = 0;
  private fledWhy = '';

  constructor(
    private readonly world: World,
    private readonly journey: Journey,
    private readonly flight: Flight,
    private readonly walker: Walker,
    private readonly sound: Sound,
  ) {
    super();
    this.mound.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.mound.geometry.attributes.position.count * 3).map((_, i) => [0.5, 0.39, 0.26][i % 3]), 3));
    this.settle();
  }

  private ok(kind: Kind, x: number, z: number) {
    const r = RULES[kind], { world, walker } = this;
    if (!world.near.contains(x, z, 900) || world.near.cover(x, z)[0] > 60) return false;
    const y = world.height(x, z);
    return y > r.low && y < r.high && walker.slope(x, z) < r.flat && !walker.water(x, z);
  }

  /** Verteilt die Gruppen im Gebiet, jede mit einem Landeplatz, von dem man hingehen kann. */
  private settle() {
    const rnd = random(1291);
    const { near } = this.world;
    for (const kind of ['steinbock', 'gaemse', 'murmeltier'] as Kind[]) {
      const rule = RULES[kind];
      let left = rule.count;
      for (let t = 0; t < 14000 && left; t++) {
        const x = near.meta.x0 + 900 + rnd() * (near.x1 - near.meta.x0 - 1800), z = near.meta.z0 + 900 + rnd() * (near.z1 - near.meta.z0 - 1800);
        if (!this.ok(kind, x, z)) continue;
        let good = 0, rock = 0;
        for (let i = 0; i < 12; i++) {
          const c = Math.cos(i * 0.524), s = Math.sin(i * 0.524);
          if (this.ok(kind, x + c * 14, z + s * 14)) good++;
          rock = Math.max(rock, this.walker.slope(x + c * 45, z + s * 45), this.walker.slope(x + c * 80, z + s * 80));
        }
        if (good < 9 || rock < rule.rock) continue;
        if (this.herds.some((h) => Math.hypot(h.at.x - x, h.at.z - z) < (h.kind === kind ? 1500 : 650))) continue;
        const spot = this.journey.search(x, z, 150, 330, 0.55, (px, pz) => this.journey.walkable(px, pz, new THREE.Vector3(x, 0, z)));
        if (!spot) continue;
        this.found(kind, x, z, rnd);
        left--;
      }
    }
  }

  private found(kind: Kind, x: number, z: number, rnd: () => number) {
    const rule = RULES[kind];
    const group = new THREE.Group();
    group.visible = false;
    this.add(group);
    const at = new THREE.Vector3(x, this.world.height(x, z), z);
    const herd: Herd = { kind, at, home: at.clone(), beasts: [], group, alarm: 0, fleeing: 0, whistled: false };
    const n = rule.size + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = new Animal(kind, i % 2 === 0);
      const [bx, bz] = this.around(herd, 12, rnd);
      const hole = new THREE.Vector2(bx, bz);
      herd.beasts.push({ a, x: bx, z: bz, tx: bx, tz: bz, yaw: rnd() * 6.28, wait: rnd() * 8, hole, hidden: 0 });
      group.add(a);
      if (kind === 'murmeltier') {
        const m = this.mound.clone();
        const mz = bz + 0.45, H = (px: number, pz: number) => this.world.height(px, pz);
        m.position.set(bx, H(bx, mz) - 0.04, mz);
        // liegt am Hang an
        m.quaternion.setFromUnitVectors(m.up, new THREE.Vector3(H(bx - 0.5, mz) - H(bx + 0.5, mz), 1, H(bx, mz - 0.5) - H(bx, mz + 0.5)).normalize());
        m.scale.set(0.95, 0.28, 0.8);
        group.add(m);
      }
    }
    this.herds.push(herd);
  }

  private around(h: Herd, r: number, rnd = Math.random): [number, number] {
    for (let i = 0; i < 20; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r;
      const x = h.at.x + Math.cos(a) * d, z = h.at.z + Math.sin(a) * d;
      if (this.ok(h.kind, x, z)) return [x, z];
    }
    return [h.at.x, h.at.z];
  }

  private scare(h: Herd, from: THREE.Vector3, why: string) {
    const d = this.distance;
    h.alarm = 1;
    this.fled = d < 400 ? 6 : 0;
    this.fledWhy = why;
    if (h.kind === 'murmeltier') {
      h.fleeing = 22;
      for (const b of h.beasts) { b.tx = b.hole.x; b.tz = b.hole.y; }
      return;
    }
    h.fleeing = 14;
    // weg von der Gefahr an einen Ort, der noch passt und nicht zu weit vom Zuhause liegt
    const away = Math.atan2(h.at.z - from.z, h.at.x - from.x);
    let best = -Infinity, bx = h.at.x, bz = h.at.z;
    for (let i = 0; i < 80; i++) {
      const a = away + (Math.random() - 0.5) * 2.6, r = 90 + Math.random() * 110;
      const x = h.at.x + Math.cos(a) * r, z = h.at.z + Math.sin(a) * r;
      if (!this.ok(h.kind, x, z)) continue;
      const score = Math.hypot(x - from.x, z - from.z) - Math.hypot(x - h.home.x, z - h.home.z) * 0.35;
      if (score > best) { best = score; bx = x; bz = z; }
    }
    if (best === -Infinity) { bx = h.at.x + Math.cos(away) * 100; bz = h.at.z + Math.sin(away) * 100; }
    h.at.set(bx, this.world.height(bx, bz), bz);
    for (const b of h.beasts) [b.tx, b.tz] = this.around(h, 11);
  }

  /** Bild vom Zustand der nächsten Gruppe für die Anzeige */
  get title() {
    const h = this.near;
    if (!h || !this.journey.onFoot || this.distance > 130) return '';
    return h.fleeing > 0 ? `${NAMES[h.kind][1]}: weg` : NAMES[h.kind][1];
  }
  get mood(): number | null {
    return this.title && this.near ? this.near.alarm : null;
  }
  get note() {
    if (this.fled > 0) return this.fledWhy;
    const h = this.near;
    if (!h) return '';
    if (this.journey.onFoot) return this.distance < 130 && h.alarm > 0.45 && !h.fleeing ? 'Sie horchen auf. Bleib stehen oder schleiche.' : '';
    if (this.journey.mode === 'ride' && this.distance < 330 && h.fleeing <= 0) return 'Lande mit Abstand, sonst flüchten die Tiere vor dem Adler.';
    return '';
  }
  get target(): { at: THREE.Vector3; text: string } | null {
    const h = this.near;
    if (!h || (this.journey.onFoot && this.distance < 55)) return null;
    return { at: this.pin.copy(h.at).setY(h.at.y + 3), text: this.distance < 700 ? NAMES[h.kind][1] : 'Tiere' };
  }
  private readonly pin = new THREE.Vector3();

  update(dt: number) {
    const { journey, flight, walker } = this;
    this.fled = Math.max(0, this.fled - dt);
    const hero = journey.onFoot ? journey.feet : flight.pos;
    this.near = null;
    this.distance = Infinity;
    for (const h of this.herds) {
      const d = h.at.distanceTo(hero);
      if (d < SHOW && d < this.distance) { this.near = h; this.distance = d; }
    }
    // Beim Beobachten kreist der Adler von selbst höher
    journey.high = !!this.near && this.distance < 420;
    for (const h of this.herds) {
      const d = h.at.distanceTo(hero);
      h.group.visible = d < SHOW;
      if (d > SHOW) { h.alarm = 0; h.fleeing = 0; continue; }
      const ear = RULES[h.kind].ear;
      let rise = 0, why = '';
      // hoch kreisend stört er nicht, im Tiefflug, beim Landen und Abholen schon
      const bird = journey.onFoot && journey.bird === 'circle' ? Infinity : flight.pos.distanceTo(h.at);
      if (bird < EAGLE) { rise = 0.5 + (1 - bird / EAGLE) * 1.5; why = 'Der Adler hat die Tiere erschreckt. Warte, bis sie sich beruhigen.'; }
      if (journey.onFoot) {
        const near = Math.min(...h.beasts.map((b) => Math.hypot(b.x - hero.x, b.z - hero.z)));
        const quiet = walker.speed < 0.15 ? HEARD.still : walker.speed < 1.9 ? HEARD.sneak : walker.speed < 4.6 ? HEARD.walk : HEARD.run;
        const R = (walker.grounded ? quiet : HEARD.run) * ear;
        if (near < R) {
          const k = 0.16 + (1 - near / R) * 0.75;
          if (k > rise) { rise = k; why = near < 9 ? 'Zu nah, die Tiere sind geflüchtet.' : quiet === HEARD.run ? 'Du bist gerannt, die Tiere sind geflüchtet.' : 'Die Tiere haben dich gehört. Mit C schleichst du leise.'; }
        }
      }
      if (h.fleeing > 0) {
        h.fleeing -= dt;
        // Murmeltiere bleiben im Bau, solange jemand laut in der Nähe ist
        if (h.kind === 'murmeltier' && rise > 0) h.fleeing = Math.max(h.fleeing, 6);
        if (h.fleeing <= 0) { h.alarm = 0.3; h.whistled = false; }
      } else {
        h.alarm = Math.max(0, Math.min(1, h.alarm + (rise ? rise : -0.13) * dt));
        if (h.kind === 'murmeltier' && h.alarm > 0.5 && !h.whistled) {
          h.whistled = true;
          // ein langer Pfiff vor dem Adler, eine Reihe kurzer vor Feinden am Boden
          this.sound.marmot(bird < EAGLE, Math.max(0, 1 - d / 260) * 0.7);
        }
        if (h.alarm < 0.2) h.whistled = false;
        if (h.alarm >= 1) this.scare(h, bird < EAGLE && why.startsWith('Der') ? flight.pos : hero, why);
      }
      this.move(h, dt, hero);
    }
  }

  private move(h: Herd, dt: number, hero: THREE.Vector3) {
    const small = h.kind === 'murmeltier';
    const { world } = this;
    for (const b of h.beasts) {
      const run = h.fleeing > 0;
      const dx = b.tx - b.x, dz = b.tz - b.z, d = Math.hypot(dx, dz);
      const alert = h.alarm > 0.45 && !run;
      let speed = 0;
      if (run) speed = d > 0.3 ? (small ? 4.5 : 9.5) : 0;
      else if (!alert) {
        if (d > 0.3) speed = small ? 0.5 : 0.65;
        else if ((b.wait -= dt) < 0) {
          b.wait = 4 + Math.random() * 11;
          if (Math.random() < 0.7) {
            const [x, z] = this.around(h, small ? 8 : 12);
            b.tx = x; b.tz = z;
          }
        }
      }
      if (speed) {
        const off = wrap(Math.atan2(dx, -dz) - b.yaw);
        b.yaw += off * (1 - Math.exp(-dt * (run ? 7 : 2.5)));
        const step = Math.min(d, speed * dt * Math.max(0.15, Math.cos(off)));
        b.x += (dx / (d || 1)) * step;
        b.z += (dz / (d || 1)) * step;
      }
      // Murmeltier schlüpft in den Bau
      b.hidden += ((small && run && d < 0.5 ? 1 : 0) - b.hidden) * (1 - Math.exp(-dt * 5));
      const { a } = b;
      a.visible = b.hidden < 0.93;
      const y = world.height(b.x, b.z);
      a.position.set(b.x, y - b.hidden * 0.6, b.z);
      const fx = Math.sin(b.yaw), fz = -Math.cos(b.yaw), L = small ? 0.25 : 0.45;
      const slope = Math.atan2(world.height(b.x + fx * L, b.z + fz * L) - world.height(b.x - fx * L, b.z - fz * L), 2 * L);
      a.rotation.set(slope * 0.85, -b.yaw, 0);
      a.speed = speed;
      const facing = wrap(Math.atan2(hero.x - b.x, -(hero.z - b.z)) - b.yaw);
      a.look = alert ? -Math.max(-1.3, Math.min(1.3, facing)) : 0;
      // zwischendurch hebt auch ein ruhiges Tier den Kopf
      a.head = alert || run || speed > 0 || b.wait < 1.8 ? 1 : 0;
      a.upright = small && (alert || (!run && !speed && b.wait < 2.5)) ? 1 : 0;
      a.setLight(world.near.sunlit(b.x, b.z) > 0.5);
      if (h.group.visible) a.animate(dt);
    }
  }
}
