// Wandelt Beats Modell «Telldenkmal Altdorf mit Turm» in ein leichtes Netz für die App um.
// Aufruf: node scripts/build-tell.mjs <Netz des Modells als JSON, Format «built 1»>
import fs from 'node:fs';
import zlib from 'node:zlib';
import { MeshoptSimplifier as MS } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
const OUT = new URL('../public/data/tell.bin', import.meta.url);
const j = JSON.parse(fs.readFileSync(process.argv[2]));
const f32=s=>{const b=Buffer.from(s,'base64');return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))};
const u32=s=>{const b=Buffer.from(s,'base64');return new Uint32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))};
const bodies=j.bodies.map(b=>{const s=j.shapes[b.shape];return {name:b.id.split('#')[1],color:b.color,m:b.matrix,pos:f32(s.positions),nor:f32(s.normals),idx:u32(s.indices),faces:s.faces,vol:s.volume}});
await MS.ready;
const S = 0.1135; // Meter je Millimeter im Modell
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// Farben im gemalten Stil: heller und kräftiger als das Druckmodell
const PAINT = { figurengruppe: '#5a7d6c', dach: '#56666b', traufe: '#6d6a62', postament: '#a5806d', podest: '#bdb6a6', granitsockel: '#b9b3a4', platz: '#aca595', gesims_1: '#8d887c', gesims_2: '#8d887c', schaftkern: '#7d776b', front_wand: '#857c6c', tafel: '#3a5549', wandbild_himmel: '#9cc3dc', wandbild_berge: '#77808a', wandbild_wald: '#4f6449', wandbild_wiese: '#a5a65c', wandbild_flaechen: '#86803f', wandbild_wolken: '#e3e8ea', wandbild_schnee: '#f4f3f0', wandbild_dorf: '#e6dcc4', front_grau: '#8b8a80', links_grau: '#8b8a80', rechts_grau: '#8b8a80', hinten_grau: '#8b8a80' };
const VARY = { platz: .16, podest: .1, granitsockel: .16, links_quader: .2, rechts_quader: .2, hinten_quader: .2, front_rot: .18, front_grau: .16, front_gelb: .14, links_rot: .14, rechts_rot: .14, hinten_rot: .14, links_gelb: .12, rechts_gelb: .12, hinten_gelb: .12, links_grau: .12, rechts_grau: .12, hinten_grau: .12, dach: .1, wandbild_wiese: .12, wandbild_flaechen: .1, wandbild_berge: .1, wandbild_wald: .1 };
const LETTER = { tafel: [-31.6, -31.43, -31.3, hex('#d8c98a')], wandbild_schrift: [-29.75, -29.67, -29.6, hex('#4b443c')] };
// erlaubte Abweichung in mm: [nah, fern]
const ERR = { figurengruppe: [.16, .8], platz: [.12, 3], inschrift: [.06, 9], wandbild_schrift: [.06, 9], tafel: [.09, 2] };
const DROP_FAR = new Set(['inschrift', 'wandbild_schrift', 'wandbild_wolken']);

