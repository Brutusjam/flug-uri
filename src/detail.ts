import * as THREE from 'three';
import { shared } from './shaders';
import { SQUARE, type World } from './world';

const PX = 1024;
const HALF = 205; // Meter
const BIN = 160;
/** Breite in Metern und Farbe je Art: Autobahn, Hauptstrasse, Nebenstrasse, Feldweg, Wanderweg, Bahn, Bach */
const STYLE: [number, string][] = [[12, '#f00'], [7.5, '#f00'], [4.6, '#f00'], [3, '#0f0'], [1.5, '#0f0'], [3.4, '#770'], [2.2, '#00f']];

/** Scharfe Karte von Wegen und Bächen rund um die Figur, folgt ihr in Sprüngen. */
export class DetailMap {
  private readonly canvas = new OffscreenCanvas(PX, PX);
  private readonly g = this.canvas.getContext('2d')!;
  private readonly tex: THREE.CanvasTexture<OffscreenCanvas>;
  private readonly bins = new Map<string, number[]>();
  private readonly lines: { kind: number; p: Float32Array }[] = [];

  constructor(world: World) {
    const W = world.ways;
    for (let i = 0; i < W.length; ) {
      const kind = W[i], n = W[i + 1];
      const p = new Float32Array(n * 2);
      let x = W[i + 2], z = W[i + 3];
      i += 4;
      const cells = new Set<string>();
      for (let k = 0; k < n; k++) {
        if (k) { x += W[i++]; z += W[i++]; }
        p[k * 2] = x / 10;
        p[k * 2 + 1] = z / 10;
        // auch lange gerade Stücke in alle berührten Felder eintragen
        const px = k ? p[k * 2 - 2] : p[0], pz = k ? p[k * 2 - 1] : p[1];
        const steps = Math.ceil(Math.hypot(p[k * 2] - px, p[k * 2 + 1] - pz) / 60) || 1;
        for (let s = 0; s <= steps; s++) cells.add(`${Math.floor((px + ((p[k * 2] - px) * s) / steps) / BIN)},${Math.floor((pz + ((p[k * 2 + 1] - pz) * s) / steps) / BIN)}`);
      }
      const id = this.lines.push({ kind, p }) - 1;
      for (const c of cells) {
        const b = this.bins.get(c);
        if (b) b.push(id);
        else this.bins.set(c, [id]);
      }
    }
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.flipY = false;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.anisotropy = 8;
    shared.tDetail.value = this.tex;
  }

  update(x: number, z: number, active: boolean) {
    const u = shared.uDetail.value;
    if (!active) return void (u.w = 0);
    if (u.w && Math.hypot(x - u.x, z - u.y) < 45) return;
    const cx = Math.round(x), cz = Math.round(z);
    const { g } = this;
    const k = PX / (2 * HALF);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, PX, PX);
    g.setTransform(k, 0, 0, k, (HALF - cx) * k, (HALF - cz) * k);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = g.lineJoin = 'round';
    const ids = new Set<number>();
    for (let i = Math.floor((cx - HALF) / BIN); i <= Math.floor((cx + HALF) / BIN); i++)
      for (let j = Math.floor((cz - HALF) / BIN); j <= Math.floor((cz + HALF) / BIN); j++) for (const id of this.bins.get(`${i},${j}`) ?? []) ids.add(id);
    for (const id of ids) {
      const { kind, p } = this.lines[id];
      [g.lineWidth, g.strokeStyle] = STYLE[kind];
      g.beginPath();
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      g.stroke();
    }
    // gepflasterter Platz: hier wächst kein Gras
    g.fillStyle = '#f00';
    g.translate(SQUARE.x, SQUARE.z);
    g.rotate(-SQUARE.turn);
    g.fillRect(-SQUARE.half - 0.4, SQUARE.front - 0.4, 2 * SQUARE.half + 0.8, SQUARE.back - SQUARE.front + 0.8);
    this.tex.needsUpdate = true;
    u.set(cx, cz, HALF, 1);
  }
}
