import type { Labels } from './labels';
import { HOUSE, type Place, type World } from './world';

const SCALE = 20, SHARP = 1.6;
export interface Mark { x: number; z: number; r: number; text: string }

/** Gemalte Karte des Gebiets, Norden ist oben. */
export class Chart {
  private ground?: HTMLCanvasElement;
  constructor(private readonly world: World, private readonly labels: Labels, private readonly canvas: HTMLCanvasElement) {}

  /** Das ganze Gebiet, wird nur einmal gemalt */
  get base() {
    const { near } = this.world, { x0, z0 } = near.meta;
    return (this.ground ??= this.tile(x0, z0, Math.floor((near.x1 - x0) / SCALE), Math.floor((near.z1 - z0) / SCALE), SCALE));
  }

  /** Malt ein Stück Gelände von oben; `scale`: Meter je Bildpunkt, `simple`: helle, einfache Farben fürs Radar */
  tile(x0: number, z0: number, w: number, h: number, scale: number, simple = false) {
    const { near, mid, far } = this.world, D = 2 * scale;
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')!, img = g.createImageData(w, h), out = img.data;
    // Ganze Karte: direkt aus dem groben Raster, das ist viel schneller
    const whole = scale === mid.meta.step && x0 === mid.meta.x0 && z0 === mid.meta.z0, H = mid.heights, M = mid.mask, W = mid.meta.w;
    let r = 0, gr = 0, b = 0;
    const mix = (R: number, G: number, B: number, k: number) => {
      const t = k < 0 ? 0 : k > 1 ? 1 : k;
      r += (R - r) * t; gr += (G - gr) * t; b += (B - b) * t;
    };
    for (let j = 0, o = 0; j < h; j++)
      for (let i = 0; i < w; i++, o += 4) {
        const x = x0 + (i + 0.5) * scale, z = z0 + (j + 0.5) * scale;
        let y, dx, dz, wood, road, water;
        if (whole) {
          const k = j * W + i, m = k * 4;
          y = H[k];
          dx = i && i < w - 1 ? (H[k + 1] - H[k - 1]) / D : 0;
          dz = j && j < h - 1 ? (H[k + W] - H[k - W]) / D : 0;
          wood = M[m]; road = M[m + 2]; water = M[m + 3];
        } else {
          y = near.height(x, z);
          dx = (near.height(x + scale, z) - near.height(x - scale, z)) / D;
          dz = (near.height(x, z + scale) - near.height(x, z - scale)) / D;
          [wood, , road, water] = near.cover(x, z);
        }
        const steep = Math.sqrt(dx * dx + dz * dz), ice = y > 1900 ? far.cover(x, z)[2] / 255 : 0;
        let light = 1;
        if (water > 110) {
          if (simple) { r = 82; gr = 170; b = 178; } else { r = 84; gr = 164; b = 184; }
        } else if (simple) {
          r = 182; gr = 214; b = 128;
          mix(116, 165, 96, (steep - 0.12) * 1.8);
          mix(92, 148, 88, (wood / 255) * 0.75);
          mix(158, 164, 158, Math.max((steep - 0.95) * 2, (y - 2050) / 300));
          mix(236, 242, 244, ice);
          mix(246, 231, 190, (road / 255) * 0.85);
          light = Math.max(0.86, Math.min(1.1, 1 + (dx * 0.8 + dz * 0.45) * 0.16));
        } else {
          r = 146; gr = 186; b = 92;
          mix(190, 190, 108, (y - 900) / 1000);
          mix(168, 160, 144, Math.max((steep - 0.75) * 2, (y - 2150) / 350));
          mix(240, 244, 245, Math.max((y - 2600) / 200, ice));
          mix(74, 128, 70, (wood / 255) * 0.9);
          mix(240, 226, 178, (road / 255) * 0.9);
          light = Math.max(0.55, Math.min(1.28, 1 + (dx * 0.8 + dz * 0.45) * 0.5));
        }
        r *= light; gr *= light; b *= light;
        // ausserhalb des Spielgebiets verblasst die Karte
        if (whole) mix(205, 214, 204, -near.inside(x, z) / 400 < 0 ? 0 : Math.min(0.62, 0.35 - near.inside(x, z) / 900));
        out[o] = r; out[o + 1] = gr; out[o + 2] = b; out[o + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    g.fillStyle = '#b4553c';
    const B = this.world.houses;
    const size = Math.max(1.1, 11 / scale);
    // auf dem Radar im Flug stehen Häuschen für ganze Dörfer
    if (!simple || scale < 10) for (let i = 0; i < B.length; i += HOUSE) g.fillRect((B[i] - x0) / scale - (size - 1.1) / 2, (B[i + 1] - z0) / scale - (size - 1.1) / 2, size, size);
    return c;
  }

  /** `route`: geplanter Weg als gestrichelte Linie */
  draw(me: { x: number; z: number; yaw: number }, mark: Mark | null, route: { x: number; z: number }[] = [], names: string[] = []) {
    const { base } = this, { canvas, world } = this, { x0, z0 } = world.near.meta;
    canvas.width = base.width * SHARP;
    canvas.height = base.height * SHARP;
    const g = canvas.getContext('2d')!, k = SHARP / SCALE;
    g.imageSmoothingQuality = 'high';
    g.drawImage(base, 0, 0, canvas.width, canvas.height);
    const X = (x: number) => (x - x0) * k, Z = (z: number) => (z - z0) * k;
    const boxes: number[][] = [];
    const text = (s: string, x: number, y: number, font: string, fill: string, need = false) => {
      g.font = font;
      const w = g.measureText(s).width, size = parseInt(font.match(/(\d+)px/)![1]);
      const left = Math.max(6, Math.min(canvas.width - w - 6, x - w / 2)), box = [left - 4, y - size, left + w + 4, y + 7];
      if (!need && (box[1] < 0 || box[3] > canvas.height || boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]))) return false;
      boxes.push(box);
      g.lineJoin = 'round';
      g.lineWidth = 7;
      g.strokeStyle = 'rgba(18, 46, 56, 0.82)';
      g.strokeText(s, left, y);
      g.fillStyle = fill;
      g.fillText(s, left, y);
      return true;
    };
    const mx = X(me.x), my = Z(me.z);
    boxes.push([mx - 24, my - 24, mx + 24, my + 24]);
    if (mark) {
      const x = X(mark.x), y = Z(mark.z), r = Math.max(30, mark.r * k);
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = 'rgba(255, 201, 74, 0.35)';
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = '#ffc94a';
      g.stroke();
      boxes.push([x - r, y - r, x + r, y + r]);
      text(mark.text, x, y - r - 12 < 40 ? y + r + 36 : y - r - 12, "800 34px 'Alegreya Sans'", '#ffc94a', true);
    }
    if (route.length) {
      g.lineJoin = g.lineCap = 'round';
      for (const [wide, color, dash] of [[13, 'rgba(18, 46, 56, 0.82)', []], [7, '#ffc94a', [16, 14]]] as [number, string, number[]][]) {
        g.beginPath();
        for (const p of route) g.lineTo(X(p.x), Z(p.z));
        g.lineWidth = wide;
        g.strokeStyle = color;
        g.setLineDash(dash);
        g.stroke();
      }
      g.setLineDash([]);
      const p = route[Math.floor(route.length / 2)];
      text('Geplante Route', X(p.x), Z(p.z) - 26, "800 34px 'Alegreya Sans'", '#ffc94a', true);
    }
    // Orte zuerst, dann Seen, Gipfel, Alpen und Täler; was keinen Platz hat, bleibt weg
    const RANK = { ort: 0, see: 1, peak: 2, alp: 3, pass: 4, tal: 5 };
    const rank = (p: Place) => (p.k === 'pass' && p.see > 5000 ? 0.5 : RANK[p.k]);
    const tags = this.labels.tags.filter(({ place: p }) => p.find && (p.k === 'peak' || !this.labels.hides(p)) && world.near.contains(p.x, p.z, 100)).sort((a, b) => +names.includes(b.place.n) - +names.includes(a.place.n) || rank(a.place) - rank(b.place) || b.place.y - a.place.y);
    for (const { place: p, found } of tags) {
      const x = X(p.x), y = Z(p.z), gold = found ? '#ffc94a' : '#fffdf2';
      if (p.k === 'peak') {
        if (!this.labels.hides(p) && !text(`${p.n} ${p.y}`, x, y - 13, "500 25px 'Alegreya Sans'", gold)) continue;
        if (this.labels.hides(p)) { g.fillStyle = '#fffdf2'; g.strokeStyle = 'rgba(18, 46, 56, 0.82)'; }
        g.beginPath();
        g.moveTo(x, y - 10); g.lineTo(x + 9, y + 6); g.lineTo(x - 9, y + 6); g.closePath();
        g.lineWidth = 4;
        g.stroke();
        g.fill();
      } else if (p.k === 'alp') text(p.n, x, y + 8, "700 25px 'Alegreya Sans'", gold);
      else if (p.k === 'ort') text(p.n, x, y + 8, "800 31px 'Alegreya Sans'", gold);
      else text(p.n, x, y + 8, "italic 600 29px 'Alegreya'", gold);
    }
    g.save();
    g.translate(mx, my);
    g.rotate(me.yaw);
    g.beginPath();
    g.moveTo(0, -25); g.lineTo(17, 19); g.lineTo(0, 9); g.lineTo(-17, 19); g.closePath();
    g.lineWidth = 7;
    g.strokeStyle = '#fffdf2';
    g.stroke();
    g.fillStyle = '#d8412f';
    g.fill();
    g.restore();
    // Ausschnitt so, dass auch das Ziel zu sehen ist
    const to = mark ?? route[Math.floor(route.length / 2)];
    return [(to ? (mx + X(to.x)) / 2 : mx) / canvas.width, (to ? (my + Z(to.z)) / 2 : my) / canvas.height];
  }
}
