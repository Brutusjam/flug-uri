import * as THREE from 'three';
import { TriangleSoup, type V3 } from './mesh';

export type P3 = [number, number, number];
export type Tint = V3 | ((u: number, v: number) => V3);
export const mixTo = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const gauss = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
export const smooth = THREE.MathUtils.smoothstep;
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Glatter Verlauf durch Stützpunkte */
export function curve<T extends number[]>(pts: T[], t: number): T {
  const n = pts.length - 1, f = Math.max(0, Math.min(n - 1e-6, t * n)), i = Math.floor(f), k = f - i;
  const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)];
  return b.map((_, j) => {
    const m0 = (c[j] - a[j]) / 2, m1 = (d[j] - b[j]) / 2, q = c[j] - b[j];
    return b[j] + k * (m0 + k * (3 * q - 2 * m0 - m1 + k * (m0 + m1 - 2 * q)));
  }) as T;
}

/** Formt Flächen aus Funktionen, mit glatten Normalen und Farbverläufen */
export class Sculpt extends TriangleSoup {
  /** Fläche p(u, v), inside liefert einen Punkt auf der Innenseite */
  face(p: (u: number, v: number) => P3, inside: (u: number, v: number) => P3, nu: number, nv: number, tint: Tint) {
    const e = 1e-3, P: P3[] = [], N: P3[] = [], C: V3[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, at = p(u, v);
        // an den Polen etwas nach innen rücken, damit die Ableitung nicht verschwindet
        const w = Math.max(0.004, Math.min(0.996, v));
        let n = norm(cross(sub(p(u + e, w), p(u - e, w)), sub(p(u, w + e), p(u, w - e))));
        if (dot(n, sub(at, inside(u, v))) < 0) n = [-n[0], -n[1], -n[2]];
        P.push(at); N.push(n); C.push(typeof tint === 'function' ? tint(u, v) : tint);
      }
    const put = (a: number, b: number, c: number) => {
      const g = cross(sub(P[b], P[a]), sub(P[c], P[a]));
      if (dot(g, g) < 1e-18) return;
      if (dot(g, N[a]) + dot(g, N[b]) + dot(g, N[c]) < 0) [b, c] = [c, b];
      this.tri(P[a], P[b], P[c], N[a], N[b], N[c], C[a], C[b], C[c]);
    };
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        put(a, a + 1, a + nu + 2);
        put(a, a + nu + 2, a + nu + 1);
      }
    return this;
  }

  /** Körper aus Querschnitten [y, rx, rz, x, z], oben und unten geschlossen */
  loft(rings: number[][], tint: Tint, nu = 18, bump: (a: number, v: number) => number = () => 0, fine = 4) {
    const r = rings.map(([y, x, z, cx = 0, cz = 0]) => [y, x, z, cx, cz]);
    const p = (u: number, v: number): P3 => {
      const [y, x, z, cx, cz] = curve(r, v), a = u * Math.PI * 2, b = 1 + bump(a, v);
      return [cx + Math.sin(a) * x * b, y, cz - Math.cos(a) * z * b];
    };
    const mid = (v: number): P3 => { const [y, , , cx, cz] = curve(r, v); return [cx, y, cz]; };
    this.face(p, (_, v) => mid(v), nu, (r.length - 1) * fine, tint);
    for (const v of [0, 1]) {
      const m = mid(v), o = mid(v ? 0 : 1);
      this.face((u, k) => lerp3(m, p(u, v), k), () => [m[0], m[1] + Math.sign(o[1] - m[1]) * 0.05, m[2]], nu, 1, typeof tint === 'function' ? tint(0, v) : tint);
    }
    return this;
  }

  /** Abgerundeter Körper, kante 1 rund, kleiner kantiger */
  pebble(c: P3, r: P3, tint: Tint, edge = 1, n = 16) {
    const f = (x: number) => Math.sign(x) * Math.abs(x) ** edge;
    return this.face((u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI;
      return [c[0] + r[0] * f(Math.sin(a)) * f(Math.sin(b)), c[1] + r[1] * f(Math.cos(b)), c[2] - r[2] * f(Math.cos(a)) * f(Math.sin(b))];
    }, () => c, n, Math.round(n * 0.7), tint);
  }

  /** Schlauch entlang von Punkten, mit eigenem Verlauf für Breite und Dicke */
  strand(pts: P3[], wide: (t: number) => number, thick: (t: number) => number, tint: Tint, from: P3 | null = null, nv = 12, nu = 8) {
    const frame = (t: number) => {
      const c = curve(pts, t), T = norm(sub(curve(pts, Math.min(1, t + 0.01)), curve(pts, Math.max(0, t - 0.01))));
      const ref: P3 = from ? norm(sub(c, from)) : Math.abs(T[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
      const S = norm(cross(T, ref)), O = cross(S, T);
      return { c, S, O };
    };
    return this.face((u, v) => {
      const { c, S, O } = frame(Math.max(0, Math.min(1, v))), a = u * Math.PI * 2, w = wide(v) * Math.cos(a), h = thick(v) * Math.sin(a);
      return [c[0] + S[0] * w + O[0] * h, c[1] + S[1] * w + O[1] * h, c[2] + S[2] * w + O[2] * h];
    }, (_, v) => frame(Math.max(0, Math.min(1, v))).c, nu, nv, tint);
  }
  cord(pts: P3[], r: number, tint: Tint, nv = 10) {
    const w = (t: number) => r * Math.sqrt(Math.max(0, 1 - Math.abs(2 * t - 1) ** 12));
    return this.strand(pts, w, w, tint, null, nv, 8);
  }
}
