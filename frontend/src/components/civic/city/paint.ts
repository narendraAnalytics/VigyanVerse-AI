// Clean City Mission: the paint box. Everything in the lane is made in code. `Build` collects many small painted pieces and joins
// them into ONE mesh (the colours live in the corners), so that a whole street costs the computer a single drawing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, noise, rng } from '../../moon-walk/kit';

export { canvasTexture, noise, rng };
export const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp;
export const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** 0 to 1 with a little jump past the end: things that pop into place. */
export const spring = (t: number) => { const k = clamp(t, 0, 1) - 1; return 1 + 2.4 * k * k * k + 1.4 * k * k; };
export const u = { uTime: { value: 0 }, uWind: { value: 1 }, uNight: { value: 0 }, uWet: { value: 0 } };

export interface Put { rx?: number; ry?: number; rz?: number; /** how far the wind moves it, in metres */ sway?: number; /** 0 = no dark foot near the ground */ foot?: number; s?: number | [number, number, number]; /** small differences between leaves and stones */ vary?: number }

const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3();

export class Build {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly random: () => number;
  constructor(seed = 7) { this.random = rng(seed); }

  add(geo: THREE.BufferGeometry, colour: THREE.ColorRepresentation, x = 0, y = 0, z = 0, o: Put = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
    const s = o.s ?? 1; if (typeof s === 'number') S.setScalar(s); else S.set(...s);
    g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), S));
    const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, col = new Float32Array(n * 3), uv = new Float32Array(n * 2), sway = new Float32Array(n), c = new THREE.Color(colour);
    if (o.vary) c.offsetHSL((this.random() - 0.5) * o.vary * 0.25, 0, (this.random() - 0.5) * o.vary);
    for (let i = 0; i < n; i++) {
      const X = pos.getX(i), Y = pos.getY(i), Z = pos.getZ(i), ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
      if (az >= ax && az >= ay) uv.set([X * 0.22, Y * 0.22], i * 2); else if (ay >= ax) uv.set([X * 0.22, Z * 0.22], i * 2); else uv.set([Z * 0.22, Y * 0.22], i * 2);
      // a soft dark foot where things stand on the ground, as in a painted model
      const k = 1 - (o.foot ?? 1) * 0.34 * (1 - smooth(Y / 0.9));
      col.set([c.r * k, c.g * k, c.b * k], i * 3); sway[i] = o.sway ?? 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'sway'].includes(name)) g.deleteAttribute(name);
    this.parts.push(g);
    return this;
  }
  /** A block; `y` is its foot, x and z its middle. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: THREE.ColorRepresentation, o: Put = {}): this { return this.add(new THREE.BoxGeometry(w, h, d), colour, x, y + h / 2, z, o); }
  cyl(x: number, y: number, z: number, r: number, h: number, colour: THREE.ColorRepresentation, o: Put & { r2?: number; seg?: number } = {}): this { return this.add(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.seg ?? 14), colour, x, y + h / 2, z, o); }
  ball(x: number, y: number, z: number, r: number, colour: THREE.ColorRepresentation, o: Put & { seg?: number } = {}): this { const q = o.seg ?? 14; return this.add(new THREE.SphereGeometry(r, q, Math.max(6, Math.round(q * 0.7))), colour, x, y, z, o); }
  /** A thin rope or wire that hangs a little between two places. */
  rope(a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, sag: number, r: number, colour: THREE.ColorRepresentation, o: Put = {}): this {
    const mid = new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag * 2, (a[2] + b[2]) / 2);
    return this.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), mid, new THREE.Vector3(...b)), 14, r, 4), colour, 0, 0, 0, { foot: 0, ...o });
  }
  /** Takes over the painted pieces of another Build, turned round and moved: a house front made once at the middle of the world. */
  take(from: Build, x: number, y: number, z: number, ry = 0): this { if (from.empty) return this; this.parts.push(from.geo().applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.setScalar(1)))); return this; }
  get empty(): boolean { return !this.parts.length; }
  geo(): THREE.BufferGeometry { const g = mergeGeometries(this.parts)!; this.parts.forEach((p) => p.dispose()); this.parts.length = 0; return g; }
  mesh(mat: THREE.Material, cast = false): THREE.Mesh { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = cast; m.receiveShadow = cast; return m; }
}

