import * as THREE from 'three';
import type { Kind, Place, World } from './world';

const TITLE: Record<Kind, string> = { peak: 'Gipfel', ort: 'Ortschaft', alp: 'Alp', tal: 'Tal', see: 'See', pass: 'Pass' };
const STEM: Record<Kind, number> = { peak: 42, ort: 58, alp: 26, tal: 0, see: 0, pass: 26 };
const LIFT: Record<Kind, number> = { peak: 4, ort: 12, alp: 10, tal: 40, see: 2, pass: 4 };
/** Entdeckungsradius in Metern: waagrecht, senkrecht */
const FIND: Record<Kind, [number, number]> = { peak: [800, 700], ort: [900, 1000], alp: [500, 500], tal: [1300, 1500], see: [800, 900], pass: [650, 600] };
const MAX = 30;

interface Tag { place: Place; el: HTMLDivElement | null; w: number; h: number; shown: boolean; blocked: boolean; checked: number; found: boolean; at: THREE.Vector3 }

export class Labels {
  readonly tags: Tag[];
  readonly total: number;
  found = 0;
  private readonly v = new THREE.Vector3();
  /** Dichter Nebel: wie nah am Auge, und bis zu welcher Höhe er die Namen verdeckt */
  mist = { deep: 0, top: -Infinity };
  /** Namen, die man gerade selbst suchen soll, bleiben verborgen */
  hides: (p: Place) => boolean = () => false;
  private clock = 0;

  constructor(private readonly root: HTMLElement, private readonly world: World, private readonly onFind: (title: string, name: string, detail: string) => void, private readonly roof: (x: number, z: number) => number) {
    this.tags = world.places.map((place) => {
      const y = place.k === 'peak' ? place.y : world.height(place.x, place.z);
      return { place, el: null, w: 0, h: 0, shown: false, blocked: false, checked: -1, found: false, at: new THREE.Vector3(place.x, y + LIFT[place.k], place.z) };
    });
    this.total = this.tags.filter((t) => t.place.find).length;
  }

  /** Zählt einen Ort als entdeckt, ohne eigene Meldung */
  take(name: string) {
    const t = this.tags.find(({ place: p, found }) => p.n === name && p.find && !found);
    if (!t) return;
    t.found = true;
    this.found++;
    this.element(t).classList.add('got');
  }

  private element(t: Tag) {
    if (t.el) return t.el;
    const { place: p } = t;
    const el = document.createElement('div');
    el.className = `tag ${p.k}${p.find ? ' find' : ''}${p.k === 'pass' && p.see > 5000 ? ' gross' : ''}`;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = p.n;
    el.append(name);
    if (p.k === 'peak') {
      const m = document.createElement('span');
      m.className = 'alt';
      m.textContent = `${p.y} m`;
      el.append(m);
    }
    if (p.find) el.append(Object.assign(document.createElement('i'), { className: 'mark' }));
    if (STEM[p.k]) {
      const s = Object.assign(document.createElement('i'), { className: 'stem' });
      s.style.height = `${STEM[p.k]}px`;
      el.append(s);
    }
    this.root.append(el);
    t.w = el.offsetWidth;
    t.h = el.offsetHeight;
    t.el = el;
    return el;
  }

  private occluded(eye: THREE.Vector3, at: THREE.Vector3) {
    for (let i = 1; i < 56; i++) {
      const f = (i / 56) * 0.985;
      const y = eye.y + (at.y + 20 - eye.y) * f;
      if (y < this.world.height(eye.x + (at.x - eye.x) * f, eye.z + (at.z - eye.z) * f)) return true;
    }
    // zu Fuss verdecken auch Häuser und Wald in der Nähe
    const d = eye.distanceTo(at);
    if (d > 200 && eye.y - this.world.height(eye.x, eye.z) < 12)
      for (let s = 3; s < 130; s += 5) {
        const f = s / d;
        const x = eye.x + (at.x - eye.x) * f, y = eye.y + (at.y - eye.y) * f, z = eye.z + (at.z - eye.z) * f;
        if (y < this.roof(x, z) || (this.world.near.cover(x, z)[0] > 120 && y < this.world.height(x, z) + 13)) return true;
      }
    return false;
  }

  update(dt: number, cam: THREE.PerspectiveCamera, hero: THREE.Vector3, w: number, h: number, toast = false, task = false) {
    this.clock += dt;
    const eye = cam.position;
    const cand: { t: Tag; x: number; y: number; p: number }[] = [];
    for (const t of this.tags) {
      const d = t.at.distanceTo(eye);
      if (this.hides(t.place) || t.at.y < this.mist.top || (this.mist.deep > 0.5 && d > 150) || d > t.place.see * (t.shown ? 1.05 : 1)) { t.checked = -1; continue; }
      this.v.copy(t.at).project(cam);
      if (this.v.z > 1 || this.v.z < -1 || Math.abs(this.v.x) > 1.02 || Math.abs(this.v.y) > 1.02) continue;
      if (t.checked < 0 || this.clock - t.checked > 0.35) {
        t.blocked = this.occluded(eye, t.at);
        t.checked = this.clock + Math.random() * 0.15;
      }
      if (t.blocked) continue;
      const rank = d / t.place.see - (t.place.find ? 0.25 : 0) - (t.shown ? 0.15 : 0) - (t.place.see > 8000 ? 0.3 : 0);
      cand.push({ t, x: ((this.v.x + 1) / 2) * w, y: ((1 - this.v.y) / 2) * h, p: rank });
    }
    cand.sort((a, b) => a.p - b.p);
    // Platz für den Adler und für die Entdeckt-Meldung freihalten
    this.v.copy(hero).project(cam);
    const ex = ((this.v.x + 1) / 2) * w, ey = ((1 - this.v.y) / 2) * h;
    const boxes: number[][] = [[ex - h * 0.13, ey - h * 0.07, ex + h * 0.13, ey + h * 0.09]];
    if (toast) boxes.push([w / 2 - 210, Math.max(h * 0.15, 134) - 6, w / 2 + 210, Math.max(h * 0.15, 134) + 120]);
    if (task) boxes.push([w / 2 - 280, 0, w / 2 + 280, 128]);
    const next = new Set<Tag>();
    for (const { t, x, y } of cand) {
      if (next.size >= MAX) break;
      const el = this.element(t);
      const stem = STEM[t.place.k];
      const box = [x - t.w / 2 - 5, y - stem - t.h - 3, x + t.w / 2 + 5, y - stem * 0.5];
      if (box[1] < 6 || boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      boxes.push(box);
      next.add(t);
      el.style.transform = `translate(${(x - t.w / 2).toFixed(1)}px, ${(y - stem - t.h).toFixed(1)}px)`;
    }
    for (const t of this.tags) {
      const on = next.has(t);
      if (on !== t.shown) {
        t.shown = on;
        t.el?.classList.toggle('on', on);
      }
    }
    // Entdecken
    for (const t of this.tags) {
      if (!t.place.find || t.found || this.hides(t.place)) continue;
      const big = t.place.n === 'Urnersee' ? 2.2 : 1;
      const [r, v] = FIND[t.place.k];
      if (Math.hypot(t.at.x - hero.x, t.at.z - hero.z) < r * big && Math.abs(t.at.y - hero.y) < v * big) {
        t.found = true;
        this.found++;
        this.element(t).classList.add('got');
        this.onFind(TITLE[t.place.k], t.place.n, `${t.place.y} m ü. M.`);
        break;
      }
    }
  }
}
