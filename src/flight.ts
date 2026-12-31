import * as THREE from 'three';
import { STAND } from './eagle';
import type { World } from './world';

/** Tastatur und Maus: Pfeile/WASD, Leertaste, Umschalt, gehaltene Maustaste */
export class Controls {
  private readonly keys = new Set<string>();
  private mouse: [number, number] | null = null;
  zoom = 1;
  /** Fängt das Mausrad ab, etwa für den Zoom der Kamera */
  onWheel?: (delta: number) => boolean;
  private drag: [number, number] = [0, 0];
  private last: [number, number] = [0, 0];

  constructor(surface: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (/^(Arrow|Space)/.test(e.code) && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    const at = (e: PointerEvent): [number, number] => {
      const f = (v: number) => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - 0.06) * 1.5);
      return [f((e.clientX / innerWidth) * 2 - 1), f(1 - (e.clientY / innerHeight) * 2)];
    };
    surface.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      surface.setPointerCapture(e.pointerId);
      this.mouse = at(e);
      this.last = [e.clientX, e.clientY];
    });
    surface.addEventListener('pointermove', (e) => {
      if (!this.mouse) return;
      this.mouse = at(e);
      this.drag[0] += e.clientX - this.last[0];
      this.drag[1] += e.clientY - this.last[1];
      this.last = [e.clientX, e.clientY];
    });
    for (const t of ['pointerup', 'pointercancel'] as const) surface.addEventListener(t, () => (this.mouse = null));
    surface.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.onWheel?.(e.deltaY)) return;
      this.zoom = Math.max(0.65, Math.min(2.6, this.zoom * Math.exp(e.deltaY * 0.001)));
    }, { passive: false });
  }
  /** Mausweg bei gehaltener Taste seit dem letzten Abruf, in Pixeln */
  takeDrag() {
    const d = this.drag;
    this.drag = [0, 0];
    return d;
  }
  /** Laufrichtung: rechts/links, vor/zurück */
  get walk(): [number, number] {
    return [this.any('ArrowRight', 'KeyD') - this.any('ArrowLeft', 'KeyA'), this.any('ArrowUp', 'KeyW') - this.any('ArrowDown', 'KeyS')];
  }
  release() {
    this.keys.clear();
    this.mouse = null;
  }
  private any(...c: string[]) {
    return c.some((k) => this.keys.has(k)) ? 1 : 0;
  }
  get turn() {
    return Math.max(-1, Math.min(1, this.any('ArrowRight', 'KeyD') - this.any('ArrowLeft', 'KeyA') + (this.mouse?.[0] ?? 0)));
  }
  get climb() {
    return Math.max(-1, Math.min(1, this.any('ArrowUp', 'KeyW') - this.any('ArrowDown', 'KeyS') + (this.mouse?.[1] ?? 0)));
  }
  get flap() { return this.any('Space'); }
  get dive() { return this.any('ShiftLeft', 'ShiftRight'); }
}

export const START = { x: -1050, y: 1330, z: -3000, yaw: Math.PI - 0.33 };
const EDGE = 700;
const CEILING = 4200;

export class Flight {
  readonly pos = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  bank = 0;
  speed = 80;
  flapping = 0;
  diving = 0;
  /** Ziel, das der Adler im Tiefflug von selbst ansteuert, wenn man ungefähr darauf zufliegt */
  prey: THREE.Vector3 | null = null;
  /** 0 direkt nach dem Abheben, danach 1: so lange darf der Adler tiefer fliegen als sonst */
  rise = 1;
  /** true, solange der Adler am Rand des gebauten Gebiets umkehrt */
  atEdge = false;

  constructor(private readonly world: World, private readonly roof: (x: number, z: number) => number) {
    this.reset();
  }

  reset() {
    this.pos.set(START.x, START.y, START.z);
    this.yaw = START.yaw;
    this.pitch = this.bank = 0;
    this.speed = 80;
    this.rise = 1;
    this.flapping = this.diving = 0;
    this.atEdge = false;
  }

