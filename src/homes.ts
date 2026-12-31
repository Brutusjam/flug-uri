import * as THREE from 'three';
import { Mason } from './landmarks';
import { random, type V3 } from './mesh';
import { common, shared } from './shaders';

/** Dorfhaus, Bauernhaus, Stall, grosse Halle */
export const TOWN = 0, FARM = 1, BARN = 2, HALL = 3;
export interface Home { x: number; z: number; ground: number; a: number; w: number; d: number; wall: number; eave: number; roof: number; kind: number; seed: number; tile: V3; sun: number }

/** Fenster je Reihe: eines auf rund fünf Meter Wand, mindestens eines. Rundung und Abstand gelten auch im Hausshader. */
export const BAY = 4.9, BAY_ROUND = 0.23;
const BIN = 100, REACH = 85, KEEP = 48, MAX = 26;
const fract = (v: number) => v - Math.floor(v);
const tone = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
export const SHUTTERS: V3[] = [[0.3, 0.47, 0.36], [0.62, 0.25, 0.2], [0.36, 0.27, 0.2], [0.33, 0.45, 0.55]];

/** Teile, die von nahe aus der gemalten Fassade hervortreten. Masse wie im Hausshader. */
function build(o: Home) {
  const s = new Mason(), rnd = random(Math.floor(o.x * 7 + o.z * 13));
  const shutter = SHUTTERS[o.seed < 0.3 ? 0 : o.seed < 0.6 ? 1 : o.seed < 0.8 ? 2 : 3];
  const TRIM: V3 = [0.86, 0.82, 0.73], WOOD: V3 = o.kind === BARN ? [0.36, 0.27, 0.2] : [0.46, 0.3, 0.19], STONE: V3 = [0.64, 0.61, 0.56];
  // Seiten: 0 +z, 1 -z, 2 +x, 3 -x; put(x entlang der Wand, y, Abstand nach aussen)
  const sides = [[0, o.d / 2, o.w], [Math.PI, o.d / 2, o.w], [Math.PI / 2, o.w / 2, o.d], [-Math.PI / 2, o.w / 2, o.d]] as const;
  const put = (side: number, x: number, y: number, out: number, size: [number, number, number], c: V3, tilt = 0) => {
    const [a, r] = sides[side], C = Math.cos(a), S = Math.sin(a);
    const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(tilt));
    m.setPosition(C * x + S * (r + out), y, -S * x + C * (r + out));
    s.add(new THREE.BoxGeometry(...size), m, c);
  };
  const doorSide = o.kind === FARM ? 2 : 0;
  sides.forEach(([, , wide], side) => {
    const count = Math.max(1, Math.floor((wide - 1) / BAY + BAY_ROUND)), cell = (wide - 1) / count;
    if (o.kind !== BARN)
      for (let f = 0; f * 2.8 + 2.6 < o.wall; f++)
        for (let i = 0; i < count; i++) {
          const x = ((i + 0.5) / count - 0.5) * (wide - 1), y = 0.2 + f * 2.8;
          if (!f && side === doorSide && i === (doorSide === 2 ? count - 1 - Math.floor(count * 0.5) : Math.floor(count * 0.5))) {
            put(side, x, 1.3, 0.05, [1.5, 0.16, 0.24], TRIM);
            put(side, x - 0.66, 1.22, 0.05, [0.17, 2.3, 0.2], TRIM);
            put(side, x + 0.66, 1.22, 0.05, [0.17, 2.3, 0.2], TRIM);
            put(side, x, 2.45, 0.06, [1.6, 0.2, 0.26], TRIM);
            put(side, x, 1.22, 0.02, [1.15, 2.2, 0.08], tone(WOOD, 0.9));
            for (const [q, p] of [[-0.27, 0.75], [0.27, 0.75], [-0.27, 1.75], [0.27, 1.75]]) put(side, x + q, p, 0.07, [0.4, 0.75, 0.04], tone(WOOD, 1.2));
            put(side, x + 0.45, 1.2, 0.12, [0.05, 0.14, 0.08], [0.9, 0.75, 0.35]);
            put(side, x, 0.08, 0.5, [2, 0.2, 1], STONE);
            put(side, x, -0.08, 0.85, [2.4, 0.2, 1.3], tone(STONE, 0.92));
            put(side, x, 2.75, 0.55, [2.3, 0.1, 1.25], o.tile, 0.3);
            continue;
          }
          if (o.kind === HALL) { put(side, x, y + 1.52, 0.03, [1.2, 0.1, 0.1], TRIM); continue; }
          put(side, x, y + 0.83, 0.1, [1.24, 0.09, 0.24], TRIM);
          put(side, x, y + 2.26, 0.06, [1.24, 0.12, 0.18], TRIM);
          for (const k of [-1, 1]) {
            put(side, x + k * 0.53, y + 1.53, 0.04, [0.09, 1.36, 0.12], TRIM);
            if (cell > 2) {
              const open = 0.05 + rnd() * 0.05;
              put(side, x + k * 0.8, y + 1.53, open, [0.42, 1.36, 0.07], shutter);
              put(side, x + k * 0.8, y + 1.86, open + 0.035, [0.3, 0.5, 0.05], tone(shutter, 0.84));
              put(side, x + k * 0.8, y + 1.2, open + 0.035, [0.3, 0.5, 0.05], tone(shutter, 0.84));
            }
          }
          put(side, x, y + 1.6, 0.03, [1, 0.05, 0.06], [0.97, 0.96, 0.92]);
          put(side, x, y + 1.53, 0.03, [0.06, 1.3, 0.06], [0.97, 0.96, 0.92]);
          if (fract(o.seed * 31) > 0.4) {
            // Blumenkistchen mit Geranien
            put(side, x, y + 0.95, 0.24, [1.02, 0.2, 0.22], tone(WOOD, 0.85));
            for (let g = 0; g < 7; g++) {
              const [a, r] = sides[side], gx = x - 0.45 + g * 0.15, out = 0.26 + 0.08 * (rnd() - 0.3), gy = y + 1.09 + rnd() * 0.1;
              const m = new THREE.Matrix4().makeScale(0.1, 0.085, 0.1).setPosition(Math.cos(a) * gx + Math.sin(a) * (r + out), gy, -Math.sin(a) * gx + Math.cos(a) * (r + out));
              s.add(new THREE.OctahedronGeometry(1), m, g % 3 === 1 ? [0.3, 0.5, 0.24] : fract(o.seed * 7) > 0.5 ? [0.88, 0.2, 0.2] : [0.93, 0.42, 0.5]);
            }
          }
        }
    if (o.kind === TOWN) {
      // Eckquader und Gesims
      put(side, 0, 2.95, 0.05, [wide + 0.2, 0.16, 0.14], TRIM);
      put(side, 0, o.wall - 0.2, 0.09, [wide + 0.3, 0.26, 0.2], TRIM);
      for (const k of [-1, 1]) for (let q = 0; q * 0.7 + 0.4 < o.wall - 0.4; q++) put(side, k * (wide / 2 - (q % 2 ? 0.22 : 0.32)), 0.36 + q * 0.7, 0.03, [q % 2 ? 0.44 : 0.64, 0.58, 0.1], tone(TRIM, 0.95 + rnd() * 0.1));
    } else if (o.kind !== HALL) {
      // Balkenköpfe der Blockwand an den Ecken
      const from = o.kind === FARM ? 2.75 : 0.7;
      for (const k of [-1, 1]) for (let y = from + 0.15; y < o.wall - 0.1; y += 0.31) put(side, k * (wide / 2 + 0.16), y, -0.12, [0.32, 0.22, 0.24], tone(WOOD, 0.85 + rnd() * 0.3));
      for (let q = 0, x = -wide / 2; x < wide / 2; q++) { const l = 0.6 + rnd() * 0.7; for (const y of [0.05, 0.42]) put(side, Math.min(x + l / 2, wide / 2 - 0.3), y, 0.03, [l - 0.05, 0.33, 0.14], tone(STONE, 0.78 + rnd() * 0.36)); x += l; }
    }
  });
  if (o.kind === FARM) {
    // Klebdächli über jeder Fensterreihe der Giebelseiten
    for (const side of [2, 3]) for (let y = 2.95; y < o.wall + 0.5; y += 2.8) {
      put(side, 0, y, 0.42, [o.d + 0.5, 0.09, 0.98], o.tile, 0.42);
      for (let x = -o.d / 2 + 0.4; x < o.d / 2; x += 1.5) put(side, x, y - 0.18, 0.3, [0.1, 0.1, 0.6], tone(WOOD, 0.8), 0.42);
    }
    // Laube an den Traufseiten
    if (o.wall > 5.2) for (const side of [0, 1]) {
      const y = 2.95, len = o.w * 0.94;
      put(side, 0, y, 0.62, [len, 0.12, 1.24], tone(WOOD, 0.95));
      put(side, 0, y + 1, 1.18, [len, 0.09, 0.12], tone(WOOD, 1.15));
      put(side, 0, y + 0.2, 1.18, [len, 0.07, 0.07], WOOD);
      for (let x = -len / 2 + 0.1; x <= len / 2; x += 0.3) put(side, x, y + 0.55, 1.18, [0.17, 0.72, 0.035], tone(WOOD, 0.98 + 0.12 * rnd()));
      for (let x = -len / 2 + 0.08; x <= len / 2 + 0.1; x += (len - 0.16) / 3) put(side, x, (y + o.wall) / 2, 1.18, [0.15, o.wall - y, 0.15], tone(WOOD, 0.8));
    }
    // Scheiterbeige
    const n = 9;
    for (let r = 0; r < 5; r++) for (let i = 0; i < n; i++) {
      const g = new THREE.CylinderGeometry(0.13, 0.13, 0.75, 6), m = new THREE.Matrix4().makeRotationX(Math.PI / 2);
      m.setPosition(-o.w / 2 + 1 + i * 0.25 + (r % 2) * 0.12, 0.15 + r * 0.22, o.d / 2 + 0.45);
      s.add(g, m, tone([0.78, 0.6, 0.4], 0.75 + rnd() * 0.4));
    }
  }
  if (o.kind === BARN) {
    // Tor mit Kreuzstreben, Heuluke
    for (const side of [2, 0]) {
      const [, , wide] = sides[side], W = Math.min(3, wide - 1.6), H = Math.min(2.7, o.wall - 0.6);
      put(side, 0, H / 2 + 0.1, 0.06, [W, H, 0.1], tone(WOOD, 1.35));
      for (let x = -W / 2 + 0.15; x < W / 2; x += 0.3) put(side, x, H / 2 + 0.1, 0.1, [0.25, H - 0.06, 0.06], tone(WOOD, 1.22 + rnd() * 0.3));
      for (const y of [0.4, H - 0.2]) put(side, 0, y, 0.16, [W, 0.2, 0.07], tone(WOOD, 0.95));
      for (const x of [-W / 2, 0, W / 2]) put(side, x, H / 2 + 0.1, 0.16, [0.16, H, 0.08], tone(WOOD, 0.9));
      put(side, 0, H + 0.22, 0.1, [W + 0.5, 0.24, 0.24], tone(WOOD, 0.75));
    }
    put(2, 0, o.wall + 0.55, 0.05, [1.3, 1.2, 0.1], [0.2, 0.15, 0.12]);
    put(2, 0, o.wall + 0.25, 0.12, [1.1, 0.5, 0.2], [0.85, 0.72, 0.36]);
    for (const x of [-0.7, 0.7]) put(2, x, o.wall + 0.55, 0.1, [0.14, 1.4, 0.14], tone(WOOD, 1.1));
  }

  // Dach: Untersicht, Ortbretter, Sparren, First, Kamin, Lukarnen
  if (o.kind !== HALL) {
    const run = o.d * 0.58, top = o.roof, eave = o.eave, X = o.w * 0.58;
    const len = Math.hypot(run, top - eave), tilt = Math.atan2(top - eave, run);
    const on = (k: number, q: number, x: number, up: number, size: [number, number, number], c: V3, turn = true) => {
      const z = k * run * (1 - q), y = eave + (top - eave) * q;
      const m = turn ? new THREE.Matrix4().makeRotationX(k * tilt) : new THREE.Matrix4();
      m.setPosition(x, y + up * Math.cos(tilt), z + (turn ? k * up * Math.sin(tilt) : 0));
      s.add(new THREE.BoxGeometry(...size), m, c);
    };
    for (const k of [1, -1]) {
      for (const e of [1, -1]) on(k, 0.5, e * X, -0.04, [0.12, 0.34, len + 0.1], tone(WOOD, 0.95));
      on(k, 0, 0, -0.03, [X * 2 + 0.12, 0.26, 0.1], tone(WOOD, 0.85));
      for (let x = -X + 0.5; x < X; x += 0.95) on(k, 0.09, x, -0.2, [0.14, 0.18, len * 0.2], tone(WOOD, 0.75));
      // vorstehende Ziegelreihen
      for (let q = 0; q < 1; q += 0.62 / len) on(k, q + 0.02, 0, 0.03, [X * 2, 0.045, 0.3], tone(o.tile, 1 + rnd() * 0.16));
    }
    s.add(new THREE.CylinderGeometry(0.17, 0.17, X * 2 + 0.1, 7), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, top + 0.05, 0), tone(o.tile, 1.12));
    if (o.kind !== BARN) {
      const x = o.w * (0.18 + 0.14 * o.seed), z = o.d * 0.12, y = eave + (top - eave) * (1 - z / run);
      s.box([x, y + 0.65, z], [0.85, 2.3, 0.85], [0.8, 0.74, 0.64]).box([x, y + 1.85, z], [1.05, 0.14, 1.05], STONE);
      for (const e of [-0.32, 0.32]) s.box([x + e, y + 2.05, z], [0.12, 0.35, 0.8], STONE);
      s.box([x, y + 2.28, z], [1.1, 0.12, 1.1], o.tile);
    }
    if (o.kind === TOWN && o.w > 13) {
      const n = Math.max(1, Math.round(o.w / 11));
      for (const k of [1, -1]) for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * o.w * 0.86, z = k * run * 0.66, y = eave + (top - eave) * 0.34;
        s.box([x, y + 0.62, z - k * 0.8], [1.5, 1.5, 2], [0.9, 0.86, 0.76]).box([x, y + 0.72, z + k * 0.2], [1, 1, 0.08], TRIM).box([x, y + 0.72, z + k * 0.24], [0.8, 0.82, 0.06], [0.3, 0.42, 0.48]);
        s.box([x, y + 0.72, z + k * 0.27], [0.06, 0.82, 0.05], [0.97, 0.96, 0.92]);
        for (const e of [1, -1]) s.box([x + e * 0.5, y + 1.62, z - k * 0.75], [1.25, 0.1, 2.4], o.tile, [0, 0, -e * 0.6]);
      }
    }
  }
  const g = s.geometry();
  g.setAttribute('sun', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(o.sun), 1));
  return g;
}

