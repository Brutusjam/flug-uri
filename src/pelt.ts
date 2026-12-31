import * as THREE from 'three';
import { random, type V3 } from './mesh';
import { Sculpt, mixTo, smooth, type P3 } from './sculpt';

// Baut Tiere als eine geschlossene Oberfläche mit Knochen und Fellbüscheln.
// Läuft im Hintergrund (pelt.worker.ts), darum steht hier nichts, was die Grafikkarte braucht.

export type Joint = [name: string, parent: number, at: P3];
export interface Hair { dir: P3; len: number; wide: number; lift: number }
export interface Species {
  joints: Joint[];
  /** Knochen der linken Seite zu jenem der rechten */
  left: Record<number, number>;
  /** Muskeln und Knochenformen, rechts und Mitte */
  flesh(f: Flesh): void;
  /** Raum, in dem das Tier Platz hat */
  box: [P3, P3];
  paint(p: P3, n: P3): V3;
  /** Fellbüschel an dieser Stelle, null = glatt */
  hair(p: P3, n: P3, rnd: () => number): Hair | null;
  /** Hörner, Ohren, Augen, Bart */
  extra(k: Kit): void;
  /** Kantenlänge des feinsten Netzes in Metern und Anzahl Büschel */
  grain: number;
  tufts: number;
}
export interface Pelt {
  position: Float32Array;
  /** w: 1 = Fell, 0 = glatt */
  normal: Int8Array;
  /** w: wie offen die Stelle zum Himmel liegt */
  color: Uint8Array;
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
  index: Uint32Array;
}

const unit3 = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const V = (a: P3) => new THREE.Vector3(...a);

/** Weich verschmolzene Grundformen, beschrieben als Abstand zur Oberfläche */
export class Flesh {
  private readonly parts: { d: (x: number, y: number, z: number) => number; bone: number; k: number }[] = [];
  constructor(private readonly reach: number) {}
  ell(bone: number, c: P3, r: P3, k = 0.05) {
    const small = Math.min(...r);
    this.parts.push({ bone, k, d: (x, y, z) => {
      const X = (x - c[0]) / r[0], Y = (y - c[1]) / r[1], Z = (z - c[2]) / r[2];
      const a = Math.sqrt(X * X + Y * Y + Z * Z), b = Math.sqrt((X / r[0]) ** 2 + (Y / r[1]) ** 2 + (Z / r[2]) ** 2);
      return b < 1e-9 ? -small : (a * (a - 1)) / b;
    } });
    return this;
  }
  rod(bone: number, a: P3, b: P3, ra: number, rb: number, k = 0.04) {
    const u = b[0] - a[0], v = b[1] - a[1], w = b[2] - a[2], l2 = u * u + v * v + w * w;
    this.parts.push({ bone, k, d: (x, y, z) => {
      const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * u + py * v + pz * w) / l2));
      return Math.sqrt((px - u * t) ** 2 + (py - v * t) ** 2 + (pz - w * t) ** 2) - (ra + (rb - ra) * t);
    } });
    return this;
  }
  at(x: number, y: number, z: number) {
    x = Math.abs(x);
    let d = 9;
    for (const p of this.parts) {
      const e = p.d(x, y, z), h = Math.max(p.k - Math.abs(d - e), 0) / p.k;
      d = Math.min(d, e) - h * h * p.k * 0.25;
    }
    return Math.max(d, 0.003 - y);
  }
  normal(p: P3, e = 0.0025): P3 {
    const [x, y, z] = p;
    return unit3([this.at(x + e, y, z) - this.at(x - e, y, z), this.at(x, y + e, z) - this.at(x, y - e, z), this.at(x, y, z + e) - this.at(x, y, z - e)]);
  }
  /** Nächster Punkt auf der Oberfläche */
  touch(p: P3): P3 {
    for (let i = 0; i < 5; i++) { const n = this.normal(p), d = this.at(...p); p = [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d]; }
    return p;
  }
  /** Welche Knochen eine Stelle bewegen */
  bones([x, y, z]: P3, left: Record<number, number>, count: number): Skin {
    const w = new Float64Array(count), ax = Math.abs(x);
    for (const p of this.parts) w[x < 0 ? left[p.bone] ?? p.bone : p.bone] += Math.exp(-Math.max(p.d(ax, y, z), -this.reach) / this.reach);
    const i = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), s = i.reduce((q, k) => q + w[k], 0);
    return { i, w: i.map((k) => w[k] / s) };
  }
  /** Offenheit zum Himmel: wie schnell der Abstand von der Haut weg wächst */
  open(p: P3, n: P3, size: number) {
    let s = 0;
    for (const [h, w] of [[0.14, 0.4], [0.38, 0.35], [0.76, 0.25]]) { const l = h * size; s += w * Math.max(0, Math.min(1, this.at(p[0] + n[0] * l, p[1] + n[1] * l, p[2] + n[2] * l) / l)); }
    return s;
  }
}
interface Skin { i: number[]; w: number[] }

