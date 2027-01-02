import * as THREE from 'three';
import { random } from './mesh';
import { castShadow, common, shared } from './shaders';
import type { World } from './world';

interface Field { n: number; step: number; blades: number; bends: number; inner: number }
/** Vorne feine, gebogene Halme mit richtigen Blüten, dahinter einfachere Büschel */
const FIELDS: Field[] = [{ n: 136, step: 0.25, blades: 6, bends: 1, inner: 0 }, { n: 176, step: 0.46, blades: 4, bends: 0, inner: 11.5 }];
const STONES = { n: 40, step: 1.15 }, FLOWERS = { n: 72, step: 0.42 };

/** Ein Büschel: Halme mit Knick, dazu Stiel und Blütenblätter. bloom: 0 Halm, 1 Stiel, 2 Blatt, 3 Mitte */
function tuft({ blades, bends }: Field) {
  const pos: number[] = [], bloom: number[] = [], idx: number[] = [];
  const rnd = random(5);
  const put = (x: number, y: number, z: number, k: number) => (pos.push(x, y, z), bloom.push(k), bloom.length - 1);
  for (let b = 0; b < blades; b++) {
    const a = rnd() * 6.283, r = rnd() * (bends ? 0.14 : 0.2), w = (bends ? 0.013 : 0.024) + rnd() * 0.012, h = 0.6 + rnd() * 0.4;
    const x = Math.cos(a * 3) * r, z = Math.sin(a * 3) * r, dx = Math.cos(a), dz = Math.sin(a), lean = 0.1 + rnd() * 0.16;
    let l = put(x - dx * w, 0, z - dz * w, 0), q = put(x + dx * w, 0, z + dz * w, 0);
    for (let i = 1; i <= bends; i++) {
      const t = i / (bends + 1), o = lean * t * t, v = w * (1 - t * 0.45);
      const l1 = put(x - dx * v - dz * o, h * t, z - dz * v + dx * o, 0), q1 = put(x + dx * v - dz * o, h * t, z + dz * v + dx * o, 0);
      idx.push(l, q, q1, l, q1, l1);
      [l, q] = [l1, q1];
    }
    idx.push(l, q, put(x - dz * lean, h * (1 - lean * 0.4), z + dx * lean, 0));
  }
  if (!blades) {
    idx.push(put(-0.006, 0, 0, 1), put(0.006, 0, 0, 1), put(0, 1, 0, 1));
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * 6.283, C = Math.cos(a), S = Math.sin(a);
      const c = put(0, 1, 0, 2), l = put(C * 0.62 - S * 0.3, 1.32, S * 0.62 + C * 0.3, 2), t = put(C, 1.4, S, 2), q = put(C * 0.62 + S * 0.3, 1.32, S * 0.62 - C * 0.3, 2);
      idx.push(c, l, t, c, t, q);
    }
    const m = [0, 1, 2, 3].map((i) => put(Math.cos(i * 1.571) * 0.3, 1.24, Math.sin(i * 1.571) * 0.3, 3)), top = put(0, 1.5, 0, 3);
    for (let i = 0; i < 4; i++) idx.push(m[i], m[(i + 1) % 4], top);
  } else if (!bends) for (const [x, z] of [[1, 0], [0, 1]]) idx.push(put(-x, 1, -z, 2), put(x, 1, z, 2), put(z * 0.6, 1.5, x * 0.6, 2));
  return { pos, bloom, idx };
}
function rock() {
  const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], k = 1 + 0.13 * Math.sin(x * 5 + z * 3) + 0.1 * Math.sin(y * 6 - x * 4);
    p.setXYZ(i, x * k, y * k * 0.62, z * k * 0.82);
  }
  g.computeVertexNormals();
  return { pos: Array.from(p.array), bloom: Array.from({ length: p.count }, () => 4), idx: Array.from({ length: p.count }, (_, i) => i), normal: Array.from(g.attributes.normal.array) };
}

interface Shape { pos: number[]; bloom: number[]; idx: number[]; normal?: number[] }

