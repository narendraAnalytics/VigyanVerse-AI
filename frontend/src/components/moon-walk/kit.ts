// Small building blocks for the Moon game: noise, painted textures, materials and meshes. Everything is made in code.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const clamp = THREE.MathUtils.clamp;
export const damp = THREE.MathUtils.damp;
export const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/** Value noise, 0 to 1. `wrap` makes it repeat, for textures that are tiled. */
export function noise(x: number, y: number, wrap = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  const at = (a: number, b: number) => (wrap ? hash(((a % wrap) + wrap) % wrap, ((b % wrap) + wrap) % wrap) : hash(a, b));
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u, low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
  return top + (low - top) * v;
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, colour = true, repeat = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 8;
  return t;
}

export const std = (color: THREE.ColorRepresentation, roughness = 0.7, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });

export interface Place { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; cast?: boolean }
export function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: Place = {}): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0); m.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  m.castShadow = p.cast ?? true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const box = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));
export const cyl = (r: number, h: number, seg = 24, r2 = r) => new THREE.CylinderGeometry(r, r2, h, seg);
export const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 16);
export const ball = (r: number, seg = 32) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
export const ring = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 8, 40);

/** A group with a given place, for joints and parts. */
export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
}

/** The soft crumpled gold wrap of spacecraft. */
export function foil(): THREE.MeshStandardMaterial {
  const bump = canvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = (noise(x / 16, y / 16, 16) * 0.7 + noise(x / 5, y / 5, 51) * 0.3) * 255, i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false, 2);
  return std('#b98d3a', 0.48, 0.9, { bumpMap: bump, bumpScale: 1.5 });
}

/** Solar cells: dark blue squares with thin silver lines. */
export function cells(): THREE.MeshStandardMaterial {
  const map = canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = '#8f9bb0'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 6; x++) {
      g.fillStyle = `hsl(222 62% ${15 + hash(x, y) * 7}%)`; g.fillRect(x * (w / 6) + 2, y * (h / 16) + 2, w / 6 - 3, h / 16 - 3);
    }
  });
  return std('#ffffff', 0.28, 0.6, { map });
}

/** The flag of India: three equal bands, 3 to 2, and the navy Ashoka Chakra with 24 spokes. */
export function tiranga(): THREE.CanvasTexture {
  return canvasTexture(384, 256, (g, w, h) => {
    ['#ff9933', '#ffffff', '#138808'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, (i * h) / 3, w, h / 3 + 1); });
    const x = w / 2, y = h / 2, r = h / 8;
    g.strokeStyle = g.fillStyle = '#000080';
    g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.8;
    for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); g.stroke(); }
    g.beginPath(); g.arc(x, y, r * 0.2, 0, Math.PI * 2); g.fill();
  });
}

/** What shiny things reflect: black sky, the sun, and the ground or the Earth below. */
export function environment(renderer: THREE.WebGLRenderer, below: THREE.ColorRepresentation, sun: THREE.Vector3): THREE.WebGLRenderTarget {
  const s = new THREE.Scene();
  s.background = new THREE.Color('#05070d');
  const low = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16, 0, Math.PI * 2, Math.PI * 0.53, Math.PI * 0.47), new THREE.MeshBasicMaterial({ color: below, side: THREE.BackSide }));
  const disc = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13, 11) }));
  disc.position.copy(sun).normalize().multiplyScalar(8);
  const blue = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.55, 1.3) }));
  blue.position.set(-3, 3, -7);
  s.add(low, disc, blue);
  const pm = new THREE.PMREMGenerator(renderer), out = pm.fromScene(s, 0.02);
  pm.dispose();
  [low, disc, blue].forEach((m) => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
  return out;
}

export function disposeAll(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    if (m instanceof THREE.InstancedMesh) m.dispose();
    for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
      const s = mat as THREE.MeshStandardMaterial;
      s.map?.dispose(); s.bumpMap?.dispose(); mat.dispose();
    }
  });
}
