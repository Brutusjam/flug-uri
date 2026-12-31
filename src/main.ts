import * as THREE from 'three';
import './style.css';
import { Eagle } from './eagle';
import { Controls, Flight } from './flight';
import { Houses } from './houses';
import { Labels } from './labels';
import { shared } from './shaders';
import { createSky } from './sky';
import { Terrain } from './terrain';
import { Trees } from './trees';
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
  scene.add(createSky(), terrain, trees, houses, eagle);

  const cam = new THREE.PerspectiveCamera(52, 1, 2, 70000);
  const flight = new Flight(world);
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
    toast.replaceChildren(el('span', 'what', `${t[0]} entdeckt`), el('strong', '', t[1]), el('span', '', t[2]));
    toast.classList.add('on');
    setTimeout(() => { toast.classList.remove('on'); setTimeout(nextToast, 550); }, queue.length > 1 ? 1300 : 2600);
  };
  const labels = new Labels($('tags'), world, (...t) => {
    showCount();
    queue.push(t);
    if (!busy) nextToast();
  });
  showCount();

  // ---------- Kamera
  const eyeYaw = { v: flight.yaw, p: 0 };
  const fwd = new THREE.Vector3(), aim = new THREE.Vector3();
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  const follow = (dt: number, snap = false) => {
    const e = (r: number) => (snap ? 1 : 1 - Math.exp(-dt * r));
    const dy = Math.atan2(Math.sin(flight.yaw - eyeYaw.v), Math.cos(flight.yaw - eyeYaw.v));
    eyeYaw.v += dy * e(3.4);
    eyeYaw.p += (flight.pitch * 0.72 - eyeYaw.p) * e(3);
    const p = eyeYaw.p - 0.07;
    fwd.set(Math.sin(eyeYaw.v) * Math.cos(p), Math.sin(p), -Math.cos(eyeYaw.v) * Math.cos(p));
    const dist = 13 * controls.zoom;
    cam.position.copy(flight.pos).addScaledVector(fwd, -dist);
    // Versatz senkrecht zur Blickrichtung, so bleibt der Adler auch im Steigflug im Bild
    const lift = dist * 0.35;
    cam.position.x -= Math.sin(eyeYaw.v) * Math.sin(p) * lift;
    cam.position.y += Math.cos(p) * lift;
    cam.position.z += Math.cos(eyeYaw.v) * Math.sin(p) * lift;
    cam.position.y = Math.max(cam.position.y, world.height(cam.position.x, cam.position.z) + 5);
    aim.copy(cam.position).add(fwd);
    cam.lookAt(aim);
    cam.rotateZ(-flight.bank * 0.12);
    const fov = 52 + Math.max(0, flight.speed - 100) * 0.09;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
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
    eagle.rotation.set(flight.pitch * 0.9 + 0.05, -flight.yaw, -flight.bank);
    eagle.animate(dt, flight.flapping, flight.diving);
    follow(dt);
    shared.uCam.value.copy(cam.position);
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
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const ms = now - last;
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    if (playing) flight.update(dt, controls);
    draw(playing ? dt : dt * 0.6, 2);
    if (playing) {
      labels.update(dt, cam, flight.pos, innerWidth, innerHeight, toast.classList.contains('on'));
      hint.classList.toggle('on', flight.atEdge);
      if ((hudAt += dt) > 0.12) {
        hudAt = 0;
        $('alt').textContent = String(Math.round(flight.pos.y));
        $('dir').textContent = COMPASS[((Math.round(flight.yaw / (Math.PI / 4)) % 8) + 8) % 8];
      }
    }
    if (document.visibilityState === 'visible') adapt(ms);
  };
  hint.textContent = 'Hier endet das Gebiet der ersten Etappe, der Adler kehrt um.';

  const play = () => {
    playing = true;
    menu.classList.add('gone');
    menu.inert = true;
    hud.hidden = false;
    $('tags').hidden = false;
    go.blur();
    setTimeout(() => $('keys').classList.add('gone'), 12000);
  };
  pause = () => {
    if (!playing) return;
    playing = false;
    controls.release();
    menu.inert = false;
    menu.classList.remove('gone');
    hud.hidden = true;
    $('tags').hidden = true;
    go.textContent = 'Weiterfliegen';
    go.focus();
  };
  go.textContent = 'Losfliegen';
  go.disabled = false;
  go.focus();
  go.addEventListener('click', play);
  addEventListener('blur', () => pause());
  addEventListener('keydown', (e) => {
    if (sources.open) return;
    if (e.code === 'Escape') playing ? pause() : play();
    if (e.code === 'KeyR' && playing) { flight.reset(); follow(0, true); }
  });
  if (import.meta.env.DEV) Object.assign(window, { uri: { flight, controls, labels, renderer, world, cam, play, get ratio() { return ratio; } } });
  requestAnimationFrame((t) => { last = t; loop(t); });
}

start().catch((err) => {
  console.error(err);
  go.textContent = 'Start nicht möglich';
  $('error').textContent = `Die App konnte nicht starten: ${err instanceof Error ? err.message : err}. Lade die Seite neu. Hilft das nicht, probiere einen aktuellen Chrome, Edge oder Firefox.`;
});
