import * as THREE from 'three';
import { Animal } from './animal';
import { Figure, figureMaterial, type Look } from './figure';
import type { Houses } from './houses';
import { type V3 } from './mesh';
import { Sculpt } from './sculpt';
import { common, shared } from './shaders';
import type { Walker } from './walk';
import type { Dairy, World } from './world';

/** Höhe des Bügels, an dem man die Kanne trägt */
export const BAIL = 0.5;
const RAMP = 0.42;
const WOOD: V3 = [0.52, 0.37, 0.24], STEEL: V3 = [0.74, 0.77, 0.8];
const tone = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
const box = (s: Sculpt, x: number, y: number, z: number, w: number, h: number, d: number, c: V3) => s.add(new THREE.BoxGeometry(w, h, d), at(x, y, z), c);

export const SENN: Look = {
  skin: [0.86, 0.63, 0.48], hair: [0.34, 0.24, 0.16], hairLight: [0.52, 0.39, 0.26], jacket: [0.22, 0.36, 0.56], yoke: [0.17, 0.27, 0.44], zip: [0.95, 0.93, 0.86], shirt: [0.93, 0.9, 0.82],
  trim: [0.93, 0.9, 0.8], trousers: [0.33, 0.27, 0.22], boots: [0.25, 0.18, 0.14], laces: [0.6, 0.45, 0.3], eyes: [0.3, 0.42, 0.5], adult: true, cargo: true,
};
export const KAESER: Look = {
  skin: [0.92, 0.7, 0.56], hair: [0.45, 0.27, 0.16], hairLight: [0.65, 0.43, 0.26], jacket: [0.95, 0.94, 0.9], yoke: [0.86, 0.86, 0.83], zip: [0.5, 0.56, 0.6], shirt: [0.55, 0.68, 0.74],
  trim: [0.93, 0.9, 0.8], trousers: [0.88, 0.88, 0.85], boots: [0.9, 0.9, 0.88], laces: [0.8, 0.8, 0.78], eyes: [0.28, 0.2, 0.12], adult: true, long: true,
};

