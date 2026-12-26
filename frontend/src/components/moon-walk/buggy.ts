// The Moon buggy: an open car with four wire wheels, two seats and a gold dish, after the one astronauts drove in 1971 and
// 1972. It drives towards its own +z. Weak grip and weak weight: it is slow to start, slides a little and bounces softly.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { add, ball, box, canvasTexture, capsule, clamp, cyl, damp, foil, group, ring, std, tiranga } from './kit';
import { MOON_G, type MoonScene } from './moon';

const R = 0.41, AXLE = 1.12, SIDE = 0.84, TOP = 4.4, TRACKS = 1500, TRACK = 0.3;
/** Where the driver's soles would be if the driver stood in the seat. */
const SEAT = new THREE.Vector3(0.36, 0, -0.36);
const Y = new THREE.Vector3(0, 1, 0);
interface Wheel { hub: THREE.Group; spin: THREE.Group; x: number; z: number }

/** Joins all still parts of a group into one mesh per material: the computer then draws a few things, not hundreds. */
export function join(g: THREE.Group, moving: THREE.Object3D[]): void {
  g.updateMatrixWorld(true);
  const back = g.matrixWorld.clone().invert(), sets = new Map<THREE.Material, THREE.Mesh[]>();
  const visit = (o: THREE.Object3D) => {
    if (o !== g && moving.includes(o)) return;
    if (o instanceof THREE.Mesh) { const m = o.material as THREE.Material; sets.set(m, [...(sets.get(m) ?? []), o]); }
    o.children.forEach(visit);
  };
  visit(g);
  for (const [mat, list] of sets) {
    const parts = list.map((m) => { const k = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); return k.applyMatrix4(back.clone().multiply(m.matrixWorld)); });
    const one = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    if (!one) continue;
    list.forEach((m) => { m.geometry.dispose(); m.removeFromParent(); });
    add(g, one, mat);
  }
}

