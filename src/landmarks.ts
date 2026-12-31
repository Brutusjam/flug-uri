import * as THREE from 'three';
import { figureMaterial } from './figure';
import { random, type V3 } from './mesh';
import { Sculpt, mixTo, smooth, type P3 } from './sculpt';
import { HOUSE, SQUARE, type World } from './world';

/** Baukasten für Gemäuer: Quader und gemusterte Flächen */
export class Mason extends Sculpt {
  box(c: P3, size: P3, color: V3, turn: P3 = [0, 0, 0]) {
    this.add(new THREE.BoxGeometry(...size), new THREE.Matrix4().compose(new THREE.Vector3(...c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)), color);
    return this;
  }
  /** Viereck a b c d (gegen den Uhrzeigersinn von aussen), in Felder geteilt und je Feld eingefärbt */
  tiles(a: P3, b: P3, c: P3, d: P3, nx: number, ny: number, tint: (i: number, j: number, u: number, v: number) => V3 | null, brick = false) {
    const at = (u: number, v: number): V3 => {
      const q = (k: number) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v;
      return [q(0), q(1), q(2)];
    };
    const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]));
    if (n.lengthSq() < 1e-9) n.set(c[0] - d[0], c[1] - d[1], c[2] - d[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]));
    const N = n.normalize().toArray() as V3;
    for (let j = 0; j < ny; j++) {
      const half = brick && j % 2;
      for (let i = 0; i < nx + (half ? 1 : 0); i++) {
        const u0 = Math.max(0, (i - (half ? 0.5 : 0)) / nx), u1 = Math.min(1, (i + 1 - (half ? 0.5 : 0)) / nx);
        const col = tint(i, j, (u0 + u1) / 2, (j + 0.5) / ny);
        if (col) this.quad(at(u0, j / ny), at(u1, j / ny), at(u1, (j + 1) / ny), at(u0, (j + 1) / ny), N, col);
      }
    }
    return this;
  }
}

const shade = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

const NEAR = 110;

/** Türmli mit Telldenkmal in Altdorf, nach dem Modell von Beat. Vorderseite nach -z, Ursprung in der Turmmitte auf dem Pflaster.
 *  Die Datei enthält das Netz fein für nahe und einfach für ferne Blicke. */
function tell(data: ArrayBuffer, mat: THREE.Material) {
  const [np, ni, fp, fi] = new Uint32Array(data, 0, 4), lod = new THREE.LOD();
  let at = 16;
  for (const [points, corners, from] of [[np, ni, 0], [fp, fi, NEAR]]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(data, at, points * 4), (v) => v / 1000), 4));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, at + points * 8, points * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(data, at + points * 12, points * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(data, at + points * 16, corners), 1));
    at += points * 16 + corners * 4;
    lod.addLevel(new THREE.Mesh(g, mat), from);
  }
  return lod;
}

