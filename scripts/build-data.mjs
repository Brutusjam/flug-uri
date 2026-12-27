// Bereitet die swisstopo-Daten für die App auf und schreibt sie nach public/data.
// Aufruf: npm run data   (lädt rund 70 MB plus Ausschnitte, Zwischenstand in .cache)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { fromUrl } from 'geotiff';
import { VectorTile } from '@mapbox/vector-tile';
import * as pbf from 'pbf';
import { createCanvas } from '@napi-rs/canvas';
import extract from 'extract-zip';

const Pbf = pbf.PbfReader ?? pbf.default;
const CACHE = path.resolve('.cache');
const OUT = path.resolve('public/data');
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const S3 = 'https://data.geo.admin.ch/';
const DEM = S3 + 'ch.swisstopo.swissaltiregio/swissaltiregio/swissaltiregio_2056_5728.tif';
const NAMES = S3 + 'ch.swisstopo.swissnames3d/swissnames3d_2026/swissnames3d_2026_2056.csv.zip';
const BOUNDS = S3 + 'ch.swisstopo.swissboundaries3d/swissboundaries3d_2026-01/swissboundaries3d_2026-01_2056_5728.gpkg.zip';
const TILES = 'https://vectortiles.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0';

// Etappe 1: Urnersee bis unteres Reusstal, dazu grobes Umland für den Horizont (LV95)
const NEAR = { e0: 2684000, n0: 1179000, e1: 2698000, n1: 1207000, step: 10 };
const FAR = { e0: 2660000, n0: 1144000, e1: 2724000, n1: 1216000, step: 40 };
// Ursprung der Spielwelt: x = Ost, z = Süd, y = Meter über Meer
const ORIGIN = { e: 2690000, n: 1195000 };

async function retry(fn, tries = 5) {
  for (let t = 1; ; t++) {
    try {
      return await fn();
    } catch (err) {
      if (t >= tries) throw err;
      await new Promise((r) => setTimeout(r, 800 * t));
    }
  }
}

// ---------- Koordinaten (Näherungsformeln von swisstopo, Genauigkeit rund 1 m)
function toLV95(lon, lat) {
  const p = (lat * 3600 - 169028.66) / 1e4;
  const l = (lon * 3600 - 26782.5) / 1e4;
  return [
    2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3,
    1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3,
  ];
}
function toWGS84(e, n) {
  const y = (e - 2.6e6) / 1e6;
  const x = (n - 1.2e6) / 1e6;
  return [
    ((2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3) * 100) / 36,
    ((16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x ** 3) * 100) / 36,
  ];
}

// ---------- Gelände: swissALTIRegio (COG, nur der nötige Ausschnitt)
async function terrain(name, area, quantum) {
  const w = (area.e1 - area.e0) / area.step;
  const h = (area.n1 - area.n0) / area.step;
  const raw = path.join(CACHE, `${name}-${w}x${h}.f32`);
  let grid;
  if (fs.existsSync(raw)) {
    grid = new Float32Array(new Uint8Array(fs.readFileSync(raw)).buffer);
  } else {
    const tif = await retry(() => fromUrl(DEM));
    const base = await tif.getImage();
    const [ox, oy] = base.getOrigin();
    let img = base;
    for (let i = 0; i < (await tif.getImageCount()); i++) {
      const cand = await tif.getImage(i);
      if (Math.round((base.getWidth() * 10) / cand.getWidth()) === area.step) img = cand;
    }
    const x0 = Math.round((area.e0 - ox) / area.step);
    const y0 = Math.round((oy - area.n1) / area.step);
    grid = new Float32Array(w * h);
    const B = 400;
    for (let y = 0; y < h; y += B)
      for (let x = 0; x < w; x += B) {
        const bw = Math.min(B, w - x);
        const bh = Math.min(B, h - y);
        const [r] = await retry(() => img.readRasters({ window: [x0 + x, y0 + y, x0 + x + bw, y0 + y + bh] }));
        for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) grid[(y + j) * w + x + i] = r[j * bw + i];
      }
    fs.writeFileSync(raw, Buffer.from(grid.buffer));
  }
  // Differenzen zum linken/oberen Nachbarn, danach gzip: klein und schnell zu lesen
  const q = Uint16Array.from(grid, (v) => Math.max(0, Math.round(v / quantum)));
  const d = Buffer.alloc(q.length * 2);
  for (let j = 0, k = 0; j < h; j++)
    for (let i = 0; i < w; i++, k++) {
      const a = i ? q[k - 1] : 0;
      const b = j ? q[k - w] : 0;
      const c = i && j ? q[k - w - 1] : 0;
      const delta = (q[k] - (i && j ? a + b - c : a + b)) & 0xffff;
      // Zickzack, dann in getrennte Byte-Ebenen
      const s = (delta << 16) >> 16;
      const zz = ((s << 1) ^ (s >> 31)) & 0xffff;
      d[k] = zz & 255;
      d[k + q.length] = zz >> 8;
    }
  const gz = zlib.gzipSync(d, { level: 9 });
  fs.writeFileSync(path.join(OUT, `${name}.bin`), gz);
  console.log(name, w, h, (gz.length / 1e6).toFixed(1) + ' MB');
  return { w, h, quantum, e0: area.e0, n1: area.n1, step: area.step, grid };
}