/** Netz um die Oberfläche (Surface Nets). Leere Blöcke werden übersprungen. */
function net(f: Flesh, [lo, size]: [P3, P3], cell: number) {
  const [nx, ny, nz] = size.map((v) => Math.ceil(v / cell) + 2), F = new Float32Array(nx * ny * nz).fill(1), id = (i: number, j: number, k: number) => i + nx * (j + ny * k), B = 6;
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const c = f.at(lo[0] + (I + B / 2) * cell, lo[1] + (J + B / 2) * cell, lo[2] + (K + B / 2) * cell), skip = Math.abs(c) > B * cell * 1.8;
    for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++) F[id(i, j, k)] = skip ? c : f.at(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  }
  const at = new Int32Array(F.length).fill(-1), P: P3[] = [], I: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = id(i, j, k), c = [F[q], F[q + 1], F[q + nx], F[q + nx + 1], F[q + nx * ny], F[q + nx * ny + 1], F[q + nx * ny + nx], F[q + nx * ny + nx + 1]];
    let n = 0, x = 0, y = 0, z = 0;
    for (let a = 0; a < 8; a++) for (const s of [1, 2, 4]) {
      if (a & s || c[a] < 0 === c[a | s] < 0) continue;
      const t = c[a] / (c[a] - c[a | s]);
      x += (a & 1) + (s === 1 ? t : 0); y += ((a >> 1) & 1) + (s === 2 ? t : 0); z += ((a >> 2) & 1) + (s === 4 ? t : 0); n++;
    }
    if (n) at[q] = P.push(f.touch([lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell])) - 1;
  }
  const quad = (a: number, b: number, c: number, d: number, out: boolean) => { if (Math.min(a, b, c, d) >= 0) out ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[id(i, j, k)] < 0;
    if (s !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], s);
    if (s !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], s);
    if (s !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], s);
  }
  return { P, I };
}

/** Sammelt Punkte aller Teile */
class Heap {
  p: number[] = []; n: number[] = []; c: number[] = []; i: number[] = []; w: number[] = []; index: number[] = [];
  get size() { return this.p.length / 3; }
  put(p: P3, n: P3, c: V3, open: number, fur: number, s: Skin) {
    const b = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
    this.p.push(...p);
    this.n.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), fur * 127);
    this.c.push(b(c[0]), b(c[1]), b(c[2]), b(open));
    this.i.push(...s.i);
    const w = s.w.map(b);
    w[0] += 255 - w[0] - w[1] - w[2] - w[3];
    this.w.push(...w);
    return this.size - 1;
  }
}

/** Werkzeug für alles, was auf der Haut sitzt */
export class Kit {
  readonly rnd = random(77);
  /** fine 1 = nahe, kleiner = einfacher */
  constructor(readonly flesh: Flesh, private readonly heap: Heap, readonly fine: number) {}
  segs(n: number) { return Math.max(4, Math.round(n * this.fine)); }
  static on(bone: number): Skin { return { i: [bone, 0, 0, 0], w: [1, 0, 0, 0] }; }

