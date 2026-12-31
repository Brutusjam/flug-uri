import * as THREE from 'three';
import type { V3 } from './mesh';
import { Kit, type Joint, type Species } from './pelt';
import { gauss, mixTo, smooth, type P3 } from './sculpt';

export type Kind = 'steinbock' | 'gaemse' | 'murmeltier';
/** Kühe weiden nur, gesucht und fotografiert werden sie nicht */
export type Beast = Kind | 'kuh';

/** Reihenfolge der Knochen, bei allen Tieren gleich */
export const BONE = { rumpf: 0, hals: 1, kopf: 2, vr: 3, vr2: 4, vl: 5, vl2: 6, hr: 7, hr2: 8, hl: 9, hl2: 10, schwanz: 11, glocke: 12 };
const B = BONE;
const LEFT = { [B.vr]: B.vl, [B.vr2]: B.vl2, [B.hr]: B.hl, [B.hr2]: B.hl2 };
const joints = (rumpf: P3, hals: P3, kopf: P3, v: P3, v2: P3, h: P3, h2: P3, schwanz: P3): Joint[] => {
  const l = ([x, y, z]: P3): P3 => [-x, y, z];
  return [['rumpf', -1, rumpf], ['hals', 0, hals], ['kopf', 1, kopf], ['vr', 0, v], ['vr2', 3, v2], ['vl', 0, l(v)], ['vl2', 5, l(v2)], ['hr', 0, h], ['hr2', 7, h2], ['hl', 0, l(h)], ['hl2', 9, l(h2)], ['schwanz', 0, schwanz]];
};
const V = (a: P3) => new THREE.Vector3(...a);
const BLACK: V3 = [0.12, 0.09, 0.09];