/** Milchkanne aus Aluminium mit Deckel, zwei Griffen und Bügel; Ursprung am Boden */
function churn() {
  const s = new Sculpt(), dark = tone(STEEL, 0.72);
  s.loft([[0, 0.122, 0.122], [0.012, 0.13, 0.13], [0.05, 0.13, 0.13], [0.15, 0.13, 0.13], [0.25, 0.13, 0.13], [0.29, 0.122, 0.122], [0.33, 0.092, 0.092], [0.35, 0.082, 0.082], [0.385, 0.082, 0.082]], (_, v) => (v < 0.06 ? dark : STEEL), 28);
  for (const y of [0.045, 0.262]) s.loft([[y - 0.008, 0.129, 0.129], [y, 0.137, 0.137], [y + 0.008, 0.129, 0.129]], tone(STEEL, 0.86), 28);
  s.loft([[0.378, 0.09, 0.09], [0.384, 0.097, 0.097], [0.4, 0.097, 0.097], [0.408, 0.08, 0.08], [0.418, 0.03, 0.03]], tone(STEEL, 1.12), 24);
  for (const k of [1, -1]) s.cord([[0.105 * k, 0.315, 0], [0.155 * k, 0.32, 0], [0.16 * k, 0.27, 0], [0.128 * k, 0.225, 0]], 0.011, dark, 14);
  s.cord([[0, 0.36, -0.086], [0, 0.43, -0.1], [0, BAIL - 0.01, -0.05], [0, BAIL, 0], [0, BAIL - 0.01, 0.05], [0, 0.43, 0.1], [0, 0.36, 0.086]], 0.0075, dark, 26);
  s.cord([[0, BAIL, -0.045], [0, BAIL + 0.002, 0], [0, BAIL, 0.045]], 0.015, WOOD, 10);
  return s.geometry();
}
/** Holzrampe für die Kannen, die Beine reichen in den Hang hinein */
function ramp() {
  const s = new Sculpt();
  for (let i = 0; i < 5; i++) box(s, 0, RAMP - 0.03, -0.32 + i * 0.16, 1.9, 0.055, 0.15, tone(WOOD, 0.95 + (i % 3) * 0.08));
  for (const x of [-0.82, 0.82]) for (const z of [-0.3, 0.3]) box(s, x, 0, z, 0.1, RAMP * 2 - 0.12, 0.1, tone(WOOD, 0.72));
  for (const z of [-0.3, 0.3]) box(s, 0, RAMP - 0.12, z, 1.75, 0.1, 0.06, tone(WOOD, 0.8));
  return s.geometry();
}
/** Pfosten mit Käselaib obenauf und Rahmen für die Tafel */
function post() {
  const s = new Sculpt(), RIND: V3 = [0.86, 0.6, 0.22], INNER: V3 = [0.98, 0.86, 0.48];
  for (const x of [-0.72, 0.72]) box(s, x, 0.9, 0, 0.1, 3, 0.1, tone(WOOD, 0.8));
  box(s, 0, 1.95, 0, 1.56, 0.62, 0.06, WOOD);
  for (const y of [1.62, 2.28]) box(s, 0, y, 0, 1.7, 0.08, 0.12, tone(WOOD, 0.7));
  // Laib auf der Kante, ein Stück ist herausgeschnitten
  const R = 0.36, cut = 0.85, y = 2.67, turn = (a: number): [number, number] => [Math.sin(a) * R, y + Math.cos(a) * R];
  for (let i = 0; i < 30; i++) {
    const a = cut + (i / 30) * (Math.PI * 2 - cut), b = cut + ((i + 1) / 30) * (Math.PI * 2 - cut), [ax, ay] = turn(a), [bx, by] = turn(b), m = (a + b) / 2;
    s.quad([ax, ay, 0.1], [bx, by, 0.1], [bx, by, -0.1], [ax, ay, -0.1], [Math.sin(m), Math.cos(m), 0], tone(RIND, 0.85));
    for (const z of [0.1, -0.1]) s.tri([0, y, z], [ax, ay, z], [bx, by, z], [0, 0, Math.sign(z)], [0, 0, Math.sign(z)], [0, 0, Math.sign(z)], RIND);
  }
  for (const [a, k] of [[0, 1], [cut, -1]]) {
    const [x, h] = turn(a), n: V3 = [Math.cos(a) * k, -Math.sin(a) * k, 0];
    s.quad([0, y, 0.1], [x, h, 0.1], [x, h, -0.1], [0, y, -0.1], n, INNER);
  }
  for (const [x, h, r] of [[-0.12, 0.13, 0.035], [-0.2, -0.05, 0.028], [0.05, -0.18, 0.04], [0.2, -0.08, 0.03], [-0.08, -0.12, 0.022]]) for (const z of [0.1, -0.1]) s.pebble([x, y + h, z], [r, r, 0.006], tone(RIND, 0.72), 1, 10);
  return s.geometry();
}

/** Beschriftete Tafel, im selben Licht wie alles andere */
function board(lines: [string, string]) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 768; c.height = 300;
  g.fillStyle = '#f3e6c4';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = g.fillStyle = '#5b3420';
  g.lineWidth = 10;
  g.strokeRect(16, 16, c.width - 32, c.height - 32);
  g.textAlign = 'center';
  lines.forEach((t, i) => {
    let size = i ? 78 : 104;
    do g.font = `800 ${size}px 'Alegreya Sans', sans-serif`; while (g.measureText(t).width > 690 && (size -= 4) > 30);
    g.fillText(t, c.width / 2, i ? 240 : 138);
  });
  const map = new THREE.CanvasTexture(c), mat = figureMaterial();
  map.anisotropy = 8;
  map.colorSpace = THREE.NoColorSpace;
  mat.uniforms.uMap = { value: map };
  mat.vertexShader = mat.vertexShader.replace('varying vec3 vP, vN, vC;', 'varying vec3 vP, vN; varying vec2 vU;').replace('vC = color;', 'vU = uv;').replace('attribute vec3 color; ', '');
  mat.fragmentShader = mat.fragmentShader.replace('varying vec3 vP, vN, vC;', 'varying vec3 vP, vN; varying vec2 vU; uniform sampler2D uMap;').replace('vec3 N = normalize(vN)', 'vec3 vC = texture2D(uMap, vU).rgb; vec3 N = normalize(vN)');
  return new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.547).translate(0, 1.95, 0.05), mat);
}

