// Nur für die Entwicklung: sucht einmal im ganzen Gebiet passende Orte für Tiere und Wanderer.
// Aufruf in der Konsole: await uri.survey()   oder für ein neues Teilgebiet uri.survey((x, z) => z > 35000, 0.2):
// das behält alle bisherigen Orte und sucht nur dort weitere, hier ein Fünftel der vollen Zahl.   Das Ergebnis gehört nach public/data/sites.json
import * as THREE from 'three';
import type { Kind } from './animal';
import type { Journey } from './journey';
import { random } from './mesh';
import type { Walker } from './walk';
import { RULES, type Wildlife } from './wildlife';
import { SITES } from './landmarks';
import type { Houses } from './houses';
import { HOUSE, type Dairy, type Sites, type World } from './world';

const HIKERS = 30;

export async function survey(world: World, walker: Walker, journey: Journey, wild: Wildlife, only?: (x: number, z: number) => boolean, share = 1): Promise<Sites> {
  const { near } = world, { x0, z0 } = near.meta;
  await near.load((x0 + near.x1) / 2, (z0 + near.z1) / 2, 60000);
  const ground = (x: number, z: number) => new THREE.Vector3(x, world.height(x, z), z), round = (v: number) => Math.round(v * 10) / 10;
  const herds: Sites['herds'] = only ? [...world.sites.herds] : [], lost: Sites['lost'] = only ? [...world.sites.lost] : [];
  const hikers = lost.length + Math.round(HIKERS * share);
  const rnd = random(1291), kinds = Object.keys(RULES) as Kind[];
  // Jede Gruppe mit einem Landeplatz, von dem man hingehen kann
  kinds.forEach((kind, id) => {
    const rule = RULES[kind];
    let left = Math.round(rule.count * share);
    for (let t = 0; t < 90000 && left; t++) {
      const x = x0 + rnd() * (near.x1 - x0), z = z0 + rnd() * (near.z1 - z0);
      if ((only && !only(x, z)) || !near.contains(x, z, 900) || !wild.ok(kind, x, z)) continue;
      let good = 0, rock = 0;
      for (let i = 0; i < 12; i++) {
        const c = Math.cos(i * 0.524), s = Math.sin(i * 0.524);
        if (wild.ok(kind, x + c * 14, z + s * 14)) good++;
        rock = Math.max(rock, walker.slope(x + c * 45, z + s * 45), walker.slope(x + c * 80, z + s * 80));
      }
      if (good < 9 || rock < rule.rock) continue;
      if (herds.some((h) => Math.hypot(h[1] - x, h[2] - z) < (h[0] === id ? 2200 : 650))) continue;
      const spot = journey.search(x, z, 150, 330, 0.55, (px, pz) => journey.walkable(px, pz, new THREE.Vector3(x, 0, z)));
      if (!spot) continue;
      herds.push([id, round(x), round(z), round(spot.x), round(spot.z)]);
      left--;
    }
  });
  // Wanderer: eine Alpwiese im Nebel, daneben ein Landeplatz und weiter oben ein freier Platz an der Sonne
  for (let t = 0; t < 90000 && lost.length < hikers; t++) {
    const x = x0 + rnd() * (near.x1 - x0), z = z0 + rnd() * (near.z1 - z0);
    if ((only && !only(x, z)) || !near.contains(x, z, 1500)) continue;
    const y = world.height(x, z);
    if (y < 800 || y > 2050 || world.ice(x, z) || !journey.landable(x, z, 0.5)) continue;
    if (lost.some((s) => Math.hypot(s[0] - x, s[1] - z) < 1600)) continue;
    const at = ground(x, z);
    let goal: THREE.Vector3 | null = null;
    for (let r = 140; r <= 400 && !goal; r += 20)
      for (let i = 0; i < 20 && !goal; i++) {
        const p = ground(x + Math.cos(i * 0.314) * r, z + Math.sin(i * 0.314) * r);
        if (p.y - y > 74 && p.y - y < 115 && journey.landable(p.x, p.z, 0.45) && journey.walkable(p.x, p.z, at)) goal = p;
      }
    if (!goal) continue;
    const top = goal.y - 28;
    const spot = journey.search(x, z, 150, 250, 0.45, (px, pz) => world.height(px, pz) < top - 38 && journey.walkable(px, pz, at) && journey.walkable(x, z, ground(px, pz)));
    if (spot) lost.push([x, z, spot.x, spot.z, goal.x, goal.z].map(round) as Sites['lost'][number]);
  }
  near.pins = [];
  return { ...world.sites, herds, lost };
}

