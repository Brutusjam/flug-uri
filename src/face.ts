import * as THREE from 'three';
import type { V3 } from './mesh';
import type { Look } from './figure';
import { Sculpt, curve, gauss, mixTo, smooth, type P3 } from './sculpt';
import { common, shared } from './shaders';

/** Masse eines Gesichts in Metern, y ab der Unterkante des Kinns */
export interface Features {
  /** Augen: Höhe, halber Abstand, halbe Breite und Höhe, Radius der Iris */
  ey: number; ex: number; ew: number; eh: number; iris: number;
  brow: number; browThick: number;
  nose: number; noseOut: number;
  mouth: number; mouthWide: number; smile: number; lips: number;
  /** Breite des Unterkiefers, 1 = wie gezeichnet */
  jaw: number;
  lashes: number; freckles: number; blush: number;
}
const BOTTOM = -0.012, TALL = 0.252;

export const features = (look: Look): Features =>
  look.adult ? { ey: 0.101, ex: 0.0365, ew: 0.0168, eh: 0.0092, iris: 0.0088, brow: 0.1225, browThick: 0.0036, nose: 0.057, noseOut: 1.15, mouth: 0.0305, mouthWide: 0.0225, smile: 0.0032, lips: look.long ? 1 : 0.65, jaw: look.long ? 1 : 1.12, lashes: look.long ? 0.8 : 0.2, freckles: 0, blush: 0.5 }
  : look.long ? { ey: 0.1015, ex: 0.038, ew: 0.0212, eh: 0.0136, iris: 0.0125, brow: 0.128, browThick: 0.0037, nose: 0.0605, noseOut: 0.92, mouth: 0.0342, mouthWide: 0.0205, smile: 0.0036, lips: 1, jaw: 0.96, lashes: 1, freckles: 0.55, blush: 0.75 }
  : { ey: 0.107, ex: 0.0395, ew: 0.0214, eh: 0.0172, iris: 0.0129, brow: 0.139, browThick: 0.0056, nose: 0.066, noseOut: 1, mouth: 0.0385, mouthWide: 0.0295, smile: 0.0062, lips: 0.55, jaw: 1.05, lashes: 0.3, freckles: 0.35, blush: 1 };

// Halbe Breite, Tiefe nach vorne und nach hinten, vom Scheitel zum Kinn in Schritten von 15 Grad
const WIDE = [0, 0.031, 0.0585, 0.0785, 0.09, 0.0945, 0.0935, 0.0885, 0.079, 0.0635, 0.0435, 0.021, 0];
const FRONT = [0, 0.032, 0.0595, 0.0805, 0.0935, 0.0985, 0.0975, 0.096, 0.0955, 0.093, 0.0865, 0.057, 0];
const BACK = [0, 0.036, 0.067, 0.091, 0.106, 0.112, 0.108, 0.096, 0.077, 0.053, 0.027, 0.012, 0];
const at = (t: number[], b: number) => curve(t.map((v) => [v]), Math.max(0, Math.min(1, b / Math.PI)))[0];