  /** Ein Fellbüschel: schmales Blatt, das sich leicht von der Haut hebt */
  lock(at: P3, n: P3, { dir, len, wide, lift }: Hair, col: V3, open: number, s: Skin) {
    const N = V(n), d = V(dir), h = this.heap;
    d.addScaledVector(N, -d.dot(N)).normalize();
    const side = new THREE.Vector3().crossVectors(d, N);
    const pt = (t: number, q: number, up: number) => V(at).addScaledVector(d, t * len).addScaledVector(side, q * wide).addScaledVector(N, up * len).toArray() as P3;
    const root = mixTo(col, [0, 0, 0], 0.05), tip = mixTo(col, [1, 0.93, 0.78], 0.12);
    const a = h.put(pt(0, -0.35, -0.03), n, root, open, 1, s);
    h.put(pt(0, 0.35, -0.03), n, root, open, 1, s);
    h.put(pt(0.5, -0.5, lift * 0.55), n, col, open, 1, s);
    h.put(pt(0.5, 0.5, lift * 0.55), n, col, open, 1, s);
    h.put(pt(1, 0.1, lift * 0.75), n, tip, open, 1, s);
    h.index.push(a, a + 1, a + 3, a, a + 3, a + 2, a + 2, a + 3, a + 4);
  }
  /** Feste Teile an einem Knochen */
  solid(bone: number, form: (s: Sculpt) => void, open = 1) {
    const s = new Sculpt();
    form(s);
    const g = s.attributes(), get = (a: THREE.BufferAttribute, i: number): P3 => [a.getX(i), a.getY(i), a.getZ(i)], k = Kit.on(bone), seen = new Map<string, number>();
    for (let i = 0; i < g.position.count; i++) {
      const p = get(g.position, i), n = get(g.normal, i), c = get(g.color, i), key = [...p, ...n, ...c].map((x) => x.toFixed(5)).join();
      let at = seen.get(key);
      if (at === undefined) seen.set(key, (at = this.heap.put(p, n, c, open, 0, k)));
      this.heap.index.push(at);
    }
  }
  /** Augenpaar: liegt in der Haut, mit Lid und Glanzpunkt */
  eyes(bone: number, near: P3, look: P3, r: number, { iris, deep, slit, lid }: { iris: V3; deep: V3; slit: [number, number]; lid: V3 }) {
    const skin = this.flesh.touch(near), n = this.flesh.normal(skin);
    for (const k of [1, -1])
      this.solid(bone, (s) => {
        const E: P3 = [k * (skin[0] - n[0] * r * 0.42), skin[1] - n[1] * r * 0.42, skin[2] - n[2] * r * 0.42];
        const out = V([k * (look[0] + n[0]), look[1] + n[1], look[2] + n[2]]).normalize(), up = V([0, 1, 0]).addScaledVector(out, -out.y).normalize(), side = new THREE.Vector3().crossVectors(up, out);
        const on = (a: number, b: number, q: number): P3 => V(E).addScaledVector(out, Math.cos(a) * q).addScaledVector(up, Math.sin(a) * Math.sin(b) * q).addScaledVector(side, Math.sin(a) * Math.cos(b) * q).toArray() as P3;
        s.face((u, t) => on(t * 1.9, u * 6.2832, r), () => E, this.segs(40), this.segs(34), (u, t) => {
          const q = Math.sin(Math.min(1.57, t * 1.9)), X = q * Math.cos(u * 6.2832), Y = q * Math.sin(u * 6.2832);
          if (Math.hypot(X / slit[0], Y / slit[1]) < 1) return [0.04, 0.03, 0.03];
          return q < 0.84 ? mixTo(iris, deep, smooth(Y, -0.4, 0.5)) : [0.07, 0.05, 0.045];
        });
        // Oberlid
        s.face((u, t) => { const b = 0.1 + u * 2.94; return on(1.36 - 0.3 * Math.sin(b) + (t - 0.5) * 0.55, b, r * (1.07 + 0.12 * Math.sin(t * Math.PI))); }, () => E, this.segs(16), this.segs(5), lid);
        s.pebble(on(0.45, k > 0 ? 1.9 : 1.24, r), [r * 0.2, r * 0.2, r * 0.2], [1, 1, 1], 1, this.segs(8));
      });
  }
  /** Ohrenpaar: ein Blatt von der Wurzel zur Spitze, die Öffnung schaut in Richtung open */
  ears(bone: number, root: P3, tip: P3, wide: number, open: P3, col: V3, inner: V3, edge: V3) {
    const a = this.flesh.touch(root);
    for (const k of [1, -1])
      this.solid(bone, (s) => {
        const A = V([a[0] * k, a[1], a[2]]), T = V([tip[0] * k, tip[1], tip[2]]).sub(A), len = T.length();
        T.normalize();
        const O = V([open[0] * k, open[1], open[2]]).addScaledVector(T, -V([open[0] * k, open[1], open[2]]).dot(T)).normalize(), S = new THREE.Vector3().crossVectors(T, O);
        const mid = (t: number) => A.clone().addScaledVector(T, len * (t * 1.06 - 0.06)).addScaledVector(O, -0.05 * len * Math.sin(t * 3.1));
        s.face((u, t) => {
          const w = wide * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) ** 0.75, b = u * 6.2832, x = Math.cos(b);
          return mid(t).addScaledVector(S, x * w).addScaledVector(O, Math.sin(b) * wide * 0.16 + x * x * w * 0.32 - w * 0.18).toArray() as P3;
        }, (u, t) => { const w = wide * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) ** 0.75, x = Math.cos(u * 6.2832) * 0.96; return mid(t).addScaledVector(S, x * w).addScaledVector(O, x * x * w * 0.32 - w * 0.18).toArray() as P3; }, this.segs(16), this.segs(10), (u, t) => mixTo(Math.sin(u * 6.2832) > 0.3 ? inner : col, edge, smooth(t, 0.7, 1) * 0.6));
      });
  }
}

