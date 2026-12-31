import type { Chart } from './map';
import type { World } from './world';

/** Ziel auf dem Radar: r = 0 ist ein genauer Punkt, sonst ein Suchkreis in Metern */
export interface Zone { x: number; z: number; r: number }

/** Sichtweite in Metern: im Flug und zu Fuss */
const AIR = 1500, FOOT = 320;
const GOLD = '#ffd23f', CREAM = '#f6e7be', BLUE = '#23405c', ROOF = '#c9493a';

/** Kleine runde Karte in der Ecke; oben ist immer die Blickrichtung. */
export class Radar {
  on = true;
  private range = AIR;
  private near?: { canvas: HTMLCanvasElement; x: number; z: number };
  private readonly g: CanvasRenderingContext2D;
  private skip = false;
  private readonly base: HTMLCanvasElement;
  private clock = 0;

  constructor(private readonly world: World, private readonly chart: Chart, private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
    const { near } = world, { x0, z0 } = near.meta;
    this.base = chart.tile(x0, z0, Math.floor((near.x1 - x0) / 20), Math.floor((near.z1 - z0) / 20), 20, true);
  }

  /** `view` Blickrichtung, `body` Richtung der Figur oder des Adlers */
  draw(dt: number, me: { x: number; z: number; view: number; body: number }, foot: boolean, zone: Zone | null) {
    this.clock += dt;
    const want = foot ? FOOT : AIR;
    this.range += (want - this.range) * (1 - Math.exp(-dt * 3));
    // jedes zweite Bild genügt
    if ((this.skip = !this.skip)) return;
    const { canvas, g, world } = this, size = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio));
    if (!size) return;
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const u = size / 200, R = 85 * u, k = R / this.range, c = Math.cos(me.view), s = Math.sin(me.view);
    /** Ort in der Welt zu Bildpunkten, von der Mitte aus */
    const at = (x: number, z: number): [number, number] => [((x - me.x) * c + (z - me.z) * s) * k, ((z - me.z) * c - (x - me.x) * s) * k];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    g.save();
    g.beginPath();
    g.arc(0, 0, R, 0, 7);
    g.fillStyle = '#8fb3ae';
    g.fill();
    g.clip();
    g.save();
    g.rotate(-me.view);
    g.scale(k, k);
    g.translate(-me.x, -me.z);
    g.imageSmoothingQuality = 'medium';
    const { x0, z0 } = world.near.meta, { base } = this;
    g.drawImage(base, x0, z0, base.width * 20, base.height * 20);
    if (this.range < 700) {
      // zu Fuss ein feineres Stück rund um die Figur
      if (!this.near || Math.hypot(this.near.x - me.x, this.near.z - me.z) > 160) this.near = { canvas: this.chart.tile(me.x - 500, me.z - 500, 200, 200, 5, true), x: me.x, z: me.z };
      g.drawImage(this.near.canvas, this.near.x - 500, this.near.z - 500, 1000, 1000);
    }
    g.restore();

    // Gipfel als kleine Dreiecke mit heller Spitze
    for (const p of world.places) {
      if (p.k !== 'peak') continue;
      const [x, y] = at(p.x, p.z), a = 9 * u;
      if (Math.hypot(x, y) > R) continue;
      this.shape([[x, y - a], [x + a, y + a * 0.7], [x - a, y + a * 0.7]], '#8d979c', BLUE, 1.6);
      this.shape([[x, y - a], [x + a * 0.42, y - a * 0.28], [x, y - a * 0.05], [x - a * 0.42, y - a * 0.28]], '#fbfaf4', '', 0);
    }

    let edge: number | null = null;
    if (zone) {
      const [x, y] = at(zone.x, zone.z), d = Math.hypot(x, y), r = zone.r && Math.max(zone.r * k, 20 * u);
      if (d - r > R - 14 * u) edge = Math.atan2(x, -y);
      else if (zone.r) {
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fillStyle = 'rgba(255, 210, 63, 0.45)';
        g.fill();
        g.setLineDash([7 * u, 5 * u]);
        g.lineWidth = 3 * u;
        g.strokeStyle = BLUE;
        g.stroke();
        g.setLineDash([]);
      } else {
        // Punkt mit Ring
        for (const [rad, line, c] of [[11 + Math.sin(this.clock * 4) * 1.5, 5.5, BLUE], [11 + Math.sin(this.clock * 4) * 1.5, 2.6, GOLD]] as [number, number, string][]) {
          g.beginPath();
          g.arc(x, y, rad * u, 0, 7);
          g.lineWidth = line * u;
          g.strokeStyle = c;
          g.stroke();
        }
        g.beginPath();
        g.arc(x, y, 5.5 * u, 0, 7);
        g.fillStyle = GOLD;
        g.fill();
        g.lineWidth = 1.5 * u;
        g.strokeStyle = BLUE;
        g.stroke();
      }
    }
    // Dörfer
    const boxes: number[][] = [[-12 * u, -14 * u, 12 * u, 13 * u]];
    g.textAlign = 'center';
    for (const p of world.places) {
      if (p.k !== 'ort') continue;
      const [x, y] = at(p.x, p.z);
      if (Math.hypot(x, y) > R * 0.86) continue;
      const w = this.text(p.n, x, y + 13 * u, 800, 14, CREAM, boxes, R), a = 6.5 * u;
      if (w) boxes.push(w);
      if (foot) continue;
      this.shape([[x - a, y + a * 0.7], [x - a, y - a * 0.2], [x, y - a], [x + a, y - a * 0.2], [x + a, y + a * 0.7]], ROOF, CREAM, 1.8);
    }
    g.restore();

    // Rand, Norden und Zeichen für ein fernes Ziel
    g.beginPath();
    g.arc(0, 0, R, 0, 7);
    g.lineWidth = 11 * u;
    g.strokeStyle = BLUE;
    g.stroke();
    g.lineWidth = 6.5 * u;
    g.strokeStyle = CREAM;
    g.stroke();
    const nx = -Math.sin(me.view) * R, ny = -Math.cos(me.view) * R;
    g.beginPath();
    g.arc(nx * 0.985, ny * 0.985, 10 * u, 0, 7);
    g.fillStyle = BLUE;
    g.fill();
    g.lineWidth = 1.5 * u;
    g.strokeStyle = CREAM;
    g.stroke();
    g.fillStyle = CREAM;
    g.font = `800 ${15 * u}px 'Alegreya Sans'`;
    g.textAlign = 'center';
    g.fillText('N', nx * 0.985, ny * 0.985 + 5 * u);
    if (edge !== null) {
      g.save();
      g.rotate(edge);
      const p = Math.sin(this.clock * 4) * 1.5 * u;
      this.shape([[0, -R - 8 * u + p], [13 * u, -R + 13 * u + p], [-13 * u, -R + 13 * u + p]], GOLD);
      g.restore();
    }
    g.save();
    g.rotate(me.body - me.view);
    this.shape([[0, -12 * u], [8.5 * u, 9 * u], [0, 4.5 * u], [-8.5 * u, 9 * u]], '#ffffff', BLUE);
    g.restore();
  }

  private shape(points: number[][], fill: string, line = BLUE, wide = 4.4) {
    const { g } = this;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = (wide * this.canvas.width) / 200;
    g.strokeStyle = line;
    if (wide) g.stroke();
    g.fillStyle = fill;
    g.fill();
  }

  private text(s: string, x: number, y: number, weight: number, px: number, fill: string, boxes: number[][], R: number) {
    const { g } = this, h = (px * this.canvas.width) / 200;
    g.font = `${weight} ${h}px 'Alegreya Sans'`;
    const w = g.measureText(s).width / 2, b = [x - w - 2, y - h * 0.7, x + w + 2, y + h * 0.5];
    // ganz im Kreis und ohne Überlappung
    if ([b[0], b[2]].some((i) => [b[1], b[3]].some((j) => Math.hypot(i, j) > R)) || boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return null;
    g.lineJoin = 'round';
    g.lineWidth = h * 0.28;
    g.strokeStyle = BLUE;
    g.strokeText(s, x, y + h * 0.3);
    g.fillStyle = fill;
    g.fillText(s, x, y + h * 0.3);
    return b;
  }
}