// ---------- Vektorkacheln der swisstopo-Basiskarte
async function tiles(z, area, layers) {
  const n = 2 ** z;
  const corners = [
    [area.e0, area.n0], [area.e1, area.n0], [area.e0, area.n1], [area.e1, area.n1],
  ].map(([e, nn]) => toWGS84(e, nn));
  const tx = corners.map(([lon]) => Math.floor(((lon + 180) / 360) * n));
  const ty = corners.map(([, lat]) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n));
  const jobs = [];
  for (let x = Math.min(...tx); x <= Math.max(...tx); x++) for (let y = Math.min(...ty); y <= Math.max(...ty); y++) jobs.push([x, y]);
  const dir = path.join(CACHE, 'vt');
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  console.log(`Kacheln z${z}: ${jobs.length}`);
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let job; (job = jobs.pop()); ) {
        const [x, y] = job;
        const file = path.join(dir, `${z}-${x}-${y}.pbf`);
        if (!fs.existsSync(file)) {
          const buf = await retry(async () => {
            const r = await fetch(`${TILES}/${z}/${x}/${y}.pbf`);
            if (!r.ok) throw new Error(`Kachel ${z}/${x}/${y}: ${r.status}`);
            return Buffer.from(await r.arrayBuffer());
          });
          fs.writeFileSync(file, buf);
        }
        const tile = new VectorTile(new Pbf(new Uint8Array(fs.readFileSync(file))));
        for (const id of layers) {
          const layer = tile.layers[id];
          if (!layer) continue;
          for (let i = 0; i < layer.length; i++) {
            const f = layer.feature(i);
            const rings = f.loadGeometry().map((ring) =>
              ring.map((p) => {
                const lon = ((x + p.x / layer.extent) / n) * 360 - 180;
                const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / layer.extent)) / n))) * 180) / Math.PI;
                return toLV95(lon, lat);
              }),
            );
            out.push({ id, cls: f.properties.class, sub: f.properties.subclass, h: f.properties.render_height, type: f.type, rings });
          }
        }
      }
    }),
  );
  return out;
}

const trace = (g, f, close) => {
  g.beginPath();
  for (const ring of f.rings) {
    ring.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    if (close) g.closePath();
  }
};
// Maske: Rot = Wald, Grün = Wasser, Blau = Strassen (nah) bzw. Gletscher (fern)
async function mask(file, area, px, draw) {
  const c = createCanvas((area.e1 - area.e0) / px, (area.n1 - area.n0) / px);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(1 / px, 0, 0, -1 / px, -area.e0 / px, area.n1 / px);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  draw((f, col) => {
    trace(g, f, true);
    g.fillStyle = col;
    g.fill('evenodd');
  }, (f, col, width) => {
    trace(g, f, false);
    g.strokeStyle = col;
    g.lineWidth = width;
    g.stroke();
  });
  const png = await c.encode('png');
  fs.writeFileSync(path.join(OUT, file), png);
  console.log(file, c.width, c.height, (png.length / 1e6).toFixed(1) + ' MB');
}

const ROADS = { motorway: 16, trunk: 12, primary: 9, secondary: 8, tertiary: 7, minor: 5, service: 5, track: 3.5, rail: 6 };

