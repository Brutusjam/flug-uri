import * as THREE from 'three';
import { TriangleSoup, random, unit, type V3 } from './mesh';
import { Sculpt, curve, mixTo, smooth, type P3 } from './sculpt';
import { common, shared } from './shaders';

/** Gross genug, um ein Kind zu tragen: gut 8 m Spannweite, das Verhältnis zur Figur wie auf dem Startbild */
export const EAGLE_SCALE = 2.9;
/** Höhe der Körpermitte über dem Boden, wenn der Adler steht */
export const STAND = 0.187 * EAGLE_SCALE;
/** Sitzplatz auf dem Rücken, in Adler-Einheiten */
export const SEAT = new THREE.Vector3(0, 0.13, -0.19);
/** Fusspunkt der sitzenden Figur über der Körpermitte, in Metern */
export const RIDER = SEAT.y * EAGLE_SCALE - 0.66;

const DARK: V3 = [0.17, 0.13, 0.12];
const BROWN: V3 = [0.31, 0.22, 0.17];
const MID: V3 = [0.43, 0.31, 0.21];
const GOLD: V3 = [0.74, 0.57, 0.34];
const PALE: V3 = [0.9, 0.87, 0.79];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const arr = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];

/** Steinadler aus einzelnen Federn. Blickt nach -z, rechter Flügel nach +x, Spannweite knapp 3 Einheiten. */
function feathers(s: TriangleSoup) {
  return (at: THREE.Vector3, dir: THREE.Vector3, normal: THREE.Vector3, len: number, width: number, c0: V3, c1: V3, bend = 0, tip = 0.8) => {
    const d = dir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(d, normal).normalize();
    const n = new THREE.Vector3().crossVectors(side, d).normalize();
    const K = 6;
    const rows = Array.from({ length: K + 1 }, (_, i) => {
      const t = i / K;
      const w = width * (t < 0.12 ? 0.55 + t * 3.7 : t < tip ? 1 : Math.sqrt(Math.max(0, 1 - ((t - tip) / (1 - tip)) ** 2)));
      const c = at.clone().addScaledVector(d, len * t).addScaledVector(n, bend * t * t * len);
      return {
        l: arr(c.clone().addScaledVector(side, -w / 2).addScaledVector(n, -width * 0.1)),
        m: arr(c.clone().addScaledVector(n, width * 0.03)),
        r: arr(c.clone().addScaledVector(side, w / 2).addScaledVector(n, -width * 0.1)),
        col: mix(c0, c1, Math.min(1, t * 1.15)),
      };
    });
    const nl = arr(n.clone().addScaledVector(side, -0.35).normalize());
    const nr = arr(n.clone().addScaledVector(side, 0.35).normalize());
    const dim = (c: V3) => mix(c, [0, 0, 0], 0.26);
    for (let i = 0; i < K; i++) {
      const a = rows[i], b = rows[i + 1];
      s.tri(a.l, a.m, b.m, nl, nl, nl, a.col, a.col, b.col);
      s.tri(a.l, b.m, b.l, nl, nl, nl, a.col, b.col, b.col);
      s.tri(a.m, a.r, b.r, nr, nr, nr, dim(a.col), dim(a.col), dim(b.col));
      s.tri(a.m, b.r, b.m, nr, nr, nr, dim(a.col), dim(b.col), dim(b.col));
    }
  };
}

