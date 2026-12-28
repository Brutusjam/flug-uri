import * as THREE from 'three';
import { shared } from './shaders';
import type { Sound } from './sound';
import { choices } from './store';
import { LIGHT, SUN } from './world';

type C = [number, number, number];
/** Farben und Licht zu einer Stunde. key und amb sind Anteile des Sonnen- und Schattenlichts am Mittag. */
interface Hour { h: number; key: C; amb: C; low: C; mid: C; top: C; glow: C; hazeHi: C; hazeLo: C; hazeSun: C; cloudA: C; cloudB: C; stars: number; lamp: number }

const DAY: Omit<Hour, 'h'> = {
  key: [1, 1, 1], amb: [1, 1, 1],
  low: [0.93, 0.95, 0.84], mid: [0.6, 0.84, 0.9], top: [0.22, 0.56, 0.84], glow: [0.22, 0.18, 0.1],
  hazeHi: [0.6, 0.8, 0.88], hazeLo: [0.86, 0.93, 0.88], hazeSun: [0.16, 0.09, -0.03],
  cloudA: [0.74, 0.85, 0.91], cloudB: [1, 0.985, 0.94], stars: 0, lamp: 0,
};
const NIGHT: Omit<Hour, 'h'> = {
  key: [0.42, 0.53, 0.76], amb: [0.52, 0.6, 0.75],
  low: [0.22, 0.35, 0.5], mid: [0.13, 0.24, 0.43], top: [0.05, 0.12, 0.29], glow: [0.1, 0.13, 0.17],
  hazeHi: [0.17, 0.28, 0.44], hazeLo: [0.23, 0.35, 0.49], hazeSun: [0.04, 0.05, 0.07],
  cloudA: [0.13, 0.22, 0.36], cloudB: [0.36, 0.46, 0.6], stars: 1, lamp: 1,
};
/** Sonne unter dem Horizont: fast nur Himmelslicht, hier wechseln Sonne und Mond unbemerkt */
const DIM = { key: [0.24, 0.28, 0.42] as C, amb: [0.56, 0.6, 0.84] as C };
const HOURS: Hour[] = [
  { h: 0, ...NIGHT },
  { h: 4.4, ...NIGHT },
  { h: 5, ...NIGHT, ...DIM, low: [0.55, 0.5, 0.56], mid: [0.3, 0.4, 0.56], top: [0.1, 0.2, 0.41], hazeHi: [0.3, 0.38, 0.54], hazeLo: [0.42, 0.45, 0.56], stars: 0.6 },
  { h: 5.8, key: [0.55, 0.42, 0.4], amb: [0.74, 0.74, 0.86], low: [1, 0.76, 0.58], mid: [0.66, 0.69, 0.78], top: [0.24, 0.4, 0.65], glow: [0.36, 0.18, 0.08], hazeHi: [0.52, 0.59, 0.73], hazeLo: [0.8, 0.72, 0.7], hazeSun: [0.18, 0.08, 0], cloudA: [0.48, 0.5, 0.64], cloudB: [1, 0.76, 0.64], stars: 0.05, lamp: 0.6 },
  { h: 7, key: [1.06, 0.87, 0.66], amb: [0.84, 0.88, 1], low: [1, 0.91, 0.7], mid: [0.68, 0.84, 0.87], top: [0.27, 0.55, 0.8], glow: [0.34, 0.22, 0.08], hazeHi: [0.63, 0.76, 0.85], hazeLo: [0.95, 0.9, 0.79], hazeSun: [0.2, 0.1, -0.03], cloudA: [0.71, 0.76, 0.87], cloudB: [1, 0.94, 0.81], stars: 0, lamp: 0 },
  { h: 9.5, ...DAY },
  { h: 16.5, ...DAY },
  { h: 18.4, ...DAY, key: [1.06, 0.92, 0.74], amb: [0.93, 0.93, 1], low: [1, 0.9, 0.69], mid: [0.68, 0.82, 0.86], glow: [0.32, 0.21, 0.08], hazeLo: [0.95, 0.9, 0.78], hazeSun: [0.2, 0.1, -0.04], cloudB: [1, 0.95, 0.83] },
  { h: 19.8, key: [1.26, 0.72, 0.48], amb: [0.84, 0.78, 0.92], low: [1, 0.73, 0.47], mid: [0.87, 0.71, 0.71], top: [0.32, 0.45, 0.73], glow: [0.42, 0.18, 0.02], hazeHi: [0.68, 0.64, 0.78], hazeLo: [0.92, 0.75, 0.67], hazeSun: [0.2, 0.06, -0.08], cloudA: [0.62, 0.53, 0.7], cloudB: [1, 0.75, 0.57], stars: 0, lamp: 0.5 },
  { h: 20.4, key: [0.9, 0.42, 0.4], amb: [0.74, 0.69, 0.86], low: [0.98, 0.66, 0.52], mid: [0.68, 0.58, 0.7], top: [0.22, 0.34, 0.62], glow: [0.36, 0.14, 0.05], hazeHi: [0.5, 0.5, 0.69], hazeLo: [0.74, 0.62, 0.66], hazeSun: [0.18, 0.05, -0.02], cloudA: [0.42, 0.4, 0.58], cloudB: [0.96, 0.62, 0.58], stars: 0.1, lamp: 0.9 },
  { h: 21.1, ...NIGHT, ...DIM, low: [0.5, 0.45, 0.56], mid: [0.27, 0.36, 0.55], top: [0.09, 0.18, 0.39], hazeHi: [0.28, 0.36, 0.53], hazeLo: [0.38, 0.42, 0.55], stars: 0.6 },
  { h: 21.8, ...NIGHT },
  { h: 24, ...NIGHT },
];
/** Sonnenbahn: Stunde, Höhe über dem Horizont in Grad, Himmelsrichtung in Grad. Um 15.5 Uhr steht sie wie im Entwurf der Welt. */
const PATH = [[5, -1.5, 100], [5.8, 2, 102], [7, 12, 107], [9.5, 34, 125], [12.5, 52, 185], [15.5, (Math.asin(SUN.y) * 180) / Math.PI, (Math.atan2(SUN.x, -SUN.z) * 180) / Math.PI + 360], [18.4, 17, 280], [19.8, 6.5, 281], [20.4, 3, 281], [21.1, -1.5, 281]];
const MOON = new THREE.Vector3(0.52, 0.68, 0.5).normalize();

