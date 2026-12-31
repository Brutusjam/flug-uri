import * as THREE from 'three';
import { figureMaterial } from './figure';
import { TriangleSoup, type V3 } from './mesh';

export type Kind = 'steinbock' | 'gaemse' | 'murmeltier';
/** Kühe weiden nur, gesucht und fotografiert werden sie nicht */
type Beast = Kind | 'kuh';
type P3 = [number, number, number];

const Y = new THREE.Vector3(0, 1, 0);
const ball = new THREE.SphereGeometry(1, 12, 9);

/** Kleiner Baukasten: Ellipsoide und runde Stäbe */
class Clay extends TriangleSoup {
  blob(p: P3, r: P3, c: V3, rx = 0, rz = 0) {
    this.add(ball, new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(...r)), c);
    return this;
  }
  rod(a: P3, b: P3, ra: number, rb: number, c: V3) {
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const len = d.length();
    this.add(new THREE.CylinderGeometry(rb, ra, len, 8, 1), new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()), new THREE.Vector3(1, 1, 1)), c);
    return this;
  }
}

interface Parts {
  body: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  front: THREE.BufferGeometry;
  hind: THREE.BufferGeometry;
  neckAt: P3;
  frontAt: P3;
  hindAt: P3;
  /** Drehung des Halses beim Äsen */
  graze: number;
  scale: number;
  /** Höhe bis zum Kopf in Metern */
  tall: number;
}

/** Steinbock und Gämse haben denselben Bau, mit anderen Farben, Hörnern und Proportionen. */
function hoofed(chamois: boolean, male: boolean): Parts {
  const COAT: V3 = chamois ? [0.57, 0.4, 0.26] : [0.53, 0.44, 0.35];
  const DARK: V3 = chamois ? [0.24, 0.16, 0.12] : [0.32, 0.25, 0.2];
  const PALE: V3 = chamois ? [0.95, 0.88, 0.74] : [0.83, 0.76, 0.65];
  const HORN: V3 = chamois ? [0.14, 0.12, 0.11] : [0.45, 0.37, 0.28];
  const slim = chamois ? 0.86 : 1;
  const body = new Clay()
    .blob([0, 0.74, 0.02], [0.2 * slim, 0.22 * slim, 0.52], COAT)
    .blob([0, 0.76, -0.3], [0.19 * slim, 0.25 * slim, 0.25], COAT)
    .blob([0, 0.79, 0.36], [0.185 * slim, 0.22 * slim, 0.24], COAT)
    .blob([0, 0.62, 0.05], [0.15 * slim, 0.14, 0.42], PALE)
    .blob([0, 0.8, 0.57], [0.09, 0.12, 0.06], PALE)
    .blob([0, 0.86, 0.6], [0.025, 0.07, 0.03], DARK, 0.4);
  if (chamois) body.blob([0, 0.93, 0.04], [0.03, 0.035, 0.5], DARK);

  const neck = new Clay()
    .rod([0, -0.02, 0.04], [0, 0.3, -0.17], 0.14 * slim, 0.08, COAT)
    .blob([0, -0.02, 0.03], [0.145 * slim, 0.16, 0.16], COAT)
    .blob([0, 0.36, -0.22], [0.075, 0.085, 0.11], chamois ? PALE : COAT)
    .rod([0, 0.35, -0.27], [0, 0.27, -0.44], 0.068, 0.044, chamois ? PALE : COAT)
    .blob([0, 0.268, -0.445], [0.045, 0.043, 0.045], chamois ? PALE : DARK)
    .blob([0, 0.282, -0.482], [0.024, 0.018, 0.014], [0.12, 0.1, 0.1]);
  for (const k of [1, -1]) {
    neck.blob([0.105 * k, 0.4, -0.17], [0.055, 0.028, 0.03], COAT, 0, 0.5 * k);
    neck.blob([0.066 * k, 0.375, -0.275], [0.014, 0.018, 0.018], [0.08, 0.06, 0.05]);
    // Gämse: dunkler Zügel vom Horn über das Auge zum Maul
    if (chamois) neck.rod([0.066 * k, 0.4, -0.22], [0.044 * k, 0.29, -0.42], 0.022, 0.014, DARK);
    if (chamois) {
      const p: P3[] = [[0.032, 0.42, -0.22], [0.04, 0.55, -0.235], [0.045, 0.62, -0.225], [0.047, 0.645, -0.19], [0.048, 0.62, -0.155]];
      for (let i = 0; i < 4; i++) neck.rod([p[i][0] * k, p[i][1], p[i][2]], [p[i + 1][0] * k, p[i + 1][1], p[i + 1][2]], 0.016 - i * 0.003, 0.013 - i * 0.003, HORN);
    } else {
      // Bogen nach hinten, beim Bock lang und mit Wülsten
      const n = male ? 13 : 5, R = male ? 0.4 : 0.2, turn = male ? 2.15 : 1.1, w = male ? 0.044 : 0.022;
      const at = (i: number): P3 => {
        const a = (i / n) * turn;
        return [(0.035 + (i / n) * (male ? 0.17 : 0.05)) * k, 0.42 + R * Math.sin(a), -0.235 + R * (1 - Math.cos(a))];
      };
      for (let i = 0; i < n; i++) {
        neck.rod(at(i), at(i + 1), w * (1 - i / (n + 2)), w * (1 - (i + 1) / (n + 2)), HORN);
        if (male && i < n - 2) neck.blob(at(i + 0.5), [w * 1.15 * (1 - i / (n + 1)), 0.016, w * 1.25 * (1 - i / (n + 1))], [0.36, 0.29, 0.22], (i / n) * turn);
      }
    }
  }
  if (!chamois && male) neck.blob([0, 0.2, -0.38], [0.02, 0.06, 0.025], DARK);

  const leg = (thigh: number) =>
    new Clay()
      .blob([0, 0, 0], [0.075 * slim, 0.14, thigh], COAT)
      .rod([0, -0.04, 0], [0, -0.33, 0.015], 0.062 * slim, 0.034, chamois ? DARK : COAT)
      .rod([0, -0.33, 0.015], [0, -0.62, 0], 0.032, 0.026, DARK)
      .blob([0, -0.645, -0.012], [0.036, 0.035, 0.05], [0.13, 0.11, 0.1]);
  return {
    body: body.geometry(), neck: neck.geometry(), front: leg(0.1).geometry(), hind: leg(0.13).geometry(),
    neckAt: [0, 0.86, -0.42], frontAt: [0.105 * slim, 0.67, -0.32], hindAt: [0.11 * slim, 0.67, 0.38],
    graze: -1.95, scale: chamois ? 0.9 : male ? 1.08 : 0.84, tall: chamois ? 1.2 : 1.4,
  };
}

