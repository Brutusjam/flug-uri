import * as THREE from 'three';
import TileWorker from './tile.worker?worker';
import type { TileData, TileInit, TileResult } from './tile.worker';
import type { GridMeta } from './terrain.worker';
import type { Grid } from './world';

export interface TileMeta { cells: number; pad: number; step: number; cols: number; rows: number; list: number[] }
export interface RegionMeta { step: number; w: number; h: number }

/** Kacheln je Seite im Bildspeicher */
const SPAN = 6;
/** So weit rund um die Figur wird fein geladen, in Metern */
const REACH = 7600;
const AT_ONCE = 4;

/**
 * Feines Gelände (5 m), das beim Fliegen kachelweise nachgeladen wird. Was noch fehlt, kommt aus dem 20-m-Raster.
 * Die Grafikkarte hält ein Fenster von 6 x 6 Kacheln, in dem jede Kachel ihren festen Platz hat (Rest der Division).
 */
export class Near {
  readonly meta: GridMeta;
  readonly x1: number;
  readonly z1: number;
  /** Zellen je Seite im Bildspeicher */
  readonly size: number;
  readonly heightTex: THREE.DataTexture;
  readonly shadeTex: THREE.DataTexture;
  readonly maskTex: THREE.DataTexture;
  /** Kacheln, die vollständig im Bildspeicher liegen: i0, j0, i1, j1 */
  readonly shown = new THREE.Vector4();
  /** Dasselbe in Metern, etwas kleiner, damit sich die Raster überlappen */
  readonly hole = new THREE.Vector4();
  /** Orte, die geladen bleiben, auch wenn die Figur weit weg ist: x, z, Umkreis */
  pins: [number, number, number][] = [];

  private readonly tiles = new Map<number, TileData>();
  private readonly asked = new Set<number>();
  private readonly exists: Set<number>;
  private readonly slots = new Int32Array(SPAN * SPAN).fill(-1);
  private readonly worker = new TileWorker();
  private readonly at = new THREE.Vector2();
  private waiting: { keys: number[]; done: () => void }[] = [];
  private renderer?: THREE.WebGLRenderer;
  private lastKey = -1;
  private last?: TileData;
  private corner = [1e9, 1e9];

