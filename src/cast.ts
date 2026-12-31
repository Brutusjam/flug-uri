import * as THREE from 'three';
import { Animal } from './animal';
import { shared } from './shaders';

const SPAN = 42;

/** Schatten der Tiere: einmal je Bild ihr Umriss aus Sicht der Sonne. Boden und Gras lesen ihn dort, wo er hinfällt. */
export class Cast {
  private readonly cam = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 1, 400);
  private readonly target = new THREE.WebGLRenderTarget(2048, 2048, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false });
  private readonly ink = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    depthTest: false,
    vertexShader: `#include <skinning_pars_vertex>
void main() {
  #include <skinbase_vertex>
  vec3 transformed = position;
  #include <skinning_vertex>
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(transformed, 1.);
}`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
  });
  private readonly v = new THREE.Vector3();

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    this.cam.layers.set(1);
    this.target.texture.minFilter = this.target.texture.magFilter = THREE.LinearFilter;
    shared.tCast.value = this.target.texture;
  }

  /** Vor dem Bild aufrufen, wenn sich alle Tiere bewegt haben */
  update() {
    // steht das Spiel still, bleibt das letzte Tier massgebend
    const { at } = Animal.focus, d = Math.min(Animal.focus.d, at.distanceTo(shared.uCam.value)), sun = shared.uSun.value, { cam, renderer, scene, v } = this;
    // weit weg oder bei tiefer Sonne bleibt nur das Licht der Landschaft
    const on = smooth(d, 420, 300) * smooth(sun.y, 0.06, 0.16);
    Animal.focus.d = Infinity;
    shared.uCastOn.value = on;
    if (!on) return;
    cam.position.copy(at).addScaledVector(sun, 200);
    cam.up.set(0, 1, 0);
    cam.lookAt(at);
    cam.updateMatrixWorld();
    // auf ganze Bildpunkte rücken, damit die Ränder nicht flimmern
    const px = (2 * SPAN) / this.target.width;
    v.copy(cam.position).applyQuaternion(cam.quaternion.clone().invert());
    cam.translateX(Math.round(v.x / px) * px - v.x);
    cam.translateY(Math.round(v.y / px) * px - v.y);
    cam.updateMatrixWorld();
    shared.uCast.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const alpha = renderer.getClearAlpha();
    scene.overrideMaterial = this.ink;
    renderer.setRenderTarget(this.target);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(alpha);
    scene.overrideMaterial = null;
  }
}
const smooth = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