function marmot(): Parts {
  const FUR: V3 = [0.58, 0.44, 0.3], BACK: V3 = [0.42, 0.33, 0.26], PALE: V3 = [0.8, 0.66, 0.46], DARK: V3 = [0.2, 0.15, 0.13];
  const body = new Clay()
    .blob([0, 0.17, 0.05], [0.125, 0.125, 0.23], FUR)
    .blob([0, 0.215, 0.05], [0.1, 0.095, 0.2], BACK)
    .blob([0, 0.13, -0.02], [0.105, 0.1, 0.17], PALE)
    .rod([0, 0.15, 0.24], [0, 0.11, 0.42], 0.04, 0.028, BACK)
    .blob([0, 0.105, 0.43], [0.03, 0.03, 0.05], DARK);
  const neck = new Clay()
    .blob([0, 0.03, -0.05], [0.085, 0.08, 0.1], FUR)
    .blob([0, 0.075, -0.13], [0.07, 0.066, 0.085], BACK)
    .blob([0, 0.052, -0.195], [0.045, 0.04, 0.045], PALE)
    .blob([0, 0.067, -0.238], [0.015, 0.012, 0.01], DARK)
    .blob([0, 0.027, -0.225], [0.012, 0.014, 0.008], [0.97, 0.93, 0.8]);
  for (const k of [1, -1]) {
    neck.blob([0.056 * k, 0.12, -0.09], [0.02, 0.022, 0.012], BACK);
    neck.blob([0.052 * k, 0.092, -0.175], [0.01, 0.013, 0.012], [0.05, 0.04, 0.04]);
  }
  const leg = (r: number) => new Clay().blob([0, 0, 0], [0.045, 0.06, r], FUR).rod([0, -0.03, 0], [0, -0.1, -0.01], 0.03, 0.022, FUR).blob([0, -0.11, -0.025], [0.025, 0.014, 0.042], DARK);
  return {
    body: body.geometry(), neck: neck.geometry(), front: leg(0.05).geometry(), hind: leg(0.075).geometry(),
    neckAt: [0, 0.18, -0.13], frontAt: [0.075, 0.12, -0.11], hindAt: [0.09, 0.12, 0.15],
    graze: -0.75, scale: 1.25, tall: 0.6,
  };
}

