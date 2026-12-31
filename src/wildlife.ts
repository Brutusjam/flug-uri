import * as THREE from 'three';
import { Animal, type Kind } from './animal';
import { figureMaterial } from './figure';
import type { Flight } from './flight';
import type { Journey } from './journey';
import { random } from './mesh';
import type { Zone } from './radar';
import type { Sound } from './sound';
import { Echo, patience, Tracks } from './trace';
import type { Walker } from './walk';
import type { World } from './world';

export const NAMES: Record<Kind, [string, string]> = {
  steinbock: ['Steinbock', 'Steinböcke'],
  gaemse: ['Gämse', 'Gämsen'],
  murmeltier: ['Murmeltier', 'Murmeltiere'],
};
const TO: Record<Kind, string> = { steinbock: 'Steinböcken', gaemse: 'Gämsen', murmeltier: 'Murmeltieren' };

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
/** So weit trägt ein Pfiff: im Flug und zu Fuss */
const WHISTLE = [950, 620];
/** Umkreis der Gegend, in der man suchen soll */
export const REGION = 1500;

interface Beast { a: Animal; x: number; z: number; tx: number; tz: number; yaw: number; wait: number; hole: THREE.Vector2; hidden: number }
interface Herd {
  kind: Kind;
  at: THREE.Vector3;
  home: THREE.Vector3;
  /** Landeplatz, von dem man hingehen kann */
  spot: THREE.Vector3;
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
    this.tracks = new Tracks(world, walker);
    this.add(this.tracks);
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
        this.found(kind, x, z, rnd, spot);
        left--;
      }
    }
  }

  private found(kind: Kind, x: number, z: number, rnd: () => number, spot: THREE.Vector3) {
    const rule = RULES[kind];
    const group = new THREE.Group();
    group.visible = false;
    this.add(group);
    const at = new THREE.Vector3(x, this.world.height(x, z), z);
    const herd: Herd = { kind, at, home: at.clone(), spot, beasts: [], group, alarm: 0, fleeing: 0, whistled: false };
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

  // ---------- Aufgabe «Tierbeobachtung»

  /** 0 nur die Gegend ist bekannt, 1 Pfiff gehört, 2 Spuren gefunden, 3 Tiere entdeckt */
  stage = 0;
  /** Bekannter Ort in der Gegend der Gruppe */
  region: { text: string; x: number; z: number } | null = null;
  readonly tracks: Tracks;
  private readonly echo = new Echo();
  private nextCall = 0;
  private sought = 0;
  private step: THREE.Vector3 | null = null;
  private look = 0;
  /** Gesuchte Gruppe */
  hunt: Herd | null = null;
  /** Kamera vor dem Auge */
  aiming = false;
  private last: Herd | null = null;
  private doneFor = 0;

  /** Wählt eine Gruppe; ohne Tierart zuerst eine, die im Tierbuch fehlt. */
  start(kind: Kind | null, missing: Kind[]) {
    const fits = this.herds.filter((h) => h !== this.last && (kind ? h.kind === kind : !missing.length || missing.includes(h.kind)));
    const h = fits[Math.floor(Math.random() * fits.length)] ?? this.herds[0];
    h.at.copy(h.home);
    h.alarm = h.fleeing = 0;
    for (const b of h.beasts) { b.x = b.tx = b.hole.x; b.z = b.tz = b.hole.y; }
    this.hunt = this.last = h;
    this.stage = this.echo.left = this.sought = 0;
    this.nextCall = 4;
    this.step = null;
    this.region = this.somewhere(h);
    this.tracks.lay(h.kind, h.at);
    this.doneFor = 0;
    const a = Math.random() * 6.283;
    this.shift.set(Math.cos(a), Math.sin(a)).multiplyScalar(70 + Math.random() * 60);
    return h;
  }
  stop() {
    this.hunt = null;
    this.tracks.wipe();
    this.doneFor = 0;
  }
  /** Ein Tier ist fotografiert. Gibt zurück, ob es das gesuchte war. */
  caught(kind: Kind) {
    if (this.hunt?.kind !== kind) return false;
    this.hunt = null;
    this.tracks.wipe();
    this.doneFor = 30;
    return true;
  }

  /** Ein bekannter Ort in der Umgebung, nicht gleich bei den Tieren */
  private somewhere(h: Herd): { text: string; x: number; z: number } {
    const named = ({ n, x, z }: { n: string; x: number; z: number }) => ({ text: `in der Gegend ${n}`, x, z });
    const all = this.world.places.filter((p) => p.find && p.k !== 'see' && p.k !== 'gletscher').map((p) => ({ p, d: Math.hypot(p.x - h.at.x, p.z - h.at.z) })).sort((a, b) => a.d - b.d);
    const fits = all.filter(({ d }) => d > 450 && d < REGION - 150);
    // lieber ein Name auf ähnlicher Höhe als ein Dorf tief im Tal
    const level = fits.filter(({ p }) => Math.abs(p.y - h.at.y) < 550);
    if (level.length) return named(level[Math.floor(Math.random() * level.length)].p);
    if (fits.length) return named(fits[Math.floor(Math.random() * fits.length)].p);
    // abgelegen: Himmelsrichtung vom nächsten bekannten Ort aus
    const { p } = all[0], a = Math.random() * 6.283, x = h.at.x + Math.cos(a) * 700, z = h.at.z + Math.sin(a) * 700;
    const wind = ['nördlich', 'nordöstlich', 'östlich', 'südöstlich', 'südlich', 'südwestlich', 'westlich', 'nordwestlich'][(Math.round(Math.atan2(x - p.x, p.z - z) / (Math.PI / 4)) + 8) % 8];
    return { text: `${wind} von ${p.n}`, x, z };
  }
  /** Lebensraum in Worten */
  get habitat() {
    return this.hunt ? { steinbock: 'Sie stehen weit oben bei steilen Felsen.', gaemse: 'Sie stehen an felsigen Hängen über dem Wald.', murmeltier: 'Sie wohnen auf offenen Alpwiesen.' }[this.hunt.kind] : '';
  }

  private get far() {
    return this.hunt ? this.hunt.at.distanceTo(this.journey.onFoot ? this.journey.feet : this.flight.pos) : Infinity;
  }
  get offer(): [string, string] {
    return this.doneFor > 0 && !this.aiming ? ['H', 'Nächste Tiere suchen'] : ['', ''];
  }
  /** Nächster Schritt in einem Satz */
  get title() {
    const h = this.hunt, d = this.far;
    if (!h) return this.doneFor > 0 && this.aiming ? 'Geschafft! Leg mit F die Kamera weg' : '';
    if (this.stage < 3) {
      const { stage, journey } = this;
      if (!stage) return journey.onFoot ? 'Noch keine Spur. Horch oder flieg weiter' : `Such ${NAMES[h.kind][1]} ${this.region!.text}`;
      if (!journey.onFoot) return 'Lande in der Nähe und such Spuren';
      return stage === 1 ? 'Such Spuren am Boden' : 'Folge den Spuren';
    }
    if (!this.journey.onFoot) return d > 1000 ? `Flieg zurück zu den ${TO[h.kind]}` : 'Lande mit E in der Nähe';
    if (h.fleeing > 0) return h.kind === 'murmeltier' ? 'Im Bau versteckt: geh weg und warte' : 'Geflüchtet: folge der Marke';
    if (this.aiming) return d > 130 ? 'Noch zu weit weg' : 'Zoome mit dem Mausrad, Leertaste löst aus';
    return d > 130 ? 'Geh zu Fuss zur Marke' : d > (h.kind === 'murmeltier' ? 32 : 55) ? 'Schleich mit C näher' : 'Drück F für die Kamera';
  }
  get mood(): number | null {
    return this.hunt && this.journey.onFoot && this.far < 130 ? this.hunt.alarm : null;
  }
  get note() {
    if (this.fled > 0) return this.fledWhy;
    const h = this.hunt;
    if (!h) return '';
    if (this.journey.onFoot) return this.far < 130 && h.alarm > 0.45 && h.fleeing <= 0 ? 'Sie horchen auf. Bleib stehen oder schleiche.' : '';
    return this.journey.mode === 'ride' && this.stage > 0 && this.far < 260 && h.fleeing <= 0 ? 'Nicht zu nah, sonst flüchten die Tiere vor dem Adler.' : '';
  }
  get target(): { at: THREE.Vector3; text: string; call?: boolean } | null {
    const h = this.hunt;
    if (!h) return null;
    if (this.stage < 3) return this.echo.left > 0 ? { at: this.echo.at, text: '«Pfiff»', call: true } : null;
    // im Anflug zeigt die Marke auf den Landeplatz, solange die Tiere dort leben
    if (!this.journey.onFoot && this.far < 1000 && h.at.distanceTo(h.home) < 60) return { at: this.pin.copy(h.spot).setY(h.spot.y + 3), text: 'Hier landen' };
    return { at: this.pin.copy(h.at).setY(h.at.y + 3), text: NAMES[h.kind][1] };
  }
  /** Auf dem Radar: nur ein Suchkreis, die Tiere sind nicht genau in der Mitte */
  get zone(): Zone | null {
    const h = this.hunt;
    if (!h || !this.stage) return null;
    const k = [0, 2, 0.8, 0.8][this.stage];
    return { x: h.at.x + this.shift.x * k, z: h.at.z + this.shift.y * k, r: [0, 420, 210, 210][this.stage] };
  }
  private readonly shift = new THREE.Vector2();
  get names() {
    return this.hunt ? NAMES[this.hunt.kind][1] : '';
  }
  /** Punkte über den Köpfen der gesuchten Tiere, sobald man zu Fuss in der Nähe ist */
  get heads() {
    const h = this.hunt;
    if (!h || !this.journey.onFoot || this.aiming) return [];
    if (this.stage === 2 && this.step) return [this.step];
    if (this.stage < 3 || this.far > 420) return [];
    return h.beasts.filter((b) => b.a.visible).map((b) => b.a.position.clone().setY(b.a.position.y + b.a.tall));
  }
  private readonly pin = new THREE.Vector3();

  /** Vom Hinweis zur Fährte: Pfiffe hören, Spuren finden, Tiere entdecken */
  private seek(dt: number) {
    const h = this.hunt, { journey, walker, flight, echo } = this;
    echo.left -= dt;
    if (!h || this.stage === 3) return;
    if (!this.stage) this.sought += dt;
    const foot = journey.onFoot, hero = foot ? journey.feet : flight.pos, d = this.far;
    if ((this.nextCall -= dt) < 0) {
      this.nextCall = 7 + Math.random() * 3;
      const reach = WHISTLE[+foot] * patience(this.sought);
      if (d < reach && h.fleeing <= 0) {
        const near = d / reach, turn = Math.atan2(h.at.x - hero.x, -(h.at.z - hero.z)) - (foot ? walker.camYaw : flight.yaw);
        this.sound.alarm(h.kind, 0.25 + 0.75 * (1 - near) ** 1.3, Math.sin(turn) * 0.85);
        echo.ring(hero, h.at, 0.08 + 0.4 * near);
        if (!this.stage) {
          this.stage = 1;
          this.sound.found();
          journey.say('Ein Pfiff! Hier in der Nähe müssen sie sein.', 5);
        }
      }
    }
    if ((this.look -= dt) > 0) return;
    this.look = 0.2;
    if (h.fleeing <= 0 && h.at.distanceTo(this.tracks.home) > 60) this.tracks.lay(h.kind, h.at);
    if (journey.mode !== 'foot') return;
    const { d: off, next } = this.tracks.nearest(hero);
    this.step = off < 70 ? next : null;
    if (this.stage < 2 && off < 7) {
      this.stage = 2;
      this.sound.found();
      journey.say('Frische Spuren! Sie führen zu den Tieren.', 5);
    }
    if (d < 135) {
      this.stage = 3;
      journey.say(`Da sind sie: ${NAMES[h.kind][1]}!`, 4);
    }
  }

  update(dt: number) {
    const { journey, flight, walker } = this;
    this.fled = Math.max(0, this.fled - dt);
    this.doneFor = Math.max(0, this.doneFor - dt);
    const hero = journey.onFoot ? journey.feet : flight.pos;
    this.seek(dt);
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
