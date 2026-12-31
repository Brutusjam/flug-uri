// Liest eine feine Kachel, berechnet Normalen und Horizont. Ohne Datei entsteht sie aus dem 20-m-Raster.
import type { GridMeta } from './terrain.worker';

export interface TileInit { meta: GridMeta; heights: Float32Array; shade: Uint8Array; mask: Uint8Array | Uint8ClampedArray; sides: [number, number][]; cells: number; pad: number; step: number }
export interface TileJob { key: number; i: number; j: number; url: string | null }
/** `heights` mit Rand ringsum, `shade` und `mask` ohne */
export interface TileData { heights: Float32Array<ArrayBuffer>; shade: Uint8Array<ArrayBuffer>; mask: Uint8Array<ArrayBuffer> }
export interface TileResult extends TileData { key: number; error?: string }

let base: TileInit;
const post = (r: TileResult) => (self as unknown as Worker).postMessage(r, [r.heights.buffer, r.shade.buffer, r.mask.buffer]);

/** Höhe im groben Raster, Ort in feinen Zellen ab der Ecke des Rahmens */
function rough(u: number, v: number) {
  const { meta: { w, h, step }, heights: H } = base, k = base.step / step;
  const x = Math.max(0, Math.min(w - 1.001, (u + 0.5) * k - 0.5)), y = Math.max(0, Math.min(h - 1.001, (v + 0.5) * k - 0.5));
  const i = x | 0, j = y | 0, a = x - i, b = y - j, c = j * w + i;
  return (H[c] * (1 - a) + H[c + 1] * a) * (1 - b) + (H[c + w] * (1 - a) + H[c + w + 1] * a) * b;
}

/** Vier Werte aus einem groben Bild, weich gemischt */
function blend(src: Uint8Array | Uint8ClampedArray, i0: number, j0: number, out: Uint8Array) {
  const { meta: { w, h, step }, cells } = base, k = base.step / step;
  for (let j = 0, o = 0; j < cells; j++)
    for (let i = 0; i < cells; i++, o += 4) {
      const x = Math.max(0, Math.min(w - 1.001, (i0 + i + 0.5) * k - 0.5)), y = Math.max(0, Math.min(h - 1.001, (j0 + j + 0.5) * k - 0.5));
      const a = x | 0, b = y | 0, fx = x - a, fy = y - b, c = (b * w + a) * 4, d = c + w * 4;
      for (let q = 0; q < 4; q++) out[o + q] = (src[c + q] * (1 - fx) + src[c + 4 + q] * fx) * (1 - fy) + (src[d + q] * (1 - fx) + src[d + 4 + q] * fx) * fy;
    }
}

function light(H: Float32Array, i0: number, j0: number, shade: Uint8Array) {
  const { cells, pad, step, sides } = base, W = cells + 2 * pad;
  // Horizont nach Westen und Osten auf halber Auflösung; ausserhalb der Kachel zählt das grobe Raster
  const sw = cells / 2 + 1;
  const S = sides.map(([dx, dz]) => {
    const out = new Uint8Array(sw * sw);
    for (let j = 0; j < sw; j++)
      for (let i = 0; i < sw; i++) {
        const y = H[(j * 2 + pad) * W + i * 2 + pad] + 4;
        let m = 0;
        for (let d = 2.5; d * step < 9000; d = d * 1.16 + 0.6) {
          if (y + m * d * step > 3700) break;
          const x = i * 2 + dx * d, z = j * 2 + dz * d, a = Math.round(x) + pad, b = Math.round(z) + pad;
          const g = a >= 0 && b >= 0 && a < W && b < W ? H[b * W + a] : rough(i0 + x, j0 + z);
          const c = (g - y) / (d * step);
          if (c > m) m = c;
        }
        out[j * sw + i] = Math.round((Math.atan(m) / (Math.PI / 2)) * 255);
      }
    return out;
  });
  for (let j = 0, k = 0; j < cells; j++)
    for (let i = 0; i < cells; i++, k += 4) {
      const c = (j + pad) * W + i + pad;
      const gx = (0.4 * (H[c + 1] - H[c - 1])) / (2 * step) + (0.6 * (H[c + 4] - H[c - 4])) / (8 * step);
      const gz = (0.4 * (H[c + W] - H[c - W])) / (2 * step) + (0.6 * (H[c + 4 * W] - H[c - 4 * W])) / (8 * step);
      const l = 1 / Math.hypot(gx, 1, gz);
      shade[k] = (-gx * l * 0.5 + 0.5) * 255;
      shade[k + 1] = (-gz * l * 0.5 + 0.5) * 255;
      const a = i >> 1, b = j >> 1, fu = (i & 1) / 2, fv = (j & 1) / 2, s = b * sw + a;
      for (let q = 0; q < 2; q++) { const T = S[q]; shade[k + 2 + q] = (T[s] * (1 - fu) + T[s + 1] * fu) * (1 - fv) + (T[s + sw] * (1 - fu) + T[s + sw + 1] * fu) * fv; }
    }
}

async function read({ key, i, j, url }: TileJob): Promise<TileResult> {
  const { cells, pad } = base, W = cells + 2 * pad, n = W * W, m = cells * cells, i0 = i * cells, j0 = j * cells;
  const heights = new Float32Array(n), shade = new Uint8Array(m * 4), mask = new Uint8Array(m * 4);
  if (!url) {
    for (let b = 0, k = 0; b < W; b++) for (let a = 0; a < W; a++, k++) heights[k] = rough(i0 + a - pad, j0 + b - pad);
    blend(base.shade, i0, j0, shade);
    blend(base.mask, i0, j0, mask);
    return { key, heights, shade, mask };
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = new Uint8Array(await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const q = new Uint16Array(n);
  for (let b = 0, k = 0; b < W; b++)
    for (let a = 0; a < W; a++, k++) {
      const zz = raw[k] | (raw[k + n] << 8), d = (zz >>> 1) ^ -(zz & 1);
      q[k] = (a ? q[k - 1] : 0) + (b ? q[k - W] : 0) - (a && b ? q[k - W - 1] : 0) + d;
      heights[k] = q[k] * 0.1;
    }
  for (let c = 0; c < 4; c++) for (let k = 0, o = 2 * n + c * m; k < m; k++) mask[k * 4 + c] = raw[o + k];
  light(heights, i0, j0, shade);
  return { key, heights, shade, mask };
}

self.onmessage = async (ev: MessageEvent<TileInit | TileJob>) => {
  if ('meta' in ev.data) return void (base = ev.data);
  const job = ev.data;
  try {
    post(await read(job));
  } catch (err) {
    console.warn(err);
    // ohne Netz bleibt die Landschaft grob, aber vollständig
    post({ ...(await read({ ...job, url: null })), error: String(err) });
  }
};
