import * as THREE from 'three';
import { Figure, figureMaterial, HIKERS } from './figure';
import type { Flight } from './flight';
import type { Journey } from './journey';
import { random, TriangleSoup, type V3 } from './mesh';
import type { Zone } from './radar';
import type { Sound } from './sound';
import { Echo, patience } from './trace';
import type { Weather } from './weather';
import type { World } from './world';

/** Zeit in Sekunden, grosszügig bemessen */
const TIME = 300;
/** Alpines Notsignal: sechs Zeichen in der Minute */
const SIGNAL = 10;
/** So weit hört man die Rufe zu Fuss */
const HEAR = 420;
/** Aus der Luft trägt der Ruf weiter, das Licht sieht man etwa gleich weit */
const AIR = 900;
/** Abstand der Gruppe beim Folgen: nach hinten und zur Seite, damit man sie im Bild sieht */
const GAP = [0.7, 1.3], SIDE = [-1.7, 1.75];

interface Site {
  /** Hier warten die Wanderer */
  at: THREE.Vector3;
  /** Landeplatz im Nebel, von dem man hingehen kann */
  spot: THREE.Vector3;
  /** Wegweiser über dem Nebel */
  goal: THREE.Vector3;
  top: number;
}

/** Gelber Wegweiser */
function signpost() {
  const s = new TriangleSoup(), YELLOW: V3 = [0.98, 0.8, 0.14], POST: V3 = [0.62, 0.64, 0.64];
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, turn: number, c: V3) => s.add(g, new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeTranslation(x, y, z)), c);
  put(new THREE.CylinderGeometry(0.04, 0.045, 2.7, 10), 0, 1.35, 0, 0, POST);
  for (const [y, turn] of [[2.45, 0.3], [2.2, 2.5], [1.95, -1.2]]) {
    put(new THREE.BoxGeometry(0.8, 0.17, 0.035), 0.44, y, 0.05, turn, YELLOW);
    put(new THREE.CylinderGeometry(0.12, 0.12, 0.035, 4).rotateX(Math.PI / 2), 0.84, y, 0.05, turn, YELLOW);
    // Bergweg: weiss, rot, weiss
    put(new THREE.BoxGeometry(0.05, 0.171, 0.037), 0.7, y, 0.05, turn, [0.96, 0.95, 0.91]);
    put(new THREE.BoxGeometry(0.05, 0.171, 0.037), 0.75, y, 0.05, turn, [0.86, 0.2, 0.15]);
    put(new THREE.BoxGeometry(0.05, 0.171, 0.037), 0.8, y, 0.05, turn, [0.96, 0.95, 0.91]);
  }
  return s.geometry();
}

/**
 * Challenge «Wanderer im Nebel».
 * search: die Gruppe ruft und gibt Lichtzeichen; lead: sie folgt der Figur;
 * safe: über dem Nebel; late: die Bergrettung hat übernommen; gone: nichts zu tun.
 */
export class Lost extends THREE.Group {
  state: 'search' | 'lead' | 'safe' | 'late' | 'gone' = 'gone';
  active = false;
  note = '';
  /** Wie oft die Gruppe schon gefunden wurde */
  saved = 0;
  site: Site | null = null;
  onAgain = () => {};
  onDone: (title: string, name: string, detail: string) => void = () => {};
  readonly sites: Site[] = [];
  readonly hikers = HIKERS.map((look) => new Figure(look));
  private readonly post = new THREE.Mesh(signpost(), figureMaterial());
  private readonly lamp: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private used = 0;
  private time = 0;
  private flash = 0;
  private nextLight = 0;
  private nextCall = 0;
  private answer = 0;
  private hush = 0;
  /** Erster Ruf gehört: erst dann läuft die Zeit und zeigt das Radar ein Suchgebiet */
  trace = false;
  /** Geplante Route der Gruppe und ein bekannter Ort in der Nähe */
  route: THREE.Vector3[] = [];
  region = '';
  private readonly echo = new Echo();
  private nobody = 0;
  private placed = false;
  private last: Site | null = null;
  private viewer?: THREE.Camera;
  private readonly from = new THREE.Vector3();
  private readonly pin = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  // Spur der Figur: Punkte und zurückgelegter Weg
  private trail: THREE.Vector3[] = [];
  private way: number[] = [];
  private joined = false;
  private readonly walkers = HIKERS.map(() => ({ s: 0, speed: 0, off: new THREE.Vector3(), side: new THREE.Vector2() }));