/** Lime wash that has seen a few monsoons: nearly white, multiplied over every painted wall. */
function plaster(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const big = noise(x / 42.7, y / 42.7, 6), fine = noise(x / 8, y / 8, 32), grain = noise(x / 2, y / 2, 128), v = 255 * clamp(0.83 + big * 0.14 + (fine - 0.5) * 0.08 + (grain - 0.5) * 0.05, 0, 1), i = (y * w + x) * 4;
      img.data[i] = v; img.data[i + 1] = v * 0.992; img.data[i + 2] = v * 0.97; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, true, 1);
}

/** The few materials of the whole game. */
export class Paints {
  readonly map = plaster();
  readonly wall = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.map });
  readonly toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
  readonly wind = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  /** panes and lamps: dark by day, warm at night */
  readonly pane = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffb54d', emissiveIntensity: 0 });
  constructor() {
    this.wind.onBeforeCompile = (s) => {
      s.uniforms.uTime = u.uTime; s.uniforms.uWind = u.uWind;
      s.vertexShader = `attribute float sway; uniform float uTime, uWind;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        float w1 = sin(uTime * 1.9 + position.x * 0.9 + position.y * 1.3), w2 = sin(uTime * 3.7 + position.x * 2.3 + position.z * 1.7);
        transformed += vec3(w1 * 0.7 + w2 * 0.3, w2 * 0.25, w1 * 0.5 - w2 * 0.4) * sway * uWind;`);
    };
  }
  dispose(): void { this.map.dispose(); this.wall.dispose(); this.toy.dispose(); this.wind.dispose(); this.pane.dispose(); }
}

/** A round soft spot: shadows under moving things, glows, puffs. */
export function spot(inner: string, outer: string, size = 64): THREE.CanvasTexture {
  return canvasTexture(size, size, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, inner); r.addColorStop(1, outer); g.fillStyle = r; g.fillRect(0, 0, w, w); });
}

/** The letters of Indian sign painters (Rozha One), once the page has loaded them. */
export const font = { family: 'Georgia, serif' };
export async function loadFont(host: HTMLElement): Promise<void> {
  const f = getComputedStyle(host).getPropertyValue('--cv-font').trim(); if (!f) return;
  try { await document.fonts.load(`64px ${f}`, 'Chai'); font.family = `${f}, Georgia, serif`; } catch { /* the signs use the reader's own letters */ }
}

export interface SignLook { bg: string; fg: string; edge?: string; line?: string; shade?: string }
/** A hand-painted board: words, a frame and small corner flowers. */
export function signTexture(words: string[], w: number, h: number, k: SignLook): THREE.CanvasTexture {
  const W = 512, H = Math.max(64, Math.round((512 * h) / w));
  return canvasTexture(W, H, (g) => {
    g.fillStyle = k.bg; g.fillRect(0, 0, W, H);
    const edge = Math.min(W, H) * 0.06;
    g.strokeStyle = k.edge ?? k.fg; g.lineWidth = edge * 0.55; g.strokeRect(edge, edge, W - edge * 2, H - edge * 2);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const room = (H - edge * 4) / words.length;
    words.forEach((t, i) => {
      let px = room * (i || words.length === 1 ? 0.78 : 0.95); g.font = `${px}px ${font.family}`;
      const wide = g.measureText(t).width; if (wide > W - edge * 6) { px *= (W - edge * 6) / wide; g.font = `${px}px ${font.family}`; }
      const y = edge * 2 + room * (i + 0.54);
      if (k.shade) { g.fillStyle = k.shade; g.fillText(t, W / 2 + px * 0.05, y + px * 0.05); }
      g.fillStyle = i && k.line ? k.line : k.fg; g.fillText(t, W / 2, y);
    });
  });
}
