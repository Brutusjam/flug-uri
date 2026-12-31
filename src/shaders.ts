import * as THREE from 'three';
import { SUN } from './world';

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
  uSun: { value: SUN },
  uCam: { value: new THREE.Vector3() },
  uT: { value: 0 },
  uNoise: { value: noiseTexture() as THREE.Texture },
};

export const common = /* glsl */ `
uniform vec3 uSun, uCam;
uniform float uT;
uniform sampler2D uNoise;
float fbm(vec2 p) { return texture2D(uNoise, p / 16.).r; }
float fbmB(vec2 p) { return texture2D(uNoise, p / 16.).b; }
float ns(vec2 p) { return texture2D(uNoise, p / 64.).g; }

vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.);
  vec3 c = mix(vec3(.93, .95, .84), vec3(.60, .84, .90), smoothstep(0., .16, y));
  c = mix(c, vec3(.22, .56, .84), smoothstep(.10, .62, y));
  return c + vec3(1., .82, .45) * (pow(max(dot(d, uSun), 0.), 6.) * .22);
}
// Dunst: in der Tiefe dichter, gegen die Sonne wärmer
vec3 haze(vec3 c, vec3 p) {
  vec3 v = p - uCam;
  float d = length(v);
  float lo = exp(-max(p.y - 430., 0.) / 1700.);
  float x = d / 14000.;
  float f = 1. - exp(-x * sqrt(sqrt(x)) * (.42 + .75 * lo));
  vec3 hc = mix(vec3(.60, .80, .88), vec3(.86, .93, .88), lo * .75);
  float s = max(dot(normalize(v.xz), normalize(uSun.xz)), 0.);
  hc += vec3(.16, .09, -.03) * s * s;
  return mix(c, hc, clamp(f, 0., .94));
}
// Zwei weiche Lichtstufen mit kühlem Schatten
vec3 lit(vec3 a, float n, float s) {
  float k = smoothstep(-.02, .16, n) * s;
  float hi = smoothstep(.55, .72, n) * s;
  vec3 shade = a * vec3(.44, .58, .78) + vec3(.012, .03, .055);
  return mix(shade, a * vec3(1.13, 1.07, .88), k * .92) + a * vec3(.16, .13, .03) * hi;
}
float cloudShadow(vec2 p) { return mix(.52, 1., smoothstep(.40, .50, 1. - fbmB((p + vec2(uT * 9., uT * 4.)) * .00042 + vec2(3.7, 9.1)))); }
vec3 finish(vec3 c) {
  c = clamp(c, 0., 1.);
  return mix(c, c * c * (3. - 2. * c), .10);
}
`;