function build() {
  const s = new Sculpt();
  const up = vec(0, 1, 0);
  const feather = feathers(s);

  for (const k of [1, -1]) {
    const shoulder = vec(0.09 * k, 0.05, -0.16);
    const wrist = vec(0.6 * k, 0.12, -0.33);
    const hand = vec(0.92 * k, 0.15, -0.2);
    const on = (a: THREE.Vector3, b: THREE.Vector3, t: number, dy: number, dz: number) => a.clone().lerp(b, t).add(vec(0, dy, dz));
    const fan = (a: number, y: number) => vec(Math.sin(a) * k, y, Math.cos(a));
    for (let i = 0; i < 13; i++) { const t = i / 12; feather(on(shoulder, wrist, t, -0.012, 0.05), vec((0.05 + 0.26 * t) * k, -0.03, 1), up, 0.4 + 0.05 * Math.sin(t * 3), 0.082, mix(BROWN, PALE, 0.25), DARK, -0.05); }
    for (let i = 0; i < 10; i++) { const t = i / 9; feather(on(wrist, hand, t * 0.9, -0.008 - 0.002 * i, 0.03), fan(0.26 + t * 1.22, 0.05 + 0.12 * t), up, 0.5 + 0.12 * Math.sin(t * 2.6), 0.07 - 0.012 * t, mix(PALE, BROWN, 0.35 + 0.4 * t), DARK, 0.08 + 0.16 * t, 0.55); }
    for (let i = 0; i < 13; i++) { const t = i / 12; feather(on(shoulder, wrist, t, 0.008, 0.02), vec((0.05 + 0.2 * t) * k, -0.02, 1), up, 0.25, 0.085, MID, BROWN, -0.06); }
    for (let i = 0; i < 8; i++) { const t = i / 7; feather(on(wrist, hand, t * 0.85, 0.01, 0.01), fan(0.25 + t * 1.05, 0.06), up, 0.25 - 0.05 * t, 0.07, MID, BROWN, 0.04); }
    for (let i = 0; i < 14; i++) { const t = i / 13; feather(on(shoulder, wrist, t, 0.024, -0.005), vec((0.03 + 0.18 * t) * k, 0, 1), up, 0.14, 0.08, GOLD, MID, -0.08); }
    for (let i = 0; i < 7; i++) { const t = i / 6; feather(on(wrist, hand, t * 0.8, 0.022, -0.005), fan(0.2 + t, 0.03), up, 0.13, 0.065, GOLD, MID); }
    // Flügelbug: wächst aus der Schulter, vorne mit kleinen Deckfedern belegt
    const bow: number[][] = [[0.01, 0.03, -0.13, 0.07], [0.11, 0.052, -0.165, 0.062], [0.34, 0.086, -0.248, 0.045], [0.58, 0.118, -0.325, 0.034], [0.76, 0.136, -0.272, 0.024], [0.92, 0.15, -0.2, 0.01]];
    s.strand(bow.map(([x, y, z]) => [x * k, y, z] as P3), (t) => curve(bow, t)[3], (t) => curve(bow, t)[3] * 0.92, mix(MID, GOLD, 0.35), null, 40, 14);
    for (let row = 4; row >= 0; row--)
      for (let i = 0; i < 27; i++) {
        const t = 0.1 + ((i + (row % 2) * 0.5) / 27) * 0.86, a = [-0.75, -0.08, 0.02, 0.6, 1.2][row];
        const [x, y, z, r] = curve(bow, t), [x1, y1, z1] = curve(bow, t + 0.02);
        const along = vec((x1 - x) * k, y1 - y, z1 - z).normalize();
        const ahead = vec(0, 0, -1).addScaledVector(along, along.z).normalize(), high = new THREE.Vector3().crossVectors(along, ahead).multiplyScalar(k).normalize();
        if (high.y < 0) high.negate();
        const O = high.clone().multiplyScalar(Math.sin(a)).addScaledVector(ahead, Math.cos(a));
        const over = high.clone().multiplyScalar(Math.cos(a)).addScaledVector(ahead, -Math.sin(a)).multiplyScalar(row < 2 ? -1 : 1);
        const tone = mix(GOLD, MID, 0.25 + 0.3 * Math.abs(Math.sin(i * 7.3 + row * 2.1)) + (row < 2 ? 0.25 : 0));
        feather(vec(x * k, y, z).addScaledVector(O, r * 0.97), along.multiplyScalar(0.75).add(over), O, 0.05 + r * 0.7, 0.026 + r * 0.42, tone, mix(tone, BROWN, 0.45), -0.1, 0.4);
      }
  }
  // Schwanz
  for (let i = -5; i <= 5; i++) { const a = (i / 5) * 0.52; feather(vec(Math.sin(a) * 0.05, -0.005 + 0.004 * (5 - Math.abs(i)), 0.26), vec(Math.sin(a), -0.05, Math.cos(a)), up, 0.4 - (0.03 * Math.abs(i)) / 5, 0.075, PALE, DARK, 0, 0.86); }
  for (let i = -3; i <= 3; i++) { const a = (i / 3) * 0.42; feather(vec(Math.sin(a) * 0.05, 0.022, 0.16), vec(Math.sin(a), -0.06, Math.cos(a)), up, 0.24, 0.08, MID, BROWN); }

  // Rumpf und Kopf als Rotationskörper: z, Radius, Mittelhöhe
  const body = [[0.3, 0.02, 0.02], [0.22, 0.07, 0.02], [0.1, 0.108, 0.02], [-0.05, 0.122, 0.02], [-0.18, 0.112, 0.022], [-0.27, 0.085, 0.03], [-0.32, 0.06, 0.04]];
  const K = 12;
  const ring = ([z, r, y]: number[], g: number): V3 => [Math.cos((g / K) * 6.283) * r, Math.sin((g / K) * 6.283) * r * 0.9 + y, z];
  const tone = (z: number) => (z < -0.2 ? mix(MID, GOLD, Math.min(1, (-0.2 - z) * 7)) : mix(MID, BROWN, Math.max(0, Math.min(1, (z + 0.2) * 3))));
  for (let i = 0; i < body.length - 1; i++)
    for (let j = 0; j < K; j++) {
      const n = (g: number) => unit([Math.cos((g / K) * 6.283), Math.sin((g / K) * 6.283), i > 7 ? -0.6 : 0]);
      const c0 = tone(body[i][0]), c1 = tone(body[i + 1][0]);
      s.tri(ring(body[i], j), ring(body[i], j + 1), ring(body[i + 1], j + 1), n(j), n(j + 1), n(j + 1), c0, c0, c1);
      s.tri(ring(body[i], j), ring(body[i + 1], j + 1), ring(body[i + 1], j), n(j), n(j + 1), n(j), c0, c1, c1);
    }
  // Rückengefieder
  const rnd = random(3);
  for (let r = 0; r < 7; r++)
    for (let i = 0; i < 7; i++) {
      const z = 0.16 - r * 0.062;
      const a = ((i - 3 + (r % 2) * 0.5) / 3) * 1.15;
      const at = body.findIndex((p) => p[0] < z);
      const p = body[at - 1], q = body[at];
      const f = (p[0] - z) / (p[0] - q[0]);
      const R = p[1] + (q[1] - p[1]) * f;
      feather(vec(Math.sin(a) * R, Math.cos(a) * R * 0.9 + 0.026, z), vec(0, -0.03, 1), vec(Math.sin(a), Math.cos(a), 0), 0.105, 0.055, z < -0.2 ? GOLD : MID, z < -0.2 ? mix(GOLD, MID, 0.5) : mix(BROWN, MID, rnd() * 0.6), 0, 0.6);
    }
  // Beine und Fänge, im Flug eingezogen
  for (const k of [1, -1]) {
    const leg = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: V3) =>
      s.add(new THREE.SphereGeometry(1, 8, 6), new THREE.Matrix4().compose(vec(x * k, y, z), new THREE.Quaternion(), vec(sx, sy, sz)), c);
    leg(0.055, -0.105, -0.02, 0.034, 0.05, 0.042, MID);
    leg(0.055, -0.15, -0.025, 0.013, 0.04, 0.014, [0.92, 0.72, 0.24]);
    for (const [x, z] of [[0.034, -0.075], [0.055, -0.085], [0.074, -0.075], [0.055, 0.015]]) leg(x, -0.183, z, 0.011, 0.01, 0.03, [0.92, 0.72, 0.24]);
  }
  return s.geometry();
}