export class Buggy {
  readonly root = new THREE.Group();
  readonly pos: THREE.Vector3;
  readonly vel = new THREE.Vector3();
  /** job 1: the cable reels on the back */
  readonly reels = new THREE.Group();
  heading: number;
  /** metres a second along its nose; less than 0 = backwards */
  speed = 0;
  private steer = 0;
  private readonly wheels: Wheel[] = [];
  private readonly handle: THREE.Group;
  private readonly tracks: THREE.InstancedMesh;
  private trackAt = 0;
  private since = 0;
  private lift = 0;
  private pitch = 0;
  private roll = 0;
  private readonly v = { y: 0, p: 0, r: 0 };
  private readonly tmp = new THREE.Vector3();
  private readonly o = new THREE.Object3D();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  constructor(private readonly moon: MoonScene, x: number, z: number, heading: number) {
    this.pos = new THREE.Vector3(x, moon.height(x, z), z); this.heading = heading;
    const g = this.root, white = std('#dedbd2', 0.6, 0.25), metal = std('#b9bfc9', 0.32, 0.85), dark = std('#262b35', 0.6, 0.3), orange = std('#d8691f', 0.55, 0.15, { side: THREE.DoubleSide }), gold = foil();
    moon.scene.add(g);
    // the frame and the floor
    add(g, box(1.3, 0.07, 1.5, 0.03), white, { y: 0.36, z: 0.1 });
    for (const s of [-1, 1]) { add(g, capsule(0.04, 2.7), metal, { x: s * 0.62, y: 0.5, rx: Math.PI / 2 }); add(g, capsule(0.03, 0.34), metal, { x: s * 0.62, y: 0.42, z: 0.75, rx: 0.5 }); }
    add(g, box(1.15, 0.3, 0.62, 0.06), gold, { y: 0.58, z: 1.12 }); add(g, box(1.1, 0.05, 0.6, 0.02), white, { y: 0.755, z: 1.12 });
    add(g, box(1.2, 0.05, 0.75, 0.02), white, { y: 0.56, z: -1.12 });
    add(g, box(1.2, 0.2, 0.07, 0.02), dark, { y: 0.5, z: 0.76, rx: -0.6 }); // where the boots rest
    // two seats of tubes and straps
    for (const s of [-1, 1]) {
      const c = group(g, s * 0.36, 0, -0.36);
      add(c, box(0.5, 0.05, 0.5, 0.02), dark, { y: 0.83, z: 0.06 });
      for (let i = 0; i < 4; i++) add(c, box(0.44, 0.012, 0.07, 0.004), white, { y: 0.86, z: -0.12 + i * 0.12 });
      for (const k of [-1, 1]) { add(c, capsule(0.02, 0.42), metal, { x: k * 0.22, y: 0.6, z: 0.24 }); add(c, capsule(0.02, 0.42), metal, { x: k * 0.22, y: 0.6, z: -0.16 }); add(c, capsule(0.02, 0.5), metal, { x: k * 0.24, y: 1.08, z: -0.5, rx: -0.1 }); }
      for (let i = 0; i < 3; i++) add(c, box(0.46, 0.07, 0.012, 0.004), white, { y: 0.95 + i * 0.13, z: -0.49 - i * 0.012 });
    }
    // rails at the sides, one for the driver's left hand
    for (const s of [-1, 1]) { add(g, capsule(0.022, 0.42), metal, { x: s * 0.78, y: 1.02, z: 0.02, rx: Math.PI / 2 }); add(g, capsule(0.02, 0.44), metal, { x: s * 0.74, y: 0.78, z: 0.2 }); add(g, capsule(0.02, 0.44), metal, { x: s * 0.74, y: 0.78, z: -0.16 }); }
    // the panel between the seats, with the driving handle
    add(g, box(0.16, 0.6, 0.16, 0.04), white, { y: 0.68, z: 0.2 });
    add(g, box(0.36, 0.26, 0.07, 0.025), dark, { y: 1.08, z: 0.5, rx: -0.45 }); add(g, capsule(0.025, 0.4), metal, { y: 0.88, z: 0.45 });
    for (let i = 0; i < 3; i++) add(g, cyl(0.032, 0.02, 14), std('#bfe9ff', 0.3, 0, { emissive: '#4fb6e6', emissiveIntensity: 0.9 }), { x: -0.1 + i * 0.1, y: 1.1, z: 0.462, rx: Math.PI / 2 - 0.45 });
    this.handle = group(g, 0, 0.96, 0.14);
    add(this.handle, cyl(0.018, 0.14, 10), metal, { y: 0.05 }); add(this.handle, capsule(0.022, 0.13), dark, { y: 0.13, rz: Math.PI / 2 });
    // the gold dish that talks to the Earth, and the camera
    add(g, cyl(0.025, 1.5, 10), metal, { x: -0.35, y: 1.5, z: 1.3 });
    const dish = group(g, -0.35, 2.3, 1.3); dish.rotation.set(-0.5, 0, 0.35);
    add(dish, new THREE.SphereGeometry(0.75, 28, 8, 0, Math.PI * 2, Math.PI - 0.72, 0.72), std('#d9a445', 0.4, 0.75, { side: THREE.DoubleSide }), { y: 0.75 });
    add(dish, cyl(0.012, 0.5, 6), metal, { y: 0.25 });
    add(g, cyl(0.022, 0.5, 8), metal, { x: 0.42, y: 1, z: 1.32 }); add(g, box(0.16, 0.15, 0.3, 0.03), gold, { x: 0.42, y: 1.3, z: 1.32 }); add(g, cyl(0.05, 0.1, 14), dark, { x: 0.42, y: 1.3, z: 1.5, rx: Math.PI / 2 });
    for (const s of [-1, 1]) add(g, ball(0.055, 12), std('#fff2cf', 0.3, 0, { emissive: '#ffd27a', emissiveIntensity: 2.6 }), { x: s * 0.5, y: 0.62, z: 1.44 });
    // tools behind the seats, and the flag of India
    add(g, box(0.5, 0.36, 0.4, 0.05), white, { x: -0.32, y: 0.78, z: -1.2 }); add(g, box(0.46, 0.28, 0.36, 0.05), gold, { x: 0.32, y: 0.73, z: -1.2 });
    for (const x of [-0.1, 0, 0.1]) add(g, cyl(0.014, 0.9, 8), metal, { x, y: 1.05, z: -1.38, rz: x });
    const flag = std('#ffffff', 0.7, 0, { map: tiranga(), side: THREE.DoubleSide });
    flag.emissiveMap = flag.map; flag.emissive.set('#ffffff'); flag.emissiveIntensity = 0.2;
    add(g, new THREE.PlaneGeometry(0.36, 0.24), flag, { x: -0.32, y: 0.78, z: -1.405, ry: Math.PI });
    add(g, cyl(0.012, 1.1, 8), metal, { x: 0.56, y: 1.35, z: -1.36 }); add(g, new THREE.PlaneGeometry(0.42, 0.28), flag, { x: 0.56, y: 1.76, z: -1.58, ry: Math.PI / 2 }); add(g, cyl(0.008, 0.42, 6), metal, { x: 0.56, y: 1.9, z: -1.58, rx: Math.PI / 2 });

    // wheels of woven wire with metal treads, under orange covers
    const mesh = std('#ffffff', 0.5, 0.7, { map: canvasTexture(256, 64, (c, w, h) => { c.fillStyle = '#5c616b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#b8bec8'; c.lineWidth = 2; for (let i = -h; i < w; i += 8) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.moveTo(i + h, 0); c.lineTo(i, h); c.stroke(); } }) });
    for (const z of [AXLE, -AXLE]) for (const s of [-1, 1]) {
      const hub = group(g, s * SIDE, R, z), spin = group(hub);
      add(spin, cyl(R - 0.015, 0.22, 32), mesh, { rz: Math.PI / 2 });
      for (const k of [-1, 1]) { add(spin, ring(R - 0.05, 0.03), metal, { x: k * 0.1, ry: Math.PI / 2 }); add(spin, cyl(0.25, 0.012, 28), metal, { x: k * 0.114, rz: Math.PI / 2 }); }
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; add(spin, box(0.2, 0.016, 0.06, 0.006), metal, { y: Math.cos(a) * (R - 0.004), z: Math.sin(a) * (R - 0.004), rx: a, ry: 0, cast: false }); }
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; add(spin, cyl(0.03, 0.02, 10), dark, { x: s * 0.124, y: Math.cos(a) * 0.15, z: Math.sin(a) * 0.15, rz: Math.PI / 2 }); }
      add(spin, cyl(0.07, 0.06, 16), dark, { x: s * 0.13, rz: Math.PI / 2 });
      add(hub, new THREE.CylinderGeometry(R + 0.09, R + 0.09, 0.3, 24, 1, true, -1.15, 2.3), orange, { rx: -Math.PI / 2, rz: Math.PI / 2 });
      add(g, capsule(0.03, 0.2), metal, { x: s * 0.66, y: 0.46, z, rz: Math.PI / 2 });
      this.wheels.push({ hub, spin, x: s * SIDE, z });
    }

    this.reels.position.set(0, 1.1, -1.2); this.reels.visible = false; g.add(this.reels);
    const cable = std('#c65a26', 0.6, 0.05);
    for (const x of [-0.34, 0.34]) { add(this.reels, cyl(0.21, 0.3, 28), cable, { x, y: 0.12, rz: Math.PI / 2 }); for (let i = 0; i < 5; i++) add(this.reels, ring(0.215, 0.02), cable, { x: x - 0.12 + i * 0.06, y: 0.12, ry: Math.PI / 2 }); for (const k of [-0.17, 0.17]) add(this.reels, cyl(0.29, 0.025, 28), dark, { x: x + k, y: 0.12, rz: Math.PI / 2 }); }
    join(this.reels, []);
    const moving = [this.reels, this.handle, ...this.wheels.flatMap((w) => [w.hub, w.spin])];
    [g, ...moving.slice(1)].forEach((o) => join(o as THREE.Group, moving));

    const tread = canvasTexture(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.fillStyle = 'rgba(22,20,18,0.42)'; c.fillRect(6, 0, 52, 64); c.strokeStyle = 'rgba(8,7,6,0.5)'; c.lineWidth = 7; for (let y = -16; y < 80; y += 21) { c.beginPath(); c.moveTo(8, y); c.lineTo(32, y + 14); c.lineTo(56, y); c.stroke(); } });
    this.tracks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.26, TRACK * 1.04).rotateX(-Math.PI / 2), std('#ffffff', 1, 0, { map: tread, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), TRACKS);
    this.tracks.count = 0; this.tracks.frustumCulled = false; this.tracks.receiveShadow = true; moon.scene.add(this.tracks);
    this.settle(); this.place();
  }

  /** Stands somewhere else, for a job. */
  put(x: number, z: number, heading: number): void { this.pos.set(x, this.moon.height(x, z), z); this.heading = heading; this.vel.set(0, 0, 0); this.speed = 0; this.settle(); this.pos.y = this.lift; this.place(); }

  /** A place on the buggy, in the world. */
  at(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 { return this.root.localToWorld(out.set(x, y, z)); }
  seat(out: THREE.Vector3): THREE.Vector3 { return this.at(SEAT.x, SEAT.y, SEAT.z, out); }
  /** What the driver's hands hold: the handle (0, right hand) and the side rail (1). */
  hold(i: number, at: THREE.Vector3, n: THREE.Vector3, dir: THREE.Vector3): void {
    if (i) { this.at(0.78, 1.045, 0.03, at); n.set(0, 1, 0); dir.set(0, 0, 1); } else { this.handle.localToWorld(at.set(0, 0.15, 0)); n.set(0, 0.75, -0.66); dir.set(0, 0.66, 0.75); }
    n.applyQuaternion(this.root.quaternion); dir.applyQuaternion(this.root.quaternion);
  }

  private wheelGround(w: Wheel): number { const s = Math.sin(this.heading), c = Math.cos(this.heading); return this.moon.ground(this.pos.x + w.x * c + w.z * s, this.pos.z - w.x * s + w.z * c); }
  private aim(): { y: number; p: number; r: number } {
    const [a, b, c, d] = this.wheels.map((w) => this.wheelGround(w)); // front right, front left, back right, back left
    return { y: (a + b + c + d) / 4, p: Math.atan2((c + d - a - b) / 2, AXLE * 2), r: Math.atan2((b + d - a - c) / 2, SIDE * 2) };
  }
  private settle(): void { const t = this.aim(); this.lift = t.y; this.pitch = t.p; this.roll = t.r; }

  /** One moment of driving. `go` and `turn` = -1 to 1. Returns how hard it hit something (m/s). */
  drive(dt: number, go: number, turn: number, brake: boolean): number {
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading), v = this.vel;
    this.speed = v.x * sin + v.z * cos;
    let side = v.x * cos - v.z * sin;
    const top = go < 0 ? 1.6 : TOP;
    if (go && !brake) { const against = go * this.speed < 0; this.speed += go * (against ? 2.6 : 1.7 * Math.max(0, 1 - Math.abs(this.speed) / top)) * dt; }
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), (brake ? 2.8 : 0.7) * dt);
    if (Math.abs(this.speed) > 0.05 || go) this.speed += Math.sin(this.pitch) * MOON_G * 0.6 * dt;
    side *= Math.exp(-3.2 * dt); // loose dust: the back slides a little
    this.steer = damp(this.steer, turn * 0.44 * (1 - 0.45 * Math.min(1, Math.abs(this.speed) / TOP)), 5, dt);
    this.heading += (this.speed * Math.tan(this.steer) / (AXLE * 1.35)) * dt; // all four wheels steer
    const s2 = Math.sin(this.heading), c2 = Math.cos(this.heading);
    v.set(sin * this.speed + cos * side, 0, cos * this.speed - sin * side);
    this.pos.addScaledVector(v, dt);
    // three circles along the car stop at rocks and machines
    let hard = 0;
    for (const k of [1.05, 0, -1.05]) {
      const p = this.tmp.set(this.pos.x + s2 * k, this.pos.y, this.pos.z + c2 * k), x = p.x, z = p.z, was = v.length();
      this.moon.collide(p, v, 0.98, 0.3);
      this.pos.x += p.x - x; this.pos.z += p.z - z; hard = Math.max(hard, was - v.length());
    }
    this.speed = v.x * s2 + v.z * c2;

    // soft springs: in weak gravity the body floats over the bumps
    const t = this.aim(), h = Math.min(dt, 0.033);
    this.v.y += ((t.y - this.lift) * 70 - this.v.y * 8) * h; this.lift += this.v.y * h;
    this.v.p += ((t.p - go * 0.025 - this.pitch) * 60 - this.v.p * 6.5) * h; this.pitch += this.v.p * h;
    this.v.r += ((t.r + this.steer * this.speed * 0.03 - this.roll) * 60 - this.v.r * 6.5) * h; this.roll += this.v.r * h;
    this.pos.y = this.lift;
    this.handle.rotation.set(go * 0.22, 0, -turn * 0.25);
    this.place();
    for (const w of this.wheels) {
      w.spin.rotation.x += (this.speed / R) * dt; w.hub.rotation.y = w.z > 0 ? this.steer : -this.steer * 0.6;
      const y = this.wheelGround(w) - this.at(w.x, 0, w.z, this.tmp).y; w.hub.position.y = R + clamp(y, -0.16, 0.16);
    }
    // tracks and dust behind the back wheels
    const fast = Math.abs(this.speed);
    this.since += fast * dt;
    if (this.since > TRACK) { this.since = 0; for (const w of this.wheels.slice(2)) this.track(this.at(w.x, 0, w.z, this.tmp)); }
    if (fast > 0.7) for (const w of this.wheels.slice(2)) if (Math.random() < fast * dt * 20) { this.at(w.x, 0, w.z - 0.3, this.tmp); this.tmp.y = this.moon.height(this.tmp.x, this.tmp.z); this.moon.kick(this.tmp, 2, 0.25 + fast * 0.26, -v.x * 0.7, -v.z * 0.7); }
    return hard;
  }

  private place(): void { this.root.position.copy(this.pos); this.root.quaternion.setFromEuler(this.e.set(this.pitch, this.heading, this.roll, 'YXZ')); this.root.updateMatrixWorld(true); }
  private track(p: THREE.Vector3): void {
    const o = this.o;
    o.position.set(p.x, this.moon.height(p.x, p.z) + 0.012, p.z);
    o.quaternion.setFromUnitVectors(Y, this.moon.normal(p.x, p.z, this.tmp)).multiply(this.q.setFromAxisAngle(Y, this.heading)); o.updateMatrix();
    this.tracks.setMatrixAt(this.trackAt++ % TRACKS, o.matrix); this.tracks.count = Math.min(this.trackAt, TRACKS); this.tracks.instanceMatrix.needsUpdate = true;
  }
}