/** Grasbüschel, Blumen und Steine rund um die Figur. Das Feld wandert mit, jedes Büschel bleibt am Ort. */
class Layer extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  constructor(world: World, { n: N, step: STEP, inner }: { n: number; step: number; inner: number }, shape: Shape, parts: number, part: [number, number]) {
    const geo = new THREE.InstancedBufferGeometry();
    const cell = new Float32Array((N / parts) ** 2 * 2);
    const T = N / parts;
    for (let i = 0; i < T * T; i++) cell.set([part[0] * T + (i % T), part[1] * T + Math.floor(i / T)], i * 2);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(shape.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(shape.normal ?? shape.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('bloom', new THREE.Float32BufferAttribute(shape.bloom, 1));
    geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 2));
    geo.setIndex(shape.idx);
    geo.instanceCount = T * T;
    // Ausschnitt des Feldes, damit wegfällt, was hinter der Kamera liegt
    const mid = (k: number) => ((part[k] + 0.5) * T - N / 2) * STEP;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(mid(0), 0, mid(1)), T * STEP * 0.75 + 14);
    const { meta } = world.near;
    super(
      geo,
      new THREE.ShaderMaterial({
        uniforms: {
          ...shared,
          tHeight: { value: world.near.heightTex },
          tShade: { value: world.near.shadeTex },
          tMask: { value: world.near.maskTex },
          uGrid: { value: new THREE.Vector4(meta.x0, meta.z0, meta.step, 0) },
          uSize: { value: new THREE.Vector2(world.near.size * meta.step, world.near.size * meta.step) },
          tIce: { value: world.far.maskTex },
          uIce: { value: new THREE.Vector4(world.far.meta.x0, world.far.meta.z0, world.far.meta.w * world.far.meta.step, world.far.meta.h * world.far.meta.step) },
          uFocus: { value: new THREE.Vector3() },
          uNear: { value: new THREE.Vector3() },
          uFeet: { value: new THREE.Vector3(0, -1e4, 0) },
          uGrazed: { value: new THREE.Vector3(0, 0, 0) },
          uInner: { value: inner },
        },
        side: THREE.DoubleSide,
        vertexShader: common + castShadow + /* glsl */ `
attribute vec2 cell;
attribute float bloom;
uniform highp sampler2D tHeight;
uniform sampler2D tShade, tMask, tDetail, tIce;
uniform vec4 uIce;
uniform vec4 uGrid, uDetail;
uniform vec2 uSize;
uniform vec3 uFocus, uNear, uFeet, uGrazed;
uniform float uInner;
varying vec3 vP, vC;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ground(vec2 p) {
  float y;
  vec2 k = (p - uGrid.xy) / uGrid.z - .5;
  ivec2 i = ivec2(floor(k)), n = textureSize(tHeight, 0);
  vec2 f = fract(k);
  float r = texelFetch(tHeight, (i + ivec2(1, 0)) % n, 0).r, b = texelFetch(tHeight, (i + ivec2(0, 1)) % n, 0).r;
  if (f.x + f.y <= 1.) { float a = texelFetch(tHeight, i % n, 0).r; y = a + f.x * (r - a) + f.y * (b - a); }
  else { float d = texelFetch(tHeight, (i + 1) % n, 0).r; y = d + (1. - f.x) * (b - d) + (1. - f.y) * (r - d); }
  return y;
}
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  vP = vC = vec3(0.);
  vec2 id = floor(uFocus.xz / ${STEP.toFixed(2)}) + cell - ${(N / 2).toFixed(1)};
  vec2 hid = mod(id, 2048.);
  float h1 = hash(hid), h2 = hash(hid + 17.3), h3 = hash(hid + 41.7);
  vec2 p = (id + vec2(h1, h2)) * ${STEP.toFixed(2)};
  float d = length(p - uFocus.xz);
  float size = smoothstep(${((N * STEP) / 2).toFixed(1)}, ${((N * STEP) / 3.2).toFixed(1)}, d);
  // die feine und die einfache Schicht gehen ineinander über
  size *= smoothstep(uInner * .75, uInner + .01, length(p - uNear.xz));
  if (size <= 0.) return;
  vec2 uv = (p - uGrid.xy) / uSize;
  vec4 m = textureLod(tMask, uv, 0.);
  if (textureLod(tIce, (p - uIce.xy) / uIce.zw, 0.).b > .35) return; // Gletscher
  vec4 sh = textureLod(tShade, uv, 0.);
  vec2 n = sh.xy * 2. - 1.;
  float up = sqrt(max(.02, 1. - dot(n, n)));
  vec3 dt = uDetail.w > .5 ? textureLod(tDetail, (p - uDetail.xy) / uDetail.z * .5 + .5, 0.).rgb : vec3(m.b, 0., 0.);
  float wetness = max(m.a, dt.b);
  if (bloom > 3.5) {
    // Steine: verstreut in der Wiese, dicht am Ufer
    float shore = smoothstep(.04, .22, wetness) * smoothstep(.80, .5, wetness);
    float path = max(dt.r, dt.g);
    float steep = smoothstep(.95, .80, up);
    float keep = .012 + .85 * shore + .10 * steep + .10 * smoothstep(.05, .25, path) + .05 * smoothstep(1500., 2000., ground(p));
    if (h3 > keep || path > .35 || wetness > .8) return;
    float big = mix(.07, .24, h1 * h1 * h1) * (1. + 1.3 * step(.93, h2) * step(wetness, .5)) * (.7 + .6 * shore) * size;
    float a = h2 * 6.283;
    mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    vec3 q = position * big * vec3(1., .75 + .5 * h2, 1.), nn = normal;
    q.xz = r * q.xz; nn.xz = r * nn.xz;
    float y = ground(p);
    vP = vec3(p.x, y + big * .12, p.y) + q;
    vec3 c = mix(vec3(.60, .60, .58), vec3(.78, .73, .64), h1);
    c = mix(c, vec3(.46, .50, .53), step(.72, h2) * .7);
    c = mix(c, vec3(.42, .50, .26), smoothstep(.3, .9, nn.y) * (1. - shore) * .55); // Moos
    c *= mix(1., .72, smoothstep(.42, .6, wetness));
    vC = lit(c, dot(nn, uSun), sunlight(sh.ba) * cloudShadow(p));
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
    return;
  }
  if (m.a > .3 || max(dt.r, max(dt.g, dt.b)) > .3 || up < .74) return;
  if (m.r > .4 && h3 > .16) return; // im Wald nur vereinzelt
  float y = ground(p);
  if (y > min(2350., uGround.x + 30. + h2 * 90.)) return;
  float patchy = fbm(p * .09);
  float reed = smoothstep(.02, .10, m.a) * step(up, 2.) * smoothstep(.45, .6, fbmB(p * .05));
  float tall = mix(.26, .60, smoothstep(.36, .62, patchy)) * mix(1., .6, smoothstep(1300., 2000., y)) * (.75 + .5 * h3) * size;
  // kurz gefressen, wo Tiere weiden
  tall *= mix(.42, 1., smoothstep(uGrazed.z * .6, uGrazed.z + .01, distance(p, uGrazed.xy)));
  tall *= 1. + 1.1 * reed;
  float meadowy = smoothstep(.44, .60, fbmB(p * .07));
  float flower = step(${inner ? '.92 - .16' : '.80 - .38'} * meadowy, h1) * step(m.r, .4);
  vec3 q = position;
  float sort = fract(h3 * 7.3 + floor(fbm(p * .03) * 9.) * .27);
  if (bloom > .5) {
    if (flower < .5) return;
    float stem = tall * .98 + .05;
    float wide = ${inner ? '.034' : '(sort < .4 ? .050 : sort < .7 ? .036 : .042)'} * (.8 + .5 * h2) * size;
    // Margerite flach, Hahnenfuss und Glockenblume als Kelch
    float cup = sort < .4 ? .016 : sort < .7 ? .042 : .072;
    q = bloom < 1.5 ? vec3(q.x, q.y * stem, 0.) : vec3(q.x * wide, stem + (q.y - 1.) * ${inner ? '.08' : 'cup * (bloom > 2.5 ? .6 : 1.) * 1.6'}, q.z * wide);
    if (bloom > 1.5) q.y += q.x * (.4 + .6 * h1);
  } else q.y *= tall;
  float a = h2 * 6.283;
  q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz;
  float bend = q.y * q.y / max(tall, .1);
  vec2 wind = vec2(.8, .35) * uGround.z * (.18 + .30 * sin(uT * 1.9 + p.x * .22 + p.y * .13) + .12 * sin(uT * 4.3 + h1 * 6.));
  vec2 off = p - uFeet.xz;
  float push = smoothstep(.9, .1, length(off)) * step(abs(uFeet.y - y), 1.2);
  q.xz += bend * wind + normalize(off + .001) * push * bend * 1.6;
  q.y *= 1. - push * .55;
  vP = vec3(p.x, y - .03, p.y) + q;
  vec3 c = meadow(p, y, up);
  if (bloom > 2.5) c = sort < .4 ? vec3(.98, .78, .20) : sort < .7 ? vec3(.88, .62, .12) : vec3(.96, .90, .70);
  else if (bloom > 1.5) c = (sort < .4 ? vec3(1., .98, .93) : sort < .7 ? vec3(1., .84, .22) : sort < .87 ? vec3(.55, .42, .88) : vec3(.94, .40, .48)) * mix(.80, 1.08, smoothstep(1., 1.4, position.y));
  else {
    // unten satter, die Spitzen fangen das Licht
    c *= mix(vec3(.66, .78, .70), vec3(1.24, 1.20, 1.06), smoothstep(0., .95, position.y)) * (.92 + .16 * h3);
    c = mix(c, vec3(.60, .66, .34) * (.7 + .5 * position.y), reed * .5);
  }
  float s = sunlight(sh.ba) * cloudShadow(p) * (1. - .5 * smoothstep(.3, .6, m.r)) * (1. - .8 * umbra(vP));
  vC = lit(c, dot(normalize(vec3(n.x, up, n.y)), uSun), s);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
        fragmentShader: common + `varying vec3 vP, vC; void main() { gl_FragColor = vec4(finish(haze(vC, vP)), 1.); }`,
      }),
    );
  }

}

export class Grass extends THREE.Group {
  private readonly fields: Layer[];
  private readonly fine: Layer[];
  private readonly coarse: Layer[];
  private readonly near = new THREE.Vector3();
  private readonly far = new THREE.Vector3();
  constructor(world: World) {
    super();
    const split = (f: { n: number; step: number; inner: number }, shape: Shape, parts: number) =>
      Array.from({ length: parts * parts }, (_, i) => new Layer(world, f, shape, parts, [i % parts, Math.floor(i / parts)]));
    const [fine, coarse] = FIELDS.map((f) => split(f, tuft(f), 4));
    this.fine = [...fine, ...split({ ...FLOWERS, inner: 0 }, tuft({ ...FLOWERS, blades: 0, bends: 0, inner: 0 }), 2)];
    this.coarse = coarse;
    this.fields = [...this.fine, ...coarse, ...split({ ...STONES, inner: 0 }, rock(), 2)];
    this.add(...this.fields);
  }

  /** Sparsam: nur die einfachen Büschel, dafür bis vor die Füsse */
  set lean(on: boolean) {
    for (const f of this.fine) f.visible = !on;
    for (const f of this.coarse) f.material.uniforms.uInner.value = on ? 0 : FIELDS[1].inner;
  }

  graze(at: THREE.Vector3 | null) {
    if (at) for (const { material } of this.fields) material.uniforms.uGrazed.value.set(at.x, at.z, 26);
  }

  /** Die einfachen Büschel liegen vor der Figur, alles Feine rund um Figur und Kamera */
  update(hero: THREE.Vector3, ahead: THREE.Vector3, feet: THREE.Vector3 | null, visible: boolean) {
    this.visible = visible;
    this.near.copy(hero).addScaledVector(ahead, 6);
    this.far.copy(hero).addScaledVector(ahead, 20);
    for (const field of this.fields) {
      const u = field.material.uniforms, focus = this.coarse.includes(field) ? this.far : this.near;
      field.position.copy(focus);
      u.uFocus.value.copy(focus);
      u.uNear.value.copy(this.near);
      if (feet) u.uFeet.value.copy(feet);
      else u.uFeet.value.y = -1e4;
    }
  }
}
