import * as THREE from 'three';
import { common, shared } from './shaders';

const N = 5200, BOX = 44;

/** Regen und Schneeflocken rund um die Kamera; oberhalb der Schneegrenze fallen Flocken. */
export class Downfall extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  constructor() {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(N * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    super(g, new THREE.ShaderMaterial({
      uniforms: { ...shared },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: common + /* glsl */ `
attribute vec4 seed;
varying vec2 vQ;
varying float vA, vSnow;
void main() {
  vec3 at = seed.xyz * ${BOX.toFixed(1)};
  float wind = uGround.z;
  // zuerst als Regen fallen lassen, dann entscheiden, ob hier Schnee fällt
  float flake = step(uGround.x, uCam.y + (seed.w - .5) * 60.);
  vec3 v = flake > .5 ? vec3(1.1 * wind, -1.7 - seed.w, .5 * wind) : vec3(1.6 * wind, -15. - 5. * seed.w, .7 * wind);
  vec3 p = at + v * uT;
  if (flake > .5) p.xz += .5 * vec2(sin(uT * 1.3 + seed.w * 40.), cos(uT * 1.1 + seed.x * 40.));
  p = mod(p - uCam, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
  float d = length(p);
  vec3 dir = normalize(v), side = normalize(cross(dir, p));
  vec3 q;
  if (flake > .5) {
    vec3 r = normalize(cross(p, vec3(0., 1., 0.))), u = cross(r, normalize(p));
    q = p + (r * position.x + u * position.y) * (.028 + .03 * seed.w + d * .0012);
  } else q = p + side * position.x * (.006 + d * .0011) + dir * position.y * (.32 + .25 * seed.w);
  vQ = position.xy;
  vSnow = flake;
  vA = smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 3).toFixed(1)}, d) * (flake > .5 ? smoothstep(4., 8., d) : smoothstep(1.2, 3., d));
  gl_Position = projectionMatrix * viewMatrix * vec4(uCam + q, 1.);
}`,
      fragmentShader: common + /* glsl */ `
varying vec2 vQ;
varying float vA, vSnow;
void main() {
  float a = vSnow > .5 ? smoothstep(1., .55, length(vQ)) * .92 : smoothstep(1., .2, abs(vQ.x)) * smoothstep(1., .3, abs(vQ.y)) * .40;
  vec3 c = vSnow > .5 ? vec3(.95, .98, 1.) * max(uCloudB * 1.12, uAmb * .72) : mix(uSkyMid, vec3(1.) * max(uAmb.g, .3), .45) * 1.12;
  gl_FragColor = vec4(min(c, 1.), a * vA);
}`,
    }));
    this.frustumCulled = false;
    this.renderOrder = 5;
    this.visible = false;
  }
  set amount(v: number) {
    this.visible = v > 0.01;
    this.geometry.instanceCount = Math.floor(N * Math.min(1, v) * (shared.uLean.value ? 0.5 : 1));
  }
}

/** Ein gemalter Blitz in der Ferne */
export class Bolt extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  private life = 0;
  constructor() {
    super(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.97, 0.82), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    this.material.toneMapped = false;
    this.renderOrder = 4;
    this.frustumCulled = false;
    this.visible = false;
  }
  strike(eye: THREE.Vector3, forward: THREE.Vector3, far: number, ground: (x: number, z: number) => number) {
    const a = Math.atan2(forward.x, forward.z) + (Math.random() - 0.5) * 1.1, x0 = eye.x + Math.sin(a) * far, z0 = eye.z + Math.cos(a) * far;
    const sx = Math.cos(a), sz = -Math.sin(a), bottom = ground(x0, z0), p: number[] = [];
    const path = (x: number, y: number, end: number, wide: number) => {
      const steps = 13, h = (y - end) / steps;
      for (let i = 0; i < steps; i++) {
        const nx = x + (Math.random() - 0.5) * h * 1.5, ny = y - h, w = wide * (1 - (i / steps) * 0.6), v = wide * (1 - ((i + 1) / steps) * 0.6);
        const at = (u: number, q: number) => [x0 + sx * u, q, z0 + sz * u];
        p.push(...at(x - w, y), ...at(x + w, y), ...at(nx + v, ny), ...at(x - w, y), ...at(nx + v, ny), ...at(nx - v, ny));
        if (wide > far * 0.0012 && i > 2 && Math.random() < 0.25) path(nx, ny, ny - (ny - end) * (0.3 + Math.random() * 0.3), wide * 0.45);
        x = nx; y = ny;
      }
    };
    path(0, Math.max(bottom + 900, eye.y + far * 0.42), bottom, far * 0.0024);
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.life = 0.42;
  }
  animate(dt: number) {
    this.life -= dt;
    this.visible = this.life > 0;
    this.material.opacity = Math.min(1, Math.max(0, this.life / 0.25));
  }
}