/** Hals und Kopf: rundliche Form, goldenes Gefieder, grosse warme Augen und ein Hakenschnabel */
function buildHead() {
  const s = new Sculpt();
  const feather = feathers(s);
  const LIGHT: V3 = [0.9, 0.72, 0.45], EYE: V3 = [0.95, 0.6, 0.14], INK: V3 = [0.09, 0.06, 0.06];
  const C: P3 = [0, 0.092, -0.445], R: P3 = [0.083, 0.082, 0.096];
  const neck = (v: number): [P3, number] => {
    const z = -0.19 - 0.24 * v;
    return [[0, 0.024 + 0.062 * smooth(v, 0, 1), z], 0.114 - 0.042 * smooth(v, 0, 0.85) + 0.012 * v];
  };
  s.face((u, v) => { const [c, r] = neck(v), a = u * Math.PI * 2; return [Math.sin(a) * r, c[1] + Math.cos(a) * r * 0.94, c[2]]; }, (_, v) => neck(v)[0], 28, 10, (u, v) => mixTo(MID, GOLD, Math.min(1, v * 1.6) * (0.6 + 0.4 * Math.cos(u * Math.PI * 2))));
  s.face((u, v) => {
    const a = u * Math.PI * 2, b = v * Math.PI, y = Math.cos(b), z = -Math.sin(b) * Math.cos(a), x = Math.sin(b) * Math.sin(a);
    // flachere Stirn, volle Wangen
    return [C[0] + x * R[0] * (1 + 0.06 * smooth(-y, 0, 0.7)), C[1] + y * R[1] * (1 - 0.1 * smooth(-z, 0.3, 1) * smooth(y, 0, 1)), C[2] + z * R[2]];
  }, () => C, 40, 28, (_, v) => mixTo(LIGHT, GOLD, smooth(v, 0.15, 0.75)));

  // Gefieder in versetzten Reihen vom Scheitel über Hals und Brust
  const rnd = random(8);
  for (let row = 0; row < 11; row++) {
    const v = row / 10, [c, r] = neck(1 - v), n = 15;
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2, O = vec(Math.sin(a), Math.cos(a), 0);
      const lit = 0.5 + 0.5 * Math.cos(a), base = mix(mix(GOLD, LIGHT, 0.5 * lit), MID, v * 0.75 + rnd() * 0.12);
      feather(vec(O.x * r, c[1] + O.y * r * 0.94, c[2] - 0.012), vec(O.x * 0.16, O.y * 0.16, 1), O, 0.066 + 0.03 * v, 0.036 + 0.008 * v, base, mix(base, BROWN, 0.45), -0.12, 0.35);
    }
  }
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 9; i++) {
      const b = 0.25 + row * 0.27, a = ((i + (row % 2) * 0.5) / 9 - 0.5) * 3.6;
      const O = vec(Math.sin(a) * Math.sin(b), Math.cos(a) * Math.sin(b), Math.cos(b)); // um die Achse nach hinten
      if (O.y < -0.35) continue;
      const base = mix(LIGHT, GOLD, 0.25 + rnd() * 0.4);
      feather(vec(C[0] + O.x * R[0], C[1] + O.y * R[1], C[2] + 0.02 + O.z * R[2] * 0.7 - 0.05), vec(O.x * 0.5, O.y * 0.4, 1), O, 0.06, 0.03, base, mix(base, MID, 0.5), -0.1, 0.35);
    }

  // Schnabel: gelbe Wachshaut, dunkler Haken, freundlich hochgezogener Schnabelwinkel
  const CERE: V3 = [0.98, 0.78, 0.22], HORN: V3 = [0.25, 0.24, 0.29];
  const beakTone = (_: number, v: number): V3 => mixTo(CERE, HORN, smooth(v, 0.3, 0.55));
  s.strand([[0, 0.093, -0.505], [0, 0.097, -0.56], [0, 0.083, -0.604], [0, 0.05, -0.622], [0, 0.027, -0.612]], (t) => 0.036 * (1 - t ** 1.5) + 0.001, (t) => 0.029 * (1 - t ** 1.7) + 0.001, beakTone, [0, 0.03, -0.5], 24, 16);
  s.strand([[0, 0.06, -0.505], [0, 0.056, -0.55], [0, 0.049, -0.592]], (t) => 0.027 * (1 - t ** 2) + 0.001, (t) => 0.013 * (1 - t ** 2) + 0.001, (_, v) => mixTo(CERE, HORN, 0.25 + smooth(v, 0.3, 0.8) * 0.6), [0, 0.1, -0.5], 14, 12);
  for (const k of [1, -1]) {
    s.cord([[0.022 * k, 0.068, -0.572], [0.034 * k, 0.066, -0.535], [0.049 * k, 0.071, -0.512], [0.058 * k, 0.081, -0.5]], 0.0052, mix(CERE, [0.75, 0.4, 0.15], 0.35), 14);
    s.pebble([0.03 * k, 0.1, -0.543], [0.0035, 0.0045, 0.007], HORN, 1, 8);

    // Auge als gewölbte Kappe, Farbringe ohne harte Schichten
    const A = vec(0.72 * k, 0.2, -0.66).normalize(), U = new THREE.Vector3().crossVectors(vec(0, 1, 0), A).normalize(), V = new THREE.Vector3().crossVectors(A, U);
    const cap = (cu: number, cv: number, size: number, high: number, lift: number, tint: (u: number, v: number) => V3, rings: number) =>
      s.face((u, v) => {
        const a = u * Math.PI * 2, d = A.clone().addScaledVector(U, cu + Math.cos(a) * v * size).addScaledVector(V, cv + Math.sin(a) * v * size * high).normalize(), h = 1 + lift + 0.07 * size * (1 - v * v);
        return [C[0] + d.x * R[0] * h, C[1] + d.y * R[1] * h, C[2] + d.z * R[2] * h];
      }, () => C, 56, rings, tint);
    cap(0, 0, 0.4, 1, 0.055, (u, v) => {
      // oberes Lid, leicht gesenkt: ruhiger, freundlicher Blick
      const high = Math.sin(u * Math.PI * 2) * v + 0.1 * (Math.cos(u * Math.PI * 2) * v) ** 2;
      if (high > 0.76) return mix(GOLD, MID, 0.45);
      if (high > 0.69) return INK;
      if (v > 0.84) return INK;
      if (v < 0.45) return INK;
      const low = 0.5 - 0.5 * Math.sin(u * Math.PI * 2);
      return mixTo(mixTo(EYE, [0.62, 0.3, 0.06], smooth(v, 0.6, 0.84) * 0.6), [1, 0.86, 0.42], low * 0.75);
    }, 40);
    cap(-0.12, 0.09, 0.1, 1.1, 0.1, () => [1, 1, 1], 4);
    cap(0.11, -0.13, 0.05, 1, 0.1, () => [1, 0.95, 0.82], 4);
    // sanft geschwungene Braue, aussen nicht hinuntergezogen
    const brow: P3[] = [-1, -0.5, 0, 0.5, 1].map((q) => {
      const d = A.clone().addScaledVector(U, q * 0.44).addScaledVector(V, 0.55 - 0.17 * q * q + 0.11 * q * k).normalize();
      return [C[0] + d.x * R[0] * 1.07, C[1] + d.y * R[1] * 1.07, C[2] + d.z * R[2] * 1.07];
    });
    s.strand(brow, (t) => 0.0062 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) + 0.0005, () => 0.005, mix(MID, BROWN, 0.1), C, 16, 8);
  }
  return s.geometry();
}

