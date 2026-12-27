import * as THREE from 'three';
import { common, shared } from './shaders';
import type { Grid, World } from './world';

const CELLS = 64;
const MAX_NODES = 700;

/** Quadratisches Gitter mit Schürze; Lage und Grösse kommen pro Kachel als Instanz. */
function patchGeometry() {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = CELLS + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(i, 0, j);
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const a = j * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  const edge: number[] = [];
  for (let i = 0; i < CELLS; i++) edge.push(i);
  for (let j = 0; j < CELLS; j++) edge.push(j * n + CELLS);
  for (let i = CELLS; i > 0; i--) edge.push(CELLS * n + i);
  for (let j = CELLS; j > 0; j--) edge.push(j * n);
  const base = pos.length / 3;
  for (const e of edge) pos.push(pos[e * 3], 1, pos[e * 3 + 2]);
  edge.forEach((e, k) => {
    const m = (k + 1) % edge.length;
    idx.push(e, edge[m], base + k, edge[m], base + m, base + k);
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const vertex = /* glsl */ `
attribute vec3 node;
uniform highp sampler2D tHeight;
uniform vec4 uGrid; // x0, z0, step, -
varying vec3 vP;
void main() {
  ivec2 size = textureSize(tHeight, 0);
  vec2 cell = (node.xy + position.xz * node.z) ;
  vec2 k = clamp(cell, vec2(0.), vec2(size - 1));
  float y = texelFetch(tHeight, ivec2(k + .5), 0).r;
  vP = vec3(uGrid.x + (k.x + .5) * uGrid.z, y - position.y * node.z * uGrid.z * 3., uGrid.y + (k.y + .5) * uGrid.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;

const fragment = common + /* glsl */ `
varying vec3 vP;
uniform sampler2D tShade, tMask;
uniform highp sampler2D tFar;
uniform vec4 uGrid, uSize, uHole, uFar;
uniform vec4 uBlob[2];
uniform vec4 uDetail;
uniform sampler2D tDetail;

vec3 water(vec3 p, float m, float light, float dist) {
  vec3 V = normalize(p - uCam);
  vec2 q = p.xz;
  bool lake = p.y < 437.;
  float shore = textureLod(tMask, (q - uGrid.xy) / uSize.xy, 5.).g;
  vec3 deep = mix(vec3(.09, .42, .48), vec3(.33, .70, .66), smoothstep(.98, .55, shore));
  vec2 drift = vec2(uT * .8, uT * .5);
  float wave = fbm((q + drift) * vec2(.010, .022));
  vec3 N = normalize(vec3((wave - .5) * .10, 1., (fbmB((q - drift) * .013) - .5) * .10));
  vec3 R = reflect(V, N);
  R.y = abs(R.y) + .01;
  vec3 rc = skyColor(R);
  if (lake) {
    float t = 80.;
    for (int i = 0; i < 26; i++) {
      vec3 h = p + R * t;
      float g = textureLod(tFar, (h.xz - uFar.xy) / uFar.zw, 0.).r;
      if (h.y < g) {
        rc = haze(mix(vec3(.17, .37, .25), vec3(.39, .43, .39), smoothstep(1100., 2100., g)), h);
        break;
      }
      t = t * 1.19 + 25.;
      if (h.y > 3300.) break;
    }
  }
  float fr = lake ? .12 + .75 * pow(1. - max(dot(-V, N), 0.), 3.5) : .18;
  vec3 c = mix(deep * (.72 + .28 * light), rc, fr);
  float rip = ns(q * vec2(.030, .12) + wave * 3. + uT * vec2(.05, .16));
  c += vec3(.55, .62, .55) * smoothstep(.83, .87, rip) * smoothstep(6000., 900., dist) * .20 * light;
  float foam = smoothstep(.55, .60, m) * (1. - smoothstep(.72, .96, m)) * smoothstep(5000., 1200., dist);
  return mix(c, vec3(.93, .98, .94), lake ? foam * .6 : 0.);
}

void main() {
  vec2 q = vP.xz;
#ifndef NEAR
  if (q.x > uHole.x && q.x < uHole.z && q.y > uHole.y && q.y < uHole.w) discard;
#endif
  vec2 uv = (q - uGrid.xy) / uSize.xy;
  vec4 sh = texture2D(tShade, uv);
  vec2 nxz = sh.xy * 2. - 1.;
  float up = sqrt(max(0.02, 1. - dot(nxz, nxz)));
  vec3 N = vec3(nxz.x, up, nxz.y);
  float dist = length(vP - uCam);
  vec4 m = texture2D(tMask, uv);
#ifdef NEAR
  float ice = 0., road = m.b, stream = 0., path = 0., inside = 0.;
  if (uDetail.w > .5) {
    // In der Nähe ersetzt die scharfe Wegkarte die grobe Maske
    vec2 du = (q - uDetail.xy) / uDetail.z;
    inside = 1. - smoothstep(.80, .96, max(abs(du.x), abs(du.y)));
    if (inside > 0.) {
      vec2 warp = (vec2(fbm(q * .45), fbmB(q * .45)) - .5) * 1.1 / uDetail.z;
      vec3 dt = texture2D(tDetail, (du + warp) * .5 + .5).rgb;
      road = mix(road, dt.r, inside);
      path = dt.g * inside;
      stream = dt.b * inside;
    }
  }
#else
  float ice = m.b, road = 0., stream = 0., path = 0., inside = 0.;
#endif
  float light = sh.b * cloudShadow(q);
#ifdef NEAR
  for (int i = 0; i < 2; i++) light *= 1. - uBlob[i].w * smoothstep(uBlob[i].z, uBlob[i].z * .35, length(q - uBlob[i].xy));
#endif
  // Aus der Ferne bleiben Bäche im Wald unter den Bäumen, nah zählt die Wegkarte
  float wet = smoothstep(.45, .55, m.g) * (1. - smoothstep(.3, .7, m.r));
#ifdef NEAR
  float bank = max(m.a + (fbm(q * .3) - .5) * .35, stream);
  wet = mix(wet, smoothstep(.45, .55, bank) * (1. - smoothstep(.3, .6, max(road, path))), inside);
#endif
  vec3 c = vec3(0.);
  if (wet < .99) {
    float mid = fbm(q * .006 + 7.), fine = fbmB(q * .035);
    vec3 grass = meadow(q, vP.y, up);
    grass *= 1.01 + (.16 * smoothstep(.45, .55, fine) - .08) * mix(.3, 1., smoothstep(3500., 600., dist));
    grass *= 1. + (.10 * step(.5, fbm(q * .16)) - .05) * smoothstep(1500., 200., dist);
    // Fels
    float strata = fbm(vec2((q.x + q.y) * .004, vP.y * .022) + mid * .8);
    float crack = fbmB(vec2((abs(N.x) > abs(N.z) ? q.y : q.x) * .018, vP.y * .0035));
    vec3 rock = mix(vec3(.50, .49, .47), vec3(.74, .70, .60), smoothstep(.40, .56, strata));
    rock = mix(rock, vec3(.40, .42, .46), smoothstep(.52, .62, crack) * .6);
    float close = smoothstep(120., 12., dist);
    rock *= 1. + (fbm(vec2((abs(N.x) > abs(N.z) ? q.y : q.x) * .9, vP.y * 1.6)) - .5) * .5 * close;
    float steep = smoothstep(.80, .70, up + (mid - .5) * .22 - smoothstep(1900., 2700., vP.y) * .16);
    vec3 a = mix(grass, rock, steep);
    // Schnee und Gletscher
    float snow = smoothstep(2550., 2800., vP.y + (mid - .5) * 500.) * smoothstep(.60, .74, up);
    snow = max(snow, smoothstep(.4, .6, ice));
    a = mix(a, vec3(.93, .96, .98), snow);
    // Wald
    float forest = smoothstep(.35, .6, m.r) * (1. - snow);
    float crown = ns(q * .07) * .5 + ns(q * .16 + 4.) * .5;
    crown = mix(crown, ns(q * .02) * .5 + .25, smoothstep(5000., 14000., dist));
    a = mix(a, mix(vec3(.12, .33, .19), vec3(.25, .48, .22), smoothstep(.38, .66, crown)), forest * .97);
    // Waldboden aus der Nähe: Nadeln, Moos und Licht
    a = mix(a, mix(vec3(.27, .30, .17), vec3(.36, .44, .20), smoothstep(.42, .58, fbm(q * .8))), forest * smoothstep(220., 60., dist) * .8);
    a *= 1. + (fbmB(q * 2.1) - .5) * .28 * close;
    a = mix(a, vec3(.88, .83, .68), smoothstep(.3, .6, road) * .85 * (1. - forest * .6 * (1. - inside)));
    a = mix(a, mix(vec3(.74, .64, .46), vec3(.86, .77, .58), smoothstep(.4, .6, fbm(q * 1.3))), smoothstep(.35, .6, path) * .9);
    c = lit(a, dot(N, uSun), light);
  }
  if (wet > .01) c = mix(c, water(vP, max(m.g, stream), light, dist), wet);
  gl_FragColor = vec4(finish(haze(c, vP)), 1.);
}`;

class Layer {
  readonly mesh: THREE.Mesh;
  private readonly nodes = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NODES * 3), 3);
  private readonly geo = patchGeometry();
  private readonly root: number;
  private readonly bounds = new Map<string, [number, number]>();
  private readonly box = new THREE.Box3();
  private count = 0;

  constructor(private readonly grid: Grid, isNear: boolean, world: World) {
    this.nodes.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('node', this.nodes);
    const { x0, z0, step, w, h } = grid.meta;
    this.root = CELLS * 2 ** (isNear ? 5 : 4);
    const farTex = world.far;
    const hole = world.near;
    const pad = 25;
    const mat = new THREE.ShaderMaterial({
      defines: isNear ? { NEAR: '' } : {},
      uniforms: {
        ...shared,
        tHeight: { value: grid.heightTex },
        tShade: { value: grid.shadeTex },
        tMask: { value: grid.maskTex },
        tFar: { value: farTex.heightTex },
        uGrid: { value: new THREE.Vector4(x0, z0, step, 0) },
        uSize: { value: new THREE.Vector4(w * step, h * step, 0, 0) },
        uHole: { value: new THREE.Vector4(hole.meta.x0 + pad, hole.meta.z0 + pad, hole.x1 - pad, hole.z1 - pad) },
        uFar: { value: new THREE.Vector4(farTex.meta.x0, farTex.meta.z0, farTex.meta.w * farTex.meta.step, farTex.meta.h * farTex.meta.step) },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
  }

  /** Tiefster und höchster Punkt einer Kachel, einmal berechnet */
  private range(i: number, j: number, size: number) {
    const key = `${i},${j},${size}`;
    let r = this.bounds.get(key);
    if (!r) {
      const { w, h } = this.grid.meta;
      const s = Math.max(1, size >> 5);
      let lo = Infinity, hi = -Infinity;
      for (let b = j; b <= j + size; b += s)
        for (let a = i; a <= i + size; a += s) {
          const y = this.grid.heights[Math.min(h - 1, b) * w + Math.min(w - 1, a)];
          if (y < lo) lo = y;
          if (y > hi) hi = y;
        }
      this.bounds.set(key, (r = [lo - 60, hi + 60]));
    }
    return r;
  }

  private visit(i: number, j: number, size: number, eye: THREE.Vector3, fr: THREE.Frustum, detail: number) {
    const { x0, z0, step, w, h } = this.grid.meta;
    if (i >= w - 1 || j >= h - 1) return;
    const [lo, hi] = this.range(i, j, size);
    this.box.min.set(x0 + i * step, lo, z0 + j * step);
    this.box.max.set(x0 + Math.min(w, i + size) * step, hi, z0 + Math.min(h, j + size) * step);
    if (!fr.intersectsBox(this.box)) return;
    if (size > CELLS && this.box.distanceToPoint(eye) < size * step * detail) {
      const s = size / 2;
      this.visit(i, j, s, eye, fr, detail);
      this.visit(i + s, j, s, eye, fr, detail);
      this.visit(i, j + s, s, eye, fr, detail);
      this.visit(i + s, j + s, s, eye, fr, detail);
    } else if (this.count < MAX_NODES) this.nodes.setXYZ(this.count++, i, j, size / CELLS);
  }

  update(eye: THREE.Vector3, fr: THREE.Frustum, detail: number) {
    this.count = 0;
    const { w, h } = this.grid.meta;
    for (let j = 0; j < h; j += this.root) for (let i = 0; i < w; i += this.root) this.visit(i, j, this.root, eye, fr, detail);
    this.geo.instanceCount = this.count;
    this.nodes.needsUpdate = true;
  }
}

export class Terrain extends THREE.Group {
  private readonly grids: Layer[];
  constructor(world: World) {
    super();
    world.far.heightTex.magFilter = world.far.heightTex.minFilter = THREE.LinearFilter;
    this.grids = [new Layer(world.near, true, world), new Layer(world.far, false, world)];
    for (const l of this.grids) this.add(l.mesh);
  }
  update(eye: THREE.Vector3, fr: THREE.Frustum, detail = 2.2) {
    for (const l of this.grids) l.update(eye, fr, detail);
  }
}