/** Braunvieh: graubraun mit hellem Maul und Glocke */
function cow(): Parts {
  const COAT: V3 = [0.58, 0.47, 0.37], DARK: V3 = [0.36, 0.28, 0.23], PALE: V3 = [0.86, 0.8, 0.7], PINK: V3 = [0.88, 0.66, 0.58], HOOF: V3 = [0.16, 0.13, 0.12], BELL: V3 = [0.78, 0.6, 0.25];
  const body = new Clay()
    .blob([0, 1, 0.05], [0.39, 0.43, 0.82], COAT)
    .blob([0, 1.02, -0.48], [0.34, 0.42, 0.36], tone(COAT, 0.94))
    .blob([0, 1.1, 0.6], [0.36, 0.34, 0.34], COAT)
    .blob([0, 0.8, 0.08], [0.33, 0.3, 0.62], tone(COAT, 1.12))
    .blob([0, 0.68, 0.5], [0.16, 0.14, 0.18], PINK)
    .rod([0, 1.3, 0.86], [0, 0.72, 0.97], 0.03, 0.02, COAT)
    .blob([0, 0.62, 0.98], [0.04, 0.13, 0.04], DARK);
  for (const [x, z] of [[0.07, 0.42], [-0.07, 0.42], [0.07, 0.56], [-0.07, 0.56]]) body.rod([x, 0.6, z], [x, 0.52, z], 0.02, 0.015, PINK);
  const neck = new Clay()
    .rod([0, -0.1, 0.12], [0, 0.17, -0.42], 0.31, 0.18, COAT)
    .blob([0, -0.16, -0.12], [0.08, 0.22, 0.26], tone(COAT, 0.92))
    .blob([0, 0.2, -0.5], [0.16, 0.17, 0.17], COAT)
    .rod([0, 0.18, -0.55], [0, 0.03, -0.78], 0.15, 0.105, COAT)
    .blob([0, 0.01, -0.8], [0.125, 0.105, 0.09], PALE)
    .blob([0, 0.035, -0.875], [0.085, 0.05, 0.03], HOOF)
    .blob([0, 0.34, -0.47], [0.09, 0.05, 0.07], PALE)
    // Riemen und Glocke
    .rod([0.16, 0.12, -0.3], [0.1, -0.16, -0.36], 0.024, 0.024, DARK)
    .rod([-0.16, 0.12, -0.3], [-0.1, -0.16, -0.36], 0.024, 0.024, DARK)
    .rod([0, -0.14, -0.36], [0, -0.33, -0.36], 0.05, 0.095, BELL)
    .blob([0, -0.34, -0.36], [0.025, 0.03, 0.025], DARK);
  for (const k of [1, -1]) {
    neck.blob([0.2 * k, 0.24, -0.44], [0.1, 0.05, 0.035], tone(COAT, 0.85), 0, -0.25 * k);
    neck.blob([0.137 * k, 0.2, -0.6], [0.018, 0.026, 0.026], [0.06, 0.05, 0.04]);
    neck.rod([0.09 * k, 0.33, -0.46], [0.25 * k, 0.41, -0.5], 0.034, 0.025, PALE).rod([0.25 * k, 0.41, -0.5], [0.27 * k, 0.55, -0.56], 0.025, 0.008, DARK);
  }
  const leg = (r: number) => new Clay()
    .blob([0, 0, 0], [0.13, 0.24, r], COAT)
    .rod([0, -0.1, 0], [0, -0.45, 0.02], 0.1, 0.058, COAT)
    .rod([0, -0.45, 0.02], [0, -0.78, 0], 0.056, 0.045, DARK)
    .rod([0, -0.77, 0], [0, -0.86, -0.02], 0.055, 0.068, HOOF);
  return {
    body: body.geometry(), neck: neck.geometry(), front: leg(0.16).geometry(), hind: leg(0.22).geometry(),
    neckAt: [0, 1.14, -0.68], frontAt: [0.19, 0.86, -0.5], hindAt: [0.2, 0.86, 0.62],
    graze: -1.2, scale: 1, tall: 1.6,
  };
}
const tone = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