/** Rauchfahne, weit herum zu sehen */
function smoke() {
  const N = 44, g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N }, (_, i) => i / N), 1));
  g.instanceCount = N;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: common + `attribute float seed; varying vec2 vQ; varying vec3 vP; varying float vA; varying float vR;
void main() {
  float t = fract(seed + uT * .016), far = distance(modelMatrix[3].xyz, uCam);
  vec3 c = modelMatrix[3].xyz + vec3(34. * t * t + 2.6 * sin(t * 9. + seed * 20.) * t, 105. * pow(t, .85), 12. * t * t + 2.2 * cos(t * 8. + seed * 31.) * t);
  float r = (.5 + 12. * pow(t, .8)) * (1. + far * .0003);
  vQ = position.xy; vR = seed * 6.28 + t * 2.; vA = smoothstep(0., .04, t) * pow(1. - t, 1.3); vP = c;
  vec4 v = viewMatrix * vec4(c, 1.); v.xy += position.xy * r; gl_Position = projectionMatrix * v;
}`,
    fragmentShader: common + `varying vec2 vQ; varying vec3 vP; varying float vA; varying float vR;
void main() {
  float a = atan(vQ.y, vQ.x), l = length(vQ) * (1. + .13 * sin(a * 3. + vR) + .08 * sin(a * 5. - vR * 2.));
  if (l > 1.) discard;
  vec3 c = mix(vec3(.70, .72, .78), vec3(.98, .97, .94), smoothstep(-.5, .6, vQ.y - vQ.x * .4)) * mix(uAmb, uKey, .55);
  gl_FragColor = vec4(finish(haze(c, vP)), smoothstep(1., .35, l) * vA * .85);
}`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

const shapes: Partial<Record<'can' | 'ramp' | 'post', THREE.BufferGeometry>> = {};
export const can = (mat: THREE.Material) => new THREE.Mesh((shapes.can ??= churn()), mat);

/** Eine Käserei: Person, Rampe mit Kannen und Tafel vor einem Haus, auf der Alp auch Rauch und Kühe */
export class Station extends THREE.Group {
  /** Platz der Kanne, die man holt oder bringt */
  readonly slot = new THREE.Vector3();
  readonly ramp = new THREE.Vector3();
  readonly person: Figure;
  private readonly mat = figureMaterial();
  private readonly sign: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly things: { o: THREE.Object3D; x: number; z: number; up: number }[] = [];
  private readonly cows: { a: Animal; yaw: number; next: number }[] = [];
  private readonly o: THREE.Vector2;
  private readonly t: THREE.Vector2;

  constructor(readonly spot: Dairy, private readonly world: World, private readonly houses: Houses, private readonly walker: Walker, readonly alp: boolean) {
    super();
    this.mat.side = THREE.DoubleSide;
    const [name, x, z, out] = spot, turn = Math.PI - out;
    this.o = new THREE.Vector2(Math.sin(out), -Math.cos(out));
    this.t = new THREE.Vector2(Math.cos(out), Math.sin(out));
    const put = (o: THREE.Object3D, side: number, ahead: number, up = 0, spin = 0) => {
      const px = x + this.t.x * side + this.o.x * ahead, pz = z + this.t.y * side + this.o.y * ahead;
      o.rotation.y = turn + spin;
      this.things.push({ o, x: px, z: pz, up });
      this.add(o);
      return o;
    };
    put(new THREE.Mesh((shapes.ramp ??= ramp()), this.mat), 1.2, 0);
    // Alle drei stehen auf der Höhe der Rampe
    for (const side of [1.2, 1.75]) put(can(this.mat), side, 0, RAMP, side * 3).userData.ramp = true;
    put(new THREE.Mesh((shapes.post ??= post()), this.mat), -2.1, 0.1);
    this.sign = put(board(alp ? ['ALPKÄSEREI', name] : ['KÄSEREI', name]), -2.1, 0.1) as typeof this.sign;
    this.person = put(new Figure(alp ? SENN : KAESER), -0.35, 0.25) as Figure;
    this.person.scale.setScalar(alp ? 1.13 : 1.06);
    if (alp) {
      const hx = spot[6], hz = spot[7], top = houses.top(hx, hz, 0.1);
      const stack = new THREE.Mesh(new Sculpt().add(new THREE.BoxGeometry(0.75, 2.4, 0.75), at(0, -0.3, 0), [0.62, 0.59, 0.54]).add(new THREE.BoxGeometry(0.95, 0.14, 0.95), at(0, 0.92, 0), [0.5, 0.48, 0.45]).geometry(), this.mat), plume = smoke();
      stack.position.set(hx, top + 0.1, hz);
      stack.rotation.y = turn;
      plume.position.set(hx, top + 1.1, hz);
      this.add(stack, plume);
      this.herd(x, z);
    }
    this.settle();
  }