/** Baut die Einzelheiten nur für die Häuser rund um die Kamera auf. */
export class HomeDetails extends THREE.Group {
  private readonly bins = new Map<string, Home[]>();
  private readonly ready = new Map<Home, THREE.Mesh>();
  private wanted: Home[] = [];
  private tick = 0;
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: common + `attribute vec3 color; attribute float sun; varying vec3 vP, vN, vC; varying float vS; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = color; vS = sunlight(vec2(floor(sun / 256.), mod(sun, 256.)) / 255.); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: common + `varying vec3 vP, vN, vC; varying float vS; void main() { vec3 n = normalize(vN); gl_FragColor = vec4(finish(haze(lit(vC, dot(n, uSun), vS * cloudShadow(vP.xz)) * (.93 + .07 * n.y), vP)), 1.); }`,
  });

  register(o: Home) {
    const k = `${Math.floor(o.x / BIN)},${Math.floor(o.z / BIN)}`, l = this.bins.get(k);
    if (l) l.push(o);
    else this.bins.set(k, [o]);
  }

  update(eye: THREE.Vector3) {
    const dist = (o: Home) => Math.hypot(o.x - eye.x, o.ground + 4 - eye.y, o.z - eye.z) - Math.max(o.w, o.d) / 2;
    if (this.tick++ % 12 === 0) {
      const near: Home[] = [], i = Math.floor(eye.x / BIN), j = Math.floor(eye.z / BIN);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of this.bins.get(`${i + a},${j + b}`) ?? []) if (dist(o) < REACH) near.push(o);
      this.wanted = near.sort((p, q) => dist(p) - dist(q)).slice(0, MAX);
      const want = new Set(this.wanted);
      for (const [o, m] of this.ready) {
        m.userData.on = want.has(o);
        if (!m.userData.on && this.ready.size > KEEP) { m.geometry.dispose(); this.remove(m); this.ready.delete(o); }
      }
    }
    const next = this.wanted.find((o) => !this.ready.has(o));
    if (next) {
      const m = new THREE.Mesh(build(next), this.mat);
      m.position.set(next.x, next.ground, next.z);
      m.rotation.y = next.a;
      m.userData.on = true;
      m.updateMatrixWorld();
      m.geometry.computeBoundingSphere();
      this.add(m);
      this.ready.set(next, m);
    }
    for (const m of this.ready.values()) m.visible = m.userData.on; // Three blendet aus, was ausserhalb des Bildes liegt
  }
}