/** Kopfform mit Stirn, Nase, Lippen, Wangen, Kinn und Kieferlinie */
export function skull(look: Look) {
  const f = features(look), Y = (y: number) => BOTTOM + y;
  const two = (x: number, y: number, x0: number, y0: number, sx: number, sy: number) => gauss(x - x0, sx) * gauss(y - y0, sy);
  /** So viel ragt das Gesicht an der Stelle x, y hervor */
  const relief = (x0: number, y: number) => {
    const x = Math.abs(x0), n = Y(f.nose), ey = Y(f.ey), m = Y(f.mouth), down = y - n;
    const ridge = (1 - smooth(y, n, ey + 0.016)) * (0.0045 + 0.0095 * (1 - smooth(y, n, ey))) * (down < 0 ? gauss(down, 0.0075) : 1);
    let d = f.noseOut * (ridge * gauss(x, 0.0105 - 0.002 * smooth(y, n, ey)) + 0.0075 * gauss(x, 0.0098) * gauss(down, down < 0 ? 0.0065 : 0.012));
    d += f.noseOut * 0.0056 * two(x, y, 0.0118, n - 0.0025, 0.0055, 0.0062);
    // Augenhöhlen mit gewölbten Lidern, Brauenbogen
    d -= 0.0072 * two(x, y, f.ex - 0.006, ey + 0.003, 0.021, 0.0165);
    d += 0.0042 * two(x, y, f.ex, ey - 0.001, 0.0155, 0.0115);
    d += 0.0022 * two(x, y, f.ex - 0.004, Y(f.brow) - 0.002, 0.024, 0.009);
    // Wangen, Lippen, Kinn
    d += 0.0042 * two(x, y, 0.043, Y(0.066), 0.021, 0.02);
    d += 0.0034 * gauss(x, f.mouthWide * 0.72) * (gauss(y - m - 0.0042, 0.0036) * (1 - 0.3 * gauss(x, 0.003)) + 1.1 * gauss(y - m + 0.0048, 0.0042));
    d -= 0.0024 * two(x, y, f.mouthWide * 1.08, m, 0.0055, 0.006);
    d -= 0.0028 * gauss(x, 0.019) * gauss(y - m + 0.0145, 0.005);
    d += 0.0046 * gauss(x, 0.0165) * gauss(y - Y(0.0095), 0.0095);
    return d;
  };
  const cheek = (y: number) => 1 + (f.jaw - 1) * smooth(-(y - Y(0.09)), 0, 0.045);
  /** Richtung: a rund um den Kopf (0 vorne, positiv zur Seite +x), b vom Scheitel nach unten */
  const dir = (a: number, b: number, lift = 0): P3 => {
    const y = BOTTOM + TALL * (0.5 + 0.5 * Math.cos(b)), s = Math.sin(a), c = Math.cos(a);
    const w = at(WIDE, b) * cheek(y), fwd = Math.max(0, c);
    let x = w * s, z = c > 0 ? -at(FRONT, b) * c ** 0.82 : -at(BACK, b) * c;
    if (fwd > 0) z -= relief(x, y) * smooth(fwd, 0.12, 0.5);
    // Der Kiefer steigt zum Ohr hin an
    const up = 0.044 * smooth(z, -0.072, 0.025) * (1 - smooth(y, Y(0.02), Y(0.1)));
    if (lift) { x += s * Math.sin(b) * lift; z -= c * Math.sin(b) * lift; }
    return [x, y + up + Math.cos(b) * lift, z];
  };
  /** Punkt über dem Schädel in Richtung eines Vektors */
  const on = (v: THREE.Vector3, lift: number) => dir(Math.atan2(v.x, -v.z), Math.acos(Math.max(-1, Math.min(1, v.y / v.length()))), lift);
  return { dir, on, f };
}

/** Haut des Kopfs: dichtes Netz vorne, Ohren mit Muschel */
export function headSkin(look: Look) {
  const { dir } = skull(look), s = new Sculpt(), SKIN = look.skin;
  const INNER = mixTo(SKIN, [SKIN[0] * 0.88, SKIN[1] * 0.5, SKIN[2] * 0.45], 0.55);
  // u läuft vorne dichter
  const around = (u: number) => { const q = u * 2 - 1; return Math.sign(q) * Math.PI * (0.42 * Math.abs(q) + 0.58 * Math.abs(q) ** 2.6); };
  const down = (v: number) => Math.PI * (v - 0.055 * Math.sin((v - 0.12) * Math.PI * 2) * Math.sin(v * Math.PI));
  s.face((u, v) => dir(around(u), down(v)), () => [0, 0.11, 0.005], 104, 88, SKIN);
  // Unter langem Haar sind die Ohren verdeckt
  if (!look.long) for (const k of [1, -1]) {
    const e = (x: number, y: number, z: number): P3 => [(0.0905 + x) * k, 0.09 + y, 0.012 + z];
    s.pebble(e(0.002, 0, 0.003), [0.0085, 0.0225, 0.0135], (u, v) => (Math.sin(u * Math.PI * 2) * k > 0.2 && v > 0.15 && v < 0.8 ? INNER : SKIN), 1, 20);
    // Ohrmuschel aussen, Ohrläppchen
    s.strand([e(0.004, 0.004, -0.012), e(0.009, 0.021, -0.008), e(0.0125, 0.028, 0.006), e(0.013, 0.02, 0.018), e(0.0105, 0.001, 0.018), e(0.0065, -0.0165, 0.008), e(0.004, -0.0225, -0.003)], (t) => 0.0052 * Math.min(1, 0.45 + t * 4, 0.5 + (1 - t) * 4), (t) => 0.0046 * Math.min(1, 0.45 + t * 4, 0.5 + (1 - t) * 4), SKIN, null, 26, 10);
    s.pebble(e(0.0045, -0.0185, 0.001), [0.0048, 0.0072, 0.0068], SKIN, 1, 12);
    s.pebble(e(0.0075, -0.002, -0.0105), [0.0036, 0.0062, 0.0036], SKIN, 1, 10);
  }
  return s;
}

