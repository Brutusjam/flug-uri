import * as THREE from 'three';
import { common, shared } from './shaders';

/** Himmel mit gemalten Quellwolken, nahtlos rundum. */
export function createSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.)).xyww; }`,
    fragmentShader: common + /* glsl */ `
varying vec3 vD;
float az; // Anteil am Vollkreis
float n(float k, float dk, float y, float s) { return textureLod(uNoise, vec2((az + dk) * k + s, y / 16. + s * .37), 0.).r; }
float cloud(vec2 o, float el, float i, float th) {
  float k = floor(1.5 + i * .5), kb = 2. + i * 1.4, kp = floor(5. + i * 2.8), s = i * .31 + .13;
  float top = th * smoothstep(.38, .72, n(k, o.x, 0., s)) * (.55 + .9 * n(floor(kb), o.x, 3., s + .2));
  float puff = (n(kp, o.x, (el + o.y) * (4.2 + i * 2.4) * 4., s) - .5) * th * .75;
  return top + puff - el - o.y;
}
void main() {
  vec3 D = normalize(vD);
  vec3 c = skyColor(D);
  az = atan(D.x, D.z) / 6.2831853 + uT * .00012;
  float el = asin(D.y);
  if (el > .15) {
    vec2 p = D.xz / (D.y + .12);
    float ci = fbm(p * vec2(1.1, 3.4) + uT * .002);
    c = mix(c, vec3(.97, .98, .96), smoothstep(.56, .75, ci) * smoothstep(.2, .45, el) * .5);
  }
  if (el < .75) for (int j = 0; j < 4; j++) {
    float i = float(3 - j), th = .235 - i * .050, u = el - (.115 - i * .024);
    float v = cloud(vec2(0.), u, i, th);
    float edge = smoothstep(-.035, .03, u + (n(2., 0., i, .4) - .5) * .05);
    float cover = smoothstep(0., .010, v) * edge;
    if (cover < .004) continue;
    float kf = floor(4. + i * 2.4), ky = (4.2 + i * 2.4) * 3.6;
    float b0 = n(kf, 0., u * ky, .7), b1 = n(kf, -.0019, (u + .020) * ky, .7);
    float light = smoothstep(.050, -.02, cloud(vec2(-.0025, .024), u, i, th));
    vec3 cc = mix(vec3(.74, .85, .91), vec3(1., .985, .94), max(light, smoothstep(.02, .09, b0 - b1) * .65));
    cc = mix(cc, vec3(.86, .92, .92), smoothstep(.07, .0, u) * .7);
    c = mix(c, cc, cover * (.95 - .10 * i));
  }
  gl_FragColor = vec4(finish(c), 1.);
}`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = 3; // ganz am Schluss, nur wo noch nichts steht
  return m;
}