/** Steinbock und Gämse: derselbe Bau, andere Kraft, Farben und Hörner */
function hoofed(chamois: boolean, male: boolean): Species {
  const COAT: V3 = chamois ? [0.55, 0.41, 0.28] : male ? [0.55, 0.45, 0.35] : [0.6, 0.48, 0.35];
  const WARM: V3 = chamois ? [0.63, 0.48, 0.33] : male ? [0.63, 0.5, 0.37] : [0.68, 0.54, 0.38];
  const DARK: V3 = chamois ? [0.21, 0.14, 0.11] : [0.29, 0.21, 0.17];
  const PALE: V3 = chamois ? [0.95, 0.86, 0.7] : [0.87, 0.79, 0.66];
  const s = chamois ? 0.84 : male ? 1 : 0.88, n = chamois ? 0.72 : male ? 1 : 0.76;
  const TOP = 1.19;
  return {
    joints: joints([0, 0.8, 0], [0, 0.8, -0.38], [0, 1.06, -0.62], [0.1 * s, 0.64, -0.28], [0.1 * s, 0.33, -0.31], [0.1 * s, 0.7, 0.36], [0.105 * s, 0.32, 0.44], [0, 0.87, 0.5]),
    left: LEFT,
    box: [[-0.24, -0.02, -0.97], [0.48, 1.26, 1.6]],
    grain: 0.0125,
    tufts: male && !chamois ? 5200 : 4600,
    flesh(f) {
      f.ell(0, [0, 0.71 + (1 - s) * 0.12, -0.26], [0.165 * s, 0.235 * s, 0.24]).ell(0, [0, 0.725 + (1 - s) * 0.14, 0.03], [0.18 * s, 0.205 * s, 0.34], 0.07).ell(0, [0, 0.77, 0.32], [0.155 * s, 0.18, 0.21], 0.06)
        .rod(0, [0, 0.875, -0.27], [0, 0.87, 0.3], 0.08 * s, 0.08 * s, 0.07)
        .ell(0, [0.1 * s, 0.68, -0.29], [0.075 * s, 0.2, 0.125]).ell(0, [0.09 * s, 0.72, 0.36], [0.08 * s, 0.18, 0.15])
        .rod(B.schwanz, [0, 0.87, 0.5], [0, 0.79, 0.555], 0.03, 0.014, 0.02);
      f.rod(1, [0, 0.79, -0.36], [0, 1.05, -0.585], 0.15 * n, 0.092 * (0.4 + 0.6 * n), 0.08).rod(1, [0, 0.67 + (1 - n) * 0.14, -0.42], [0, 0.98, -0.6], 0.1 * n, 0.06 * n, 0.08)
        .ell(2, [0, 1.115, -0.665], [0.068, 0.076, 0.1], 0.04).rod(2, [0, 1.105, -0.72], [0, 1.02, -0.885], 0.058, chamois ? 0.033 : 0.037, 0.03).rod(2, [0, 1.045, -0.69], [0, 0.985, -0.865], 0.043, 0.026, 0.03)
        .ell(2, [0, 1.022, -0.898], [0.036, 0.034, 0.03], 0.02).ell(2, [0.045, 1.143, -0.735], [0.024, 0.016, 0.036], 0.02).ell(2, [0.033, 1.17, -0.665], [0.032, 0.04, 0.04], 0.03).ell(2, [0.04, 1.05, -0.7], [0.025, 0.045, 0.06], 0.03);
      const x = 0.1 * s, l = chamois || !male ? 0.86 : 1, claw = (b: number, z: number) => {
        for (const o of [0.013, -0.013]) f.rod(b, [x + o, 0.03, z], [x + o * 0.92, 0.022, z - 0.043], 0.027 * l, 0.021 * l, 0.004);
      };
      f.rod(3, [x, 0.62, -0.28], [x, 0.34, -0.305], 0.075 * l, 0.037 * l).ell(4, [x, 0.33, -0.312], [0.037 * l, 0.045, 0.039 * l], 0.02)
        .rod(4, [x, 0.32, -0.31], [x, 0.11, -0.3], 0.031 * l, 0.025 * l, 0.02).rod(4, [x, 0.105, -0.3], [x, 0.05, -0.325], 0.03 * l, 0.033 * l, 0.015);
      claw(4, -0.32);
      f.rod(7, [0.095 * s, 0.68, 0.36], [0.108 * s, 0.46, 0.31], 0.115 * (0.4 + 0.6 * s), 0.066 * l, 0.06).rod(7, [0.108 * s, 0.46, 0.31], [0.105 * s, 0.33, 0.435], 0.06 * l, 0.034 * l).ell(8, [0.105 * s, 0.325, 0.447], [0.032 * l, 0.045, 0.036 * l], 0.02)
        .rod(8, [0.105 * s, 0.32, 0.44], [x, 0.11, 0.405], 0.032 * l, 0.025 * l, 0.02).rod(8, [x, 0.105, 0.405], [x, 0.05, 0.38], 0.03 * l, 0.033 * l, 0.015);
      claw(8, 0.385);
    },
    paint([x, y, z], N) {
      const ax = Math.abs(x);
      let c = mixTo(COAT, WARM, smooth(y, 0.6, 0.9));
      c = mixTo(c, PALE, smooth(-N[1], 0.45, 0.85) * smooth(y, 0.5, 0.62) * (1 - smooth(-z, 0.36, 0.5)) * 0.85);
      c = mixTo(c, DARK, (chamois ? 0.75 : 0.55) * gauss(y - 0.585 - 0.03 * Math.sin(z * 9), 0.045) * smooth(ax, 0.06, 0.13) * (1 - smooth(Math.abs(z), 0.2, 0.32)));
      c = mixTo(c, DARK, (chamois ? 0.9 : 0.6) * smooth(N[1], 0.75, 0.98) * gauss(ax, 0.045) * smooth(z, chamois ? -0.6 : -0.4, chamois ? -0.4 : -0.2));
      const legs = 1 - smooth(y, chamois ? 0.42 : 0.36, 0.6);
      c = mixTo(c, DARK, legs * (chamois ? 0.95 : 0.85) * (1 - (chamois ? 0.25 : 0.75) * smooth(N[2], 0.1, 0.7)));
      c = mixTo(c, PALE, (chamois ? 0.15 : 0.5) * gauss(y - 0.1, 0.03));
      c = mixTo(c, PALE, (chamois ? 0.95 : 0.75) * smooth(N[2], 0.55, 0.9) * gauss(y - 0.74, 0.12) * smooth(z, 0.4, 0.5));
      if (y < 0.056) return [0.17, 0.14, 0.13];
      if (chamois) {
        // helle Kehle
        c = mixTo(c, PALE, 0.85 * smooth(-N[1], 0.1, 0.5) * smooth(-z, 0.53, 0.6) * smooth(y, 0.86, 0.92));
      }
      if (z < -0.56 && y > 0.95) {
        if (chamois) {
          // Gämsmaske: heller Kopf, dunkler Zügel vom Horn über das Auge zum Maul
          const t = (-z - 0.66) / 0.2, line = 1.145 - 0.112 * Math.max(0, Math.min(1.1, t));
          c = mixTo(c, PALE, 0.9 * smooth(-z, 0.6, 0.67));
          c = mixTo(c, DARK, 0.95 * gauss(y - line, 0.021 - 0.005 * Math.max(0, t)) * smooth(ax, 0.02, 0.034) * smooth(-z, 0.62, 0.66) * (1 - smooth(-z, 0.87, 0.89)));
          c = mixTo(c, DARK, 0.5 * smooth(N[1], 0.6, 0.95) * smooth(-z, 0.6, 0.64) * (1 - smooth(-z, 0.69, 0.73)));
        } else {
          c = mixTo(c, WARM, 0.5);
          c = mixTo(c, DARK, 0.45 * smooth(N[1], 0.5, 0.95) * smooth(-z, 0.68, 0.78));
          c = mixTo(c, PALE, 0.7 * gauss(y - 1.125, 0.03) * gauss(z + 0.75, 0.045) * smooth(ax, 0.035, 0.05));
          c = mixTo(c, PALE, smooth(-z, 0.8, 0.88) * 0.55);
        }
        c = mixTo(c, [0.2, 0.15, 0.14], smooth(-z, 0.906, 0.918) * smooth(y, 1.012, 1.02));
        c = mixTo(c, BLACK, gauss(ax - 0.018, 0.007) * gauss(y - 1.028, 0.008) * smooth(-z, 0.895, 0.91));
        c = mixTo(c, [0.3, 0.2, 0.18], 0.8 * gauss(y - (1.004 + (z + 0.92) * -0.25), 0.005) * smooth(-z, 0.83, 0.86));
      }
      return c;
    },
    hair([, y, z], N, rnd) {
      if (y < 0.4 || z < -0.655 || (z < -0.6 && y > 1)) return null;
      const chest = smooth(-z, 0.25, 0.42), belly = smooth(-N[1], 0.2, 0.7), low = smooth(y, 0.42, 0.58), back = chamois ? gauss(z - 0.05, 0.4) * smooth(N[1], 0.8, 1) : 0;
      const len = (0.042 + (chamois ? 0.012 : 0.045 * n) * chest + 0.03 * belly + 0.03 * back) * (0.45 + 0.55 * low) * (chamois ? 0.85 : 1);
      return { dir: [(rnd() - 0.5) * 0.45, -0.55 - 0.9 * chest - (1 - low) + (rnd() - 0.5) * 0.35, 0.85 - 0.6 * chest], len, wide: len * 0.42, lift: 0.14 + 0.1 * chest };
    },
    extra(k) {
      const { rnd } = k, count = (q: number) => Math.round(q * k.fine);
      if (!chamois && male) for (let i = 0; i < count(34); i++) { const x = (rnd() - 0.5) * 0.036, z = -0.835 + rnd() * 0.07; k.lock([x, 0.972 - (z + 0.835) * -0.25, z], [Math.sign(x) * 0.8, 0, -0.6 + rnd()], { dir: [x * 4, -1, 0.18], len: 0.075 + rnd() * 0.05, wide: 0.02 / k.fine, lift: 0.05 }, mixTo(DARK, COAT, rnd() * 0.5), 0.85, Kit.on(2)); }
      if (!chamois) for (let i = 0; i < count(26); i++) { const x = (rnd() - 0.5) * 0.05; k.lock([x, 1.185 + rnd() * 0.012, -0.735 + rnd() * 0.05], [x * 6, 0.9, -0.4], { dir: [x * 8, -0.1, -0.9], len: 0.04 + rnd() * 0.02, wide: 0.016, lift: 0.25 }, mixTo(DARK, WARM, 0.3 + rnd() * 0.4), 0.9, Kit.on(2)); }
      for (let i = 0; i < count(20); i++) k.lock([(rnd() - 0.5) * 0.03, 0.8 + rnd() * 0.05, 0.545], [(rnd() - 0.5) * 2, 0.2, 1], { dir: [0, -1, 0.3], len: 0.07, wide: 0.02 / k.fine, lift: 0.1 }, DARK, 0.9, Kit.on(B.schwanz));
      for (const side of [1, -1])
        k.solid(2, (g) => {
          if (chamois) {
            // Krickel: gerade hoch, oben scharf nach hinten gehakt
            const m = male ? 1 : 0.88;
            g.strand([[0.03, 1.17, -0.675], [0.035, 1.27, -0.7], [0.043, 1.36, -0.715], [0.05, 1.425, -0.7], [0.054, 1.435, -0.655], [0.055, 1.39, -0.625]].map(([x, y, z]) => [x * side, TOP + (y - TOP) * m, z] as P3), (t) => 0.0155 * m * (1 - t) ** 0.55 + 0.002, (t) => 0.0155 * m * (1 - t) ** 0.55 + 0.002, (_, t) => mixTo([0.19, 0.16, 0.15], [0.1, 0.08, 0.08], t), null, k.segs(30), k.segs(10));
            return;
          }
          const R = male ? 0.4 : 0.24, turn = male ? 2.25 : 1.15, W = male ? 0.043 : 0.024, RING = male ? 13 : 9, spread = male ? 0.15 : 0.05;
          const at = (t: number): P3 => { const a = t * turn - 0.12; return [side * (0.036 + spread * t ** 1.3), TOP - 0.005 + R * Math.sin(a) * 0.98, -0.665 + R * (1 - Math.cos(a)) * 0.92]; };
          g.face((u, t) => {
            const c = at(t), q = at(Math.min(1, t + 0.004)), o = at(Math.max(0, t - 0.004)), T = V([q[0] - o[0], q[1] - o[1], q[2] - o[2]]).normalize();
            const S = V([1, 0, 0]).addScaledVector(T, -T.x).normalize(), F = new THREE.Vector3().crossVectors(S, T), a = u * 6.2832, front = Math.cos(a);
            const knot = t < 0.86 ? gauss(((t * RING) % 1) - 0.5, 0.2) * (male ? 1 : 0.35) : 0, w = W * (1 - t) ** 0.62 + 0.0035, bump = 1 + knot * (0.1 + 0.32 * Math.max(0, front)) * (1 - 0.5 * t), end = t > 0.995 ? 0.05 : 1;
            return V(c).addScaledVector(S, Math.sin(a) * w * 0.82 * bump * (1 + 0.18 * front) * end).addScaledVector(F, front * w * 1.22 * bump * end).toArray() as P3;
          }, (_, t) => at(t), k.segs(14), k.fine > 0.5 ? k.segs(RING * 11) : RING * 2, (_, t) => mixTo(mixTo([0.36, 0.28, 0.21], [0.62, 0.52, 0.39], gauss(((t * RING) % 1) - 0.5, 0.22) * (t < 0.86 ? 0.8 : 0)), [0.24, 0.19, 0.16], smooth(t, 0.75, 1) * 0.7));
        });
      if (chamois) k.ears(2, [0.05, 1.15, -0.64], [0.125, 1.27, -0.6], 0.029, [0.5, 0, -1], COAT, PALE, DARK);
      else k.ears(2, [0.06, 1.13, -0.63], [0.185, 1.14, -0.56], 0.033, [0.45, 0.05, -1], COAT, [0.76, 0.62, 0.52], DARK);
      k.eyes(2, [0.06, 1.118, -0.745], [0.5, 0.15, -0.45], 0.0235, { iris: chamois ? [0.42, 0.25, 0.13] : [0.62, 0.38, 0.16], deep: chamois ? [0.2, 0.12, 0.07] : [0.3, 0.17, 0.09], slit: [0.62, 0.38], lid: mixTo(DARK, COAT, 0.25) });
    },
  };
}

