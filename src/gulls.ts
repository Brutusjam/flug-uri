import * as THREE from 'three';
import { instanced, random, TriangleSoup, type V3 } from './mesh';
import { common, shared } from './shaders';

const COUNT = 36;
const WHITE: V3 = [0.99, 0.98, 0.95], GREY: V3 = [0.8, 0.85, 0.89], DARK: V3 = [0.16, 0.18, 0.22], BEAK: V3 = [0.96, 0.66, 0.16];

/** Eine Möwe mit 1 m Spannweite, Schnabel nach -z */
function gull() {
  const s = new TriangleSoup(), up: V3 = [0, 1, 0];
  const m = (x: number, y: number, z: number, a: number, b: number, c: number) => new THREE.Matrix4().makeScale(a, b, c).setPosition(x, y, z);
  s.add(new THREE.SphereGeometry(1, 8, 6), m(0, 0, 0, 0.055, 0.05, 0.2), WHITE);
  s.add(new THREE.SphereGeometry(1, 8, 6), m(0, 0.02, -0.19, 0.04, 0.04, 0.055), WHITE);
  s.add(new THREE.ConeGeometry(0.014, 0.07, 5), new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.012, -0.265), BEAK);
  s.quad([-0.02, 0, 0.16], [0.02, 0, 0.16], [0.065, 0, 0.3], [-0.065, 0, 0.3], up, WHITE);
  for (const k of [1, -1]) {
    // Arm, Hand und dunkle Spitze
    s.quad([0.03 * k, 0.02, -0.1], [0.24 * k, 0.02, -0.14], [0.24 * k, 0.02, 0.02], [0.03 * k, 0.02, 0.09], up, GREY);
    s.quad([0.24 * k, 0.02, -0.14], [0.41 * k, 0.02, -0.07], [0.4 * k, 0.02, 0.03], [0.24 * k, 0.02, 0.02], up, WHITE);
    s.tri([0.41 * k, 0.02, -0.07], [0.5 * k, 0.02, 0.03], [0.4 * k, 0.02, 0.03], up, up, up, DARK);
  }
  return s.attributes();
}

/**
 * Möwenschwarm, der über einer Stelle im See kreist. In der Ferne werden die
 * Vögel grösser gezeichnet, damit man den Schwarm auch von hoch oben erkennt.
 */
export class Gulls extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  /** 0 = kreisen, 1 = auseinandergeflogen */
  private away = 1;

  constructor() {
    const rnd = random(41), ring = new Float32Array(COUNT * 4), own = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      const h = i / (COUNT - 1);
      // Radius, Höhe, Anfang und Tempo der Kreisbahn
      ring.set([30 + h * 55 + rnd() * 30, 18 + h * 190 + rnd() * 14, rnd() * 6.283, (0.15 + rnd() * 0.09) * (rnd() < 0.15 ? -1 : 1)], i * 4);
      own.set([0.85 + rnd() * 0.35, rnd() * 20], i * 2);
    }
    const geometry = instanced(gull(), { ring: new THREE.InstancedBufferAttribute(ring, 4), own: new THREE.InstancedBufferAttribute(own, 2) });
    geometry.instanceCount = COUNT;
    super(geometry, new THREE.ShaderMaterial({
      uniforms: { ...shared, uAway: { value: 1 } },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
attribute vec3 color; attribute vec4 ring; attribute vec2 own;
uniform vec3 uCam; uniform float uT, uAway;
varying vec3 vP, vN, vC;
void main() {
  float a = ring.z + uT * ring.w, turn = sign(ring.w);
  vec3 c = vec3(modelMatrix[3]) + vec3(cos(a), 0., sin(a)) * ring.x * (1. + uAway * 5.);
  c.y += ring.y + sin(uT * .5 + own.y) * 4. + uAway * 90.;
  float d = distance(c, uCam);
  float size = own.x * max(4., min(d, 3200.) * .0165) * (1. - smoothstep(2900., 3900., d)) * (1. - smoothstep(.5, 1., uAway));
  // mal schlagen, mal gleiten
  float beat = smoothstep(-.1, .5, sin(uT * .8 + own.y * 3.));
  vec3 p = position;
  float w = abs(p.x);
  p.y += w * (.16 + sin(uT * 8. + own.y * 7.) * .55 * beat) - w * w * .35;
  // in die Kurve legen, dann in Flugrichtung drehen
  float b = .42 * turn, cb = cos(b), sb = sin(b);
  p.xy = vec2(p.x * cb + p.y * sb, p.y * cb - p.x * sb);
  vec3 n = vec3(normal.x * cb + normal.y * sb, normal.y * cb - normal.x * sb, normal.z);
  vec3 f = vec3(-sin(a), 0., cos(a)) * turn, r = vec3(-f.z, 0., f.x);
  vec3 q = c + (r * p.x + vec3(0., p.y, 0.) - f * p.z) * size;
  vP = q; vN = r * n.x + vec3(0., n.y, 0.) - f * n.z; vC = color;
  gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
}`,
      fragmentShader: common + /* glsl */ `
varying vec3 vP, vN, vC;
void main() {
  float k = smoothstep(-.1, .5, dot(normalize(vN), uSun));
  vec3 c = vC * mix(max(vec3(.74, .80, .88) * uAmb, vec3(.34)), max(vec3(1.1, 1.06, .97) * uKey, vec3(.42)), k);
  // weniger Dunst als üblich, damit der Schwarm in der Ferne hell bleibt
  gl_FragColor = vec4(finish(mix(c, haze(c, vP), .5)), 1.);
}`,
    }));
    this.frustumCulled = false;
    this.visible = false;
  }

  /** Beginnt über `p` zu kreisen */
  gather(p: THREE.Vector3) {
    this.position.copy(p);
    this.updateMatrixWorld();
    this.away = 0;
  }

  /** `stay`: weiter kreisen, sonst fliegt der Schwarm davon */
  animate(dt: number, stay: boolean) {
    this.away = stay ? 0 : Math.min(1, this.away + dt / 7);
    this.material.uniforms.uAway.value = this.away;
    this.visible = this.away < 1;
  }
}
