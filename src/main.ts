import * as THREE from 'three';
import './style.css';
import { DetailMap } from './detail';
import { Eagle, EAGLE_SCALE, SEAT } from './eagle';
import { Controls, Flight } from './flight';
import { Figure, GIRL } from './figure';
import { Grass } from './grass';
import { Houses } from './houses';
import { Journey } from './journey';
import { Labels } from './labels';
import { Rescue } from './rescue';
import { shared } from './shaders';
import { createSky } from './sky';
import { Sound } from './sound';
import { Terrain } from './terrain';
import { Trees } from './trees';
import { Walker } from './walk';
import { loadWorld } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const menu = $('menu');
const go = $<HTMLButtonElement>('go');
const hud = $('hud');
const toast = $('toast');
const hint = $('hint');
const sources = $<HTMLDialogElement>('sources');
$('credit').addEventListener('click', () => { pause(); sources.showModal(); });

let playing = false;
let pause = () => {};

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // die Shader liefern fertige Bildschirmfarben
  const world = await loadWorld((f) => (go.textContent = `Uri wird geladen … ${Math.round(f * 100)} %`));

  const scene = new THREE.Scene();
  const terrain = new Terrain(world);
  const trees = new Trees(world);
  const houses = new Houses(world);
  const eagle = new Eagle();
  const girl = new Figure(GIRL);
  const grass = new Grass(world);
  const detail = new DetailMap(world);
  scene.add(createSky(), terrain, trees, houses, grass, eagle);

  const cam = new THREE.PerspectiveCamera(52, 1, 2, 70000);
  const flight = new Flight(world, (x, z) => houses.top(x, z, 4));
  const walker = new Walker(world, [houses, trees]);
  const sound = new Sound();
  const journey = new Journey(world, flight, walker, houses, trees, sound);
  const rescue = new Rescue(world, journey, flight, walker, eagle, sound);
  scene.add(rescue);
  const controls = new Controls(canvas);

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
  const adapt = (ms: number) => {
    if (ms > 200) return;
    sum += ms;
    if (++frames < 45) return;
    const avg = sum / frames;
    sum = frames = 0;
    if (avg > 21 && ratio > 0.6) {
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
  rescue.onDone = (...t) => {
    queue.push(t);
    if (!busy) nextToast();
  };
  const labels = new Labels($('tags'), world, (kind, name, detail) => {
    showCount();
    queue.push([`${kind} entdeckt`, name, detail]);
    if (!busy) nextToast();
  }, (x, z) => houses.top(x, z));
  showCount();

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
    const dist = 21 * controls.zoom;
    // Versatz senkrecht zur Blickrichtung, so bleibt der Adler auch im Steigflug im Bild
    // Hängt das Kind am Adler, geht die Kamera tiefer, damit man es sieht
    airLift += ((rescue.state === 'carry' ? 0.04 : flight.prey && flight.pos.distanceTo(flight.prey) < 200 ? 0.16 : 0.33) - airLift) * e(1.8);
    const lift = dist * airLift;
    airAt.copy(flight.pos).addScaledVector(fwd, -dist);
    airAt.x -= Math.sin(eyeYaw.v) * Math.sin(p) * lift;
    airAt.y += Math.cos(p) * lift;
    airAt.z += Math.cos(eyeYaw.v) * Math.sin(p) * lift;
    airAt.y = Math.max(airAt.y, world.height(airAt.x, airAt.z) + 5, houses.top(airAt.x, airAt.z, 2) + 2);
    cam.position.copy(airAt);
    cam.lookAt(aim.copy(airAt).add(fwd));
    cam.rotateZ(-flight.bank * 0.12);
    airTurn.copy(cam.quaternion);
  };
  const footCamera = (e: (r: number) => number) => {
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
    const fov = 52 + (1 - m) * Math.max(0, flight.speed - 100) * 0.09;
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
    eagle.position.copy(flight.pos);
    eagle.rotation.set(flight.pitch * 0.9 + 0.05 + journey.perch * 0.14, -flight.yaw, -flight.bank);
    eagle.animate(dt, flight.flapping, flight.diving, journey.perch);
    if (journey.riding) {
      if (girl.parent !== eagle) eagle.add(girl);
      girl.scale.setScalar(1 / EAGLE_SCALE);
      girl.position.copy(SEAT).setY(SEAT.y - 0.72 / EAGLE_SCALE);
      girl.rotation.set(0, 0, 0);
    } else {
      if (girl.parent !== scene) scene.add(girl);
      girl.scale.setScalar(1);
      girl.position.copy(journey.feet);
      girl.rotation.set(0, -walker.yaw, 0);
    }
    girl.setLight(world.near.sunlit(journey.feet.x, journey.feet.z) * (journey.riding ? 0 : 1) + (journey.riding ? 1 : 0));
    girl.animate(dt, { speed: journey.riding ? 0 : walker.speed, riding: journey.riding, airborne: journey.airborne, wind: journey.riding ? Math.min(1, flight.speed / 110) : 0 });
    rescue.animate(dt);
    follow(dt);
    shared.uCam.value.copy(cam.position);
    hero.copy(journey.onFoot ? journey.feet : flight.pos);
    const [b0, b1] = shared.uBlob.value;
    b0.set(journey.feet.x, journey.feet.z, 0.5, journey.riding ? 0 : 0.55);
    const high = flight.pos.y - world.height(flight.pos.x, flight.pos.z);
    b1.set(flight.pos.x, flight.pos.z, 2.6 + high * 0.08, 0.5 * Math.max(0, 1 - high / 70));
    const above = cam.position.y - world.height(cam.position.x, cam.position.z);
    detail.update(hero.x, hero.z, above < 260);
    cam.getWorldDirection(fwd).setY(0).normalize();
    grass.update(aim.copy(hero).addScaledVector(fwd, 20), journey.riding ? null : journey.feet, above < 45);
    terrain.update(cam.position, frustum);
    houses.update(cam.position, frustum);
    const missing = trees.update(cam.position, frustum, budget);
    renderer.render(scene, cam);
    return missing;
  };

  follow(0, true);
  while (draw(0, 24) > 0) await new Promise((r) => setTimeout(r));

  let last = performance.now();
  let hudAt = 0;
  let offered = '', footKeys = false, keysTimer = 0;
  const act = $('act'), keys = $('keys');
  const EDGE_NOTE = 'Hier endet das Gebiet der ersten Etappe, der Adler kehrt um.';
  const KEYS: Record<'air' | 'foot', [string[], string][]> = {
    air: [[['A', 'D'], 'Kurve'], [['W', 'S'], 'steigen, sinken'], [['Leertaste'], 'Flügelschlag'], [['Umschalt'], 'Sturzflug'], [['E'], 'landen'], [['Esc'], 'Pause']],
    foot: [[['W', 'A', 'S', 'D'], 'gehen'], [['Umschalt'], 'rennen'], [['Leertaste'], 'springen'], [['E'], 'Adler rufen'], [['Maus ziehen'], 'umschauen'], [['Esc'], 'Pause']],
  };
  const task = $('task'), pin = $('pin'), pinText = pin.querySelector('span')!;
  const pinAt = new THREE.Vector3();
  const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
  const showTask = () => {
    const { title, left, target } = rescue;
    task.classList.toggle('on', !!title);
    task.classList.toggle('late', left !== null && left < 30);
    if (title) put($('goal'), title);
    put($('time'), left === null ? '' : `${Math.floor(Math.ceil(left) / 60)}:${String(Math.ceil(left) % 60).padStart(2, '0')}`);
    pin.classList.toggle('on', !!target);
    if (!target) return;
    // Wegweiser: über dem Ziel oder am Bildrand in seiner Richtung
    pinAt.copy(target.at).applyMatrix4(cam.matrixWorldInverse);
    const behind = pinAt.z > -1;
    let x: number, y: number;
    if (behind) { x = Math.sign(pinAt.x || 1) * 2; y = 0; }
    else { pinAt.applyMatrix4(cam.projectionMatrix); x = pinAt.x; y = pinAt.y; }
    const out = Math.abs(x) > 0.88 || y > 0.68 || y < -0.6;
    x = Math.max(-0.88, Math.min(0.88, x));
    y = Math.max(-0.6, Math.min(0.68, y));
    put(pinText, `${out && Math.abs(x) >= 0.88 ? (x < 0 ? '← ' : '') : ''}${target.text}, ${Math.round(target.at.distanceTo(hero) / 10) * 10} m${out && x >= 0.88 ? ' →' : ''}`);
    pin.style.flexDirection = 'column-reverse';
    pin.style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px) translate(-50%, -100%)`;
  };
  const showKeys = () => {
    footKeys = journey.onFoot;
    keys.replaceChildren(...KEYS[footKeys ? 'foot' : 'air'].map(([caps, what]) => {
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
    if (playing) {
      journey.update(dt, controls);
      rescue.update(dt, cam);
    }
    draw(playing ? dt : dt * 0.6, 2);
    if (playing) {
      labels.update(dt, cam, hero, innerWidth, innerHeight, toast.classList.contains('on'), !!rescue.title);
      const note = journey.note || (flight.atEdge && journey.riding ? EDGE_NOTE : '') || rescue.note;
      if (note) hint.textContent = note;
      hint.classList.toggle('on', !!note);
      const own = rescue.offer;
      const [k, t] = own[1] ? own : journey.offer;
      showTask();
      const text = k + t;
      if (text !== offered) {
        offered = text;
        if (text) act.replaceChildren(...(k ? [Object.assign(document.createElement('kbd'), { textContent: k }), ' '] : []), t);
        act.classList.toggle('on', !!text);
      }
      if (journey.onFoot !== footKeys) showKeys();
      if ((hudAt += dt) > 0.12) {
        hudAt = 0;
        $('alt').textContent = String(Math.round(hero.y));
        $('dir').textContent = COMPASS[((Math.round((journey.onFoot ? walker.camYaw : flight.yaw) / (Math.PI / 4)) % 8) + 8) % 8];
      }
    }
    if (document.visibilityState === 'visible') adapt(ms);
  };

  const play = () => {
    playing = true;
    menu.classList.add('gone');
    menu.inert = true;
    hud.hidden = false;
    $('tags').hidden = false;
    go.blur();
    showKeys();
    sound.wake();
  };
  pause = () => {
    if (!playing) return;
    playing = false;
    controls.release();
    sound.rest();
    $('again').hidden = !rescue.saved;
    menu.inert = false;
    menu.classList.remove('gone');
    hud.hidden = true;
    $('tags').hidden = true;
    go.textContent = 'Weiter';
    go.focus();
  };
  go.textContent = 'Losfliegen';
  go.disabled = false;
  go.focus();
  go.addEventListener('click', play);
  $('again').addEventListener('click', () => {
    journey.reset();
    rescue.restart();
    follow(0, true);
    play();
  });
  addEventListener('blur', () => pause());
  addEventListener('keydown', (e) => {
    if (sources.open) return;
    if (e.code === 'Escape') playing ? pause() : play();
    if (!playing || e.repeat) return;
    if (e.code === 'KeyE') journey.act();
    if (e.code === 'Space') journey.jump();
    if (e.code === 'KeyH') rescue.act();
    if (e.code === 'KeyM') journey.say(sound.toggle() ? 'Ton ein' : 'Ton aus');
    if (e.code === 'KeyR') { journey.reset(); rescue.reset(); follow(0, true); }
  });
  if (import.meta.env.DEV) Object.assign(window, { uri: { rescue, sound, journey, walker, houses, trees, girl, eagle, flight, controls, labels, renderer, world, cam, play, get ratio() { return ratio; } } });
  requestAnimationFrame((t) => { last = t; loop(t); });
}

start().catch((err) => {
  console.error(err);
  go.textContent = 'Start nicht möglich';
  $('error').textContent = `Die App konnte nicht starten: ${err instanceof Error ? err.message : err}. Lade die Seite neu. Hilft das nicht, probiere einen aktuellen Chrome, Edge oder Firefox.`;
});
