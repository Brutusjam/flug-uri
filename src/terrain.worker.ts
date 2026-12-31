// Entpackt ein Höhenraster und berechnet daraus Normalen und den Horizont für die Schatten.
export interface GridMeta { w: number; h: number; quantum: number; step: number; x0: number; z0: number }
export interface GridJob { meta: GridMeta; url: string; sides: [number, number][] }
export interface GridResult { heights: Float32Array<ArrayBuffer>; shade: Uint8Array<ArrayBuffer> }

self.onmessage = async (ev: MessageEvent<GridJob>) => {
  const { meta, url, sides } = ev.data;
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

  // Horizont nach Westen und Osten auf halber Auflösung: daraus ergibt sich der Schatten für jeden Sonnenstand
  const sw = w >> 1;
  const sh = h >> 1;
  const S = sides.map(([dx, dz]) => {
    const out = new Uint8Array(sw * sh);
    for (let j = 0; j < sh; j++)
      for (let i = 0; i < sw; i++) {
        const y = H[j * 2 * w + i * 2] + 4;
        let m = 0;
        for (let d = 2.5; d * step < 9000; d = d * 1.16 + 0.6) {
          const x = Math.round(i * 2 + dx * d);
          const z = Math.round(j * 2 + dz * d);
          if (x < 0 || z < 0 || x >= w || z >= h || y + m * d * step > 3700) break;
          const c = (H[z * w + x] - y) / (d * step);
          if (c > m) m = c;
        }
        out[j * sw + i] = Math.round((Math.atan(m) / (Math.PI / 2)) * 255);
      }
    return out;
  });

  const shade = new Uint8Array(n * 4);
  for (let j = 0, k = 0; j < h; j++)
    for (let i = 0; i < w; i++, k++) {
      const at = (a: number, b: number) => H[Math.max(0, Math.min(h - 1, j + b)) * w + Math.max(0, Math.min(w - 1, i + a))];
      const gx = (0.4 * (at(1, 0) - at(-1, 0))) / (2 * step) + (0.6 * (at(4, 0) - at(-4, 0))) / (8 * step);
      const gz = (0.4 * (at(0, 1) - at(0, -1))) / (2 * step) + (0.6 * (at(0, 4) - at(0, -4))) / (8 * step);
      const l = 1 / Math.hypot(gx, 1, gz);
      shade[k * 4] = (-gx * l * 0.5 + 0.5) * 255;
      shade[k * 4 + 1] = (-gz * l * 0.5 + 0.5) * 255;
      // Horizont bilinear aus halber Auflösung
      const u = Math.min(sw - 1.001, i / 2);
      const v = Math.min(sh - 1.001, j / 2);
      const a = u | 0;
      const b = v | 0;
      const fu = u - a;
      const fv = v - b;
      const s = b * sw + a;
      S.forEach((q, c) => (shade[k * 4 + 2 + c] = (q[s] * (1 - fu) + q[s + 1] * fu) * (1 - fv) + (q[s + sw] * (1 - fu) + q[s + sw + 1] * fu) * fv));
    }
  const out: GridResult = { heights: H, shade };
  (self as unknown as Worker).postMessage(out, [H.buffer, shade.buffer]);
};
