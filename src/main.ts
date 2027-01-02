import * as THREE from 'three';
import './style.css';
import { DetailMap } from './detail';
import { Eagle, EAGLE_SCALE, RIDER, SEAT } from './eagle';
import { Animal } from './animal';
import { Beacon } from './beacon';
import { Cast } from './cast';
import { Chart } from './map';
import { Menu, type Page } from './menu';
import { choices, read, store } from './store';
import { Controls, Flight, START } from './flight';
import { Grass } from './grass';
import { Houses } from './houses';
import { Journey } from './journey';
import { Labels } from './labels';
import { Photo } from './photo';
import { Lost } from './lost';
import { Milk } from './milk';
import { Summit } from './summit';
import { Radar } from './radar';
import { Rescue } from './rescue';
import { Rider } from './rider';
import { shared } from './shaders';
import { createSky } from './sky';
import { BELLS, Sound } from './sound';
import { Splash } from './splash';
import { Terrain } from './terrain';
import { Trees } from './trees';
import { Walker } from './walk';
import { clearings, Landmarks, SITES } from './landmarks';
import { Bolt, Downfall } from './downfall';
import { Weather } from './weather';
import { REGION, Wildlife } from './wildlife';
import { loadWorld } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const menu = new Menu();
const go = $<HTMLButtonElement>('go');
const hud = $('hud');
const toast = $('toast');
const hint = $('hint');
const sources = $<HTMLDialogElement>('sources');
$('bells').hidden = !BELLS;
$('credit').addEventListener('click', () => { pause(); sources.showModal(); });
$('origins').addEventListener('click', () => sources.showModal());

/** Unter diesem Anteil der Auflösung wird das Bild sichtbar unscharf */
const LEAN_AT = 0.75;