/** cover Wolkendecke, dim Verdunkelung, haze Dunst, fog Nebeldichte, rain Niederschlag, line Schneegrenze, wet Nässe, wind, clear Föhnhimmel, storm Blitze */
interface Air { cover: number; dim: number; haze: number; fog: number; rain: number; line: number; wet: number; wind: number; clear: number; storm: number }
const FAIR: Air = { cover: 0, dim: 0, haze: 1, fog: 0, rain: 0, line: 3200, wet: 0, wind: 1, clear: 0, storm: 0 };
const AIR = {
  sonne: FAIR,
  regen: { ...FAIR, cover: 1, dim: 0.14, haze: 2.1, rain: 0.75, line: 2300, wet: 1, wind: 1.3 },
  gewitter: { ...FAIR, cover: 1, dim: 0.3, haze: 1.7, rain: 1, line: 2700, wet: 1, wind: 2.4, storm: 1 },
  nebel: { ...FAIR, haze: 0.9, fog: 1, wind: 0.4 },
  schnee: { ...FAIR, cover: 0.62, dim: 0.02, haze: 1.3, rain: 0.6, line: 950, wet: 0.5, wind: 0.8 },
  foehn: { ...FAIR, haze: 0.3, clear: 1, wind: 2.8 },
} satisfies Record<string, Air>;
export type Sky = keyof typeof AIR;
const NAMES: Record<Sky, string> = { sonne: 'Sonne', regen: 'Regen', gewitter: 'Gewitter', nebel: 'Talnebel', schnee: 'Schnee in der Höhe', foehn: 'Föhn' };
/** Was von selbst auf was folgt */
const NEXT: Record<Sky, Sky[]> = {
  sonne: ['regen', 'nebel', 'foehn', 'gewitter', 'schnee'], regen: ['sonne', 'schnee', 'nebel'], gewitter: ['sonne', 'regen'],
  nebel: ['sonne'], schnee: ['sonne'], foehn: ['regen', 'sonne'],
};
const TIMES = { morgen: ['Morgen', 6.9], tag: ['Tag', 15.5], abend: ['Alpenglühen', 19.9], nacht: ['Nacht', 23] } as const;
export type Time = keyof typeof TIMES;

const FOG_TOP = 790;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);

