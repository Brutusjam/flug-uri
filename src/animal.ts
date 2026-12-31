import * as THREE from 'three';
import type { Pelt } from './pelt';
import type { PeltJob } from './pelt.worker';
import { common, shared } from './shaders';
import { BONE, breed, breedKey, type Beast } from './species';

export type { Kind } from './species';

const coat = () =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...shared, uLight: { value: 1 } },
    vertexShader: `#include <common>
#include <skinning_pars_vertex>
attribute vec4 color; attribute float fur; varying vec3 vP, vN, vC, vR, vRN; varying float vA, vF;
void main() {
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  vec3 transformed = position;
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * objectNormal; vC = color.rgb; vA = color.a; vF = fur; vR = position; vRN = normal;
  // über modelViewMatrix, sonst zittern feine Teile: so weit vom Nullpunkt sind Weltkoordinaten nur auf 4 mm genau
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.);
}`,
    fragmentShader: common + /* glsl */ `
varying vec3 vP, vN, vC, vR, vRN; varying float vA, vF;
uniform float uLight, uHair;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP), a = vC;
  if (dot(N, V) < -.35) N = -N;
  // gemalte Haarstriche entlang des Körpers
  vec2 q = abs(vRN.y) > .75 ? vec2(vR.x * 70., vR.z * 13.) : vec2((vR.z + vR.y * .5) * 60., vR.y * 12. - vR.z * 8.);
  float h = texture2D(uNoise, q * uHair / 16.).r - .5, big = texture2D(uNoise, vR.zy * 2.6 * uHair / 16. + .3).b - .5;
  a *= 1. + vF * ((smoothstep(-.16, .16, h) - .5) * .12 + big * .22);
  a = mix(a, a * vec3(1.12, 1., .84), vF * clamp(big * 2.5 + .3, 0., 1.) * .5);
  float n = dot(N, uSun) + h * .3 * vF, s = uLight * cloudShadow(vP.xz) * smoothstep(.12, .5, vA);
  float k = smoothstep(.0, .16, n) * s, hi = smoothstep(.55, .75, n) * s, ao = mix(.52, 1., vA);
  // kühler Himmel von oben, warmer Widerschein der Wiese von unten
  vec3 amb = mix(vec3(.72, .74, .56), vec3(.74, .80, .96), smoothstep(-.7, .6, N.y));
  vec3 shade = (a * amb + vec3(.01, .015, .03)) * uAmb * ao;
  vec3 c = mix(shade, a * vec3(1.13, 1.05, .90) * uKey * mix(.8, 1., vA), k) + a * vec3(.13, .10, .03) * uKey * hi;
  c += a * vec3(.10, .03, .0) * uKey * k * (1. - smoothstep(.1, .45, n));
  c += vec3(1., .93, .75) * uKey * pow(1. - max(dot(N, V), 0.), 3.) * (.10 + .34 * k) * smoothstep(-.3, .4, N.y + .2) * ao;
  gl_FragColor = vec4(finish(haze(c, vP)), 1.);
}`,
  });
/** Haarstriche: beim Murmeltier feiner, bei der Kuh gröber */
const HAIR: Record<Beast, number> = { steinbock: 1, gaemse: 1, murmeltier: 2.2, kuh: 0.9 };
/** Eigenes Licht je Schattenstufe, damit sich Tiere das Material teilen */
const coats = new Map<string, THREE.ShaderMaterial>();
const coatOf = (kind: Beast, sunny: boolean) => {
  const key = `${kind}${sunny}`;
  let m = coats.get(key);
  if (!m) {
    coats.set(key, (m = coat()));
    m.uniforms.uHair = { value: HAIR[kind] };
    m.uniforms.uLight.value = sunny ? 1 : 0.15;
  }
  return m;
};

