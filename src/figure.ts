import * as THREE from 'three';
import { TriangleSoup, type V3 } from './mesh';
import { common, shared } from './shaders';

export interface Look {
  skin: V3; hair: V3; hairLight: V3; jacket: V3; trim: V3; trousers: V3; boots: V3;
  /** Langes Haar mit Haarreif */
  long?: boolean;
  pack?: boolean;
}
const PACK: V3 = [0.36, 0.43, 0.29];
const MAT: V3 = [0.87, 0.68, 0.3];

/** Das Mädchen: lange braune Haare, Wanderkleider, Rucksack */
export const GIRL: Look = {
  skin: [0.93, 0.72, 0.58], hair: [0.36, 0.21, 0.13], hairLight: [0.45, 0.27, 0.16], jacket: [0.8, 0.3, 0.2],
  trim: [0.95, 0.88, 0.72], trousers: [0.2, 0.27, 0.37], boots: [0.4, 0.26, 0.17], long: true, pack: true,
};
export const CHILD: Look = {
  skin: [0.94, 0.75, 0.62], hair: [0.8, 0.58, 0.28], hairLight: [0.88, 0.67, 0.36], jacket: [0.98, 0.78, 0.2],
  trim: [0.98, 0.95, 0.86], trousers: [0.16, 0.5, 0.62], boots: [0.94, 0.75, 0.62],
};
export const PARENT: Look = {
  skin: [0.85, 0.64, 0.5], hair: [0.2, 0.14, 0.11], hairLight: [0.28, 0.19, 0.14], jacket: [0.25, 0.5, 0.62],
  trim: [0.93, 0.9, 0.8], trousers: [0.5, 0.42, 0.32], boots: [0.28, 0.2, 0.16],
};

type P3 = [number, number, number];
const at = (p: P3, scale: P3 = [1, 1, 1], rot: P3 = [0, 0, 0]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
const ball = (d = 14) => new THREE.SphereGeometry(1, d, Math.round(d * 0.7));
const tube = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 12, 1);

export const figureMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { ...shared, uLight: { value: 1 } },
    vertexShader: `attribute vec3 color; varying vec3 vP, vN, vC; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: common + /* glsl */ `
