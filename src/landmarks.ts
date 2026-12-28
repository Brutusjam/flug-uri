import * as THREE from 'three';
import { figureMaterial } from './figure';
import { random, type V3 } from './mesh';
import { Sculpt, gauss, mixTo, smooth, type P3 } from './sculpt';
import type { World } from './world';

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

/** Türmli und Telldenkmal in Altdorf. Vorderseite nach -z, Ursprung in der Turmmitte am Boden. */
function tell() {
  const s = new Mason(), rnd = random(41);
  const STONE: V3 = [0.72, 0.69, 0.62], ROUGH: V3 = [0.66, 0.58, 0.45], CREAM: V3 = [0.93, 0.83, 0.58], TRIM: V3 = [0.6, 0.28, 0.22], ROOF: V3 = [0.31, 0.32, 0.36];
  const ring = (h: number, y0: number, y1: number, nx: number, ny: number, tint: (side: number, i: number, j: number, u: number, v: number) => V3 | null, h1 = h) => {
    for (let k = 0; k < 4; k++) {
      const c = Math.round(Math.cos((k * Math.PI) / 2)), z = Math.round(Math.sin((k * Math.PI) / 2));
      const p = (x: number, y: number, r: number): P3 => [x * c * r - -z * r, y, -r * c + x * z * r]; // Seite 0 zeigt nach -z
      s.tiles(p(1, y0, h), p(-1, y0, h), p(-1, y1, h1), p(1, y1, h1), nx, ny, (i, j, u, v) => tint(k, i, j, u, v), true);
    }
  };
  ring(3.35, -3, 3, 7, 9, () => shade(STONE, 0.86 + rnd() * 0.2));
  ring(3.4, 2.85, 3.1, 1, 1, () => shade(STONE, 1.12));
  s.box([0, 3.05, 0], [6.8, 0.12, 6.8], shade(STONE, 1.1));
  // Schaft: hinten und seitlich Bruchstein, vorne bemalte Quader mit Landschaftsbild
  const QUAD: V3[] = [[0.76, 0.36, 0.26], [0.86, 0.68, 0.36], [0.62, 0.62, 0.5], [0.82, 0.52, 0.32]];
  ring(3, 3.1, 13.2, 10, 18, (k, i, j) => {
    if (k) return mixTo(shade(ROUGH, 0.78 + rnd() * 0.36), [0.45, 0.43, 0.4], rnd() * 0.35);
    return shade(QUAD[(i * 5 + j * 3 + (rnd() * 2 | 0)) % 4], 0.92 + rnd() * 0.14);
  });
  // Bild: Tal mit Bergen im Rundbogen
  const pic = (u: number, v: number): P3 => {
    const x = (u * 2 - 1) * 2, top = 10.2 + Math.sqrt(Math.max(0, 4 - x * x)) * 1;
    return [x, 4.2 + (top - 4.2) * v, -3.05];
  };
  s.face(pic, () => [0, 8, 0], 60, 70, (u, v) => {
    const y = 4.2 + (pic(u, v)[1] - 4.2);
    const ridge = 9.4 + 0.8 * Math.sin(u * 7 + 1) + 0.45 * Math.sin(u * 17), hill = 7.8 + 0.5 * Math.sin(u * 5 + 3), wood = 6.4 + 0.25 * Math.sin(u * 11);
    if (y > ridge) return mixTo([0.86, 0.86, 0.76], [0.6, 0.74, 0.8], smooth(y, 9.5, 12));
    if (y > hill) return y > ridge - 0.7 ? [0.9, 0.9, 0.87] : [0.55, 0.6, 0.64];
    if (y > wood) return [0.62, 0.66, 0.4];
    return Math.sin(u * 40) * 0.2 + 5.6 > y ? [0.72, 0.62, 0.42] : [0.36, 0.46, 0.3];
  });
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    s.box([Math.cos(a) * 2.12, 10.2 + Math.sin(a) * 2.12, -3.08], [0.3, 0.24, 0.14], shade(STONE, 1.08), [0, 0, a]);
  }
  for (const k of [1, -1]) s.box([2.12 * k, 7.2, -3.08], [0.24, 6.1, 0.14], shade(STONE, 1.08));
  // seitliche Spitzbogenfenster
  for (const k of [1, -1]) for (const y of [6.2, 10.4]) {
    s.box([3.02 * k, y, 0], [0.12, 1.5, 0.95], shade(STONE, 1.1));
    s.box([3.06 * k, y, 0.2], [0.12, 1.2, 0.3], [0.15, 0.16, 0.2]);
    s.box([3.06 * k, y, -0.2], [0.12, 1.2, 0.3], [0.15, 0.16, 0.2]);
  }
  // Zwei Aufsätze mit Gesimsen und Fenstern
  const storey = (y: number, r: number, h: number) => {
    s.box([0, y, 0], [r * 2 + 0.7, 0.28, r * 2 + 0.7], shade(CREAM, 0.95));
    s.box([0, y + 0.2, 0], [r * 2 + 0.4, 0.2, r * 2 + 0.4], TRIM);
    s.box([0, y + 0.3 + h / 2, 0], [r * 2, h, r * 2], CREAM);
    for (let k = 0; k < 4; k++) {
      const c = Math.cos((k * Math.PI) / 2), z = Math.sin((k * Math.PI) / 2), turn: P3 = [0, (-k * Math.PI) / 2, 0];
      const put = (x: number, yy: number, out: number, size: P3, col: V3) => s.box([-z * (r + out) + c * x, yy, -c * (r + out) - z * x], size, col, turn);
      for (const e of [1, -1]) for (let q = 0; q < 5; q++) put(e * (r - 0.2), y + 0.5 + q * ((h - 0.4) / 4), 0.02, [q % 2 ? 0.55 : 0.4, (h - 0.4) / 4.6, 0.08], shade(TRIM, 1.25));
      put(0, y + 0.3 + h * 0.52, 0.03, [1.7, h * 0.62, 0.1], shade(STONE, 1.15));
      for (const e of [-0.42, 0.42]) { put(e, y + 0.3 + h * 0.52, 0.07, [0.66, h * 0.5, 0.1], [0.2, 0.26, 0.33]); put(e, y + 0.3 + h * 0.52, 0.1, [0.05, h * 0.5, 0.1], [0.94, 0.92, 0.84]); }
      put(0, y + 0.3 + h * 0.16, 0.12, [1.9, 0.12, 0.22], shade(STONE, 1.1));
    }
  };
  storey(13.2, 3, 3);
  storey(16.5, 2.55, 2.7);
  s.box([0, 19.55, 0], [6, 0.3, 6], shade(CREAM, 0.95));
  // Haube, Laterne, Spitze
  const dome = (y: number): number => (y < 1.4 ? 3.2 - 1.5 * Math.sin((y / 1.4) * 1.3) : 1.72 - (y - 1.4) * 0.42);
  s.face((u, v) => { const a = u * Math.PI * 2 + Math.PI / 8, y = v * 2.9, k = 1 / Math.max(Math.abs(Math.cos(((a + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8)), 0.9); return [Math.sin(a) * dome(y) * k, 19.7 + y, Math.cos(a) * dome(y) * k]; }, (_, v) => [0, 19 + v * 2.9, 0], 32, 12, (u) => shade(ROOF, 0.92 + 0.2 * (Math.floor(u * 32) % 2)));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.box([Math.sin(a) * 0.85, 23.3, Math.cos(a) * 0.85], [0.18, 1.5, 0.18], CREAM, [0, a, 0]); }
  s.loft([[22.55, 1.05, 1.05], [22.7, 1.05, 1.05]], shade(CREAM, 0.9), 16);
  s.loft([[24, 1.25, 1.25], [24.4, 0.85, 0.85], [24.9, 0.6, 0.6], [25.6, 0.22, 0.22], [27.6, 0.04, 0.04]], ROOF, 16);
  s.pebble([0, 27.7, 0], [0.2, 0.2, 0.2], [0.95, 0.76, 0.3], 1, 12);
  s.box([0.25, 28.3, 0], [0.7, 0.3, 0.04], [0.95, 0.76, 0.3]).box([0, 28.2, 0], [0.05, 1, 0.05], ROOF);

  // Sockel in Stufen
  const G: V3 = [0.66, 0.6, 0.55], Z = -5.1;
  for (const [w, d, y0, y1] of [[5.6, 4.2, -2, 0.5], [4.4, 3.5, 0.5, 1.1], [3.1, 2.9, 1.1, 2.4], [2.7, 2.6, 2.4, 3.7]]) s.box([0, (y0 + y1) / 2, Z], [w, y1 - y0, d], shade(G, 0.92 + rnd() * 0.14));
  s.box([0, 2.45, Z], [3.4, 0.18, 3.1], shade(G, 1.1)).box([0, 3.78, Z], [3, 0.18, 2.8], shade(G, 1.1));
  s.box([0, 3.05, Z - 1.32], [1.9, 0.5, 0.03], [0.8, 0.66, 0.32]);
  s.box([0, 3.05, Z - 1.335], [1.75, 0.38, 0.03], shade(G, 0.85));
  for (let i = 0; i < 11; i++) if (i !== 7) s.box([-0.72 + i * 0.144, 3.05, Z - 1.355], [0.085, 0.2, 0.02], [0.92, 0.75, 0.35]);

  const from = s.size;
  // Tell mit geschulterter Armbrust, den Arm um seinen Sohn
  const B: V3 = [0.27, 0.32, 0.28], BL: V3 = [0.36, 0.42, 0.36], BD: V3 = [0.17, 0.2, 0.18];
  const Y = 3.86;
  s.pebble([0, Y + 0.02, Z], [1.35, 0.26, 1.15], BD, 0.7, 20);
  s.pebble([-0.55, Y + 0.18, Z - 0.35], [0.5, 0.22, 0.5], BD, 0.75, 14);
  /** Figur aus Bronze: Füsse bei p, Grösse h */
  const man = (p: P3, h: number, step: number, boy: boolean) => {
    const at = (x: number, y: number, z: number): P3 => [p[0] + x * h, p[1] + y * h, p[2] + z * h];
    for (const k of [1, -1]) {
      const f = k === 1 ? -step : step * 0.6;
      s.strand([at(0.055 * k, 0.5, 0), at(0.07 * k, 0.28, f * 0.55 - 0.02), at(0.075 * k, 0.05, f)], (t) => (0.052 - 0.022 * t + 0.008 * gauss(t - 0.68, 0.14)) * h, (t) => (0.056 - 0.024 * t + 0.01 * gauss(t - 0.68, 0.14)) * h, B, null, 16, 12);
      s.pebble(at(0.078 * k, 0.022, f - 0.035), [0.032 * h, 0.024 * h, 0.075 * h], BD, 0.9, 12);
    }
    const lo = (a: number[][], c: V3, bump = 0) => s.loft(a.map(([y, x, z]) => [p[1] + y * h, x * h, z * h, p[0], p[2]]), c, 26, (q, v) => bump * Math.sin(q * 9) * (1 - v));
    lo([[0.36, 0.135, 0.115], [0.44, 0.12, 0.1], [0.53, 0.1, 0.078]], BL, 0.07);
    lo([[0.52, 0.102, 0.08], [0.535, 0.106, 0.084], [0.555, 0.106, 0.084], [0.57, 0.1, 0.078]], BD);
    lo([[0.555, 0.1, 0.078], [0.65, 0.115, 0.082], [0.74, 0.13, 0.08], [0.8, 0.1, 0.066], [0.84, 0.04, 0.042]], B, 0.03);
    lo([[0.76, 0.15, 0.092], [0.8, 0.115, 0.08], [0.845, 0.052, 0.055], [0.86, 0.045, 0.048]], BL, 0.05); // Gugel
    s.pebble(at(0, 0.915, -0.012), [0.045 * h, 0.06 * h, 0.053 * h], B, 1, 18);
    s.pebble(at(0, 0.94, 0.012), [0.052 * h, 0.053 * h, 0.055 * h], BD, 1, 16);
    s.pebble(at(0, 0.91, -0.066), [0.008 * h, 0.013 * h, 0.012 * h], BL, 1, 8);
    for (const k of [1, -1]) s.pebble(at(0.018 * k, 0.922, -0.061), [0.009 * h, 0.005 * h, 0.004 * h], BD, 1, 8);
    if (!boy) s.pebble(at(0, 0.872, -0.046), [0.034 * h, 0.036 * h, 0.024 * h], BD, 1, 12);
    return at;
  };
  const limb = (pts: P3[], r: number) => s.strand(pts, (t) => r * (1 - 0.35 * t), (t) => r * (1 - 0.35 * t), B, null, 14, 10);
  const T = man([-0.25, Y + 0.24, Z], 3.35, 0.15, false), S = man([0.72, Y + 0.24, Z - 0.05], 2.1, 0.11, true);
  // rechte Hand hält die Armbrust auf der Schulter (vom Betrachter aus links)
  limb([T(0.13, 0.78, 0), T(0.2, 0.68, -0.01), T(0.215, 0.6, -0.05)].map(([x, y, z]) => [-0.5 - x, y, z] as P3), 0.13);
  limb([T(0.21, 0.6, -0.05), T(0.2, 0.68, -0.11), T(0.17, 0.78, -0.13)].map(([x, y, z]) => [-0.5 - x, y, z] as P3), 0.1);
  s.strand([T(-0.13, 0.76, -0.19), T(-0.155, 0.85, 0.02), T(-0.18, 0.93, 0.2)], () => 0.05, () => 0.075, BD, null, 10, 8);
  s.strand([T(-0.36, 0.92, 0.2), T(-0.27, 0.975, 0.22), T(-0.18, 0.95, 0.2), T(-0.1, 0.92, 0.22), T(-0.01, 0.845, 0.2)], (t) => 0.055 * (1 - Math.abs(2 * t - 1) * 0.6), () => 0.045, BL, null, 18, 8);
  // linker Arm um die Schulter des Knaben
  limb([T(0.12, 0.77, 0), T(0.2, 0.68, 0.03), T(0.27, 0.56, 0.03)], 0.13);
  limb([T(0.27, 0.56, 0.03), T(0.31, 0.52, -0.02), T(0.35, 0.5, -0.06)], 0.09);
  // Der Knabe schaut zum Vater auf und fasst nach ihm
  limb([S(-0.12, 0.76, 0), S(-0.2, 0.7, -0.05), S(-0.25, 0.74, -0.08)], 0.085);
  limb([S(0.12, 0.76, 0), S(0.17, 0.64, 0), S(0.14, 0.53, -0.05)], 0.085);
  s.mirror(from);
  return s.geometry();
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

const SITES = [
  { x: 1872.87, z: 2001.66, clear: 14, build: tell },
  { x: -660.39, z: -3616.42, clear: 21, build: chapel },
];
/** Ersetzt ein nachgebautes Gebäude das Haus an dieser Stelle? */
export const isLandmark = (x: number, z: number) => SITES.some((s) => Math.hypot(s.x - x, s.z - z) < 1);

/** Platz ohne Bäume rund um ein nachgebautes Gebäude */
export const isClearing = (x: number, z: number) => SITES.some((s) => Math.hypot(s.x - x, s.z - z) < s.clear);

export class Landmarks extends THREE.Group {
  constructor(world: World) {
    super();
    const H = world.houses, mat = figureMaterial();
    mat.side = THREE.DoubleSide;
    for (let i = 0; i < H.length; i += 7) {
      const site = SITES.find((s) => Math.hypot(s.x - H[i], s.z - H[i + 1]) < 1);
      if (!site) continue;
      const m = new THREE.Mesh(site.build(), mat);
      let turn = H[i + 5];
      const y = world.near.height(site.x, site.z);
      if (site.build === chapel) {
        // die Bögen zeigen zum See
        const low = (a: number) => world.near.height(site.x - Math.sin(a) * 16, site.z - Math.cos(a) * 16);
        turn = [0, 1, 2, 3].map((k) => H[i + 5] + (k * Math.PI) / 2).filter((_, k) => k % 2 === 0).sort((a, b) => low(a) - low(b))[0];
      }
      m.position.set(site.x, y, site.z);
      m.rotation.y = turn;
      this.add(m);
    }
  }
}
