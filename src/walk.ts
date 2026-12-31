import * as THREE from 'three';
import type { World } from './world';

const WALK = 3.4;
const RUN = 8;
const SNEAK = 1.4;
const RADIUS = 0.35;
/** Grösste Steigung bergauf und bergab (Meter pro Meter) */
const UP = 1.15;
const DOWN = 1.6;
const EDGE = 700;

export interface Obstacle { pushOut(p: THREE.Vector3, radius: number): void }

/** Bewegt die Figur zu Fuss über das Gelände. */
export class Walker {
  readonly pos = new THREE.Vector3();
  /** Blickrichtung der Figur und der Kamera, 0 = Norden, im Uhrzeigersinn */
  yaw = 0;
  camYaw = 0;
  camPitch = 0.16;
  speed = 0;
  /** Geduckt und leise */
  sneak = false;
  /** Blick durch die Kamera: Figur schaut in Blickrichtung */
  aiming = false;
  grounded = true;
  /** Warum es gerade nicht weitergeht */
  blocked: '' | 'steil' | 'wasser' | 'rand' = '';
  private rise = 0;
  private idle = 0;
  private readonly next = new THREE.Vector3();

  constructor(private readonly world: World, private readonly obstacles: Obstacle[]) {}

  /** Kann man an dieser Stelle stehen? */
  water(x: number, z: number) {
    const c = this.world.near.cover(x, z);
    return c[3] > 110 && c[2] < 90; // Strassen führen als Brücke über den Fluss
  }
  slope(x: number, z: number) {
    const h = (a: number, b: number) => this.world.height(x + a, z + b);
    return Math.hypot(h(1.5, 0) - h(-1.5, 0), h(0, 1.5) - h(0, -1.5)) / 3;
  }
  standable(x: number, z: number) {
    return this.world.near.contains(x, z, EDGE) && !this.water(x, z) && this.slope(x, z) < 1;
  }

  place(x: number, z: number, yaw: number) {
    this.pos.set(x, this.world.height(x, z), z);
    this.yaw = this.camYaw = yaw;
    this.speed = this.rise = 0;
    this.sneak = this.aiming = false;
    this.grounded = true;
  }

  jump() {
    if (!this.grounded) return;
    this.rise = 5.6;
    this.grounded = false;
  }

  look(dx: number, dy: number, gain = 1) {
    if (dx || dy) this.idle = 0;
    this.camYaw += dx * 0.005 * gain;
    this.camPitch = Math.max(this.aiming ? -1.1 : -0.35, Math.min(1.1, this.camPitch + dy * 0.004 * gain));
  }

  private why(x: number, z: number): Walker['blocked'] {
    if (!this.world.near.contains(x, z, EDGE)) return 'rand';
    const d = Math.hypot(x - this.pos.x, z - this.pos.z) || 1;
    const ux = (x - this.pos.x) / d, uz = (z - this.pos.z) / d;
    if (this.water(x + ux * RADIUS, z + uz * RADIUS)) return 'wasser';
    // Steigung über einen guten Schritt, nicht nur über den winzigen Weg eines Bildes
    const here = this.world.height(this.pos.x, this.pos.z);
    const k = this.world.height(this.pos.x + ux * 1.2, this.pos.z + uz * 1.2) - here;
    return k > UP * 1.2 || k < -DOWN * 1.2 ? 'steil' : '';
  }

  update(dt: number, input: { walk: [number, number]; run: number }) {
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    const [ix, iy] = input.walk;
    const moving = ix !== 0 || iy !== 0;
    this.idle += dt;
    let target = 0;
    if (moving) {
      const want = this.camYaw + Math.atan2(ix, iy);
      const off = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += off * ease(11);
      target = (this.sneak || this.aiming ? SNEAK : input.run ? RUN : WALK) * (Math.abs(off) > 1.6 ? 0.4 : 1);
      // Kamera schwenkt langsam hinter die Figur, ausser man läuft auf sie zu
      if (this.idle > 0.8 && iy >= 0 && !this.aiming) this.camYaw += Math.sin(this.yaw - this.camYaw) * ease(1.3);
    }
    const dx = Math.sin(this.yaw), dz = -Math.cos(this.yaw);
    const grade = this.world.height(this.pos.x + dx, this.pos.z + dz) - this.world.height(this.pos.x, this.pos.z);
    target *= Math.max(0.4, Math.min(1.1, 1 - grade * 0.55));
    this.speed += (target - this.speed) * ease(this.grounded ? 9 : 2);
    if (this.speed < 0.02) this.speed = 0;

    this.blocked = '';
    const step = this.speed * dt;
    if (step > 0) {
      // gerade voraus, sonst am Hindernis entlang
      let free = false;
      for (const a of [0, 0.5, -0.5, 1, -1, 1.4, -1.4]) {
        const x = this.pos.x + Math.sin(this.yaw + a) * step * Math.cos(a), z = this.pos.z - Math.cos(this.yaw + a) * step * Math.cos(a);
        const reason = this.why(x, z);
        if (a === 0) this.blocked = reason;
        if (reason) continue;
        this.next.set(x, 0, z);
        for (const o of this.obstacles) o.pushOut(this.next, RADIUS);
        const { x: nx, z: nz } = this.next;
        // Wurde die Figur weggeschoben, muss auch die neue Stelle begehbar sein
        if (Math.hypot(nx - x, nz - z) > 1e-4 && (this.why(nx, nz) || Math.hypot(nx - this.pos.x, nz - this.pos.z) > step + 0.6)) continue;
        this.pos.x = nx;
        this.pos.z = nz;
        free = true;
        break;
      }
      if (!free) this.speed *= 0.5;
    }
    const ground = this.world.height(this.pos.x, this.pos.z);
    if (this.grounded) this.pos.y = ground;
    else {
      this.rise -= 17 * dt;
      this.pos.y += this.rise * dt;
      if (this.pos.y <= ground) {
        this.pos.y = ground;
        this.rise = 0;
        this.grounded = true;
      }
    }
  }
}