const splash = new Splash([$('menu'), $('credit')], () => go.focus());
let playing = false;
let pause = () => {};

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // die Shader liefern fertige Bildschirmfarben
  const world = await loadWorld((f) => (go.textContent = `Uri wird geladen … ${Math.round(f * 100)} %`));

  const { near } = world;
  near.bind(renderer);
  await Promise.all([...SITES.map((s) => near.load(s.x, s.z, 60)), near.load(START.x, START.z, 2700)]);
  near.pins = [];

  const scene = new THREE.Scene();
  const terrain = new Terrain(world);
  for (const [, x, z, , sx, sz] of [...world.sites.alps, ...world.sites.dairies]) clearings.push({ x, z, clear: 9 }, { x: sx, z: sz, clear: 9 }, { x: (x + sx) / 2, z: (z + sz) / 2, clear: 9 });
  const trees = new Trees(world);
  const houses = new Houses(world);
  const eagle = new Eagle();
  const rider = new Rider(renderer, $('rider'));
  const grass = new Grass(world);
  const detail = new DetailMap(world);
  const landmarks = new Landmarks(world);
  scene.add(createSky(), terrain, trees, houses, grass, eagle, landmarks);

  const cam = new THREE.PerspectiveCamera(52, 1, 2, 70000);
  const flight = new Flight(world, (x, z) => houses.top(x, z, 4));
  const walker = new Walker(world, [houses, trees]);
  const sound = new Sound();
  const journey = new Journey(world, flight, walker, houses, trees, sound);
  const rescue = new Rescue(world, journey, flight, walker, eagle, sound);
  const wild = new Wildlife(world, journey, flight, walker, sound);
  const weather = new Weather(sound, $('weather'), $('daytime'));
  const lost = new Lost(world, journey, flight, sound, weather);
  const milk = new Milk(world, journey, flight, walker, houses, eagle, sound);
  /** Die laufende Aufgabe */
  const summit = new Summit(world, journey, flight, sound);
  const quest = () => (rescue.active ? rescue : lost.active ? lost : milk.active ? milk : summit.active ? summit : wild);
  const downfall = new Downfall(), bolt = new Bolt();
  const beacon = new Beacon();
  scene.add(downfall, bolt, beacon);
  const cast = new Cast(renderer, scene);
  const photo = new Photo(world, wild, sound);
  photo.say = (t) => journey.say(t);
  photo.onCatch = (kind) => wild.caught(kind);
  scene.add(rescue, wild, lost, milk);
  const controls = new Controls(canvas);
  controls.onWheel = (d) => { if (photo.on) photo.zoom(d); return photo.on; };

  // ---------- Auflösung passt sich der Rechenleistung an
  const top = Math.min(devicePixelRatio, 1.5);
  let ratio = Math.min(top, 1.25);
  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  let sum = 0, frames = 0, calm = 0, cap = top;
  // Sparsame Stufe: Genügt die kleinere Auflösung nicht, fallen feine Halme, ferne Bäume und Feinheiten im See weg
  let slow = 0, quality: 'auto' | 'fein' | 'sparsam' = 'auto';
  const setLean = (on: boolean) => {
    grass.lean = on;
    shared.uLean.value = +on;
    shared.uReach.value = on ? 0.6 : 1;
  };
  choices($('quality'), 'quality', [['auto', 'Automatisch'], ['fein', 'Schön'], ['sparsam', 'Sparsam']], (v) => {
    quality = v as typeof quality;
    setLean(quality === 'sparsam');
    cap = quality === 'sparsam' ? Math.min(1, top) : top;
    ratio = Math.min(cap, quality === 'fein' ? top : 1.25);
    slow = sum = frames = 0;
    resize();
  }, 'uri-grafik');
  const adapt = (ms: number) => {
    if (ms > 200 || quality === 'fein') return;
    sum += ms;
    if (++frames < 45) return;
    const avg = sum / frames;
    slow = ratio < LEAN_AT ? slow + sum : 0; // Dauer in ms
    sum = frames = 0;
    if (slow > 5000 && !shared.uLean.value) {
      setLean(true);
      cap = top;
    } else if (avg > 21 && ratio > 0.6) {
      cap = Math.max(0.6, ratio * 0.95);
      ratio = Math.max(0.6, ratio * Math.max(0.75, 18 / avg));
      calm = 0;
      resize();
    } else if (avg < 17.5 && ratio < cap - 0.02 && ++calm > 5) {
      ratio = Math.min(cap, ratio * 1.08);
      calm = 0;
      resize();
    }
  };

  // ---------- Entdecken
  const showCount = () => ($('count').textContent = `${labels.found} von ${labels.total} entdeckt`);
  const queue: [string, string, string][] = [];
  let busy = false;
  const nextToast = () => {
    const t = queue.shift();
    if (!t) return void (busy = false);
    busy = true;
    const el = (tag: string, cls: string, text: string) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
    toast.replaceChildren(el('span', 'what', t[0]), el('strong', '', t[1]), el('span', '', t[2]));
    toast.classList.add('on');
    setTimeout(() => { toast.classList.remove('on'); setTimeout(nextToast, 550); }, queue.length > 1 ? 1300 : 2600);
  };
  photo.onShot = rescue.onDone = lost.onDone = milk.onDone = (...t) => {
    queue.push(t);
    if (!busy) nextToast();
  };
  weather.onBolt = (far) => bolt.strike(cam.position, cam.getWorldDirection(new THREE.Vector3()), far, (x, z) => world.height(x, z));
  const names = $<HTMLInputElement>('names');
  const showNames = () => document.body.classList.toggle('no-names', !names.checked);
  names.checked = read('uri-namen') !== 'aus';
  names.addEventListener('change', () => { store('uri-namen', names.checked ? 'an' : 'aus'); showNames(); });
  showNames();
  const labels = new Labels($('tags'), world, (kind, name, detail) => {
    showCount();
    queue.push([`${kind} entdeckt`, name, detail]);
    if (!busy) nextToast();
  }, (x, z) => houses.top(x, z));
  showCount();
  labels.hides = (p) => p.n === milk.secret || summit.hides(p);
  summit.onDone = (...t) => {
    labels.take(t[1]);
    showCount();
    queue.push(t);
    if (!busy) nextToast();
  };

  const chart = new Chart(world, labels, $<HTMLCanvasElement>('chart'));
  const radar = new Radar(world, chart, $<HTMLCanvasElement>('radar')), radarOn = $<HTMLInputElement>('radar-on');
  const showRadar = () => { radar.on = radarOn.checked; document.body.classList.toggle('no-radar', !radar.on); };
  radarOn.checked = read('uri-radar') !== 'aus';
  radarOn.addEventListener('change', () => { store('uri-radar', radarOn.checked ? 'an' : 'aus'); showRadar(); });
  showRadar();

  // ---------- Kamera
  const eyeYaw = { v: flight.yaw, p: 0 };
  const fwd = new THREE.Vector3(), aim = new THREE.Vector3(), hero = new THREE.Vector3();
  const airAt = new THREE.Vector3(), airTurn = new THREE.Quaternion(), footAt = new THREE.Vector3();
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  let footDist = 5, airLift = 0.33, onFoot = 0, footY = 0, footUp = 0;
  const airCamera = (e: (r: number) => number) => {
    const dy = Math.atan2(Math.sin(flight.yaw - eyeYaw.v), Math.cos(flight.yaw - eyeYaw.v));
    eyeYaw.v += dy * e(3.4);
    eyeYaw.p += (flight.pitch * 0.72 - eyeYaw.p) * e(3);
    const p = eyeYaw.p - 0.07;
    fwd.set(Math.sin(eyeYaw.v) * Math.cos(p), Math.sin(p), -Math.cos(eyeYaw.v) * Math.cos(p));
    const dist = 12.5 * controls.zoom;
    // Versatz senkrecht zur Blickrichtung, so bleibt der Adler auch im Steigflug im Bild
    // Hängt das Kind am Adler, geht die Kamera tiefer, damit man es sieht
    airLift += ((rescue.state === 'carry' || milk.state === 'carry' ? 0.04 : flight.prey && flight.pos.distanceTo(flight.prey) < 200 ? 0.16 : 0.33) - airLift) * e(1.8);
    const lift = dist * airLift;
    airAt.copy(flight.pos).addScaledVector(fwd, -dist);
    airAt.x -= Math.sin(eyeYaw.v) * Math.sin(p) * lift;
    airAt.y += Math.cos(p) * lift;
    airAt.z += Math.cos(eyeYaw.v) * Math.sin(p) * lift;
    airAt.y = Math.max(airAt.y, world.height(airAt.x, airAt.z) + 3, houses.top(airAt.x, airAt.z, 2) + 2);
    cam.position.copy(airAt);
    cam.lookAt(aim.copy(airAt).add(fwd));
    cam.rotateZ(-flight.bank * 0.12);
    airTurn.copy(cam.quaternion);
  };
  const footCamera = (e: (r: number) => number) => {
    if (photo.on) {
      // Blick durch die Kamera auf Augenhöhe
      footY += (journey.feet.y - footY) * e(12);
      const { camYaw, camPitch } = walker;
      cam.position.set(journey.feet.x + Math.sin(camYaw) * 0.25, footY + (walker.sneak ? 1.12 : 1.38), journey.feet.z - Math.cos(camYaw) * 0.25);
      footAt.copy(cam.position);
      cam.lookAt(aim.set(Math.sin(camYaw) * Math.cos(camPitch), -Math.sin(camPitch), -Math.cos(camYaw) * Math.cos(camPitch)).add(cam.position));
      return;
    }
    // Höhe leicht geglättet, damit Stufen im Gelände nicht wackeln
    footY += (journey.feet.y - footY) * e(12);
    aim.set(journey.feet.x, footY + 1.3, journey.feet.z);
    const { camYaw } = walker;
    const want = 5.2 * controls.zoom;
    const reach = (pitch: number) => {
      fwd.set(Math.sin(camYaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(camYaw) * Math.cos(pitch));
      for (let d = 0.6; d <= want; d += 0.3) {
        const x = aim.x - fwd.x * d, y = aim.y - fwd.y * d, z = aim.z - fwd.z * d;
        if (y < world.height(x, z) + 0.35 || y < houses.top(x, z, 0.3)) return Math.max(0.6, d - 0.3);
      }
      return want;
    };
    // Steigt das Gelände hinter der Figur an, schaut die Kamera steiler von oben
    let up = 0;
    while (up < 0.75 && reach(Math.min(1.2, walker.camPitch + up)) < want * 0.75) up += 0.15;
    footUp += (up - footUp) * e(3);
    const free = reach(Math.min(1.2, walker.camPitch + footUp));
    footDist = free < footDist ? free : footDist + (free - footDist) * e(3);
    footAt.copy(aim).addScaledVector(fwd, -footDist);
    footAt.y = Math.max(footAt.y, world.height(footAt.x, footAt.z) + 0.3);
    cam.position.copy(footAt);
    cam.lookAt(aim);
  };
  const follow = (dt: number, snap = false) => {
    const e = (r: number) => (snap ? 1 : 1 - Math.exp(-dt * r));
    onFoot = Math.max(0, Math.min(1, snap ? +journey.onFoot : onFoot + (journey.onFoot ? dt : -dt) / 1.1));
    const m = onFoot * onFoot * (3 - 2 * onFoot);
    if (onFoot === 0) footY = journey.feet.y;
    if (m < 1) airCamera(e);
    else eyeYaw.v = walker.camYaw;
    if (m > 0) {
      footCamera(e);
      if (m < 1) {
        cam.position.lerpVectors(airAt, footAt, m);
        cam.position.y = Math.max(cam.position.y, world.height(cam.position.x, cam.position.z) + 0.4);
        cam.quaternion.slerpQuaternions(airTurn, cam.quaternion, m);
      }
    }
    const fov = photo.on ? photo.fov : 52 + (1 - m) * Math.max(0, flight.speed - 100) * 0.09;
    const close = m > 0 ? 0.35 : 2;
    if (Math.abs(cam.fov - fov) > 0.05 || cam.near !== close) { cam.fov = fov; cam.near = close; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  };

  // ---------- Bild
  let clock = 0;
  const COMPASS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
  const draw = (dt: number, budget: number) => {
    clock += dt;
    shared.uT.value = clock;
    weather.update(dt, playing, cam.position.y);
    landmarks.update();
    downfall.amount = weather.air.rain;
    bolt.animate(dt);
    eagle.position.copy(flight.pos);
    eagle.rotation.set(flight.pitch * 0.9 + 0.05 + journey.perch * 0.14, -flight.yaw, -flight.bank);
    eagle.animate(dt, flight.flapping, flight.diving, journey.perch);
    const who = rider.figure;
    if (journey.riding) {
      if (who.parent !== eagle) eagle.add(who);
      who.scale.setScalar(1 / EAGLE_SCALE);
      who.position.copy(SEAT).setY(RIDER / EAGLE_SCALE);
      who.rotation.set(0, 0, 0);
    } else {
      if (who.parent !== scene) scene.add(who);
      who.scale.setScalar(1);
      who.position.copy(journey.feet);
      who.rotation.set(0, -walker.yaw, 0);
    }
    who.setLight(world.near.sunlit(journey.feet.x, journey.feet.z) * (journey.riding ? 0 : 1) + (journey.riding ? 1 : 0));
    who.visible = !photo.on;
    who.animate(dt, { load: +milk.inHand, crouch: journey.mode === 'foot' && walker.sneak ? 1 : 0, speed: journey.riding ? 0 : walker.speed, riding: journey.riding, airborne: journey.airborne, wind: journey.riding ? Math.min(1, flight.speed / 110) : 0 });
    rescue.animate(dt);
    follow(dt);
    shared.uCam.value.copy(cam.position);
    hero.copy(journey.onFoot ? journey.feet : flight.pos);
    const [b0, b1] = shared.uBlob.value;
    b0.set(journey.feet.x, journey.feet.z, 0.5, journey.riding ? 0 : 0.55);
    const high = flight.pos.y - world.height(flight.pos.x, flight.pos.z);
    b1.set(flight.pos.x, flight.pos.z, 0.48 * EAGLE_SCALE + high * 0.06, 0.5 * Math.max(0, 1 - high / 70));
    const above = cam.position.y - world.height(cam.position.x, cam.position.z);
    detail.update(hero.x, hero.z, above < 260);
    cam.getWorldDirection(fwd).setY(0).normalize();
    grass.update(hero, fwd, journey.riding ? null : journey.feet, above < 45);
    lost.animate(dt, cam.position);
    milk.animate(dt, who);
    const goal = quest().target;
    beacon.show(dt, cam.position, photo.on || !goal || ('call' in goal && goal.call) ? null : goal.at, wild.heads);
    grass.graze(wild.near && wild.distance < 400 ? wild.near.at : null);
    near.follow(hero.x, hero.z, budget > 2 ? 8 : 1);
    terrain.update(cam.position, frustum);
    houses.update(cam.position, frustum);
    const missing = trees.update(cam.position, frustum, budget);
    Animal.lens = 0.488 / Math.tan((cam.fov * Math.PI) / 360);
    cast.update();
    renderer.render(scene, cam);
    photo.after(dt, canvas, cam);
    return missing;
  };

  follow(0, true);
  /** Zeichnet, bis Gelände und Bäume rund um die Figur bereit sind, höchstens `ms` lang */
  const settle = async (ms: number) => {
    const end = performance.now() + ms;
    while ((draw(0, 24) > 0 || !near.settled(hero.x, hero.z)) && performance.now() < end) await new Promise((r) => setTimeout(r));
  };
  await settle(20000);

  let last = performance.now();
  let hudAt = 0;
  let offered = '',  keysTimer = 0;
  const act = $('act'), keys = $('keys');
  const EDGE_NOTE = 'Hier endet das Gebiet, der Adler kehrt um.';
  type Mode = 'air' | 'foot' | 'photo';
  let keyMode: Mode = 'air';
  const KEYS: Record<Mode, [string[], string][]> = {
    air: [[['A', 'D'], 'Kurve'], [['W', 'S'], 'steigen, sinken'], [['Leertaste'], 'Flügelschlag'], [['Umschalt'], 'Sturzflug'], [['E'], 'landen'], [['K'], 'Karte'], [['Esc'], 'Menü']],
    foot: [[['W', 'A', 'S', 'D'], 'gehen'], [['Umschalt'], 'rennen'], [['Leertaste'], 'springen'], [['C'], 'schleichen'], [['F'], 'Kamera'], [['E'], 'Adler rufen'], [['Maus ziehen'], 'umschauen'], [['Esc'], 'Menü']],
    photo: [[['Leertaste'], 'auslösen'], [['Mausrad'], 'zoomen'], [['Maus ziehen'], 'zielen'], [['W', 'A', 'S', 'D'], 'schleichen'], [['F'], 'Kamera weg']],
  };
  const task = $('task'), pin = $('pin'), pinText = pin.querySelector('span')!;
  const pinAt = new THREE.Vector3();
  const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
  const showTask = () => {
    const now = quest(), { title } = now;
    const left = now === wild ? null : (now as Rescue | Lost | Milk | Summit).left;
    const target: { at: THREE.Vector3; text: string; call?: boolean } | null = photo.on ? null : now.target;
    const mood = now === wild ? wild.mood : null;
    const bar = $('mood');
    bar.hidden = mood === null;
    if (mood !== null) {
      (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${mood.toFixed(2)})`;
      bar.classList.toggle('high', mood > 0.45);
    }
    task.classList.toggle('on', !!title);
    task.classList.toggle('late', left !== null && left < 30);
    if (title) put($('goal'), title);
    put($('time'), left === null ? '' : `${Math.floor(Math.ceil(left) / 60)}:${String(Math.ceil(left) % 60).padStart(2, '0')}`);
    if (!target) return void (pin.className = '');
    // Wegweiser: über dem Ziel oder am Bildrand in seiner Richtung
    pinAt.copy(target.at).applyMatrix4(cam.matrixWorldInverse);
    const behind = pinAt.z > -1;
    let x: number, y: number;
    if (behind) { x = Math.sign(pinAt.x || 1) * 2; y = 0; }
    else { pinAt.applyMatrix4(cam.projectionMatrix); x = pinAt.x; y = pinAt.y; }
    const out = Math.abs(x) > 0.88 || y > 0.55 || y < -0.6;
    // ganz nah genügen die Rauten über den Tieren
    if (now === wild && !out && wild.heads.length && target.at.distanceTo(hero) < 60) return void (pin.className = '');
    x = Math.max(-0.88, Math.min(0.88, x));
    // links unten liegt das Radar
    const floor = x < -0.55 && radar.on ? Math.max(-0.6, (2 * (Math.min(200, innerHeight * 0.28) + 145)) / innerHeight - 1) : -0.6;
    y = Math.max(floor, Math.min(0.55, y));
    const side = out && Math.abs(x) >= 0.88;
    put(pinText, target.call ? target.text : `${target.text}, ${Math.round(target.at.distanceTo(hero) / 10) * 10} m`);
    pin.className = `on${side ? (x < 0 ? ' left' : ' right') : out && y > 0 ? ' up' : ''}`;
    pin.style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px) translate(${side ? (x < 0 ? '-20px' : 'calc(20px - 100%)') : '-50%'}, -100%)`;
  };
  const showKeys = (mode: Mode) => {
    keyMode = mode;
    keys.replaceChildren(...KEYS[mode].map(([caps, what]) => {
      const s = document.createElement('span');
      s.append(...caps.map((c) => Object.assign(document.createElement('kbd'), { textContent: c })), ` ${what}`);
      return s;
    }));
    keys.classList.remove('gone');
    clearTimeout(keysTimer);
    keysTimer = window.setTimeout(() => keys.classList.add('gone'), 12000);
  };
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const ms = now - last;
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    // vor dem Zeichnen: eine neue Auflösung leert das Bild
    if (document.visibilityState === 'visible') adapt(ms);
    if (playing) {
      journey.update(dt, controls);
      rescue.update(dt, cam);
      lost.update(dt, cam);
      milk.update(dt, cam);
      summit.update(dt);
      wild.update(dt);
      wild.aiming = photo.on;
      if (photo.on && journey.mode !== 'foot') photo.toggle(false);
      walker.aiming = photo.on;
      journey.lookGain = photo.on ? photo.fov / 52 : 1;
    }
    draw(playing ? dt : dt * 0.6, 2);
    if (playing) {
      weather.listen(cam.position.y, journey.riding);
      labels.mist = weather.mist;
      labels.update(dt, cam, hero, innerWidth, innerHeight, toast.classList.contains('on'), !!quest().title);
      const note = journey.note || (flight.atEdge && journey.riding ? EDGE_NOTE : '') || quest().note || wild.note;
      if (note) hint.textContent = note;
      hint.classList.toggle('on', !!note);
      const own = quest().offer;
      const [k, t] = photo.on ? ['Leertaste', 'Auslösen'] : own[1] ? own : journey.offer;
      showTask();
      if (radar.on && !photo.on) radar.draw(dt, { x: hero.x, z: hero.z, view: journey.onFoot ? walker.camYaw : eyeYaw.v, body: journey.onFoot ? walker.yaw : flight.yaw }, journey.onFoot, quest().zone);
      const text = k + t;
      if (text !== offered) {
        offered = text;
        if (text) act.replaceChildren(...(k ? [Object.assign(document.createElement('kbd'), { textContent: k }), ' '] : []), t);
        act.classList.toggle('on', !!text);
      }
      const mode = photo.on ? 'photo' : journey.onFoot ? 'foot' : 'air';
      if (mode !== keyMode) showKeys(mode);
      if ((hudAt += dt) > 0.12) {
        hudAt = 0;
        $('alt').textContent = String(Math.round(hero.y));
        $('dir').textContent = COMPASS[((Math.round((journey.onFoot ? walker.camYaw : flight.yaw) / (Math.PI / 4)) % 8) + 8) % 8];
      }
    }
  };

  const play = () => {
    playing = true;
    menu.close();
    hud.hidden = false;
    $('tags').hidden = false;
    (document.activeElement as HTMLElement | null)?.blur();
    showKeys(keyMode);
    sound.wake(true);
  };
  /** Bringt den Adler an den Anfang der gewählten Aufgabe */
  const begin = async () => {
    const { task, kind } = menu;
    menu.running = { task, kind };
    photo.toggle(false);
    walker.sneak = false;
    rescue.stop();
    wild.stop();
    lost.stop();
    milk.stop();
    summit.stop();
    journey.reset();
    near.pins = [];
    if (task === 'rettung') journey.depart(await rescue.start(), 2300, 5500, 760, rescue.overLake);
    if (task === 'tiere') {
      const herd = await wild.start(kind, photo.missing);
      journey.depart(herd.at, 3000, 7000);
      journey.say(`Gesucht: ${wild.names} ${wild.region!.text}. ${wild.habitat}`, 11);
    }
    if (task === 'nebel') {
      const site = await lost.start();
      journey.depart(site.at, 2600, 6000, site.top + 220);
    }
    if (task === 'milch') {
      const { at, known } = await milk.start(), pad = journey.pad;
      if (known) journey.approach(at, 900, 260);
      else journey.depart(at, 3000, 7500);
      journey.pad = pad;
    }
    if (task === 'gipfel') journey.depart(summit.start(), 6000, 14000);
    follow(0, true);
    await settle(2500);
  };
  const status = () => {
    if (menu.running?.task === 'tiere') return wild.hunt ? `Gesucht: ${wild.names} ${wild.region!.text}. ${wild.habitat}` : 'Fotografiert! Such gleich die nächste Gruppe.';
    if (menu.running?.task === 'rettung') return rescue.title || (rescue.saved ? 'Das Kind ist in Sicherheit.' : '');
    if (menu.running?.task === 'nebel') return lost.title || (lost.state === 'gone' ? '' : 'Die Gruppe ist in Sicherheit.');
    if (menu.running?.task === 'milch') return milk.title || (milk.state === 'done' ? `Die Milch ist in ${milk.town}.` : milk.state === 'late' ? 'Die Milch ist zu warm geworden.' : '');
    if (menu.running?.task === 'gipfel') return summit.status;
    return '';
  };
  menu.onPage = (page) => {
    if (page === 'tierbuch') photo.fill($('pages'));
    if (page !== 'karte') return;
    const goal = rescue.active && (rescue.seen || rescue.state === 'carry') ? rescue.target : null, h = wild.hunt, search = lost.state === 'search', zone = search ? lost.zone : null;
    const [ax, ay] = chart.draw({ x: hero.x, z: hero.z, yaw: journey.onFoot ? walker.yaw : flight.yaw }, h ? (wild.zone ? { ...wild.zone, text: wild.names } : { x: wild.region!.x, z: wild.region!.z, r: REGION, text: `Hier leben ${wild.names}` }) : milk.state === 'find' && !milk.seen ? { ...milk.area, text: milk.label } : milk.target ? { x: milk.target.at.x, z: milk.target.at.z, r: 160, text: milk.target.text } : search ? zone && { ...zone, text: 'Suchgebiet' } : lost.target ? { x: lost.target.at.x, z: lost.target.at.z, r: 120, text: lost.target.text } : goal ? { x: goal.at.x, z: goal.at.z, r: 160, text: goal.text } : rescue.zone ? { ...rescue.zone, text: 'Suchgebiet' } : null, search ? lost.route : [], lost.active ? [lost.region] : milk.active ? [milk.area.name, milk.town] : []);
    const roll = $('roll');
    roll.scrollTop = ay * roll.scrollHeight - roll.clientHeight / 2;
    roll.scrollLeft = ax * roll.scrollWidth - roll.clientWidth / 2;
  };
  let starting = false;
  menu.onStart = async (fresh) => {
    if (starting) return;
    starting = true;
    if (fresh) await begin();
    starting = false;
    play();
  };
  const again = () => void menu.onStart(true);
  rescue.onAgain = lost.onAgain = milk.onAgain = again;
  const openMenu = (page: Page = 'aufgaben') => {
    if (playing) {
      playing = false;
      controls.release();
      sound.rest();
      hud.hidden = true;
      $('tags').hidden = true;
    } else if (page !== 'aufgaben') return menu.show(page);
    menu.open(page, status());
    menu.go.focus();
  };
  pause = () => { if (playing) openMenu(); };
  $('open').addEventListener('click', () => openMenu());
  const volume = $<HTMLInputElement>('volume');
  volume.value = read('uri-lautstaerke') ?? '100';
  sound.volume = +volume.value / 100;
  volume.addEventListener('input', () => { sound.volume = +volume.value / 100; });
  volume.addEventListener('change', () => { store('uri-lautstaerke', volume.value); sound.sample(); });
  menu.ready();
  if (!splash.open) go.focus();
  addEventListener('blur', () => pause());
  addEventListener('keydown', (e) => {
    if (splash.open || sources.open || starting) return;
    if (e.code === 'Escape' && photo.on && playing) return photo.toggle(false);
    if (e.code === 'Escape') return playing ? pause() : menu.running ? play() : undefined;
    if (e.code === 'KeyB' && !e.repeat) return openMenu('tierbuch');
    if (e.code === 'KeyK' && !e.repeat) return !playing && menu.page === 'karte' && menu.running ? play() : openMenu('karte');
    if (!playing || e.repeat) return;
    if (e.code === 'KeyE') journey.act();
    if (e.code === 'Space') photo.on ? photo.shoot() : journey.jump();
    if (e.code === 'KeyC' && journey.mode === 'foot') walker.sneak = !walker.sneak;
    if (e.code === 'KeyF') {
      if (journey.mode === 'foot') photo.toggle();
      else journey.say('Fotografieren kannst du zu Fuss.');
    }
    if (e.code === 'KeyH') rescue.active ? rescue.act() : lost.active ? lost.act() : milk.active ? milk.act() : summit.active ? summit.act() : wild.offer[1] && again();
    if (e.code === 'KeyM') journey.say(sound.toggle() ? 'Ton ein' : 'Ton aus');
    if (e.code === 'KeyR') again();
  });
  if (import.meta.env.DEV) Object.assign(window, { uri: { dairies: () => import('./survey').then((m) => m.dairies(world, walker, journey, houses)), survey: (only?: (x: number, z: number) => boolean, share?: number) => import('./survey').then((m) => m.survey(world, walker, journey, wild, only, share)), near, terrain, radar, menu, lost, milk, summit, beacon, chart, begin, weather, bolt, wild, photo, rescue, sound, journey, walker, houses, trees, get girl() { return rider.figure; }, grass, setLean, eagle, flight, controls, labels, renderer, world, cam, play, get ratio() { return ratio; } } });
  requestAnimationFrame((t) => { last = t; loop(t); });
}

start().catch((err) => {
  console.error(err);
  go.textContent = 'Start nicht möglich';
  $('error').textContent = `Die App konnte nicht starten: ${err instanceof Error ? err.message : err}. Lade die Seite neu. Hilft das nicht, probiere einen aktuellen Chrome, Edge oder Firefox.`;
});
