import * as THREE from 'three';
import type { Kind } from './animal';
import { figureMaterial } from './figure';
import { random, TriangleSoup, type V3 } from './mesh';
import type { Walker } from './walk';
import type { World } from './world';

/** Wer lange sucht, hört und sieht weiter: 1 am Anfang, höchstens 3 */
export const patience = (seconds: number) => Math.min(3, 1 + Math.max(0, seconds - 60) / 90);

/** Ein Ruf aus der Ferne: kurz angezeigte Richtung, die erst aus der Nähe genau stimmt */
export class Echo {
  left = 0;
  readonly at = new THREE.Vector3();
  /** `spread`: grösste Abweichung im Bogenmass */
  ring(hero: THREE.Vector3, p: THREE.Vector3, spread: number, seconds = 2.4) {
    const off = (Math.random() - 0.5) * 2 * spread, c = Math.cos(off), s = Math.sin(off), dx = p.x - hero.x, dz = p.z - hero.z;
    this.at.set(hero.x + dx * c - dz * s, p.y + 2.6, hero.z + dx * s + dz * c);
    this.left = seconds;
  }
}

/** Abstand der Trittstellen in Metern */
const STEP = 5;
const EARTH: V3 = [0.36, 0.31, 0.17], WORN: V3 = [0.43, 0.34, 0.22], DEEP: V3 = [0.2, 0.14, 0.1];

/** Spuren rund um eine Tiergruppe: aufgescharrte Erde mit Tritten, mehrere Fährten laufen auf die Tiere zu. */
export class Tracks extends THREE.Group {
  /** Trittstellen jeder Fährte, von den Tieren nach aussen */
  trails: THREE.Vector3[][] = [];
  readonly home = new THREE.Vector3();
  private mesh: THREE.Mesh | null = null;
  private readonly mat = figureMaterial();

  constructor(private readonly world: World, private readonly walker: Walker) { super(); }

  wipe() {
    this.trails = [];
    if (this.mesh) { this.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
  }

  lay(kind: Kind, home: THREE.Vector3) {
    this.wipe();
    this.home.copy(home);
    const { world, walker } = this, H = (x: number, z: number) => world.height(x, z);
    const free = (x: number, z: number) => world.near.contains(x, z, 50) && !walker.water(x, z) && walker.slope(x, z) < 1.05 && world.near.cover(x, z)[0] < 90;
    for (let n = 0; n < 8; n++) {
      const way = (n / 8) * Math.PI * 2 + Math.random() * 0.4;
      let x = home.x + Math.cos(way) * 14, z = home.z + Math.sin(way) * 14, dir = way;
      const trail: THREE.Vector3[] = [];
      while (trail.length < 84) {
        if (!free(x, z)) break;
        trail.push(new THREE.Vector3(x, H(x, z), z));
        dir += (Math.random() - 0.5) * 0.5 + Math.atan2(Math.sin(way - dir), Math.cos(way - dir)) * 0.2;
        // Hindernissen ausweichen
        let turn = 0, ok = false;
        for (const t of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
          const px = x + Math.cos(dir + t) * STEP, pz = z + Math.sin(dir + t) * STEP;
          if (free(px, pz) && Math.abs(H(px, pz) - H(x, z)) < STEP * 0.9) { turn = t; ok = true; break; }
        }
        if (!ok) break;
        dir += turn;
        x += Math.cos(dir) * STEP;
        z += Math.sin(dir) * STEP;
      }
      if (trail.length > 8) this.trails.push(trail);
    }
    const s = new TriangleSoup(), rnd = random(77), up: V3 = [0, 1, 0], small = kind === 'murmeltier' ? 0.7 : 1;
    const disc = (cx: number, cz: number, rx: number, rz: number, turn: number, lift: number, c: V3, wild: number) => {
      const c0 = Math.cos(turn), s0 = Math.sin(turn), at = (a: number, r: number): V3 => {
        const u = Math.cos(a) * rx * r, v = Math.sin(a) * rz * r, px = cx + u * c0 - v * s0, pz = cz + u * s0 + v * c0;
        return [px, H(px, pz) + lift, pz];
      };
      const edge = Array.from({ length: 14 }, (_, i) => at((i / 14) * Math.PI * 2, 1 - wild * rnd())), mid = at(0, 0);
      for (let i = 0; i < 14; i++) s.tri(mid, edge[(i + 1) % 14], edge[i], up, up, up, c);
    };
    for (const trail of this.trails)
      trail.forEach((p, i) => {
        const to = trail[Math.max(0, i - 1)], turn = i ? Math.atan2(to.z - p.z, to.x - p.x) : 0, c = Math.cos(turn), z = Math.sin(turn);
        disc(p.x, p.z, 0.8 * small, 0.46 * small, turn, 0.05, EARTH, 0.25);
        disc(p.x - 0.1 * c, p.z - 0.1 * z, 0.62 * small, 0.33 * small, turn + 0.2, 0.06, WORN, 0.3);
        // Paarhufer: je zwei längliche Schalen; Murmeltier: kleine runde Pfoten
        for (const [f, side] of [[0.36, 0.14], [0.02, -0.15], [-0.34, 0.13]])
          for (const k of kind === 'murmeltier' ? [0] : [1, -1]) {
            const a = f * small, b = (side + k * 0.045) * small;
            disc(p.x + a * c - b * z, p.z + a * z + b * c, kind === 'murmeltier' ? 0.055 : 0.1, kind === 'murmeltier' ? 0.05 : 0.034, turn - k * 0.12, 0.075, DEEP, 0.1);
          }
      });
    if (!s.size) return;
    this.mesh = new THREE.Mesh(s.geometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.add(this.mesh);
  }

  /** Nächste Trittstelle und die, zu der die Fährte weiterführt */
  nearest(p: THREE.Vector3) {
    let d = Infinity, next: THREE.Vector3 | null = null;
    for (const trail of this.trails)
      for (let i = 0; i < trail.length; i++) {
        const e = Math.hypot(trail[i].x - p.x, trail[i].z - p.z);
        if (e < d) { d = e; next = trail[Math.max(0, i - (e < 7 ? 2 : 0))]; }
      }
    return { d, next };
  }
}
