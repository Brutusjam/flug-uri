import * as THREE from 'three';
import { random } from './mesh';
import { common, shared } from './shaders';
import type { World } from './world';

const N = 176;
const STEP = 0.46;

/** Grasbüschel und Blumen rund um die Figur. Das Feld wandert mit, jedes Büschel bleibt am Ort. */
export class Grass extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  constructor(world: World) {
    const geo = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const rnd = random(5);
    for (let b = 0; b < 5; b++) {
      const a = rnd() * 6.283, r = rnd() * 0.2, w = 0.028 + rnd() * 0.02, h = 0.65 + rnd() * 0.35;
      const x = Math.cos(a * 3) * r, z = Math.sin(a * 3) * r, dx = Math.cos(a) * w, dz = Math.sin(a) * w;
      const lean = 0.16 + rnd() * 0.16;
      pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x - dz * lean * 14, h, z + dx * lean * 14);
    }
    const blades = pos.length / 3;
    // Blüte: kleines Kreuz an der Spitze
    for (const [x, z] of [[1, 0], [0, 1]]) pos.push(-x, 1, -z, x, 1, z, z * 0.6, 1.5, x * 0.6);
    const bloom = Float32Array.from({ length: pos.length / 3 }, (_, i) => (i >= blades ? 1 : 0));
    const cell = new Float32Array(N * N * 2);
    for (let i = 0; i < N * N; i++) cell.set([i % N, Math.floor(i / N)], i * 2);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('bloom', new THREE.BufferAttribute(bloom, 1));
    geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 2));
    geo.instanceCount = N * N;
    const { meta } = world.near;
    super(
      geo,
      new THREE.ShaderMaterial({
        uniforms: {
          ...shared,
          tHeight: { value: world.near.heightTex },
          tShade: { value: world.near.shadeTex },
          tMask: { value: world.near.maskTex },
          uGrid: { value: new THREE.Vector4(meta.x0, meta.z0, meta.step, 0) },
          uSize: { value: new THREE.Vector2(meta.w * meta.step, meta.h * meta.step) },
          uFocus: { value: new THREE.Vector3() },
          uFeet: { value: new THREE.Vector3(0, -1e4, 0) },
          uGrazed: { value: new THREE.Vector3(0, 0, 0) },
        },
        side: THREE.DoubleSide,
        vertexShader: common + /* glsl */ `
attribute vec2 cell;
attribute float bloom;
uniform highp sampler2D tHeight;
uniform sampler2D tShade, tMask, tDetail;
uniform vec4 uGrid, uDetail;
uniform vec2 uSize;
uniform vec3 uFocus, uFeet, uGrazed;
varying vec3 vP, vC;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ground(vec2 p) {
  float y;
  vec2 k = (p - uGrid.xy) / uGrid.z - .5;
  ivec2 i = ivec2(floor(k));
  vec2 f = fract(k);
  float r = texelFetch(tHeight, i + ivec2(1, 0), 0).r, b = texelFetch(tHeight, i + ivec2(0, 1), 0).r;
  if (f.x + f.y <= 1.) { float a = texelFetch(tHeight, i, 0).r; y = a + f.x * (r - a) + f.y * (b - a); }
  else { float d = texelFetch(tHeight, i + 1, 0).r; y = d + (1. - f.x) * (b - d) + (1. - f.y) * (r - d); }
  return y;
}
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  vP = vC = vec3(0.);
  vec2 id = floor(uFocus.xz / ${STEP.toFixed(2)}) + cell - ${(N / 2).toFixed(1)};
  vec2 hid = mod(id, 2048.);
  float h1 = hash(hid), h2 = hash(hid + 17.3), h3 = hash(hid + 41.7);
  vec2 p = (id + vec2(h1, h2)) * ${STEP.toFixed(2)};
  float d = length(p - uFocus.xz);
  float size = smoothstep(${((N * STEP) / 2).toFixed(1)}, ${((N * STEP) / 3.2).toFixed(1)}, d);
  if (size <= 0.) return;
  vec2 uv = (p - uGrid.xy) / uSize;
  vec4 m = textureLod(tMask, uv, 0.);
  vec4 sh = textureLod(tShade, uv, 0.);
  vec2 n = sh.xy * 2. - 1.;
  float up = sqrt(max(.02, 1. - dot(n, n)));
  vec3 dt = uDetail.w > .5 ? textureLod(tDetail, (p - uDetail.xy) / uDetail.z * .5 + .5, 0.).rgb : vec3(m.b, 0., 0.);
  if (m.a > .3 || max(dt.r, max(dt.g, dt.b)) > .3 || up < .74) return;
  if (m.r > .4 && h3 > .16) return; // im Wald nur vereinzelt
  float y = ground(p);
  if (y > 2350.) return;
  float patchy = fbm(p * .09);
  float tall = mix(.28, .62, smoothstep(.36, .62, patchy)) * mix(1., .6, smoothstep(1300., 2000., y)) * (.75 + .5 * h3) * size;
  // kurz gefressen, wo Tiere weiden
  tall *= mix(.42, 1., smoothstep(uGrazed.z * .6, uGrazed.z + .01, distance(p, uGrazed.xy)));
  float flower = step(.955 - .06 * smoothstep(.5, .62, fbmB(p * .07)), h1) * step(m.r, .4);
  vec3 q = position;
  if (bloom > .5) {
    if (flower < .5) return;
    q = vec3(q.x * .038, tall * .95 + (q.y - 1.) * .08, q.z * .038);
  } else q.y *= tall;
  float a = h2 * 6.283;
  q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz;
  float bend = q.y * q.y / max(tall, .1);
  vec2 wind = vec2(.8, .35) * (.18 + .30 * sin(uT * 1.9 + p.x * .22 + p.y * .13) + .12 * sin(uT * 4.3 + h1 * 6.));
  vec2 off = p - uFeet.xz;
  float push = smoothstep(.9, .1, length(off)) * step(abs(uFeet.y - y), 1.2);
  q.xz += bend * wind + normalize(off + .001) * push * bend * 1.6;
  q.y *= 1. - push * .55;
  vP = vec3(p.x, y - .03, p.y) + q;
  vec3 c = meadow(p, y, up);
  if (bloom > .5) c = h3 < .4 ? vec3(.98, .96, .90) : h3 < .7 ? vec3(.98, .80, .25) : h3 < .87 ? vec3(.62, .45, .85) : vec3(.92, .38, .40);
  else c *= mix(.86, 1.22, position.y) * (.94 + .12 * h3);
  float s = sh.b * cloudShadow(p) * (1. - .5 * smoothstep(.3, .6, m.r));
  vC = lit(c, dot(normalize(vec3(n.x, up, n.y)), uSun), s);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
        fragmentShader: common + `varying vec3 vP, vC; void main() { gl_FragColor = vec4(finish(haze(vC, vP)), 1.); }`,
      }),
    );
    this.frustumCulled = false;
  }

  graze(at: THREE.Vector3 | null) {
    if (at) this.material.uniforms.uGrazed.value.set(at.x, at.z, 26);
  }

  update(focus: THREE.Vector3, feet: THREE.Vector3 | null, visible: boolean) {
    this.visible = visible;
    this.material.uniforms.uFocus.value.copy(focus);
    if (feet) this.material.uniforms.uFeet.value.copy(feet);
    else this.material.uniforms.uFeet.value.y = -1e4;
  }
}
