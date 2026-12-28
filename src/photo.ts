import * as THREE from 'three';
import type { Kind } from './animal';
import type { Sound } from './sound';
import { NAMES, type Wildlife } from './wildlife';
import type { World } from './world';

/** Sucher im Verhältnis 3 zu 2, so viel der Bildhöhe nimmt er ein */
const TALL = 0.76;
const WIDE = 0.9;
const STORE = 'flug-uri-tierbuch';
const KEEP = 4;
/** So gross muss ein Tier mindestens im Bild sein (Anteil der Bildhöhe) */
const BIG = 0.16;

interface Shot { img: string; day: string }
type Book = Record<Kind, Shot[]>;

const PAGES: [Kind, string, string][] = [
  ['steinbock', 'Capra ibex', 'Lebt oben an steilen Felsen. Die Hörner der Böcke werden bis zu einem Meter lang. In der Schweiz war er ausgerottet, 1911 wurden im Weisstannental wieder die ersten Tiere ausgesetzt.'],
  ['gaemse', 'Rupicapra rupicapra', 'Kletterfreudig und scheu, sucht steiles, felsiges Gelände. Böcke und Geissen tragen beide die kurzen, nach hinten gebogenen Hörner. Man nennt sie Krucken.'],
  ['murmeltier', 'Marmota marmota', 'Wohnt in Bauen auf Alpwiesen und schläft im Winter sechs bis sieben Monate. Vor dem Adler warnt es mit einem langen Pfiff, vor Feinden am Boden mit mehreren kurzen.'],
];
const WHERE: Record<Kind, string> = {
  steinbock: 'Noch kein Bild. Such ab etwa 1750 m an den Felsen.',
  gaemse: 'Noch kein Bild. Such ab etwa 1250 m an felsigen Hängen.',
  murmeltier: 'Noch kein Bild. Such auf Alpwiesen ab etwa 1400 m.',
};

/** Kamera zu Fuss und das Tierbuch mit den eigenen Bildern */
export class Photo {
  on = false;
  fov = 32;
  readonly book: Book = { steinbock: [], gaemse: [], murmeltier: [] };
  onShot: (title: string, name: string, detail: string) => void = () => {};
  say: (text: string) => void = () => {};
  /** Meldet jedes gelungene Bild; true, wenn genau dieses Tier gesucht war */
  onCatch: (kind: Kind) => boolean = () => false;
  private pending = false;
  private wait = 0;
  private readonly v = new THREE.Vector3();
  private readonly finder = document.getElementById('finder')!;
  private readonly flash = document.getElementById('flash')!;

  constructor(private readonly world: World, private readonly wild: Wildlife, private readonly sound: Sound) {
    try {
      const old = JSON.parse(localStorage.getItem(STORE) ?? '{}');
      for (const k of Object.keys(this.book) as Kind[])
        if (Array.isArray(old[k])) this.book[k] = old[k].filter((s: Shot) => typeof s?.img === 'string' && s.img.startsWith('data:image/jpeg') && typeof s.day === 'string').slice(0, KEEP);
    } catch {
      // ohne Speicher beginnt das Buch leer
    }
  }

  get species() {
    return Object.values(this.book).filter((s) => s.length).length;
  }

  /** Tierarten, die noch fehlen */
  get missing() {
    return (Object.keys(this.book) as Kind[]).filter((k) => !this.book[k].length);
  }

  toggle(on = !this.on) {
    this.on = on;
    if (on) this.fov = 32;
    this.finder.classList.toggle('on', on);
    document.body.classList.toggle('photo', on);
  }
  zoom(delta: number) {
    this.fov = Math.max(14, Math.min(44, this.fov * Math.exp(delta * 0.0012)));
  }
  shoot() {
    if (this.on && this.wait <= 0) this.pending = true;
  }

  /** Bildausschnitt des Suchers als Anteil der halben Bildbreite und -höhe */
  private frame(aspect: number): [number, number] {
    const h = Math.min(TALL, (WIDE * aspect) / 1.5);
    return [(h * 1.5) / aspect, h];
  }

