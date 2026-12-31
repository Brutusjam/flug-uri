import * as THREE from 'three';
import { TriangleSoup, type V3 } from './mesh';
import { Sculpt, curve, gauss, mixTo, smooth, type P3 } from './sculpt';
import { common, shared } from './shaders';

export interface Look {
  skin: V3; hair: V3; hairLight: V3; jacket: V3; trim: V3; trousers: V3; boots: V3;
  /** Offenes, welliges Haar bis zur Schulter */
  long?: boolean;
  /** Rucksack: Stoff und Zipfel */
  pack?: { cloth: V3; pull: V3; size: number };
  /** Schulterpasse der Jacke, Reissverschluss, Hemd darunter */
  yoke: V3; zip: V3; shirt: V3; laces: V3;
  /** Verstärkte Knie oder Taschen auf den Oberschenkeln */
  knees?: V3; cargo?: boolean;
  eyes: V3;
  /** Erwachsen: längeres Gesicht, kleinere Augen */
  adult?: boolean;
  bare?: boolean;
  /** Wuschelkopf */
  curly?: boolean;
}
/** Ina, etwa zwölf: braune Wellen bis zur Schulter, petrolfarbene Jacke, senfgelber Rucksack */
export const INA: Look = {
  skin: [0.95, 0.75, 0.62], hair: [0.4, 0.26, 0.16], hairLight: [0.62, 0.43, 0.28], jacket: [0.13, 0.41, 0.42], yoke: [0.12, 0.27, 0.32], zip: [0.85, 0.6, 0.16], shirt: [0.16, 0.43, 0.48],
  trim: [0.95, 0.88, 0.72], trousers: [0.32, 0.35, 0.47], boots: [0.46, 0.28, 0.17], laces: [0.92, 0.65, 0.18], long: true, pack: { cloth: [0.82, 0.56, 0.15], pull: [0.25, 0.27, 0.3], size: 0.9 }, eyes: [0.33, 0.2, 0.11], knees: [0.21, 0.2, 0.23],
};
/** Julian, gleich alt: hellbrauner Wuschelkopf, orange Jacke, blauer Rucksack */
export const JULIAN: Look = {
  skin: [0.95, 0.73, 0.59], hair: [0.52, 0.33, 0.17], hairLight: [0.82, 0.58, 0.33], jacket: [0.88, 0.32, 0.13], yoke: [0.5, 0.17, 0.14], zip: [0.17, 0.27, 0.37], shirt: [0.33, 0.55, 0.66],
  trim: [0.95, 0.88, 0.72], trousers: [0.36, 0.36, 0.22], boots: [0.33, 0.21, 0.15], laces: [0.62, 0.43, 0.27], pack: { cloth: [0.17, 0.32, 0.43], pull: [0.93, 0.42, 0.14], size: 1 }, eyes: [0.24, 0.5, 0.68], curly: true, cargo: true,
};
export const CHILD: Look = {
  skin: [0.94, 0.75, 0.62], hair: [0.8, 0.58, 0.28], hairLight: [0.88, 0.67, 0.36], jacket: [0.98, 0.76, 0.18], yoke: [0.93, 0.56, 0.14], zip: [0.16, 0.5, 0.62], shirt: [0.95, 0.93, 0.86],
  trim: [0.98, 0.95, 0.86], trousers: [0.16, 0.5, 0.62], boots: [0.94, 0.75, 0.62], laces: [1, 1, 1], eyes: [0.2, 0.42, 0.62], bare: true,
};
export const PARENT: Look = {
  skin: [0.85, 0.64, 0.5], hair: [0.2, 0.14, 0.11], hairLight: [0.28, 0.19, 0.14], jacket: [0.25, 0.5, 0.62], yoke: [0.16, 0.31, 0.43], zip: [0.93, 0.9, 0.8], shirt: [0.85, 0.82, 0.74],
  trim: [0.93, 0.9, 0.8], trousers: [0.5, 0.42, 0.32], boots: [0.28, 0.2, 0.16], laces: [0.7, 0.55, 0.38], eyes: [0.3, 0.22, 0.14], adult: true, cargo: true,
};

/** Die Verirrten im Nebel: eine Frau und ein Mann in kräftigen Farben */
export const HIKERS: Look[] = [
  { skin: [0.93, 0.72, 0.58], hair: [0.36, 0.2, 0.12], hairLight: [0.56, 0.34, 0.2], jacket: [0.8, 0.2, 0.2], yoke: [0.5, 0.13, 0.17], zip: [0.95, 0.88, 0.7], shirt: [0.93, 0.85, 0.7],
    trim: [0.95, 0.88, 0.72], trousers: [0.3, 0.33, 0.4], boots: [0.4, 0.26, 0.17], laces: [0.9, 0.3, 0.2], eyes: [0.28, 0.4, 0.3], long: true, adult: true, pack: { cloth: [0.2, 0.42, 0.46], pull: [0.95, 0.75, 0.2], size: 1.05 } },
  { skin: [0.8, 0.58, 0.44], hair: [0.3, 0.27, 0.25], hairLight: [0.5, 0.47, 0.44], jacket: [0.93, 0.7, 0.15], yoke: [0.35, 0.38, 0.4], zip: [0.25, 0.28, 0.3], shirt: [0.4, 0.52, 0.42],
    trim: [0.93, 0.9, 0.8], trousers: [0.42, 0.36, 0.28], boots: [0.27, 0.2, 0.16], laces: [0.7, 0.55, 0.38], eyes: [0.3, 0.22, 0.14], adult: true, cargo: true, pack: { cloth: [0.55, 0.24, 0.16], pull: [0.9, 0.85, 0.7], size: 1.15 } },
];

/** Kopfform: Einheitskugel zu Gesicht mit Kinn, Wangen, Nase und Augenhöhlen */
function skull(adult: boolean) {
  const long = adult ? 1.07 : 1;
  const at = (x: number, y: number, z: number): P3 => {
    const low = smooth(-y, 0.05, 1), front = smooth(-z, 0, 0.7);
    const w = 1 - low * (adult ? 0.26 : 0.31) * (0.55 + 0.45 * front) + 0.05 * gauss(y + 0.28, 0.25) * front;
    let d = z * 0.113;
    d -= front * (0.017 * gauss(x, 0.1) * gauss(y + 0.17, 0.1) + 0.007 * gauss(x, 0.09) * gauss(y + 0.02, 0.2));
    d += front * 0.0055 * (gauss(x - 0.38, 0.2) + gauss(x + 0.38, 0.2)) * gauss(y + 0.02, 0.17);
    d -= front * (0.004 * gauss(x, 0.22) * gauss(y + 0.52, 0.12) + 0.011 * gauss(x, 0.28) * gauss(y + 0.84, 0.2));
    d *= 1 - low * 0.12 * (1 - front);
    return [x * 0.11 * w, 0.115 + y * 0.125 * (y < 0 ? long : 1), d];
  };
  /** Punkt auf dem Gesicht mit gegebenem x und y */
  const face = (x: number, y: number, lift: number): P3 => {
    let sx = x / 0.11, sy = (y - 0.115) / 0.125, p: P3 = [0, 0, 0];
    for (let i = 0; i < 9; i++) {
      p = at(sx, sy, -Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy)));
      sx += (x - p[0]) / 0.11; sy += (y - p[1]) / 0.125;
    }
    return [x, y, p[2] - lift];
  };
  /** Richtung: a rund um den Kopf (0 vorne, positiv zur Seite +x), b vom Scheitel nach unten */
  const dir = (a: number, b: number, lift: number): P3 => {
    const u: P3 = [Math.sin(b) * Math.sin(a), Math.cos(b), -Math.sin(b) * Math.cos(a)], p = at(...u);
    return [p[0] + u[0] * lift, p[1] + u[1] * lift, p[2] + u[2] * lift];
  };
  return { at, face, dir };
}

export const figureMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { ...shared, uLight: { value: 1 } },
    vertexShader: `attribute vec3 color; varying vec3 vP, vN, vC; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: common + /* glsl */ `