function part(b, k, far) {
  const name = b.name.replace(/\[.*/, ''), m = b.m;
  if (far && DROP_FAR.has(name)) return null;
  const sculpt = name === 'figurengruppe', body = hex(PAINT[name] ?? b.color), vary = VARY[name] ?? 0;
  const key = new Map(), P = [], N = [], C = [], idx = [];
  const face = new Int32Array(b.idx.length / 3);
  b.faces.forEach((f, i) => { for (let t = f.first; t < f.first + f.count; t++) face[t] = i; });
  for (let t = 0; t < b.idx.length / 3; t++) {
    const tint = 1 + (hash(face[t] + k * 977) - .5) * 2 * vary * (sculpt ? 0 : 1), warm = (hash(face[t] * 3.7 + k) - .5) * vary * .5;
    const v = [];
    for (let c = 0; c < 3; c++) {
      const i = b.idx[t * 3 + c] * 3, x = b.pos[i], y = b.pos[i + 1], z = b.pos[i + 2], a = b.nor[i], d = b.nor[i + 1], e = b.nor[i + 2];
      const q = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
      const n = [m[0] * a + m[4] * d + m[8] * e, m[1] * a + m[5] * d + m[9] * e, m[2] * a + m[6] * d + m[10] * e];
      v.push([q, n]);
    }
    // Unterseiten am Boden sieht niemand
    if (v.every(([q, n]) => n[2] < -.9 && q[2] < -2.5)) continue;
    // Fugen im Pflaster: Farbe statt Wände
    if (name === 'platz' && Math.abs(v[0][1][2]) < .9 && v.every(([q]) => q[2] < -2.8 && Math.abs(q[0]) < 55 && q[1] < 39.3 && q[1] > -85)) continue;
    // erhabene Buchstaben: eigene Farbe, die winzigen Seitenwände fallen weg
    const text = LETTER[name], flat = Math.abs(v[0][1][1]) > .9;
    const ys = v.map(([q]) => q[1]), letter = text && ys.every((y) => y > text[0] && y < text[1]);
    if (text && !flat && ys.every((y) => y > text[0] && y < text[2])) continue;
    const joint = name === 'platz' && v[0][1][2] > .9 && v.every(([q]) => q[2] < -3 && q[2] > -3.3);
    const base = letter ? text[3] : joint ? body.map((w) => w * .62) : body;
    for (const [q, n] of v) {
      const id = q.map((w) => Math.round(w * 500)).join() + '|' + (sculpt ? '' : n.map((w) => Math.round(w * 20)).join() + '|' + (vary ? face[t] : letter ? 'x' : ''));
      let j = key.get(id);
      if (j === undefined) { j = P.length / 3; key.set(id, j); P.push(...q); N.push(...n); C.push(base[0] * tint * (1 + warm), base[1] * tint, base[2] * tint * (1 - warm)); }
      idx.push(j);
    }
  }
  const pos = new Float32Array(P), src = new Uint32Array(idx);
  const err = (ERR[name] ?? [.05, .9])[far ? 1 : 0];
  const target = sculpt ? (far ? 900 : 13000) * 3 : 0;
  let out;
  if (sculpt) { [out] = MS.simplify(src, pos, 3, target, far ? 4 : 1, ['ErrorAbsolute']); }
  else {
    const attr = new Float32Array(pos.length); attr.set(N);
    [out] = far ? MS.simplifySloppy && err > 2 ? MS.simplifySloppy(src, pos, 3, null, 300 * 3, err, ['ErrorAbsolute']) : MS.simplify(src, pos, 3, 0, err, ['ErrorAbsolute', 'Permissive'].slice(0, 1)) : MS.simplifyWithAttributes(src, pos, 3, attr, 3, [.02, .02, .02], null, 0, err, ['ErrorAbsolute']);
  }
  // Wo flache Seiten zusammenstossen, gilt die Dreiecksnormale
  return { name, pos, N, C, idx: out, sculpt };
}

/** Kleiner Strahlenbaum für die Schatten in Ecken */
function tree(T) {
  const n = T.length / 9, order = Uint32Array.from({ length: n }, (_, i) => i), nodes = [];
  const cen = (i, a) => T[i * 9 + a] + T[i * 9 + 3 + a] + T[i * 9 + 6 + a];
  const make = (s, e) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let k = s; k < e; k++) for (let c = 0; c < 9; c++) { const v = T[order[k] * 9 + c]; if (v < lo[c % 3]) lo[c % 3] = v; if (v > hi[c % 3]) hi[c % 3] = v; }
    const id = nodes.push({ lo, hi, s, e, l: -1, r: -1 }) - 1;
    if (e - s > 6) { const d = hi.map((v, a) => v - lo[a]), a = d.indexOf(Math.max(...d)); order.subarray(s, e).sort((p, q) => cen(p, a) - cen(q, a)); const mid = (s + e) >> 1; nodes[id].l = make(s, mid); nodes[id].r = make(mid, e); }
    return id;
  };
  make(0, n);
  return (o, d, max) => {
    const st = [0];
    while (st.length) {
      const q = nodes[st.pop()]; let a = 1e-4, b = max;
      for (let k = 0; k < 3; k++) { const i = 1 / (d[k] || 1e-9), t0 = (q.lo[k] - o[k]) * i, t1 = (q.hi[k] - o[k]) * i; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); }
      if (a > b) continue;
      if (q.l >= 0) { st.push(q.l, q.r); continue; }
      for (let k = q.s; k < q.e; k++) {
        const i = order[k] * 9, e1 = [T[i + 3] - T[i], T[i + 4] - T[i + 1], T[i + 5] - T[i + 2]], e2 = [T[i + 6] - T[i], T[i + 7] - T[i + 1], T[i + 8] - T[i + 2]];
        const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
        if (Math.abs(det) < 1e-12) continue;
        const s = [o[0] - T[i], o[1] - T[i + 1], o[2] - T[i + 2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) continue;
        const r = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det; if (v < 0 || u + v > 1) continue;
        const t = (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]) / det; if (t > .02 && t < max) return true;
      }
    }
    return false;
  };
}
const DIRS = Array.from({ length: 40 }, (_, i) => { const z = 1 - (2 * i + 1) / 40, a = i * 2.39996, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });

function build(far) {
  const parts = bodies.map((b, k) => part(b, k, far)).filter(Boolean), T = [], V = new Map(), rows = [], index = [];
  const count = {};
  for (const p of parts) { for (const i of p.idx) T.push(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]); count[p.name] = (count[p.name] ?? 0) + p.idx.length / 3; }
  const hit = tree(new Float32Array(T));
  for (const [pi, p] of parts.entries()) {
    const smooth = p.sculpt ? new Float32Array(p.pos.length) : null, tri = (t) => {
      const [a, b, c] = [0, 1, 2].map((k) => p.idx[t + k] * 3), q = p.pos;
      const u = [0, 1, 2].map((k) => q[b + k] - q[a + k]), v = [0, 1, 2].map((k) => q[c + k] - q[a + k]);
      return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    };
    if (smooth) for (let t = 0; t < p.idx.length; t += 3) { const n = tri(t); for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) smooth[p.idx[t + k] * 3 + a] += n[a]; }
    for (let t = 0; t < p.idx.length; t += 3) {
      const g = tri(t), gl = Math.hypot(...g); if (gl < 1e-7) continue;
      for (let k = 0; k < 3; k++) {
        const i = p.idx[t + k], o = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]];
        let n = smooth ? [smooth[i * 3], smooth[i * 3 + 1], smooth[i * 3 + 2]] : [p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]];
        let l = Math.hypot(...n) || 1; n = n.map((w) => w / l);
        if (n[0] * g[0] + n[1] * g[1] + n[2] * g[2] < .55 * gl) n = g.map((w) => w / gl);
        const id = `${pi}|${i}|${n.map((w) => Math.round(w * 24)).join()}`;
        let j = V.get(id);
        if (j === undefined) {
          // leicht zur Dreiecksmitte gerückt, damit Kanten nicht sich selbst treffen
          const mid = [0, 1, 2].map((a) => (p.pos[p.idx[t] * 3 + a] + p.pos[p.idx[t + 1] * 3 + a] + p.pos[p.idx[t + 2] * 3 + a]) / 3), ml = Math.hypot(mid[0] - o[0], mid[1] - o[1], mid[2] - o[2]) || 1, step = Math.min(.25, ml * .3);
          const from = o.map((w, a) => w + n[a] * .05 + ((mid[a] - w) / ml) * step);
          let open = 0, all = 0;
          for (const d of DIRS) { const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (c < .08) continue; all += c; if (!hit(from, d, 14) && !(d[2] < 0 && from[2] + d[2] * 14 < -3)) open += c; else if (d[2] < 0 && !hit(from, d, 14)) open += c * .55; }
          const ao = /^(tafel|wandbild|inschrift)/.test(p.name) ? .97 : p.name === 'postament' ? .82 + .18 * Math.min(1, open / all) : .42 + .58 * Math.min(1, (open / all) * 1.08);
          j = rows.length; V.set(id, j);
          const c = [0, 1, 2].map((a) => p.C[i * 3 + a] * (ao + (1 - ao) * [0, .02, .1][a]));
          // drehen: vorne (-y) wird -z, oben (z) wird y
          rows.push([-o[0] * S, (o[2] + 2.857) * S, o[1] * S, -n[0], n[2], n[1], ...c]);
        }
        index.push(j);
      }
    }
  }
  console.log(far ? 'fern' : 'nah', index.length / 3, 'Dreiecke', rows.length, 'Punkte', JSON.stringify(count));
  return { rows, index };
}
const lods = [build(false), build(true)], chunks = [], head = new Uint32Array([lods[0].rows.length, lods[0].index.length, lods[1].rows.length, lods[1].index.length]);
chunks.push(Buffer.from(head.buffer));
for (const { rows, index } of lods) {
  const p = new Int16Array(rows.length * 4), n = new Int8Array(rows.length * 4), c = new Uint8Array(rows.length * 4), x = new Uint32Array(index);
  rows.forEach((r, i) => { for (let a = 0; a < 3; a++) { p[i * 4 + a] = Math.round(r[a] * 1000); n[i * 4 + a] = Math.round(r[3 + a] * 127); c[i * 4 + a] = Math.max(0, Math.min(255, Math.round(r[6 + a] * 255))); } });
  for (const a of [p, n, c, x]) chunks.push(Buffer.from(a.buffer));
}
const raw = Buffer.concat(chunks), gz = zlib.gzipSync(raw, { level: 9 }); fs.writeFileSync(OUT, gz); console.log('Datei', raw.length, gz.length);