  constructor(readonly tile: TileMeta, readonly mid: Grid, sides: [number, number][], private readonly region: RegionMeta, private readonly rim: Int8Array, private readonly url: (file: string) => string, private readonly polish: (x0: number, z0: number, t: TileData) => void) {
    const { cells, step, cols, rows } = tile, { x0, z0 } = mid.meta;
    this.meta = { x0, z0, step, quantum: 0.1, w: cols * cells, h: rows * cells };
    this.x1 = x0 + this.meta.w * step;
    this.z1 = z0 + this.meta.h * step;
    this.size = SPAN * cells;
    this.exists = new Set(tile.list);
    const n = this.size;
    this.heightTex = new THREE.DataTexture(new Float32Array(n * n), n, n, THREE.RedFormat, THREE.FloatType);
    this.shadeTex = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n, THREE.RGBAFormat);
    this.maskTex = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n, THREE.RGBAFormat);
    for (const t of [this.shadeTex, this.maskTex]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
    }
    for (const t of [this.heightTex, this.shadeTex, this.maskTex]) t.needsUpdate = true;
    this.worker.onmessage = (e: MessageEvent<TileResult>) => this.arrive(e.data);
    this.worker.postMessage({ meta: mid.meta, heights: mid.heights, shade: mid.shade, mask: mid.mask, sides, cells, pad: tile.pad, step } satisfies TileInit);
  }

  /** Verbindet das Fenster mit der Grafikkarte */
  bind(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    for (const t of [this.heightTex, this.shadeTex, this.maskTex]) {
      renderer.initTexture(t);
      // ab jetzt liegt der Inhalt nur noch auf der Grafikkarte
      (t.image as { data: unknown }).data = null;
    }
  }

  // ---------- Lage

  /** Abstand zum Rand des Spielgebiets in Metern, aussen negativ */
  inside(x: number, z: number) {
    const { step, w, h } = this.region;
    const u = (x - this.meta.x0) / step - 0.5, v = (z - this.meta.z0) / step - 0.5;
    if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return -5080;
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * w + i, R = this.rim;
    return ((R[k] * (1 - a) + R[k + 1] * a) * (1 - b) + (R[k + w] * (1 - a) + R[k + w + 1] * a) * b) * 40;
  }
  contains(x: number, z: number, margin = 0) { return this.inside(x, z) > margin; }
  /** Liegt der Ort im Rahmen, für den es Höhen gibt? */
  box(x: number, z: number, margin = 0) {
    return x > this.meta.x0 + margin && x < this.x1 - margin && z > this.meta.z0 + margin && z < this.z1 - margin;
  }
  /** Richtung vom Rand weg ins Spielgebiet */
  inward(x: number, z: number) {
    let best = -Infinity, way = 0;
    for (let i = 0; i < 24; i++) {
      const a = i * 0.2618, d = this.inside(x + Math.sin(a) * 700, z - Math.cos(a) * 700);
      if (d > best) { best = d; way = a; }
    }
    return way;
  }

  private find(i: number, j: number) {
    const { cells, cols, rows } = this.tile, a = Math.floor(i / cells), b = Math.floor(j / cells);
    if (a < 0 || b < 0 || a >= cols || b >= rows) return undefined;
    const key = b * cols + a;
    if (key !== this.lastKey) { this.lastKey = key; this.last = this.tiles.get(key); }
    return this.last;
  }

  // ---------- Werte

  height(x: number, z: number) {
    const { x0, z0, step } = this.meta, { cells, pad } = this.tile;
    const u = (x - x0) / step - 0.5, v = (z - z0) / step - 0.5, i = Math.floor(u), j = Math.floor(v);
    const t = this.find(i, j);
    if (!t) return this.mid.height(x, z);
    const a = u - i, b = v - j, W = cells + 2 * pad, k = ((j % cells) + pad) * W + (i % cells) + pad, H = t.heights;
    // gleiche Dreiecke wie das gezeichnete Gelände, damit Füsse auf dem Boden stehen
    const right = H[k + 1], below = H[k + W];
    if (a + b <= 1) return H[k] + a * (right - H[k]) + b * (below - H[k]);
    const far = H[k + W + 1];
    return far + (1 - a) * (below - far) + (1 - b) * (right - far);
  }
  /** Bodenbedeckung 0 bis 255: Wald, Wasser samt Bächen, Strasse, tiefes Wasser */
  cover(x: number, z: number): [number, number, number, number] {
    const { x0, z0, step } = this.meta, { cells } = this.tile, i = Math.floor((x - x0) / step), j = Math.floor((z - z0) / step);
    const t = this.find(i, j);
    if (!t) return this.mid.cover(x, z);
    const k = ((j % cells) * cells + (i % cells)) * 4, M = t.mask;
    return [M[k], M[k + 1], M[k + 2], M[k + 3]];
  }
  /** Höhe des Horizonts im Westen und im Osten, je 0 bis 1 für 0 bis 90 Grad */
  horizon(x: number, z: number): [number, number] {
    const { x0, z0, step } = this.meta, { cells } = this.tile, i = Math.floor((x - x0) / step), j = Math.floor((z - z0) / step);
    const t = this.find(i, j);
    if (!t) return this.mid.horizon(x, z);
    const k = ((j % cells) * cells + (i % cells)) * 4;
    return [t.shade[k + 2] / 255, t.shade[k + 3] / 255];
  }
  /** 0 = im Schatten der Berge, 1 = in der Sonne */
  sunlit(x: number, z: number) { return this.mid.sunny(this.horizon(x, z)); }

  // ---------- Laden

  /** Ist das Gelände hier schon fein? */
  ready(x: number, z: number) {
    const { x0, z0, step } = this.meta, { cells, cols, rows } = this.tile, a = Math.floor((x - x0) / step / cells), b = Math.floor((z - z0) / step / cells);
    return a < 0 || b < 0 || a >= cols || b >= rows || this.tiles.has(b * cols + a);
  }

  /** Kacheln rund um einen Ort, die nächste zuerst */
  private around(x: number, z: number, r: number) {
    const { x0, z0, step } = this.meta, { cells, cols, rows } = this.tile, side = cells * step, out: [number, number][] = [];
    for (let j = Math.max(0, Math.floor((z - r - z0) / side)); j <= Math.min(rows - 1, Math.floor((z + r - z0) / side)); j++)
      for (let i = Math.max(0, Math.floor((x - r - x0) / side)); i <= Math.min(cols - 1, Math.floor((x + r - x0) / side)); i++) {
        const cx = x0 + (i + 0.5) * side, cz = z0 + (j + 0.5) * side;
        const d = Math.hypot(Math.max(0, Math.abs(x - cx) - side / 2), Math.max(0, Math.abs(z - cz) - side / 2));
        if (d <= r) out.push([d + Math.hypot(x - cx, z - cz) * 1e-3, j * cols + i]);
      }
    return out.sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  }

  private ask(key: number) {
    if (this.tiles.has(key) || this.asked.has(key)) return;
    const { cols } = this.tile, i = key % cols, j = Math.floor(key / cols);
    this.asked.add(key);
    this.worker.postMessage({ key, i, j, url: this.exists.has(key) ? this.url(`k/${i}-${j}.bin`) : null });
  }

  private arrive({ key, heights, shade, mask }: TileResult) {
    const { cols, cells, step } = this.tile, t = { heights, shade, mask };
    this.asked.delete(key);
    this.polish(this.meta.x0 + (key % cols) * cells * step, this.meta.z0 + Math.floor(key / cols) * cells * step, t);
    this.tiles.set(key, t);
    this.lastKey = -1;
    this.waiting = this.waiting.filter((w) => {
      if (!w.keys.every((k) => this.tiles.has(k))) return true;
      w.done();
      return false;
    });
  }

  /** Lädt das Gelände rund um einen Ort und behält es, bis `pins` geleert wird. */
  load(x: number, z: number, r: number) {
    this.pins.push([x, z, r]);
    const keys = this.around(x, z, r);
    for (const k of keys) this.ask(k);
    return new Promise<void>((done) => {
      if (keys.every((k) => this.tiles.has(k))) done();
      else this.waiting.push({ keys, done });
    });
  }

  private upload(key: number, slot: number) {
    const { cells, pad, cols } = this.tile, t = this.tiles.get(key)!, W = cells + 2 * pad;
    this.at.set((key % cols) % SPAN, Math.floor(key / cols) % SPAN).multiplyScalar(cells);
    const put = (src: THREE.DataTexture, dst: THREE.DataTexture, from: THREE.Box2 | null) => {
      this.renderer!.copyTextureToTexture(src, dst, from, this.at);
      src.dispose();
    };
    put(new THREE.DataTexture(t.heights, W, W, THREE.RedFormat, THREE.FloatType), this.heightTex, new THREE.Box2(new THREE.Vector2(pad, pad), new THREE.Vector2(pad + cells, pad + cells)));
    put(new THREE.DataTexture(t.shade, cells, cells, THREE.RGBAFormat), this.shadeTex, null);
    put(new THREE.DataTexture(t.mask, cells, cells, THREE.RGBAFormat), this.maskTex, null);
    this.slots[slot] = key;
  }

  /** Lädt und zeigt das Gelände rund um die Figur. `budget`: neue Kacheln im Bildspeicher je Bild */
  follow(x: number, z: number, budget: number) {
    const { x0, z0, step } = this.meta, { cells, cols, rows } = this.tile, side = cells * step;
    const wanted = this.around(x, z, REACH);
    for (const k of wanted) { if (this.asked.size >= AT_ONCE) break; this.ask(k); }

    // Ecke des Fensters; sie springt erst, wenn die Figur deutlich in der nächsten Kachel ist
    const u = (x - x0) / side - SPAN / 2, v = (z - z0) / side - SPAN / 2;
    if (Math.abs(this.corner[0] - u) > 0.7) this.corner[0] = Math.round(u);
    if (Math.abs(this.corner[1] - v) > 0.7) this.corner[1] = Math.round(v);
    const [ci, cj] = this.corner, i0 = Math.max(0, ci), j0 = Math.max(0, cj), i1 = Math.min(cols, ci + SPAN), j1 = Math.min(rows, cj + SPAN);
    const s = this.shown;
    // was aus dem Fenster fällt, wird zuerst ausgeblendet, danach überschrieben
    s.set(Math.max(s.x, i0), Math.max(s.y, j0), Math.min(s.z, i1), Math.min(s.w, j1));
    if (s.z <= s.x || s.w <= s.y) s.set(0, 0, 0, 0);
    const slot = (i: number, j: number) => (j % SPAN) * SPAN + (i % SPAN), has = (i: number, j: number) => this.slots[slot(i, j)] === j * cols + i;
    for (const k of wanted) {
      if (budget <= 0) break;
      const i = k % cols, j = Math.floor(k / cols);
      if (i < i0 || j < j0 || i >= i1 || j >= j1 || has(i, j) || !this.tiles.has(k)) continue;
      this.upload(k, slot(i, j));
      budget--;
    }
    // so weit zeigen, wie ganze Reihen bereit sind
    const hi = Math.floor((x - x0) / side), hj = Math.floor((z - z0) / side);
    if (s.z === s.x && hi >= i0 && hi < i1 && hj >= j0 && hj < j1 && has(hi, hj)) s.set(hi, hj, hi + 1, hj + 1);
    if (s.z > s.x) {
      const row = (j: number) => { for (let i = s.x; i < s.z; i++) if (!has(i, j)) return false; return true; };
      const col = (i: number) => { for (let j = s.y; j < s.w; j++) if (!has(i, j)) return false; return true; };
      for (let grown = true; grown; ) {
        grown = false;
        if (s.x > i0 && col(s.x - 1)) { s.x--; grown = true; }
        if (s.z < i1 && col(s.z)) { s.z++; grown = true; }
        if (s.y > j0 && row(s.y - 1)) { s.y--; grown = true; }
        if (s.w < j1 && row(s.w)) { s.w++; grown = true; }
      }
    }
    this.hole.set(x0 + s.x * side + 25, z0 + s.y * side + 25, x0 + s.z * side - 25, z0 + s.w * side - 25);

    // Weit Entferntes vergessen
    if (this.tiles.size > wanted.length + 12) {
      const keep = new Set([...this.around(x, z, REACH + side * 0.4), ...this.pins.flatMap(([a, b, r]) => this.around(a, b, r))]);
      for (const k of this.tiles.keys()) if (!keep.has(k)) this.tiles.delete(k);
      this.lastKey = -1;
    }
  }

  /** Steht rund um die Figur alles fein im Bild? */
  settled(x: number, z: number, r = 2600) {
    return x - r > this.hole.x || this.hole.x <= this.meta.x0 + 25 ? x + r < this.hole.z || this.hole.z >= this.x1 - 25 ? (z - r > this.hole.y || this.hole.y <= this.meta.z0 + 25) && (z + r < this.hole.w || this.hole.w >= this.z1 - 25) : false : false;
  }
}