/** Alpen mit Hütte in der Nähe, Namen und Lage aus swissNAMES3D. Für ein neues Gebiet hier ergänzen. */
const ALPS: [string, number, number][] = [
  ['Blackenalp', -7860, 8391], ['Gitschenen', -9127, 77], ['Musenalp', -5599, 2106], ['Gitschenberg', -2231, 2626], ['Alplen', 3207, -4218], ['Spilau', 5209, -3571],
  ['Waldnacht', -2344, 6971], ['Catrina', -1257, 6259], ['Chüeplangg', -3276, 10280], ['Riedstafel', 1158, 11110], ['Tritt', -5889, -5029], ['Rinderstafel', 871, 15274],
  ['Hundsalp', -8298, 17956], ['Guferalp', -11444, 17296], ['Göscheneralp', -7382, 27558], ['Obermatt', 3285, 22617], ['Oberchäseren', -8955, 37162], ['Steinstafel', -12115, 34917],
  ['Gigenstafel', -2023, 31443], ['Unteralp', 1308, 30602], ['Gurschenalp', -1100, 30635], ['Alpe di Rodont', -4265, 36849], ['Alpe di Fieud', -4150, 40700], ['Alpe di Sorescia', -1682, 38931],
  // Schächental, Urnerboden, Maderanertal
  ['Sittlisalp', 9527, 6495], ['Nideralp', 14420, 4567], ['Wannelen', 12976, 5038], ['Kinzig', 7402, -340], ['Obere Gisleralp', 8372, 306], ['Ruosalp', 16812, 78], ['Äsch', 15232, 3718], ['Vorfrutt', 19075, 2722],
  ['Urnerboden', 21342, 816], ['Firnen', 19981, 906], ['Lidernen', 6758, -3215], ['Griesstal', 8518, 8078], ['Gnof', 12348, 11597], ['Stäfel', 11054, 12077], ['Oberalp', 9247, 16773], ['Etzli', 7526, 17733],
  // Isental
  ['Gossalp', -8874, 2847],
];
/** Grössere Talorte mit Käserei */
const TOWNS: [string, number, number][] = [['Altdorf', 1870, 2000], ['Erstfeld', 2468, 8756], ['Andermatt', -1439, 29500], ['Airolo', 346, 41407]];

/** Sucht je Alp und Talort ein Haus mit freiem Vorplatz und Landeplatz. Aufruf: await uri.dairies() */
export async function dairies(world: World, walker: Walker, journey: Journey, houses: Houses): Promise<Pick<Sites, 'alps' | 'dairies'>> {
  const { near, houses: H } = world, round = (v: number) => Math.round(v * 100) / 100;
  const pick = async ([name, cx, cz]: [string, number, number], reach: number, min: number, max: number): Promise<Dairy | null> => {
    near.pins = [];
    await near.load(cx, cz, reach + 300);
    let best: Dairy | null = null, least = Infinity;
    for (let i = 0; i < H.length; i += HOUSE) {
      const [x, z, w0, d0, , a, church] = H.subarray(i, i + HOUSE), area = w0 * d0, far = Math.hypot(x - cx, z - cz);
      if (far > reach || area < min || area > max || church || SITES.some((s) => Math.hypot(s.x - x, s.z - z) < 160)) continue;
      for (const [dx, dz, half] of [[Math.cos(a), -Math.sin(a), w0], [-Math.cos(a), Math.sin(a), w0], [Math.sin(a), Math.cos(a), d0], [-Math.sin(a), -Math.cos(a), d0]]) {
        const r = half * 0.56 + 2.3, px = x + dx * r, pz = z + dz * r, y = world.height(px, pz);
        const flat = [-3, -1.5, 0, 1.5, 3].every((k) => { const qx = px - dz * k, qz = pz + dx * k; return walker.standable(qx, qz) && Math.abs(world.height(qx, qz) - y) < 0.7 && houses.top(qx, qz, 1.1) === -Infinity && near.cover(qx, qz)[0] < 110 && near.cover(qx, qz)[1] < 90; });
        if (!flat) continue;
        const at = new THREE.Vector3(px, y, pz);
        const spot = journey.search(px, pz, 13, 45, 0.42, (qx, qz) => {
          const from = new THREE.Vector3(qx, world.height(qx, qz), qz), free = (k: number) => houses.top(px + (qx - px) * k, pz + (qz - pz) * k, 0.8) === -Infinity;
          return journey.walkable(px, pz, from) && journey.walkable(qx, qz, at) && [0.1, 0.3, 0.5, 0.7, 0.9].every(free);
        });
        if (!spot) continue;
        const cost = far + spot.distanceTo(at) * 3 + walker.slope(px, pz) * 80;
        if (cost < least) { least = cost; best = [name, round(px), round(pz), round(Math.atan2(dx, -dz)), round(spot.x), round(spot.z), round(x), round(z)]; }
      }
    }
    return best;
  };
  const alps: Dairy[] = [], valley: Dairy[] = [];
  for (const a of ALPS) { const d = await pick(a, 260, 40, 420); if (d) alps.push(d); else console.log('Kein Platz:', a[0]); }
  for (const t of TOWNS) { const d = await pick(t, 700, 150, 520); if (d) valley.push(d); else console.log('Kein Platz:', t[0]); }
  near.pins = [];
  return { alps, dairies: valley };
}