function marmot(): Species {
  const FUR: V3 = [0.57, 0.45, 0.33], BACK: V3 = [0.44, 0.35, 0.28], PALE: V3 = [0.79, 0.66, 0.47], DARK: V3 = [0.2, 0.15, 0.13], GREY: V3 = [0.34, 0.29, 0.27];
  return {
    joints: joints([0, 0.1, 0.13], [0, 0.17, -0.1], [0, 0.2, -0.165], [0.058, 0.11, -0.1], [0.06, 0.06, -0.105], [0.075, 0.1, 0.15], [0.08, 0.04, 0.15], [0, 0.12, 0.235]),
    left: LEFT,
    box: [[-0.16, -0.01, -0.35], [0.32, 0.32, 0.78]],
    grain: 0.0052,
    tufts: 5200,
    flesh(f) {
      f.ell(0, [0, 0.15, 0.05], [0.108, 0.1, 0.17], 0.03).ell(0, [0, 0.145, 0.13], [0.125, 0.114, 0.125], 0.04).ell(0, [0, 0.148, -0.075], [0.085, 0.088, 0.11], 0.04)
        .rod(1, [0, 0.172, -0.11], [0, 0.212, -0.185], 0.07, 0.056, 0.03)
        .ell(2, [0, 0.224, -0.212], [0.057, 0.051, 0.068], 0.02).rod(2, [0, 0.212, -0.25], [0, 0.2, -0.284], 0.036, 0.027, 0.02).ell(2, [0.032, 0.199, -0.23], [0.032, 0.033, 0.042], 0.02).ell(2, [0.011, 0.193, -0.3], [0.014, 0.013, 0.014], 0.006)
        .rod(3, [0.055, 0.12, -0.1], [0.06, 0.06, -0.107], 0.036, 0.023, 0.02).rod(4, [0.06, 0.06, -0.107], [0.061, 0.022, -0.112], 0.021, 0.016, 0.012).ell(4, [0.061, 0.013, -0.13], [0.019, 0.012, 0.032], 0.01)
        .ell(7, [0.072, 0.1, 0.14], [0.046, 0.072, 0.072], 0.02).rod(8, [0.08, 0.05, 0.16], [0.08, 0.02, 0.145], 0.028, 0.018, 0.015).ell(8, [0.081, 0.014, 0.112], [0.022, 0.013, 0.052], 0.01)
        .rod(B.schwanz, [0, 0.12, 0.23], [0, 0.085, 0.385], 0.034, 0.027, 0.025);
    },
    paint([x, y, z], N) {
      const ax = Math.abs(x);
      let c = mixTo(FUR, BACK, smooth(N[1], 0.1, 0.8) * smooth(y, 0.12, 0.2) * 0.8);
      c = mixTo(c, PALE, smooth(-N[1], 0, 0.7) * 0.8);
      c = mixTo(c, PALE, 0.5 * gauss(z + 0.1, 0.07) * smooth(-N[1], -0.5, 0.3));
      if (y < 0.035) c = mixTo(c, DARK, 0.7);
      if (z > 0.26) c = mixTo(c, DARK, smooth(z, 0.28, 0.35));
      if (z < -0.17) {
        c = mixTo(c, GREY, 0.85 * smooth(N[1], 0.1, 0.8) * (1 - smooth(-z, 0.26, 0.285)));
        c = mixTo(c, [0.82, 0.73, 0.6], 0.85 * smooth(-z, 0.258, 0.285));
        c = mixTo(c, PALE, 0.5 * smooth(-z, 0.2, 0.24) * smooth(ax, 0.035, 0.05) * (1 - smooth(y, 0.21, 0.225)));
        c = mixTo(c, [0.14, 0.1, 0.1], smooth(-z, 0.305, 0.311) * gauss(y - 0.207, 0.008) * gauss(ax, 0.013));
        c = mixTo(c, [0.25, 0.17, 0.15], 0.8 * gauss(y - 0.183, 0.003) * smooth(-z, 0.285, 0.295));
      }
      return c;
    },
    hair([, y, z], N, rnd) {
      if (y < 0.035 || z < -0.175) return null;
      const tail = smooth(z, 0.24, 0.3), len = 0.025 + 0.022 * tail + 0.008 * smooth(-N[1], 0, 0.6);
      return { dir: [(rnd() - 0.5) * 0.6, -0.5 + 0.4 * tail + (rnd() - 0.5) * 0.4, 0.9], len, wide: len * 0.42, lift: 0.2 + 0.25 * tail };
    },
    extra(k) {
      k.eyes(2, [0.048, 0.235, -0.246], [0.5, 0.2, -0.45], 0.0105, { iris: [0.13, 0.08, 0.06], deep: [0.07, 0.05, 0.04], slit: [0.75, 0.75], lid: GREY });
      k.ears(2, [0.044, 0.25, -0.185], [0.062, 0.286, -0.17], 0.017, [0.4, 0, -1], GREY, [0.5, 0.38, 0.3], BACK);
      // Schneidezähne und Tasthaare
      k.solid(2, (g) => g.pebble([0.0036, 0.181, -0.3], [0.0035, 0.007, 0.0028], [0.97, 0.9, 0.7], 0.5, k.segs(8)).pebble([-0.0036, 0.181, -0.3], [0.0035, 0.007, 0.0028], [0.97, 0.9, 0.7], 0.5, k.segs(8)));
      if (k.fine > 0.9) for (const s of [1, -1]) for (let i = 0; i < 4; i++) k.solid(2, (g) => g.strand([[0.02 * s, 0.195 + i * 0.004, -0.298], [0.045 * s, 0.2 + i * 0.007, -0.295 + i * 0.004], [0.07 * s, 0.194 + i * 0.01, -0.28 + i * 0.006]], () => 0.0005, () => 0.0005, [0.2, 0.16, 0.14], null, 5, 4));
    },
  };
}

