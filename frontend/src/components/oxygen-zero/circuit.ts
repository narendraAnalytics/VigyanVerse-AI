// Oxygen Zero, job 2 "Switch on the splitter": what you see of the electric circuit, built from code: the 6 V battery with its lamp
// and switch, the two cables with their plugs, the three bottles and the bubbles on the rods.
import * as THREE from 'three';
import { nameTag } from '../cell-rescue/world';
import { canvas } from './world';

export const PLUS = '#e8482f', MINUS = '#2f7fe0';
const part = (into: THREE.Object3D) => (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; into.add(m); return m;
};

/* ------------------------------------------------------------------ the battery */

/** The lid of the battery, printed like a real one: 6 V, + on one side, - on the other. */
const lid = () => canvas(512, 256, (x) => {
  x.fillStyle = '#f2b13c'; x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#23262f'; x.fillRect(0, 0, 512, 34); x.fillRect(0, 222, 512, 34);
  x.fillStyle = PLUS; x.fillRect(0, 34, 104, 188); x.fillStyle = MINUS; x.fillRect(408, 34, 104, 188);
  x.fillStyle = '#fff'; x.fillRect(22, 118, 60, 18); x.fillRect(43, 97, 18, 60); x.fillRect(430, 118, 60, 18);
  x.fillStyle = '#23262f'; x.font = '700 104px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('6 V', 256, 134);
});

export interface Battery { group: THREE.Group; lever: THREE.Group; /** 0 dark, 1 glowing */ light: (k: number) => void }

export function makeBattery(glowMap: THREE.Texture): Battery {
  const group = new THREE.Group(), add = part(group);
  const body = new THREE.MeshStandardMaterial({ color: '#2b303c', roughness: 0.5, metalness: 0.35 }), steel = new THREE.MeshStandardMaterial({ color: '#a3abb6', roughness: 0.3, metalness: 0.85 });
  add(new THREE.BoxGeometry(2.5, 1.1, 1.45), body, 0, -0.1, 0);
  add(new THREE.BoxGeometry(2.62, 0.14, 1.57), steel, 0, -0.62, 0);
  const top = add(new THREE.PlaneGeometry(2.44, 1.39), new THREE.MeshStandardMaterial({ map: lid(), roughness: 0.55 }), 0, 0.456, 0); top.rotation.x = -Math.PI / 2; top.castShadow = false;
  for (const [s, c] of [[-1, PLUS], [1, MINUS]] as const) {
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 24), new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.35 }), s * 1.38, 0, 0).rotation.z = Math.PI / 2;
  }
  // the lamp stands at the back, in the circuit: it glows only when current flows
  add(new THREE.CylinderGeometry(0.24, 0.3, 0.3, 28), steel, 0, 0.6, -0.95); add(new THREE.BoxGeometry(0.7, 0.3, 0.6), body, 0, 0.3, -0.92);
  const glass = new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.06, transparent: true, opacity: 0.42, emissive: '#ffb84a', emissiveIntensity: 0, depthWrite: false });
  const bulb = add(new THREE.SphereGeometry(0.46, 32, 24), glass, 0, 1.12, -0.95); bulb.castShadow = false;
  const wire = new THREE.MeshBasicMaterial({ color: '#4a4138' }), coil = add(new THREE.TorusGeometry(0.13, 0.028, 8, 24), wire, 0, 1.1, -0.95); coil.castShadow = false;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#ffb347', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.set(0, 1.12, -0.95); halo.scale.setScalar(5.2); group.add(halo);
  const lever = new THREE.Group(), grip = part(lever); lever.position.set(0, 0.42, 0.78); group.add(lever);
  grip(new THREE.CylinderGeometry(0.055, 0.055, 0.6, 12), steel, 0, 0.3, 0); grip(new THREE.SphereGeometry(0.15, 20, 16), new THREE.MeshStandardMaterial({ color: '#f07a24', roughness: 0.4 }), 0, 0.62, 0);
  add(new THREE.BoxGeometry(0.5, 0.16, 0.24), steel, 0, 0.42, 0.78);
  lever.rotation.z = 0.7;
  const off = new THREE.Color('#4a4138'), on = new THREE.Color(3, 2.1, 0.9);
  return { group, lever, light: (k) => { glass.emissiveIntensity = k * 1.5; halo.material.opacity = k * 0.62; wire.color.lerpColors(off, on, k); } };
}

/* ------------------------------------------------------------------ cables */

/** The plug points to +z in its own space. */
export function makePlug(sign: '+' | '-'): THREE.Group {
  const g = new THREE.Group(), add = part(g), c = sign === '+' ? PLUS : MINUS;
  const coat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, emissive: c, emissiveIntensity: 0.35 }), steel = new THREE.MeshStandardMaterial({ color: '#d7dbe0', roughness: 0.25, metalness: 0.9 });
  add(new THREE.CylinderGeometry(0.27, 0.17, 0.72, 28), coat, 0, 0, -0.1).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.27, 0.06, 10, 28), coat, 0, 0, 0.24);
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 16), steel, 0, 0, 0.42).rotation.x = Math.PI / 2;
  const tag = nameTag(sign === '+' ? '+' : '\u2212', sign === '+' ? '#d2351c' : '#1f66c4', '#ffffff', 0.95); tag.position.set(0, 0.95, 0); g.add(tag);
  return g;
}

