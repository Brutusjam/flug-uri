import * as THREE from 'three';
import { BAIL, can, Station } from './dairy';
import type { Eagle } from './eagle';
import { type Figure, figureMaterial } from './figure';
import type { Flight } from './flight';
import type { Houses } from './houses';
import type { Journey } from './journey';
import type { Zone } from './radar';
import type { Sound } from './sound';
import { Echo, patience } from './trace';
import type { Walker } from './walk';
import type { Dairy, World } from './world';

/** So weit hört man die Kuhglocken */
const HEAR = 1500;
/** So nah muss man sein, um die Alphütte zu erkennen */
const SIGHT = 620;
/** So nah muss man zur Rampe gehen */
const REACH = 3.4;
/** Umkreis auf der Karte, in dem die Alp liegt */
const AREA = 1300;

/**
 * Challenge «Milch von der Alp».
 * find: die Alp suchen und die Kanne holen; carry: mit der Kanne zur Käserei im Tal;
 * done: abgeladen; late: die Milch ist warm geworden; gone: nichts zu tun.
 */
export class Milk extends THREE.Group {
  state: 'find' | 'carry' | 'done' | 'late' | 'gone' = 'gone';
  active = false;
  note = '';
  /** Wie viele Kannen schon im Tal sind */
  saved = 0;
  alp: Station | null = null;
  goal: Station | null = null;
  /** Kuhglocken gehört: das Radar zeigt ein Suchgebiet */
  trace = false;
  /** Alp entdeckt: Wegweiser und Radar zeigen sie genau */
  seen = false;
  /** Gegend, in der die Alp liegt */
  area = { x: 0, z: 0, r: AREA, name: '' };
  onAgain = () => {};
  onDone: (title: string, name: string, detail: string) => void = () => {};
  private readonly mat = figureMaterial();
  private readonly can = can(this.mat);
  private readonly echo = new Echo();
  private readonly v = new THREE.Vector3();
  private readonly pin = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private where = '';
  private moved = 1;
  private swing = 0;
  private time = 0;
  private used = 0;
  private limit = 0;
  private look = 0;
  private nextBell = 0;
  private last: Dairy | null = null;
  private again = false;

  constructor(
    private readonly world: World,
    private readonly journey: Journey,
    private readonly flight: Flight,
    private readonly walker: Walker,
    private readonly houses: Houses,
    private readonly eagle: Eagle,
    private readonly sound: Sound,
  ) {
    super();
    this.can.visible = false;
    this.add(this.can);
  }

  private put(state: Milk['state']) {
    this.state = state;
    this.time = 0;
    this.can.visible = state !== 'gone' && state !== 'late';
    const goal = state === 'carry' ? this.goal : state === 'find' && this.seen ? this.alp : null;
    this.journey.pad = goal && new THREE.Vector3(goal.spot[4], this.world.height(goal.spot[4], goal.spot[5]), goal.spot[5]);
  }
  private wipe() {
    this.alp?.dispose();
    this.goal?.dispose();
    this.alp = this.goal = null;
  }
  private station(spot: Dairy, alp: boolean) {
    const s = new Station(spot, this.world, this.houses, this.walker, alp);
    this.add(s);
    return s;
  }

  /** Wählt eine Alp. Nach einem Fehlversuch bleibt es dieselbe, und man kennt sie schon. */
  async start() {
    const { world } = this, { alps, dairies } = world.sites, fits = alps.filter((a) => a !== this.last);
    const repeat = this.again && this.last, alp = repeat || fits[Math.floor(Math.random() * fits.length)];
    this.wipe();
    await world.near.load(alp[1], alp[2], 700);
    const far = (d: Dairy) => Math.hypot(d[1] - alp[1], d[2] - alp[2]);
    // Ein Grat dazwischen zählt als Umweg: die Milch bleibt im eigenen Tal
    const y = world.height(alp[1], alp[2]), cost = (d: Dairy) => {
      let ridge = y;
      for (let k = 1; k < 40; k++) ridge = Math.max(ridge, world.mid.height(alp[1] + ((d[1] - alp[1]) * k) / 40, alp[2] + ((d[2] - alp[2]) * k) / 40));
      return far(d) + (ridge - y) * 5;
    };
    const goal = dairies.reduce((a, b) => (cost(a) < cost(b) ? a : b));
    this.last = alp;
    this.alp = this.station(alp, true);
    this.goal = this.station(goal, false);
    this.active = true;
    this.again = false;
    this.trace = this.seen = !!repeat;
    this.used = this.echo.left = 0;
    this.nextBell = 3;
    this.where = '';
    this.limit = Math.round((120 + far(goal) / 35) / 10) * 10;
    const way = Math.random() * 6.283, off = Math.random() * 800, near = world.places.filter((p) => p.find && p.see >= 6500 && p.k !== 'peak' && p.k !== 'pass').map((p) => ({ n: p.n, d: Math.hypot(p.x - alp[1], p.z - alp[2]) + Math.abs(p.y - this.alp!.ramp.y) })).filter((p) => p.n !== alp[0]).sort((a, b) => a.d - b.d);
    this.area = { x: alp[1] + Math.cos(way) * off, z: alp[2] + Math.sin(way) * off, r: AREA, name: near[0].n };
    this.put('find');
    return { at: this.alp.ramp, known: !!repeat };
  }
  stop() {
    this.active = false;
    this.note = '';
    this.sound.graze(0, 0, 1);
    this.put('gone');
    this.wipe();
  }