varying vec3 vP, vN, vC;
uniform float uLight;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  float l = uLight * cloudShadow(vP.xz);
  float k = smoothstep(.02, .14, dot(N, uSun)) * l;
  float rim = pow(1. - max(dot(N, V), 0.), 3.) * (.10 + .30 * k) * smoothstep(-.3, .4, N.y + .2);
  vec3 c = mix((vC * vec3(.76, .73, .80) + vec3(.01, .015, .03)) * uAmb, vC * vec3(1.12, 1.05, .92) * uKey, k) + vec3(1., .93, .75) * uKey * rim;
  gl_FragColor = vec4(finish(haze(c, vP)), 1.);
}`,
  });

/** Längen: Hüfte zum Knie, Knie zum Knöchel, Knöchel zum Boden */
const THIGH = 0.33, ANKLE = 0.25, SOLE = 0.12;

/** Gedämpfte Feder für alles, was nachschwingt */
class Spring {
  x = 0;
  private v = 0;
  constructor(private readonly k: number, private readonly d: number) {}
  step(dt: number, to: number) {
    // kleine Schritte, damit die Feder auch bei wenig Bildern pro Sekunde ruhig bleibt
    const n = Math.ceil(Math.min(dt, 0.1) / 0.012), h = Math.min(dt, 0.1) / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      this.v += ((to - this.x) * this.k - this.v * this.d) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v: number) { this.v += v; }
}

const e1 = new THREE.Euler(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
const a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), a3 = new THREE.Vector3(), a4 = new THREE.Vector3();

export interface Pose {
  /** Tempo am Boden in m/s */
  speed: number;
  riding: boolean;
  airborne: boolean;
  /** Fahrtwind und Neigung im Flug, 0 bis 1 */
  wind: number;
  /** Arme hoch und winken, 0 bis 1 */
  wave?: number;
  /** Geduckt schleichen, 0 bis 1 */
  crouch?: number;
}

/** Bewegliche Figur, 1.50 m gross. Ursprung zwischen den Füssen, Blick nach -z. */
export class Figure extends THREE.Group {
  private readonly mat = figureMaterial();
  private readonly decal = figureMaterial();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms: [THREE.Group, THREE.Group][] = [];
  private readonly legs: [THREE.Group, THREE.Group][] = [];
  private readonly hair: THREE.Group[] = [];
  private readonly feet: THREE.Group[] = [];
  private readonly pack = new THREE.Group();
  /** Strähnen am Kopf, schwingen leicht nach */
  private readonly locks = new THREE.Group();
  private eyes!: THREE.Mesh;
  private brows!: THREE.Mesh;
  private lips!: THREE.Mesh;
  private laugh!: THREE.Mesh;
  private blink = 2;
  /** Schrittfolge, eine Einheit sind zwei Schritte */
  private phase = 0;
  private clock = 0;
  private stride = 0;
  /** Gewicht auf dem rechten (1) oder linken Bein (-1) */
  private weight = 0;
  private readonly rest = { side: 0.8, next: 3 };
  private readonly look = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, next: 1 };
  private readonly act = { kind: '' as '' | 'strap' | 'shade' | 'reach', time: 0, long: 0, next: 5, on: 0 };
  private readonly sink = new Spring(190, 15);
  private readonly drag = new Spring(120, 9);
  private readonly tilt = new Spring(70, 9);
  private joy = 0;
  private push = 0;
  private heading = 0;
  private turn = 0;
  private wasAir = false;
  private readonly packed: boolean;
  private ride = 0;
  private air = 0;
  private blow = 0;
  private hail = 0;
  private duck = 0;

  constructor(look: Look) {
    super();
    this.packed = !!look.pack;
    const { skin: SKIN, hair: HAIR, hairLight: LIGHT, jacket: JACKET, yoke: YOKE, zip: ZIP, shirt: SHIRT, trousers: TROUSERS, boots: BOOTS } = look;
    const dark = (c: V3, k = 0.72): V3 => [c[0] * k, c[1] * k, c[2] * k];
    this.decal.uniforms = this.mat.uniforms;
    Object.assign(this.decal, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    const mesh = (s: TriangleSoup, parent: THREE.Object3D, painted = false) => {
      const m = new THREE.Mesh(s.geometry(), painted ? this.decal : this.mat);
      m.renderOrder = painted ? 1 : 0;
      m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    const both = [1, -1];
    this.hips.position.y = 0.72;
    this.add(this.hips);
    mesh(new Sculpt().loft([[-0.1, 0.09, 0.085], [-0.06, 0.135, 0.105], [0, 0.142, 0.108], [0.06, 0.128, 0.098]], TROUSERS), this.hips);

    // Jacke mit Taille, Schultern, Falten, Kragen, Reissverschluss und Taschen
    this.torso.position.y = 0.04;
    this.hips.add(this.torso);
    const t = new Sculpt();
    const coat = [[-0.045, 0.16, 0.122], [0, 0.155, 0.118], [0.07, 0.138, 0.105], [0.14, 0.133, 0.1], [0.22, 0.142, 0.104], [0.29, 0.147, 0.1], [0.34, 0.122, 0.083], [0.375, 0.07, 0.062], [0.39, 0.05, 0.05]];
    t.loft(coat, (u, v) => { const y = curve(coat, v)[0], a = u * Math.PI * 2; return v < 0.05 ? dark(JACKET, 0.8) : y > 0.235 + 0.02 * Math.abs(Math.sin(a)) ? YOKE : JACKET; }, 40, (a, v) => 0.016 * Math.sin(a * 3 + v * 19) * gauss(v - 0.32, 0.2) + 0.012 * Math.sin(a * 5 - v * 12) * (1 - v), 8);
    const front = (x: number, y: number, lift = 0.002): P3 => {
      const i = (y + 0.045) / 0.435;
      let lo = 0, hi = 1;
      for (let n = 0; n < 16; n++) { const m = (lo + hi) / 2; curve(coat, m)[0] < y ? (lo = m) : (hi = m); }
      const [, rx, rz] = curve(coat, i < 0 ? 0 : lo);
      return [x, y, -rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) - lift];
    };
    t.cord([front(0, -0.04), front(0, 0.08), front(0, 0.2), front(0, 0.32), front(0, 0.36, 0.006)], 0.0055, ZIP, 24);
    t.pebble(front(0, 0.315, 0.008), [0.006, 0.014, 0.004], look.pack?.pull ?? ZIP, 1, 8);
    for (const k of both) {
      // schräge Taschen mit Reissverschluss
      t.cord([front(0.068 * k, 0.125), front(0.08 * k, 0.08), front(0.092 * k, 0.035)], 0.0048, ZIP, 14);
      t.pebble(front(0.072 * k, 0.108, 0.007), [0.005, 0.013, 0.004], look.pack?.pull ?? ZIP, 1, 8);
      // offener Kragen, geht in die Kapuze über
      t.strand([[0.006 * k, 0.335, -0.088], [0.045 * k, 0.366, -0.08], [0.083 * k, 0.392, -0.03], [0.083 * k, 0.396, 0.035], [0.03 * k, 0.392, 0.075]], (q) => 0.028 * Math.sqrt(Math.max(0, 1 - (1 - q) ** 5)), () => 0.0095, (u) => (Math.sin(u * Math.PI * 2) > 0.2 ? JACKET : dark(JACKET, 0.78)), [0, 0.36, 0], 22, 12);
    }
    t.loft([[0.35, 0.05, 0.05], [0.4, 0.043, 0.043, 0, 0.004], [0.47, 0.04, 0.042, 0, 0.006], [0.51, 0.045, 0.05]], (_, v) => mixTo(SKIN, dark(SKIN, 0.86), v), 16);
    t.loft([[0.35, 0.056, 0.056], [0.385, 0.052, 0.052], [0.412, 0.05, 0.051], [0.418, 0.045, 0.046]], SHIRT, 20, (a, v) => 0.02 * Math.sin(a * 6 + v * 5));
    // Kapuze, liegt im Nacken
    t.face((u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI, x = Math.sin(b) * Math.sin(a), y = Math.cos(b), z = -Math.sin(b) * Math.cos(a);
      return [x * 0.112, 0.352 + y * 0.052 - 0.03 * x * x + 0.004 * Math.sin(x * 14 + y * 5), 0.082 + z * 0.062 * (1 + 0.15 * y)];
    }, () => [0, 0.345, 0.08], 32, 20, (_, v) => (v < 0.18 ? dark(JACKET, 0.75) : JACKET));
    if (look.pack) {
      const { cloth, pull, size: z } = look.pack, seam = dark(cloth, 0.68);
      const P = (x: number, y: number, d: number): P3 => [x * z, 0.15 + y * z, 0.1 + d * z];
      const bag = new Sculpt();
      bag.face((u, v) => {
        const a = u * Math.PI * 2, b = v * Math.PI, f = (q: number, e: number) => Math.sign(q) * Math.abs(q) ** e, y = f(Math.cos(b), 0.72);
        const w = f(Math.sin(b), 0.5) * (1 - 0.12 * smooth(y, 0.1, 1));
        return P(0.112 * f(Math.sin(a), 0.62) * w, y * 0.172, 0.055 - 0.068 * f(Math.cos(a), 0.7) * w * (1 - 0.2 * smooth(y, -0.2, 1)));
      }, () => P(0, 0, 0.05), 40, 30, cloth);
      bag.pebble(P(0, -0.065, 0.117), [0.082 * z, 0.078 * z, 0.026 * z], mixTo(cloth, [1, 1, 1], 0.05), 0.55, 26);
      const line = (pts: number[][], w: number, c: V3) => bag.cord(pts.map(([x, y, d]) => P(x, y, d)), w, c, 20);
      line([[-0.068, -0.02, 0.141], [0, -0.018, 0.145], [0.068, -0.02, 0.141]], 0.0045, seam);
      line([[-0.098, -0.02, 0.09], [-0.09, 0.08, 0.098], [-0.05, 0.138, 0.092], [0, 0.15, 0.088], [0.05, 0.138, 0.092], [0.09, 0.08, 0.098], [0.098, -0.02, 0.09]], 0.004, seam);
      line([[-0.026, 0.165, 0.05], [-0.018, 0.196, 0.05], [0.018, 0.196, 0.05], [0.026, 0.165, 0.05]], 0.0065, seam);
      bag.pebble(P(-0.06, -0.038, 0.148), [0.006, 0.02, 0.005], pull, 0.8, 8);
      bag.pebble(P(0.094, 0.02, 0.1), [0.006, 0.019, 0.005], pull, 0.8, 8);
      for (const k of both) bag.pebble(P(0.108 * k, -0.095, 0.05), [0.016 * z, 0.06 * z, 0.045 * z], dark(cloth, 0.88), 0.65, 14); // Seitentaschen
      // Drehpunkt oben an den Schultern
      this.pack.position.set(0, 0.3, 0.09);
      this.torso.add(this.pack);
      mesh(bag, this.pack).position.set(0, -0.3, -0.09);
      for (const k of both) {
        const strap: P3[] = [[0.07 * k, 0.31, 0.1], [0.088 * k, 0.375, 0.02], [0.092 * k, 0.315, -0.082], [0.103 * k, 0.21, -0.093], [0.13 * k, 0.11, -0.062], [0.146 * k, 0.05, 0.05]];
        t.strand(strap, (q) => 0.0185 - 0.007 * smooth(q, 0.6, 0.75), () => 0.0075, (u) => (Math.abs(Math.cos(u * Math.PI * 2)) > 0.85 ? seam : cloth), [0, 0.19, 0], 34, 16);
        t.pebble([0.108 * k, 0.185, -0.099], [0.016, 0.011, 0.006], pull, 0.6, 10);
        t.pebble([0.108 * k, 0.185, -0.102], [0.009, 0.005, 0.006], cloth, 0.6, 8);
      }
    }
    mesh(t, this.torso);

    // Kopf
    this.head.position.y = 0.452;
    this.head.scale.setScalar(look.adult ? 0.92 : 1.1);
    this.torso.add(this.head);
    const { at, face, dir } = skull(!!look.adult);
    const h = new Sculpt();
    const BLUSH: V3 = [Math.min(1, SKIN[0] * 1.02), SKIN[1] * 0.74, SKIN[2] * 0.72];
    const ball = (u: number, v: number): P3 => {
      const a = u * Math.PI * 2, b = v * Math.PI;
      return [Math.sin(b) * Math.sin(a), Math.cos(b), -Math.sin(b) * Math.cos(a)];
    };
    h.face((u, v) => at(...ball(u, v)), () => [0, 0.115, 0], 64, 48, (u, v) => {
      const [x, y, z] = ball(u, v);
      if (z > 0) return SKIN;
      const red = 0.62 * (gauss(x - 0.56, 0.2) + gauss(x + 0.56, 0.2)) * gauss(y + 0.33, 0.17) + 0.3 * gauss(x, 0.09) * gauss(y + 0.2, 0.09);
      return mixTo(SKIN, BLUSH, Math.min(1, red) * (look.adult ? 0.55 : 1));
    });
    for (const k of both) {
      h.pebble([0.107 * k, 0.1, 0.012], [0.014, 0.029, 0.02], SKIN, 1, 12);
      h.pebble([0.115 * k, 0.1, 0.006], [0.0065, 0.018, 0.011], mixTo(SKIN, BLUSH, 0.6), 1, 10);
    }

    const eyes = new Sculpt(), marks = new Sculpt(), brows = new Sculpt(), lips = new Sculpt(), laugh = new Sculpt();
    const EY = look.adult ? 0.113 : 0.107;
    /** Aufgemalter Streifen zwischen zwei Kurven, folgt der Gesichtsform */
    const paint = (s: Sculpt, x0: number, x1: number, low: (q: number) => number, high: (q: number) => number, lift: number, tint: (x: number, y: number) => V3, n = 18, m = 1) =>
      s.face((u, v) => { const x = x0 + (x1 - x0) * u; const y = low(u) + (high(u) - low(u)) * v; if (s !== eyes) return face(x, y, lift); const p = face(x, y + EY, lift); return [p[0], y, p[2]]; }, () => [0, s === eyes ? 0 : 0.11, 0.05], n, m, (u, v) => tint(x0 + (x1 - x0) * u, low(u) + (high(u) - low(u)) * v));

    const LASH: V3 = mixTo(HAIR, [0.07, 0.04, 0.04], look.long || look.adult ? 0.75 : 0.6);
    const size = look.adult ? 0.88 : look.long ? 1.1 : 1.2, EX = look.adult ? 0.0425 : 0.0455;
    for (const k of both) {
      const W = 0.0195 * size, H = 0.0158 * size;
      const top = (e: number) => H * Math.max(0, 1 - Math.abs(e * 0.98) ** 2.6) ** 0.62 + 0.002 * e;
      const low = (e: number) => -H * 0.82 * Math.max(0, 1 - Math.abs(e * 0.98) ** 2.4) ** 0.72 + 0.002 * e;
      const e = (q: number) => q * 2 - 1;
      const X = (v: number) => (EX + v) * k;
      paint(eyes, X(-W), X(W), (q) => low(e(q)), (q) => top(e(q)), 0.0012, (_, y) => mixTo([0.99, 0.98, 0.95], [0.72, 0.7, 0.76], smooth(y, H * 0.25, H)), 20, 4);
      const disc = (cx: number, cy: number, rx: number, ry: number, lift: number, tint: (x: number, y: number) => V3) => {
        const half = (q: number) => ry * Math.sqrt(Math.max(0, 1 - e(q) ** 2));
        const lim = (q: number) => (cx + rx * e(q)) / W;
        paint(eyes, X(cx - rx), X(cx + rx), (q) => Math.max(cy - half(q), low(lim(q))), (q) => Math.max(Math.max(cy - half(q), low(lim(q))), Math.min(cy + half(q), top(lim(q)))), lift, tint, 20, 6);
      };
      const R = 0.0118 * size, RY = 0.0146 * size, IX = -0.0012 * size;
      const EYE = look.eyes, glow = mixTo(EYE, [1, 0.8, 0.5], 0.35);
      disc(IX, 0, R, RY, 0.0028, () => dark(EYE, 0.38));
      disc(IX, 0, R * 0.85, RY * 0.87, 0.0042, (_, y) => mixTo(glow, dark(EYE, 0.6), smooth(y, -RY * 0.8, RY * 0.5)));
      disc(IX, 0.0005, R * 0.42, RY * 0.48, 0.0056, () => [0.05, 0.03, 0.04]);
      // Glanzlicht in beiden Augen auf derselben Seite
      disc(IX - 0.0038 * size * k, 0.0052 * size, 0.0032 * size, 0.0038 * size, 0.0072, () => [1, 1, 1]);
      disc(IX + 0.0042 * size * k, -0.0062 * size, 0.0017 * size, 0.0019 * size, 0.0072, () => [0.95, 0.93, 0.9]);
      const thick = (look.long ? 0.0044 : look.adult ? 0.0026 : 0.0032);
      const wing = look.long ? 1.2 : 1.05;
      const over = (q: number) => { const v = -1 + q * (1 + wing); return v > 1 ? top(1) + (v - 1) * 0.012 : top(v); };
      paint(eyes, X(-W), X(W * wing), (q) => over(q) - 0.0012, (q) => over(q) + thick * smooth(q, -0.15, 0.6) * (1 - smooth(q, 0.86, 1) * 0.95), 0.0086, () => LASH, 28);
      paint(marks, X(-W * 0.75), X(W * 0.98), (q) => EY + top(e(q) * 0.9) + thick + 0.0022, (q) => EY + top(e(q) * 0.9) + thick + 0.0022 + 0.0011 * Math.sin(q * Math.PI), 0.0018, () => dark(SKIN, 0.72));
      paint(eyes, X(-W * 0.2), X(W * 0.95), (q) => low(-0.2 + q * 1.15) - 0.0012 * Math.sin(q * Math.PI), (q) => low(-0.2 + q * 1.15), 0.0026, () => mixTo(SKIN, LASH, 0.65));
      const by = EY + (look.adult ? 0.0275 : 0.0345), thin = look.adult ? 0.0062 : look.long ? 0.0046 : 0.0068;
      const arch = (q: number) => by + 0.0062 * Math.sin(q * 2.3) - 0.003 * q;
      paint(brows, X(-0.02), X(0.023), (q) => arch(q), (q) => arch(q) + thin * Math.min(1, q * 7 + 0.45) * (1 - q) ** 0.6, 0.0024, () => mixTo(HAIR, LASH, 0.35), 20);
    }
    // Lidschlag: Augen als eigenes Netz, um die Augenhöhe gestaucht
    this.eyes = mesh(eyes, this.head, true);
    this.eyes.position.y = EY;
    const mouth = 0.047 - (look.adult ? 0.004 : 0), wide = look.adult ? 0.021 : look.curly ? 0.026 : 0.0185;
    const smile = (q: number) => mouth + (look.curly ? 0.0085 : 0.0052) * (2 * q - 1) ** 2;
    paint(lips, -wide, wide, (q) => smile(q) - 0.0021 * Math.sin(q * Math.PI) ** 0.6, (q) => smile(q) + 0.0006, 0.002, () => [0.5, 0.2, 0.19], 22);
    paint(lips, -wide * 0.55, wide * 0.55, (q) => mouth - 0.0036 - 0.0036 * Math.sin(q * Math.PI), () => mouth - 0.0034, 0.0015, () => mixTo(SKIN, [0.86, 0.4, 0.36], 0.55), 14);
    // Lachender Mund mit Zähnen und Zunge
    const W2 = wide * 1.12, top2 = (q: number) => mouth + 0.0035 + 0.0085 * (2 * q - 1) ** 2, low2 = (q: number) => top2(q) - 0.0175 * Math.max(0, 1 - (2 * q - 1) ** 2) ** 0.62;
    paint(laugh, -W2, W2, (q) => low2(q) - 0.0012, (q) => top2(q) + 0.0012, 0.002, () => [0.45, 0.17, 0.16], 26);
    paint(laugh, -W2 * 0.95, W2 * 0.95, (q) => low2(q), (q) => top2(q), 0.0032, () => [0.33, 0.08, 0.1], 26, 3);
    paint(laugh, -W2 * 0.55, W2 * 0.55, (q) => low2(0.225 + q * 0.55), (q) => Math.max(low2(0.225 + q * 0.55), mouth - 0.0085 + 0.002 * Math.sin(q * Math.PI)), 0.0044, () => [0.86, 0.42, 0.4], 18);
    paint(laugh, -W2 * 0.82, W2 * 0.82, (q) => Math.max(low2(0.09 + q * 0.82), top2(0.09 + q * 0.82) - 0.0048), (q) => top2(0.09 + q * 0.82), 0.0046, () => [0.99, 0.97, 0.93], 22);
    this.brows = mesh(brows, this.head, true);
    this.lips = mesh(lips, this.head, true);
    this.laugh = mesh(laugh, this.head, true);
    this.laugh.visible = false;
    if (look.long) for (const [x, y] of [[0.03, 0.079], [0.041, 0.083], [0.05, 0.077], [0.037, 0.073], [0.022, 0.083]]) for (const k of both)
      paint(marks, (x - 0.0013) * k, (x + 0.0013) * k, (q) => y - 0.0013 * Math.sin(q * Math.PI), (q) => y + 0.0013 * Math.sin(q * Math.PI), 0.0014, () => mixTo(SKIN, [0.6, 0.3, 0.18], 0.45), 6);

    // Haarkappe mit Strähnenrelief, darüber einzelne Strähnen
    const edge = (a: number) => { const c = Math.cos(a); return (look.adult ? 0.86 : look.long ? 0.6 + 0.3 * smooth(Math.abs(a > Math.PI ? a - 2 * Math.PI + 0.2 : a + 0.2), 0, 1) : look.curly ? 0.8 : 1.02) + 0.72 * smooth(-c, -0.55, 0.1) + (look.adult ? 0.45 : 0.75) * smooth(-c, 0, 0.9); };
    const groove = (a: number, b: number) => Math.sin(a * 13 + Math.sin(b * 3) * 1.4) * 0.6 + Math.sin(a * 29 + b * 2) * 0.4;
    h.face((u, v) => {
      const a = u * Math.PI * 2, b = v * edge(a);
      return dir(a, b, 0.0045 + 0.0165 * Math.sqrt(Math.max(0, 1 - v ** 5)) + 0.0022 * groove(a, b) * smooth(b, 0.1, 0.6));
    }, () => [0, 0.115, 0], 72, 16, (u, v) => mixTo(HAIR, LIGHT, 0.5 + 0.5 * groove(u * Math.PI * 2, v * edge(u * Math.PI * 2))));
    const m = new Sculpt();
    /** Strähne auf dem Kopf von Richtung (a, b) nach (a, b), Spitze leicht abgehoben */
    const lock = (a0: number, b0: number, a1: number, b1: number, w: number, lift = 0.02, tip = 0.012, tint: V3 = HAIR) => {
      const pts = [0, 0.33, 0.66, 1].map((q) => dir(a0 + (a1 - a0) * q ** 1.4, b0 + (b1 - b0) * q, lift + (tip - lift) * q ** 2 + 0.006 * Math.sin(q * Math.PI)));
      m.strand(pts, (q) => w * Math.min(1, 0.35 + q * 2.6) * Math.max(0, 1 - q ** 2.6) ** 0.8, (q) => 0.0085 * Math.max(0, 1 - q ** 3), (u, v) => mixTo(tint, LIGHT, 0.75 * v * (0.5 + 0.5 * Math.cos(u * Math.PI * 4))), [0, 0.115, 0], 14, 10);
    };
    if (look.long) {
      // Seitenscheitel: lange, wellige Strähnen fallen neben dem Gesicht auf die Schultern
      const wave = (k: number, a0: number, a1: number, end: P3, w: number, tone: number, ph: number) => {
        const pts: P3[] = [dir(-0.2 + a0, 0.22, 0.018), dir(-0.2 + a0 + (a1 * k - a0 + 0.2) * 0.55, 0.62, 0.03), dir(a1 * k, 1.12, 0.03), dir(a1 * k * 1.06, 1.62, 0.028)];
        const [x, , z] = pts[3];
        for (let i = 1; i <= 5; i++) {
          const q = i / 5, bend = Math.sin(q * 8 + ph) * 0.017 * (0.35 + q);
          pts.push([x + (end[0] * k - x) * q + bend * k, 0.1 + (end[1] - 0.1) * q, z + (end[2] - z) * q + Math.cos(q * 8 + ph) * 0.011]);
        }
        const base = mixTo(HAIR, LIGHT, tone);
        m.strand(pts, (q) => w * Math.min(1, 0.3 + q * 3) * Math.max(0, 1 - q ** 5) ** 0.7, (q) => 0.0125 * Math.max(0, 1 - q ** 5), (u, v) => mixTo(base, LIGHT, (0.25 + 0.75 * v) * smooth(Math.cos(u * 12.566), 0, 1) * 0.75), [0, 0.06, 0.02], 28, 10);
      };
      for (const k of both) {
        wave(k, 0.02, 1.62, [0.135, -0.11, 0.05], 0.03, 0.05, 1);
        wave(k, 0.02, 1.32, [0.14, -0.13, 0.005], 0.03, 0.3, 2.2);
        wave(k, 0, 1.06, [0.125, -0.15, -0.045], 0.027, 0, 0);
        wave(k, 0.01, 0.88, [0.103, -0.135, -0.088], 0.021, 0.42, 3);
        wave(k, 0, 0.8, [0.128, -0.085, -0.075], 0.012, 0.15, 4.4);
      }
    } else if (look.adult) {
      for (let i = 0; i < 9; i++) lock(-0.7 + i * 0.06, 0.35, -0.7 + i * 0.21, 0.98 + 0.12 * Math.sin(i * 1.1) + i * 0.02, 0.026, 0.024, 0.016);
      for (const k of both) lock(1.2 * k, 0.9, 1.35 * k, 1.75, 0.016, 0.014, 0.006);
      for (let i = 0; i < 9; i++) lock(2 + i * 0.285, 0.9, 2 + i * 0.285, 2.05, 0.026, 0.018, 0.008, i % 2 ? LIGHT : HAIR);
    } else if (look.curly) {
      // Wuschelkopf: lange, spitze Büschel aus dem Wirbel, die Spitzen stehen ab
      let n = 0;
      const tuft = (a: number, b: number, turn: number, long: number, w: number, up: number, flick: number, tone: number) => {
        const f = 1 / Math.max(0.45, Math.sin(b + long * 0.5));
        const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((q) => dir(a + f * (turn * q ** 1.4 + 0.13 * Math.sign(turn) * Math.sin(q * 5.2)), b + long * (q - (0.05 + 4 * flick) * q ** 3.5), 0.012 + up * Math.sin(Math.min(1, q * 1.7) * Math.PI * 0.5) + flick * 1.25 * q ** 2.5));
        const base = mixTo(HAIR, LIGHT, tone);
        m.strand(pts, (q) => w * 1.12 * Math.min(1, 0.45 + q * 2.2) * Math.max(0, 1 - q ** 1.6), (q) => 0.014 * Math.max(0, 1 - q ** 2), (u, v) => mixTo(base, LIGHT, smooth(Math.cos(u * 12.566), 0.1, 1) * (0.3 + 0.7 * v)), [0, 0.115, 0], 15, 9);
      };
      for (let row = 5; row >= 0; row--) {
        const b = 0.1 + row * 0.25, count = Math.round(5 + 13 * Math.sin(Math.min(b, 1.5)));
        for (let i = 0; i < count; i++) {
          const a = ((i + (row % 2) * 0.5) / count) * Math.PI * 2, r1 = Math.sin(++n * 12.9) * 0.5 + 0.5, r2 = Math.sin(n * 78.2) * 0.5 + 0.5, r3 = Math.sin(n * 37.7) * 0.5 + 0.5;
          const long = 0.5 + 0.25 * r2;
          if (b + long * 0.8 > edge(a) + 0.12) continue;
          tuft(a, b, (r1 > 0.45 ? 1 : -1) * (0.18 + 0.4 * r2), long * 1.08, 0.026 + 0.008 * r3, 0.026 + 0.03 * r2 * smooth(4.5 - row, 0, 3), (0.012 + 0.028 * r3) * (row > 2 ? 0.7 : 1), r1 * 0.45);
        }
      }
      // Stirnfransen, Schläfen und Nacken
      for (const [a, b, turn, long, w, flick] of [
        [-0.5, 0.42, -0.12, 0.86, 0.03, 0.008], [-0.3, 0.36, 0.28, 0.9, 0.031, 0.01], [0, 0.36, 0.42, 0.84, 0.032, 0.012], [0.28, 0.38, 0.45, 0.92, 0.031, 0.01], [0.6, 0.45, 0.32, 0.9, 0.029, 0.014], [-0.75, 0.5, -0.3, 0.9, 0.029, 0.012],
        [-0.12, 0.5, -0.3, 0.68, 0.02, 0.006], [0.5, 0.6, -0.2, 0.62, 0.02, 0.006], [0.95, 0.65, 0.2, 0.95, 0.026, 0.012], [-1, 0.65, -0.2, 0.95, 0.026, 0.012], [1.3, 0.8, 0.15, 0.82, 0.024, 0.02], [-1.3, 0.8, -0.15, 0.82, 0.024, 0.02],
      ]) tuft(a, b, turn, long, w, 0.026, flick, 0.2 + 0.25 * Math.sin(a * 9));
      for (let i = 0; i < 11; i++) tuft(1.75 + i * 0.278, 1.25 + 0.12 * (i % 2), i % 3 ? 0.16 : -0.2, 0.68, 0.027, 0.022, 0.024 + 0.012 * (i % 2), (i % 3) * 0.18);
    } else {
      // zerzaust und kurz
      for (const [a0, a1, b1, w] of [[-0.3, -0.12, 1.2, 0.021], [0.1, 0.22, 1.27, 0.022], [0.3, 0.55, 1.22, 0.023], [-0.4, -0.46, 1.28, 0.022], [-0.6, -0.8, 1.25, 0.022], [0.6, 0.88, 1.32, 0.021], [0.9, 1.2, 1.6, 0.021], [-0.9, -1.15, 1.6, 0.021]]) lock(a0, 0.45, a1, b1, w, 0.022, 0.018);
      for (let i = 0; i < 12; i++) lock(1.45 + i * 0.31, 0.85 + (i % 3) * 0.2, 1.55 + i * 0.31, 1.85 + (i % 2) * 0.28, 0.027, 0.02, 0.022, i % 2 ? LIGHT : HAIR);
      for (let i = 0; i < 7; i++) lock(i * 0.9, 0.05, i * 0.9 + 0.5, 0.75, 0.024, 0.02, 0.036, i % 2 ? LIGHT : HAIR);
    }
    this.locks.position.y = 0.115;
    this.head.add(this.locks);
    mesh(m, this.locks).position.y = -0.115;
    mesh(h, this.head);
    mesh(marks, this.head, true);

    // Langes Haar: Glieder mit durchgehendem Strähnenrelief, schwingen nach
    let parent: THREE.Object3D = this.head;
    const LINKS = 2, LEN = 0.12, WIDE = [[0.09, 0.066], [0.128, 0.086], [0.144, 0.092], [0.15, 0.084]];
    for (let i = 0; i < (look.long ? LINKS : 0); i++) {
      const g = new THREE.Group();
      g.position.set(0, i ? -LEN : 0.095, i ? 0 : 0.052);
      parent.add(g);
      const last = i === LINKS - 1, ext = 1.12;
      const relief = (a: number, d: number) => 0.05 * Math.sin(a * 8 + Math.sin(d * 3.4) * 1.1) + 0.03 * Math.sin(a * 15 - Math.sin(d * 2.7 + 1) * 1.4);
      const s = new Sculpt().face(
        (u, v) => {
          const a = u * Math.PI * 2, q = v * ext, d = i + q;
          const [w, z] = curve(WIDE, Math.min(1, d / LINKS));
          const tip = last ? 1 - smooth(v, 0.8, 1) * 0.5 : 1;
          const r = (1 + relief(a, d)) * tip * 1;
          return [Math.sin(a) * w * r, -LEN * q * (last ? 1 + 0.12 * Math.sin(a * 9) * v : 1), Math.cos(a) * z * r];
        },
        (_, v) => [0, -LEN * v * ext, 0], 64, 11,
        (u, v) => mixTo(HAIR, LIGHT, 0.5 + 6 * relief(u * Math.PI * 2, i + v * ext) + (i + v) * 0.06),
      );
      // Strähnen über beide Glieder verteilt, unten in freie Spitzen auslaufend
      if (last) for (let n = 0; n < 11; n++) {
        const a = -1.45 + n * 0.29, len = 0.15 + 0.03 * Math.sin(n * 4.1), w = 0.026, base = mixTo(HAIR, LIGHT, 0.35 * (n % 3) / 2);
        const pts = [0, 0.25, 0.5, 0.75, 1].map((q) => { const c = a + 0.1 * Math.sin(q * 6 + n * 1.7), out = 1.02 + 0.1 * q * q; return [Math.sin(c) * 0.146 * out, 0.015 - len * q, Math.cos(c) * 0.092 * out] as P3; });
        s.strand(pts, (q) => w * Math.min(1, 0.3 + q * 2.5) * Math.max(0, 1 - q ** 3) ** 0.8, (q) => 0.012 * Math.min(1, q * 4) * Math.max(0, 1 - q ** 3), (u, v) => mixTo(base, LIGHT, smooth(Math.cos(u * 12.566), 0, 1) * (0.2 + 0.6 * v)), [0, -0.05, 0], 12, 9);
      }
      mesh(s, g);
      this.hair.push(g);
      parent = g;
    }

    for (const k of both) {
      const upper = new THREE.Group(), lower = new THREE.Group();
      upper.position.set(0.14 * k, 0.312, 0);
      lower.position.y = -0.21;
      upper.add(lower);
      this.torso.add(upper);
      const fold = (n: number, c: number) => (a: number, v: number) => 0.035 * Math.sin(v * n + Math.cos(a) * 1.6) * gauss(v - c, 0.3);
      mesh(new Sculpt().loft([[0.04, 0.012, 0.018, -0.022 * k], [0.03, 0.034, 0.038, -0.012 * k], [0.004, 0.046, 0.049, -0.002 * k], [-0.04, 0.048, 0.05, 0.002 * k], [-0.1, 0.045, 0.047], [-0.17, 0.042, 0.043], [-0.225, 0.044, 0.046]], (u, v) => (v < 0.42 - 0.16 * Math.sin(u * Math.PI * 2) * k ? YOKE : JACKET), 40, fold(26, 0.85), 8), upper);
      const w = new Sculpt()
        .pebble([0, 0, 0], [0.045, 0.044, 0.047], JACKET)
        .loft([[0.01, 0.044, 0.046], [-0.05, 0.049, 0.05], [-0.11, 0.049, 0.049], [-0.155, 0.04, 0.041]], JACKET, 18, fold(24, 0.3))
        .loft([[-0.145, 0.039, 0.039], [-0.15, 0.0415, 0.0415], [-0.172, 0.0415, 0.0415], [-0.178, 0.038, 0.038]], dark(JACKET, 0.88))
        .pebble([0.038 * k, -0.161, -0.008], [0.009, 0.01, 0.026], dark(YOKE, 0.65), 0.6, 12)
        .loft([[-0.165, 0.021, 0.024], [-0.19, 0.02, 0.026], [-0.215, 0.019, 0.034], [-0.238, 0.017, 0.034], [-0.246, 0.012, 0.028]], SKIN, 16);
      for (let f = 0; f < 4; f++) {
        const z = -0.024 + f * 0.0162, l = [0.036, 0.042, 0.039, 0.03][f];
        w.cord([[0, -0.232, z], [-0.004 * k, -0.24 - l * 0.5, z * 1.02], [-0.013 * k, -0.24 - l, z]], 0.0082, SKIN, 10);
      }
      w.cord([[-0.004 * k, -0.196, -0.022], [-0.012 * k, -0.216, -0.043], [-0.017 * k, -0.24, -0.049]], 0.0092, SKIN, 10);
      mesh(w, lower);
      this.arms.push([upper, lower]);

      const patch = (hi: number, lo: number) => (u: number, v: number): V3 => {
        const y = hi > -0.2 ? 0.01 - 0.2 * v : 0.045 - 0.395 * v;
        return look.knees && Math.cos(u * Math.PI * 2) > 0.25 && y < hi && y > lo ? look.knees : TROUSERS;
      };
      const thigh = new THREE.Group(), shin = new THREE.Group();
      thigh.position.set(0.075 * k, -0.02, 0);
      shin.position.y = -0.33;
      thigh.add(shin);
      this.hips.add(thigh);
      mesh(new Sculpt().loft([[0.045, 0.05, 0.06], [0.01, 0.074, 0.086], [-0.06, 0.079, 0.088], [-0.18, 0.073, 0.077], [-0.29, 0.066, 0.07], [-0.35, 0.056, 0.06]], patch(-0.255, -9), 28, fold(30, 0.95), 6), thigh);
      const extra = new Sculpt();
      if (look.cargo) extra.pebble([0.074 * k, -0.15, 0], [0.013, 0.058, 0.046], dark(TROUSERS, 0.93), 0.55, 16).pebble([0.079 * k, -0.105, 0], [0.013, 0.02, 0.049], dark(TROUSERS, 0.8), 0.6, 14);
      else extra.cord([[0.03 * k, -0.005, -0.083], [0.058 * k, -0.03, -0.068], [0.074 * k, -0.055, -0.03]], 0.004, dark(TROUSERS, 0.7), 12);
      mesh(extra, thigh);
      // Fuss mit Gelenk am Knöchel
      const foot = new THREE.Group(), f = new Sculpt();
      foot.position.y = -ANKLE;
      shin.add(foot);
      this.feet.push(foot);
      const b = new Sculpt()
        .pebble([0, 0, -0.002], [0.061, 0.056, 0.066], look.knees ? (u) => (Math.cos(u * Math.PI * 2) > 0.25 ? look.knees! : TROUSERS) : TROUSERS, 1, 24)
        .loft([[0.01, 0.06, 0.064], [-0.06, 0.063, 0.066, 0, 0.003], [-0.13, 0.066, 0.069, 0, 0.002], [-0.19, 0.061, 0.064]], patch(9, -0.075), 28, (a, v) => 0.05 * Math.sin(v * 24 + Math.cos(a + k) * 1.8) * gauss(v - 0.85, 0.4), 8)
        .loft([[-0.178, 0.06, 0.062], [-0.188, 0.065, 0.067], [-0.212, 0.062, 0.064], [-0.218, 0.052, 0.054]], dark(TROUSERS, 0.9));
      if (look.bare) {
        f.loft([[-0.19, 0.036, 0.04], [-0.26, 0.03, 0.033, 0, 0.004], [-0.31, 0.03, 0.036, 0, 0.004], [-0.345, 0.033, 0.045]], SKIN);
        f.pebble([0, -0.35, -0.045], [0.041, 0.021, 0.088], SKIN, 0.85);
        for (let n = 0; n < 5; n++) f.pebble([(-0.028 + n * 0.0145) * -k, -0.355, -0.13 + n * 0.0055], [n ? 0.0085 : 0.012, 0.0105, 0.014], SKIN, 1, 8);
      } else {
        f.loft([[-0.215, 0.05, 0.052], [-0.226, 0.054, 0.056], [-0.27, 0.05, 0.054], [-0.31, 0.051, 0.062, 0, -0.006], [-0.35, 0.053, 0.07, 0, -0.012]], BOOTS, 18);
        f.pebble([0, -0.325, -0.055], [0.053, 0.038, 0.088], BOOTS, 0.88, 20);
        f.pebble([0, -0.329, -0.103], [0.051, 0.032, 0.045], dark(BOOTS, 0.78), 0.85, 16);
        f.pebble([0, -0.358, -0.038], [0.058, 0.012, 0.108], dark(BOOTS, 0.5), 0.55, 20);
        for (let i = 0; i < 4; i++) { const y = -0.24 - i * 0.017, z = -0.055 - i * 0.0085; f.cord([[-0.022, y, z + 0.004], [0, y - 0.004, z - 0.005], [0.022, y, z + 0.004]], 0.0036, look.laces); }
      }
      mesh(f, foot).position.y = ANKLE;
      mesh(b, shin);
      this.legs.push([thigh, shin]);
    }
  }

  setLight(v: number) {
    this.mat.uniforms.uLight.value = v;
  }

  animate(dt: number, p: Pose) {
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    const mix = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
    this.clock += dt;
    // Aus der Ferne ist die Figur kleiner als ein paar Bildpunkte
    const at = this.matrixWorld.elements, eye = shared.uCam.value;
    this.hips.visible = Math.hypot(at[12] - eye.x, at[13] - eye.y, at[14] - eye.z) < 500;

    const before = this.stride;
    this.stride += (p.speed - this.stride) * ease(10);
    this.ride += ((p.riding ? 1 : 0) - this.ride) * ease(8);
    this.air += ((p.airborne ? 1 : 0) - this.air) * ease(12);
    this.duck += ((p.crouch ?? 0) - this.duck) * ease(8);
    this.hail += ((p.wave ?? 0) - this.hail) * ease(7);
    this.blow += (Math.max(p.wind, Math.min(0.5, p.speed * 0.045)) - this.blow) * ease(4);
    const v = this.stride, R = this.ride, A = this.air, D = this.duck;
    const run = smooth(v, 4, 7.5), go = Math.min(1, v / 1.6) * (1 - R), still = (1 - go) * (1 - R) * (1 - A);

    // Antritt und Kurven: in die Bewegung hineinlegen
    if (dt > 0) this.push += (clamp((v - before) / dt, -14, 14) - this.push) * ease(7);
    const heading = Math.atan2(at[8], at[10]);
    let way = heading - this.heading;
    way -= Math.round(way / (Math.PI * 2)) * Math.PI * 2;
    this.heading = heading;
    if (dt > 0) this.turn += (clamp(way / dt, -3, 3) - this.turn) * ease(6);
    const roll = clamp(at[1] / Math.max(0.1, Math.hypot(at[0], at[1], at[2])), -1, 1);

    // Landung nach einem Sprung federt in den Knien
    if (this.wasAir && !p.airborne && !p.riding) this.sink.kick(1.9);
    this.wasAir = p.airborne;
    const sink = clamp(this.sink.step(dt, 0), -0.03, 0.16) * (1 - R);

    this.glance(dt, p, still);

    // Schrittfolge: Standbein trägt und schiebt, das andere schwingt nach vorn
    const duty = mix(0.62, 0.38, run), span = Math.min(mix(0.66, 0.8, run), 0.24 + v * 0.17) * (1 - D * 0.35);
    if (v > 0.05) this.phase = (this.phase + dt * Math.min(mix(1.75, 2.35, run), (v * duty) / span)) % 1;
    const P = this.phase * Math.PI * 2, mid = duty * Math.PI;
    /** 1, wenn das rechte Bein trägt, -1 beim linken */
    const load = Math.cos(P - mid) * go;
    const bob = Math.cos((P - mid) * 2) * go * mix(0.013, -0.034, run) * (1 - R);

    // Im Stand liegt das Gewicht auf einem Bein, ab und zu wechselt es
    if ((this.rest.next -= dt) < 0) {
      this.rest.side = -Math.sign(this.rest.side) * (0.6 + Math.random() * 0.4);
      this.rest.next = 4 + Math.random() * 5;
    }
    this.weight += (this.rest.side * still * (1 - D) - this.weight) * ease(2.6);
    const W = this.weight, breath = Math.sin(this.clock * 1.8);

    const hips = this.hips;
    hips.position.set(
      (W * 0.034 + load * mix(0.02, 0.008, run)) * (1 - R),
      mix(0.7 - 0.012 * Math.abs(W) + bob - go * mix(0.022, 0.03, run) - D * 0.27 - sink, 0.72, Math.max(R, A)),
      D * 0.09 * (1 - R),
    );
    hips.rotation.set(0, (-Math.cos(P) * mix(0.12, 0.2, run) * go + W * 0.1) * (1 - A), (W * 0.075 + load * mix(0.045, 0.03, run)) * (1 - A));

    const lean = -(0.03 * go + 0.17 * run * go + clamp(this.push * 0.014, -0.12, 0.16)) * (1 - R) - R * (0.12 + p.wind * 0.35) - D * 0.6 - sink * 1.4;
    // Auf dem Adler bleibt der Oberkörper in der Kurve aufrechter als der Vogel
    const bank = this.tilt.step(dt, clamp(this.turn * Math.min(v, 7) * 0.014, -0.2, 0.2) * (1 - R) - roll * 0.32 * R);
    this.torso.rotation.set(lean + breath * 0.012 + Math.sin(this.clock * 2.3) * 0.02 * R, Math.cos(P) * mix(0.17, 0.3, run) * go - hips.rotation.y * 0.8 + this.look.yaw * 0.22 * (still + R * 0.6), bank - hips.rotation.z * 1.25);

    const nod = Math.cos((P - mid) * 2 + 0.7) * go * mix(0.012, 0.035, run);
    this.head.rotation.set(
      -lean * 0.78 + this.look.pitch + nod - breath * 0.006,
      this.look.yaw * 0.78 + clamp(this.turn * 0.13, -0.35, 0.35) * (1 - R) - this.torso.rotation.y * 0.6 * go,
      -(this.torso.rotation.z + hips.rotation.z) * 0.6 - this.look.yaw * 0.08 - roll * 0.3 * R,
    );

    // Beine: Der Fuss folgt seiner Bahn, Hüfte und Knie richten sich danach
    [1, -1].forEach((k, i) => {
      const t = (this.phase + (i ? 0.5 : 0)) % 1;
      let z = 0, y = SOLE, pitch = 0;
      if (t < duty) {
        const u = t / duty;
        z = -span * (0.5 - u);
        pitch = 0.3 * (1 - run) * (1 - smooth(u, 0, 0.18)) - mix(0.75, 0.9, run) * smooth(u, 0.62, 1.08);
      } else {
        const u = (t - duty) / (1 - duty), s = u * u * (3 - 2 * u);
        z = span * (0.5 - (s * 0.75 + u * 0.25)) + run * 0.1 * Math.sin(u * Math.PI);
        y += mix(0.07, 0.24, run) * Math.sin(Math.PI * u ** 0.72);
        pitch = mix(-mix(0.62, 0.8, run), 0.3 * (1 - run), smooth(u, 0.05, 0.85));
      }
      z -= mix(0.02, 0.06, run);
      pitch *= go;
      // im Stand: das freie Bein leicht vor und nach aussen, Knie locker
      const free = clamp(-W * k, 0, 1);
      z = mix(-0.03 * free + 0.012 * k, z, go) - sink * 0.1;
      y = mix(SOLE, y, go);
      // Der Fuss rollt über Ballen oder Ferse ab
      const c = Math.cos(pitch), s = Math.sin(pitch), pz = pitch < 0 ? -0.085 : 0.05;
      a1.set((mix(0.088 + 0.014 * free, mix(0.062, 0.04, run), go) + D * 0.03) * k, y - SOLE + SOLE * c + pz * s, z + pz - (pz * c - SOLE * s));

      const [thigh, shin] = this.legs[i];
      const d = a1.sub(hips.position).applyQuaternion(q1.copy(hips.quaternion).invert()).sub(thigh.position);
      const flat = Math.hypot(d.x, d.y), l = clamp(Math.hypot(flat, d.z), 0.16, THIGH + ANKLE - 0.0015);
      const side = Math.atan2(d.x, -d.y);
      const swing = Math.atan2(-d.z, flat) + Math.acos(clamp((THIGH ** 2 + l * l - ANKLE ** 2) / (2 * THIGH * l), -1, 1));
      const bend = Math.PI - Math.acos(clamp((THIGH ** 2 + ANKLE ** 2 - l * l) / (2 * THIGH * ANKLE), -1, 1));
      const turnout = (0.1 + 0.16 * free) * (1 - go * 0.7) * -k;
      q1.setFromEuler(e1.set(mix(swing, 0.7 * (k > 0 ? 1 : 0.25), A), turnout * 0.5, mix(side, 0.05 * k, A), 'ZXY'));
      q2.setFromEuler(e1.set(1.02, 0, 0.72 * k, 'XYZ'));
      thigh.quaternion.copy(q1).slerp(q2, R);
      shin.rotation.x = mix(mix(-bend, k > 0 ? -1.1 : -0.6, A), -1.25 - Math.sin(this.clock * 1.6 + i) * 0.04, R);
      this.feet[i].rotation.set(mix(mix(pitch + bend - swing, -0.35, A), 0.12, R), turnout * 0.6 * (1 - R), -mix(side, 0, Math.max(A, R)) - hips.rotation.z * (1 - R) * (1 - A));
    });

    // Arme: schwingen locker gegen die Beine, der Unterarm etwas verzögert
    const { act } = this, grip = act.on * (1 - this.hail);
    [1, -1].forEach((k, i) => {
      const [upper, lower] = this.arms[i];
      const s = -Math.cos(P - 0.25) * k, late = -Math.cos(P - 0.95) * k;
      const x = mix(0.03 + W * k * 0.05 + (s * mix(0.36, 0.62, run) - run * 0.12) * go, 0.5, A);
      const calm = Math.sin(this.clock * 1.1 + i * 2) * 0.02;
      upper.rotation.set(
        mix(x + calm, 0.95 + p.wind * 0.2, R),
        mix(0.22 * k, 0, R),
        mix((0.17 + run * 0.1 + A * 0.75 - W * k * 0.04) * k - this.torso.rotation.z * 0.6, 0.12 * k, R),
      );
      let elbow = mix(0.3 + go * (0.12 + 0.2 * Math.max(0, late)) + run * go * (1.05 + 0.25 * late) + D * 0.35, 0.45 + Math.sin(this.clock * 2.1 + i) * 0.04, R);
      if (grip > 0.001) {
        // Greifen: Riemen halten, Hand über die Augen, Arm in den Wind
        let use = grip;
        if (act.kind === 'strap') { a1.set(0.108 * k, 0.185 + 0.012 * Math.sin(this.clock * 5) * smooth(act.time, 0.4, 0.8), -0.135); a2.set(0.34 * k, -0.05, 0.12); }
        else if (act.kind === 'shade') { a1.set(0.075, 0.635, -0.165); a2.set(0.5, 0.25, -0.1); if (k < 0) use = 0; }
        else { a1.set(0.5, 0.36 + 0.05 * Math.sin(this.clock * 2.6), 0.03 + 0.04 * Math.sin(this.clock * 1.7)); a2.set(0.3, 0.05, 0.1); if (k < 0) use = 0; }
        const flex = grab(upper.position, a1, a2, q1);
        upper.quaternion.slerp(q1, use);
        elbow = mix(elbow, flex, use);
      }
      upper.rotation.x = mix(upper.rotation.x, 2.75, this.hail);
      upper.rotation.z = mix(upper.rotation.z, (0.36 + 0.26 * Math.sin(this.clock * 6 + i * 0.6)) * k, this.hail);
      lower.rotation.x = mix(elbow, 0.35 + 0.2 * Math.sin(this.clock * 6 + i * 0.6 - 0.8), this.hail);
      // Atem und Schritt heben die Schultern
      upper.position.y = 0.312 + breath * 0.004 * (1 - run) + (act.kind === 'strap' ? act.on * 0.012 : 0);
    });

    // Rucksack und Haar schwingen nach
    const jolt = this.drag.step(dt, Math.sin((P - mid) * 2) * go * mix(0.35, 1, run) + this.push * 0.05);
    this.pack.rotation.set(clamp(jolt * 0.075, -0.05, 0.16), 0, -load * 0.035 - bank * 0.2);
    const flutter = this.blow * (0.03 * Math.sin(this.clock * 11) + 0.02 * Math.sin(this.clock * 17.3));
    this.locks.rotation.set(clamp(jolt * 0.03, -0.05, 0.05) + flutter, 0, load * 0.02 + flutter * 0.6);
    this.hair.forEach((g, i) => {
      const sway = Math.sin(this.clock * (1.8 + this.blow * 7) - i * 0.9) * (0.02 + this.blow * 0.13);
      const lift = this.blow * [0.75, 0.38][i];
      g.rotation.set(-lift - (i ? 0.04 : 0.16) + sway - lean * (i ? 0 : 0.6) - jolt * [0.04, 0.09][i], 0, load * -0.05 * (i + 1) - bank * 0.8 + sway * 0.4 - this.head.rotation.z * 0.7);
    });
  }

  /** Blick, Mienenspiel und kleine Gesten */
  private glance(dt: number, p: Pose, still: number) {
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    const { look: l, act } = this, busy = still < 0.6 || (p.wave ?? 0) > 0.1 || (p.crouch ?? 0) > 0.3;
    if ((l.next -= dt) < 0) {
      const wide = p.riding ? 0.5 : busy ? 0.16 : 0.75, far = Math.random() < 0.35 ? 0 : 1;
      l.toYaw = (Math.random() * 2 - 1) * wide * far;
      l.toPitch = (Math.random() * 0.3 - 0.14) * far * (busy && !p.riding ? 0.4 : 1);
      l.next = 1.3 + Math.random() * 2.8;
      // Beim Umschauen blinzelt man oft
      if (Math.random() < 0.5) this.blink = Math.min(this.blink, 0.16);
    }
    if (act.kind === 'shade') { l.toYaw *= 0.98; l.toPitch = 0.06; }
    l.yaw += (l.toYaw - l.yaw) * ease(6.5);
    l.pitch += (l.toPitch - l.pitch) * ease(6.5);

    // Gesten nur im Stand oder im ruhigen Flug
    const glide = p.riding && p.wind < 0.75;
    if (act.kind) {
      act.time += dt;
      const fits = act.kind === 'reach' ? glide : !busy;
      act.on += ((act.time < act.long && fits ? 1 : 0) - act.on) * ease(7);
      if ((act.time >= act.long || !fits) && act.on < 0.02) { act.kind = ''; act.on = 0; act.next = 5 + Math.random() * 7; }
    } else if ((act.next -= dt) < 0) {
      act.next = 3;
      if (glide) this.gesture('reach');
      else if (!busy && !p.riding && !p.airborne) this.gesture(this.packed && Math.random() < 0.6 ? 'strap' : 'shade');
    }

    if ((this.blink -= dt) < 0) this.blink = Math.random() < 0.18 ? 0.3 : 2 + Math.random() * 3.6;
    const glad = Math.max(p.wave ?? 0, act.kind === 'reach' ? act.on : 0, p.airborne && !p.riding ? 0.8 : 0, smooth(this.stride, 5.5, 7.5) * 0.8, p.riding ? smooth(p.wind, 0.78, 0.95) : 0);
    this.joy += (glad - this.joy) * ease(6);
    this.eyes.scale.y = (this.blink < 0.16 ? Math.max(0.08, Math.abs(this.blink - 0.08) / 0.08) : 1) * (1 - 0.16 * this.joy);
    this.brows.position.y = 0.0055 * this.joy + 0.004 * clamp01(l.pitch * 6) - (act.kind === 'shade' ? 0.004 * act.on : 0);
    this.laugh.visible = this.joy > 0.5;
    this.lips.visible = !this.laugh.visible;
  }

  /** Beginnt eine Geste, im Spiel geschieht das von selbst */
  gesture(kind: 'strap' | 'shade' | 'reach') {
    Object.assign(this.act, { kind, time: 0, long: kind === 'strap' ? 2.6 : 3.2 });
  }
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Richtet den Arm von der Schulter zum Ziel, der Ellbogen zeigt zum Hinweis. Liefert den Winkel im Ellbogen. */
function grab(shoulder: THREE.Vector3, target: THREE.Vector3, hint: THREE.Vector3, out: THREE.Quaternion) {
  const a = 0.21, b = 0.225;
  const to = target.sub(shoulder), l = Math.min(a + b - 0.002, Math.max(0.08, to.length()));
  to.normalize();
  const pole = hint.sub(shoulder).addScaledVector(to, -hint.dot(to)).normalize();
  const c = (a * a + l * l - b * b) / (2 * a * l), s = Math.sqrt(Math.max(0, 1 - c * c));
  // Richtung des Oberarms und des Unterarms
  const up = a3.copy(to).multiplyScalar(c).addScaledVector(pole, s);
  const fore = a4.copy(to).multiplyScalar(l).addScaledVector(up, -a).normalize();
  const x = hint.crossVectors(up, fore).normalize(), y = up.clone().negate(), z = target.crossVectors(x, y);
  out.setFromRotationMatrix(m1.makeBasis(x, y, z));
  return Math.acos(Math.max(-1, Math.min(1, -y.dot(fore))));
}