  constructor(
    private readonly world: World,
    private readonly journey: Journey,
    private readonly flight: Flight,
    private readonly sound: Sound,
    private readonly weather: Weather,
  ) {
    super();
    this.hikers.forEach((h, i) => h.scale.setScalar(i ? 1.06 : 1.13));
    this.lamp = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uStrong: { value: 0 }, uSize: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: 'uniform float uSize; varying vec2 vP; void main() { vP = position.xy; vec4 v = modelViewMatrix * vec4(0., 0., 0., 1.); v.xy += position.xy * uSize; gl_Position = projectionMatrix * v; }',
      fragmentShader: `uniform float uStrong; varying vec2 vP;
void main() { float r = length(vP); if (r > 1.) discard; float halo = pow(1. - r, 2.2), core = smoothstep(.17, .06, r);
  gl_FragColor = vec4(mix(vec3(1., .6, .08), vec3(1., .95, .7), core), max(halo * .8, core) * uStrong); }`,
    }));
    this.lamp.renderOrder = 5;
    this.lamp.frustumCulled = false;
    this.add(...this.hikers, this.post, this.lamp);
    this.settle();
    this.put('gone');
  }

  /** Sucht Orte: eine Alpwiese im Nebel, daneben ein Landeplatz und weiter oben ein freier Platz an der Sonne. */
  private settle() {
    const rnd = random(4711), { near } = this.world, { journey } = this;
    const ground = (x: number, z: number) => new THREE.Vector3(x, this.world.height(x, z), z);
    for (let t = 0; t < 16000 && this.sites.length < 16; t++) {
      const x = near.meta.x0 + 1500 + rnd() * (near.x1 - near.meta.x0 - 3000), z = near.meta.z0 + 1500 + rnd() * (near.z1 - near.meta.z0 - 3000);
      const y = this.world.height(x, z);
      if (y < 800 || y > 1850 || !journey.landable(x, z, 0.5)) continue;
      if (this.sites.some((s) => Math.hypot(s.at.x - x, s.at.z - z) < 1100)) continue;
      const at = ground(x, z);
      let goal: THREE.Vector3 | null = null;
      for (let r = 140; r <= 400 && !goal; r += 20)
        for (let i = 0; i < 20 && !goal; i++) {
          const p = ground(x + Math.cos(i * 0.314) * r, z + Math.sin(i * 0.314) * r);
          if (p.y - y > 74 && p.y - y < 115 && journey.landable(p.x, p.z, 0.45) && journey.walkable(p.x, p.z, at)) goal = p;
        }
      if (!goal) continue;
      const top = goal.y - 28;
      const spot = journey.search(x, z, 150, 250, 0.45, (px, pz) => this.world.height(px, pz) < top - 38 && journey.walkable(px, pz, at) && journey.walkable(x, z, ground(px, pz)));
      if (spot) this.sites.push({ at, spot, goal, top });
    }
  }

  private put(state: Lost['state']) {
    this.state = state;
    this.time = 0;
    const on = state !== 'gone';
    for (const h of this.hikers) h.visible = on;
    this.post.visible = on;
    this.lamp.visible = false;
  }

  /** Zieht eine Wanderroute durch den Ort. Wo auf der Strecke die Gruppe wartet, ist jedes Mal anders. */
  private plan(at: THREE.Vector3) {
    const { world } = this, whole = 2600, first = whole * (0.2 + Math.random() * 0.6), way = Math.random() * 6.28;
    const arm = (long: number, start: number) => {
      const out: THREE.Vector3[] = [];
      let { x, y, z } = at, dir = start;
      for (let s = 0; s < long; s += 65) {
        let best = Infinity, turn = 0;
        for (let i = -6; i <= 6; i++) {
          const a = dir + i * 0.2, px = x + Math.cos(a) * 65, pz = z + Math.sin(a) * 65;
          if (!world.near.contains(px, pz, 800) || world.near.cover(px, pz)[3] > 100) continue;
          const back = Math.atan2(Math.sin(a - start), Math.cos(a - start)), rise = Math.max(Math.abs(world.height(px, pz) - y), 1.6 * Math.abs(world.height((x + px) / 2, (z + pz) / 2) - y));
          const cost = rise / 65 + Math.abs(i) * 0.035 + Math.abs(back) * 0.13;
          if (cost < best) { best = cost; turn = a; }
        }
        if (best > 1.1) break;
        dir = turn;
        x += Math.cos(dir) * 65;
        z += Math.sin(dir) * 65;
        y = world.height(x, z);
        out.push(new THREE.Vector3(x, y, z));
      }
      return out;
    };
    this.route = [...arm(first, way + Math.PI).reverse(), at.clone(), ...arm(whole - first, way)];
    // Ort in der Nähe der Route, nicht jenseits des Sees
    const dry = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      for (let k = 1; k < 12; k++) if (world.near.cover(a.x + ((b.x - a.x) * k) / 12, a.z + ((b.z - a.z) * k) / 12)[3] > 100) return false;
      return true;
    };
    const all = world.places.filter((q) => q.find && q.k !== 'see' && q.k !== 'gletscher').map((q) => {
      const p = this.route.reduce((a, b) => (Math.hypot(a.x - q.x, a.z - q.z) < Math.hypot(b.x - q.x, b.z - q.z) ? a : b));
      return { q, p, d: Math.hypot(p.x - q.x, p.z - q.z) + Math.abs(p.y - q.y) };
    }).sort((a, b) => a.d - b.d);
    this.region = (all.slice(0, 8).find(({ p, q }) => dry(p, q)) ?? all[0]).q.n;
  }

  /** Wählt einen neuen Ort, legt den Nebel darüber und gibt den Ort zurück. */
  start() {
    const fits = this.sites.filter((s) => s !== this.last);
    const site = fits[Math.floor(Math.random() * fits.length)];
    this.plan(site.at);
    this.active = true;
    this.site = this.last = site;
    this.used = this.echo.left = this.nobody = this.answer = this.hush = this.flash = 0;
    this.nextLight = 2;
    this.nextCall = 5;
    this.placed = this.joined = this.trace = false;
    this.weather.veil(site.top);
    this.hikers.forEach((h, i) => {
      const x = site.at.x + i * 1.3, z = site.at.z + i * 0.6;
      h.position.set(x, this.world.height(x, z), z);
    });
    this.post.position.copy(site.goal);
    this.put('search');
    return site;
  }
  stop() {
    this.active = false;
    this.site = null;
    this.note = '';
    this.weather.lift(6);
    this.put('gone');
  }

  // ---------- Anzeige

  private get hero() { return this.journey.onFoot ? this.journey.feet : this.flight.pos; }
  /** Entfernung zur Gruppe */
  get far() { return this.state === 'gone' ? Infinity : this.hikers[0].position.distanceTo(this.hero); }
  get left() { return (this.state === 'search' && this.trace) || this.state === 'lead' ? Math.max(0, TIME - this.used) : null; }
  private get searching() { return this.state === 'search' && this.journey.mode === 'foot'; }

  get title() {
    if (this.state === 'search') {
      const d = this.far, foot = this.journey.onFoot;
      if (!this.trace) return foot ? 'Ruf mit H und horch' : 'Such entlang der Route, K zeigt die Karte';
      if (!foot) return d > 1400 ? 'Flieg zurück ins Suchgebiet' : 'Lande in der Nähe und folge den Rufen';
      return d > HEAR ? 'Hier hörst du nichts mehr. Kehr um' : d > 130 ? 'Folge den Rufen, sie klingen weit weg' : d > 50 ? 'Die Rufe kommen näher' : 'Ganz nah! Schau dich um';
    }
    if (this.state !== 'lead') return '';
    return this.joined ? 'Führ die Gruppe hinauf aus dem Nebel' : 'Geh zurück zur Gruppe';
  }
  get target(): { at: THREE.Vector3; text: string; call?: boolean } | null {
    const { site } = this;
    if (!site) return null;
    if (this.state === 'search') {
      return this.echo.left > 0 ? { at: this.echo.at, text: '«Hallo!»', call: true } : null;
    }
    if (this.state !== 'lead') return null;
    return this.joined ? { at: this.pin.copy(site.goal).setY(site.goal.y + 3.4), text: 'Über dem Nebel' } : { at: this.pin.copy(this.hikers[0].position).setY(this.hikers[0].position.y + 2.5), text: 'Gruppe' };
  }
  /** Auf dem Radar: ein Suchkreis, nach dem Fund das Ziel */
  get zone(): Zone | null {
    const { site, state } = this;
    if (!site || (state !== 'search' && state !== 'lead')) return null;
    if (state === 'search' && !this.trace) return null;
    if (state === 'search') return { x: (site.at.x + site.spot.x) / 2, z: (site.at.z + site.spot.z) / 2, r: Math.hypot(site.at.x - site.spot.x, site.at.z - site.spot.z) / 2 + 130 };
    const p = this.joined ? site.goal : this.hikers[0].position;
    return { x: p.x, z: p.z, r: 0 };
  }
  get offer(): [string, string] {
    if (!this.active) return ['', ''];
    if (this.searching) return ['H', 'Rufen'];
    return (this.state === 'safe' || this.state === 'late') && this.time > 3 && this.time < 40 ? ['H', 'Nächste Gruppe suchen'] : ['', ''];
  }
  /** Taste H */
  act() {
    if (!this.offer[1]) return;
    if (!this.searching) return this.onAgain();
    if (this.hush > 0) return;
    this.hush = 3.2;
    this.answer = 1.3;
    this.nobody = 3;
    this.sound.hallo(0.55, 0, 1.5);
  }

  // ---------- Ablauf

  private ear(p: THREE.Vector3, reach: number): [number, number] {
    if (!this.viewer) return [0, 0];
    this.v.copy(p).applyMatrix4(this.viewer.matrixWorldInverse).normalize();
    return [Math.max(0, 1 - p.distanceTo(this.viewer.position) / reach) ** 1.3 * 0.9, this.v.x * 0.9];
  }

  /** Ein Ruf der Gruppe. Die angezeigte Richtung stimmt erst aus der Nähe genau. */
  private shout() {
    const p = this.hikers[0].position, { hero } = this, d = this.far;
    const foot = this.journey.onFoot;
    this.sound.hallo(...this.ear(p, foot ? HEAR + 60 : AIR + 150), Math.random() < 0.5 ? 1 : 0.72, Math.min(1, d / 300));
    if (d > (foot ? HEAR : AIR) * (this.trace ? 1 : patience(this.time))) return;
    this.nobody = 0;
    this.echo.ring(hero, p, foot ? 0.3 * Math.max(0, Math.min(1, (d - 25) / 130)) : 0.35);
    if (this.trace) return;
    this.trace = true;
    this.sound.found();
    this.journey.say('Da ruft jemand! Hier muss die Gruppe sein.', 5);
  }

  private finish(state: 'safe' | 'late') {
    this.put(state);
    this.echo.left = 0;
    if (state === 'late') {
      this.weather.lift(9);
      this.journey.say('Die Zeit ist um. Die Bergrettung holt die Gruppe ab, allen geht es gut.', 7);
      return;
    }
    this.saved++;
    const ahead = this.trail.at(-1)!, back = this.trail.at(-6) ?? this.trail[0];
    this.yaw = Math.atan2(ahead.x - back.x, -(ahead.z - back.z));
    this.sound.found();
    this.journey.say('Alle in Sicherheit! Schau zurück auf das Nebelmeer.', 6);
    const t = Math.round(this.used);
    this.onDone('Gerettet', 'Wanderer im Nebel', `Zeit ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
  }

  /** Die Gruppe schliesst sich an und folgt der Spur der Figur. */
  private join() {
    const a = this.hikers[0].position;
    this.trail = [a.clone(), this.hero.clone()];
    this.way = [0, Math.max(0.01, a.distanceTo(this.hero))];
    this.walkers.forEach((w, i) => { w.s = 0; w.off.copy(this.hikers[i].position).sub(a).setY(0); w.side.set(0, 0); });
    this.joined = true;
  }

  private along(s: number, out: THREE.Vector3) {
    const { way, trail } = this;
    let i = 1;
    while (i < way.length - 1 && way[i] < s) i++;
    return out.lerpVectors(trail[i - 1], trail[i], Math.max(0, Math.min(1, (s - way[i - 1]) / (way[i] - way[i - 1] || 1))));
  }

  private follow(dt: number) {
    const { journey, hero, trail, way } = this;
    const step = this.joined ? Math.hypot(hero.x - trail.at(-1)!.x, hero.z - trail.at(-1)!.z) : 0;
    // wer fliegt, lässt die Gruppe zurück; sie wartet
    if (!journey.onFoot || step > 5) this.joined = false;
    if (!this.joined) {
      for (const w of this.walkers) w.speed = 0;
      if (journey.mode === 'foot' && this.far < 9) this.join();
      return;
    }
    if (step > 0.5) { trail.push(hero.clone()); way.push(way.at(-1)! + step); }
    const end = way.at(-1)! + (step > 0.5 ? 0 : step);
    this.walkers.forEach((w, i) => {
      const want = Math.max(0, Math.min(9, (end - GAP[i] - w.s) * 5));
      w.speed += (want - w.speed) * (1 - Math.exp(-dt * 5));
      w.s = Math.min(way.at(-1)!, w.s + w.speed * dt);
      w.off.multiplyScalar(Math.exp(-dt * w.speed * 0.5));
      const p = this.hikers[i].position, x = p.x, z = p.z;
      const back = this.along(Math.max(0, w.s - 1), this.from).clone();
      this.along(w.s + 0.5, this.v);
      const dx = this.v.x - back.x, dz = this.v.z - back.z, l = Math.hypot(dx, dz) || 1, out = Math.min(1, w.s / 5) * SIDE[i];
      this.along(w.s, this.v).add(w.off);
      // seitlich nur so schnell, wie man gehen kann
      w.side.x += ((-dz / l) * out - w.side.x) * (1 - Math.exp(-dt * 2));
      w.side.y += ((dx / l) * out - w.side.y) * (1 - Math.exp(-dt * 2));
      this.v.x += w.side.x;
      this.v.z += w.side.y;
      p.set(this.v.x, this.world.height(this.v.x, this.v.z), this.v.z);
      if (Math.hypot(p.x - x, p.z - z) > 0.002) this.turn(this.hikers[i], p.x - x, p.z - z, dt);
    });
    if (hero.y > this.site!.top + 14 && this.hikers.every((h) => h.position.y > this.site!.top + 12)) this.finish('safe');
  }

  /** Oben angekommen, stellt sich die Gruppe vor die Figur und winkt. */
  private gather(dt: number) {
    const f = this.yaw, { feet } = this.journey;
    this.walkers.forEach((w, i) => {
      const p = this.hikers[i].position, ahead = 3.4, side = i ? 1.5 : -1.5;
      if (this.time < 0.1) w.off.set(feet.x + Math.sin(f) * ahead + Math.cos(f) * side, 0, feet.z - Math.cos(f) * ahead + Math.sin(f) * side);
      const dx = w.off.x - p.x, dz = w.off.z - p.z, d = Math.hypot(dx, dz);
      w.speed = d > 0.15 && this.time < 12 ? Math.min(3.2, d * 2 + 0.4) : 0;
      if (!w.speed) return;
      p.x += (dx / d) * Math.min(d, w.speed * dt);
      p.z += (dz / d) * Math.min(d, w.speed * dt);
      this.turn(this.hikers[i], dx, dz, dt);
    });
  }
  private yaw = 0;

  private turn(f: THREE.Object3D, dx: number, dz: number, dt: number) {
    const off = -Math.atan2(dx, -dz) - f.rotation.y;
    f.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 8));
  }

  update(dt: number, cam: THREE.Camera) {
    this.viewer = cam;
    this.note = '';
    if (this.state === 'gone') return;
    this.time += dt;
    this.hush -= dt;
    this.echo.left -= dt;
    if (this.nobody > 0 && (this.nobody -= dt) <= 0) this.journey.say('Niemand antwortet. Such weiter entlang der Route.', 3.5);
    const { journey } = this;
    if (!this.placed && this.far < 380) {
      // jetzt sind die Bäume geladen: niemand steht in einem Stamm
      this.placed = true;
      for (const h of this.hikers) journey.clear(h.position, 0.6);
      journey.clear(this.post.position, 0.4);
      this.post.position.y = this.world.height(this.post.position.x, this.post.position.z);
    }
    if ((this.state === 'search' && this.trace) || this.state === 'lead') {
      this.used += dt;
      if (this.used >= TIME) return this.finish('late');
    }
    if (this.state === 'lead') return this.follow(dt);
    if (this.state === 'safe') return this.gather(dt);
    if (this.state !== 'search') return;
    if (this.time < 11) this.note = `Eine Gruppe ist im Nebel verschollen. Ihre geplante Route liegt in der Gegend ${this.region}.`;
    else if (journey.mode === 'foot' && this.searching && this.echo.left < -6) this.note = 'Drück H und ruf. Ist die Gruppe in der Nähe, antwortet sie.';
    if ((this.nextLight -= dt) < 0) { this.nextLight = SIGNAL; this.flash = 1.5; }
    if ((this.nextCall -= dt) < 0) { this.nextCall = SIGNAL; this.shout(); }
    if (this.answer > 0 && (this.answer -= dt) <= 0) {
      this.shout();
      this.flash = 1.5;
      this.nextCall = Math.max(this.nextCall, 4);
    }
    if (journey.mode === 'foot' && this.far < 8) {
      this.put('lead');
      this.echo.left = 0;
      this.sound.found();
      this.join();
      journey.say('Gefunden! Die beiden folgen dir. Oben scheint die Sonne.', 6);
    }
  }

  /** Bewegt Figuren und Licht; läuft auch in der Pause leise weiter. */
  animate(dt: number, eye: THREE.Vector3) {
    if (this.state === 'gone') return;
    const { hero, state } = this, near = this.far < 40;
    this.flash = Math.max(0, this.flash - dt);
    this.hikers.forEach((h, i) => {
      const w = this.walkers[i], p = h.position, moving = (state === 'lead' && this.joined) || (state === 'safe' && w.speed > 0);
      if (!moving) { p.y = this.world.height(p.x, p.z); this.turn(h, hero.x - p.x, hero.z - p.z, dt); }
      h.setLight(this.world.near.sunlit(p.x, p.z));
      const wave = state === 'search' ? (i === 0 ? +(this.flash > 0 || this.echo.left > 0 || near) : +near) : state === 'lead' ? +(!moving && near) : +(!moving && this.time < 12);
      h.animate(dt, { speed: moving ? w.speed : 0, riding: false, airborne: false, wind: 0, wave, crouch: state === 'search' && i === 1 && !near ? 0.7 : 0 });
    });
    this.lamp.visible = state === 'search' && this.flash > 0;
    if (!this.lamp.visible) return;
    const p = this.lamp.position.copy(this.hikers[0].position);
    p.y += 2.15;
    const d = p.distanceTo(eye);
    // hinter einer Kuppe bleibt nur ein Schimmer im Nebel
    let free = 1;
    for (let k = 1; k < 24; k++) {
      const f = k / 24;
      if (eye.y + (p.y - eye.y) * f < this.world.height(eye.x + (p.x - eye.x) * f, eye.z + (p.z - eye.z) * f) - 0.5) free = 0.45;
    }
    const pulse = Math.min(1, this.flash * 4, (1.5 - this.flash) * 6), air = !this.journey.onFoot;
    const u = this.lamp.material.uniforms;
    u.uStrong.value = pulse * free * (air ? 0.8 * Math.max(0, 1 - d / 1150) : Math.max(0.3, Math.min(1, 1.25 - d / 260)));
    u.uSize.value = air ? 6 + d * 0.035 : 1.6 + d * 0.06;
  }
}