/** Tellskapelle: Walmdach mit Dachreiter, zwei offene Bögen zum See (nach -z). */
function chapel() {
  const s = new Mason(), rnd = random(17);
  const WHITE: V3 = [0.95, 0.93, 0.87], STONE: V3 = [0.7, 0.7, 0.68], TILE: V3 = [0.52, 0.36, 0.3], RED: V3 = [0.66, 0.36, 0.3];
  const W = 5.6, D = 4, H = 6.4; // halbe Breite, halbe Tiefe, Traufe
  // Bogenwand: Säulen in Streifen, oben die Bögen
  const R = 2.25, CX = 2.65, SPRING = 3.55;
  const open = (x: number) => { const d = Math.abs(Math.abs(x) - CX); return d < R ? SPRING + Math.sqrt(R * R - d * d) : 0; };
  const N = 140;
  for (let i = 0; i < N; i++) {
    const x0 = -W + (2 * W * i) / N, x1 = -W + (2 * W * (i + 1)) / N, y0 = open((x0 + x1) / 2) ? Math.max(open(x0), SPRING) : 0, y1 = open((x0 + x1) / 2) ? Math.max(open(x1), SPRING) : 0;
    for (const [z, k] of [[-D, -1], [-D + 0.75, 1]]) {
      const n: V3 = [0, 0, k], top = H;
      const lim = (y: number) => Math.min(top, y + 0.34);
      s.quad([x0, y0, z], [x1, y1, z], [x1, lim(y1), z], [x0, lim(y0), z], n, y0 || y1 ? STONE : WHITE);
      s.quad([x0, lim(y0), z], [x1, lim(y1), z], [x1, top, z], [x0, top, z], n, WHITE);
    }
    if (y0 || y1) s.quad([x0, y0, -D], [x1, y1, -D], [x1, y1, -D + 0.75], [x0, y0, -D + 0.75], [0, -1, 0], shade(STONE, 0.9));
  }
  for (const x of [-CX - R, -CX + R, CX - R, CX + R]) s.box([x, SPRING / 2, -D + 0.375], [0.36, SPRING, 0.82], STONE);
  for (const x of [-CX - R - 0.05, 0, CX + R + 0.05]) s.box([x, SPRING, -D + 0.375], [0.95, 0.22, 0.95], shade(STONE, 1.1)).box([x, 0.2, -D + 0.375], [1.05, 0.4, 1], shade(STONE, 0.95));
  // Seiten, Rückwand, Boden und Decke
  for (const k of [1, -1]) {
    s.box([(W - 0.25) * k, H / 2, 0.2], [0.5, H, 2 * D - 0.9], WHITE);
    s.box([(W + 0.02) * k, H / 2, -D + 0.3], [0.1, H, 0.62], shade(STONE, 1.05)).box([(W + 0.02) * k, H / 2, D - 0.3], [0.1, H, 0.62], shade(STONE, 1.05));
    s.box([(W + 0.04) * k, 3.9, 0.6], [0.08, 2.1, 1], STONE).box([(W + 0.06) * k, 3.9, 0.6], [0.08, 1.8, 0.7], [0.25, 0.32, 0.38]);
  }
  s.box([0, H / 2, D - 0.25], [2 * W, H, 0.5], WHITE);
  s.box([0, 0.06, 0], [2 * W, 0.12, 2 * D], shade(STONE, 0.85)).box([0, H - 0.05, 0], [2 * W, 0.1, 2 * D], [0.56, 0.42, 0.28]);
  s.box([0, 0.3, 0], [2 * W + 0.2, 0.6, 2 * D + 0.1], shade(STONE, 0.9));
  // Vier Wandbilder, angedeutet: Himmel, Berge, Figuren
  const mural = (at: (u: number, v: number) => P3, inside: P3, seed: number) =>
    s.face(at, () => inside, 40, 40, (u, v) => {
      const ridge = 0.62 + 0.12 * Math.sin(u * 6 + seed) + 0.05 * Math.sin(u * 19 + seed), ground = 0.24 + 0.04 * Math.sin(u * 9 + seed);
      let c: V3 = v > ridge ? mixTo([0.83, 0.78, 0.62], [0.5, 0.66, 0.74], smooth(v, ridge, 1)) : v > ground ? mixTo([0.42, 0.52, 0.5], [0.52, 0.56, 0.38], smooth(ridge - v, 0, 0.3)) : [0.6, 0.5, 0.34];
      for (let i = 0; i < 5; i++) {
        const x = 0.16 + i * 0.17 + 0.05 * Math.sin(seed * 3 + i * 5), dx = Math.abs(u - x), h = 0.44 + 0.07 * Math.sin(i * 7 + seed);
        if (dx < 0.045 - 0.03 * smooth(v, 0.26, h) && v > 0.12 && v < h) c = ([[0.66, 0.24, 0.2], [0.25, 0.34, 0.5], [0.75, 0.6, 0.3], [0.32, 0.4, 0.28], [0.5, 0.3, 0.24]] as V3[])[(i + seed) % 5];
        if (Math.hypot(dx, v - h - 0.03) < 0.028) c = [0.86, 0.66, 0.5];
      }
      return c;
    });
  for (const [i, k] of [-1, 1].entries()) {
    mural((u, v) => [k * CX - 2.1 + u * 4.2, 2.3 + v * 3.3, D - 0.53], [0, 3, 9], i + 1);
    mural((u, v) => [(W - 0.53) * k, 2.3 + v * 3.3, D - 1 - u * 4.4], [9 * k, 3, 0], i + 3);
    s.box([k * CX, 2.2, D - 0.55], [4.5, 0.14, 0.12], [0.8, 0.66, 0.36]);
  }
  s.box([0, 0.75, D - 1.1], [2.2, 1.3, 0.9], shade(STONE, 1.15)).box([0, 1.45, D - 1.1], [2.5, 0.14, 1.1], WHITE); // Altar
  // Gitter mit Tor
  for (let x = -4.8; x <= 4.8; x += 0.2) if (Math.abs(x) > 0.42) s.box([x, 0.95, -D + 0.5], [0.035, 1.7, 0.035], [0.2, 0.22, 0.24]);
  for (const x of [-CX, CX]) for (const y of [0.35, 1.7]) s.box([x, y, -D + 0.5], [2 * R - 0.2, 0.06, 0.05], [0.2, 0.22, 0.24]);

  // Walmdach mit leichtem Schwung an der Traufe
  const o = 1.05, E = H - 0.12, T = 10.4, rx = 2.6;
  const roof = (a: P3, b: P3, c: P3, d: P3, n: number) => {
    const bend = (p: P3, q: P3, t: number): P3 => { const k = t * 0.78 + t * t * 0.22; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * t]; };
    for (let r = 0; r < 18; r++) {
      const t0 = r / 18, t1 = (r + 1) / 18, m = Math.max(3, Math.round(n * (1 - t0 * (1 - Math.hypot(c[0] - d[0], c[2] - d[2]) / Math.hypot(a[0] - b[0], a[2] - b[2])))));
      s.tiles(bend(a, d, t0), bend(b, c, t0), bend(b, c, t1), bend(a, d, t1), m, 1, () => mixTo(shade(TILE, 0.78 + rnd() * 0.42 - (r % 2) * 0.05), [0.6, 0.48, 0.42], rnd() * 0.4));
    }
  };
  const A: P3 = [-W - o, E, -D - o], B: P3 = [W + o, E, -D - o], C: P3 = [W + o, E, D + o], F: P3 = [-W - o, E, D + o], L: P3 = [-rx, T, 0], M: P3 = [rx, T, 0];
  roof(B, A, L, M, 34); roof(F, C, M, L, 34); roof(C, B, M, M, 26); roof(A, F, L, L, 26);
  s.box([0, E - 0.03, 0], [2 * (W + o) - 0.05, 0.12, 2 * (D + o) - 0.05], [0.45, 0.32, 0.22]);
  for (let x = -W - 0.6; x <= W + 0.6; x += 0.62) for (const k of [1, -1]) s.box([x, E - 0.14, k * (D + 0.5)], [0.14, 0.16, 1], [0.38, 0.27, 0.19]);
  s.cord([[-rx - 0.1, T + 0.02, 0], [0, T + 0.02, 0], [rx + 0.1, T + 0.02, 0]], 0.14, shade(TILE, 1.15));
  for (const [p, q] of [[A, L], [B, M], [C, M], [F, L]]) s.cord([0, 0.25, 0.5, 0.75, 1].map((t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * (t * 0.78 + t * t * 0.22) + 0.04, p[2] + (q[2] - p[2]) * t] as P3), 0.11, shade(TILE, 1.12), 16);
  // Dachreiter
  s.box([0, T + 0.7, 0], [1.5, 2.9, 1.5], RED);
  for (let k = 0; k < 4; k++) {
    const c = Math.cos((k * Math.PI) / 2), z = Math.sin((k * Math.PI) / 2);
    for (const e of [-0.33, 0.33]) for (let q = 0; q < 6; q++) s.box([-z * 0.77 + c * e, T + 0.95 + q * 0.17, -c * 0.77 - z * e], [0.42, 0.1, 0.06], shade(RED, 0.55), [0, (-k * Math.PI) / 2, 0]);
  }
  const spire = (y: number) => 1.3 * (1 - y / 6) ** 1 * (0.42 + 0.58 * Math.exp(-y * 1.6));
  for (let k = 0; k < 4; k++)
    s.face((u, v) => {
      const y = v * 5.9, r = spire(y), x = (u * 2 - 1) * r, c = Math.cos((k * Math.PI) / 2), z = Math.sin((k * Math.PI) / 2);
      return [x * c + z * r, T + 2.1 + y, -x * z + c * r];
    }, (_, v) => [0, T + 2 + v * 5.9, 0], 4, 18, (_, v) => shade(RED, 0.95 + 0.14 * (Math.floor(v * 18) % 2)));
  s.pebble([0, T + 8.05, 0], [0.13, 0.13, 0.13], [0.95, 0.78, 0.34], 1, 10);
  s.box([0, T + 8.6, 0], [0.06, 1, 0.06], [0.3, 0.3, 0.32]).box([0, T + 8.75, 0], [0.5, 0.06, 0.06], [0.3, 0.3, 0.32]);
  // Terrasse mit Mauer, Geländer und Treppe zum See
  const TX = 8.6, TZ = -D - 4.2;
  const wall = (a: P3, b: P3, n: number) => s.tiles([a[0], -7, a[2]], [b[0], -7, b[2]], [b[0], 0, b[2]], [a[0], 0, a[2]], n, 12, () => mixTo(shade([0.62, 0.6, 0.55], 0.72 + rnd() * 0.42), [0.45, 0.5, 0.42], rnd() * 0.3), true);
  wall([TX, 0, TZ], [-TX, 0, TZ], 18); wall([TX, 0, D], [TX, 0, TZ], 13); wall([-TX, 0, TZ], [-TX, 0, D], 13);
  s.tiles([TX, 0, TZ], [-TX, 0, TZ], [-TX, 0, D], [TX, 0, D], 15, 12, () => shade([0.76, 0.72, 0.64], 0.9 + rnd() * 0.16), true);
  s.box([0, 0.06, TZ + 0.2], [2 * TX + 0.2, 0.16, 0.5], shade(STONE, 1.05));
  for (let x = -TX + 0.3; x <= TX - 0.2; x += 0.35) s.box([x, 0.6, TZ + 0.2], [0.04, 0.95, 0.04], [0.32, 0.35, 0.36]);
  s.box([0, 1.08, TZ + 0.2], [2 * TX - 0.4, 0.07, 0.07], [0.32, 0.35, 0.36]);
  for (const k of [1, -1]) s.box([k * (TX - 0.2), 1.08, (TZ - D) / 2 + 0.2], [0.07, 0.07, -D - TZ], [0.32, 0.35, 0.36]);
  return s.geometry();
}

