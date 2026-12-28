// The student's astronaut: a white suit with a gold visor (no face), built from parts that move at the joints.
// It faces +z and stands with its feet at y = 0.
import * as THREE from 'three';
import { add, ball, box, canvasTexture, capsule, clamp, cyl, damp, group, noise, ring, smooth, std, tiranga } from './kit';

interface Limb { root: THREE.Group; mid: THREE.Group; end: THREE.Group }
/** hip height, the length of thigh and shin, and the ankle above the ground */
const HIP = 0.94, BONE = 0.42, ANKLE = 0.1;
/** the length of the upper arm, and of the forearm to the wrist */
const ARM = 0.33;
/** One walking step, and how far in front of the body the heel comes down. */
export const STEP = 0.58, HEEL = STEP * 0.62;
/** How far the body sinks with bent knees. */
const DROP = 0.28;

/** A glove that holds or touches something. */
export interface Grip {
  /** the place under the palm, in the world */ at: THREE.Vector3; /** the way out of that surface */ n: THREE.Vector3; /** the way the fingers point */ dir: THREE.Vector3;
  /** 0 = the hand is free, 1 = it is there */ k: number; /** a bar: the fingers close round it */ rail: boolean;
}
/** A round piece of the body, from a to b: what the station and the rope must stay out of. */
export interface Bone {
  /** in the world, as it is drawn now */ a: THREE.Vector3; b: THREE.Vector3; r: number;
  /** the same two ends, measured from the middle of the body */ a0: THREE.Vector3; b0: THREE.Vector3;
  /** the forearm and glove of an arm (0 right, 1 left), or a boot */ hand: number; foot: boolean;
}
/** One arm's own memory: where the glove is, how fast it moves, and how far the fingers are closed. */
interface Hand { p: THREE.Vector3; v: THREE.Vector3; /** folded away from a wall, in the world */ off: THREE.Vector3; curl: number; spread: number; fingers: THREE.Group[][]; thumb: THREE.Group[] }

export interface Pose {
  /** walking: how many steps have been taken, with the part of the step being taken now */ step: number;
  /** 0 standing to 1 full stride */ walk: number;
  /** 1 forwards, -1 backwards */ way: number;
  /** long hops */ long: boolean;
  /** walking heel to toe, one boot always on the ground (else: hops) */ gait?: boolean;
  /** in the seat of the buggy, 0 to 1 */ sit?: number;
  /** the arms swing back before a jump, 0 to 1 */ wind?: number;
  /** 0 on the ground to 1 in a jump */ air: number;
  /** in a jump: 1 going up fast, -1 coming down fast */ rise: number;
  /** knees bent, before a jump and on landing */ crouch: number;
  /** leaning into a start (forwards) or a stop (backwards) */ tip: number;
  /** 1 = weightless outside the station */ float: number;
  /** in space, but the boots stand on the station */ stood?: boolean;
  /** seen through the helmet: the hands come up where the eyes find them */ eyes: boolean;
  /** the push the body feels, m/s², in the world: loose arms and legs stay behind */ pull: THREE.Vector3;
  /** a hello with the right hand, 0 to 1 */ wave: number;
  /** the right hand at the helmet for the flag, 0 to 1 */ salute: number;
  /** where the helmet looks, left or right of the chest */ glance: number;
  /** how high each boot stands on something that lies on the ground, right boot first */ over?: readonly number[];
  /** how far a boot can swing ahead before it meets something */ room?: number;
  /** the two gloves on something, right hand first */ grips?: Grip[];
  /** moves a glove out of anything solid */ clear?: (p: THREE.Vector3) => void;
  time: number;
}

