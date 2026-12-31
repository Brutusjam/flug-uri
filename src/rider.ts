import * as THREE from 'three';
import { Figure, INA, JULIAN } from './figure';
import { shared } from './shaders';
import { SUN } from './world';

const STORE = 'uri-figur';
const LOOKS = { ina: INA, julian: JULIAN };
type Name = keyof typeof LOOKS;

/** Auswahl der Figur im Menü: Ina oder Julian. Der Browser merkt sich die Wahl. */
export class Rider {
  private readonly figures = {} as Record<Name, Figure>;
  private name: Name = 'ina';

  constructor(renderer: THREE.WebGLRenderer, box: HTMLElement) {
    try {
      if (localStorage.getItem(STORE) === 'julian') this.name = 'julian';
    } catch { /* ohne Speicher beginnt Ina */ }
    for (const name of Object.keys(LOOKS) as Name[]) {
      const figure = (this.figures[name] = new Figure(LOOKS[name]));
      const input = box.querySelector<HTMLInputElement>(`input[value=${name}]`)!;
      portrait(renderer, figure, box.querySelector(`input[value=${name}] ~ canvas`)!);
      input.checked = name === this.name;
      input.addEventListener('change', () => this.pick(name));
    }
  }

  get figure() {
    return this.figures[this.name];
  }

  private pick(name: Name) {
    const old = this.figure;
    this.name = name;
    // Die neue Figur nimmt den Platz der alten ein, auf dem Adler oder am Boden
    if (old !== this.figure && old.parent) {
      old.parent.add(this.figure);
      old.removeFromParent();
    }
    try {
      localStorage.setItem(STORE, name);
    } catch { /* gilt dann bis zum Neuladen */ }
  }
}

/** Zeichnet das Gesicht der Figur einmal in ein kleines Bild. */
function portrait(renderer: THREE.WebGLRenderer, figure: Figure, canvas: HTMLCanvasElement) {
  const { width: w, height: h } = canvas;
  const target = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
  const scene = new THREE.Scene().add(figure);
  // Blick leicht von der Seite, Licht von vorne
  const turn = Math.atan2(SUN.x, SUN.z) + 0.55;
  const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 10);
  cam.position.set(Math.sin(turn) * 1.35, 1.36, Math.cos(turn) * 1.35);
  cam.lookAt(0, 1.33, 0);
  figure.rotation.y = turn + Math.PI - 0.3;
  figure.setLight(1);
  shared.uCam.value.copy(cam.position);
  for (let i = 0; i < 20; i++) figure.animate(0.016, { speed: 0, riding: false, airborne: false, wind: 0 });
  const alpha = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(alpha);
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = ((h - 1 - y) * w + x) * 4, to = (y * w + x) * 4, a = px[from + 3];
      for (let k = 0; k < 3; k++) image.data[to + k] = a ? (px[from + k] * 255) / a : 0;
      image.data[to + 3] = a;
    }
  ctx.putImageData(image, 0, 0);
  target.dispose();
  scene.remove(figure);
}