export const SITES: { x: number; z: number; clear: number; build?: () => THREE.BufferGeometry }[] = [
  { x: SQUARE.x, z: SQUARE.z, clear: 14 },
  { x: -660.39, z: -3616.42, clear: 21, build: chapel },
];
/** Ersetzt ein nachgebautes Gebäude das Haus an dieser Stelle? */
export const isLandmark = (x: number, z: number) => SITES.some((s) => Math.hypot(s.x - x, s.z - z) < 1);

/** Platz ohne Bäume rund um ein nachgebautes Gebäude */
export const isClearing = (x: number, z: number) => SITES.some((s) => Math.hypot(s.x - x, s.z - z) < s.clear) || clearings.some((s) => Math.abs(s.x - x) < s.clear && Math.abs(s.z - z) < s.clear);
/** Weitere freie Plätze, etwa vor den Käsereien */
export const clearings: { x: number; z: number; clear: number }[] = [];

export class Landmarks extends THREE.Group {
  private readonly parts: { x: number; z: number; mat: THREE.ShaderMaterial }[] = [];

  constructor(private readonly world: World) {
    super();
    const H = world.houses;
    const paint = () => {
      const mat = figureMaterial();
      mat.side = THREE.DoubleSide;
      // Schatten der Figur auf dem Pflaster
      mat.fragmentShader = mat.fragmentShader
        .replace('void main() {', 'uniform vec4 uBlob[2];\nvoid main() {')
        .replace('  gl_FragColor', `  if (N.y > .9 && vP.y < ${(SQUARE.level + 0.6).toFixed(2)}) for (int i = 0; i < 2; i++) c *= 1. - .45 * uBlob[i].w * smoothstep(1., .15, length(vP.xz - uBlob[i].xy) / max(uBlob[i].z, .01));
    gl_FragColor`);
      return mat;
    };
    for (let i = 0; i < H.length; i += HOUSE) {
      const site = SITES.find((s) => Math.hypot(s.x - H[i], s.z - H[i + 1]) < 1);
      if (!site) continue;
      const mat = paint();
      this.parts.push({ x: site.x, z: site.z, mat });
      const m = site.build ? new THREE.Mesh(site.build(), mat) : tell(world.monument, mat);
      let turn = H[i + 5];
      const y = world.near.height(site.x, site.z) + (site.build ? 0 : 0.06);
      if (site.build) {
        // die Bögen zeigen zum See
        const low = (a: number) => world.near.height(site.x - Math.sin(a) * 16, site.z - Math.cos(a) * 16);
        turn = [0, 1, 2, 3].map((k) => H[i + 5] + (k * Math.PI) / 2).filter((_, k) => k % 2 === 0).sort((a, b) => low(a) - low(b))[0];
      }
      m.position.set(site.x, y, site.z);
      m.rotation.y = turn;
      this.add(m);
    }
  }

  /** Schatten der Berge folgt dem Sonnenstand */
  update() {
    for (const { x, z, mat } of this.parts) mat.uniforms.uLight.value = this.world.near.sunlit(x, z);
  }
}