export class Astronaut {
  readonly root = new THREE.Group();
  /** turns about the middle of the body (weightless tumbling) */
  readonly spin: THREE.Group;
  readonly visor: THREE.MeshStandardMaterial;
  /** where the rope is clipped */
  readonly clip = new THREE.Object3D();
  private readonly body: THREE.Group;
  private readonly head: THREE.Group;
  private readonly arms: Limb[] = [];
  private readonly legs: Limb[] = [];
  private readonly lamps: THREE.MeshStandardMaterial;
  private readonly now = { walk: 0, air: 0, float: 0, eyes: 0, long: 0, stood: 0, wave: 0, salute: 0, glance: 0, gait: 0, lift: 0 };
  private readonly hands: Hand[] = [];
  /** legs that stay behind when the body is pushed: forwards, sideways, and their speed */
  private readonly sway = { z: 0, x: 0, vz: 0, vx: 0 };
  private fresh = true;
  readonly bones: Bone[] = [];
  private readonly joints: { on: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3 }[] = [];

  constructor(env: THREE.Texture) {
    const weave = canvasTexture(256, 256, (g, w, h) => {
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = noise(x / 22, y / 22) * 150 + noise(x / 2, y / 2) * 105, i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, false, 2);
    const suit = std('#e9e6df', 0.82, 0, { bumpMap: weave, bumpScale: 0.7 }), grey = std('#8d9098', 0.55, 0.35), dark = std('#262a33', 0.6, 0.2);
    const rubber = std('#3b404b', 0.62, 0.1), tips = std('#7d828d', 0.75, 0);
    const orange = std('#d9762b', 0.6, 0.1), metal = std('#cfd3da', 0.3, 0.85);
    this.lamps = std('#ffe6b0', 0.4, 0, { emissive: '#ffc46b', emissiveIntensity: 1.3 });
    this.visor = std('#d79b3c', 0.07, 1, { envMap: env, envMapIntensity: 1.9 });

    this.spin = group(this.root, 0, 1.05, 0);
    this.body = group(this.spin, 0, -1.05, 0);
    const b = this.body;

    // hips and chest
    add(b, box(0.46, 0.24, 0.3, 0.11), suit, { y: 0.99 });
    add(b, ring(0.2, 0.035), grey, { y: 1.1, rx: Math.PI / 2 });
    add(b, box(0.56, 0.5, 0.36, 0.16), suit, { y: 1.33 });
    add(b, box(0.26, 0.17, 0.09, 0.03), grey, { y: 1.3, z: 0.2 });
    for (let i = 0; i < 3; i++) add(b, cyl(0.022, 0.03, 12), i === 1 ? this.lamps : dark, { x: -0.07 + i * 0.07, y: 1.32, z: 0.255, rx: Math.PI / 2 });
    add(b, box(0.18, 0.025, 0.02), orange, { y: 1.245, z: 0.25 });
    for (const s of [-1, 1]) add(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.1, 1.26, 0.22), new THREE.Vector3(s * 0.27, 1.13, 0.2), new THREE.Vector3(s * 0.28, 1.2, -0.12), new THREE.Vector3(s * 0.19, 1.3, -0.25)]), 24, 0.024, 8), grey);
    // the ring for the rope is on the right hip, as on a real suit: there no arm or leg is in its way
    this.clip.position.set(-0.318, 1, 0.03); b.add(this.clip);
    add(b, box(0.03, 0.09, 0.1, 0.012), grey, { x: -0.236, y: 1, z: 0.03 }); add(b, ring(0.034, 0.009), metal, { x: -0.28, y: 1, z: 0.03, rx: Math.PI / 2 });

    // the life support backpack
    const pack = group(b, 0, 1.39, -0.31);
    add(pack, box(0.5, 0.72, 0.26, 0.07), suit);
    add(pack, box(0.34, 0.22, 0.03), grey, { y: 0.14, z: -0.14 });
    const flag = std('#ffffff', 0.7, 0, { map: tiranga() });
    flag.emissiveMap = flag.map; flag.emissive.set('#ffffff'); flag.emissiveIntensity = 0.18; // the colours stay true in shadow
    add(pack, new THREE.PlaneGeometry(0.3, 0.2), flag, { y: 0.14, z: -0.158, ry: Math.PI });
    add(pack, box(0.34, 0.14, 0.03), grey, { y: -0.18, z: -0.14 });
    for (const s of [-1, 1]) {
      add(pack, box(0.03, 0.3, 0.03, 0.012), this.lamps, { x: s * 0.215, y: -0.02, z: -0.135 });
      add(pack, box(0.05, 0.72, 0.2, 0.02), metal, { x: s * 0.25 });
      add(pack, cyl(0.022, 0.12, 10), metal, { x: s * 0.14, y: 0.42 });
    }

    // the helmet
    this.head = group(b, 0, 1.76, 0.01);
    add(this.head, ring(0.175, 0.04), metal, { y: -0.17, rx: Math.PI / 2 });
    add(this.head, ball(0.235, 40), suit);
    const glass = add(this.head, new THREE.SphereGeometry(0.245, 48, 32, Math.PI / 2 - 1.15, 2.3, 0.72, 1.5), this.visor, { z: 0.008 });
    glass.receiveShadow = false;
    add(this.head, new THREE.TorusGeometry(0.19, 0.018, 8, 48, Math.PI), metal, { y: 0.02, z: 0.158 });
    for (const s of [-1, 1]) {
      add(this.head, cyl(0.055, 0.07, 16), grey, { x: s * 0.235, rz: Math.PI / 2 });
      add(this.head, box(0.04, 0.05, 0.08, 0.015), this.lamps, { x: s * 0.22, y: 0.13, z: 0.07 });
    }

    // the flag of India is on the backpack and on the left arm
    for (const s of [-1, 1]) {
      // arm: shoulder, elbow, glove
      const root = group(b, s * 0.36, 1.48, 0);
      add(root, ball(0.135, 24), suit);
      add(root, capsule(0.1, 0.2), suit, { y: -0.16 });
      add(root, ring(0.103, 0.014), orange, { y: -0.2, rx: Math.PI / 2 });
      const mid = group(root, 0, -0.33, 0);
      add(mid, ring(0.088, 0.02), grey, { rx: Math.PI / 2 });
      add(mid, capsule(0.085, 0.19), suit, { y: -0.14 });
      add(mid, ring(0.08, 0.022), metal, { y: -0.27, rx: Math.PI / 2 });
      const end = group(mid, 0, -0.33, 0);
      this.arms.push({ root, mid, end });
      this.hands.push(this.glove(end, s, suit, rubber, tips, metal));
      if (s === -1) continue;
      add(root, new THREE.PlaneGeometry(0.17, 0.113), flag, { x: 0.138, y: -0.1, ry: Math.PI / 2 });
    }
    for (const s of [-1, 1]) {
      // leg: hip, knee, boot
      const root = group(b, s * 0.14, 0.94, 0);
      add(root, capsule(0.12, 0.24), suit, { y: -0.2 });
      const mid = group(root, 0, -0.42, 0);
      add(mid, ring(0.11, 0.024), grey, { rx: Math.PI / 2 });
      add(mid, capsule(0.103, 0.22), suit, { y: -0.18 });
      add(mid, ring(0.106, 0.015), orange, { y: -0.27, rx: Math.PI / 2 });
      const end = group(mid, 0, -0.42, 0);
      add(end, box(0.19, 0.14, 0.32, 0.06), suit, { y: -0.02, z: 0.05 });
      add(end, box(0.205, 0.055, 0.34, 0.025), grey, { y: -0.08, z: 0.052 });
      this.legs.push({ root, mid, end });
    }
    this.flesh();
  }

  /** The body as round pieces that sit on the joints. */
  private flesh(): void {
    const bone = (on: THREE.Object3D, a: number[], b: number[], r: number, hand = -1, foot = false) => {
      this.joints.push({ on, a: new THREE.Vector3(...a), b: new THREE.Vector3(...b) });
      this.bones.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), a0: new THREE.Vector3(), b0: new THREE.Vector3(), r, hand, foot });
    };
    const b = this.body;
    this.arms.forEach((a, i) => { bone(a.root, [0, 0, 0], [0, -0.33, 0], 0.14); bone(a.mid, [0, 0, 0], [0, -0.33, 0], 0.1, i); bone(a.end, [0, -0.03, 0], [0, -0.17, 0], 0.062, i); });
    this.legs.forEach((l) => { bone(l.root, [0, 0, 0], [0, -0.42, 0], 0.13); bone(l.mid, [0, 0, 0], [0, -0.38, 0], 0.122); for (const s of [-1, 1]) bone(l.end, [s * 0.036, -0.015, -0.04], [s * 0.036, -0.015, 0.145], 0.1, -1, true); });
    bone(b, [-0.1, 0.99, 0], [0.1, 0.99, 0], 0.17); // hips
    for (const s of [-1, 1]) { bone(b, [s * 0.11, 1.15, 0.01], [s * 0.11, 1.44, 0.01], 0.195); bone(b, [s * 0.13, 1.17, -0.315], [s * 0.13, 1.61, -0.315], 0.212); } // chest, backpack
    bone(b, [0, 1.26, 0.08], [0, 1.34, 0.08], 0.19); bone(b, [0, 1.76, 0.02], [0, 1.76, 0.02], 0.272); // the box on the chest, the helmet
    this.trace();
  }

  /** An arm that touches a wall folds: from the next picture on the glove is this much further out. */
  fold(i: number, by: THREE.Vector3): void { this.hands[i].off.add(by).clampLength(0, 0.4); }

  /** Where the pieces are after a move. */
  trace(): void {
    this.root.updateMatrixWorld(true);
    INV.copy(this.spin.matrixWorld).invert();
    this.joints.forEach((j, i) => { const q = this.bones[i]; q.a.copy(j.a).applyMatrix4(j.on.matrixWorld); q.b.copy(j.b).applyMatrix4(j.on.matrixWorld); q.a0.copy(q.a).applyMatrix4(INV); q.b0.copy(q.b).applyMatrix4(INV); });
  }

  /** The helmet is not drawn when the student looks out of it. */
  firstPerson(on: boolean): void { this.head.visible = !on; }

  /** Where an ankle is, in the world. 0 = right, 1 = left. */
  ankle(i: number, out: THREE.Vector3): THREE.Vector3 { return this.legs[i].end.getWorldPosition(out); }

  /** Where the eyes are, in the world. */
  eye(out: THREE.Vector3): THREE.Vector3 { return this.body.localToWorld(out.set(0, 1.74, 0.2)); }

  /** Where an arm starts, in the world. 0 = right, 1 = left. */
  shoulder(i: number, out: THREE.Vector3): THREE.Vector3 { return this.body.localToWorld(out.set(i ? 0.36 : -0.36, 1.48, 0)); }

  /** A pressure glove: the fingers hang down (-y), the palm looks at the body, the thumb is in front (+z). */
  private glove(end: THREE.Group, s: number, suit: THREE.Material, rubber: THREE.Material, tips: THREE.Material, metal: THREE.Material): Hand {
    add(end, cyl(0.062, 0.05, 20, 0.07), suit, { y: 0.012 });
    add(end, ring(0.063, 0.011), metal, { y: -0.014, rx: Math.PI / 2 });
    add(end, box(0.052, 0.1, 0.105, 0.024), rubber, { y: -0.062 });
    add(end, box(0.026, 0.078, 0.088, 0.012), suit, { x: s * 0.022, y: -0.056 }); // the padded back of the hand
    const fingers: THREE.Group[][] = [];
    [[0.039, 0.044], [0.013, 0.05], [-0.013, 0.047], [-0.038, 0.037]].forEach(([z, len], f) => {
      const a = group(end, 0, -0.106, z), b = group(a, 0, -len, 0), c = group(b, 0, -len * 0.72, 0);
      const r = f === 3 ? 0.0125 : 0.0142;
      add(a, capsule(r, len), rubber, { y: -len / 2 }); add(a, ball(r * 1.2, 12), suit, { x: s * 0.005 });
      add(b, capsule(r * 0.94, len * 0.72), rubber, { y: -len * 0.36 });
      add(c, capsule(r * 0.9, len * 0.45), tips, { y: -len * 0.24 });
      fingers.push([a, b, c]);
    });
    const t = group(end, -s * 0.008, -0.03, 0.044), u = group(t, 0, -0.046, 0);
    t.rotation.x = -0.75;
    add(t, capsule(0.0175, 0.044), rubber, { y: -0.022 }); add(u, capsule(0.0155, 0.026), tips, { y: -0.018 });
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), off: new THREE.Vector3(), curl: 0.4, spread: 0, fingers, thumb: [t, u] };
  }

  pose(p: Pose, dt: number): void {
    const n = this.now;
    n.walk = damp(n.walk, p.walk, 8, dt); n.air = damp(n.air, p.air, 9, dt); n.float = damp(n.float, p.float, 3, dt);
    n.eyes = damp(n.eyes, p.eyes ? 1 : 0, 6, dt); n.long = damp(n.long, p.long ? 1 : 0, 4, dt); n.stood = damp(n.stood, p.stood ? 1 : 0, 4, dt);
    n.wave = damp(n.wave, p.wave, 5, dt); n.salute = damp(n.salute, p.salute, 5, dt); n.glance = damp(n.glance, p.glance, 2.5, dt); n.gait = damp(n.gait, p.gait ? 1 : 0, 7, dt);
    const { walk, air, float, eyes } = n, crouch = p.crouch, t = p.time, ground = 1 - float;
    // walking: the body is lowest when the heel comes down, highest over the standing leg, and goes over that leg
    const roll = n.gait * walk * (1 - air), sink = crouch * DROP * ground + roll * (0.062 + 0.018 * Math.cos(2 * Math.PI * p.step)), over = roll * Math.sin(Math.PI * p.step);
    const lean = crouch * 0.34 + (walk * (0.07 + n.long * 0.08 + roll * 0.05) + p.tip - air * 0.1 * clamp(p.rise, -1, 1)) * ground;
    n.lift = damp(n.lift, p.over ? Math.min(p.over[0], p.over[1]) : 0, 6, dt); // both boots stand on cables: the whole body does
    this.body.position.set(-0.034 * over, -1.05 - sink + n.lift, 0);
    this.body.rotation.set(lean, roll * 0.07 * Math.cos(Math.PI * p.step), 0.03 * over);
    this.head.rotation.set(0.05 * Math.sin(t * 0.5) - lean * 0.6, n.glance, 0);
    this.root.updateMatrixWorld(true);
    this.body.getWorldQuaternion(TURN); BACK.copy(TURN).invert();
    PULL.copy(p.pull).clampLength(0, 7).applyQuaternion(BACK);
    const w = this.sway, h = Math.min(dt, 0.033);
    w.vz += ((PULL.z * 0.22 - w.z) * 16 - w.vz * 4.5) * h; w.z = clamp(w.z + w.vz * h, -0.6, 0.6);
    w.vx += ((PULL.x * 0.2 - w.x) * 16 - w.vx * 4.5) * h; w.x = clamp(w.x + w.vx * h, -0.45, 0.45);

    // one step: one boot swings ahead while the other goes back under the body; on the Moon both leave the ground
    const whole = Math.floor(p.step), u = p.step - whole, ease = p.stood ? u : u * u * (3 - 2 * u), lift = Math.sin(Math.PI * u);
    const stride = (0.46 + n.long * 0.3) * walk, reach: number[] = [];
    this.legs.forEach((l, i) => {
      const side = i ? 1 : -1, ahead = ((whole % 2) + 2) % 2 === i;
      const along = (ahead ? ease - 0.5 : 0.5 - ease) * p.way; // -0.5 behind to 0.5 in front
      reach[i] = along * 2;
      // where the ankle should be: the knee then bends by itself
      const up = clamp(p.rise, -1, 1), tuck = 1 - up * up;
      let y = lift * (ahead ? 0.16 : 0.05) * walk, z = along * stride, tilt = (ahead ? -0.22 : 0.4) * lift * walk;
      // heel to toe: the heel lands with the toe up, the boot lies flat under the body, then the heel rises and the toe pushes
      const c = (((p.step / 2 + i * 0.5) % 1) + 1) % 1;
      let gy = 0, gz = 0, gt = 0;
      if (c < 0.62) {
        const land = clamp(1 - c / 0.1, 0, 1), push = smooth((c - 0.36) / 0.26);
        gz = HEEL - 2 * STEP * c + push * 0.075; gy = push * 0.13 + land * 0.022; gt = push * 0.78 - land * 0.34;
      } else {
        const k = (c - 0.62) / 0.38, go = smooth(k);
        gz = -HEEL + 0.075 + (2 * HEEL - 0.075) * go; gy = 0.13 * (1 - go) + 0.022 * go + Math.sin(Math.PI * k) * 0.075; gt = 0.78 * (1 - smooth(k * 1.5)) - 0.34 * smooth((k - 0.45) / 0.55);
      }
      y += (gy * walk - y) * n.gait; z += (gz * walk - z) * n.gait; tilt += (gt * walk - tilt) * n.gait;
      reach[i] += (gz / HEEL - reach[i]) * n.gait;
      // a jump: straight legs and pointed toes going up, knees drawn in at the top, legs reaching for the ground coming down
      y += (tuck * (i ? 0.3 : 0.2) + Math.max(0, -up) * 0.02 - y) * air;
      z += (-0.14 * Math.max(0, up) + 0.16 * Math.max(0, -up) + tuck * (i ? 0.16 : -0.02) + side * 0.04 - z) * air;
      tilt += (0.75 * Math.max(0, up) + 0.3 * tuck - 0.24 * Math.max(0, -up) - tilt) * air;
      if (p.room !== undefined) { const k = clamp(p.room / 0.6, 0.12, 1); y *= k; tilt *= k; } // small steps close to a machine: the knee stays low
      // the last push before a jump goes through the toes
      const toes = p.wind !== undefined && p.wind < 0 ? -p.wind : 0;
      y += ANKLE + sink + toes * 0.09 + (p.over ? p.over[i] : 0) - n.lift; z += HIP * Math.sin(lean); tilt += toes * 0.55;
      if (p.room !== undefined) z = Math.min(z, p.room);
      const dy = y * Math.cos(lean) + z * Math.sin(lean) - HIP, dz = -y * Math.sin(lean) + z * Math.cos(lean);
      const far = clamp(Math.hypot(dy, dz), 0.3, BONE * 2 - 0.004), bend = 2 * Math.acos(far / (BONE * 2));
      const hip = -Math.atan2(dz, -dy) - bend / 2;
      const boot = -(hip + bend) - lean + tilt;
      const drift = -0.3 - 0.17 * Math.sin(t * 0.62 + i * 2.2) + w.z, knees = 0.55 + 0.2 * Math.sin(t * 0.55 + i * 2.6 + 1) + Math.abs(w.z) * 0.5;
      const sit = p.sit ?? 0;
      l.root.rotation.x = THREE.MathUtils.lerp(THREE.MathUtils.lerp(hip, drift, float), -1.42, sit);
      l.mid.rotation.x = THREE.MathUtils.lerp(THREE.MathUtils.lerp(bend, knees, float), 1.12 + i * 0.05, sit);
      l.end.rotation.x = THREE.MathUtils.lerp(THREE.MathUtils.lerp(boot, 0.1, float), 0.05, sit);
      l.root.rotation.z = side * (0.02 + float * (0.09 + 0.04 * Math.sin(t * 0.47 + i)) + air * 0.05) - w.x * float;
    });
    this.reach(p, reach, dt);
    this.lamps.emissiveIntensity = 1.2 + 0.2 * Math.sin(t * 2.2);
  }

  /** The arms. First where each glove wants to be; then the glove goes there like a weight on a soft spring, so it starts
   *  late and settles; then shoulder, elbow and wrist follow the glove. All places are measured from the body. */
  private reach(p: Pose, legs: number[], dt: number): void {
    const n = this.now, t = p.time, { walk, air, float, eyes, stood } = n, loose = Math.max(float, stood), h = Math.min(dt, 0.033);
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1, m = this.hands[i], swing = legs[i] * walk, g = p.grips?.[i], rise = clamp(p.rise, -1, 1);
      // on the ground: elbows a little bent, as an air-filled suit holds them; the arm goes back as the leg of its side goes ahead
      GOAL.set(s * (0.47 + 0.05 * walk + 0.04 * n.long), 0.96 + 0.07 * walk + 0.03 * Math.abs(swing) + 0.008 * Math.sin(t * 1.5), 0.17 + 0.05 * walk - swing * (0.21 + n.long * 0.1));
      const back = Math.max(0, p.wind ?? 0), throwUp = Math.max(0, -(p.wind ?? 0));
      GOAL.y += p.crouch * 0.05 - back * 0.08 + throwUp * 0.34; GOAL.z += p.crouch * 0.1 - back * 0.5 + throwUp * 0.24; // back, then thrown up to help the jump
      // in a jump the arms rise to keep the balance, and come forward to land
      if (air > 0.01) GOAL.lerp(TMP.set(s * (0.66 - 0.14 * Math.abs(rise) + 0.015 * Math.sin(t * 3.4 + i)), 1.42 + (rise > 0 ? 0.1 : 0.14) * rise, 0.12 + 0.24 * Math.abs(rise)), air * 0.92);
      // boots on the station: the arms float up from the sides
      if (stood > 0.01) GOAL.lerp(TMP.set(s * (0.52 + 0.03 * Math.sin(t * 0.7 + i * 2)), 1.1 + 0.05 * Math.sin(t * 0.55 + i * 1.7), 0.24 - swing * 0.16), stood * 0.8);
      // weightless: the arms rest half bent in front of the chest and never keep still, each in its own time
      if (float > 0.01) GOAL.lerp(TMP.set(s * (0.47 + 0.075 * Math.sin(t * 0.71 + i * 2.4)), 1.27 + 0.1 * Math.sin(t * 0.53 + i * 1.9 + 1), 0.36 + 0.085 * Math.sin(t * 0.62 + i * 2.9)), float);
      if (eyes > 0.01) GOAL.lerp(TMP.set(s * (0.235 + 0.025 * Math.sin(t * 0.8 + i * 2)), 1.375 + 0.03 * Math.sin(t * 0.63 + i * 1.6) + 0.05 * air * rise, 0.53 - swing * 0.07 + 0.02 * Math.sin(t * 0.5 + i)), eyes);
      const wave = i ? 0 : n.wave * (1 - n.salute), salute = i ? 0 : n.salute, flap = Math.sin(t * 6.4);
      if (wave > 0.01) GOAL.lerp(TMP.set(-0.6 + flap * 0.07, 1.9 - Math.abs(flap) * 0.015, 0.2 + eyes * 0.16), wave);
      if (salute > 0.01) GOAL.lerp(TMP.set(-0.4, 1.7, 0.25), salute);

      if (this.fresh) m.p.copy(GOAL);
      const calm = 1 - Math.max(wave, salute);
      m.v.addScaledVector(TMP.copy(GOAL).sub(m.p), 62 * h).addScaledVector(PULL, -(3.2 + loose * 4) * calm * h).multiplyScalar(Math.exp(-10.5 * h));
      m.p.addScaledVector(m.v, h);
      const at = AT.copy(m.p), held = g ? g.k * g.k * (3 - 2 * g.k) : 0;
      if (p.clear && held < 0.98) { this.body.localToWorld(at); p.clear(at); this.body.worldToLocal(at); }
      if (g && held > 0.001) {
        // the wrist stays behind the palm
        TMP.copy(g.at).addScaledVector(g.n, g.rail ? 0.045 : 0.04).addScaledVector(g.dir, -0.085); this.body.worldToLocal(TMP);
        at.lerp(TMP, held);
      }
      if (m.off.lengthSq() > 1e-8) { at.add(TMP.copy(m.off).applyQuaternion(BACK)); m.off.multiplyScalar(Math.exp(-5 * h)); }

      // shoulder and elbow: two bones to the wrist, the elbow points down, back and a little out
      SHOULDER.set(s * 0.36, 1.48, 0); TMP.copy(at).sub(SHOULDER);
      const far = clamp(TMP.length(), 0.2, ARM * 2 - 0.006), half = Math.acos(far / (ARM * 2));
      const W = TMP.normalize(), P = POLE.set(s * (0.42 + salute * 1.6 + wave * 0.5), -0.75, -0.55 + salute * 0.5);
      P.addScaledVector(W, -P.dot(W)).normalize();
      MA.makeBasis(X.crossVectors(W, P), W, P);
      MB.makeBasis(TMP2.set(1, 0, 0), Y.set(0, -Math.cos(half), Math.sin(half)), Z.set(0, -Math.sin(half), -Math.cos(half))).transpose();
      a.root.quaternion.setFromRotationMatrix(MA.multiply(MB));
      a.mid.rotation.set(-2 * half, 0, 0);

      // the wrist: loose, or turned the way the palm must face
      QA.setFromEuler(E.set(-0.12 + 0.1 * Math.sin(t * 0.9 + i * 2) * loose + swing * 0.12, 0, -s * (0.1 + 0.08 * Math.sin(t * 0.66 + i) * loose)));
      const turned = Math.max(held, wave, salute);
      if (turned > 0.01) {
        if (g && held >= Math.max(wave, salute)) { TMP.copy(g.dir).applyQuaternion(BACK); Y.copy(g.n).negate().applyQuaternion(BACK); }
        else if (salute > wave) { TMP.set(0.62, 0.78, 0).normalize(); Y.set(0, 0, 1); }
        else { TMP.set(flap * 0.34, 1, 0.05).normalize(); Y.set(0, 0, 1); }
        // fingers along TMP, palm towards Y
        Y.addScaledVector(TMP, -Y.dot(TMP)).normalize();
        X.copy(Y).multiplyScalar(-s); TMP.negate(); MA.makeBasis(X, TMP, Z.crossVectors(X, TMP));
        QB.copy(a.root.quaternion).multiply(a.mid.quaternion).invert().multiply(QC.setFromRotationMatrix(MA));
        QA.slerp(QB, turned);
      }
      a.end.quaternion.copy(QA);

      // the fingers: half closed at rest, open to feel a wall or wave, tight round a bar
      const near = g && g.k > 0.02, curl = near ? (g.rail ? (g.k > 0.55 ? 1.22 : 0.12) : 0.1) : salute > 0.4 ? 0.02 : wave > 0.4 ? 0.1 : 0.46 + 0.12 * Math.sin(t * 0.6 + i * 2) + 0.12 * walk - 0.2 * air;
      m.curl = damp(m.curl, curl, 10, dt); m.spread = damp(m.spread, near && !g.rail ? 1 : wave > 0.4 ? 0.8 : salute > 0.4 ? 0 : 0.35, 8, dt);
      m.fingers.forEach((f, k) => {
        const c = m.curl * (1 + (k - 1.5) * 0.07) + 0.06 * Math.sin(t * 0.9 + k * 0.8 + i * 3) * (near ? 0 : 1);
        f[0].rotation.set((k - 1.5) * 0.1 * m.spread, 0, -s * c * 0.85); f[1].rotation.z = -s * c * 1.05; f[2].rotation.z = -s * c * 0.7;
      });
      m.thumb[0].rotation.set(-0.75 + m.curl * 0.3 - m.spread * 0.15, 0, -s * m.curl * 0.7); m.thumb[1].rotation.z = -s * m.curl * 0.5;
    });
    this.fresh = false;
  }
}

// kept between frames, so that no memory is asked for while playing
const INV = new THREE.Matrix4(), TURN = new THREE.Quaternion(), BACK = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion(), E = new THREE.Euler();
const PULL = new THREE.Vector3(), GOAL = new THREE.Vector3(), AT = new THREE.Vector3(), TMP = new THREE.Vector3(), TMP2 = new THREE.Vector3(), SHOULDER = new THREE.Vector3();
const POLE = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), MA = new THREE.Matrix4(), MB = new THREE.Matrix4();