function buildings(features) {
  const skip = new Set(['storage_tank', 'underground', 'chimney', 'ventilation_shaft', 'roof', 'construction']);
  const seen = new Set();
  const rows = [];
  for (const f of features) {
    if (f.id !== 'building' || skip.has(f.cls)) continue;
    const r = f.rings[0];
    let best = null;
    for (let i = 1; i < r.length; i++) {
      const a = Math.atan2(r[i][1] - r[i - 1][1], r[i][0] - r[i - 1][0]);
      const c = Math.cos(a);
      const s = Math.sin(a);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, y] of r) {
        const u = x * c + y * s;
        const v = -x * s + y * c;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      const A = (u1 - u0) * (v1 - v0);
      if (!best || A < best.A) {
        const u = (u0 + u1) / 2;
        const v = (v0 + v1) / 2;
        best = { A, w: u1 - u0, d: v1 - v0, a, e: u * c - v * s, n: u * s + v * c };
      }
    }
    if (!best || best.A < 30) continue;
    if (best.d > best.w) {
      [best.w, best.d] = [best.d, best.w];
      best.a += Math.PI / 2;
    }
    const { e, n } = best;
    if (e < NEAR.e0 + 20 || e > NEAR.e1 - 20 || n < NEAR.n0 + 20 || n > NEAR.n1 - 20) continue;
    const key = `${Math.round(e / 6)},${Math.round(n / 6)}`; // doppelte Häuser an Kachelrändern
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push([e - ORIGIN.e, ORIGIN.n - n, best.w, best.d, Math.max(5, f.h ?? 6), best.a, f.cls === 'place_of_worship' ? 1 : 0]);
  }
  fs.writeFileSync(path.join(OUT, 'houses.bin'), zlib.gzipSync(Buffer.from(Float32Array.from(rows.flat()).buffer), { level: 9 }));
  console.log('Häuser', rows.length);
}