/** Wetter und Tageszeit: rein für Bild und Ton, der Flug bleibt immer gleich. */
export class Weather {
  /** Feste Wahl oder null: wechselt von selbst */
  sky: Sky | null = null;
  time: Time | null = null;
  now: Sky = 'sonne';
  hour = 10;
  /** Ort eines Blitzes; wird vom Himmel gezeichnet */
  onBolt = (_far: number) => {};
  private readonly from: Air = { ...FAIR };
  readonly air: Air = { ...FAIR };
  private blend = 1;
  private span = 1;
  private left = 260;
  private bolt = 6;
  private flash = 0;
  private bow = 0;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly sound: Sound, skies: HTMLElement, times: HTMLElement) {
    choices(skies, 'weather', [['', 'Wechselt von selbst'], ...Object.entries(NAMES)], (v) => this.choose((v || null) as Sky | null), 'uri-wetter');
    choices(times, 'daytime', [['', 'Läuft langsam'], ...Object.entries(TIMES).map(([k, [t]]): [string, string] => [k, t])], (v) => { this.time = (v || null) as Time | null; }, 'uri-tageszeit');
    // gespeicherte Wahl gilt sofort
    if (this.time) this.hour = TIMES[this.time][1];
    this.blend = 1;
    Object.assign(this.air, AIR[this.now]);
    this.update(0, false);
  }

  choose(sky: Sky | null) {
    this.sky = sky;
    if (sky) this.turn(sky, 2.5);
    else this.left = 120;
  }
  private turn(sky: Sky, span: number) {
    if (sky === this.now) return;
    Object.assign(this.from, this.air);
    this.now = sky;
    this.blend = 0;
    this.span = span;
    this.left = 230 + Math.random() * 170;
  }

  /** Dichtes Nebelmeer einer Aufgabe bis zu dieser Höhe; 0 = keines, 1 = ganz da */
  private seaTop = FOG_TOP;
  private sea = 0;
  private lifting = 0;
  veil(top: number) {
    this.seaTop = top;
    this.sea = 1;
    this.lifting = 0;
  }
  /** Das Nebelmeer löst sich in so vielen Sekunden auf. */
  lift(seconds: number) { this.lifting = 1 / seconds; }
  /** Wie dicht der Nebel um das Auge ist, und seine Obergrenze; für die Beschriftung */
  get mist() { return { deep: this.sea * this.murk, top: this.sea > 0.5 ? this.seaTop : -Infinity }; }
  private murk = 0;

  /** `dt` in Sekunden; `playing`: nur dann vergeht die Zeit von selbst */
  update(dt: number, playing: boolean, eye = 2000) {
    if (this.time) {
      const way = (TIMES[this.time][1] - this.hour + 24) % 24;
      if (way > 0.001) this.hour = (this.hour + Math.min(way, dt * Math.max(0.6, Math.min(8, way * 1.6)))) % 24;
    } else if (playing) {
      // ein Tag dauert 30 Minuten, die Nacht davon knapp 5
      const night = this.hour > 21.3 || this.hour < 4.7;
      this.hour = (this.hour + dt / (night ? 38 : 91)) % 24;
    }
    if (playing && !this.sky && (this.left -= dt) < 0) {
      const all = NEXT[this.now];
      this.turn(all[Math.floor(Math.random() * all.length)], 28);
    }
    const { air, from } = this;
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.span);
      const k = ease(this.blend), to: Air = AIR[this.now];
      for (const n of Object.keys(to) as (keyof Air)[]) air[n] = mix(from[n], to[n], k);
    }
    this.sea = Math.max(0, this.sea - dt * this.lifting);
    const sea = this.sea / (this.sea + air.fog * (1 - this.sea) || 1), top = mix(FOG_TOP, this.seaTop, sea);
    this.murk = Math.max(air.fog, ease(this.sea)) * Math.max(0, Math.min(1, (top + mix(40, 16, sea) - eye) / mix(90, 44, sea)));
    this.paint(this.murk, sea, top);
    this.thunder(dt, playing);
    // Regenbogen, wenn nach dem Regen die Sonne durchkommt
    const { el } = LIGHT;
    const show = air.rain > 0.04 && air.cover < 0.93 && air.line > 1500 && el > 0.12 && el < 0.72 && !(this.hour > 20 || this.hour < 6) ? 1 : 0;
    this.bow += (show - this.bow) * Math.min(1, dt * (show ? 0.8 : 0.12));
    shared.uSkyFx.value.z = this.bow;
  }

  private thunder(dt: number, playing: boolean) {
    if (this.air.storm > 0.6 && playing && (this.bolt -= dt) < 0) {
      this.bolt = 9 + Math.random() * 13;
      const far = 1500 + Math.random() * 3500;
      if (!this.calm) { this.flash = 1; this.onBolt(far); }
      this.sound.thunder(Math.min(5, 0.8 + far / 900), 1.15 - far / 7000);
    }
    this.flash = Math.max(0, this.flash - dt * 2.2);
    if (this.flash > 0) {
      const f = this.flash * this.flash * 0.55;
      shared.uAmb.value.addScalar(f);
      for (const u of [shared.uSkyLow, shared.uSkyMid, shared.uSkyTop, shared.uHazeHi, shared.uHazeLo]) u.value.addScalar(f * 0.22);
    }
  }

  /** `murk`: 1 = mitten im Talnebel, die Sonne dringt kaum durch */
  private paint(murk: number, sea: number, top0: number) {
    const { hour: h, air } = this;
    let i = 1;
    while (HOURS[i].h < h) i++;
    const a = HOURS[i - 1], b = HOURS[i], k = ease((h - a.h) / (b.h - a.h));
    const c = (n: 'key' | 'amb' | 'low' | 'mid' | 'top' | 'glow' | 'hazeHi' | 'hazeLo' | 'hazeSun' | 'cloudA' | 'cloudB') => a[n].map((v, j) => mix(v, b[n][j], k)) as C;
    const lum = ([r, g, l]: C) => 0.3 * r + 0.55 * g + 0.15 * l;
    const stars = mix(a.stars, b.stars, k), lamp = mix(a.lamp, b.lamp, k);
    const dark = 1 - air.dim * (1 - 0.7 * stars);
    // unter einer Wolkendecke wird alles grauer und das Licht weich
    const grey = (v: C, amount: number, tint: C, scale = 1) => { const l = lum(v) * scale; return v.map((x, j) => mix(x, l * tint[j], amount) * dark) as C; };
    const COOL: C = [0.93, 1, 1.07];
    const amb = c('amb'), key = c('key'), cover = air.cover, dull = cover * (1 - 0.6 * stars);
    shared.uAmb.value.set(...grey(amb, cover * 0.45, [1.12, 1.03, 0.94], 1.18 + 0.25 * stars));
    // auch ein Gewitter am Abend bleibt hell genug zum Spielen
    const bright = Math.max(1, 0.66 / lum(shared.uAmb.value.toArray() as C));
    shared.uAmb.value.multiplyScalar(1 + (bright - 1) * (1 - stars));
    const soft = amb.map((v, j) => v * [0.62, 0.66, 0.82][j]) as C;
    shared.uKey.value.set(...(key.map((v, j) => mix(v, Math.min(v, soft[j]), Math.max(cover * (0.9 - 0.45 * stars), murk * 0.75)) * dark * (1 + 0.05 * air.clear)) as C));
    const mid = c('mid'), top = c('top');
    shared.uSkyLow.value.set(...grey(c('low'), dull * 0.9, COOL, 0.86));
    shared.uSkyMid.value.set(...grey(mid, dull * 0.9, COOL, 0.86));
    shared.uSkyTop.value.set(...grey(top.map((v, j) => mix(v, mid[j], cover * 0.55) * (1 - air.clear * [0.35, 0.16, 0.04][j])) as C, dull * 0.9, COOL));
    shared.uSkySun.value.set(...(c('glow').map((v) => v * (1 - cover * 0.92) * (1 - murk * 0.6)) as C));
    shared.uHazeHi.value.set(...grey(c('hazeHi'), dull * 0.8, COOL, 0.95));
    shared.uHazeLo.value.set(...grey(c('hazeLo'), dull * 0.8, COOL, 0.88));
    shared.uHazeSun.value.set(...(c('hazeSun').map((v) => v * (1 - cover)) as C));
    shared.uCloudA.value.set(...grey(c('cloudA'), dull * 0.8, COOL, 0.86));
    shared.uCloudB.value.set(...grey(c('cloudB'), dull * 0.8, COOL, 0.86));
    shared.uAir.value.set(air.haze, Math.max(air.fog, ease(this.sea)) * mix(mix(0.0075, 0.03, sea), mix(0.0017, 0.021, sea), murk), top0, cover);
    shared.uSoft.value = mix(26, 11, sea);
    shared.uSkyFx.value.set(stars, 1 - cover, shared.uSkyFx.value.z, air.clear);
    shared.uGround.value.set(air.line, air.wet, air.wind, Math.max(lamp, air.dim * 1.6));

    // Sonne oder Mond
    const s = shared.uSun.value;
    if (h > 21.1 || h < 5) {
      s.copy(MOON);
      LIGHT.el = Math.asin(MOON.y);
      LIGHT.side = 0.8;
    } else {
      let j = 1;
      while (j < PATH.length - 1 && PATH[j][0] < h) j++;
      const p = PATH[j - 1], q = PATH[j], t = (h - p[0]) / (q[0] - p[0]);
      const el = (mix(p[1], q[1], t) * Math.PI) / 180, az = (mix(p[2], q[2], t) * Math.PI) / 180;
      s.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      LIGHT.el = el;
      LIGHT.side = ease(Math.max(0, Math.min(1, (250 - mix(p[2], q[2], t)) / 120)));
    }
    shared.uSunAt.value.set(LIGHT.el, LIGHT.side);
  }

  /** Geräusche auf der Höhe der Zuhörenden */
  listen(y: number, riding: boolean) {
    const { air } = this;
    const wet = air.rain * (1 - Math.max(0, Math.min(1, (y - air.line + 60) / 200)));
    this.sound.ambience(wet, Math.max(0, (air.wind - 1) / 1.8) + (riding ? 0.12 : 0));
  }
}