  /** Verteilt ein paar Kühe auf der Weide vor der Hütte */
  private herd(x: number, z: number) {
    const { world, walker } = this, free = (px: number, pz: number) => walker.standable(px, pz) && walker.slope(px, pz) < 0.5 && world.near.cover(px, pz)[0] < 60 && world.near.cover(px, pz)[2] < 60 && world.near.cover(px, pz)[1] < 60;
    const [, , , , sx, sz] = this.spot;
    for (let n = 0; n < 400 && this.cows.length < 6; n++) {
      const a = Math.random() * 6.283, r = 16 + Math.random() * (30 + n * 0.12), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!free(px, pz) || !free(px + 1.5, pz) || !free(px, pz + 1.5) || this.blocked(px, pz) || Math.hypot(px - sx, pz - sz) < 9 || this.cows.some(({ a: b }) => Math.hypot(b.position.x - px, b.position.z - pz) < 5)) continue;
      const cow = new Animal('kuh', false);
      cow.position.set(px, 0, pz);
      this.things.push({ o: cow, x: px, z: pz, up: 0 });
      this.cows.push({ a: cow, yaw: Math.random() * 6.283, next: Math.random() * 8 });
      this.add(cow);
    }
  }
  private blocked(x: number, z: number) {
    const p = new THREE.Vector3(x, 0, z);
    this.houses.pushOut(p, 2.2);
    return p.x !== x || p.z !== z;
  }

  /** Setzt alles auf den Boden; das feine Gelände trifft erst mit der Zeit ein */
  settle() {
    const { world } = this, [, x, z] = this.spot;
    this.ramp.set(x + this.t.x * 1.2, 0, z + this.t.y * 1.2);
    this.ramp.y = world.height(this.ramp.x, this.ramp.z);
    this.slot.set(x + this.t.x * 0.62, this.ramp.y + RAMP, z + this.t.y * 0.62);
    for (const { o, x: px, z: pz, up } of this.things) o.position.set(px, (o.userData.ramp ? this.ramp.y : world.height(px, pz)) + up, pz);
  }

  animate(dt: number, hero: THREE.Vector3, wave: number) {
    const d = Math.hypot(hero.x - this.spot[1], hero.z - this.spot[2]);
    if (d > 1500) return;
    this.settle();
    const sun = this.world.near.sunlit(this.spot[1], this.spot[2]), p = this.person;
    this.mat.uniforms.uLight.value = this.sign.material.uniforms.uLight.value = sun;
    p.setLight(sun);
    if (d < 60) {
      const off = -Math.atan2(hero.x - p.position.x, -(hero.z - p.position.z)) - p.rotation.y;
      p.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 5));
    }
    p.animate(dt, { speed: 0, riding: false, airborne: false, wind: 0, wave });
    if (d > 900) return;
    for (const c of this.cows) {
      const { a } = c, { x, z } = a.position, H = (l: number) => this.world.height(x - Math.sin(c.yaw) * l, z - Math.cos(c.yaw) * l);
      if ((c.next -= dt) < 0) { c.next = 5 + Math.random() * 9; a.head = Math.random() < 0.3 ? 1 : 0; a.look = (Math.random() - 0.5) * 1.2; }
      a.rotation.set(Math.atan2(H(0.8) - H(-0.8), 1.6), c.yaw, 0);
      a.setLight(sun > 0.5);
      a.animate(dt);
    }
  }

  dispose() {
    const shared = new Set<THREE.BufferGeometry>(Object.values(shapes));
    // Die Formen der Kühe und der Einrichtung bleiben für den nächsten Auftrag
    for (const o of this.children) if (!(o instanceof Animal)) o.traverse((m) => { if (m instanceof THREE.Mesh && !shared.has(m.geometry)) m.geometry.dispose(); });
    for (const { a } of this.cows) a.dispose();
    this.mat.dispose();
    (this.sign.material.uniforms.uMap.value as THREE.Texture).dispose();
    this.sign.material.dispose();
    this.removeFromParent();
  }
}
