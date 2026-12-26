// Part 1: outside a space station. The Earth turns below, and the astronaut is held by a rope clipped beside the hatch.
// 1 unit = 1 metre. The hatch faces +z.
import * as THREE from 'three';
import { add, ball, box, canvasTexture, cells, clamp, cyl, foil, group, noise, ring, rng, std } from './kit';
import { Hit, Solids } from './solids';

export const ROPE = 13;
const SEG = 44;
/** each piece of the rope is drawn as this many short ones, along a smooth curve */
const FINE = 4;
export const SUN_SPACE = new THREE.Vector3(0.55, 0.62, 0.56).normalize();

/** The three places of the first part, in order. */
export const SPACE_GOALS = [
  { at: new THREE.Vector3(7.6, 0.9, 2.3), name: 'Handrail light' },
  { at: new THREE.Vector3(9.6, 4.6, 1.2), name: 'Antenna' },
  { at: new THREE.Vector3(0, -0.1, 2.4), name: 'Hatch' },
];

/** The rounded modules of the station, along x. */
const HULLS = [{ x0: -4, x1: 4, r: 1.8 }, { x0: 4, x1: 9.6, r: 1.45 }, { x0: -8.6, x1: -4, r: 1.3 }];
/** Flat places to stand on: the porch outside the hatch and the top of the long frame. */
const FLATS = [{ y: -1.27, x0: -1.75, x1: 1.75, z0: 1.3, z1: 3.75 }, { y: 3.06, x0: -13.9, x1: 14.3, z0: -0.47, z1: 0.47 }];
/** Where the mission starts: on the porch, looking at the hatch. */
export const PORCH = new THREE.Vector3(0.2, FLATS[0].y, 3);
/** The astronaut as balls, from the boots up: x, y above the soles, z, radius. */
const BODY = [[0, 0.2, 0.02, 0.19], [0, 0.6, 0, 0.23], [0, 1, 0, 0.28], [-0.3, 1.36, 0, 0.2], [0.3, 1.36, 0, 0.2], [0, 1.38, -0.22, 0.32], [0, 1.74, 0.02, 0.27]] as const;

/** A place to stand: the point under the boots and the way up from it. */
export interface Deck { at: THREE.Vector3; up: THREE.Vector3; flat: boolean }

export class SpaceScene {
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly anchor = new THREE.Vector3(1.05, 0.55, 1.93);
  private readonly globe = new THREE.Group();
  private readonly clouds: THREE.Mesh;
  private readonly pts: THREE.Vector3[] = [];
  private readonly old: THREE.Vector3[] = [];
  private readonly rope: THREE.InstancedMesh;
  private readonly beacon: THREE.Group;
  private readonly lamp: THREE.MeshStandardMaterial;
  private readonly tmp = new THREE.Object3D();
  readonly solids = new Solids();
  private readonly hit = new Hit();
  private readonly v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
  /** where the balls of the body are now */
  private readonly parts = BODY.map(() => new THREE.Vector3());