/** Braunvieh: graubraun mit hellem Maul und Glocke */
function cow(): Species {
  const COAT: V3 = [0.56, 0.46, 0.37], LIGHT: V3 = [0.7, 0.6, 0.49], DARK: V3 = [0.33, 0.26, 0.22], PALE: V3 = [0.9, 0.84, 0.75], PINK: V3 = [0.88, 0.68, 0.6], HOOF: V3 = [0.17, 0.14, 0.13];
  return {
    joints: [...joints([0, 1.05, 0], [0, 1.1, -0.72], [0, 1.32, -1.16], [0.19, 0.88, -0.5], [0.19, 0.48, -0.51], [0.18, 0.98, 0.64], [0.19, 0.47, 0.77], [0, 1.33, 0.86]), ['glocke', 1, [0, 0.93, -1.02]]],
    left: LEFT,
    box: [[-0.48, -0.02, -1.74], [0.96, 1.62, 2.82]],
    grain: 0.023,
    tufts: 5200,
    flesh(f) {
      f.ell(0, [0, 0.98, 0.08], [0.36, 0.4, 0.68], 0.1).ell(0, [0, 1.0, -0.5], [0.28, 0.39, 0.36], 0.12).ell(0, [0, 1.1, 0.6], [0.31, 0.3, 0.32], 0.1).rod(0, [0, 1.27, -0.5], [0, 1.27, 0.7], 0.12, 0.13, 0.12)
        .ell(0, [0.2, 1.29, 0.56], [0.09, 0.07, 0.12], 0.1).ell(0, [0.19, 1.0, -0.5], [0.11, 0.31, 0.19], 0.08).ell(0, [0.17, 1.02, 0.68], [0.14, 0.31, 0.23], 0.08)
        .ell(0, [0, 0.67, 0.5], [0.16, 0.12, 0.17], 0.07);
      for (const z of [0.43, 0.56]) f.rod(0, [0.07, 0.58, z], [0.072, 0.505, z], 0.024, 0.016, 0.02);
      f.rod(B.schwanz, [0, 1.33, 0.85], [0, 1.1, 0.96], 0.04, 0.026, 0.05).rod(B.schwanz, [0, 1.1, 0.96], [0, 0.66, 0.98], 0.026, 0.018, 0.03)
        .rod(1, [0, 1.07, -0.7], [0, 1.29, -1.13], 0.24, 0.155, 0.12).rod(1, [0, 0.84, -0.72], [0, 1.1, -1.13], 0.09, 0.05, 0.1)
        .ell(2, [0, 1.36, -1.23], [0.125, 0.145, 0.17], 0.06).rod(2, [0, 1.33, -1.3], [0, 1.15, -1.58], 0.118, 0.088, 0.05).rod(2, [0, 1.2, -1.22], [0, 1.09, -1.52], 0.085, 0.056, 0.05).ell(2, [0, 1.13, -1.61], [0.103, 0.083, 0.07], 0.04)
        .ell(2, [0.088, 1.405, -1.31], [0.045, 0.034, 0.06], 0.04).ell(2, [0, 1.49, -1.19], [0.085, 0.045, 0.06], 0.05).ell(2, [0.05, 1.15, -1.665], [0.024, 0.022, 0.018], 0.02);
      const claw = (b: number, z: number) => { for (const o of [0.027, -0.027]) f.rod(b, [0.19 + o, 0.052, z], [0.19 + o * 0.9, 0.042, z - 0.075], 0.051, 0.04, 0.006); };
      f.rod(3, [0.19, 0.86, -0.5], [0.19, 0.52, -0.5], 0.125, 0.068, 0.08).ell(4, [0.19, 0.49, -0.512], [0.068, 0.08, 0.07], 0.04).rod(4, [0.19, 0.47, -0.51], [0.19, 0.18, -0.5], 0.053, 0.044, 0.03).rod(4, [0.19, 0.17, -0.5], [0.19, 0.09, -0.53], 0.056, 0.062, 0.03);
      claw(4, -0.52);
      f.rod(7, [0.17, 0.97, 0.65], [0.2, 0.64, 0.57], 0.19, 0.11, 0.1).rod(7, [0.2, 0.64, 0.57], [0.19, 0.49, 0.75], 0.095, 0.06, 0.06).ell(8, [0.19, 0.475, 0.78], [0.056, 0.08, 0.06], 0.04).rod(8, [0.19, 0.46, 0.77], [0.19, 0.18, 0.735], 0.053, 0.045, 0.03).rod(8, [0.19, 0.17, 0.735], [0.19, 0.09, 0.705], 0.056, 0.062, 0.03);
      claw(8, 0.715);
    },
    paint([x, y, z], N) {
      const ax = Math.abs(x);
      let c = mixTo(COAT, LIGHT, 0.7 * smooth(N[1], 0.6, 0.98) * smooth(y, 1.1, 1.3));
      c = mixTo(c, DARK, 0.45 * smooth(-z, 0.35, 0.8) * (1 - smooth(y, 0.95, 1.3)) + 0.3 * gauss(z - 0.7, 0.2) * (1 - smooth(y, 0.7, 1.1)));
      c = mixTo(c, LIGHT, 0.8 * smooth(-N[1], 0.4, 0.9) * smooth(y, 0.55, 0.7));
      c = mixTo(c, DARK, 0.6 * (1 - smooth(y, 0.3, 0.6)));
      c = mixTo(c, PINK, smooth(0.62 - Math.hypot(ax * 1.1, (y - 0.62) * 1.2, z - 0.5) * 2.6, 0, 0.12) * (1 - smooth(y, 0.7, 0.76)));
      if (z > 0.88 && y < 0.82) c = mixTo(c, DARK, smooth(-y, -0.82, -0.72));
      if (y < 0.095) return HOOF;
      if (z < -1.1 && y > 0.95) {
        c = mixTo(c, DARK, 0.4 * smooth(-z, 1.25, 1.45));
        c = mixTo(c, LIGHT, 0.7 * gauss(ax - 0.1, 0.05) * gauss(y - 1.37, 0.06) * gauss(z + 1.34, 0.08));
        // weisser Ring ums Maul, dunkler Nasenspiegel
        c = mixTo(c, PALE, smooth(-z, 1.52, 1.56));
        c = mixTo(c, [0.23, 0.19, 0.2], smooth(-z, 1.618, 1.635) * smooth(y, 1.085, 1.105));
        c = mixTo(c, [0.06, 0.04, 0.05], gauss(ax - 0.054, 0.016) * gauss(y - 1.15, 0.013) * smooth(-z, 1.63, 1.65));
        c = mixTo(c, [0.35, 0.26, 0.24], 0.8 * gauss(y - (1.07 + (z + 1.66) * -0.2), 0.009) * smooth(-z, 1.5, 1.54));
      }
      return c;
    },
    hair([x, y, z], N, rnd) {
      if (y < 0.55 || z < -1.2 || (y < 0.76 && z > 0.3 && z < 0.7 && Math.abs(x) < 0.19)) return null;
      const len = 0.05 + 0.02 * smooth(-z, 0.5, 0.9);
      return { dir: [(rnd() - 0.5) * 0.3, -0.75 + (rnd() - 0.5) * 0.3, 0.6], len, wide: len * 0.36, lift: 0.04 + 0.03 * Math.max(0, -N[1]) };
    },
    extra(k) {
      const { rnd } = k, LEATHER: V3 = [0.36, 0.21, 0.13], BELL: V3 = [0.86, 0.66, 0.28];
      for (let i = 0; i < Math.round(60 * k.fine); i++) { const a = rnd() * 6.28; k.lock([Math.cos(a) * 0.016, 0.74 - rnd() * 0.09, 0.98 + Math.sin(a) * 0.016], [Math.cos(a), 0, Math.sin(a)], { dir: [0, -1, 0], len: 0.17, wide: 0.03 / k.fine, lift: 0.12 }, mixTo(DARK, COAT, rnd() * 0.35), 0.9, Kit.on(B.schwanz)); }
      for (let i = 0; i < Math.round(70 * k.fine); i++) { const x = (rnd() - 0.5) * 0.14; k.lock([x, 1.525 - x * x * 3, -1.2 - rnd() * 0.05], [x * 4, 0.8, -0.5], { dir: [x * 7, -0.35, -0.8], len: 0.09 + rnd() * 0.04, wide: 0.03, lift: 0.3 }, mixTo(LIGHT, COAT, rnd()), 0.95, Kit.on(2)); }
      for (const s of [1, -1])
        k.solid(2, (g) => {
          const w = (t: number) => 0.03 * (1 - t) ** 0.6 + 0.003;
          g.strand([[0.075, 1.48, -1.185], [0.16, 1.515, -1.19], [0.235, 1.565, -1.225], [0.25, 1.65, -1.27]].map(([x, y, z]) => [x * s, y, z] as P3), w, w, (_, t) => mixTo([0.88, 0.82, 0.7], [0.22, 0.17, 0.15], smooth(t, 0.55, 0.9)), null, k.segs(18), k.segs(10));
        });
      k.ears(2, [0.12, 1.39, -1.18], [0.35, 1.33, -1.1], 0.07, [0.1, 0.15, -1], COAT, [0.86, 0.76, 0.64], DARK);
      k.eyes(2, [0.115, 1.36, -1.335], [0.65, 0.1, -0.3], 0.036, { iris: [0.26, 0.16, 0.1], deep: [0.11, 0.07, 0.05], slit: [0.7, 0.5], lid: DARK });
      // Riemen liegt rundum am Hals an, vorn hängt die Glocke
      const C: P3 = [0, 1.17, -0.98], T = V([0, 0.3, -0.95]).normalize(), S = V([1, 0, 0]), U = new THREE.Vector3().crossVectors(S, T), dirs = (a: number) => S.clone().multiplyScalar(Math.sin(a)).addScaledVector(U, Math.cos(a));
      const reach = (a: number) => { const d = dirs(a); let r = 0.05; for (let i = 0; i < 40; i++) r += Math.max(0.0005, -k.flesh.at(C[0] + d.x * r, C[1] + d.y * r, C[2] + d.z * r) * 0.8); return r; };
      const ring = Array.from({ length: 33 }, (_, i) => reach((i / 32) * 6.2832));
      const low = V(C).addScaledVector(dirs(U.y > 0 ? Math.PI : 0), ring[U.y > 0 ? 16 : 0]);
      k.solid(1, (g) => {
        g.face((u, v) => {
          const i = u * 32, a = Math.floor(i) % 32, r = ring[a] + (ring[a + 1] - ring[a]) * (i % 1), d = dirs(u * 6.2832), b = v * 6.2832;
          return V(C).addScaledVector(d, r + 0.012 + 0.009 * Math.cos(b)).addScaledVector(T, 0.03 * Math.sin(b)).toArray() as P3;
        }, (u) => { const i = Math.round(u * 32) % 32; return V(C).addScaledVector(dirs(u * 6.2832), ring[i] + 0.012).toArray() as P3; }, k.segs(40), k.segs(8), LEATHER);
      });
      const [, y, z] = low.toArray();
      k.solid(B.glocke, (g) => {
        g.loft([[y + 0.005, 0.055, 0.045, 0, z], [y - 0.02, 0.075, 0.06, 0, z], [y - 0.12, 0.09, 0.075, 0, z], [y - 0.19, 0.115, 0.095, 0, z], [y - 0.2, 0.12, 0.1, 0, z]], (_, v) => (v > 0.74 && v < 0.86 ? [0.62, 0.44, 0.17] : BELL), k.segs(22));
        g.pebble([0, y - 0.205, z], [0.026, 0.03, 0.026], [0.3, 0.24, 0.2], 1, k.segs(10));
      });
    },
  };
}

export const breed = (kind: Beast, male: boolean) => (kind === 'kuh' ? cow() : kind === 'murmeltier' ? marmot() : hoofed(kind === 'gaemse', male));
/** Bei Murmeltier und Kuh gibt es nur eine Gestalt */
export const breedKey = (kind: Beast, male: boolean) => (kind === 'kuh' || kind === 'murmeltier' ? kind : `${kind}${male ? '-m' : '-w'}`);