const cache = new Map<string, Parts>();
function parts(kind: Beast, male: boolean) {
  const key = kind + male;
  let p = cache.get(key);
  if (!p) cache.set(key, (p = kind === 'kuh' ? cow() : kind === 'murmeltier' ? marmot() : hoofed(kind === 'gaemse', male)));
  return p;
}
const mat = figureMaterial();
/** Eigenes Licht je Schattenstufe, damit sich Tiere das Material teilen */
const shaded = figureMaterial();
shaded.uniforms.uLight.value = 0.15;

/** Ein Tier mit Haltung und Gang. Ursprung zwischen den Füssen, Blick nach -z. */
export class Animal extends THREE.Group {
  readonly tall: number;
  /** Kopf hoch 1, äsend 0 */
  head = 0;
  /** Blickrichtung des Kopfs relativ zum Körper */
  look = 0;
  speed = 0;
  /** Murmeltier: Männchen machen */
  upright = 0;
  private readonly pose = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private readonly p: Parts;
  private phase = Math.random() * 6;
  private clock = Math.random() * 9;
  private h = 0;
  private l = 0;
  private u = 0;
  private v = 0;

  constructor(readonly kind: Beast, male: boolean) {
    super();
    this.p = parts(kind, male);
    const { p } = this;
    const size = p.scale * (0.93 + Math.random() * 0.14);
    this.scale.setScalar(size);
    this.tall = p.tall * size;
    this.rotation.order = 'YXZ';
    const mesh = (g: THREE.BufferGeometry, to: THREE.Object3D) => {
      const m = new THREE.Mesh(g, mat);
      to.add(m);
      this.meshes.push(m);
    };
    this.add(this.pose);
    mesh(p.body, this.pose);
    this.neck.position.set(...p.neckAt);
    this.neck.rotation.order = 'YXZ';
    this.pose.add(this.neck);
    mesh(p.neck, this.neck);
    for (const [at, geo] of [[p.frontAt, p.front], [p.hindAt, p.hind]] as [P3, THREE.BufferGeometry][])
      for (const k of [1, -1]) {
        const g = new THREE.Group();
        g.position.set(at[0] * k, at[1], at[2]);
        this.pose.add(g);
        mesh(geo, g);
        this.legs.push(g);
      }
  }

  setLight(sunny: boolean) {
    const m = sunny ? mat : shaded;
    if (this.meshes[0].material !== m) for (const x of this.meshes) x.material = m;
  }

  animate(dt: number) {
    const e = (r: number) => 1 - Math.exp(-dt * r);
    this.clock += dt;
    this.h += (this.head - this.h) * e(5);
    this.l += (this.look - this.l) * e(6);
    this.u += (this.upright - this.u) * e(7);
    this.v += (this.speed - this.v) * e(8);
    const small = this.kind === 'murmeltier';
    const run = THREE.MathUtils.smoothstep(this.v, 2.5, 6);
    const go = Math.min(1, this.v / 0.5);
    this.phase += dt * go * (small ? 9 + this.v * 2.4 : 4.5 + this.v * 1.25);
    const chew = Math.sin(this.clock * 5) * 0.035 * (1 - this.h) + Math.sin(this.clock * 1.3) * 0.03;
    this.neck.rotation.set(THREE.MathUtils.lerp(this.p.graze, 0, this.h) + chew + this.u * -0.95 - run * 0.35, this.l * this.h, 0);
    const amp = (0.34 + run * 0.45) * go;
    this.legs.forEach((g, i) => {
      // Schritt über Kreuz, im Galopp schwingen Vorder- und Hinterbeine paarweise
      const cross = Math.sin(this.phase + (i === 0 || i === 3 ? 0 : Math.PI));
      const pair = Math.sin(this.phase * 1.1 + (i < 2 ? 0 : 2.4));
      g.rotation.x = THREE.MathUtils.lerp(cross, pair, run) * amp + (i < 2 ? -0.5 * this.u : -1.2 * this.u);
    });
    this.pose.position.y = run * Math.abs(Math.sin(this.phase * 0.55)) * (small ? 0.05 : 0.16);
    this.pose.rotation.x = run * Math.sin(this.phase * 1.1) * 0.09 + this.u * 1.15;
    this.pose.position.z = this.u * (small ? 0.05 : 0);
    if (this.u > 0.01) this.pose.position.y += this.u * 0.1;
  }
}
