import * as THREE from 'three';
import { BARN, BAY, BAY_ROUND, FARM, HALL, HomeDetails, TOWN } from './homes';
import { isLandmark } from './landmarks';
import { TriangleSoup, instanced, random, unit, type V3 } from './mesh';
import { common, shared } from './shaders';
import { SQUARE, type World } from './world';

const CHUNK = 1280;
const REACH = 11000;
const BIN = 60;
const WHITE: V3 = [1, 1, 1];

/** Farbe Weiss = Dach (wird pro Haus eingefärbt), alles andere bleibt. */
function house(wall: V3, rise: number) {
  const s = new TriangleSoup();
  const e = 0.5, y = 0.72, t = y + rise, o = 0.58;
  s.quad([-e, 0, e], [e, 0, e], [e, y, e], [-e, y, e], [0, 0, 1], wall);
  s.quad([e, 0, -e], [-e, 0, -e], [-e, y, -e], [e, y, -e], [0, 0, -1], wall);
  for (const k of [1, -1]) {
    const n: V3 = [k, 0, 0];
    s.quad([k * e, 0, e], [k * e, 0, -e], [k * e, y, -e], [k * e, y, e], n, wall);
    s.tri([k * e, y, e], [k * e, y, -e], [k * e, t, 0], n, n, n, wall);
    s.quad([-o, 0.68, k * o], [o, 0.68, k * o], [o, t + 0.03, 0], [-o, t + 0.03, 0], unit([0, 1, 0.8 * k]), WHITE);
  }
  return s.attributes();
}
function tower() {
  const s = new TriangleSoup();
  for (const [X, Z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const px = -Z * 0.5, pz = X * 0.5;
    const a: V3 = [X * 0.5 + px, 0, Z * 0.5 + pz], b: V3 = [X * 0.5 - px, 0, Z * 0.5 - pz];
    const up = (v: V3): V3 => [v[0], 0.6, v[2]];
    s.quad(a, b, up(b), up(a), [X, 0, Z], [0.95, 0.93, 0.86]);
    const n = unit([X, 0.3, Z]);
    s.tri(up(a), up(b), [0, 1, 0], n, n, n, [0.35, 0.45, 0.42]);
  }
  return s.attributes();
}
const SHAPES = [house([0.93, 0.9, 0.8], 0.5), house([0.86, 0.85, 0.8], 0.12), tower()];
const ROOFS = [[0.72, 0.33, 0.22], [0.62, 0.29, 0.21], [0.55, 0.36, 0.27], [0.78, 0.42, 0.27]];

interface Block { x: number; z: number; c: number; s: number; hw: number; hd: number; top: number }

export class Houses extends THREE.Group {
  private readonly chunks: { mesh: THREE.Mesh; sphere: THREE.Sphere }[] = [];
  private readonly details = new HomeDetails();
  private readonly bins = new Map<string, Block[]>();

  constructor(world: World) {
    super();
    const mat = new THREE.ShaderMaterial({
      uniforms: shared,
      side: THREE.DoubleSide,
      vertexShader: common + /* glsl */ `
attribute vec3 color;
attribute vec4 spot; // x, y, z, Winkel
attribute vec4 size; // Breite, Höhe, Tiefe, Sockel unter dem Boden
attribute vec4 tint;
attribute vec2 kind; // Art, Zufall
varying vec3 vP, vC, vN;
varying vec4 vF;     // Stelle auf der Wand, Wandbreite, Wandhöhe
varying vec2 vS;     // Sonne, Zufall
varying vec2 vK;     // Art, Wandseite
void main() {
  float s = smoothstep(${REACH.toFixed(1)}, ${(REACH * 0.8).toFixed(1)}, distance(spot.xyz, uCam));
  mat2 r = mat2(cos(spot.w), -sin(spot.w), sin(spot.w), cos(spot.w));
  vec3 q = position * size.xyz;
  bool roof = color.r > .99;
  bool front = abs(normal.z) > .5;
  vF = vec4(front ? q.x : q.z, q.y - size.w, front ? size.x : size.z, roof ? -1. : .72 * size.y - size.w);
  if (roof) vF.xy = vec2(q.x, length(q.yz));
  q.y *= s;
  q.xz = r * q.xz;
  vN = normal;
  vN.xz = r * vN.xz;
  vP = spot.xyz + q;
  vC = roof ? tint.rgb : color;
  vS = vec2(sunlight(vec2(floor(tint.a / 256.), mod(tint.a, 256.)) / 255.), kind.y);
  if (roof) vC = mix(vC, vec3(.93, .96, .98), smoothstep(uGround.x - 60., uGround.x + 140., spot.y) * .85);
  vK = vec2(kind.x, normal.z > .5 ? 0. : normal.z < -.5 ? 1. : normal.x > .5 ? 2. : 3.);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
      fragmentShader: common + /* glsl */ `
varying vec3 vP, vC, vN;
varying vec4 vF;
varying vec2 vS, vK;
void main() {
  vec3 c = vC;
  float glow = 0.;
  float near = smoothstep(520., 220., length(vP - uCam));
  if (near > 0. && vC.g > .5 || near > 0. && vF.w < 0.) {
    vec3 d = c;
    if (vF.w < 0.) {
      // Ziegelreihen
      d *= .90 + .14 * step(.22, fract(vF.y * 2.2)) + .08 * (ns(vF.xy * vec2(3., 2.2)) - .5);
    } else {
      float wide = vF.z, high = vF.y, wall = vF.w;
      bool barn = vK.x > 1.5 && vK.x < 2.5, farm = vK.x > .5 && vK.x < 1.5;
      // Dorf: verputzt in warmen Tönen; Bauernhaus: Blockbau auf gemauertem Sockel; Stall: verwittertes Holz
      float pick = fract(vS.y * 7.);
      vec3 plaster = pick < .3 ? vec3(.95, .92, .83) : pick < .5 ? vec3(.94, .84, .66) : pick < .65 ? vec3(.92, .77, .66) : pick < .8 ? vec3(.80, .85, .78) : vec3(.90, .87, .80);
      d = plaster * (.985 + .03 * ns(vF.xy * 1.7 + vS.y * 40.));
      if (farm && high > 2.7 || barn) {
        vec3 timber = barn ? mix(vec3(.40, .33, .27), vec3(.50, .37, .26), fract(vS.y * 13.)) : mix(vec3(.45, .28, .17), vec3(.62, .42, .25), fract(vS.y * 13.));
        float beam = fract(high * 3.2);
        float grain = ns(vec2(vF.x * 1.3 + floor(high * 3.2) * 7.3, high * 9.));
        d = timber * (.80 + .22 * smoothstep(.04, .2, beam) * smoothstep(1., .8, beam)) * (.86 + .28 * grain);
      }
      if (high < (barn || farm ? .7 : .5)) d = vec3(.62, .60, .56) * (.85 + .3 * ns(vF.xy * vec2(2., 3.)));
      float count = max(1., floor((wide - 1.) / ${BAY.toFixed(2)} + ${BAY_ROUND.toFixed(2)}));
      float cell = (wide - 1.) / count;
      float t = (vF.x / (wide - 1.) + .5) * count;
      float along = (fract(t) - .5) * cell;
      float floorNo = floor((high - .2) / 2.8);
      float v = high - .2 - floorNo * 2.8;
      bool inner = !barn && floorNo > -.5 && t > 0. && t < count && floorNo * 2.8 + 2.6 < wall;
      bool door = floorNo < .5 && floor(t) == floor(count * .5) && vK.y == (farm ? 2. : 0.);
      if (inner && door) {
        if (abs(along) < .62 && v < 2.25) d = abs(along) < .50 && v < 2.12 ? vec3(.40, .26, .17) : vec3(.80, .76, .66);
      } else if (inner && v > .85 && v < 2.2) {
        float e = abs(along);
        vec3 shutter = vS.y < .3 ? vec3(.30, .47, .36) : vS.y < .6 ? vec3(.62, .25, .20) : vS.y < .8 ? vec3(.36, .27, .20) : vec3(.33, .45, .55);
        if (e < .52) {
          bool bar = e > .44 || v < .94 || v > 2.11 || e < .035 || abs(v - 1.6) < .03;
          d = bar ? vec3(.96, .95, .90) : mix(vec3(.20, .30, .37), vec3(.52, .66, .72), smoothstep(-.3, .5, along + v - 1.6));
          // abends brennt in vielen Fenstern Licht
          if (fract(sin(floor(t) * 12.9 + floorNo * 78.2 + vK.y * 37.7 + vS.y * 91.) * 437.5) < uGround.w * .6) glow = smoothstep(0., .3, uGround.w) * (bar ? .25 : .95) * smoothstep(0., .3, near);
        }
        else if (e < .92 && cell > 2.) d = shutter * (.9 + .14 * step(.5, fract(v * 7.)));
        // Geranien
        if (e < .56 && v < 1.02 && fract(vS.y * 31.) > .4) d = mix(vec3(.25, .45, .22), vec3(.86, .22, .24), step(.55, ns(vec2(along * 40. + vF.x * 9., v * 40.))));
      }
      if (barn && (vK.y == 0. || vK.y == 2.)) {
        float W = min(3., wide - 1.6) * .5, G = min(2.7, wall - .6) + .1;
        if (abs(vF.x) < W && high < G) d = vec3(.50, .37, .27) * (.86 + .18 * step(.12, fract(vF.x / .3))) * (abs(vF.x) < .08 || abs(high - .4) < .1 || abs(high - G + .3) < .1 ? .75 : 1.);
      }
      if (wall - high < .5 && wall > high) d *= .78; // Schatten unter dem Dach
    }
    c = mix(c, d, near);
  }
  // Aus der Ferne verschmelzen die Fenster zu warmen Lichtpunkten
  if (near < 1. && uGround.w > .3 && vF.w > 0. && (vK.x < 1.5 || vK.x > 2.5) && vF.y > .5 && fract(vS.y * 17. + vK.y * .37) < .55) {
    float pane = step(.30, fract((vF.y - .2) / 2.8)) * step(fract((vF.y - .2) / 2.8), .80) * step(abs(fract(vF.x / 4.) - .5), .17)
      * step(fract(sin(floor(vF.x / 4.) * 12.9 + floor((vF.y - .2) / 2.8) * 78.2 + vK.y * 37.7 + vS.y * 91.) * 437.5), .38);
    glow = max(glow, smoothstep(1., .7, near) * smoothstep(.3, 1., uGround.w) * mix(pane, .42, smoothstep(600., 1500., length(vP - uCam))));
  }
  gl_FragColor = vec4(finish(haze(mix(lit(c, dot(normalize(vN), uSun), vS.x * cloudShadow(vP.xz)), mix(vec3(1., .62, .20), vec3(1., .74, .36), near), glow), vP)), 1.);
}`,
    });
    const groups = new Map<string, number[][]>();
    const put = (shape: number, row: number[]) => {
      const k = `${shape},${Math.floor(row[0] / CHUNK)},${Math.floor(row[2] / CHUNK)}`;
      const g = groups.get(k);
      if (g) g.push(row);
      else groups.set(k, [row]);
    };
    const block = (x: number, z: number, a: number, w: number, d: number, top: number) => {
      const b: Block = { x, z, c: Math.cos(a), s: Math.sin(a), hw: w / 2, hd: d / 2, top };
      const r = Math.hypot(w, d) / 2 + 2;
      for (let i = Math.floor((x - r) / BIN); i <= Math.floor((x + r) / BIN); i++)
        for (let j = Math.floor((z - r) / BIN); j <= Math.floor((z + r) / BIN); j++) {
          const k = `${i},${j}`;
          const l = this.bins.get(k);
          if (l) l.push(b);
          else this.bins.set(k, [b]);
        }
    };
    const rnd = random(99);
    const H = world.houses;
    // Wie viele Nachbarn hat ein Haus? Daraus ergibt sich Dorf oder Einzelhof
    const crowd = new Map<string, number[]>();
    for (let i = 0; i < H.length; i += 7) {
      const k = `${Math.floor(H[i] / 60)},${Math.floor(H[i + 1] / 60)}`, l = crowd.get(k);
      if (l) l.push(i);
      else crowd.set(k, [i]);
    }
    const near = (x: number, z: number) => {
      let n = -1;
      const i = Math.floor(x / 60), j = Math.floor(z / 60);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of crowd.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(H[k] - x, H[k + 1] - z) < 60) n++;
      return n;
    };
    for (let i = 0; i < H.length; i += 7) {
      const [x, z, w0, d0, h0, a, church] = H.subarray(i, i + 7);
      const w = w0 * 1.12, d = d0 * 1.12, h = h0 * 1.25;
      // am Hang reicht das Haus bis zur tiefsten Ecke hinunter
      const ground = world.near.height(x, z);
      let low = ground;
      for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) low = Math.min(low, world.near.height(x + Math.cos(a) * u * w + Math.sin(a) * v * d, z - Math.sin(a) * u * w + Math.cos(a) * v * d));
      const base = Math.max(low, ground - 8) - 0.4;
      const cellar = ground - base;
      const [west, east] = world.near.horizon(x, z), sun = Math.round(west * 255) * 256 + Math.round(east * 255);
      const big = w0 * d0 > 900 && !church;
      const n = near(x, z), seed = Math.abs((x * 0.137 + z * 0.291) % 1), area = w0 * d0;
      const kind = big ? HALL : church ? TOWN : area < 85 && n < 7 && h0 < 10 ? BARN : n < 8 && area < 330 ? FARM : TOWN;
      const tile = (big ? [0.62, 0.62, 0.6] : ROOFS[(rnd() * 4) | 0]).map((c, k) => (kind === BARN ? c * 0.55 + [0.2, 0.17, 0.15][k] : c)) as V3;
      if (!isLandmark(x, z)) {
        put(big ? 1 : 0, [x, base, z, a, w, h + cellar, d, cellar, ...tile, sun, kind, seed]);
        if (!church) this.details.register({ x, z, ground, a, w, d, wall: 0.72 * (h + cellar) - cellar, eave: 0.68 * (h + cellar) - cellar, roof: 1.25 * (h + cellar) - cellar, kind, seed, tile, sun });
      }
      if (Math.hypot(x - SQUARE.x, z - SQUARE.z) < 1) {
        // Granitsockel des Türmli und Postament mit den Figuren
        block(x, z, a, 8.06, 8.06, ground + 32);
        block(x - Math.sin(a) * 5.4, z - Math.cos(a) * 5.4, a, 3.65, 2.8, ground + 7.4);
      } else block(x, z, a, w, d, base + (h + cellar) * (big ? 0.87 : 1.25));
      if (church && w0 > 18 && !isLandmark(x, z)) {
        const tx = x + Math.cos(a) * w * 0.5, tz = z - Math.sin(a) * w * 0.5;
        put(2, [tx, base, tz, a, 8, 44 + cellar, 8, cellar, 1, 1, 1, sun, TOWN, seed]);
        block(tx, tz, a, 8, 8, base + 44 + cellar);
      }
    }
    for (const [key, rows] of groups) {
      const pick = (from: number) => new THREE.InstancedBufferAttribute(Float32Array.from(rows.flatMap((r) => r.slice(from, from + 4))), 4);
      const g = instanced(SHAPES[+key[0]], { spot: pick(0), size: pick(4), tint: pick(8), kind: new THREE.InstancedBufferAttribute(Float32Array.from(rows.flatMap((r) => r.slice(12, 14))), 2) });
      g.instanceCount = rows.length;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      const sphere = new THREE.Box3().setFromPoints(rows.map((r) => new THREE.Vector3(r[0], r[1], r[2]))).getBoundingSphere(new THREE.Sphere());
      sphere.radius += 60;
      this.chunks.push({ mesh, sphere });
      this.add(mesh);
    }
    this.add(this.details);
  }

  private around(x: number, z: number) {
    return this.bins.get(`${Math.floor(x / BIN)},${Math.floor(z / BIN)}`) ?? [];
  }

  /** Dachhöhe an dieser Stelle (mit Rand) oder -Infinity */
  top(x: number, z: number, margin = 0) {
    let top = -Infinity;
    for (const b of this.around(x, z)) {
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.c - dz * b.s) < b.hw + margin && Math.abs(dx * b.s + dz * b.c) < b.hd + margin) top = Math.max(top, b.top);
    }
    return top;
  }

  /** Schiebt einen Kreis aus den Hauswänden heraus. */
  pushOut(p: THREE.Vector3, radius: number) {
    for (const b of this.around(p.x, p.z)) {
      const dx = p.x - b.x, dz = p.z - b.z;
      let u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c;
      const ou = b.hw + radius - Math.abs(u), ov = b.hd + radius - Math.abs(v);
      if (ou <= 0 || ov <= 0) continue;
      if (ou < ov) u += Math.sign(u || 1) * ou;
      else v += Math.sign(v || 1) * ov;
      p.x = b.x + u * b.c + v * b.s;
      p.z = b.z - u * b.s + v * b.c;
    }
  }

  update(eye: THREE.Vector3, fr: THREE.Frustum) {
    this.details.update(eye);
    for (const { mesh, sphere } of this.chunks) mesh.visible = sphere.distanceToPoint(eye) < REACH && fr.intersectsSphere(sphere);
  }
}
