import * as THREE from 'three';
import TerrainWorker from './terrain.worker?worker';
import type { GridJob, GridMeta, GridResult } from './terrain.worker';

export type Kind = 'peak' | 'ort' | 'weiler' | 'tal' | 'see' | 'pass' | 'gletscher';
export interface Place { n: string; k: Kind; x: number; y: number; z: number; see: number; find?: 1 }

/** Nachmittagssonne aus Westen */
export const SUN = new THREE.Vector3(-0.8, 0.62, -0.12).normalize();

/** Höhenraster mit Gelände, Schatten und Bodenbedeckung. */
export class Grid {
  readonly x1: number;
  readonly z1: number;
  readonly heightTex: THREE.DataTexture;
  readonly shadeTex: THREE.DataTexture;
  readonly maskTex: THREE.Texture;
  private readonly mask: Uint8ClampedArray;
  private readonly mw: number;
  private readonly mh: number;

  constructor(readonly meta: GridMeta, readonly heights: Float32Array<ArrayBuffer>, readonly shade: Uint8Array<ArrayBuffer>, img: ImageBitmap, solidWater?: ImageBitmap) {
    this.x1 = meta.x0 + meta.w * meta.step;
    this.z1 = meta.z0 + meta.h * meta.step;
    this.heightTex = new THREE.DataTexture(heights, meta.w, meta.h, THREE.RedFormat, THREE.FloatType);
    this.heightTex.needsUpdate = true;
    this.shadeTex = new THREE.DataTexture(shade, meta.w, meta.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.shadeTex.magFilter = THREE.LinearFilter;
    this.shadeTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.shadeTex.generateMipmaps = true;
    this.shadeTex.anisotropy = 4;
    this.shadeTex.needsUpdate = true;
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    this.mask = g.getImageData(0, 0, img.width, img.height).data;
    if (solidWater) {
      // Alpha: Seen und Flüsse, in denen man nicht gehen kann
      g.drawImage(solidWater, 0, 0);
      const w = g.getImageData(0, 0, img.width, img.height).data;
      for (let i = 0; i < w.length; i += 4) this.mask[i + 3] = w[i + 1];
    }
    this.mw = img.width;
    this.mh = img.height;
    this.maskTex = new THREE.DataTexture(new Uint8Array(this.mask.buffer as ArrayBuffer), this.mw, this.mh, THREE.RGBAFormat);
    this.maskTex.magFilter = THREE.LinearFilter;
    this.maskTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.maskTex.generateMipmaps = true;
    this.maskTex.anisotropy = 4;
    this.maskTex.needsUpdate = true;
  }

  contains(x: number, z: number, margin = 0) {
    return x > this.meta.x0 + margin && x < this.x1 - margin && z > this.meta.z0 + margin && z < this.z1 - margin;
  }

  height(x: number, z: number) {
    const { w, h, step, x0, z0 } = this.meta;
    const u = Math.max(0, Math.min(w - 1.001, (x - x0) / step - 0.5));
    const v = Math.max(0, Math.min(h - 1.001, (z - z0) / step - 0.5));
    const i = u | 0;
    const j = v | 0;
    const a = u - i;
    const b = v - j;
    const k = j * w + i;
    // gleiche Dreiecke wie das gezeichnete Gelände, damit Füsse auf dem Boden stehen
    const H = this.heights;
    const right = H[k + 1];
    const below = H[k + w];
    if (a + b <= 1) return H[k] + a * (right - H[k]) + b * (below - H[k]);
    const far = H[k + w + 1];
    return far + (1 - a) * (below - far) + (1 - b) * (right - far);
  }

  /** 0 = im Schatten der Berge, 1 = in der Sonne */
  sunlit(x: number, z: number) {
    const { w, h, step, x0, z0 } = this.meta;
    const i = Math.max(0, Math.min(w - 1, ((x - x0) / step) | 0));
    const j = Math.max(0, Math.min(h - 1, ((z - z0) / step) | 0));
    return this.shade[(j * w + i) * 4 + 2] / 255;
  }

  /** Bodenbedeckung 0 bis 255: Wald, Wasser samt Bächen, Strasse, tiefes Wasser */
  cover(x: number, z: number): [number, number, number, number] {
    const i = Math.floor(((x - this.meta.x0) / (this.x1 - this.meta.x0)) * this.mw);
    const j = Math.floor(((z - this.meta.z0) / (this.z1 - this.meta.z0)) * this.mh);
    if (i < 0 || j < 0 || i >= this.mw || j >= this.mh) return [0, 0, 0, 0];
    const k = (j * this.mw + i) * 4;
    return [this.mask[k], this.mask[k + 1], this.mask[k + 2], this.mask[k + 3]];
  }
}

export class World {
  constructor(readonly near: Grid, readonly far: Grid, readonly places: Place[], readonly houses: Float32Array, readonly ways: Int32Array) {}
  height(x: number, z: number) {
    return this.near.contains(x, z, 10) ? this.near.height(x, z) : this.far.height(x, z);
  }
}

const url = (f: string) => new URL(`data/${f}`, document.baseURI).href;

const unzipped = (file: string) =>
  fetch(url(file)).then((r) => {
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  });

async function loadBitmap(file: string) {
  const r = await fetch(url(file));
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

function runWorker(job: GridJob) {
  return new Promise<GridResult>((resolve, reject) => {
    const w = new TerrainWorker();
    w.onmessage = (e) => { resolve(e.data); w.terminate(); };
    w.onerror = (e) => { reject(new Error(e.message || 'Gelände konnte nicht gelesen werden')); w.terminate(); };
    w.postMessage(job);
  });
}

export async function loadWorld(progress: (done: number) => void): Promise<World> {
  let done = 0;
  const step = <T>(p: Promise<T>) => p.then((v) => { progress(++done / 6); return v; });
  const r = await fetch(url('world.json'));
  if (!r.ok) throw new Error('world.json fehlt');
  const info = (await r.json()) as { near: GridMeta; far: GridMeta; places: Place[] };
  progress(++done / 6);
  const sun = SUN.toArray() as [number, number, number];
  const [near, far, nm, fm, nw, houses, ways] = await Promise.all([
    step(runWorker({ meta: info.near, url: url('near.bin'), sun })),
    step(runWorker({ meta: info.far, url: url('far.bin'), sun })),
    step(loadBitmap('near-mask.png')),
    loadBitmap('far-mask.png'),
    loadBitmap('near-water.png'),
    step(unzipped('houses.bin')),
    unzipped('ways.bin'),
  ]);
  return new World(new Grid(info.near, near.heights, near.shade, nm, nw), new Grid(info.far, far.heights, far.shade, fm), info.places, new Float32Array(houses), new Int32Array(ways));
}
