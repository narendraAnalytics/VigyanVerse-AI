// Clean City Mission, job 3: the school wall. Two layers of paint: the wall itself and the dirt over it. The brush really wipes the
// dirt away, spot by spot. When it is clean, the painted Warli figures come alive and dance along the wall.
import * as THREE from 'three';
import { WALL } from './lane';
import { canvasTexture, font, rng, spring, u } from './paint';

const W = 2048, H = 460, COLS = 72, ROWS = 14, wide = WALL.x1 - WALL.x0;
export class SchoolWall {
  readonly group = new THREE.Group();
  private readonly g: CanvasRenderingContext2D; private readonly dirt: THREE.CanvasTexture; private readonly cells = new Uint8Array(COLS * ROWS); private total = 0; private left = 0;
  private readonly dancers: THREE.InstancedMesh; private readonly frames: THREE.CanvasTexture; private born = -1; private readonly m = new THREE.Matrix4();
  constructor() {
    const paint = canvasTexture(W, H, (g) => {
      const k = g.createLinearGradient(0, 0, W, 0); k.addColorStop(0, '#f0ae38'); k.addColorStop(0.5, '#f9c75f'); k.addColorStop(1, '#f0ae38'); g.fillStyle = k; g.fillRect(0, 0, W, H);
      g.fillStyle = '#a23a1f'; g.fillRect(0, H * 0.6, W, H * 0.4); g.fillStyle = '#ffe9a8'; g.fillRect(0, H * 0.585, W, 8); g.fillStyle = '#812a14'; g.fillRect(0, H * 0.94, W, H * 0.06);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `150px ${font.family}`; g.fillStyle = '#ffe08a'; g.fillText('City School', W / 2 + 7, H * 0.31 + 7); g.fillStyle = '#8e1d3f'; g.fillText('City School', W / 2, H * 0.31);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = W / 2 + s * (560 + i * 150), y = H * 0.3; g.fillStyle = ['#2b5a1c', '#8e1d3f', '#0e6a62'][i]; for (let q = 0; q < 8; q++) { g.save(); g.translate(x, y); g.rotate((q * Math.PI) / 4); g.beginPath(); g.ellipse(0, -30, 11, 24, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); }
    });
    const c = document.createElement('canvas'); c.width = W; c.height = H; this.g = c.getContext('2d', { willReadFrequently: true })!; this.stain(this.g); this.dirt = new THREE.CanvasTexture(c); this.dirt.colorSpace = THREE.SRGBColorSpace;
    const d = this.g.getImageData(0, 0, W, H).data; for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { let n = 0; for (let q = 0; q < 16; q++) if (d[(Math.floor(((y + (Math.floor(q / 4) + 0.5) / 4) * H) / ROWS) * W + Math.floor(((x + ((q % 4) + 0.5) / 4) * W) / COLS)) * 4 + 3] > 60) n++; if (n > 1) { this.cells[y * COLS + x] = 1; this.total++; } } this.left = this.total;
    const at = (map: THREE.Texture, z: number, clear: boolean) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(wide - 0.4, WALL.h), new THREE.MeshLambertMaterial({ map, transparent: clear, depthWrite: !clear, polygonOffset: true, polygonOffsetFactor: clear ? -2 : -1 })); m.position.set((WALL.x0 + WALL.x1) / 2, WALL.y0 + WALL.h / 2, z); m.receiveShadow = true; m.renderOrder = clear ? 2 : 0; this.group.add(m); return m; };
    at(paint, WALL.z, false); at(this.dirt, WALL.z + 0.02, true);
    this.frames = canvasTexture(256, 160, (g) => { for (const f of [0, 1]) { g.save(); g.translate(64 + f * 128, 150); g.strokeStyle = g.fillStyle = '#ffe9a8'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; const s = f ? 1 : -1; g.beginPath(); g.arc(s * 3, -128, 13, 0, 7); g.fill(); g.beginPath(); g.moveTo(-25, -108); g.lineTo(25, -108); g.lineTo(0, -72); g.closePath(); g.fill(); g.beginPath(); g.moveTo(0, -72); g.lineTo(21, -40); g.lineTo(-21, -40); g.closePath(); g.fill(); const line = (p: number[]) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }; line([-10 * s, -40, -28 * s, -20, -20 * s, -2]); line([10 * s, -40, 16 * s, -20, 34 * s, -10]); line([-25, -108, -46, -90 - s * 16, -60, -104 - s * 10]); line([25, -108, 46, -90 + s * 16, 60, -104 + s * 10]); g.restore(); } });
    const mat = new THREE.MeshBasicMaterial({ map: this.frames, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    mat.onBeforeCompile = (s) => { s.uniforms.uTime = u.uTime; s.uniforms.uNight = u.uNight; s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace('#include <uv_vertex>', 'vMapUv = vec2(uv.x * 0.5 + 0.5 * mod(floor(uTime * 2.6 + float(gl_InstanceID)), 2.0), uv.y);'); s.fragmentShader = `uniform float uNight;\n${s.fragmentShader}`.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.92 - uNight * 0.6;'); };
    this.dancers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.72, 0.9), mat, 17); this.dancers.count = 0; this.dancers.frustumCulled = false; this.dancers.renderOrder = 3; this.group.add(this.dancers);
  }
  private stain(g: CanvasRenderingContext2D): void {
    const r = rng(23);
    // betel spit: a splash and long drips
    for (let i = 0; i < 15; i++) { const x = 70 + (i + r() * 0.7) * (W - 160) / 15, y = H * (0.42 + r() * 0.34); for (let q = 0; q < 26; q++) { const a = r() * 6.28, d = r() ** 1.6 * 62; g.fillStyle = `rgba(${105 + r() * 40},${14 + r() * 16},${10 + r() * 14},${0.66 + r() * 0.3})`; g.beginPath(); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 4 + r() * 17, 4 + r() * 13, a, 0, 7); g.fill(); } for (let q = 0; q < 6; q++) { const dx = x - 34 + r() * 68, l = 45 + r() * 110; g.strokeStyle = `rgba(112,16,12,${0.6 + r() * 0.25})`; g.lineWidth = 4 + r() * 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(dx, y); g.lineTo(dx + r() * 5, Math.min(H - 6, y + l)); g.stroke(); } }
    // scribbles of people who wanted to be seen
    g.lineJoin = g.lineCap = 'round'; const say = (t: string, x: number, y: number, c: string, a: number, px: number) => { g.save(); g.translate(x, y); g.rotate(a); g.font = `italic 700 ${px}px "Segoe Print", "Comic Sans MS", cursive`; g.fillStyle = c; g.fillText(t, 0, 0); g.restore(); };
    say('I was here', 170, 150, '#2f4fb0', -0.09, 74); say('A + B', 640, 120, '#1f7a4a', 0.07, 84); say('Boss!!', 1310, 170, '#5b2a86', -0.12, 92); say('2026', 1720, 130, '#2f4fb0', 0.05, 86);
    for (const [x, y, c] of [[880, 110, '#c2307a'], [1590, 250, '#1f7a4a']] as const) { g.strokeStyle = c; g.lineWidth = 9; g.beginPath(); g.moveTo(x, y + 34); g.bezierCurveTo(x - 72, y - 26, x - 30, y - 62, x, y - 20); g.bezierCurveTo(x + 30, y - 62, x + 72, y - 26, x, y + 34); g.stroke(); g.beginPath(); g.moveTo(x - 84, y + 40); g.lineTo(x + 86, y - 48); g.stroke(); }
    g.strokeStyle = 'rgba(40,44,60,0.85)'; g.lineWidth = 7; g.beginPath(); for (let i = 0; i < 60; i++) g.lineTo(1040 + i * 3.6, 250 + Math.sin(i * 0.8) * 34 + r() * 8); g.stroke();
  }
  /** The brush at a place on the wall; the soap cleans `r` metres around it. Gives true when dirt came off. */
  scrub(x: number, y: number, px: number, py: number, r = 0.58): boolean {
    const X = (v: number) => ((v - WALL.x0 - 0.2) / (wide - 0.4)) * W, Y = (v: number) => (1 - (v - WALL.y0) / WALL.h) * H, R = (r / WALL.h) * H, g = this.g;
    g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = R * 2; g.beginPath(); g.moveTo(X(px), Y(py)); g.lineTo(X(x) + 0.1, Y(y)); g.stroke(); g.restore(); this.dirt.needsUpdate = true;
    let hit = false; const cw = W / COLS, ch = H / ROWS; for (let s = 0; s <= 6; s++) { const ax = X(px) + ((X(x) - X(px)) * s) / 6, ay = Y(py) + ((Y(y) - Y(py)) * s) / 6; for (let j = Math.max(0, Math.floor((ay - R) / ch)); j <= Math.min(ROWS - 1, Math.floor((ay + R) / ch)); j++) for (let i = Math.max(0, Math.floor((ax - R) / cw)); i <= Math.min(COLS - 1, Math.floor((ax + R) / cw)); i++) if (this.cells[j * COLS + i] && Math.hypot((i + 0.5) * cw - ax, (j + 0.5) * ch - ay) < R * 0.95) { this.cells[j * COLS + i] = 0; this.left--; hit = true; } }
    return hit;
  }
  get done(): number { return 1 - this.left / Math.max(1, this.total); }
  finish(time: number): void { this.g.clearRect(0, 0, W, H); this.dirt.needsUpdate = true; this.left = 0; this.born = time; }
  update(time: number): void {
    if (this.born < 0) return; const n = 17, age = time - this.born; this.dancers.count = Math.min(n, Math.floor(age * 5));
    for (let i = 0; i < this.dancers.count; i++) { const k = spring((age - i / 5) / 0.5), x = WALL.x0 + 0.9 + (i + 0.5) * ((wide - 1.4) / n), y = WALL.y0 + 0.62 + Math.abs(Math.sin(time * 4.1 + i * 0.5)) * 0.07; this.m.makeScale(k, k, 1).setPosition(x, y, WALL.z + 0.04); this.dancers.setMatrixAt(i, this.m); }
    this.dancers.instanceMatrix.needsUpdate = true;
  }
}