  // ---------- Anzeige

  private get hero() { return this.journey.onFoot ? this.journey.feet : this.flight.pos; }
  private far(s: Station | null) { return s ? s.ramp.distanceTo(this.hero) : Infinity; }
  /** Trägt die Figur gerade die Kanne in der Hand? */
  get inHand() { return this.state === 'carry' && !this.journey.riding; }
  get left() { return this.state === 'carry' ? Math.max(0, this.limit - this.used) : null; }
  /** «Alp Spilau», aber «Unteralp» */
  get label() { return /alp$|^alpe /i.test(this.alpName) ? this.alpName : `Alp ${this.alpName}`; }
  get alpName() { return this.alp ? this.alp.spot[0] : ''; }
  /** Name, den man noch selbst suchen muss */
  get secret() { return this.state === 'find' && !this.seen ? this.alpName : ''; }
  get town() { return this.goal ? this.goal.spot[0] : ''; }

  get title() {
    const { onFoot } = this.journey;
    if (this.state === 'find') {
      if (this.seen) return onFoot ? 'Hol die Milchkanne auf der Rampe' : `Lande bei der Alpkäserei ${this.alpName}`;
      return this.trace ? 'Folge den Kuhglocken und dem Rauch' : `Such die Alpkäserei ${this.alpName}, K zeigt die Gegend`;
    }
    if (this.state !== 'carry') return '';
    if (!onFoot) return `Flieg die Milch zur Käserei in ${this.town}`;
    return this.far(this.goal) < 200 ? 'Trag die Kanne auf die Rampe' : `Ruf den Adler, die Milch muss nach ${this.town}`;
  }
  get target(): { at: THREE.Vector3; text: string; call?: boolean } | null {
    const over = (s: Station) => this.pin.copy(s.ramp).setY(s.ramp.y + 2.6);
    if (this.state === 'find') {
      if (this.seen) return { at: over(this.alp!), text: this.alpName };
      return this.echo.left > 0 ? { at: this.echo.at, text: 'Kuhglocken', call: true } : null;
    }
    return this.state === 'carry' ? { at: over(this.goal!), text: `Käserei ${this.town}` } : null;
  }
  get zone(): Zone | null {
    const s = this.state === 'find' ? this.trace && this.alp : this.state === 'carry' ? this.goal : null;
    return s ? { x: s.ramp.x, z: s.ramp.z, r: this.state === 'find' && !this.seen ? 420 : 0 } : null;
  }
  get offer(): [string, string] {
    if (!this.active) return ['', ''];
    const foot = this.journey.mode === 'foot';
    if (this.state === 'find' && foot && this.far(this.alp) < REACH) return ['H', 'Milchkanne nehmen'];
    if (this.state === 'carry' && foot && this.far(this.goal) < REACH) return ['H', 'Milchkanne abladen'];
    if (this.state === 'late') return ['H', 'Nochmals versuchen'];
    return this.state === 'done' && this.time > 3 && this.time < 40 ? ['H', 'Nächster Auftrag'] : ['', ''];
  }
  /** Taste H */
  act() {
    if (!this.offer[1]) return;
    if (this.state === 'find') {
      this.seen = true;
      this.put('carry');
      this.sound.churn();
      this.journey.say(`Die Kanne ist voll. Bring sie frisch zur Käserei in ${this.town}!`, 5);
    } else if (this.state === 'carry') {
      this.put('done');
      this.saved++;
      this.sound.churn();
      this.sound.found();
      const t = Math.round(this.used);
      this.journey.say('Danke! Daraus wird feiner Käse.', 6);
      this.onDone('Geliefert', `Milch von der ${this.label}`, `Zeit ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
    } else {
      this.again = this.state === 'late';
      this.onAgain();
    }
  }

  // ---------- Ablauf

  private discover(cam: THREE.Camera) {
    const p = this.v.copy(this.alp!.ramp), reach = SIGHT * Math.min(1.5, patience(this.time));
    p.y += 4;
    if (p.distanceTo(cam.position) > reach) return false;
    const { x, y, z } = p;
    for (let k = 1; k < 20; k++) {
      const f = k / 20, px = cam.position.x + (x - cam.position.x) * f, pz = cam.position.z + (z - cam.position.z) * f;
      if (this.world.height(px, pz) > cam.position.y + (y - cam.position.y) * f + 1) return false;
    }
    // ganz nah genügt freie Sicht, auch wenn der Adler gerade eine Kurve fliegt
    if (p.distanceTo(cam.position) < 280) return true;
    p.applyMatrix4(cam.matrixWorldInverse);
    return p.z < 0 && Math.abs(p.x) < -p.z * 0.8 && Math.abs(p.y) < -p.z * 0.48;
  }

  /** Lautstärke, Richtung und Dumpfheit der Glocken, von der Kamera aus */
  private ear(cam: THREE.Camera): [number, number, number] {
    const d = this.far(this.alp), reach = HEAR * (this.state === 'find' ? patience(this.time) : 1);
    this.v.copy(this.alp!.ramp).applyMatrix4(cam.matrixWorldInverse).normalize();
    return [Math.max(0, 1 - d / reach) ** 1.3 * 0.9, this.v.x * 0.85, Math.min(1, d / 900)];
  }

  private ring(cam: THREE.Camera) {
    const p = this.alp!.ramp, d = this.far(this.alp), reach = HEAR * patience(this.time);
    this.sound.bells(...this.ear(cam));
    if (this.seen || d > reach * 0.85) return;
    this.echo.ring(this.hero, p, 0.05 + (0.45 * d) / reach);
    if (this.trace) return;
    this.trace = true;
    this.sound.found();
    this.journey.say('Kuhglocken! Hier in der Nähe muss die Alp sein. Halt Ausschau nach Rauch.', 5);
  }

  update(dt: number, cam: THREE.Camera) {
    this.note = '';
    if (this.state === 'gone') return;
    this.time += dt;
    this.echo.left -= dt;
    this.sound.graze(...this.ear(cam));
    if (this.state === 'find') {
      if (!this.seen && this.time < 12) this.note = `Auf der ${this.label} steht Milch bereit. Sie liegt auf rund ${Math.round(this.alp!.ramp.y / 100) * 100} m in der Gegend ${this.area.name}.`;
      if ((this.nextBell -= dt) < 0) { this.nextBell = 5 + Math.random() * 2.5; this.ring(cam); }
      if (!this.seen && (this.look -= dt) < 0) {
        this.look = 0.2;
        if (this.far(this.alp) < 60 || this.discover(cam)) {
          this.seen = this.trace = true;
          this.echo.left = 0;
          this.put('find');
          this.sound.found();
          this.journey.say(`Dort ist die Alpkäserei ${this.alpName}! Lande bei der Hütte.`, 5);
        }
      }
    } else if (this.state === 'carry') {
      this.used += dt;
      if (this.used >= this.limit) {
        this.put('late');
        this.journey.say('Die Milch ist zu warm geworden. Auf der Alp füllt man dir eine frische Kanne.', 7);
      }
    }
  }

  /** Bewegt Leute, Kühe und Kanne; läuft auch in der Pause leise weiter. */
  animate(dt: number, who: Figure) {
    const { alp, goal, state, journey, can: c } = this;
    if (state === 'gone' || !alp || !goal) return;
    alp.animate(dt, this.hero, state === 'find' ? +(this.far(alp) < 90 && this.far(alp) > 7) : +(state === 'carry' && this.time < 4));
    goal.animate(dt, this.hero, state === 'carry' ? +(this.far(goal) < 120 && this.far(goal) > 7) : +(state === 'done' && this.time < 5));
    if (!c.visible) return;
    const place = state === 'find' ? 'alp' : state === 'done' ? 'goal' : journey.riding ? 'eagle' : 'hand';
    if (place !== this.where) {
      this.from.copy(c.position);
      this.moved = this.where ? 0 : 1;
      this.where = place;
    }
    this.moved = Math.min(1, this.moved + dt / 0.35);
    let sway = 0, tilt = 0;
    const p = this.v;
    if (place === 'alp') p.copy(alp.slot);
    else if (place === 'goal') p.copy(goal.slot);
    else {
      const { x, z } = this.hero;
      this.swing += dt * (place === 'eagle' ? 2.2 : 3 + this.walker.speed);
      if (place === 'eagle') {
        this.eagle.localToWorld(p.set(0, -0.1, 0.02));
        tilt = Math.min(0.35, this.flight.speed * 0.0022) + Math.sin(this.swing) * 0.05;
        sway = -this.flight.bank * 0.35 + Math.sin(this.swing * 0.8) * 0.05;
      } else {
        who.palm(p);
        tilt = Math.sin(this.swing) * Math.min(0.12, this.walker.speed * 0.025);
      }
      c.rotation.set(0, place === 'eagle' ? -this.flight.yaw : -this.walker.yaw, 0);
      c.rotateX(-tilt).rotateZ(sway);
      // hängt am Bügel
      p.sub(new THREE.Vector3(0, BAIL, 0).applyQuaternion(c.quaternion));
      p.y = Math.max(p.y, this.world.height(x, z));
      this.mat.uniforms.uLight.value = place === 'eagle' ? 1 : this.world.near.sunlit(x, z);
    }
    if (place === 'alp' || place === 'goal') {
      c.rotation.set(0, 0.4, 0);
      this.mat.uniforms.uLight.value = this.world.near.sunlit(p.x, p.z);
    }
    const m = this.moved * this.moved * (3 - 2 * this.moved);
    c.position.lerpVectors(this.from, p, m);
    if (m < 1) c.position.y += Math.sin(m * Math.PI) * 0.12;
  }
}