  /** Flugrichtung; yaw 0 = Norden, im Uhrzeigersinn */
  forward(out: THREE.Vector3, pitch = this.pitch) {
    return out.set(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch));
  }

  private floor(x: number, z: number) {
    const c = this.world.near.cover(x, z);
    // über dem See darf er tiefer fliegen
    return Math.max(this.world.height(x, z) + (c[3] > 200 ? 3.5 : 9) + (c[0] > 120 ? 26 : 0), this.roof(x, z) + 5);
  }

  update(dt: number, c: { turn: number; climb: number; flap: number; dive: number }) {
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    this.rise = Math.min(1, this.rise + dt / 2.5);
    let turn = c.turn;
    // am Gebietsrand sanft zurück zur Mitte
    const { near } = this.world;
    this.atEdge = !near.contains(this.pos.x, this.pos.z, EDGE);
    if (this.atEdge) {
      const home = Math.atan2((near.meta.x0 + near.x1) / 2 - this.pos.x, -((near.meta.z0 + near.z1) / 2 - this.pos.z));
      const off = Math.atan2(Math.sin(home - this.yaw), Math.cos(home - this.yaw));
      if (Math.abs(off) > 0.6) turn = Math.sign(off);
    }
    let hunt = 0;
    if (this.prey) {
      const dx = this.prey.x - this.pos.x, dz = this.prey.z - this.pos.z;
      const d = Math.hypot(dx, dz), high = this.pos.y - this.prey.y;
      const off = Math.atan2(Math.sin(Math.atan2(dx, -dz) - this.yaw), Math.cos(Math.atan2(dx, -dz) - this.yaw));
      if (d < 320 && high < 20 + d * 0.4 && Math.abs(off) < 0.8) {
        hunt = Math.max(-0.7, Math.atan2(4.5 - high, Math.max(d - 50, 14)));
        turn = Math.max(-1, Math.min(1, turn * 0.4 + off * 3));
      }
    }
    this.diving += (c.dive - this.diving) * ease(5);
    this.flapping += (c.flap * (1 - c.dive) - this.flapping) * ease(6);
    this.bank += (turn * 0.95 - this.bank) * ease(3.2);
    this.yaw += this.bank * 0.95 * dt * (this.atEdge ? 1.6 : 1);

    let want = c.climb > 0 ? c.climb * 0.5 : c.climb * 0.6;
    if (c.flap) want = Math.max(want, 0.1) + 0.24;
    if (c.dive) want = -1.0 + c.climb * 0.3;
    if (!c.climb && !c.flap && !c.dive) want = -0.03;
    if (hunt) want = hunt;
    if (this.pos.y > CEILING) want = Math.min(want, -0.1);
    // Gelände voraus: rechtzeitig hochziehen
    for (const t of [0.6, 1.2, 2]) {
      const d = this.speed * t;
      const x = this.pos.x + Math.sin(this.yaw) * d, z = this.pos.z - Math.cos(this.yaw) * d;
      // im Tiefflug zum Kind über offenem Wasser nur kurz vorausschauen
      if (hunt && t > 0.6 && near.cover(x, z)[3] > 200) continue;
      const g = this.floor(x, z);
      want = Math.max(want, Math.min(1.15, Math.atan2(g + (hunt ? 0.5 : 4) - this.pos.y, d)));
    }
    this.pitch += (want - this.pitch) * ease(hunt ? 4.5 : want > this.pitch ? 2.6 : 2);

    const sin = Math.sin(this.pitch);
    const target = hunt ? 52 : 80 + (sin < 0 ? -sin * 175 : -sin * 60) + this.flapping * 40;
    this.speed += (Math.max(42, target) - this.speed) * ease(hunt ? 1.4 : this.diving > 0.5 ? 0.9 : 0.6);

    const f = this.forward(new THREE.Vector3());
    this.pos.addScaledVector(f, this.speed * dt);
    const g = this.floor(this.pos.x, this.pos.z);
    if (this.pos.y < g) {
      this.pos.y += (g - this.pos.y) * ease(9 * this.rise ** 2);
      this.pitch = Math.max(this.pitch, 0.05);
    }
    // nie durch eine Felswand tauchen
    this.pos.y = Math.max(this.pos.y, this.world.height(this.pos.x, this.pos.z) + STAND + (3 - STAND) * this.rise);
  }
}
