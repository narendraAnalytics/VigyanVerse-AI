// The safety rope outside the station: 13 metres, long and loose (owner 2026-12-27: it floats in wide loops, no reel that winds it in).
// It is clipped beside the hatch and on the right hip. Its loops keep away from the suit: never through it and not round it.
import * as THREE from 'three';
import type { Bone } from './astronaut';
import { add, canvasTexture, cyl, group, ring, std } from './kit';
import type { Solid, Solids } from './solids';

/** the length of the rope, in metres */
export const ROPE = 13;
const SEG = 48, FINE = 3, RINGS = SEG * FINE + 1, ROUND = 8, THICK = 0.0145;
/** how far the middle of the rope stays from a surface */
const OFF = THICK + 0.012;
/** The pieces are short near the suit, where the rope must bend round arms and legs, and longer far away. */
const SHARE = (() => {
  const w = Array.from({ length: SEG }, (_, i) => 1 + 5 * THREE.MathUtils.smoothstep(SEG - 1 - i, 6, SEG * 0.7)), sum = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / sum);
})();
const UP = new THREE.Vector3(0, 1, 0);

/** Three strands turned round each other, with a dark thread in one of them. */
function twist(): THREE.CanvasTexture {
  const t = canvasTexture(64, 64, (g, w, h) => {
    const img = g.createImageData(w, h), strand = [[232, 176, 62], [240, 192, 88], [226, 166, 50]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (((x / w) * 3 + y / h) % 3), n = Math.floor(k), f = k - n, i = (y * w + x) * 4;
      const fibre = 0.94 + 0.06 * Math.sin((f * 5 + (y / h) * 2) * Math.PI * 2), light = (0.34 + 0.72 * Math.sin(f * Math.PI) ** 0.7) * fibre, thread = n === 2 && f > 0.4 && f < 0.6;
      const c = thread ? [70, 58, 60] : strand[n];
      for (let j = 0; j < 3; j++) img.data[i + j] = Math.min(255, c[j] * light);
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Rope {
  readonly mesh: THREE.Mesh;
  private readonly pts: THREE.Vector3[] = [];
  private readonly old: THREE.Vector3[] = [];
  private readonly free: { /** what this piece may touch in this picture */ walls: Solid[]; suit: boolean }[] = [];
  private readonly hook: THREE.Group;
  private readonly v = Array.from({ length: 7 }, () => new THREE.Vector3());

  constructor(scene: THREE.Scene, private readonly from: THREE.Vector3, to: THREE.Vector3) {
    let k = 0;
    for (let i = 0; i <= SEG; i++) {
      // wide loops on his right side, over the edge of the porch
      const w = Math.sin(k * Math.PI), p = from.clone().lerp(to, k).add(new THREE.Vector3(w * (0.95 + Math.cos(k * 15) * 0.55), Math.sin(k * 15) * 0.5 * w, w * 0.35));
      this.pts.push(p); this.old.push(p.clone()); this.free.push({ walls: [], suit: true }); k += SHARE[i] ?? 0;
    }
    const g = new THREE.BufferGeometry(), n = RINGS * (ROUND + 1), index: number[] = [];
    for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < ROUND; j++) { const a = i * (ROUND + 1) + j, b = a + ROUND + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setIndex(index); g.userData.round = ROUND + 1;
    this.mesh = new THREE.Mesh(g, std('#ffffff', 0.86, 0, { map: twist() }));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // the reel: a drum full of rope between two plates, a bracket on the wall, and the eye that holds the rope
    const steel = std('#c3c8d1', 0.32, 0.85), dark = std('#343a46', 0.5, 0.5), reel = group(scene, from.x, from.y, from.z - 0.15);
    const wound = twist(); wound.repeat.set(14, 5); wound.rotation = Math.PI / 2;
    add(reel, cyl(0.08, 0.12, 28), std('#ffffff', 0.86, 0, { map: wound }), { rz: Math.PI / 2 });
    for (const s of [-1, 1]) {
      add(reel, cyl(0.112, 0.014, 32), steel, { x: s * 0.068, rz: Math.PI / 2 });
      add(reel, cyl(0.03, 0.03, 16), dark, { x: s * 0.088, rz: Math.PI / 2 });
      add(reel, new THREE.BoxGeometry(0.014, 0.07, 0.17), steel, { x: s * 0.09, z: -0.07 });
    }
    add(reel, new THREE.BoxGeometry(0.24, 0.17, 0.03), dark, { z: -0.115 });
    for (const x of [-0.045, 0.045]) add(reel, cyl(0.009, 0.13, 8), steel, { x, z: 0.09, rx: Math.PI / 2 });
    add(reel, ring(0.036, 0.012), steel, { z: 0.15 });

    // the hook at the suit: a long steel ring with a gate, and the sleeve that holds the end of the rope
    this.hook = group(scene);
    const loop = new THREE.CatmullRomCurve3([[0, 0.006], [0.021, 0.024], [0.017, 0.07], [0, 0.084], [-0.017, 0.07], [-0.021, 0.024]].map(([x, y]) => new THREE.Vector3(x, y, 0)), true);
    add(this.hook, new THREE.TubeGeometry(loop, 40, 0.0065, 8, true), steel);
    add(this.hook, cyl(0.009, 0.034, 10), dark, { x: 0.02, y: 0.046 });
    add(this.hook, cyl(0.0185, 0.05, 14, 0.021), dark, { y: 0.106 });
    this.draw();
  }

  /** One picture: `to` = the hook at the suit, `bones` = where the parts of the suit are now. */
  update(dt: number, to: THREE.Vector3, middle: THREE.Vector3, up: THREE.Vector3, bones: readonly Bone[], solids: Solids): void {
    const { pts, old, free, v } = this, h = Math.min(dt, 0.033), keep = Math.exp(-0.45 * h);
    for (let i = 1; i < SEG; i++) {
      const p = pts[i], x = p.x, y = p.y, z = p.z;
      p.x += (x - old[i].x) * keep; p.y += (y - old[i].y) * keep; p.z += (z - old[i].z) * keep; old[i].set(x, y, z);
    }
    pts[0].copy(this.from); pts[SEG].copy(to);
    // a rope is a little stiff: only a hard fold opens again, so the loops stay as wide as they are
    for (let i = 1; i < SEG; i++) {
      const a = v[0].copy(pts[i]).sub(pts[i - 1]).normalize(), b = v[1].copy(pts[i + 1]).sub(pts[i]).normalize();
      if (a.dot(b) < -0.1) pts[i].lerp(v[2].copy(pts[i - 1]).add(pts[i + 1]).multiplyScalar(0.5), 0.2);
    }
    // the loops float away from the suit; only the last part, at the hip, comes near
    let left = 0, turn = 0;
    const old1 = v[5].set(0, 0, 0);
    for (let i = SEG - 1; i > 0; i--) {
      left += pts[i].distanceTo(pts[i + 1]);
      const d = v[0].copy(pts[i]).sub(middle), y = THREE.MathUtils.clamp(d.dot(up), -0.8, 0.8), far = d.addScaledVector(up, -y).length(), min = Math.min(0.85, 0.2 + left * 0.8);
      if (far < min && far > 1e-3) pts[i].addScaledVector(d, ((min - far) / far) * Math.min(1, h * 2.5));
      // he has turned round and the rope went with him: more than half a turn slides down and off over the boots
      if (far > 1.05 || Math.abs(y) > 0.79) { old1.set(0, 0, 0); continue; }
      if (old1.lengthSq() > 0) turn += Math.atan2(v[1].crossVectors(old1, d).dot(up), old1.dot(d));
      old1.copy(d);
      if (Math.abs(turn) > 2.6 && left > 0.25) pts[i].addScaledVector(up, -h * 2.2);
    }
    for (let i = 0; i <= SEG; i++) { solids.beside(pts[i], 0.12 + ROPE * (SHARE[i] ?? 0), free[i].walls); free[i].suit = pts[i].distanceToSquared(middle) > 1.7; }
    for (let k = 0; k < 15; k++) {
      for (let j = 0; j < SEG; j++) {
        const i = k % 2 ? SEG - 1 - j : j, a = pts[i], b = pts[i + 1], d = v[0].copy(b).sub(a), len = d.length() || 1e-5, rest = ROPE * SHARE[i];
        if (len <= rest) continue; // a rope pulls, it never pushes
        d.multiplyScalar((len - rest) / len * (i === 0 || i === SEG - 1 ? 1 : 0.5));
        if (i > 0) a.add(d);
        if (i < SEG - 1) b.sub(d);
      }
      if (k % 3 === 2) this.clear(bones, solids);
    }
    this.draw();
  }

  /** The points and the places between them move out of the station and out of the suit. */
  private clear(bones: readonly Bone[], solids: Solids): void {
    const { pts, free, v } = this, p = v[1], was = v[2];
    for (let i = 0; i < SEG; i++) for (let half = i ? 0 : 1; half < (SHARE[i] * ROPE > 0.14 ? 4 : 2); half++) {
      if (half && i === SEG - 1) break;
      const t = half === 1 ? 0.5 : half === 2 ? 0.25 : 0.75; // long pieces are felt at three places, so that they do not cut an edge
      const a = pts[i], b = pts[i + 1], walls = free[i].walls, suit = !free[i].suit || (half > 0 && !free[i + 1].suit);
      if (!walls.length && !suit) continue;
      if (half) p.copy(a).lerp(b, t); else p.copy(a);
      was.copy(p);
      if (suit) for (const q of bones) {
        const w = v[3].copy(q.b).sub(q.a), k = THREE.MathUtils.clamp(v[4].copy(p).sub(q.a).dot(w) / (w.lengthSq() || 1), 0, 1), d = v[4].copy(p).sub(q.a).addScaledVector(w, -k), far = d.length();
        if (far < q.r + OFF && far > 1e-4) p.addScaledVector(d, (q.r + OFF - far) / far);
      }
      if (walls.length) solids.pushOut(walls, p, OFF);
      p.sub(was);
      if (p.lengthSq() < 1e-12) continue;
      if (i) a.add(p); if (half) b.add(p); // the end at the hatch stays where it is
    }
  }

  private draw(): void {
    const { pts, v } = this, g = this.mesh.geometry, P = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal as THREE.BufferAttribute, U = g.attributes.uv as THREE.BufferAttribute;
    // from the suit to the station
    const at = v[0], next = v[1], tangent = v[2], side = v[3].set(0, 0, 0), other = v[4], n = v[5];
    const curve = (r: number, o: THREE.Vector3) => {
      const i = Math.min(SEG - 1, Math.floor(r / FINE)), t = r / FINE - i, t2 = t * t, t3 = t2 * t, get = (k: number) => pts[SEG - Math.max(0, Math.min(SEG, k))];
      return o.set(0, 0, 0).addScaledVector(get(i - 1), (-t3 + 2 * t2 - t) / 2).addScaledVector(get(i), (3 * t3 - 5 * t2 + 2) / 2).addScaledVector(get(i + 1), (-3 * t3 + 4 * t2 + t) / 2).addScaledVector(get(i + 2), (t3 - t2) / 2);
    };
    let run = 0;
    curve(0, at);
    for (let r = 0; r < RINGS; r++) {
      if (r < RINGS - 1) { curve(r + 1, next); n.copy(next).sub(at); if (n.lengthSq() > 1e-10) tangent.copy(n).normalize(); }
      if (side.lengthSq() < 0.5) side.set(Math.abs(tangent.x) > 0.8 ? 0 : 1, Math.abs(tangent.x) > 0.8 ? 1 : 0, 0);
      side.addScaledVector(tangent, -side.dot(tangent)).normalize(); other.crossVectors(tangent, side);
      for (let j = 0; j <= ROUND; j++) {
        const a = (j / ROUND) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), i = r * (ROUND + 1) + j, x = side.x * c + other.x * s, y = side.y * c + other.y * s, z = side.z * c + other.z * s;
        P.setXYZ(i, at.x + x * THICK, at.y + y * THICK, at.z + z * THICK); N.setXYZ(i, x, y, z); U.setXY(i, j / ROUND, run / 0.05);
      }
      if (r < RINGS - 1) { run += at.distanceTo(next); at.copy(next); }
    }
    P.needsUpdate = N.needsUpdate = U.needsUpdate = true;
    // the hook looks along the rope
    let k = SEG - 1; while (k > 0 && pts[k].distanceTo(pts[SEG]) < 0.1) k -= 1;
    this.hook.position.copy(pts[SEG]); this.hook.quaternion.setFromUnitVectors(UP, n.copy(pts[k]).sub(pts[SEG]).normalize());
  }
}
