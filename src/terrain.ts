import * as THREE from 'three';
import { castShadow, common, shared } from './shaders';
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
#ifdef NEAR
uniform vec4 uShown; // Kacheln im Bildspeicher
#endif
varying vec3 vP;
void main() {
  ivec2 size = textureSize(tHeight, 0);
  vec2 cell = (node.xy + position.xz * node.z) ;
#ifdef NEAR
  vec2 k = clamp(cell, uShown.xy * TILE, uShown.zw * TILE - 1.);
  float y = texelFetch(tHeight, ivec2(k + .5) % size, 0).r;
#else
  vec2 k = clamp(cell, vec2(0.), vec2(size - 1));
  float y = texelFetch(tHeight, ivec2(k + .5), 0).r;
#endif
  vP = vec3(uGrid.x + (k.x + .5) * uGrid.z, y - position.y * node.z * uGrid.z * 3., uGrid.y + (k.y + .5) * uGrid.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;

const fragment = common + castShadow + /* glsl */ `
varying vec3 vP;
uniform sampler2D tShade, tMask, tFarMask;
uniform highp sampler2D tFar;
#ifdef NEAR
uniform sampler2D tMidShade, tMidMask;
uniform vec2 uMid;
#endif
uniform vec4 uGrid, uSize, uHole, uFar;
uniform vec4 uBlob[2];
uniform float uLean;
uniform vec4 uDetail;
uniform sampler2D tDetail;

// Kleine Wellen als Höhenfeld, zwei Züge laufen gegeneinander
float swell(vec2 q) { return fbm(q * vec2(.085, .13) + uT * vec2(.16, .10)) + .8 * fbmB(q * vec2(.12, .075) - uT * vec2(.11, .17)); }
float ripple(vec2 q) { return ns(q * vec2(.55, .9) + uT * vec2(.5, .8)) + ns(q * vec2(1., .6) - uT * vec2(.7, .4)); }

vec3 water(vec3 p, float m, float light, float dist) {
  vec3 V = normalize(p - uCam);
  vec2 q = p.xz;
  vec2 uv = (q - uGrid.xy) / uSize.xy;
  // Urnersee und grosse Bergseen spiegeln die Landschaft
#ifdef FAR
  bool lake = p.y < 437.;
#else
  bool lake = p.y < 437. || textureLod(tMask, uv, LAKE).a > .8;
#endif
  float shore = textureLod(tMask, uv, 5.).g;
  float bank = textureLod(tMask, uv, 2.5).g;
  float shallow = 1. - smoothstep(.45, 1., bank);
  // Tiefes Blaugrün, gegen das Ufer türkis und durchsichtig bis zum Grund
  vec3 deep = mix(vec3(.05, .36, .47), vec3(.16, .60, .62), smoothstep(.98, .55, shore));
  deep = mix(deep, vec3(.36, .78, .70), shallow * .8);
  vec2 drift = vec2(uT * .8, uT * .5);
  float wave = fbm((q + drift) * vec2(.010, .022));
  float close = smoothstep(900., 60., dist), mid = smoothstep(5000., 500., dist);
  vec2 g = (vec2(wave, fbmB((q - drift) * .013)) - .5) * .10;
  if (mid > 0.) {
    float e = 1.2, s = swell(q);
    g += (vec2(swell(q + vec2(e, 0.)), swell(q + vec2(0., e))) - s) * .42 * mid;
    if (close > 0.) { float r = ripple(q); g += (vec2(ripple(q + vec2(.35, 0.)), ripple(q + vec2(0., .35))) - r) * .11 * close; }
  }
  vec3 N = normalize(vec3(g.x, 1., g.y));
  // Spiegelbild: in die Länge gezogen und von den Wellen zerteilt
  vec3 R = reflect(V, normalize(vec3(g.x * .5, 1., g.y * .5)));
  R.y = abs(R.y) + .01;
  vec3 rc = skyColor(R);
  if (lake) {
    // sparsam: halb so viele, dafür längere Schritte
    float t = 80., far = uLean > .5 ? 1.42 : 1.19;
    for (int i = 0; i < 26; i++) {
      vec3 h = p + R * t;
      float g = textureLod(tFar, (h.xz - uFar.xy) / uFar.zw, 0.).r;
      if (h.y < g) {
        vec3 land = uAmb * mix(vec3(.16, .38, .24), mix(vec3(.45, .58, .30), vec3(.52, .52, .47), smoothstep(1300., 2000., g)), smoothstep(700., 1300., g));
        rc = haze(land, h);
        break;
      }
      t = t * far + 25.;
      if (h.y > 3300.) break;
    }
  }
  float fr = lake ? .10 + .78 * pow(1. - max(dot(-V, N), 0.), 3.2) : .16;
  vec3 c = mix(deep * (.70 * uAmb + .30 * light * uKey), rc, fr * (1. - .45 * shallow));
  // Wellenkämme als feine, gemalte Linien
  float lines = abs(fbm(q * vec2(.11, .19) + uT * vec2(.10, .16)) - fbmB(q * vec2(.15, .11) - uT * vec2(.12, .07)));
  float crest = smoothstep(.028, .008, lines) * smoothstep(.46, .60, fbmB(q * .021 + uT * .02));
  c += vec3(.42, .52, .48) * uAmb * crest * smoothstep(420., 40., dist) * (.35 + .65 * light) * .75;
  float rip = ns(q * vec2(.030, .12) + wave * 3. + uT * vec2(.05, .16));
  c += vec3(.55, .62, .55) * uKey * smoothstep(.83, .87, rip) * smoothstep(6000., 900., dist) * smoothstep(80., 420., dist) * .22 * light;
  // Sonnenglitzern: Funken, die aufblitzen und erlöschen
  float sun = pow(max(dot(reflect(V, normalize(vec3(g.x * 1.6, 1., g.y * 1.6))), uSun), 0.), 26.);
  float path = pow(max(dot(normalize(R.xz), normalize(uSun.xz)), 0.), 5.);
  float cellSize = clamp(dist * .012, .35, 26.);
  cellSize = exp2(floor(log2(cellSize)));
  vec2 k = q / cellSize, id = floor(k), f = fract(k) - .5;
  vec3 hs = fract(vec3(id.xyx) * vec3(.1031, .1030, .0973)); hs += dot(hs, hs.yzx + 33.33); hs = fract((hs.xxy + hs.yzz) * hs.zyx);
  vec2 off = f - (hs.xy - .5) * .6;
  float star = max(smoothstep(.13, .0, length(off * vec2(.6, 1.6))), smoothstep(.36, .0, abs(off.x) + abs(off.y) * 9.) );
  float blink = pow(.5 + .5 * sin(uT * (1.5 + 2.5 * hs.z) + hs.x * 40.), 6.);
  c += vec3(1., .96, .80) * uKey * uSkyFx.y * star * blink * step(.62, hs.y) * light * (.08 + .92 * path) * (lake ? 1. : .5) * smoothstep(9000., 2500., dist);
  // Ringe der Regentropfen
  if (uGround.y > .05 && dist < 110. && p.y < uGround.x) {
    vec2 rq = q * 1.1, ri = floor(rq), rf = fract(rq) - .5;
    float rh = fract(sin(dot(ri, vec2(12.99, 78.23))) * 437.5), rt = fract(uT * 1.1 + rh);
    c += uAmb * .30 * uGround.y * smoothstep(.05, .0, abs(length(rf) - rt * .42)) * (1. - rt) * step(.35, rh) * smoothstep(110., 30., dist);
  }
  c += vec3(1., .90, .62) * uKey * uSkyFx.y * sun * .75 * light;
  // Brandung: heller Saum, der ans Ufer läuft
  float edge = smoothstep(5000., 1200., dist);
  float beat = fbm(q * .22) * 2.2;
  float surf = smoothstep(.50, .56, m) * (1. - smoothstep(.54 + .04 * sin(uT * .9 + beat * 3.), .64 + .05 * sin(uT * .9 + beat * 3.), m + (fbm(q * .7) - .5) * .12));
  float run = fract(m * 3.4 + uT * .13 + beat * .35);
  surf = max(surf, smoothstep(.10, .03, abs(run - .5)) * smoothstep(.55, .62, m) * (1. - smoothstep(.74, .96, m)) * step(.46, fbmB(q * .31 + uT * .05)) * .7);
  return mix(c, vec3(.95, .99, .96) * (.75 * uAmb + .25 * light * uKey), lake ? surf * edge * .8 : 0.);
}

void main() {
  vec2 q = vP.xz;
#ifndef NEAR
  // hier liegt das feinere Raster
  if (q.x > uHole.x && q.x < uHole.z && q.y > uHole.y && q.y < uHole.w) discard;
#endif
  vec2 uv = (q - uGrid.xy) / uSize.xy;
  vec4 sh = texture2D(tShade, uv);
  vec4 m = texture2D(tMask, uv);
#ifdef NEAR
  // gegen den Rand des Fensters ins grobe Raster überblenden
  vec2 toRim = min(q - uHole.xy, uHole.zw - q);
  float rough = 1. - smoothstep(0., 700., min(toRim.x, toRim.y));
  if (rough > 0.) {
    vec2 um = (q - uGrid.xy) / uMid;
    sh = mix(sh, texture2D(tMidShade, um), rough);
    m = mix(m, texture2D(tMidMask, um), rough);
  }
#endif
  vec2 nxz = sh.xy * 2. - 1.;
  float up = sqrt(max(0.02, 1. - dot(nxz, nxz)));
  vec3 N = vec3(nxz.x, up, nxz.y);
  float dist = length(vP - uCam);
#ifndef FAR
  float ice = texture2D(tFarMask, (q - uFar.xy) / uFar.zw).b * (1. - smoothstep(.2, .5, m.r)), road = m.b, stream = 0., path = 0., inside = 0.;
#ifdef NEAR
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
#endif
#else
  float ice = m.b, road = 0., stream = 0., path = 0., inside = 0.;
#endif
  float light = sunlight(sh.ba) * cloudShadow(q);
#ifdef NEAR
  for (int i = 0; i < 2; i++) light *= 1. - uBlob[i].w * smoothstep(uBlob[i].z, uBlob[i].z * .35, length(q - uBlob[i].xy));
  light *= 1. - .85 * umbra(vP);
#endif
  // Aus der Ferne bleiben Bäche im Wald unter den Bäumen, nah zählt die Wegkarte
  float wet = smoothstep(.45, .55, m.g) * (1. - smoothstep(.3, .7, m.r));
#ifdef NEAR
  float bank = max(m.a + (fbm(q * .3) - .5) * .35, stream);
  wet = mix(wet, smoothstep(.45, .55, bank) * (1. - smoothstep(.3, .6, max(road, path))), inside);
#endif
  // Am Urnersee fallen Felswände direkt ins Wasser: dort steigt der See nicht die Wand hoch
  if (vP.y < 520.) wet *= mix(smoothstep(.62, .85, up), 1., smoothstep(436.5, 435., vP.y));
  vec3 c = vec3(0.);
  if (wet < .99) {
    float mid = fbm(q * .006 + 7.), fine = fbmB(q * .035);
    vec3 grass = meadow(q, vP.y, up);
    grass *= 1.01 + (.16 * smoothstep(.45, .55, fine) - .08) * mix(.3, 1., smoothstep(3500., 600., dist));
    grass *= 1. + (.10 * step(.5, fbm(q * .16)) - .05) * smoothstep(1500., 200., dist);
#ifdef NEAR
    // zwischen den Halmen ist der Boden dunkler und satter
    grass *= mix(vec3(1.), vec3(.74, .84, .74) * (.90 + .22 * fbmB(q * 1.1)), smoothstep(42., 14., dist) * (1. - smoothstep(.02, .3, max(road, path))));
#endif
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
    snow = max(snow, smoothstep(.4, .6, ice + (fine - .5) * .3));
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
#ifdef NEAR
    // Kiesstrand: Gras läuft aus, Kies wird zum Wasser hin nass
    float strand = smoothstep(.10, .30, bank + (fbm(q * .9) - .5) * .22) * inside * (1. - steep) * (1. - smoothstep(.3, .6, max(road, path)));
    vec2 peb = q * 5.5 + vec2(fbm(q * 2.), fbmB(q * 2.)) * 1.4, pf = fract(peb) - .5;
    float seed = ns(floor(peb) * 7.31 + .5);
    vec3 gravel = mix(vec3(.66, .63, .56), vec3(.86, .80, .68), fbmB(q * .8));
    vec3 pebble = mix(vec3(.52, .54, .55), vec3(.90, .85, .76), seed) * (1.04 - .45 * dot(pf, pf) + .25 * dot(pf, vec2(-.8, -.3)));
    gravel = mix(gravel, pebble, smoothstep(.47, .40, length(pf * vec2(1., 1.2))) * smoothstep(.36, .42, seed) * smoothstep(60., 14., dist));
    gravel *= mix(1., .68, smoothstep(.36, .50, bank));
    a = mix(a, gravel, strand);
#endif
    a *= 1. - .20 * uGround.y; // nass
    float fresh = smoothstep(uGround.x - 90., uGround.x + 170., vP.y + (mid - .5) * 260. + (fine - .5) * 160.) * smoothstep(.50, .68, up);
    a = mix(a, vec3(.93, .96, .98), fresh * (1. - .5 * forest));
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
  private readonly hole: THREE.Vector4;
  private readonly shown?: THREE.Vector4;

  constructor(private readonly kind: 'NEAR' | 'MID' | 'FAR', private readonly grid: Pick<Grid, 'meta' | 'heightTex' | 'shadeTex' | 'maskTex'>, private readonly coarse: Grid, world: World) {
    this.nodes.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('node', this.nodes);
    const { x0, z0, step, w, h } = grid.meta, { near, mid, far } = world, size = kind === 'NEAR' ? [near.size, near.size] : [w, h], pad = 25;
    this.root = kind === 'NEAR' ? near.tile.cells : CELLS * 16;
    const mat = new THREE.ShaderMaterial({
      defines: { [kind]: '', TILE: near.tile.cells.toFixed(1), LAKE: kind === 'NEAR' ? '4.' : '2.' },
      uniforms: {
        ...shared,
        tHeight: { value: grid.heightTex },
        tShade: { value: grid.shadeTex },
        tMask: { value: grid.maskTex },
        tMidShade: { value: mid.shadeTex },
        tMidMask: { value: mid.maskTex },
        tFar: { value: far.heightTex },
        tFarMask: { value: far.maskTex },
        uGrid: { value: new THREE.Vector4(x0, z0, step, 0) },
        uSize: { value: new THREE.Vector4(size[0] * step, size[1] * step, 0, 0) },
        uMid: { value: new THREE.Vector2(mid.meta.w * mid.meta.step, mid.meta.h * mid.meta.step) },
        uShown: { value: near.shown },
        // wo das nächstfeinere Raster liegt; beim feinen Raster sein eigenes Fenster
        uHole: { value: kind === 'FAR' ? new THREE.Vector4(mid.meta.x0 + pad, mid.meta.z0 + pad, mid.x1 - pad, mid.z1 - pad) : near.hole },
        uFar: { value: new THREE.Vector4(far.meta.x0, far.meta.z0, far.meta.w * far.meta.step, far.meta.h * far.meta.step) },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2; // nach Wald, Häusern und Gras, so wird Verdecktes nicht berechnet
    if (kind === 'NEAR') this.shown = near.shown;
    this.hole = mat.uniforms.uHole.value;
  }

  /** Tiefster und höchster Punkt einer Kachel, einmal berechnet */
  private range(i: number, j: number, size: number) {
    const key = `${i},${j},${size}`;
    let r = this.bounds.get(key);
    if (!r) {
      // das feine Raster fragt das grobe, das immer vollständig da ist
      const { w, h, step } = this.coarse.meta, k = this.grid.meta.step / step;
      const [ci, cj, cs] = [Math.floor(i * k), Math.floor(j * k), Math.ceil(size * k)], s = Math.max(1, cs >> 5);
      let lo = Infinity, hi = -Infinity;
      for (let b = cj; b <= cj + cs; b += s)
        for (let a = ci; a <= ci + cs; a += s) {
          const y = this.coarse.heights[Math.min(h - 1, b) * w + Math.min(w - 1, a)];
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
    const { min, max } = this.box, { hole } = this;
    if (this.kind !== 'NEAR' && min.x > hole.x && min.z > hole.y && max.x < hole.z && max.z < hole.w) return;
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
    const s = this.shown, r = this.root, [i0, j0, i1, j1] = s ? [s.x * r, s.y * r, s.z * r, s.w * r] : [0, 0, w, h];
    for (let j = j0; j < j1; j += r) for (let i = i0; i < i1; i += r) this.visit(i, j, r, eye, fr, detail);
    this.geo.instanceCount = this.count;
    this.nodes.needsUpdate = true;
  }
}

export class Terrain extends THREE.Group {
  private readonly grids: Layer[];
  constructor(world: World) {
    super();
    world.far.heightTex.magFilter = world.far.heightTex.minFilter = THREE.LinearFilter;
    this.grids = [new Layer('NEAR', world.near, world.mid, world), new Layer('MID', world.mid, world.mid, world), new Layer('FAR', world.far, world.far, world)];
    for (const l of this.grids) this.add(l.mesh);
  }
  update(eye: THREE.Vector3, fr: THREE.Frustum, detail = 2.2) {
    for (const l of this.grids) l.update(eye, fr, detail);
  }
}
