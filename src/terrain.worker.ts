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
  const [west, east] = S;
  for (let j = 0, k = 0; j < h; j++) {
    const n1 = Math.max(0, j - 1) * w, s1 = Math.min(h - 1, j + 1) * w, n4 = Math.max(0, j - 4) * w, s4 = Math.min(h - 1, j + 4) * w;
    // Horizont bilinear aus halber Auflösung
    const v = Math.min(sh - 1.001, j / 2), b = v | 0, fv = v - b;
    for (let i = 0; i < w; i++, k++) {
      const row = k - i;
      const gx = (0.4 * (H[row + Math.min(w - 1, i + 1)] - H[row + Math.max(0, i - 1)])) / (2 * step) + (0.6 * (H[row + Math.min(w - 1, i + 4)] - H[row + Math.max(0, i - 4)])) / (8 * step);
      const gz = (0.4 * (H[s1 + i] - H[n1 + i])) / (2 * step) + (0.6 * (H[s4 + i] - H[n4 + i])) / (8 * step);
      const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
      shade[k * 4] = (-gx * l * 0.5 + 0.5) * 255;
      shade[k * 4 + 1] = (-gz * l * 0.5 + 0.5) * 255;
      const u = Math.min(sw - 1.001, i / 2), a = u | 0, fu = u - a, s = b * sw + a;
      const p = (1 - fu) * (1 - fv), q = fu * (1 - fv), r = (1 - fu) * fv, t = fu * fv;
      shade[k * 4 + 2] = west[s] * p + west[s + 1] * q + west[s + sw] * r + west[s + sw + 1] * t;
      shade[k * 4 + 3] = east[s] * p + east[s + 1] * q + east[s + sw] * r + east[s + sw + 1] * t;
    }
  }
  const out: GridResult = { heights: H, shade };
  (self as unknown as Worker).postMessage(out, [H.buffer, shade.buffer]);
};