const paint = common + /* glsl */ `
varying vec3 vP, vN, vC;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  if (dot(N, V) < 0.) N = -N;
  float rim = pow(1. - abs(dot(N, V)), 3.);
  float k = smoothstep(.02, .20, dot(N, uSun));
  vec3 c = mix(vC * vec3(.72, .72, .86) * uAmb, vC * vec3(1.16, 1.09, .95) * uKey, k) + vec3(1., .9, .6) * uKey * rim * .18 * k;
  gl_FragColor = vec4(finish(uAir.y > 0. ? haze(c, vP) : c), 1.);
}`;

export class Eagle extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  readonly head: THREE.Mesh;
  private phase = 0;
  private beat = 0;
  private fold = 0;

  constructor() {
    super(
      build(),
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uWing: { value: new THREE.Vector3() }, uPerch: { value: 0 } },
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
attribute vec3 color;
uniform vec3 uWing; // Phase, Schlagstärke, angelegt
uniform float uPerch; // 1 = steht am Boden, Flügel gefaltet
varying vec3 vP, vN, vC;
void main() {
  vec3 q = position, n = normal;
  float k = sign(q.x), r = max(abs(q.x) - .09, 0.);
  // angelegte Flügel: nach hinten und innen
  float f = uWing.z * smoothstep(0., .5, r);
  q.x -= k * r * .42 * uWing.z;
  q.z += r * .55 * f;
  q.x = mix(q.x, k * (.09 + r * .17), uPerch * step(.0001, r));
  q.z += r * .30 * uPerch;
  if (r == 0. && q.y < -.09) q.y = mix(-.07, q.y, uPerch);
  // Flügelschlag, die Spitze läuft nach
  float a = uWing.y * sin(uWing.x - r * 1.5) + .16 - .10 * uWing.z - .75 * uPerch;
  float c = cos(a * smoothstep(0., .35, r)), s = sin(a * smoothstep(0., .35, r));
  float x = abs(q.x) - .09;
  if (r > 0.) {
    q.x = k * (.09 + x * c - (q.y - .05) * s);
    q.y = .05 + x * s + (q.y - .05) * c;
    n = vec3(n.x * c - n.y * s * k, n.x * s * k + n.y * c, n.z);
  }
  vec4 w = modelMatrix * vec4(q, 1.);
  vP = w.xyz;
  vN = mat3(modelMatrix) * n;
  vC = color;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
        fragmentShader: common + /* glsl */ `
varying vec3 vP, vN, vC;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  if (dot(N, V) < 0.) N = -N;
  float rim = pow(1. - abs(dot(N, V)), 3.);
  float k = smoothstep(.30, .42, dot(N, uSun));
  vec3 c = mix(vC * vec3(.62, .66, .84) * uAmb, vC * vec3(1.28, 1.18, .98) * uKey, k) + vec3(1., .9, .6) * uKey * rim * .18 * k;
  gl_FragColor = vec4(finish(uAir.y > 0. ? haze(c, vP) : c), 1.);
}`,
      }),
    );
    this.head = new THREE.Mesh(
      buildHead(),
      new THREE.ShaderMaterial({
        uniforms: shared,
        side: THREE.DoubleSide,
        vertexShader: 'attribute vec3 color; varying vec3 vP, vN, vC; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: paint,
      }),
    );
    this.head.frustumCulled = false;
    this.add(this.head);
    this.scale.setScalar(EAGLE_SCALE);
    this.rotation.order = 'YXZ';
    this.frustumCulled = false;
  }

  animate(dt: number, flap: number, dive: number, perch = 0) {
    const p = perch * perch * (3 - 2 * perch);
    this.material.uniforms.uPerch.value = p;
    this.beat += (0.05 + flap * 0.62 - this.beat) * Math.min(1, dt * 5);
    this.fold += (dive - this.fold) * Math.min(1, dt * 4);
    this.phase += dt * (1.6 + flap * 7.5);
    this.material.uniforms.uWing.value.set(this.phase, this.beat * (1 - this.fold) * (1 - p), this.fold * (1 - p));
  }
}
