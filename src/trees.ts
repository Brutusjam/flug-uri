import * as THREE from 'three';
import { isClearing } from './landmarks';
import { TriangleSoup, instanced, random, unit, type V3 } from './mesh';
import { common, shared } from './shaders';
import type { World } from './world';

const TILE = 640;
const REACH = 7500;
const FULL = 1400; // bis hierhin steht jeder Baum, dahinter nimmt die Dichte mit 1/Distanz ab
const DETAIL = 750;

function conifer(sides: number, layers: number[][], stem = 0) {
  const s = new TriangleSoup();
  if (stem) trunk(s, stem, 0.018);
  for (const [y0, y1, r, d] of layers)
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + y0 * 9;
      const b = ((i + 1) / sides) * Math.PI * 2 + y0 * 9;
      const na = unit([Math.cos(a), 0.55, Math.sin(a)]);
      const nb = unit([Math.cos(b), 0.55, Math.sin(b)]);
      s.tri([Math.cos(a) * r, y0, Math.sin(a) * r], [0, y1, 0], [Math.cos(b) * r, y0, Math.sin(b) * r], na, unit([na[0] + nb[0], 1.6, na[2] + nb[2]]), nb, [0.8 * d, 0.8 * d, 0.8 * d], [1.25 * d, 1.25 * d, 1.1 * d], [0.8 * d, 0.8 * d, 0.8 * d]);
    }
  return s.attributes();
}
/** Stamm; negatives Blau markiert die feste Rindenfarbe */
function trunk(s: TriangleSoup, height: number, r: number) {
  const bark: V3 = [0.36, 0.26, -0.19];
  for (let i = 0; i < 6; i++) {
    const [a, b] = [i, i + 1].map((k) => (k / 6) * Math.PI * 2);
    const p = (g: number, y: number, k: number): V3 => [Math.cos(g) * r * k, y, Math.sin(g) * r * k];
    const n = (g: number): V3 => [Math.cos(g), 0, Math.sin(g)];
    s.tri(p(a, 0, 1.25), p(b, 0, 1.25), p(b, height, 0.7), n(a), n(b), n(b), bark);
    s.tri(p(a, 0, 1.25), p(b, height, 0.7), p(a, height, 0.7), n(a), n(b), n(a), bark);
  }
}

function broadleaf(detail: number, balls: number[][], stem = 0) {
  const s = new TriangleSoup();
  if (stem) trunk(s, stem, 0.026);
  for (const [x, y, z, r] of balls) {
    const p = new THREE.IcosahedronGeometry(r, detail).attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const v = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)] as V3);
      const n = v.map(unit);
      const c = n.map((a) => { const l = 0.86 + 0.22 * a[1] + y * 0.2; return [l, l, l * 0.95] as V3; });
      const q = v.map((a) => [a[0] + x, a[1] + y, a[2] + z] as V3);
      s.tri(q[0], q[1], q[2], n[0], n[1], n[2], c[0], c[1], c[2]);
    }
  }
  return s.attributes();
}

const SHAPES = [
  // Tannen: nah, fern
  [conifer(7, [[0.12, 0.56, 0.27, 0.62], [0.34, 0.78, 0.21, 0.8], [0.58, 1, 0.145, 1.05]], 0.2), conifer(4, [[0.08, 0.7, 0.26, 0.7], [0.45, 1, 0.18, 1]])],
  // Laubbäume: nah, fern
  [broadleaf(1, [[0, 0.55, 0, 0.36], [0.2, 0.42, 0.1, 0.26], [-0.19, 0.45, -0.1, 0.27], [0.03, 0.76, -0.05, 0.24]], 0.34), broadleaf(0, [[0, 0.5, 0, 0.42], [0.05, 0.76, -0.05, 0.27]])],
];
const CONIFER = [[0.13, 0.37, 0.22], [0.17, 0.43, 0.23], [0.22, 0.48, 0.23], [0.11, 0.33, 0.23]];
const LEAF = [[0.36, 0.6, 0.2], [0.28, 0.54, 0.21], [0.48, 0.66, 0.22]];

