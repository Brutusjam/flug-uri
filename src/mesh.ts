import * as THREE from 'three';

export type V3 = [number, number, number];
export const unit = (v: number[]): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Sammelt Dreiecke mit Normalen und Farben zu einer Geometrie. */
export class TriangleSoup {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  tri(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, ca: V3, cb: V3 = ca, cc: V3 = ca) {
    this.p.push(...a, ...b, ...c);
    this.n.push(...na, ...nb, ...nc);
    this.c.push(...ca, ...cb, ...cc);
  }
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, col: V3) {
    this.tri(a, b, c, n, n, n, col);
    this.tri(a, c, d, n, n, n, col);
  }
  /** Übernimmt eine fertige Geometrie, verschoben und eingefärbt. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: V3) {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.attributes.position, n = src.attributes.normal;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const at = (i: number): V3 => v.fromBufferAttribute(p, i).applyMatrix4(m).toArray() as V3;
    const no = (i: number): V3 => v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray() as V3;
    for (let i = 0; i < p.count; i += 3) this.tri(at(i), at(i + 1), at(i + 2), no(i), no(i + 1), no(i + 2), color);
    return this;
  }
  get size() {
    return this.p.length;
  }
  /** Spiegelt alles ab der gemerkten Stelle seitlich */
  mirror(from: number) {
    for (let i = from; i < this.p.length; i += 9)
      for (const a of [this.p, this.n, this.c]) {
        const t = a.slice(i, i + 9);
        if (a !== this.c) for (const k of [0, 3, 6]) t[k] *= -1;
        for (let k = 0; k < 3; k++) { a[i + k] = t[k]; a[i + 3 + k] = t[6 + k]; a[i + 6 + k] = t[3 + k]; }
      }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(this.attributes())) g.setAttribute(k, a);
    return g;
  }
  attributes() {
    return {
      position: new THREE.Float32BufferAttribute(this.p, 3),
      normal: new THREE.Float32BufferAttribute(this.n, 3),
      color: new THREE.Float32BufferAttribute(this.c, 3),
    };
  }
}

export function instanced(base: ReturnType<TriangleSoup['attributes']>, extra: Record<string, THREE.InstancedBufferAttribute>) {
  const g = new THREE.InstancedBufferGeometry();
  for (const [k, a] of Object.entries({ ...base, ...extra })) g.setAttribute(k, a);
  return g;
}

/** Kleiner, reproduzierbarer Zufallsgenerator */
export function random(seed: number) {
  let s = (Math.abs(seed | 0) % 2147483646) + 1;
  for (let i = 0; i < 3; i++) s = (s * 16807) % 2147483647;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
