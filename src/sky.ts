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
    c = mix(c, uCloudB, smoothstep(.56, .75, ci) * smoothstep(.2, .45, el) * .5 * (1. - uSkyFx.w));
  }
  // Sterne und Mond
  if (uSkyFx.x > .01) {
    vec2 g = vec2(az * 220. * max(cos(el), .15), el * 36.), id = floor(g);
    float h = fract(sin(dot(id, vec2(12.99, 78.23))) * 4375.5), h2 = fract(h * 57.3);
    float tw = .75 + .25 * sin(uT * (1. + 2. * h2) + h * 60.);
    c += vec3(.9, .95, 1.) * smoothstep(.10 * (.35 + h2), 0., length(fract(g) - .5 - (vec2(h2, fract(h * 91.7)) - .5) * .6)) * step(.80, h) * tw * uSkyFx.x * uSkyFx.y * smoothstep(.02, .3, el);
    vec3 md = vec3(.525, .686, .505);
    float mo = dot(D, normalize(md));
    vec3 q = D - normalize(md);
    float disc = smoothstep(.99955, .99965, mo);
    c = mix(c, vec3(.98, .96, .86) * (.88 + .12 * smoothstep(.45, .55, ns(q.xy * 90. + 8.))), disc * uSkyFx.x * uSkyFx.y);
    c += vec3(.20, .24, .30) * pow(max(mo, 0.), 260.) * uSkyFx.x * uSkyFx.y;
  }
  // Sonnenscheibe
  if (uSkyFx.x < .5) {
    float so = dot(D, uSun);
    c = mix(c, min(vec3(1.), vec3(1., .97, .84) * (.35 + .75 * uKey)), smoothstep(.9994, .9996, so) * uSkyFx.y);
    c += uSkySun * 1.4 * pow(max(so, 0.), 180.) * uSkyFx.y;
  }
  // Föhnfische: glatte, lange Linsenwolken
  if (uSkyFx.w > .01 && el > .1 && el < .8) for (int j = 0; j < 11; j++) {
    float i = float(j), h1 = fract(i * .618 + .13), h2 = fract(i * .377 + .41), wide = .024 + .026 * h2;
    float x = (fract(az - i / 11. - h1 * .05 + .5) - .5) / wide;
    if (abs(x) > 1.) continue;
    float e0 = .20 + .34 * h1 + .012 * sin(x * 2. + i), th = (.034 + .024 * h2) * (1. - x * x) * (.85 + .3 * n(14., i * .1, i, .3));
    // zwei übereinander gestapelte Linsen, unten flach
    for (int k = 0; k < 2; k++) {
      float u = el - e0 - float(k) * (.036 + .02 * h2), t = th * (1. - .5 * float(k)) * (k == 0 ? 1. : smoothstep(.75, .3, abs(x - .1)));
      float r = u > 0. ? u / max(t, .0001) : -u / max(t * .35, .0001);
      float body = smoothstep(1., .72, r + (n(30., 0., u * 60., .6) - .5) * .25) * smoothstep(1., .8, abs(x));
      c = mix(c, mix(uCloudA, uCloudB, smoothstep(-.3, .5, u / max(t, .0001))), body * .9 * uSkyFx.w);
    }
  }
  if (el < .75) for (int j = 0; j < 4; j++) {
    float i = float(3 - j), th = .235 - i * .050, u = el - (.115 - i * .024);
    float v = cloud(vec2(0.), u, i, th);
    float edge = smoothstep(-.035, .03, u + (n(2., 0., i, .4) - .5) * .05);
    float cover = smoothstep(0., .010, v) * edge * (1. - .75 * uSkyFx.w);
    if (cover < .004) continue;
    float kf = floor(4. + i * 2.4), ky = (4.2 + i * 2.4) * 3.6;
    float b0 = n(kf, 0., u * ky, .7), b1 = n(kf, -.0019, (u + .020) * ky, .7);
    float light = smoothstep(.050, -.02, cloud(vec2(-.0025, .024), u, i, th));
    vec3 cc = mix(uCloudA, uCloudB, max(light, smoothstep(.02, .09, b0 - b1) * .65));
    cc = mix(cc, mix(uCloudA, uCloudB, .5), smoothstep(.07, .0, u) * .7);
    c = mix(c, cc, cover * (.95 - .10 * i));
  }
  // Regenbogen gegenüber der Sonne
  if (uSkyFx.z > .01) {
    float r = degrees(acos(clamp(dot(D, -uSun), -1., 1.)));
    float t = (r - 39.5) / 3.4;
    vec3 bow = clamp(vec3(1.4 - abs(t - 1.) * 2.6, 1.2 - abs(t - .55) * 2.8, 1.2 - abs(t - .12) * 2.8), 0., 1.) * smoothstep(-.35, .1, t) * smoothstep(1.35, .9, t);
    c += bow * .30 * uSkyFx.z * smoothstep(0., .06, el);
  }
  // Wolkendecke
  if (uAir.w > .01) {
    vec2 p = D.xz / (max(D.y, 0.) + .16) * .9 + uT * vec2(.010, .004);
    float w = fbm(p * 1.3) * .6 + fbmB(p * 3.1 - uT * .008) * .4;
    vec3 deck = mix(uCloudA * .90, uCloudB * .97, smoothstep(.36, .64, w));
    deck = mix(uSkyLow, deck, smoothstep(.0, .22, el));
    c = mix(c, deck, smoothstep(.62 - uAir.w * .75, 1.02 - uAir.w * .75, w) * smoothstep(.0, .5, uAir.w) * .96);
  }
  if (uAir.y > 0.) c = fog(c, D * 30000., 30000.);
  gl_FragColor = vec4(finish(c), 1.);
}`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = 3; // ganz am Schluss, nur wo noch nichts steht
  return m;
}