// ---------- Kantonsgrenze (GeoPackage-Geometrie, WKB)
function cantonUri(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  const row = db.prepare("select geom from tlm_kantonsgebiet where name = 'Uri'").get();
  const b = Buffer.from(row.geom);
  const env = [0, 32, 48, 48, 64][(b[3] >> 1) & 7];
  let o = 8 + env;
  const rings = [];
  const geom = () => {
    const le = b[o++] === 1;
    const u32 = () => { const v = le ? b.readUInt32LE(o) : b.readUInt32BE(o); o += 4; return v; };
    const f64 = () => { const v = le ? b.readDoubleLE(o) : b.readDoubleBE(o); o += 8; return v; };
    const code = u32();
    const type = (code & 0xffff) % 1000;
    const iso = Math.floor((code & 0xffff) / 1000);
    const dim = 2 + (iso === 3 ? 2 : iso ? 1 : 0) + (code & 0x80000000 ? 1 : 0) + (code & 0x40000000 ? 1 : 0);
    const count = u32();
    if (type === 3) {
      for (let i = 0; i < count; i++) {
        const m = u32();
        const ring = [];
        for (let j = 0; j < m; j++) {
          ring.push([f64(), f64()]);
          for (let k = 2; k < dim; k++) f64();
        }
        rings.push(ring);
      }
    } else for (let i = 0; i < count; i++) geom();
  };
  geom();
  return (e, n) => {
    let inside = false;
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++)
        if (r[i][1] > n !== r[j][1] > n && e < ((r[j][0] - r[i][0]) * (n - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    return inside;
  };
}

// ---------- Namen: swissNAMES3D
function readCsv(file) {
  const [head, ...lines] = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const cols = head.split(';');
  const ix = Object.fromEntries(cols.map((c, i) => [c, i]));
  return lines.map((l) => {
    const a = l.split(';');
    return { n: a[ix.NAME], o: a[ix.OBJEKTART], pop: a[ix.EINWOHNERKATEGORIE], h: +a[ix.HOEHE] || 0, e: +a[ix.E], no: +a[ix.N], z: +a[ix.Z] };
  });
}
function places(dir, inUri) {
  const inBox = (p, a, m = 0) => p.e > a.e0 + m && p.e < a.e1 - m && p.no > a.n0 + m && p.no < a.n1 - m;
  const pkt = readCsv(path.join(dir, 'swissNAMES3D_PKT.csv')).filter((p) => inBox(p, FAR, 2000));
  const ply = readCsv(path.join(dir, 'swissNAMES3D_PLY.csv')).filter((p) => inBox(p, FAR, 2000));
  const out = [];
  // `see`: aus welcher Entfernung der Name erscheint; `find`: entdeckbar
  const add = (p, kind, see, find) => {
    if (out.some((q) => q.k === kind && q.n === p.n.replace(/ UR$/, '') && Math.hypot(q.x + ORIGIN.e - p.e, ORIGIN.n - q.z - p.no) < 1500)) return;
    const uri = inUri(p.e, p.no);
    const y = kind === 'peak' ? p.h || p.z : p.z;
    out.push({ n: p.n.replace(/ UR$/, ''), k: kind, x: Math.round(p.e - ORIGIN.e), z: Math.round(ORIGIN.n - p.no), y: Math.round(y), see: Math.round(see), ...(find && uri && inBox(p, NEAR, 300) ? { find: 1 } : {}) });
  };
  // Gipfel nach Eigenständigkeit: Abstand zum nächsten höheren benannten Gipfel
  const peaks = pkt.filter((p) => /^(Alpiner Gipfel|Hauptgipfel|Gipfel)$/.test(p.o));
  for (const p of peaks) {
    const top = p.h || p.z;
    let iso = 20000;
    for (const q of peaks) if (q !== p && (q.h || q.z) > top) iso = Math.min(iso, Math.hypot(q.e - p.e, q.no - p.no));
    const near = inBox(p, NEAR);
    if (!near && iso < 2200) continue;
    add(p, 'peak', Math.min(26000, Math.max(1800, iso * (near ? 5 : 6))), iso > 700);
  }
  const POP = { "10'000 bis 49'999": 14000, "2'000 bis 9'999": 11000, "1'000 bis 1'999": 9000, '100 bis 999': 6500, '50 bis 99': 3000, '20 bis 49': 2200 };
  for (const p of pkt) {
    if (p.o === 'Ort' && POP[p.pop] && inBox(p, NEAR)) add(p, 'ort', POP[p.pop], POP[p.pop] >= 6500);
    if (p.o === 'Ort' && p.pop === '< 20' && inBox(p, NEAR)) add(p, 'weiler', 1300, false);
    if (p.o === 'Pass' && inBox(p, NEAR)) add(p, 'pass', 3500, true);
  }
  // Die CSV nennt keine Talgrösse, darum sind die grösseren Täler hier von Hand gewählt
  const MAIN_VALLEYS = new Set(['Erstfeldertal', 'Grosstal', 'Chlital', 'Riedertal', 'Gitschital', 'Gruontal', 'Brunnital', 'Choltal', 'Schächental']);
  for (const p of ply) {
    if (!inBox(p, NEAR)) continue;
    if (/^(Tal|Haupttal)$/.test(p.o)) add(p, 'tal', MAIN_VALLEYS.has(p.n) ? 7000 : 1800, MAIN_VALLEYS.has(p.n));
    if (/^(See|Seeteil)$/.test(p.o)) add(p, 'see', p.o === 'Seeteil' ? 9000 : 3500, true);
    if (p.o === 'Gletscher') add(p, 'gletscher', 5000, false);
  }
  // Als Tal führt swissNAMES3D das Reusstal nicht, darum Name und Punkt von Hand
  add({ n: 'Reusstal', o: 'Tal', e: 2691300, no: 1191300, z: 450 }, 'tal', 12000, true);
  const ruetli = pkt.find((p) => p.n === 'Rütli' && Math.hypot(p.e - 2687815, p.no - 1202660) < 50);
  if (ruetli) add(ruetli, 'ort', 6500, true);
  return out;
}

async function unzip(url, name) {
  const dir = path.join(CACHE, name);
  const zip = path.join(CACHE, name + '.zip');
  if (!fs.existsSync(zip)) fs.writeFileSync(zip, await retry(async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }));
  if (!fs.existsSync(dir) || !fs.readdirSync(dir).length) await extract(zip, { dir });
  return dir;
}

const near = await terrain('near', NEAR, 0.2);
const far = await terrain('far', FAR, 0.5);
const v14 = await tiles(14, NEAR, ['landcover', 'water', 'waterway', 'building', 'transportation']);
const v10 = await tiles(10, FAR, ['landcover', 'water']);
await mask('near-mask.png', NEAR, 5, (fill, line) => {
  for (const f of v14) {
    if (f.id === 'landcover' && f.cls === 'wood' && /^(forest|loose_forest)$/.test(f.sub)) fill(f, '#f00');
    else if (f.id === 'water' && f.cls !== 'pool') fill(f, '#0f0');
    else if (f.id === 'waterway' && f.type === 2 && /^(river|stream)$/.test(f.cls)) line(f, '#0f0', f.cls === 'river' ? 16 : 4);
    else if (f.id === 'transportation' && f.type === 2 && ROADS[f.cls]) line(f, '#00f', ROADS[f.cls]);
  }
});
await mask('far-mask.png', FAR, 20, (fill) => {
  for (const f of v10) {
    if (f.id === 'water') fill(f, '#0f0');
    else if (f.sub === 'forest') fill(f, '#f00');
    else if (f.cls === 'ice') fill(f, '#00f');
  }
});
buildings(v14);
const boundsDir = await unzip(BOUNDS, 'bounds');
const list = places(await unzip(NAMES, 'names'), cantonUri(path.join(boundsDir, fs.readdirSync(boundsDir).find((f) => f.endsWith('.gpkg')))));
const strip = ({ grid, ...m }) => ({ ...m, x0: m.e0 - ORIGIN.e, z0: ORIGIN.n - m.n1 });
fs.writeFileSync(path.join(OUT, 'world.json'), JSON.stringify({ origin: ORIGIN, near: strip(near), far: strip(far), places: list }));
console.log('Namen', list.length, 'davon entdeckbar', list.filter((p) => p.find).length);
