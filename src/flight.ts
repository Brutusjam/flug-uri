import * as THREE from 'three';
import type { World } from './world';

/** Tastatur und Maus: Pfeile/WASD, Leertaste, Umschalt, gehaltene Maustaste */
export class Controls {
  private readonly keys = new Set<string>();
  private mouse: [number, number] | null = null;
  zoom = 1;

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
    });
    surface.addEventListener('pointermove', (e) => { if (this.mouse) this.mouse = at(e); });
    for (const t of ['pointerup', 'pointercancel'] as const) surface.addEventListener(t, () => (this.mouse = null));
    surface.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.65, Math.min(2.6, this.zoom * Math.exp(e.deltaY * 0.001)));
    }, { passive: false });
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
  /** true, solange der Adler am Rand des gebauten Gebiets umkehrt */
  atEdge = false;

  constructor(private readonly world: World) {
    this.reset();
  }

  reset() {
    this.pos.set(START.x, START.y, START.z);
    this.yaw = START.yaw;
    this.pitch = this.bank = 0;
    this.speed = 80;
  }

  /** Flugrichtung; yaw 0 = Norden, im Uhrzeigersinn */
  forward(out: THREE.Vector3, pitch = this.pitch) {
    return out.set(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch));
  }

  private floor(x: number, z: number) {
    return this.world.height(x, z) + 9 + (this.world.near.cover(x, z)[0] > 120 ? 26 : 0);
  }

  update(dt: number, c: { turn: number; climb: number; flap: number; dive: number }) {
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    let turn = c.turn;
    // am Gebietsrand sanft zurück zur Mitte
    const { near } = this.world;
    this.atEdge = !near.contains(this.pos.x, this.pos.z, EDGE);
    if (this.atEdge) {
      const home = Math.atan2((near.meta.x0 + near.x1) / 2 - this.pos.x, -((near.meta.z0 + near.z1) / 2 - this.pos.z));
      const off = Math.atan2(Math.sin(home - this.yaw), Math.cos(home - this.yaw));
      if (Math.abs(off) > 0.6) turn = Math.sign(off);
    }
    this.diving += (c.dive - this.diving) * ease(5);
    this.flapping += (c.flap * (1 - c.dive) - this.flapping) * ease(6);
    this.bank += (turn * 0.95 - this.bank) * ease(3.2);
    this.yaw += this.bank * 0.95 * dt * (this.atEdge ? 1.6 : 1);

    let want = c.climb > 0 ? c.climb * 0.5 : c.climb * 0.6;
    if (c.flap) want = Math.max(want, 0.1) + 0.24;
    if (c.dive) want = -1.0 + c.climb * 0.3;
    if (!c.climb && !c.flap && !c.dive) want = -0.03;
    if (this.pos.y > CEILING) want = Math.min(want, -0.1);
    // Gelände voraus: rechtzeitig hochziehen
    for (const t of [0.6, 1.2, 2]) {
      const d = this.speed * t;
      const g = this.floor(this.pos.x + Math.sin(this.yaw) * d, this.pos.z - Math.cos(this.yaw) * d);
      want = Math.max(want, Math.min(1.15, Math.atan2(g + 4 - this.pos.y, d)));
    }
    this.pitch += (want - this.pitch) * ease(want > this.pitch ? 2.6 : 2);

    const sin = Math.sin(this.pitch);
    const target = 80 + (sin < 0 ? -sin * 175 : -sin * 60) + this.flapping * 40;
    this.speed += (Math.max(42, target) - this.speed) * ease(this.diving > 0.5 ? 0.9 : 0.6);

    const f = this.forward(new THREE.Vector3());
    this.pos.addScaledVector(f, this.speed * dt);
    const g = this.floor(this.pos.x, this.pos.z);
    if (this.pos.y < g) {
      this.pos.y += (g - this.pos.y) * ease(9);
      this.pitch = Math.max(this.pitch, 0.05);
    }
    // nie durch eine Felswand tauchen
    this.pos.y = Math.max(this.pos.y, this.world.height(this.pos.x, this.pos.z) + 3);
  }
}
