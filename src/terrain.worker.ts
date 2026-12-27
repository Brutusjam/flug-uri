// Entpackt ein Höhenraster und berechnet daraus Normalen und Geländeschatten.
export interface GridMeta { w: number; h: number; quantum: number; step: number; x0: number; z0: number }
export interface GridJob { meta: GridMeta; url: string; sun: [number, number, number] }
export interface GridResult { heights: Float32Array<ArrayBuffer>; shade: Uint8Array<ArrayBuffer> }

self.onmessage = async (ev: MessageEvent<GridJob>) => {
  const { meta, url, sun } = ev.data;
  const { w, h, step, quantum } = meta;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = new Uint8Array(await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = w * h;
  const q = new Uint16Array(n);
  for (let j = 0, k = 0; j < h; j++)
    for (let i = 0; i < w; i++, k++) {
      const zz = raw[k] | (raw[k + n] << 8);
      const d = (zz >>> 1) ^ -(zz & 1);
      const a = i ? q[k - 1] : 0;
      const b = j ? q[k - w] : 0;
      const c = i && j ? q[k - w - 1] : 0;
      q[k] = a + b - c + d;
    }
  const H = new Float32Array(n);
  for (let k = 0; k < n; k++) H[k] = q[k] * quantum;

  // Schatten: Strahl zur Sonne über das Raster, auf halber Auflösung
  const sl = Math.hypot(sun[0], sun[2]);
  const dx = sun[0] / sl;
  const dz = sun[2] / sl;
  const rise = sun[1] / sl;
  const sw = w >> 1;
  const sh = h >> 1;
  const S = new Uint8Array(sw * sh);
  for (let j = 0; j < sh; j++)
    for (let i = 0; i < sw; i++) {
      const y = H[j * 2 * w + i * 2] + 4;
      let m = 1;
      for (let d = 2.5; d * step < 9000; d = d * 1.16 + 0.6) {
        const x = Math.round(i * 2 + dx * d);
        const z = Math.round(j * 2 + dz * d);
        const top = y + rise * d * step;
        if (x < 0 || z < 0 || x >= w || z >= h || top > 3700) break;
        const c = (top - H[z * w + x]) / (d * step);
        if (c < m) m = c;
        if (m < -0.03) break;
      }
      S[j * sw + i] = Math.max(0, Math.min(1, (m + 0.02) / 0.06)) * 255;
    }

  const shade = new Uint8Array(n * 4);
  for (let j = 0, k = 0; j < h; j++)
    for (let i = 0; i < w; i++, k++) {
      const at = (a: number, b: number) => H[Math.max(0, Math.min(h - 1, j + b)) * w + Math.max(0, Math.min(w - 1, i + a))];
      const gx = (0.55 * (at(1, 0) - at(-1, 0))) / (2 * step) + (0.45 * (at(3, 0) - at(-3, 0))) / (6 * step);
      const gz = (0.55 * (at(0, 1) - at(0, -1))) / (2 * step) + (0.45 * (at(0, 3) - at(0, -3))) / (6 * step);
      const l = 1 / Math.hypot(gx, 1, gz);
      shade[k * 4] = (-gx * l * 0.5 + 0.5) * 255;
      shade[k * 4 + 1] = (-gz * l * 0.5 + 0.5) * 255;
      // Schatten bilinear aus halber Auflösung
      const u = Math.min(sw - 1.001, i / 2);
      const v = Math.min(sh - 1.001, j / 2);
      const a = u | 0;
      const b = v | 0;
      const fu = u - a;
      const fv = v - b;
      const s = b * sw + a;
      shade[k * 4 + 2] = (S[s] * (1 - fu) + S[s + 1] * fu) * (1 - fv) + (S[s + sw] * (1 - fu) + S[s + sw + 1] * fu) * fv;
      shade[k * 4 + 3] = 255;
    }
  const out: GridResult = { heights: H, shade };
  (self as unknown as Worker).postMessage(out, [H.buffer, shade.buffer]);
};
