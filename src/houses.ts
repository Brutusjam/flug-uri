import * as THREE from 'three';
import { TriangleSoup, instanced, random, unit, type V3 } from './mesh';
import { common, shared } from './shaders';
import type { World } from './world';

const CHUNK = 1280;
const REACH = 11000;
const WHITE: V3 = [1, 1, 1];

/** Farbe Weiss = Dach (wird pro Haus eingefärbt), alles andere bleibt. */
function house(wall: V3, rise: number) {
  const s = new TriangleSoup();
  const e = 0.5, y = 0.72, t = y + rise, o = 0.58;
  s.quad([-e, 0, e], [e, 0, e], [e, y, e], [-e, y, e], [0, 0, 1], wall);
  s.quad([e, 0, -e], [-e, 0, -e], [-e, y, -e], [e, y, -e], [0, 0, -1], wall);
  for (const k of [1, -1]) {
    const n: V3 = [k, 0, 0];
    s.quad([k * e, 0, e], [k * e, 0, -e], [k * e, y, -e], [k * e, y, e], n, wall);
    s.tri([k * e, y, e], [k * e, y, -e], [k * e, t, 0], n, n, n, wall);
    s.quad([-o, 0.68, k * o], [o, 0.68, k * o], [o, t + 0.03, 0], [-o, t + 0.03, 0], unit([0, 1, 0.8 * k]), WHITE);
  }
  return s.attributes();
}
function tower() {
  const s = new TriangleSoup();
  for (const [X, Z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const px = -Z * 0.5, pz = X * 0.5;
    const a: V3 = [X * 0.5 + px, 0, Z * 0.5 + pz], b: V3 = [X * 0.5 - px, 0, Z * 0.5 - pz];
    const up = (v: V3): V3 => [v[0], 0.6, v[2]];
    s.quad(a, b, up(b), up(a), [X, 0, Z], [0.95, 0.93, 0.86]);
    const n = unit([X, 0.3, Z]);
    s.tri(up(a), up(b), [0, 1, 0], n, n, n, [0.35, 0.45, 0.42]);
  }
  return s.attributes();
}
const SHAPES = [house([0.93, 0.9, 0.8], 0.5), house([0.86, 0.85, 0.8], 0.12), tower()];
const ROOFS = [[0.72, 0.33, 0.22], [0.62, 0.29, 0.21], [0.55, 0.36, 0.27], [0.78, 0.42, 0.27]];

export class Houses extends THREE.Group {
  private readonly chunks: { mesh: THREE.Mesh; sphere: THREE.Sphere }[] = [];

  constructor(world: World) {
    super();
    const mat = new THREE.ShaderMaterial({
      uniforms: shared,
      side: THREE.DoubleSide,
      vertexShader: common + /* glsl */ `
attribute vec3 color;
attribute vec4 spot; // x, y, z, Winkel
attribute vec3 size;
attribute vec4 tint;
varying vec3 vP, vC;
void main() {
  float s = smoothstep(${REACH.toFixed(1)}, ${(REACH * 0.8).toFixed(1)}, distance(spot.xyz, uCam));
  mat2 r = mat2(cos(spot.w), -sin(spot.w), sin(spot.w), cos(spot.w));
  vec3 q = position * size;
  q.y *= s;
  q.xz = r * q.xz;
  vec3 n = normal;
  n.xz = r * n.xz;
  vP = spot.xyz + q;
  vec3 c = color.r > .99 ? tint.rgb : color;
  vC = lit(c, dot(normalize(n), uSun), tint.a * cloudShadow(spot.xz));
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
      fragmentShader: common + `varying vec3 vP, vC; void main() { gl_FragColor = vec4(finish(haze(vC, vP)), 1.); }`,
    });
    const groups = new Map<string, number[][]>();
    const put = (shape: number, row: number[]) => {
      const k = `${shape},${Math.floor(row[0] / CHUNK)},${Math.floor(row[2] / CHUNK)}`;
      let g = groups.get(k);
      if (!g) groups.set(k, (g = []));
      g.push(row);
    };
    const rnd = random(99);
    const H = world.houses;
    for (let i = 0; i < H.length; i += 7) {
      const [x, z, w, d, h, a, church] = H.subarray(i, i + 7);
      const y = world.near.height(x, z) - 1;
      const sun = world.near.sunlit(x, z);
      const big = w * d > 900 && !church;
      put(big ? 1 : 0, [x, y, z, a, w * 1.18, h * 1.25, d * 1.18, ...(big ? [0.62, 0.62, 0.6] : ROOFS[(rnd() * 4) | 0]), sun]);
      if (church && w > 18) put(2, [x + Math.cos(a) * w * 0.5, y, z - Math.sin(a) * w * 0.5, a, 9, 46, 9, 1, 1, 1, sun]);
    }
    for (const [key, rows] of groups) {
      const n = rows.length;
      const pick = (from: number, len: number) => Float32Array.from(rows.flatMap((r) => r.slice(from, from + len)));
      const g = instanced(SHAPES[+key[0]], {
        spot: new THREE.InstancedBufferAttribute(pick(0, 4), 4),
        size: new THREE.InstancedBufferAttribute(pick(4, 3), 3),
        tint: new THREE.InstancedBufferAttribute(pick(7, 4), 4),
      });
      g.instanceCount = n;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      const sphere = new THREE.Box3().setFromPoints(rows.map((r) => new THREE.Vector3(r[0], r[1], r[2]))).getBoundingSphere(new THREE.Sphere());
      sphere.radius += 60;
      this.chunks.push({ mesh, sphere });
      this.add(mesh);
    }
  }
  update(eye: THREE.Vector3, fr: THREE.Frustum) {
    for (const { mesh, sphere } of this.chunks) mesh.visible = sphere.distanceToPoint(eye) < REACH && fr.intersectsSphere(sphere);
  }
}
