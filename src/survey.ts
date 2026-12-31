// Nur für die Entwicklung: sucht einmal im ganzen Gebiet passende Orte für Tiere und Wanderer.
// Aufruf in der Konsole: await uri.survey()   oder für ein neues Teilgebiet uri.survey((x, z) => z > 35000, 0.2):
// das behält alle bisherigen Orte und sucht nur dort weitere, hier ein Fünftel der vollen Zahl.   Das Ergebnis gehört nach public/data/sites.json
import * as THREE from 'three';
import type { Kind } from './animal';
import type { Journey } from './journey';
import { random } from './mesh';
import type { Walker } from './walk';
import { RULES, type Wildlife } from './wildlife';
import type { Sites, World } from './world';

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
  return { herds, lost };
}