const material = () =>
  new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.DoubleSide,
    vertexShader: common + /* glsl */ `
attribute vec3 color;
attribute vec4 spot;  // x, y, z, Höhe
attribute vec4 tint;  // Farbe, Horizont im Westen
attribute vec3 form;  // Breite, Sichtweite, Horizont im Osten
uniform float uReach;
varying vec3 vP, vC;
void main() {
  float d = distance(spot.xyz, uCam);
  float s = smoothstep(form.y * uReach, form.y * uReach * .85, d);
  float a = fract(spot.x * .37 + spot.z * .73) * 6.2831853;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  float wide = form.x * (1. + d * ${(1 / REACH).toFixed(6)} * .9);
  vec3 q = position * vec3(wide, spot.w, wide) * s;
  q.xz = r * q.xz;
  // Wind in den Wipfeln
  q.xz += position.y * position.y * spot.w * .012 * uGround.z * sin(uT * 1.6 + spot.x * .05 + spot.z * .03);
  vec3 n = normal;
  n.xz = r * n.xz;
  vP = spot.xyz + q;
  vec3 base = color.b < 0. ? abs(color) : color * tint.rgb;
  // Neuschnee auf den Ästen
  base = mix(base, vec3(.93, .96, .98), smoothstep(uGround.x - 60., uGround.x + 140., spot.y) * smoothstep(-.1, .7, n.y) * .85);
  vC = lit(base, dot(normalize(n), uSun), sunlight(vec2(tint.a, form.z)) * cloudShadow(spot.xz));
  vC += base * vec3(.26, .30, .16) * uAmb * smoothstep(70., 15., d); // unter den Kronen nicht zu dunkel
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
    fragmentShader: common + `varying vec3 vP, vC; void main() { gl_FragColor = vec4(finish(haze(vC, vP)), 1.); }`,
  });

interface Batch { meshes: THREE.Mesh[]; reach: Float32Array }
interface Tile { stems: Float32Array[]; x: number; z: number; y: number; batches: Batch[]; used: number }

export class Trees extends THREE.Group {
  private readonly tiles = new Map<string, Tile>();
  private readonly mat = material();
  private readonly sphere = new THREE.Sphere();
  private frame = 0;

  constructor(private readonly world: World) {
    super();
  }

  /** Ist das Gelände unter dieser Kachel schon fein geladen? */
  private ready(i: number, j: number) {
    const { near } = this.world, x = i * TILE, z = j * TILE;
    return near.ready(x, z) && near.ready(x + TILE, z) && near.ready(x, z + TILE) && near.ready(x + TILE, z + TILE);
  }

  private build(i: number, j: number): Tile {
    const { near } = this.world;
    const x0 = i * TILE;
    const z0 = j * TILE;
    const rnd = random(i * 7919 + j * 104729 + 17);
    const lists: number[][][] = [[], []];
    const plant = (x: number, z: number, forest: boolean) => {
      if (isClearing(x, z)) return;
      const y = near.height(x, z);
      const pine = forest && y + rnd() * 500 > 780;
      const pal = pine ? CONIFER : LEAF;
      const col = pal[(rnd() * pal.length) | 0].map((v) => (forest && !pine ? v * 0.8 : v));
      const h = pine ? 22 + rnd() * 13 : 13 + rnd() * 9;
      const w = h * (pine ? 1.05 : 1) * (0.9 + rnd() * 0.25);
      const [west, east] = near.horizon(x, z);
      lists[pine ? 0 : 1].push([x, y - 1, z, h, ...col, west, w, Math.min(REACH, FULL / Math.max(rnd(), 0.02)), east]);
    };
    const step = 11.5;
    for (let a = 0; a < TILE; a += step)
      for (let b = 0; b < TILE; b += step) {
        const x = x0 + a + rnd() * step;
        const z = z0 + b + rnd() * step;
        if (!near.box(x, z, 40)) continue;
        const c = near.cover(x, z);
        if (c[0] > 120 && c[1] < 60 && c[2] < 60 && c[3] < 20 && !this.world.ice(x, z)) plant(x, z, true);
      }
    // einzelne Bäume und Hecken in den Wiesen
    for (let k = 0; k < 55; k++) {
      const x = x0 + rnd() * TILE;
      const z = z0 + rnd() * TILE;
      if (!near.box(x, z, 40) || Math.sin(x * 0.004) * Math.cos(z * 0.005) + rnd() < 0.75) continue;
      const c = near.cover(x, z);
      if (c[0] + c[1] + c[2] < 20 && near.height(x, z) < 1500) plant(x, z, false);
    }
    const batches: Batch[] = [];
    const stems: Float32Array[] = [];
    lists.forEach((list, kind) => {
      if (!list.length) return;
      list.sort((p, q) => q[9] - p[9]);
      const n = list.length;
      const spot = new Float32Array(n * 4);
      const tint = new Uint8Array(n * 4);
      const form = new Float32Array(n * 3);
      list.forEach((t, k) => {
        spot.set(t.slice(0, 4), k * 4);
        tint.set(t.slice(4, 8).map((v) => Math.min(255, v * 255)), k * 4);
        form.set(t.slice(8, 11), k * 3);
      });
      stems.push(spot);
      const extra = {
        spot: new THREE.InstancedBufferAttribute(spot, 4),
        tint: new THREE.InstancedBufferAttribute(tint, 4, true),
        form: new THREE.InstancedBufferAttribute(form, 3),
      };
      const meshes = SHAPES[kind].map((shape) => {
        const m = new THREE.Mesh(instanced(shape, extra), this.mat);
        m.frustumCulled = false;
        m.visible = false;
        this.add(m);
        return m;
      });
      batches.push({ meshes, reach: Float32Array.from(list, (t) => t[9]) });
    });
    return { stems, x: x0 + TILE / 2, z: z0 + TILE / 2, y: near.height(x0 + TILE / 2, z0 + TILE / 2), batches, used: this.frame };
  }

  /** Schiebt einen Kreis aus Baumstämmen heraus. */
  pushOut(p: THREE.Vector3, radius: number) {
    for (const di of [-3, 3])
      for (const dj of [-3, 3]) {
        const i = Math.floor((p.x + di) / TILE), j = Math.floor((p.z + dj) / TILE);
        if ((di > 0 && i === Math.floor((p.x - 3) / TILE)) || (dj > 0 && j === Math.floor((p.z - 3) / TILE))) continue;
        for (const s of this.tiles.get(`${i},${j}`)?.stems ?? [])
          for (let k = 0; k < s.length; k += 4) {
            const dx = p.x - s[k], dz = p.z - s[k + 2];
            const r = radius + s[k + 3] * 0.02;
            const d2 = dx * dx + dz * dz;
            if (d2 >= r * r) continue;
            const d = Math.sqrt(d2) || 0.01;
            p.x += (dx / d) * (r - d);
            p.z += (dz / d) * (r - d);
          }
      }
  }

  /** `budget`: wie viele neue Kacheln pro Bild entstehen dürfen */
  update(eye: THREE.Vector3, fr: THREE.Frustum, budget: number) {
    const reach = shared.uReach.value;
    this.frame++;
    const far = REACH * reach;
    const i0 = Math.floor((eye.x - far) / TILE), i1 = Math.floor((eye.x + far) / TILE);
    const j0 = Math.floor((eye.z - far) / TILE), j1 = Math.floor((eye.z + far) / TILE);
    const { near } = this.world;
    const missing: [number, number, number][] = [];
    for (const t of this.tiles.values()) for (const b of t.batches) for (const m of b.meshes) m.visible = false;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const x = (i + 0.5) * TILE;
        const z = (j + 0.5) * TILE;
        if (!near.box(x, z, -TILE / 2)) continue;
        const flat = Math.max(0, Math.hypot(x - eye.x, z - eye.z) - TILE * 0.71);
        if (flat > far) continue;
        const key = `${i},${j}`;
        const t = this.tiles.get(key);
        this.sphere.center.set(x, t ? t.y : near.height(x, z), z);
        this.sphere.radius = TILE * 1.05;
        const seen = fr.intersectsSphere(this.sphere);
        if (!t) {
          missing.push([seen ? flat : flat + 4000, i, j]);
          continue;
        }
        t.used = this.frame;
        if (!seen) continue;
        const d = Math.max(flat, this.sphere.center.distanceTo(eye) - TILE * 1.05) / reach;
        for (const b of t.batches) {
          // Bäume sind nach Sichtweite sortiert: binäre Suche nach der letzten sichtbaren
          let lo = 0, hi = b.reach.length;
          while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (b.reach[m] > d) lo = m + 1;
            else hi = m;
          }
          if (!lo) continue;
          const mesh = b.meshes[d < DETAIL ? 0 : 1];
          (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = lo;
          mesh.visible = true;
        }
      }
    missing.sort((a, b) => a[0] - b[0]);
    let left = budget, open = 0;
    for (const [d, i, j] of missing) {
      if (!this.ready(i, j)) {
        // weit draussen fehlt das feine Gelände noch, das eilt nicht
        if (d < 3500) open++;
        continue;
      }
      open++;
      if (!left) continue;
      left--;
      this.tiles.set(`${i},${j}`, this.build(i, j));
    }
    if (this.tiles.size > 700)
      for (const [k, t] of this.tiles)
        if (this.frame - t.used > 600) {
          for (const b of t.batches) for (const m of b.meshes) { this.remove(m); m.geometry.dispose(); }
          this.tiles.delete(k);
        }
    return open;
  }
}
