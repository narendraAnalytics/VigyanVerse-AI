// The AI Detective, job 5 of the night when the leopard was real: what the message does in the town. Sent too sure ("it has left: we
// checked it", "100% safe"), it brings people out into the dark: small lanterns come out of the streets and walk towards the school,
// and in the dark beside it two eyes shine. Sent right, a forest rises behind the last roofs, and the leopard of light walks into it.
// Only lights and trees: no people are drawn.
import * as THREE from 'three';
import type { Leopard } from './leopard';
import { SCHOOL, lights, u, type Town } from './town';

const { clamp, damp } = THREE.MathUtils;
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** The ways to the school: along the main street, or through the lanes on its right, then to the open ground before it. */
const LANES = [[[-1.2, 3], [-0.9, -4.9], [6.6, -5.3], [7.2, -7.7]], [[1.3, -29], [1.0, -13], [1.4, -5.6], [5.9, -7.9]], [[17.6, 2], [16.2, -4.9], [10.2, -5.2], [8.8, -7.8]]];
/** The two eyes, in the corner of the school yard. */
const EYES = [[12.35, -10.2], [12.8, -10.15]];
/** The trees stand in two rows, and the leopard walks in between them. */
const FRONT = -57, BEHIND = -70;

/** A line of dark trees, painted once: thin leaves let some moonlight through. */
function treeLine(seed: number, tall: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256; const g = c.getContext('2d')!;
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let x = -20; x < 2070; x += 30 + r() * 52) {
    const h = tall * (0.5 + 0.5 * r() ** 0.8), w = h * (0.20 + r() * 0.13), lean = (r() - 0.5) * 14;
    g.strokeStyle = '#07131a'; g.lineWidth = 4 + h * 0.035; g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x, 256 - h * 0.4, x + lean, 256 - h * 0.72); g.stroke();
    for (let i = 0; i < 46; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()), px = x + lean + Math.cos(a) * d * w, py = 256 - h * 0.72 + Math.sin(a) * d * h * 0.25, up = clamp((256 - h * 0.66 - py) / (h * 0.30) + (Math.cos(a) * d) * -0.25, 0, 1) ** 1.3;
      g.fillStyle = `rgb(${Math.round(6 + 34 * up)},${Math.round(22 + 84 * up)},${Math.round(30 + 70 * up)})`; g.beginPath(); g.ellipse(px, py, 7 + r() * 11, 5 + r() * 7, r() * 3, 0, 7); g.fill();
    }
  }
  const low = g.createLinearGradient(0, 256, 0, 190); low.addColorStop(0, 'rgba(5,16,22,1)'); low.addColorStop(1, 'rgba(5,16,22,0)'); g.fillStyle = low; g.fillRect(0, 190, 2048, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Outside {
  /** a wrong message: people come out */
  out = false;
  private readonly walkers: { way: THREE.CatmullRomCurve3; start: number; pace: number; side: number; k: number }[] = [];
  private readonly lamps: THREE.Points;
  private readonly rows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
  private bright = 0;
  private eyes = 0;
  private t = 0;

  constructor(scene: THREE.Scene, town: Town) {
    const dark = () => new THREE.Color(0, 0, 0);
    LANES.forEach((lane, n) => { for (let i = 0; i < 9; i++) this.walkers.push({ way: new THREE.CatmullRomCurve3(lane.map(([x, z]) => new THREE.Vector3(x + (i % 3 - 1) * 0.34, 0.55, z)), false, 'catmullrom', 0.2), start: i * 0.2 + n * 0.12, pace: 0.27 + ((i * 7) % 5) * 0.018, side: ((i * 5) % 9) / 9 - 0.5, k: 0 }); });
    // each lantern = a flame, its light round it, and the light on the wet street
    this.lamps = lights([...this.walkers.flatMap(() => [0.55, 2.1, 3.4].map((size) => ({ x: 0, y: -9, z: 0, size, c: dark() }))), ...EYES.flatMap(([x, z]) => [0.36, 1.1].map((size) => ({ x, y: 0.62, z, size, c: dark() })))], town.glow);
    this.lamps.visible = false; scene.add(this.lamps);
    this.rows = [[BEHIND, 235, 11, 150, 22], [FRONT, 200, 29, 132, 14.5]].map(([z, tall, seed, w, h]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ map: treeLine(seed, tall), transparent: true, opacity: 0, alphaTest: 0.01, color: z === BEHIND ? new THREE.Color(0.42, 0.62, 0.8) : new THREE.Color(1.0, 1.05, 0.95) }));
      m.position.set(z === BEHIND ? 9 : -4, 0, z); m.visible = false; scene.add(m); return m;
    });
  }

  update(dt: number, time: number): void {
    this.t = this.out ? this.t + dt : 0; this.bright = damp(this.bright, this.out ? 1 : 0, this.out ? 3 : 2.2, dt); this.eyes = damp(this.eyes, this.out && this.t > 2.2 ? 1 : 0, 3, dt);
    this.lamps.visible = this.bright > 0.01;
    if (this.lamps.visible) {
      const at = this.lamps.geometry.attributes.position as THREE.BufferAttribute, col = this.lamps.geometry.attributes.aColor as THREE.BufferAttribute;
      this.walkers.forEach((w, i) => {
        w.k = this.out ? clamp((this.t - w.start) * w.pace, 0, 0.8 + 0.2 * (0.5 + w.side)) : Math.max(0, w.k - dt * 0.3);
        const p = w.way.getPoint(w.k), g = this.bright * clamp((this.t - w.start) * 2, this.out ? 0 : 1, 1) * (0.88 + 0.12 * Math.sin(time * 7 + i * 2)), x = p.x + w.side * 1.1 * w.k, bob = 0.05 * Math.abs(Math.sin(time * 4.2 + i));
        [[3.8, 2.0, 0.7, p.y + bob], [0.52, 0.21, 0.05, p.y + bob], [0.24, 0.09, 0.02, 0.06]].forEach(([r, gr, b, y], j) => { at.setXYZ(i * 3 + j, x, y, p.z); col.setXYZ(i * 3 + j, r * g, gr * g, b * g); });
      });
      const o = this.walkers.length * 3, shut = Math.sin(time * 1.3) > 0.985 ? 0 : 1, k = this.eyes * shut;
      for (let i = 0; i < 4; i++) { if (i % 2) col.setXYZ(o + i, 0.5 * k, 0.42 * k, 0.06 * k); else col.setXYZ(o + i, 3.4 * k, 3.0 * k, 0.6 * k); }
      at.needsUpdate = col.needsUpdate = true;
    }
    const k = smooth(u.uEase.value * 1.5);
    for (const m of this.rows) { m.visible = k > 0.01; m.material.opacity = k; m.material.alphaTest = Math.max(0.01, 0.45 * k); }
  }

  /** The end: seconds since the message went out. It walks away over the last roofs and in between the trees. */
  static walk(end: number, time: number, points: THREE.Points, k: Leopard['u']): number {
    const t = clamp((end - 0.8) / 10.6, 0, 1), x = -19 + 31 * t, z = -44 - 19 * smooth((t - 0.12) * 1.2);
    k.uStep.value = time * 0.42; k.uGone.value = smooth((end - 10.2) / 2.0); k.uSize.value = 0.040;
    points.scale.setScalar(4.5); points.position.set(x, 5.6, z); points.rotation.y = 0.30 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    return 0.95 * smooth((end - 0.8) / 1.4) * (1 - smooth((end - 10.8) / 1.6));
  }
}
/** What the eye sees when people come out: the school and the ways to it. */
export const DOORS = { x: SCHOOL.x + 0.9, z: SCHOOL.z + 8.4, half: 12.2 };