/** A cable that hangs loose between two points: one tube whose rings are moved, never built again. */
export class Cable {
  readonly mesh: THREE.Mesh;
  private static readonly LONG = 30;
  private static readonly ROUND = 8;
  private readonly p = Array.from({ length: Cable.LONG + 1 }, () => new THREE.Vector3());
  private readonly t = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly curve = new THREE.CubicBezierCurve3();

  private readonly thick: number;

  constructor(color: string, thick = 0.085) {
    this.thick = thick;
    const n = Cable.LONG + 1, r = Cable.ROUND + 1, geo = new THREE.BufferGeometry(), index: number[] = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * r * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * r * 3), 3));
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < r - 1; j++) { const a = i * r + j, b = a + r; index.push(a, b, a + 1, b, b + 1, a + 1); }
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: 0.28, side: THREE.DoubleSide }));
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }

  /** The point at `k` (0-1) along the cable. */
  at(k: number, out: THREE.Vector3): void { out.copy(this.p[Math.round(THREE.MathUtils.clamp(k, 0, 1) * Cable.LONG)]); }

  /** From `a` (leaving along `da`) to `b` (arriving from the direction `db`). */
  update(a: THREE.Vector3, da: THREE.Vector3, b: THREE.Vector3, db: THREE.Vector3, time: number): void {
    const pull = 0.7 + a.distanceTo(b) * 0.3, { curve, p, t, side, up } = this;
    curve.v0.copy(a); curve.v1.copy(a).addScaledVector(da, pull); curve.v2.copy(b).addScaledVector(db, pull); curve.v3.copy(b);
    for (let i = 0; i <= Cable.LONG; i++) {
      const k = i / Cable.LONG; curve.getPoint(k, p[i]);
      p[i].y += Math.sin(k * Math.PI) * (0.16 * Math.sin(time * 0.9 + k * 5) - 0.25);
    }
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute, nor = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0, v = 0; i <= Cable.LONG; i++) {
      t.copy(p[Math.min(Cable.LONG, i + 1)]).sub(p[Math.max(0, i - 1)]).normalize();
      side.set(-t.z, 0, t.x); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize(); up.crossVectors(side, t);
      for (let j = 0; j <= Cable.ROUND; j++, v++) {
        const q = (j / Cable.ROUND) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), x = side.x * c + up.x * s, y = side.y * c + up.y * s, z = side.z * c + up.z * s;
        pos.setXYZ(v, p[i].x + x * this.thick, p[i].y + y * this.thick, p[i].z + z * this.thick); nor.setXYZ(v, x, y, z);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ the bottles */

export function makeBottle(name: string, liquid: string, glowMap: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), add = part(g), v = (x: number, y: number) => new THREE.Vector2(x, y);
  const glass = add(new THREE.LatheGeometry([v(0, -0.72), v(0.46, -0.72), v(0.54, -0.62), v(0.54, 0.16), v(0.44, 0.38), v(0.2, 0.54), v(0.2, 0.78)], 36), new THREE.MeshStandardMaterial({ color: '#d8f2f6', roughness: 0.05, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0); glass.castShadow = false;
  add(new THREE.CylinderGeometry(0.47, 0.44, 0.78, 32), new THREE.MeshStandardMaterial({ color: liquid, roughness: 0.2, emissive: liquid, emissiveIntensity: 0.25 }), 0, -0.28, 0);
  add(new THREE.CylinderGeometry(0.25, 0.25, 0.22, 24), new THREE.MeshStandardMaterial({ color: '#3a3f4b', roughness: 0.6 }), 0, 0.86, 0);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#ffe2a6', transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending })); glow.scale.setScalar(3.8); g.add(glow);
  const tag = nameTag(name, '#fff6e0', '#43235a', 0.72); tag.position.y = 1.62; tag.name = 'tag'; g.add(tag);
  return g;
}

/* ------------------------------------------------------------------ bubbles on the rods */

/** Lives inside the turning drum. The rod joined to - makes hydrogen, two bubbles for every one of oxygen on the + rod. */
export class Bubbles {
  readonly mesh: THREE.InstancedMesh;
  private readonly list: { side: number; x: number; a: number; t: number; v: number }[] = [];
  private readonly m = new THREE.Matrix4();
  constructor(minusSide: number, low: boolean) {
    const n = low ? 36 : 84;
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, emissive: '#bfe9ff', emissiveIntensity: 0.55, transparent: true, opacity: 0.85 }), n);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) this.list.push({ side: i % 3 ? minusSide : -minusSide, x: 0.45 + Math.random() * 1.2, a: Math.random() * 7, t: Math.random(), v: 0.35 + Math.random() * 0.35 });
  }
  update(dt: number, k: number): void {
    this.list.forEach((b, i) => {
      b.t += dt * b.v; if (b.t > 1) { b.t = 0; b.x = 0.45 + Math.random() * 1.2; b.a = Math.random() * 7; }
      const r = 0.2 + b.t * 0.62, s = k * Math.min(1, b.t * 5) * (1 - Math.max(0, b.t - 0.8) * 5) * (0.6 + (i % 5) * 0.13);
      this.mesh.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(b.side * b.x, Math.cos(b.a) * r, Math.sin(b.a) * r));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