varying vec3 vP, vN, vC;
uniform float uLight;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  float l = uLight * cloudShadow(vP.xz);
  float k = smoothstep(.02, .14, dot(N, uSun)) * l;
  float rim = pow(1. - max(dot(N, V), 0.), 3.) * (.10 + .30 * k) * smoothstep(-.3, .4, N.y + .2);
  vec3 c = mix(vC * vec3(.76, .73, .80) + vec3(.01, .015, .03), vC * vec3(1.12, 1.05, .92), k) + vec3(1., .93, .75) * rim;
  gl_FragColor = vec4(finish(haze(c, vP)), 1.);
}`,
  });

export interface Pose {
  /** Tempo am Boden in m/s */
  speed: number;
  riding: boolean;
  airborne: boolean;
  /** Fahrtwind und Neigung im Flug, 0 bis 1 */
  wind: number;
  /** Arme hoch und winken, 0 bis 1 */
  wave?: number;
  /** Geduckt schleichen, 0 bis 1 */
  crouch?: number;
}

/** Bewegliche Figur, 1.50 m gross. Ursprung zwischen den Füssen, Blick nach -z. */
export class Figure extends THREE.Group {
  private readonly mat = figureMaterial();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms: [THREE.Group, THREE.Group][] = [];
  private readonly legs: [THREE.Group, THREE.Group][] = [];
  private readonly hair: THREE.Group[] = [];
  private phase = 0;
  private clock = 0;
  private stride = 0;
  private ride = 0;
  private air = 0;
  private blow = 0;
  private hail = 0;
  private duck = 0;

  constructor(look: Look) {
    super();
    const { skin: SKIN, hair: HAIR, hairLight: HAIR_LIGHT, jacket: JACKET, trim: TRIM, trousers: TROUSERS, boots: BOOTS } = look;
    const mesh = (s: TriangleSoup, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(s.geometry(), this.mat);
      m.frustumCulled = false;
      parent.add(m);
    };
    this.hips.position.y = 0.72;
    this.add(this.hips);
    mesh(new TriangleSoup().add(ball(), at([0, 0.01, 0], [0.135, 0.1, 0.1]), TROUSERS), this.hips);

    // Oberkörper: Jacke mit hellem Saum, Rucksack mit Matte
    this.torso.position.y = 0.04;
    this.hips.add(this.torso);
    const t = new TriangleSoup();
    t.add(tube(0.125, 0.165, 0.36), at([0, 0.16, 0], [1, 1, 0.76]), JACKET);
    t.add(ball(), at([0, 0.335, 0], [0.142, 0.07, 0.1]), JACKET);
    t.add(tube(0.168, 0.17, 0.035), at([0, -0.015, 0], [1, 1, 0.78]), TRIM);
    t.add(tube(0.055, 0.075, 0.07), at([0, 0.4, 0]), TRIM);
    t.add(tube(0.04, 0.045, 0.1), at([0, 0.43, 0]), SKIN);
    t.add(new THREE.BoxGeometry(0.018, 0.33, 0.012), at([0, 0.17, -0.117], [1, 1, 1], [-0.08, 0, 0]), TRIM);
    if (look.pack) {
    t.add(ball(10), at([0, 0.17, 0.165], [0.125, 0.165, 0.085]), PACK);
    t.add(ball(10), at([0, 0.09, 0.235], [0.085, 0.075, 0.045]), PACK);
    t.add(tube(0.05, 0.05, 0.3), at([0, -0.03, 0.17], [1, 1, 1], [0, 0, Math.PI / 2]), MAT);
    for (const k of [1, -1]) t.add(new THREE.TorusGeometry(0.13, 0.014, 6, 14, Math.PI), at([0.085 * k, 0.21, 0.02], [1, 1.12, 1], [0, Math.PI / 2, 0]), BOOTS);
    }
    mesh(t, this.torso);

    // Kopf
    this.head.position.y = 0.47;
    this.torso.add(this.head);
    const h = new TriangleSoup();
    h.add(ball(18), at([0, 0.115, -0.005], [0.112, 0.128, 0.115]), SKIN);
    h.add(ball(8), at([0, 0.095, -0.121], [0.012, 0.014, 0.014]), SKIN);
    for (const k of [1, -1]) {
      h.add(ball(10), at([0.042 * k, 0.118, -0.108], [0.017, 0.024, 0.008], [0, -0.35 * k, 0]), [0.98, 0.97, 0.94]);
      h.add(ball(10), at([0.041 * k, 0.116, -0.1135], [0.0115, 0.018, 0.006], [0, -0.35 * k, 0]), [0.24, 0.15, 0.1]);
      h.add(ball(6), at([0.037 * k, 0.123, -0.1185], [0.004, 0.005, 0.002]), [1, 1, 1]);
      h.add(new THREE.BoxGeometry(0.032, 0.006, 0.006), at([0.043 * k, 0.153, -0.109], [1, 1, 1], [0, -0.35 * k, 0.12 * k]), HAIR);
      h.add(ball(8), at([0.064 * k, 0.082, -0.093], [0.018, 0.011, 0.007], [0, -0.6 * k, 0]), [0.93, 0.58, 0.48]);
    }
    h.add(ball(8), at([0, 0.056, -0.108], [0.018, 0.0045, 0.006]), [0.72, 0.33, 0.29]);
    // Haarkappe, Stirnfransen und Strähnen vor den Schultern
    h.add(ball(18), at([0, 0.143, 0.022], [0.13, 0.13, 0.126]), HAIR);
    h.add(ball(12), at([0, 0.09, 0.055], [0.123, 0.135, 0.09]), HAIR);
    for (let i = -3; i <= 3; i++) h.add(ball(8), at([i * 0.029, 0.2 - Math.abs(i) * 0.012, -0.088 + Math.abs(i) * 0.012], [0.024, 0.042, 0.018], [0.35, 0, -i * 0.16]), i % 2 ? HAIR_LIGHT : HAIR);
    if (look.long) for (const k of [1, -1]) {
      h.add(ball(10), at([0.112 * k, 0.05, -0.02], [0.024, 0.15, 0.036], [0, 0, 0.05 * k]), HAIR);
      h.add(ball(10), at([0.108 * k, -0.09, -0.045], [0.02, 0.1, 0.026], [0.12, 0, -0.08 * k]), HAIR_LIGHT);
    }
    if (look.long) h.add(new THREE.TorusGeometry(0.132, 0.011, 6, 24, Math.PI), at([0, 0.13, -0.005], [1, 1.06, 1], [-0.25, 0, 0]), JACKET); // Haarreif
    mesh(h, this.head);

    // Langes Haar: Kette aus Gliedern, schwingt nach
    let parent: THREE.Object3D = this.head;
    for (let i = 0; i < (look.long ? 5 : 0); i++) {
      const g = new THREE.Group();
      g.position.set(0, i ? -0.125 : 0.06, i ? 0 : 0.105);
      parent.add(g);
      const s = new TriangleSoup();
      const w = [0.118, 0.12, 0.112, 0.094, 0.062][i];
      s.add(ball(12), at([0, -0.065, 0], [w, 0.1, 0.046 - i * 0.004]), HAIR);
      for (const k of [-0.55, 0, 0.55]) s.add(ball(8), at([w * k, -0.065, 0.02 - Math.abs(k) * 0.012], [w * 0.24, 0.098, 0.03 - i * 0.002]), k ? HAIR_LIGHT : HAIR);
      mesh(s, g);
      this.hair.push(g);
      parent = g;
    }

    for (const k of [1, -1]) {
      const upper = new THREE.Group(), lower = new THREE.Group();
      upper.position.set(0.155 * k, 0.335, 0);
      lower.position.y = -0.21;
      upper.add(lower);
      this.torso.add(upper);
      mesh(new TriangleSoup().add(ball(10), at([0, 0, 0], [0.052, 0.052, 0.052]), JACKET).add(tube(0.05, 0.043, 0.21), at([0, -0.105, 0]), JACKET), upper);
      mesh(
        new TriangleSoup()
          .add(ball(10), at([0, 0, 0], [0.043, 0.043, 0.043]), JACKET)
          .add(tube(0.042, 0.04, 0.17), at([0, -0.085, 0]), JACKET)
          .add(tube(0.043, 0.043, 0.026), at([0, -0.168, 0]), TRIM)
          .add(ball(10), at([0, -0.215, -0.005], [0.031, 0.045, 0.036]), SKIN)
          .add(ball(6), at([-0.026 * k, -0.2, -0.02], [0.012, 0.026, 0.013]), SKIN),
        lower,
      );
      this.arms.push([upper, lower]);

      const thigh = new THREE.Group(), shin = new THREE.Group();
      thigh.position.set(0.075 * k, -0.02, 0);
      shin.position.y = -0.33;
      thigh.add(shin);
      this.hips.add(thigh);
      mesh(new TriangleSoup().add(ball(10), at([0, -0.01, 0], [0.075, 0.075, 0.08]), TROUSERS).add(tube(0.072, 0.054, 0.33), at([0, -0.165, 0]), TROUSERS), thigh);
      mesh(
        new TriangleSoup()
          .add(ball(10), at([0, 0, 0], [0.054, 0.054, 0.056]), TROUSERS)
          .add(tube(0.053, 0.046, 0.17), at([0, -0.085, 0]), TROUSERS)
          .add(tube(0.058, 0.056, 0.035), at([0, -0.175, 0]), TRIM)
          .add(tube(0.054, 0.052, 0.13), at([0, -0.25, 0]), BOOTS)
          .add(ball(10), at([0, -0.318, -0.035], [0.055, 0.047, 0.1]), BOOTS)
          .add(new THREE.BoxGeometry(0.1, 0.022, 0.19), at([0, -0.358, -0.035]), [0.24, 0.17, 0.13]),
        shin,
      );
      this.legs.push([thigh, shin]);
    }
  }

  setLight(v: number) {
    this.mat.uniforms.uLight.value = v;
  }

  animate(dt: number, p: Pose) {
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    this.clock += dt;
    this.stride += (p.speed - this.stride) * ease(10);
    this.ride += ((p.riding ? 1 : 0) - this.ride) * ease(8);
    this.air += ((p.airborne ? 1 : 0) - this.air) * ease(12);
    this.duck += ((p.crouch ?? 0) - this.duck) * ease(8);
    this.hail += ((p.wave ?? 0) - this.hail) * ease(7);
    this.blow += (Math.max(p.wind, Math.min(0.5, p.speed * 0.045)) - this.blow) * ease(4);
    const v = this.stride;
    const run = THREE.MathUtils.smoothstep(v, 4, 7.5);
    const go = Math.min(1, v / 2);
    this.phase += dt * (v < 0.1 ? 0 : 4.2 + v * 1.15);
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const { ride: R, air: A } = this;
    const mix = THREE.MathUtils.lerp;
    const breath = Math.sin(this.clock * 1.7) * 0.012;

    this.hips.position.y = 0.72 + go * (0.012 + run * 0.045) * Math.abs(c) * (1 - R) - go * 0.02 - this.duck * 0.31;
    this.hips.rotation.y = s * 0.1 * go * (1 - R);
    const lean = -(0.04 * go + 0.2 * run) * (1 - R) - R * (0.12 + p.wind * 0.35) - this.duck * 0.55;
    this.torso.rotation.set(lean + breath, -s * 0.16 * go * (1 - R), 0);
    this.head.rotation.set(-lean * 0.75, Math.sin(this.clock * 0.37) * 0.22 * (1 - go) * (1 - R), 0);

    [1, -1].forEach((k, i) => {
      const q = s * k;
      const [thigh, shin] = this.legs[i];
      const [upper, lower] = this.arms[i];
      const amp = (0.52 + run * 0.4) * go;
      const lift = Math.max(0, c * k);
      const leg = mix(q * amp + run * 0.12, 0.7 * (k > 0 ? 1 : 0.25), A);
      const knee = mix(-(0.1 * go + lift * (0.75 + run * 0.85) * go), k > 0 ? -1.1 : -0.6, A);
      thigh.rotation.set(mix(leg, 1.02, R) + this.duck * 1.25, 0, mix(0.02 * k, 0.72 * k, R));
      shin.rotation.x = mix(knee, -1.25, R) - this.duck * 2;
      const swing = mix(-q * (0.45 + run * 0.55) * go, 0.5, A);
      upper.rotation.set(mix(swing, 0.95 + p.wind * 0.2, R), 0, mix((0.13 + run * 0.08 + A * 0.7) * k, 0.12 * k, R));
      lower.rotation.x = mix(mix(0.18 + run * 1.15 * go + go * 0.12, 0.45, R), 0.35, this.hail);
      upper.rotation.x = mix(upper.rotation.x, 2.75, this.hail);
      upper.rotation.z = mix(upper.rotation.z, (0.12 + 0.3 * Math.sin(this.clock * 6 + i)) * k, this.hail);
    });

    // Haar: hängt, schwingt beim Gehen und weht im Flug nach hinten
    this.hair.forEach((g, i) => {
      const sway = Math.sin(this.clock * (2.2 + this.blow * 7) - i * 0.9) * (0.03 + this.blow * 0.13);
      const lift = this.blow * [0.75, 0.38, 0.16, 0.08, 0.04][i];
      const rest = [0.12, 0.1, 0, -0.04, -0.06][i];
      g.rotation.set(-lift - (i ? rest * 0.4 : 0.16) + sway - lean * (i ? 0 : 0.6), 0, Math.sin(this.phase - i * 0.7) * 0.045 * go + sway * 0.4);
    });
  }
}