const noise = /* glsl */ `
float vh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(vh(i), vh(i + vec2(1., 0.)), f.x), mix(vh(i + vec2(0., 1.)), vh(i + vec2(1., 1.)), f.x), f.y); }
`;
const local = `attribute vec3 color; varying vec3 vP, vN, vC, vL; void main() { vL = position; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Bewegliches am Gesicht: Blick, Lid, Lachen, Brauen */
export const mimic = () => ({ uGaze: { value: new THREE.Vector2() }, uOpen: { value: 1 }, uJoy: { value: 0 }, uLift: { value: 0 } });

/** Haut mit gemaltem Gesicht. Alles wird im Shader gezeichnet und bleibt aus jeder Nähe scharf. */
export function skinMaterial(look: Look, light: { value: number }, m: ReturnType<typeof mimic>) {
  const f = features(look), v3 = (c: V3) => new THREE.Vector3(...c), Y = (y: number) => BOTTOM + y;
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared, ...m, uLight: light,
      uEye: { value: new THREE.Vector4(f.ex, Y(f.ey), f.ew, f.eh) }, uIris: { value: f.iris },
      uBrow: { value: new THREE.Vector2(Y(f.brow), f.browThick) }, uNose: { value: Y(f.nose) },
      uMouth: { value: new THREE.Vector4(Y(f.mouth), f.mouthWide, f.smile, f.lips) },
      uMore: { value: new THREE.Vector3(f.lashes, f.freckles, f.blush) },
      cEye: { value: v3(look.eyes) }, cSkin: { value: v3(look.skin) },
      cHair: { value: v3(mixTo(look.hair, [0.12, 0.07, 0.05], 0.35)) }, cLash: { value: v3(mixTo(look.hair, [0.07, 0.04, 0.04], 0.82)) },
    },
    vertexShader: local,
    fragmentShader: common + noise + /* glsl */ `