  constructor(env: THREE.Texture, low: boolean, onReady: () => void) {
    const s = this.scene;
    s.background = new THREE.Color('#01030a');
    s.environment = env; s.environmentIntensity = 0.45;
    this.sun = new THREE.DirectionalLight('#fff4e0', 3.4);
    this.sun.position.copy(SUN_SPACE).multiplyScalar(40);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera; c.left = c.bottom = -20; c.right = c.top = 20; c.far = 90;
    this.sun.shadow.mapSize.setScalar(low ? 1024 : 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    // blue light thrown back by the Earth, from below
    s.add(this.sun, this.sun.target, new THREE.HemisphereLight('#1c2740', '#4d7fd6', 0.75));

    this.stars();
    this.clouds = this.earth(onReady);
    this.station();

    // the goal marker: two thin rings that turn
    this.beacon = group(s);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.7, 0.3), transparent: true, opacity: 0.85 });
    add(this.beacon, ring(0.55, 0.016), glow, { cast: false }); add(this.beacon, ring(0.42, 0.01), glow, { ry: Math.PI / 2, cast: false });
    this.lamp = std('#ffdc8a', 0.4, 0, { emissive: '#ffb52e', emissiveIntensity: 2 });
    add(s, ball(0.09, 16), this.lamp, { x: SPACE_GOALS[0].at.x, y: SPACE_GOALS[0].at.y, z: 1.55 });

    // the rope: points joined by short pieces, loose at first
    for (let i = 0; i <= SEG; i++) {
      const k = i / SEG, p = this.anchor.clone().add(new THREE.Vector3(Math.sin(k * Math.PI) * (0.75 + Math.cos(k * 15) * 0.55) - k * 0.85, -k * 0.78 + Math.sin(k * 15) * 0.5 * Math.sin(k * Math.PI), k * 0.9 + Math.sin(k * Math.PI) * 0.35));
      this.pts.push(p); this.old.push(p.clone());
    }
    this.rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 8, 1, true), std('#f0b64a', 0.55, 0.2, { emissive: '#4a2f06' }), SEG * FINE);
    this.rope.castShadow = true; this.rope.frustumCulled = false;
    s.add(this.rope);
    add(s, ring(0.09, 0.025), std('#cfd3da', 0.3, 0.9), { x: this.anchor.x, y: this.anchor.y, z: this.anchor.z });
  }

  private stars(): void {
    // near a sunlit Earth only a few faint stars are seen
    const r = rng(7), n = 700, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(r() - 0.5, r() * 0.9 - 0.2, r() - 0.5).normalize().multiplyScalar(1500);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#8d9ab8', size: 1.6, sizeAttenuation: false })));
  }

  private earth(onReady: () => void): THREE.Mesh {
    const R = 340;
    this.globe.position.set(0, -400, -170);
    this.scene.add(this.globe);
    const turn = group(this.globe);
    // India towards the station: the picture is NASA's Blue Marble (public domain)
    const lat = 16, lon = 79, phi = THREE.MathUtils.degToRad(lon + 180), theta = THREE.MathUtils.degToRad(90 - lat);
    const india = new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
    const view = new THREE.Vector3(0, 0.99, -0.06).normalize();
    turn.quaternion.setFromUnitVectors(india, view);
    const map = new THREE.TextureLoader().load('/games/moon/earth.webp', onReady, undefined, onReady);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    add(turn, new THREE.SphereGeometry(R, 128, 96), std('#ffffff', 0.9, 0, { map, emissive: '#16294a', emissiveIntensity: 0.35 }), { cast: false }).receiveShadow = false;

    const cover = canvasTexture(1024, 512, (g, w, h) => {
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        // stretched along the winds, with a swirl
        const sx = x / w, swirl = noise(sx * 9, y / 60, 9) * 3;
        const v = noise(sx * 16 + swirl, y / 32 + swirl, 16) * 0.55 + noise(sx * 48 + swirl, y / 11, 48) * 0.3 + noise(sx * 128, y / 4, 128) * 0.15;
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = clamp((v - 0.52) * 3.4, 0, 1) * 235;
      }
      g.putImageData(img, 0, 0);
    });
    const clouds = add(turn, new THREE.SphereGeometry(R * 1.006, 96, 72), std('#ffffff', 1, 0, { map: cover, transparent: true, depthWrite: false }), { cast: false });
    clouds.receiveShadow = false;

    // the thin blue line of air on the edge of the Earth
    const air = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      uniforms: {},
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){
        float d = clamp(-dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float a = pow(smoothstep(0.0, 0.36, d), 2.4);
        gl_FragColor = vec4(vec3(0.18, 0.52, 1.35) * a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    add(this.globe, new THREE.SphereGeometry(R * 1.055, 96, 72), air, { cast: false }).receiveShadow = false;
    return clouds;
  }

  private station(): void {
    const s = this.scene, white = std('#d8d6cf', 0.62, 0.25), metal = std('#aab0ba', 0.35, 0.85), dark = std('#2b303b', 0.5, 0.5);
    const gold = foil(), solar = cells(), rail = std('#e6b32f', 0.45, 0.5);
    const tube = (x: number, len: number, r: number, mat: THREE.Material) => {
      add(s, cyl(r, len, 48), mat, { x, rz: Math.PI / 2 });
      for (let i = 0; i <= 4; i++) add(s, ring(r + 0.015, 0.06), metal, { x: x - len / 2 + (i * len) / 4, ry: Math.PI / 2 });
    };
    tube(0, 8, 1.8, white); tube(6.8, 5.6, 1.45, white); tube(-6.3, 4.6, 1.3, gold);
    add(s, ball(1.45, 40), white, { x: 9.6 }); add(s, ball(1.3, 40), gold, { x: -8.6 });

    const S = this.solids, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const h of HULLS) S.drum((h.x0 + h.x1) / 2, h.x1 - h.x0, h.r + 0.03);
    S.bar(V(9.6, 0, 0), V(9.6, 0, 0), 1.47); S.bar(V(-8.6, 0, 0), V(-8.6, 0, 0), 1.32);
    S.bar(V(-0.1, -0.1, 0.98), V(-0.1, -0.1, 0.98), 0.94);

    // the porch: a grating to stand on, with a rail on one side
    const floor = FLATS[0], wide = floor.x1 - floor.x0, deep = floor.z1 - floor.z0, mid = (floor.z0 + floor.z1) / 2;
    const grate = canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#9aa1ad'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a2f39';
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.roundRect(x * 32 + 5, y * 32 + 5, 22, 22, 6); g.fill(); }
    }, true);
    grate.wrapS = grate.wrapT = THREE.RepeatWrapping; grate.repeat.set(5, 3.5);
    add(s, box(wide, 0.1, deep, 0.02), metal, { y: floor.y - 0.056, z: mid });
    add(s, new THREE.PlaneGeometry(wide - 0.14, deep - 0.14), std('#ffffff', 0.55, 0.6, { map: grate }), { y: floor.y - 0.003, z: mid, rx: -Math.PI / 2, cast: false });
    add(s, box(wide, 0.05, 0.05, 0.02), rail, { y: floor.y - 0.03, z: floor.z1 });
    for (const x of [-1.4, 1.4]) add(s, cyl(0.04, 1.9, 8), metal, { x, y: floor.y - 0.42, z: 2.35, rx: 1.15 });
    add(s, cyl(0.035, 1.7, 10), rail, { x: floor.x0 + 0.04, y: floor.y + 1, z: 2.75, rx: Math.PI / 2 });
    for (const z of [1.98, 3.52]) add(s, cyl(0.03, 1, 8), rail, { x: floor.x0 + 0.04, y: floor.y + 0.5, z });
    S.box(0, floor.y - 0.06, mid, wide, 0.12, deep);
    S.bar(V(floor.x0 + 0.04, floor.y + 1, 1.9), V(floor.x0 + 0.04, floor.y + 1, 3.6), 0.035, true);
    for (const z of [1.98, 3.52]) S.bar(V(floor.x0 + 0.04, floor.y, z), V(floor.x0 + 0.04, floor.y + 1, z), 0.03);

    // the hatch, with a warm light round it
    const door = group(s, -0.1, -0.1, 1.74);
    add(door, cyl(0.92, 0.18, 40), metal, { rx: Math.PI / 2 });
    add(door, cyl(0.72, 0.2, 40), dark, { rx: Math.PI / 2, z: 0.01 });
    add(door, ring(0.82, 0.035), std('#ffd9a0', 0.4, 0, { emissive: '#ff9d3c', emissiveIntensity: 2.4 }), { z: 0.11 });
    add(door, ring(0.34, 0.035), metal, { z: 0.13 });
    for (let i = 0; i < 3; i++) add(door, cyl(0.025, 0.66, 8), metal, { z: 0.13, rz: (i * Math.PI) / 3 });

    // handrails along the front
    for (const y of [0.95, -0.95]) {
      add(s, cyl(0.04, 8, 10), rail, { x: 4.6, y, z: 1.72, rz: Math.PI / 2 });
      for (let x = 1.2; x <= 8.4; x += 1.2) add(s, cyl(0.03, 0.34, 8), rail, { x, y, z: 1.56, rx: Math.PI / 2 });
      S.bar(V(0.6, y, 1.72), V(8.6, y, 1.72), 0.04, true);
    }
    // small windows and gold boxes
    const glass = std('#0d1830', 0.05, 1);
    for (const x of [-2.6, 2.6, 6]) { add(s, cyl(0.26, 0.1, 28), glass, { x, y: 0.35, z: x > 4 ? 1.41 : 1.76, rx: Math.PI / 2 }); add(s, ring(0.28, 0.045), metal, { x, y: 0.35, z: x > 4 ? 1.45 : 1.8 }); }
    for (const [x, y, z] of [[-3.1, -1.1, 1.45], [3.1, 1.5, 1.05], [7.8, -1.1, 1]] as const) { add(s, box(0.9, 0.6, 0.45, 0.08), gold, { x, y, z }); S.box(x, y, z, 0.9, 0.6, 0.45); }

    // the long frame on top, and the solar wings at its ends
    const beam: THREE.Object3D[] = [];
    const bar = new THREE.CylinderGeometry(0.055, 0.055, 1, 6);
    const lay = (a: THREE.Vector3, b: THREE.Vector3) => {
      const o = new THREE.Object3D(), d = b.clone().sub(a);
      o.position.copy(a).addScaledVector(d, 0.5); o.scale.set(1, d.length(), 1); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      o.updateMatrix(); beam.push(o);
    };
    for (let x = -14; x < 14; x += 1.4) {
      const at = (i: number, dx = 0) => new THREE.Vector3(x + dx, i < 2 ? 3 : 2.2, i % 2 ? -0.45 : 0.45);
      for (let i = 0; i < 4; i++) lay(at(i), at(i, 1.4));
      lay(at(0), at(1)); lay(at(2), at(3)); lay(at(0), at(2)); lay(at(1), at(3)); lay(at(2), at(0, 1.4)); lay(at(3), at(1, 1.4));
    }
    const frame = new THREE.InstancedMesh(bar, metal, beam.length);
    beam.forEach((o, i) => frame.setMatrixAt(i, o.matrix));
    frame.castShadow = frame.receiveShadow = true; s.add(frame);
    S.box(0.2, 2.6, 0, 28.2, 0.92, 1.02);
    for (const x of [-4, 4]) { add(s, cyl(0.16, 1.2, 10), metal, { x, y: 1.9 }); S.bar(V(x, 1.4, 0), V(x, 2.4, 0), 0.17); }
    for (const x of [-13.2, 13.2]) for (const z of [-1, 1]) {
      add(s, box(2.9, 0.05, 9, 0.02), solar, { x, y: 2.6, z: z * 5.4, rz: x > 0 ? -0.12 : 0.12 });
      add(s, cyl(0.07, 9.2, 8), metal, { x, y: 2.6, z: z * 5.3, rx: Math.PI / 2 });
      S.box(x, 2.6, z * 5.4, 2.9, 0.12, 9, x > 0 ? -0.12 : 0.12); S.bar(V(x, 2.6, z * 0.7), V(x, 2.6, z * 9.9), 0.08);
    }
    for (const x of [-7.5, 7]) { add(s, box(2.2, 2.4, 0.05, 0.02), std('#eceae4', 0.8, 0.1), { x, y: 4.3, z: -0.4 }); S.box(x, 4.3, -0.4, 2.2, 2.4, 0.07); }

    // the antenna dish
    add(s, cyl(0.06, 1.4, 8), metal, { x: 9.6, y: 3.6, z: 0.4 });
    const dish = group(s, 9.6, 4.5, 0.4);
    add(dish, new THREE.SphereGeometry(0.85, 32, 12, 0, Math.PI * 2, 0, 0.75), std('#e6e4dd', 0.4, 0.5, { side: THREE.DoubleSide }), { rx: -Math.PI / 2 - 0.4, z: 0.55 });
    add(dish, cyl(0.02, 0.6, 6), metal, { z: 0.2, rx: Math.PI / 2 - 0.4 });
    S.bar(V(9.6, 2.9, 0.4), V(9.6, 4.3, 0.4), 0.08); S.bar(V(9.6, 4.3, 0.5), V(9.6, 4.3, 0.5), 0.52);
  }

  /** The rope ends: it pulls the astronaut back. Returns how hard it pulled (m/s). */
  hold(pos: THREE.Vector3, vel: THREE.Vector3): number {
    const d = this.tmp.position.copy(pos).sub(this.anchor), len = d.length();
    if (len <= ROPE) return 0;
    d.divideScalar(len); pos.copy(this.anchor).addScaledVector(d, ROPE);
    const out = vel.dot(d);
    if (out <= 0) return 0;
    vel.addScaledVector(d, -out * 1.3); // the tight rope throws you gently back
    return out;
  }

  /** The whole body, boots to helmet, stops at every surface: `pos` (the middle of the body) is moved out and the speed into
   *  the surface is gone. `att` = how the body is turned. Returns the hardest knock (m/s). */
  block(pos: THREE.Vector3, vel: THREE.Vector3, att: THREE.Quaternion): number {
    let hard = 0;
    for (let i = 0; i < 5; i++) {
      let moved = false;
      BODY.forEach(([x, y, z, r], k) => {
        const p = this.parts[k].set(x, y - 1.05, z).applyQuaternion(att).add(pos), d = this.solids.near(p, this.hit);
        if (d >= r - 0.002) return;
        pos.addScaledVector(this.hit.n, r - d); moved = true;
        const into = vel.dot(this.hit.n);
        if (into < 0) { vel.addScaledVector(this.hit.n, -into); hard = Math.max(hard, -into); }
      });
      if (!moved) break;
    }
    return hard;
  }

  /** The place to stand nearest to the boots, and how far they are from it. Only where "up" is not too far from the camera's up. */
  deck(feet: THREE.Vector3, out: Deck): number {
    let best = Infinity;
    for (const f of FLATS) {
      const d = feet.y - f.y;
      if (feet.x < f.x0 || feet.x > f.x1 || feet.z < f.z0 || feet.z > f.z1 || d < -0.3 || d > best) continue;
      best = d; out.at.set(feet.x, f.y, feet.z); out.up.set(0, 1, 0); out.flat = true;
    }
    for (const h of HULLS) {
      const len = Math.hypot(feet.y, feet.z), d = len - h.r;
      if (feet.x < h.x0 || feet.x > h.x1 || len < 0.1 || feet.y / len < 0.52 || d < -0.4 || d > best) continue;
      best = d; out.up.set(0, feet.y / len, feet.z / len); out.at.copy(out.up).multiplyScalar(h.r + 0.03).setX(feet.x); out.flat = false;
    }
    return best;
  }

  /** `clip` = where the rope meets the suit; `goal` = the place to reach, or -1. */
  update(dt: number, time: number, clip: THREE.Vector3, goal: number): void {
    const step = Math.min(dt, 0.033), rest = ROPE / SEG, pts = this.pts, old = this.old, S = this.solids;
    for (let i = 1; i < SEG; i++) {
      const p = pts[i], o = old[i], x = p.x, y = p.y, z = p.z;
      p.set(x + (x - o.x) * 0.992, y + (y - o.y) * 0.992, z + (z - o.z) * 0.992); o.set(x, y, z);
    }
    for (let k = 0; k < 16; k++) {
      pts[0].copy(this.anchor); pts[SEG].copy(clip);
      for (let i = 0; i < SEG; i++) {
        const a = pts[i], b = pts[i + 1], d = this.tmp.position.copy(b).sub(a), len = d.length() || 1e-4;
        if (len <= rest) continue; // a rope pulls, it never pushes
        d.multiplyScalar((len - rest) / len * 0.5);
        if (i > 0) a.add(d);
        if (i < SEG - 1) b.sub(d);
      }
      if (k % 4 !== 3) continue;
      for (let i = 1; i < SEG; i++) {
        const p = pts[i];
        S.push(p, 0.035);
        // round the astronaut, not through
        if (i < SEG - 2) for (let b = 1; b < BODY.length; b++) {
          const d = this.tmp.position.copy(p).sub(this.parts[b]), len = d.length(), min = BODY[b][3] + 0.04;
          if (len < min && len > 0.001) p.addScaledVector(d.divideScalar(len), min - len);
        }
      }
    }
    pts[0].copy(this.anchor); pts[SEG].copy(clip);
    const o = this.tmp, from = this.v[0].copy(pts[0]), to = this.v[1], d = this.v[2];
    for (let i = 0; i < SEG; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(SEG, i + 2)];
      for (let j = 1; j <= FINE; j++) {
        const t = j / FINE, t2 = t * t, t3 = t2 * t; // a smooth curve through the points
        to.set(0, 0, 0).addScaledVector(a, (-t3 + 2 * t2 - t) / 2).addScaledVector(b, (3 * t3 - 5 * t2 + 2) / 2).addScaledVector(c, (-3 * t3 + 4 * t2 + t) / 2).addScaledVector(e, (t3 - t2) / 2);
        const len = d.copy(to).sub(from).length() || 1e-4;
        o.position.copy(from).addScaledVector(d, 0.5); o.scale.set(1, len * 1.12, 1); o.quaternion.setFromUnitVectors(this.v[3], d.divideScalar(len)); o.updateMatrix();
        this.rope.setMatrixAt(i * FINE + j - 1, o.matrix); from.copy(to);
      }
    }
    this.rope.instanceMatrix.needsUpdate = true;

    this.globe.rotation.x += step * 0.0035; // the ground moves past below
    this.clouds.rotation.y += step * 0.0012;
    this.lamp.emissiveIntensity = 1.6 + Math.sin(time * 4);
    this.beacon.visible = goal >= 0;
    if (goal >= 0) { this.beacon.position.copy(SPACE_GOALS[goal].at); this.beacon.rotation.set(time * 0.5, time * 0.9, 0); this.beacon.scale.setScalar(1 + 0.08 * Math.sin(time * 3)); }
  }
}
