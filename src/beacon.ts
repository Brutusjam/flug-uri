import * as THREE from 'three';

const TALL = 420;

/** Goldener Lichtstrahl über dem Ziel und kleine Rauten über den gesuchten Tieren */
export class Beacon extends THREE.Group {
  private readonly beam: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private readonly gems: THREE.Mesh[] = [];
  private clock = 0;

  constructor() {
    super();
    const g = new THREE.CylinderGeometry(9, 5, TALL, 20, 1, true).translate(0, TALL / 2 - 25, 0);
    this.beam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uStrong: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; varying float vF; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.); vF = abs(dot(normalize(normalMatrix * normal), normalize(v.xyz))); gl_Position = projectionMatrix * v; }',
      fragmentShader: `uniform float uStrong, uTime; varying vec2 vUv; varying float vF;
void main() { float a = pow(1. - vUv.y, .8) * smoothstep(0., .8, vF) * (.85 + .15 * sin(vUv.y * 46. - uTime * 3.)); gl_FragColor = vec4(mix(vec3(1., .62, .05), vec3(1., .86, .36), vF * vF), a * uStrong); }`,
    }));
    this.beam.renderOrder = 4;
    this.beam.frustumCulled = false;
    this.add(this.beam);
    const gem = new THREE.OctahedronGeometry(1).scale(0.62, 1, 0.62), gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.76, 0.2), transparent: true, depthTest: false });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(gem, gold);
      m.renderOrder = 6;
      m.visible = false;
      this.gems.push(m);
      this.add(m);
    }
  }

  /** `beasts`: Kopfpunkte der Tiere, die eine Raute bekommen */
  show(dt: number, eye: THREE.Vector3, at: THREE.Vector3 | null, beasts: THREE.Vector3[]) {
    this.clock += dt;
    this.beam.visible = !!at;
    if (at) {
      this.beam.position.copy(at);
      const d = Math.hypot(eye.x - at.x, eye.z - at.z), u = this.beam.material.uniforms;
      // weit weg breiter, damit er sichtbar bleibt; aus der Nähe verschwindet er
      const wide = Math.max(0.4, d / 480);
      this.beam.scale.set(wide, Math.max(1, d / 2500), wide);
      u.uStrong.value = 0.95 * Math.max(0, Math.min(1, (d - 45) / 120));
      u.uTime.value = this.clock;
    }
    this.gems.forEach((m, i) => {
      const p = beasts[i];
      m.visible = !!p;
      if (!p) return;
      const d = p.distanceTo(eye), s = 0.1 + d * 0.0085;
      m.scale.setScalar(s);
      m.position.set(p.x, p.y + 0.35 + s * 1.3 + Math.sin(this.clock * 3 + i) * s * 0.3, p.z);
      m.rotation.y = this.clock * 1.5 + i;
    });
  }
}