varying vec3 vP, vN, vC, vL;
uniform float uLight, uIris, uNose, uOpen, uJoy, uLift;
uniform vec2 uGaze, uBrow;
uniform vec3 uMore, cEye, cSkin, cHair, cLash;
uniform vec4 uEye, uMouth;
float g1(float x, float s) { return exp(-x * x / (s * s)); }
float g2(vec2 p, vec2 c, vec2 s) { vec2 d = (p - c) / s; return exp(-dot(d, d)); }
float hs(float n) { return fract(sin(n * 91.7) * 4371.3); }
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP), base = vC;
  float gloss = 0., flatten = 0.;
  if (vL.z < -.02) {
    vec2 p = vL.xy;
    float sd = p.x < 0. ? -1. : 1., x = abs(p.x), px = max(length(vec2(dFdx(p.x), dFdy(p.x))), length(vec2(dFdx(p.y), dFdy(p.y)))) * .75 + 1e-6;
    #define IN(d) smoothstep(px, -px, d)
    vec3 red = vec3(cSkin.r * .98, cSkin.g * .62, cSkin.b * .56), deep = vec3(cSkin.r * .62, cSkin.g * .36, cSkin.b * .32);
    float joy = uJoy, my = uMouth.x, mw = uMouth.y * (1. + .16 * joy);
    // Wangen, Nasenspitze, Kinn
    base = mix(base, red, uMore.z * (.42 + .2 * joy) * g2(vec2(x, p.y), vec2(.0475, uNose + .006 + .003 * joy), vec2(.0185, .0135)));
    base = mix(base, red, .34 * uMore.z * g2(p, vec2(0., uNose), vec2(.0115, .008)) + .1 * g2(p, vec2(0., my - .021), vec2(.014, .008)));
    // Nase: Flügel, Löcher, Schatten darunter, Licht auf dem Rücken
    base = mix(base, deep, .26 * g2(vec2(x, p.y), vec2(.0085, uNose - .0125), vec2(.0125, .0042)));
    base = mix(base, deep, .5 * smoothstep(1.3, .45, length((vec2(x, p.y) - vec2(.0066, uNose - .0088 + (x - .0066) * .25)) / vec2(.0037, .0019))));
    float wing = length((vec2(x, p.y) - vec2(.0112, uNose - .003)) / vec2(.0062, .0068));
    base = mix(base, deep, .36 * smoothstep(.22, 0., abs(wing - 1.)) * smoothstep(.0125, .0155, x) * smoothstep(uNose + .004, uNose - .001, p.y));
    base = mix(base, vec3(1., .95, .86), .22 * g2(p, vec2(.0012, uNose + .003), vec2(.0035, .0035)) + .1 * g1(p.x, .003) * smoothstep(uNose, uNose + .012, p.y) * smoothstep(uEye.y + .004, uEye.y - .012, p.y));
    // Philtrum
    base = mix(base, deep, .1 * g1(p.x, .0022) * smoothstep(my + .007, my + .010, p.y) * smoothstep(uNose - .011, uNose - .015, p.y));
    // Sommersprossen
    if (uMore.y > 0.) for (int i = 0; i < 11; i++) {
      float n = float(i);
      vec2 c = vec2(.012 + .04 * hs(n + 1.), uNose + .003 + .016 * (hs(n + 21.) - .35));
      base = mix(base, base * vec3(.80, .62, .50), uMore.y * smoothstep(1.3, .5, length(vec2(x, p.y) - c - vec2(sd * .0011 * hs(n + 40.), sd * .0016 * hs(n + 7.))) / (.0008 + .0006 * hs(n + 60.))));
    }

    // Mund
    {
      float q = p.x / mw, a = clamp(1. - q * q, 0., 1.), ends = pow(a, .5);
      float mid = my + uMouth.z * (1. + 1.1 * joy) * q * q - .0006 * g1(p.x, .0035);
      float gap = joy * .0165 * pow(a, .62), topY = mid + joy * .0026 * a, lowY = topY - gap;
      float up = topY + (.0046 * uMouth.w + .0008) * pow(a, .8) * (1. - .28 * g1(p.x, .0026) + .16 * g1(x - .0052, .004));
      float lo = lowY - (.0058 * uMouth.w + .0014) * pow(a, .72);
      float inX = IN(x - mw);
      vec3 lipU = mix(cSkin, vec3(.74, .34, .32), .62), lipL = mix(cSkin, vec3(.88, .44, .41), .6);
      base = mix(base, deep, .2 * g2(p, vec2(0., lo - .0028), vec2(mw * .55, .0026)));
      base = mix(base, lipU, inX * IN(p.y - up) * IN(topY - p.y) * .9);
      base = mix(base, lipL, inX * IN(p.y - lowY) * IN(lo - p.y) * .88);
      base = mix(base, vec3(1., .86, .8), .34 * uMouth.w * inX * g2(p, vec2(.0015, mix(lowY, lo, .5)), vec2(mw * .3, .0011)));
      float open = inX * IN(p.y - topY) * IN(lowY - p.y) * step(.02, joy);
      vec3 inside = mix(vec3(.30, .07, .09), vec3(.16, .03, .05), smoothstep(lowY, topY, p.y));
      inside = mix(inside, vec3(.86, .42, .40), IN(length((p - vec2(0., lowY - .001)) / vec2(mw * .6, .0068)) * .005 - .005));
      float teeth = IN(topY - .0052 * pow(a, .3) - p.y) * IN(x - mw * .86);
      inside = mix(inside, vec3(.98, .96, .92) * (1. - .22 * smoothstep(.0016, 0., topY - p.y)) * (1. - .07 * smoothstep(.00045, 0., abs(fract(p.x / .0062 + .5) - .5) * .0062)), teeth);
      base = mix(base, inside, open);
      // Mundlinie, in den Winkeln kräftiger
      float line = .00055 + .0005 * smoothstep(.5, 1., abs(q));
      base = mix(base, vec3(.42, .15, .14), IN(abs(p.y - topY) - line * (1. - .7 * smoothstep(.97, 1.06, abs(q)))) * IN(x - mw * 1.05) * .92);
      base = mix(base, vec3(.42, .15, .14), IN(abs(p.y - lowY) - .0004) * inX * step(.02, joy) * .7);
      base = mix(base, deep, (.26 + .2 * joy) * g2(vec2(x, p.y), vec2(mw * 1.08, my + uMouth.z * (1. + joy)), vec2(.0026, .0036)));
      flatten = max(flatten, open);
    }

    // Augen
    {
      vec2 E = uEye.zw;
      float e = (x - uEye.x) / E.x, y = (p.y - uEye.y) - .0011 * e, ae = abs(e * .985);
      float topO = E.y * pow(max(0., 1. - pow(ae, 2.3)), .64) * (1. + .1 * (1. - e)), lowO = -E.y * .74 * pow(max(0., 1. - pow(ae, 2.6)), .72);
      float shut = 1. - uOpen;
      float low = lowO * (1. - .32 * joy * uOpen), top = mix(topO, lowO * .72, shut);
      top = max(top, low);
      float inside = IN(ae - 1.) * IN(y - top) * IN(low - y);
      // weiche Schatten der Augenhöhle und des Lids
      base = mix(base, deep, .20 * g2(vec2(e, y / E.y), vec2(-.15, 1.25), vec2(1.15, .62)) * uOpen + .16 * g2(vec2(e, y / E.y), vec2(.1, -1.2), vec2(.85, .34)));
      base = mix(base, base * vec3(.93, .80, .78), .55 * IN(ae - 1.06) * IN(y - topO) * IN(top - y));
      vec3 white = mix(vec3(.99, .98, .96), vec3(.66, .64, .72), smoothstep(top - E.y * .75, top, y) * .85);
      white = mix(white, vec3(.93, .74, .70), smoothstep(.62, 1., ae) * .5);
      // Tränenkarunkel
      white = mix(white, vec3(.90, .58, .55), smoothstep(-.80, -.95, e));
      vec2 c = vec2(-.03 * E.x + uGaze.x * sd, .0006 + uGaze.y), d = vec2(e * E.x, y) - c;
      float r = length(d), w = atan(d.y, d.x * sd), R = uIris;
      vec3 iris = mix(cEye * .55, cEye * 1.25 + .05, smoothstep(R * .9, -R * .7, d.y));
      iris = mix(iris, cEye * 1.6 + vec3(.16, .12, .05), smoothstep(R * .72, R * .38, r) * .45);
      iris *= .86 + .26 * vnoise(vec2(w * 7., r / R * 1.6)) + .1 * sin(w * 26.);
      iris = mix(iris, cEye * .22, smoothstep(R * .78, R * .98, r));
      iris = mix(iris, vec3(.035, .022, .03), IN(r - R * .46));
      iris = mix(iris, iris * .45, smoothstep(top - E.y * .62, top, y) * .8);
      vec3 ball = mix(white, iris, IN(r - R));
      ball = mix(ball, vec3(1.), IN(length((d - vec2(-.36 * sd, .40) * R) / vec2(1., 1.15)) - R * .25));
      ball = mix(ball, vec3(.95, .97, 1.), .75 * IN(length(d - vec2(.38 * sd, -.40) * R) - R * .13));
      base = mix(base, ball, inside);
      flatten = max(flatten, inside);
      // Wimpern: dicke Oberlidkante mit Schwung nach aussen
      float ee = min(e, 1.), lashTop = top;
      if (e > 1.) lashTop = mix(low, top, .5) + (e - 1.) * E.x * mix(.34, -.10, shut);
      float grow = smoothstep(-1.05, .45, e), th = (.00075 + .0021 * grow * (.45 + .55 * uMore.x)) * (1. - smoothstep(1., 1.02 + .22 * uMore.x, e));
      float hair = uMore.x * smoothstep(.1, .8, e) * .0021 * pow(max(0., 1. - abs(fract(e * 3.4 + y * 55.) * 2. - 1.)), 1.5) * (1. - smoothstep(1.02, 1.3, e));
      base = mix(base, cLash, IN(y - lashTop - th - hair) * IN(lashTop - .0005 - y) * IN(-1.03 - e) * smoothstep(1.06 + .2 * uMore.x, 1. + .14 * uMore.x, e));
      // Unterlid und Lidfalte
      base = mix(base, mix(cSkin, cLash, .72), .75 * IN(abs(y - low + .0003) - .00042) * smoothstep(-.7, .3, e) * IN(ae - 1.));
      float fold = topO * mix(1.02, .92, joy) + .0036 + .0012 * e;
      base = mix(base, mix(deep, cLash, .3), .62 * IN(abs(y - fold) - .0004 * (1.3 - e * e)) * smoothstep(-1.05, -.4, e) * (1. - smoothstep(.85, 1.1, e)) * uOpen);
    }

    // Brauen aus einzelnen Härchen
    {
      float q = (x - uEye.x + .0175) / .0425, by = uBrow.x + uLift + .0068 * sin(clamp(q, 0., 1.) * 2.35) - .0052 * q + (1. - q) * -.0008;
      float th = uBrow.y * (.25 + .75 * smoothstep(-.04, .2, q)) * (1. - .80 * smoothstep(.35, 1., q));
      float d = p.y - by, h = vnoise(vec2(x * 1500. - d * 900. * (1.2 - q), 3. + d * 260.));
      float a = smoothstep(th + px, th * .45 - px, abs(d) + (h - .45) * uBrow.y * .42) * smoothstep(-.03, .09, q) * smoothstep(1.03, .93, q);
      base = mix(base, mix(cHair, cLash, .25 + .3 * h), a * .93);
    }
  }
  float sh = mix(1., cloudShadow(vP.xz), .8) * uLight, nl = dot(N, uSun);
  float k = smoothstep(-.12, .42, nl) * sh;
  k = mix(k, max(k, .55 * sh), flatten * .7);
  float rim = pow(1. - max(dot(N, V), 0.), 3.) * (.08 + .26 * k) * smoothstep(-.3, .4, N.y + .2);
  // Haut lässt etwas Licht durch: warmer Übergang statt harter Kante
  float edge = smoothstep(-.25, .05, nl) * (1. - smoothstep(.1, .5, nl)) * sh * (1. - flatten);
  vec3 c = mix((base * vec3(.83, .76, .79) + vec3(.012, .012, .024)) * uAmb, base * vec3(1.08, 1.03, .94) * uKey, k);
  c += base * vec3(.16, .035, .0) * edge * uKey + vec3(1., .93, .75) * uKey * rim * (1. - flatten);
  gl_FragColor = vec4(finish(haze(c, vP)), 1.);
}`,
  });
}

/** Haar: Die Farbe trägt Ton, Lage quer und längs der Strähne, der Shader zeichnet daraus feine Haare. */
export function hairMaterial(look: Look, light: { value: number }, blow = { value: new THREE.Vector2() }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uLight: light, uBlow: blow, cHair: { value: new THREE.Vector3(...look.hair) }, cPale: { value: new THREE.Vector3(...look.hairLight) } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
attribute vec3 color; varying vec3 vP, vN, vC, vL; uniform vec2 uBlow;
void main() {
  vL = position; vC = color;
  vec3 p = position;
  // Fahrtwind: Je weiter unten, desto stärker weht die Strähne nach hinten
  float d = smoothstep(.12, -.20, p.y) * uBlow.x, f = sin(uBlow.y * 9. + p.x * 30. + p.y * 22.) * .16 + 1.;
  p.z += d * .34 * f; p.y += d * (.21 + .06 * sin(uBlow.y * 7. + p.x * 25.)); p.x *= 1. - d * .25;
  vec4 w = modelMatrix * vec4(p, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: common + noise + /* glsl */ `