  /** Direkt nach dem Zeichnen aufrufen, solange das Bild noch im Speicher liegt. */
  after(dt: number, canvas: HTMLCanvasElement, cam: THREE.PerspectiveCamera) {
    this.wait -= dt;
    if (!this.pending) return;
    this.pending = false;
    this.wait = 0.7;
    this.sound.click();
    this.flash.classList.remove('on');
    void this.flash.offsetWidth;
    this.flash.classList.add('on');
    const [fw, fh] = this.frame(cam.aspect);
    const { best, kind, seen } = this.judge(cam, fw, fh);
    if (!kind) return this.say(seen ? 'Das Tier ist verdeckt oder nur halb im Bild.' : 'Kein Tier im Bild.');
    if (best < BIG) return this.say('Das Tier ist noch zu klein. Zoome mit dem Mausrad oder schleich näher.');
    const out = Object.assign(document.createElement('canvas'), { width: 780, height: 520 });
    const w = canvas.width * fw, h = canvas.height * fh;
    out.getContext('2d')!.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, 780, 520);
    const first = !this.book[kind].length;
    this.book[kind].unshift({ img: out.toDataURL('image/jpeg', 0.84), day: new Date().toLocaleDateString('de-CH') });
    this.book[kind].length = Math.min(KEEP, this.book[kind].length);
    let kept = true;
    try {
      localStorage.setItem(STORE, JSON.stringify(this.book));
    } catch {
      kept = false;
    }
    const wanted = this.onCatch(kind);
    if (first || wanted) this.onShot('Fotografiert', NAMES[kind][0], !first ? 'Neues Bild im Tierbuch' : this.species === 3 ? 'Dein Tierbuch ist vollständig' : `${this.species} von 3 im Tierbuch`);
    else this.say(kept ? `${NAMES[kind][0]}: neues Bild im Tierbuch.` : 'Neues Bild im Tierbuch, es bleibt aber nur bis zum Neuladen.');
  }

  /** Grösstes gut sichtbares Tier im Ausschnitt */
  private judge(cam: THREE.PerspectiveCamera, fw: number, fh: number) {
    let best = 0, kind: Kind | null = null, seen = false;
    const eye = cam.position;
    for (const h of this.wild.herds) {
      if (!h.group.visible || h.at.distanceTo(eye) > 500) continue;
      for (const b of h.beasts) {
        if (!b.a.visible) continue;
        const { x, y, z } = b.a.position;
        this.v.set(x, y, z).project(cam);
        const y0 = this.v.y;
        this.v.set(x, y + b.a.tall, z).project(cam);
        if (this.v.z > 1 || Math.abs(this.v.x) > fw * 1.05) continue;
        const size = (this.v.y - y0) / (2 * fh);
        const mid = (this.v.y + y0) / 2;
        if (Math.abs(mid) > fh) continue;
        seen = true;
        if (Math.abs(this.v.x) > fw * 0.93 || Math.abs(mid) > fh * 0.9 || !this.clear(eye, x, y + b.a.tall * 0.7, z)) continue;
        if (size > best || !kind) { best = Math.max(best, size); kind = h.kind; }
      }
    }
    return { best, kind, seen };
  }

  private clear(eye: THREE.Vector3, x: number, y: number, z: number) {
    const n = Math.ceil(Math.hypot(x - eye.x, z - eye.z) / 2);
    for (let i = 1; i < n; i++) {
      const f = i / n;
      if (eye.y + (y - eye.y) * f < this.world.height(eye.x + (x - eye.x) * f, eye.z + (z - eye.z) * f)) return false;
    }
    return true;
  }

  /** Füllt das Tierbuch */
  fill(root: HTMLElement) {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Node[]) => {
      const e = Object.assign(document.createElement(tag), props);
      e.append(...kids);
      return e;
    };
    root.replaceChildren(
      ...PAGES.map(([kind, latin, text]) => {
        const shots = this.book[kind], name = NAMES[kind][0];
        const page = el('section');
        if (shots.length) {
          const big = el('img', { src: shots[0].img, alt: `Dein Bild: ${name}` });
          const day = el('figcaption', { textContent: shots[0].day });
          page.append(el('figure', {}, big, day));
          if (shots.length > 1) {
            page.append(el('div', { className: 'more-shots' }, ...shots.map((s, i) => {
              const b = el('button', { type: 'button', title: `Bild vom ${s.day}` }, el('img', { src: s.img, alt: `${name}, Bild ${i + 1}` }));
              b.addEventListener('click', () => { big.src = s.img; day.textContent = s.day; });
              return b;
            })));
          }
        } else page.append(el('p', { className: 'blank', textContent: WHERE[kind] }));
        page.append(el('h3', { textContent: name }), el('p', { className: 'latin', textContent: latin }), el('p', { textContent: text }));
        return page;
      }),
    );
  }
}
