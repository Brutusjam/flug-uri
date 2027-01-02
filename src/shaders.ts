import * as THREE from 'three';
import { LIGHT, SUN } from './world';

/** Kachelbares Rauschen: R = mehrere Oktaven (16 Zellen), G = eine Oktave (64 Zellen), B = zweites Muster wie R */
function noiseTexture() {
  const N = 512;
  let seed = 12345;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lattice = (n: number) => {
    const g = Float32Array.from({ length: n * n }, rnd);
    return (x: number, y: number) => {
      const i = Math.floor(x), j = Math.floor(y);
      let a = x - i, b = y - j;
      a = a * a * (3 - 2 * a);
      b = b * b * (3 - 2 * b);
      const at = (p: number, q: number) => g[(q % n) * n + (p % n)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const oct = () => [16, 32, 64, 128, 256].map((n) => ({ n, f: lattice(n) }));
  const A = oct(), B = oct(), C = lattice(64);
  const data = new Uint8Array(N * N * 4);
  const fbm = (o: typeof A, x: number, y: number) => o.reduce((s, { n, f }, i) => s + f((x * n) / N, (y * n) / N) * 0.5 ** (i + 1), 0);
  for (let j = 0, k = 0; j < N; j++)
    for (let i = 0; i < N; i++, k += 4) {
      data[k] = fbm(A, i, j) * 255;
      data[k + 1] = C((i * 64) / N, (j * 64) / N) * 255;
      data[k + 2] = fbm(B, i, j) * 255;
      data[k + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Von allen Materialien geteilte Werte */
export const shared = {
  uSun: { value: SUN.clone() },
  /** Höhe der Sonne im Bogenmass, 0 = Westen bis 1 = Osten */
  uSunAt: { value: new THREE.Vector2(LIGHT.el, 0) },
  /** Sonnen- und Schattenlicht als Anteil am Mittag */
  uKey: { value: new THREE.Vector3(1, 1, 1) },
  uAmb: { value: new THREE.Vector3(1, 1, 1) },
  uSkyLow: { value: new THREE.Vector3() },
  uSkyMid: { value: new THREE.Vector3() },
  uSkyTop: { value: new THREE.Vector3() },
  uSkySun: { value: new THREE.Vector3() },
  uHazeHi: { value: new THREE.Vector3() },
  uHazeLo: { value: new THREE.Vector3() },
  uHazeSun: { value: new THREE.Vector3() },
  uCloudA: { value: new THREE.Vector3() },
  uCloudB: { value: new THREE.Vector3() },
  /** Dunst, Dichte und Obergrenze des Talnebels, Wolkendecke */
  uAir: { value: new THREE.Vector4(1, 0, 790, 0) },
  /** Wie weich die Oberseite des Nebels ausläuft, in Metern */
  uSoft: { value: 26 },
  /** Sterne, sichtbare Sonnenscheibe, Regenbogen, Föhn */
  uSkyFx: { value: new THREE.Vector4(0, 1, 0, 0) },
  /** Schneegrenze, Nässe, Wind, Licht in den Fenstern */
  uGround: { value: new THREE.Vector4(3200, 0, 1, 0) },
  uCam: { value: new THREE.Vector3() },
  uT: { value: 0 },
  uNoise: { value: noiseTexture() as THREE.Texture },
  /** Weiche Schatten unter Figur und Adler: x, z, Radius, Stärke */
  uBlob: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  /** Sparsame Stufe: 1 = weniger Aufwand beim Wasser. Sichtweite der Bäume als Anteil */
  uLean: { value: 0 },
  uReach: { value: 1 },
  /** Nahkarte der Wege: Mitte x, z, halbe Breite, 1 = aktiv */
  uDetail: { value: new THREE.Vector4(0, 0, 1, 0) },
  tDetail: { value: null as THREE.Texture | null },
  /** Schattenbild der Tiere, seine Lage und Stärke */
  tCast: { value: null as THREE.Texture | null },
  uCast: { value: new THREE.Matrix4() },
  uCastOn: { value: 0 },
};

/** Schatten der Tiere an einem Punkt am Boden, 0 bis 1 */
export const castShadow = /* glsl */ `
uniform sampler2D tCast; uniform mat4 uCast; uniform float uCastOn;
float umbra(vec3 p) {
  if (uCastOn <= 0.) return 0.;
  vec2 u = (uCast * vec4(p, 1.)).xy;
  float edge = 1. - smoothstep(.85, 1., max(abs(u.x), abs(u.y)));
  if (edge <= 0.) return 0.;
  u = u * .5 + .5;
  const float r = .0007;
  float s = textureLod(tCast, u, 0.).r + textureLod(tCast, u + vec2(r, r * .4), 0.).r + textureLod(tCast, u + vec2(-r * .4, r), 0.).r + textureLod(tCast, u - vec2(r, r * .4), 0.).r + textureLod(tCast, u - vec2(-r * .4, r), 0.).r;
  return s * .2 * edge * uCastOn;
}
`;

export const common = /* glsl */ `
uniform vec3 uSun, uCam, uKey, uAmb, uSkyLow, uSkyMid, uSkyTop, uSkySun, uHazeHi, uHazeLo, uHazeSun, uCloudA, uCloudB;
uniform vec4 uAir, uSkyFx, uGround;
uniform vec2 uSunAt;
uniform float uT, uSoft;
uniform sampler2D uNoise;
float fbm(vec2 p) { return texture2D(uNoise, p / 16.).r; }
float fbmB(vec2 p) { return texture2D(uNoise, p / 16.).b; }
float ns(vec2 p) { return texture2D(uNoise, p / 64.).g; }

vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.);
  vec3 c = mix(uSkyLow, uSkyMid, smoothstep(0., .16, y));
  c = mix(c, uSkyTop, smoothstep(.10, .62, y));
  return c + uSkySun * pow(max(dot(d, uSun), 0.), 6.);
}
// 1 = in der Sonne, 0 = im Schatten der Berge; h ist die Höhe des Horizonts im Westen und Osten
float sunlight(vec2 h) { return clamp((uSunAt.x - mix(h.x, h.y, uSunAt.y) * 1.5707963 + .013) / .04, 0., 1.); }
// Talnebel: Schicht mit weicher Obergrenze, entlang des Blicks aufsummiert
float layer(float y) { float k = (y - uAir.z) / uSoft; return k > 12. ? 0. : k < -12. ? k * uSoft : -uSoft * log(1. + exp(-k)); }
vec3 fog(vec3 c, vec3 v, float d) {
  float dy = abs(v.y) < .5 ? .5 : v.y;
  float a = 1. - exp(-uAir.y * d * max((layer(uCam.y + dy) - layer(uCam.y)) / dy, 0.));
  // Oberseite des Nebelmeers: sanfte Wogen
  vec3 top = uCam + v * clamp((uAir.z - uCam.y) / dy, 0., 1.);
  float w = fbm(top.xz * .0016 + uT * .0025) * .65 + fbmB(top.xz * .0052 - uT * .004) * .35;
  float over = smoothstep(uAir.z - 40., uAir.z + 60., uCam.y);
  vec3 f = mix(mix(uHazeLo, uCloudB, .55), mix(uCloudA, uCloudB, smoothstep(.40, .60, w)), over);
  return mix(c, f, a * .985);
}
// Dunst: in der Tiefe dichter, gegen die Sonne wärmer
vec3 haze(vec3 c, vec3 p) {
  vec3 v = p - uCam;
  float d = length(v);
  float lo = exp(-max(p.y - 430., 0.) / 1700.);
  float x = d / 14000.;
  float f = 1. - exp(-x * sqrt(sqrt(x)) * (.42 + .75 * lo) * uAir.x);
  vec3 hc = mix(uHazeHi, uHazeLo, lo * .75);
  float s = max(dot(normalize(v.xz), normalize(uSun.xz)), 0.);
  hc += uHazeSun * s * s;
  c = mix(c, hc, clamp(f, 0., .94));
  return uAir.y > 0. ? fog(c, v, d) : c;
}
// Zwei weiche Lichtstufen mit kühlem Schatten
vec3 lit(vec3 a, float n, float s) {
  float k = smoothstep(-.02, .16, n) * s;
  float hi = smoothstep(.55, .72, n) * s;
  vec3 shade = (a * vec3(.44, .58, .78) + vec3(.012, .03, .055)) * uAmb;
  return mix(shade, a * vec3(1.13, 1.07, .88) * uKey, k * .92) + a * vec3(.16, .13, .03) * uKey * hi;
}
float cloudShadow(vec2 p) { return mix(.52, 1., smoothstep(.40, .50, 1. - fbmB((p + vec2(uT * 9., uT * 4.)) * .00042 + vec2(3.7, 9.1)))); }
vec3 finish(vec3 c) {
  c = clamp(c, 0., 1.);
  return mix(c, c * c * (3. - 2. * c), .10);
}
// Wiesenfarbe, gemeinsam für Boden und Grashalme
vec3 meadow(vec2 q, float y, float up) {
  float big = fbm(q * .0011), mid = fbm(q * .006 + 7.);
  vec3 g = mix(vec3(.45, .63, .29), vec3(.66, .73, .35), smoothstep(.38, .62, big * .6 + mid * .4));
  g = mix(g, vec3(.35, .55, .30), smoothstep(.55, .7, mid) * .5);
  // Felder im Talboden
  float plain = smoothstep(.985, .998, up) * (1. - smoothstep(650., 900., y));
  vec2 r = mat2(.94, .34, -.34, .94) * q;
  vec2 cell = floor(r / vec2(95., 190.) + vec2(0., .5 * mod(floor(r.x / 95.), 2.)));
  float cr = ns(cell * 7.31 + .5);
  vec3 field = mix(vec3(.47, .66, .31), vec3(.79, .78, .43), clamp(step(.62, cr) * .7 + cr * .25, 0., 1.));
  g = mix(g, field, plain * .75);
  // Alpweiden
  return mix(g, vec3(.66, .68, .33), smoothstep(1500., 2100., y + big * 500. - 250.));
}
`;