varying vec3 vP, vN, vC, vL;
uniform float uLight;
uniform vec3 cHair, cPale;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  if (dot(N, V) < 0.) N = -N;
  float far = smoothstep(.0012, .006, fwidth(vC.y) * .05);
  float s = vnoise(vec2(vC.y * 5. + vC.x * 47., vC.z * 1.3)) * .55 + vnoise(vec2(vC.y * 15. + vC.x * 91., vC.z * 2.2 + 7.)) * .45;
  s = mix(s, .5, far);
  float tone = clamp(vC.x + (s - .5) * .7 + (vC.z - .4) * .16, 0., 1.);
  vec3 base = mix(cHair * .78, cPale, tone);
  base *= 1. - .24 * smoothstep(.36, .16, s) - .16 * smoothstep(.72, 1., abs(vC.y)) * step(abs(vC.y), 1.001);
  float sh = cloudShadow(vP.xz) * uLight, nl = dot(N, uSun);
  float k = smoothstep(-.08, .34, nl) * sh;
  float shine = pow(max(dot(N, normalize(uSun + V)), 0.), 14.) * smoothstep(.42, .8, s) * sh;
  float rim = pow(1. - max(dot(N, V), 0.), 3.) * (.10 + .30 * k) * smoothstep(-.3, .4, N.y + .2);
  vec3 c = mix((base * vec3(.76, .73, .80) + vec3(.01, .015, .03)) * uAmb, base * vec3(1.12, 1.05, .92) * uKey, k) + (vec3(1., .93, .75) * rim + cPale * vec3(1.1, 1., .8) * shine * .5) * uKey;
  gl_FragColor = vec4(finish(haze(c, vP)), 1.);
}`,
  });
}

const across = (u: number) => Math.cos(u * Math.PI * 2);

/** Haare am Kopf: `cap` liegt fest, `locks` schwingen leicht nach */
export function headHair(look: Look) {
  const { dir, on, f } = skull(look), cap = new Sculpt(), locks = new Sculpt();
  const C: P3 = [0, 0.115, 0.01];
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = BOTTOM + (look.adult ? 0.186 : look.long ? 0.196 : 0.2);
  /** Haaransatz: Winkel vom Scheitel, vorne Stirn, seitlich vor dem Ohr, hinten Nacken */
  const front = Math.acos(((line - BOTTOM) / TALL) * 2 - 1);
  const edge = (a: number) => { const q = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return front + 0.1 * smooth(q, 0.15, 0.6) + (look.long ? 0.42 : 0.62) * smooth(q, 0.75, 1.25) + 0.62 * smooth(q, 1.55, 2.1); };
  cap.face((u, v) => { const a = u * Math.PI * 2, b = v * edge(a); return dir(a, b, 0.0015 + 0.0105 * Math.sqrt(Math.max(0, 1 - v ** 6)) + 0.0014 * Math.sin(a * 31 + v * 3) * smooth(v, 0.15, 0.5)); }, () => C, 84, 20, (u, v) => [0.22, u * 34 + 2, v * 1.6]);
  const strand = (s: Sculpt, pts: P3[], w: number, th: number, tone: number, from: P3 = C, nv = 18, nu = 10, blunt = 4) =>
    s.strand(pts, (q) => w * Math.min(1, 0.3 + q * 3) * Math.max(0, 1 - q ** blunt) ** 0.75, (q) => th * Math.min(1, 0.4 + q * 4) * Math.max(0, 1 - q ** blunt) ** 0.8, (u, v) => [tone, across(u), v * 2], from, nv, nu);

  if (look.long) {
    // Scheitel leicht links der Mitte. Die Strähnen laufen hinter die Schläfe und fallen in Wellen auf die Schultern.
    const part = -0.16;
    for (const k of [1, -1]) {
      const n = 17;
      for (let layer = 0; layer < 2; layer++)
        for (let i = 0; i < n; i++) {
          const t = (i + layer * 0.5) / n, back = t ** 0.9;
          // Ansatz entlang des Scheitels, von der Stirn nach hinten
          const b0 = front - 0.1 - 0.02 * layer + 0 * t, a0 = part + (0.03 + 0.02 * rnd()) * k, root = dir(a0 * (1 - back), b0 * (1 - back * 0.96), 0.009 + 0.004 * layer);
          const a1 = (1.16 + back * 1.55 + (rnd() - 0.5) * 0.08) * k, puff = 0.02 + 0.008 * layer + 0.005 * rnd();
          const near = Math.min(1, back * 2.2) ** 0.7, p1 = dir(a0 + (a1 - a0) * 0.46, front - 0.02 - near * 0.52, puff * (0.62 + 0.38 * near)), p2 = dir(a0 + (a1 - a0) * 0.82, 1.16 - near * 0.16, puff + 0.002), p3 = dir(a1, 1.5, puff + 0.002);
          const len = (0.158 + 0.03 * rnd() - (i < 2 ? 0.02 : 0)) * (look.adult ? 0.86 : 1), ph = i * 0.32 + layer * 1.1 + rnd() * 0.4, amp = 0.009 + 0.007 * rnd();
          const out = 1.13 + 0.12 * rnd(), pts: P3[] = [root, p1, p2, p3];
          // vordere Strähnen liegen über der Schulter, hintere fallen gerade
          const lean = i < 5 && layer ? -0.045 * (1 - i / 5) : 0;
          for (let j = 1; j <= 5; j++) {
            const q = j / 5, wave = Math.sin(q * 7.5 + ph) * amp * (0.4 + q);
            pts.push([p3[0] * (1 + (out - 1) * q) + wave * k, p3[1] - (len + p3[1] - 0.02) * q, p3[2] * (1 - 0.1 * q) + lean * q + Math.cos(q * 7.5 + ph) * amp * 0.8 + 0.012 * q]);
          }
          strand(locks, pts, 0.018 + 0.007 * rnd(), 0.0066, 0.28 + 0.4 * rnd(), [0, 0.08, 0.02], 30, 8, 5);
        }
      // feine lose Härchen am Gesicht
      for (let i = 0; i < 3; i++) {
        const p = dir((0.62 + i * 0.2) * k, front + 0.06, 0.008), q = dir((1.0 + i * 0.1) * k, 1.55, 0.014);
        strand(locks, [p, dir((0.86 + i * 0.16) * k, 1.12, 0.016), q, [q[0] * 1.05, q[1] - 0.05, q[2] - 0.004], [q[0] * 0.99 + 0.006 * k, q[1] - 0.1 - i * 0.015, q[2] + 0.004]], 0.0032, 0.0025, 0.55, C, 20, 6, 3);
      }
    }
  } else {
    // Alles Haar wächst aus dem Wirbel hinten oben
    const whorl = new THREE.Vector3(look.adult ? 0.25 : -0.16, 1, 0.42).normalize();
    const side = new THREE.Vector3(1, 0, 0).addScaledVector(whorl, -whorl.x).normalize(), ahead = new THREE.Vector3().crossVectors(whorl, side).normalize();
    if (ahead.z > 0) ahead.negate();
    const v = new THREE.Vector3();
    const point = (th: number, r: number, lift: number) => on(v.copy(whorl).multiplyScalar(Math.cos(r)).addScaledVector(side, Math.sin(r) * Math.sin(th)).addScaledVector(ahead, Math.sin(r) * Math.cos(th)), lift);
    const curl = look.curly ? 1 : look.adult ? 0 : 0.6;
    /** Büschel: wächst vom Wirbel weg, dreht seitlich ab, die Spitze rollt nach oben */
    const tuft = (th: number, r: number, long: number, swirl: number, w: number, up: number, flick: number, tone: number, s = locks) => {
      const pts = [0, 0.18, 0.36, 0.54, 0.72, 0.88, 1].map((q) => point(th + (swirl * q ** 1.3) / Math.max(0.5, Math.sin(r + long * 0.6)), r + long * (q - flick * 2.6 * q ** 4), 0.006 + up * Math.sin(Math.min(1, q * 1.5) * Math.PI * 0.5) + flick * q ** 3.2));
      strand(s, pts, w, 0.0095 * (0.6 + 0.4 * curl) * (w / 0.02), tone, C, 18, 9, 1.9);
    };
    const rows = look.adult ? 7 : 8;
    for (let row = rows - 1; row >= 0; row--) {
      const r = 0.1 + row * (look.adult ? 0.25 : 0.235), count = Math.round(5 + 19 * Math.sin(Math.min(r, 1.57)));
      for (let i = 0; i < count; i++) {
        const th = ((i + (row % 2) * 0.5 + (rnd() - 0.5) * 0.35) / count) * Math.PI * 2, long = look.adult ? 0.42 + 0.12 * rnd() : 0.72 + 0.34 * rnd();
        // Ende des Büschels: nicht über Gesicht und Ohren hinaus
        const e = point(th, r + long * 0.92, 0), a = Math.atan2(e[0], -e[2]), bottom = dir(a, edge(a), 0)[1];
        const over = bottom - e[1], q = Math.abs(a);
        if (over > (q > 2 ? 0.045 : 0.012)) continue;
        const mess = rnd();
        tuft(th, r, long, (mess > 0.4 ? 1 : -1) * (0.2 + 0.45 * rnd()) * (0.4 + 0.6 * curl), (look.adult ? 0.013 : 0.0185) + 0.007 * rnd(), (look.adult ? 0.008 : 0.016) + (look.adult ? 0.005 : 0.026) * rnd() * smooth(rows - row, 0, 4), curl * (0.016 + 0.034 * rnd() ** 1.3), 0.2 + 0.65 * rnd());
      }
    }
    if (!look.adult) {
      // Stirnfransen, seitlich gestrichen, eine Lücke gibt die Stirn frei
      for (const [a, b, turn, long, w, fl] of [
        [0.62, 0.5, -0.55, 0.56, 0.018, 0.012], [0.42, 0.46, -0.62, 0.66, 0.02, 0.008], [0.2, 0.44, -0.6, 0.72, 0.021, 0.006], [0, 0.45, -0.52, 0.74, 0.02, 0.008], [-0.2, 0.46, -0.45, 0.74, 0.019, 0.012], [-0.42, 0.5, -0.36, 0.74, 0.018, 0.016],
        [0.3, 0.5, 0.34, 0.5, 0.015, 0.014], [0.55, 0.52, 0.36, 0.66, 0.017, 0.018], [0.8, 0.6, 0.25, 0.72, 0.017, 0.02], [-0.68, 0.6, -0.25, 0.76, 0.017, 0.02], [-0.95, 0.72, -0.14, 0.74, 0.015, 0.018], [1.02, 0.72, 0.16, 0.72, 0.015, 0.018],
      ]) {
        const pts = [0, 0.18, 0.36, 0.54, 0.72, 0.88, 1].map((q) => dir(a + turn * q ** 1.25, b + (long + 0.2) * (q - fl * 3 * q ** 4), 0.016 + 0.017 * Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.5) - 0.008 * q * q + curl * fl * q ** 3));
        strand(locks, pts, w, 0.0085, 0.3 + 0.45 * rnd(), C, 18, 9, 2);
      }
      // Schläfen und Nacken
      for (const k of [1, -1]) for (let i = 0; i < 5; i++) tuftSide(k, i);
      for (let i = 0; i < 10; i++) {
        const a = 2.05 + i * 0.243, fl = curl * (0.01 + 0.012 * rnd()), t = (rnd() - 0.5) * 0.5;
        const pts = [0, 0.25, 0.5, 0.75, 1].map((q) => dir(a + t * q, 1.45 + 0.62 * q, 0.018 + 0.006 * Math.sin(q * 3) + fl * q ** 3));
        strand(locks, pts, 0.017, 0.008, 0.1 + 0.4 * rnd(), C, 14, 8, 2);
      }
    }
  }
  function tuftSide(k: number, i: number) {
    const pts = [0, 0.3, 0.6, 1].map((q) => dir((1.0 + i * 0.125 + 0.12 * q) * k, 1.0 + (0.8 + 0.12 * (i % 2) - 0.03 * i) * q, 0.024 - 0.014 * q));
    strand(locks, pts, 0.014, 0.006, 0.25 + 0.3 * rnd(), C, 12, 8, 2);
  }
  void f;
  return { cap, locks };
}
