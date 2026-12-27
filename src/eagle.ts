import * as THREE from 'three';
import { TriangleSoup, random, unit, type V3 } from './mesh';
import { common, shared } from './shaders';

/** Gross genug, um ein Mädchen zu tragen: rund 15 m Spannweite */
export const EAGLE_SCALE = 5.5;
/** Höhe der Körpermitte über dem Boden, wenn der Adler steht */
export const STAND = 1.03;
/** Sitzplatz auf dem Rücken, in Adler-Einheiten */
export const SEAT = new THREE.Vector3(0, 0.13, -0.19);

const DARK: V3 = [0.17, 0.13, 0.12];
const BROWN: V3 = [0.31, 0.22, 0.17];
const MID: V3 = [0.43, 0.31, 0.21];
const GOLD: V3 = [0.74, 0.57, 0.34];
const PALE: V3 = [0.9, 0.87, 0.79];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const arr = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];

/** Steinadler aus einzelnen Federn. Blickt nach -z, rechter Flügel nach +x, Spannweite knapp 3 Einheiten. */
function build() {
  const s = new TriangleSoup();
  const up = vec(0, 1, 0);

  const feather = (at: THREE.Vector3, dir: THREE.Vector3, normal: THREE.Vector3, len: number, width: number, c0: V3, c1: V3, bend = 0, tip = 0.8) => {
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
    // Flügelbug
    for (const [a, b, r0, r1] of [[shoulder, wrist, 0.05, 0.034], [wrist, hand, 0.034, 0.012]] as [THREE.Vector3, THREE.Vector3, number, number][]) {
      const d = b.clone().sub(a).normalize();
      const x = new THREE.Vector3().crossVectors(d, up).normalize();
      const y = new THREE.Vector3().crossVectors(x, d);
      for (let i = 0; i < 7; i++) {
        const [q0, q1] = [i, i + 1].map((j) => x.clone().multiplyScalar(Math.cos((j / 7) * 6.283)).addScaledVector(y, Math.sin((j / 7) * 6.283)));
        const P = [a.clone().addScaledVector(q0, r0), a.clone().addScaledVector(q1, r0), b.clone().addScaledVector(q1, r1), b.clone().addScaledVector(q0, r1)].map(arr);
        s.tri(P[0], P[1], P[2], arr(q0), arr(q1), arr(q1), MID);
        s.tri(P[0], P[2], P[3], arr(q0), arr(q1), arr(q0), MID);
      }
    }
  }
  // Schwanz
  for (let i = -5; i <= 5; i++) { const a = (i / 5) * 0.52; feather(vec(Math.sin(a) * 0.05, -0.005 + 0.004 * (5 - Math.abs(i)), 0.26), vec(Math.sin(a), -0.05, Math.cos(a)), up, 0.4 - (0.03 * Math.abs(i)) / 5, 0.075, PALE, DARK, 0, 0.86); }
  for (let i = -3; i <= 3; i++) { const a = (i / 3) * 0.42; feather(vec(Math.sin(a) * 0.05, 0.022, 0.16), vec(Math.sin(a), -0.06, Math.cos(a)), up, 0.24, 0.08, MID, BROWN); }

  // Rumpf und Kopf als Rotationskörper: z, Radius, Mittelhöhe
  const body = [[0.3, 0.02, 0.02], [0.22, 0.07, 0.02], [0.1, 0.108, 0.02], [-0.05, 0.122, 0.02], [-0.18, 0.112, 0.022], [-0.27, 0.085, 0.03], [-0.33, 0.07, 0.042], [-0.39, 0.077, 0.052], [-0.45, 0.074, 0.054], [-0.5, 0.05, 0.048], [-0.525, 0.02, 0.042]];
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
  // Schnabel
  const beak: V3 = [0.95, 0.75, 0.2];
  const hook: V3 = [0.2, 0.18, 0.18];
  for (const k of [1, -1]) {
    s.tri([0, 0.075, -0.515], [0.026 * k, 0.045, -0.51], [0, 0.03, -0.6], [0, 1, 0], [k, 0, 0], [0, 0, -1], beak, beak, hook);
    s.tri([0.026 * k, 0.045, -0.51], [0, 0.012, -0.51], [0, 0.03, -0.6], [k, 0, 0], [0, -1, 0], [0, -1, 0], beak, beak, hook);
  }
  return s.geometry();
}

export class Eagle extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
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
  vec3 c = mix(vC * vec3(.62, .66, .84), vC * vec3(1.28, 1.18, .98), k) + vec3(1., .9, .6) * rim * .18 * k;
  gl_FragColor = vec4(finish(c), 1.);
}`,
      }),
    );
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