/** level 0 nahe, 1 mittel, 2 fern */
export function grow(s: Species, level: number): Pelt {
  const cell = s.grain * [1, 1.65, 2.9][level], fine = [1, 0.6, 0.34][level], size = s.grain * 16;
  const f = new Flesh(s.grain * 1.8), h = new Heap();
  s.flesh(f);
  const { P, I } = net(f, s.box, cell), N = P.map((p) => f.normal(p));
  const open = P.map((p, i) => f.open(p, N[i], size)), skin = P.map((p) => f.bones(p, s.left, s.joints.length)), kit = new Kit(f, h, fine);
  P.forEach((p, i) => h.put(p, N[i], s.paint(p, N[i]), open[i], 1, skin[i]));
  for (const i of I) h.index.push(i);
  // Büschel nach Fläche verteilen
  const sum: number[] = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), count = Math.round(s.tufts * [1, 0.42, 0.1][level]), grow = [1, 1.35, 2.1][level];
  let all = 0;
  for (let t = 0; t < I.length; t += 3) sum.push((all += e1.subVectors(V(P[I[t + 1]]), V(P[I[t]])).cross(e2.subVectors(V(P[I[t + 2]]), V(P[I[t]]))).length()));
  for (let k = 0; k < count; k++) {
    const r = kit.rnd() * all;
    let a = 0, b = sum.length - 1;
    while (a < b) { const m = (a + b) >> 1; sum[m] < r ? (a = m + 1) : (b = m); }
    const i = I[a * 3 + Math.floor(kit.rnd() * 3)], hair = s.hair(P[i], N[i], kit.rnd);
    if (!hair) continue;
    const c = s.paint(P[i], N[i]), g = 0.95 + kit.rnd() * 0.1, q = 0.75 + kit.rnd() * 0.5;
    kit.lock(P[i], N[i], { ...hair, len: hair.len * q * Math.sqrt(grow), wide: hair.wide * q * grow }, [c[0] * g, c[1] * g, c[2] * g], open[i], skin[i]);
  }
  s.extra(kit);
  return { position: new Float32Array(h.p), normal: new Int8Array(h.n), color: new Uint8Array(h.c), skinIndex: new Uint8Array(h.i), skinWeight: new Uint8Array(h.w), index: new Uint32Array(h.index) };
}
