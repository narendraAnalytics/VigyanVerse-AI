// The small 3D pictures of Bindu Ma'am's Moon lesson. One floats at the left of the view while she speaks about it, so it is
// seen whether the student walks, jumps, drives or stands. Each picture depends only on the second of her voice.
import * as THREE from 'three';
import { join } from './buggy';
import { add, ball, box, canvasTexture, capsule, cells, clamp, cyl, foil, group, noise, ring, smooth, std, tiranga } from './kit';

type Show = { root: THREE.Group; at: (t: number) => void };
const span = (t: number, from: number, len: number) => smooth((t - from) / len);
const FALL = 0.81; // half of the Moon's pull: the hammer and the feather fall as slowly as they really would

export class Exhibit {
  private readonly root = new THREE.Group();
  private readonly shows: (Show | null)[];
  private size = 0;
  private now = -1;
  private readonly v = new THREE.Vector3();
  private readonly soil: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    const grey = canvasTexture(256, 128, (g, w, h) => {
      const d = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 118 + noise(x / 9, y / 9) * 62 + noise(x / 2.5, y / 2.5) * 26, i = (y * w + x) * 4; d.data[i] = v; d.data[i + 1] = v * 0.98; d.data[i + 2] = v * 0.95; d.data[i + 3] = 255; }
      g.putImageData(d, 0, 0);
    });
    this.soil = std('#ffffff', 0.95, 0, { map: grey });
    const back = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, map: canvasTexture(128, 128, (g) => { const k = g.createRadialGradient(64, 64, 8, 64, 64, 64); k.addColorStop(0, 'rgba(16,28,62,0.88)'); k.addColorStop(0.62, 'rgba(12,20,46,0.66)'); k.addColorStop(1, 'rgba(8,14,34,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128); }) }));
    back.scale.setScalar(3.1); back.position.z = -0.9; back.renderOrder = -1; this.root.add(back);
    this.shows = [null, null, this.crater(), this.drop(), this.first(), this.second(), this.third(false), this.third(true)];
    this.shows.forEach((s) => { if (s) { s.root.visible = false; this.root.add(s.root); } });
    // lit a little from inside: the hard shadows of the Moon would hide half of a small model
    this.root.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.castShadow = o.receiveShadow = false; const m = o.material as THREE.MeshStandardMaterial; if (m.isMeshStandardMaterial && !m.emissiveMap && m.emissive.getHex() === 0) { m.emissive.copy(m.color).multiplyScalar(0.16); m.emissiveMap = m.map; } });
    this.root.visible = false; scene.add(this.root);
  }

  /** `part` -1 = nothing to show. `t` = the second of her voice. */
  update(dt: number, camera: THREE.PerspectiveCamera, part: number, t: number): void {
    const show = part >= 0 ? this.shows[part] : null;
    this.size = clamp(this.size + (show && this.now === part ? dt : -dt) / 0.45, 0, 1);
    if (this.size <= 0 && this.now !== part) { this.shows.forEach((s, i) => { if (s) s.root.visible = i === part; }); this.now = part; }
    this.root.visible = this.size > 0;
    if (!this.root.visible) return;
    if (show && this.now === part) show.at(t);
    const far = 2.4, half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * far, wide = half * camera.aspect;
    this.v.set(-wide * (camera.aspect > 1 ? 0.62 : 0.45), half * 0.16, -far).applyQuaternion(camera.quaternion);
    this.root.position.copy(camera.position).add(this.v);
    this.root.quaternion.copy(camera.quaternion);
    this.root.scale.setScalar(half * 0.34 * smooth(this.size));
  }

  /** A round piece of the Moon's ground, seen a little from above. */
  private ground(g: THREE.Group, y = -0.62): THREE.Mesh { return add(g, cyl(1.05, 0.08, 48, 0.98), this.soil, { y }); }
  private tilt(): THREE.Group { const g = new THREE.Group(); g.rotation.x = 0.3; return g; }

  private crater(): Show {
    const root = this.tilt(), geo = new THREE.RingGeometry(0.001, 1.05, 56, 26).rotateX(-Math.PI / 2), pos = geo.attributes.position as THREE.BufferAttribute;
    const land = add(root, geo, this.soil.clone(), { y: -0.4 }), rock = add(root, new THREE.IcosahedronGeometry(0.11, 1), std('#6f675d', 0.9));
    const flash = add(root, ball(0.2, 16), new THREE.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, depthWrite: false }), { y: -0.36 });
    const bits = Array.from({ length: 26 }, (_, i) => ({ m: add(root, ball(0.022 + (i % 3) * 0.008, 6), this.soil), a: i * 2.4, v: 0.5 + (i % 5) * 0.13, up: 1 + (i % 4) * 0.22 }));
    let was = -1;
    return { root, at: (t) => {
      root.rotation.y = t * 0.12;
      const fall = clamp((t - 3.1) / 0.8, 0, 1), k = span(t, 3.9, 0.5), s = t - 3.9;
      rock.visible = t > 3.1 && t < 3.9; rock.position.set(0.9 * (1 - fall), -0.38 + 1.5 * (1 - fall), 0);
      flash.visible = s > 0 && s < 0.45; flash.scale.setScalar(0.4 + s * 5); (flash.material as THREE.MeshBasicMaterial).opacity = clamp(1 - s / 0.45, 0, 1);
      for (const b of bits) { const y = b.up * s - FALL * s * s; b.m.visible = s > 0 && y > 0; b.m.position.set(Math.cos(b.a) * b.v * s, -0.38 + y, Math.sin(b.a) * b.v * s); }
      if (k === was) return;
      was = k;
      for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getZ(i)), bowl = r < 0.5 ? -0.3 * (1 - (r / 0.5) ** 2) : 0, rim = 0.1 * Math.exp(-(((r - 0.54) / 0.1) ** 2)); pos.setY(i, k * (bowl + rim) + noise(pos.getX(i) * 7 + 40, pos.getZ(i) * 7 + 40) * 0.025); }
      pos.needsUpdate = true; geo.computeVertexNormals(); land.geometry = geo;
    } };
  }

  private drop(): Show {
    const root = this.tilt(); this.ground(root);
    const metal = std('#aeb5c0', 0.35, 0.85), wood = std('#b98a4e', 0.7), white = std('#f4f1e8', 0.8, 0, { side: THREE.DoubleSide });
    const hammer = group(root, -0.36), feather = group(root, 0.36);
    add(hammer, cyl(0.035, 0.52, 14), wood, { rz: Math.PI / 2 }); add(hammer, box(0.12, 0.3, 0.12, 0.02), metal, { x: -0.27 });
    const vane = new THREE.SphereGeometry(0.1, 20, 12).scale(2.7, 0.07, 0.75);
    add(feather, vane, white); add(feather, capsule(0.008, 0.62), std('#cfc6b0', 0.7), { x: 0.04, rz: Math.PI / 2 }); feather.rotation.set(0.95, 0.25, 0);
    const TOP = 0.62, LOW = -0.5;
    return { root, at: (t) => {
      const from = t >= 15.1 ? 15.1 : 12.3, s = t - from, y = s < 0 ? TOP : Math.max(LOW, TOP - FALL * s * s);
      hammer.position.y = y; feather.position.y = y; 
     
    } };
  }

  /** A spacecraft like the Chandrayaan orbiters: a gold box, one wing of solar cells, a white dish. */
  private craft(parent: THREE.Group, wing: number): THREE.Group {
    const g = group(parent), white = std('#eceae4', 0.5, 0.1), metal = std('#a9b0bb', 0.35, 0.8);
    add(g, box(0.4, 0.42, 0.4, 0.02), foil()); add(g, box(0.41, 0.04, 0.41, 0.01), white, { y: 0.2 });
    add(g, cyl(0.014, 0.16, 8), metal, { x: 0.27, rz: Math.PI / 2 });
    for (let i = 0; i < wing; i++) { add(g, box(0.32, 0.42, 0.016, 0.004), cells(), { x: 0.52 + i * 0.345 }); add(g, box(0.02, 0.4, 0.02, 0.004), metal, { x: 0.35 + i * 0.345 }); }
    add(g, new THREE.SphereGeometry(0.2, 24, 8, 0, Math.PI * 2, 0, 0.85), std('#f3f1ea', 0.5, 0.1, { side: THREE.DoubleSide }), { x: -0.27, y: -0.02, rz: -Math.PI / 2 }); add(g, cyl(0.01, 0.2, 8), metal, { x: -0.34, y: -0.02, rz: Math.PI / 2 });
    const flag = std('#ffffff', 0.7, 0, { map: tiranga() }); add(g, new THREE.PlaneGeometry(0.2, 0.133), flag, { y: 0.02, z: 0.203 });
    join(g, []);
    return g;
  }

  private first(): Show {
    const root = new THREE.Group(), globe = add(root, ball(0.66, 40), this.soil, { x: 0.2, y: -0.22, z: -0.5 }), craft = this.craft(root, 2);
    craft.position.set(-0.3, 0.5, 0.3); craft.scale.setScalar(0.85);
    const blue = std('#5ec8ff', 0.3, 0, { emissive: '#2fa8f0', emissiveIntensity: 1.4 });
    const drops = Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, u = 0.35 + (i % 6) * 0.1, q = Math.sqrt(1 - u * u); return add(globe, ball(0.026, 10), blue, { x: Math.cos(a) * q * 0.665, y: u * 0.665, z: Math.sin(a) * q * 0.665 }); });
    return { root, at: (t) => { globe.rotation.y = t * 0.1; craft.rotation.set(0.25, -0.35 + Math.sin(t * 0.4) * 0.5, 0.06); craft.position.y = 0.5 + Math.sin(t * 0.9) * 0.03; drops.forEach((d, i) => d.scale.setScalar(0.001 + span(t, 12.4 + i * 0.1, 0.5))); } };
  }

  private second(): Show {
    const root = new THREE.Group(), globe = add(root, ball(0.55, 40), this.soil), craft = this.craft(root, 2), path = add(root, ring(0.98, 0.006), new THREE.MeshBasicMaterial({ color: '#ffc94a', transparent: true, opacity: 0.55 }), { rx: Math.PI / 2 - 0.32 });
    craft.scale.setScalar(0.5);
    return { root, at: (t) => { const a = t * 0.75 + 0.9; globe.rotation.y = t * 0.08; craft.position.set(Math.cos(a) * 0.98, Math.sin(a) * 0.98 * -0.31, Math.sin(a) * 0.98 * 0.95); craft.rotation.set(0.2, -a, 0); } };
  }

  private third(probe: boolean): Show {
    const root = this.tilt(); this.ground(root);
    const turn = group(root, 0, -0.58, 0), ship = group(turn), gold = foil(), metal = std('#b9bfc9', 0.35, 0.8), dark = std('#262b35', 0.6, 0.3), white = std('#eceae4', 0.5, 0.1);
    add(ship, box(0.62, 0.42, 0.62, 0.03), gold, { y: 0.52 }); add(ship, box(0.64, 0.03, 0.64, 0.01), white, { y: 0.74 });
    for (const s of [-1, 1]) add(ship, box(0.54, 0.36, 0.014, 0.004), cells(), { y: 0.53, z: s * 0.32 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) { add(ship, capsule(0.022, 0.5), metal, { x: x * 0.38, y: 0.26, z: z * 0.38, rx: -z * 0.42, rz: x * 0.42 }); add(ship, cyl(0.085, 0.025, 18), metal, { x: x * 0.49, y: 0.02, z: z * 0.49 }); }
    for (const x of [-0.17, 0.17]) add(ship, new THREE.CylinderGeometry(0.03, 0.08, 0.12, 14), dark, { x, y: 0.26 });
    add(ship, cyl(0.008, 0.3, 8), metal, { x: 0.2, y: 0.9, z: 0.2 }); add(ship, box(0.1, 0.08, 0.08, 0.01), white, { x: -0.18, y: 0.8, z: -0.12 });
    const flag = std('#ffffff', 0.7, 0, { map: tiranga(), side: THREE.DoubleSide }); add(ship, new THREE.PlaneGeometry(0.3, 0.2), flag, { x: 0.36, y: 0.95, z: 0.2 });
    if (!probe) add(ship, box(0.62, 0.015, 0.3, 0.004), white, { x: 0.6, y: 0.18, rz: -0.52 });
    join(ship, []);
    if (probe) {
      const rod = group(turn, 0.62, 0, 0.1), hot = std('#ff7a3c', 0.4, 0, { emissive: '#ff5a1c', emissiveIntensity: 1.6 });
      add(rod, cyl(0.02, 0.5, 12), white, { y: 0.3 }); add(rod, new THREE.ConeGeometry(0.03, 0.1, 12), metal, { y: 0.01, rx: Math.PI }); add(turn, capsule(0.012, 0.36), metal, { x: 0.46, y: 0.56, z: 0.1, rz: Math.PI / 2 });
      const heat = add(rod, cyl(0.027, 0.44, 14), hot, { y: 0.3 }), glow = add(turn, ring(0.14, 0.012), hot, { x: 0.62, y: 0.045, z: 0.1, rx: Math.PI / 2 });
      return { root, at: (t) => { turn.rotation.y = -0.5 + Math.sin(t * 0.35) * 0.25; rod.position.y = 0.3 - 0.3 * span(t, 0.8, 1.8); const k = span(t, 4.6, 2.4); heat.scale.y = 0.02 + 0.98 * k; heat.position.y = 0.08 + 0.22 * k; glow.scale.setScalar(0.01 + k * (1 + Math.sin(t * 3) * 0.12)); } };
    }
    const rover = group(turn); add(rover, box(0.2, 0.07, 0.15, 0.01), gold, { y: 0.11 }); add(rover, box(0.012, 0.16, 0.15, 0.004), cells(), { x: -0.1, y: 0.2 });
    for (const x of [-0.09, 0, 0.09]) for (const z of [-0.1, 0.1]) add(rover, cyl(0.036, 0.03, 14), dark, { x, y: 0.036, z, rx: Math.PI / 2 });
    join(rover, []);
    return { root, at: (t) => {
      // it comes down gently, then the rover rolls down the ramp
      turn.rotation.y = -0.55 + Math.sin(t * 0.3) * 0.2; ship.position.y = 0.75 * (1 - span(t, 2.5, 4));
      const k = span(t, 9.1, 2.4), x = 0.36 + k * 0.52; rover.visible = t > 8.9; rover.position.set(x, Math.max(0, 0.33 - (x - 0.32) * 0.575), 0); rover.rotation.z = x < 0.86 ? -0.52 : 0;
    } };
  }
}