// ---------- Gestalten entstehen im Hintergrund und werden von allen Tieren einer Art geteilt
type Shape = { level: (THREE.BufferGeometry | null)[]; asked: boolean[] };
const shapes = new Map<string, Shape>(), waiting = new Map<number, (p: Pelt) => void>();
const none = new THREE.BufferGeometry();
let worker: Worker | null = null, jobs = 0;
function toGeometry(p: Pelt) {
  const g = new THREE.BufferGeometry(), n = new THREE.InterleavedBuffer(p.normal, 4);
  g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(n, 3, 0, true));
  g.setAttribute('fur', new THREE.InterleavedBufferAttribute(n, 1, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(p.color, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(p.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(p.skinWeight, 4, true));
  g.setIndex(new THREE.BufferAttribute(p.index, 1));
  return g;
}
function shape(kind: Beast, male: boolean, level: number) {
  const key = breedKey(kind, male);
  let s = shapes.get(key);
  if (!s) shapes.set(key, (s = { level: [null, null, null], asked: [false, false, false] }));
  if (!s.asked[level]) {
    s.asked[level] = true;
    if (!worker) {
      worker = new Worker(new URL('./pelt.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; pelt: Pelt }>) => { waiting.get(e.data.id)!(e.data.pelt); waiting.delete(e.data.id); };
    }
    const own = s;
    waiting.set(++jobs, (p) => { own.level[level] = toGeometry(p); });
    worker.postMessage({ id: jobs, kind, male, level } satisfies PeltJob);
  }
  // Bis die gewünschte Stufe fertig ist, hilft die nächstbeste
  return s.level[level] ?? s.level[1] ?? s.level[2] ?? s.level[0] ?? none;
}

const SIZE: Record<Beast, number> = { steinbock: 1.08, gaemse: 0.9, murmeltier: 1.25, kuh: 1 };
/** Höhe bis zum Kopf in Metern */
const TALL: Record<Beast, number> = { steinbock: 1.4, gaemse: 1.2, murmeltier: 0.6, kuh: 1.6 };
/** Hals und Kopf beim Äsen */
const GRAZE: Record<Beast, [number, number]> = { steinbock: [-1.72, 0.1], gaemse: [-1.72, 0.1], murmeltier: [-0.6, 0.1], kuh: [-1.12, 0.25] };
const { lerp, smoothstep } = THREE.MathUtils;

/** Ein Tier mit Haltung und Gang. Ursprung zwischen den Füssen, Blick nach -z. */
export class Animal extends THREE.Group {
  /** Nächstes Tier vor der Kamera, darum legt sich die Schattenkarte */
  static readonly focus = { at: new THREE.Vector3(), d: Infinity };
  /** Vergrösserung der Kamera, 1 = normaler Blick */
  static lens = 1;
  readonly tall: number;
  /** Kopf hoch 1, äsend 0 */
  head = 0;
  /** Blickrichtung des Kopfs relativ zum Körper */
  look = 0;
  speed = 0;
  /** Murmeltier: Männchen machen */
  upright = 0;
  private readonly body: THREE.SkinnedMesh;
  private readonly bones: THREE.Bone[];
  private readonly rest: THREE.Vector3;
  private level = 2;
  private phase = Math.random() * 6;
  private clock = Math.random() * 9;
  private flick = Math.random() * 6;
  private h = 0;
  private l = 0;
  private u = 0;
  private v = 0;

  constructor(readonly kind: Beast, private readonly male: boolean) {
    super();
    const size = SIZE[kind] * (kind === 'steinbock' && !male ? 0.8 : 1) * (0.93 + Math.random() * 0.14);
    this.scale.setScalar(size);
    this.tall = TALL[kind] * size;
    this.rotation.order = 'YXZ';
    const { joints } = breed(kind, male);
    this.bones = joints.map(([, up, at]) => {
      const o = up < 0 ? [0, 0, 0] : joints[up][2], b = new THREE.Bone();
      b.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]);
      b.rotation.order = 'YXZ';
      return b;
    });
    joints.forEach(([, up], i) => { if (up >= 0) this.bones[up].add(this.bones[i]); });
    this.rest = this.bones[0].position.clone();
    this.body = new THREE.SkinnedMesh(none, coatOf(kind, true));
    // Eigene Hülle, sonst rechnet three.js jeden Punkt einzeln nach
    this.body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TALL[kind] * 0.5, 0), kind === 'kuh' ? 2 : kind === 'murmeltier' ? 0.7 : 1.5);
    this.body.layers.enable(1);
    // Das Skelett bleibt ausserhalb der Welt, damit die Knochen im genauen Bereich nahe beim Nullpunkt rechnen
    this.bones[0].updateMatrixWorld(true);
    this.body.bindMode = THREE.DetachedBindMode;
    this.body.bind(new THREE.Skeleton(this.bones), new THREE.Matrix4());
    this.add(this.body);
    shape(kind, male, 2);
  }

  setLight(sunny: boolean) {
    this.body.material = coatOf(this.kind, sunny);
  }

  /** Je nach Grösse im Bild eine feinere oder einfachere Gestalt */
  private refine() {
    const d = this.position.distanceTo(shared.uCam.value), far = (d / this.tall) * (shared.uLean.value ? 1.8 : 1) / Animal.lens;
    if (this.visible && d < Animal.focus.d) { Animal.focus.d = d; Animal.focus.at.copy(this.position); }
    const [a, b] = [11, 42].map((x, i) => x * (this.level > i ? 0.9 : 1.1));
    this.level = far < a ? 0 : far < b ? 1 : 2;
    const g = shape(this.kind, this.male, this.level);
    if (this.body.geometry !== g) this.body.geometry = g;
    this.body.visible = g !== none;
  }

  animate(dt: number) {
    this.refine();
    const e = (r: number) => 1 - Math.exp(-dt * r), B = this.bones, b = (n: keyof typeof BONE) => B[BONE[n]];
    this.clock += dt;
    this.h += (this.head - this.h) * e(5);
    this.l += (this.look - this.l) * e(6);
    this.u += (this.upright - this.u) * e(7);
    this.v += (this.speed - this.v) * e(8);
    const small = this.kind === 'murmeltier', { u, h, clock } = this;
    const run = smoothstep(this.v, 2.5, 6), go = Math.min(1, this.v / 0.5);
    this.phase += dt * go * (small ? 9 + this.v * 2.4 : 4.5 + this.v * 1.25);
    const chew = Math.sin(clock * 5) * 0.03 * (1 - h) + Math.sin(clock * 1.3) * 0.025, [neck, face] = GRAZE[this.kind];
    b('hals').rotation.set(lerp(neck, 0, h) + chew - u * 0.55 - run * 0.4, this.l * h * 0.45, 0);
    b('kopf').rotation.set(lerp(face, 0, h) + chew * 0.8 - u * 0.6 + run * 0.35, this.l * h * 0.55, Math.sin(clock * 0.7) * 0.04 * h);

    const amp = (0.3 + run * 0.42) * go;
    (['vr', 'vl', 'hr', 'hl'] as const).forEach((n, i) => {
      // Schritt über Kreuz, im Galopp schwingen Vorder- und Hinterbeine paarweise
      const front = i < 2, at = this.phase + (i === 0 || i === 3 ? 0 : Math.PI), gallop = this.phase * 1.1 + (front ? 0 : 2.4) + (i % 2) * 0.35;
      const swing = lerp(Math.sin(at), Math.sin(gallop), run) * amp;
      // Solange das Bein nach vorn geht, ist es angewinkelt
      const lift = Math.max(0, lerp(Math.cos(at), Math.cos(gallop), run)) * go * (0.55 + run * 0.75);
      b(n).rotation.x = swing + lift * (front ? 0.22 : 0.3) - u * (front ? 0.75 : 1.2);
      b(`${n}2`).rotation.x = lift * (front ? -1 : -0.75) + u * (front ? 0.9 : 0);
    });
    const hop = run * Math.abs(Math.sin(this.phase * 0.55)) * (small ? 0.05 : 0.16), breath = Math.sin(clock * 1.8) * 0.004 * (1 - go);
    b('rumpf').position.set(0, this.rest.y + hop + breath * (small ? 0.4 : 1) + u * 0.005, this.rest.z);
    b('rumpf').rotation.x = run * Math.sin(this.phase * 1.1) * 0.09 + u * 1.2 - (small ? 0 : (1 - h) * 0.035);
    // Schwanz: schlägt ab und zu, beim Männchen liegt er am Boden
    if ((this.flick -= dt) < 0) this.flick = 2.5 + Math.random() * 6;
    const wag = Math.sin(Math.min(1.2, this.flick) * 5.236 * 2) * smoothstep(1.2 - this.flick, 0, 0.3);
    b('schwanz').rotation.set((small ? -1.05 * u : 0) + (small ? 0.12 * Math.abs(wag) : 0.05 * Math.sin(clock * 0.9)) + run * (small ? 0.2 : 0.7), 0, wag * (this.kind === 'kuh' ? 0.4 : 0.3));
    // Die Glocke hängt immer nach unten und schwingt etwas nach
    if (B[BONE.glocke]) b('glocke').rotation.set(-b('hals').rotation.x - b('rumpf').rotation.x + Math.sin(this.phase * 2) * 0.16 * go, 0, Math.sin(this.phase) * 0.1 * go);
    B[0].updateMatrixWorld(true);
  }

  dispose() {
    this.body.skeleton.dispose();
  }
}
/** Nur für die Entwicklung: die Gestalt in der gewünschten Feinheit, sobald sie fertig ist */
export const shapeOf = (a: Animal) => { const x = a as unknown as { kind: Beast; male: boolean; level: number }; return shapes.get(breedKey(x.kind, x.male))?.level[x.level]; };
