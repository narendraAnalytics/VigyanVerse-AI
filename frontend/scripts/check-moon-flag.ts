// Lunar Mission: our flag on the Moon can always be seen. The real engine runs here without graphics. He walks round the flag both
// ways, past it, and the student turns the view: the flag is never switched off, it hides him only for a moment, the eye never goes
// into the cloth and never jumps. Run: npx tsx scripts/check-moon-flag.ts
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, dataset: {}, clientWidth: 1280, clientHeight: 720, getContext: () => ctx, addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {}, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) });
const none = { addEventListener() {}, removeEventListener() {} }, g = globalThis as unknown as Record<string, unknown>;
Object.assign(g, { document: { ...none, createElement: el, createElementNS: el }, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0, Audio: class { paused = true; currentTime = 0; addEventListener() {} removeEventListener() {} removeAttribute() {} load() {} pause() {} play() { return Promise.resolve(); } }, cancelAnimationFrame() {}, matchMedia: () => ({ matches: true }) });
g.window = { ...none, devicePixelRatio: 1, matchMedia: g.matchMedia, setTimeout, clearTimeout };
const load = createRequire(import.meta.url), T = load('three') as typeof import('three');
const any: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'domElement' ? el() : any), set: () => true, apply: () => any });
load.cache[load.resolve('three')]!.exports = { ...T, WebGLRenderer: class { constructor() { return any as object; } } }; // a renderer that draws nothing
(T.PMREMGenerator.prototype as unknown as { fromScene: unknown }).fromScene = () => ({ texture: new T.Texture(), dispose() {} });
T.PMREMGenerator.prototype.dispose = () => {};


const swap = (name: string, with_: Record<string, unknown>) => { const at = load.resolve(`../src/components/moon-walk/${name}`), real = load(at) as object; load.cache[at]!.exports = { ...real, ...with_ }; };
swap('kit', { canvasTexture: () => new T.Texture() });
swap('exhibit', { Exhibit: class { update() {} show() {} hide() {} dispose() {} } });
swap('power', { PowerJob: class { active = false; hit = false; busy = false; act = null; press() { return false; } look() {} over() { return 0; } dispose() {} } });

type V = import('three').Vector3;
async function main() {
  const { MoonEngine } = await import('../src/components/moon-walk/engine'), { FLAG } = await import('../src/components/moon-walk/moon'), { moonHud } = await import('../src/lib/moon-store');
  const E = new MoonEngine({ host: el(), marker: el(), needle: el(), blip: el(), low: true, onKey() {} } as never) as unknown as {
    start(): void; skip(): void; tick(dt: number, on: boolean): void; setView(v: string): void; pos: V; vel: V; heading: number; yaw: number; pitch: number; dragged: number; keys: Set<string>; leaving: number;
    camera: import('three').PerspectiveCamera; moon: { height(x: number, z: number): number; scene: import('three').Scene };
  };
  const dt = 1 / 30, ray = new T.Raycaster(), chest = new T.Vector3(), was = new T.Vector3(), c = Math.cos(0.2), s = Math.sin(0.2);
  E.start(); E.skip(); for (let i = 0; i < 120; i++) E.tick(dt, true);
  assert.equal(moonHud.get().part, 'moon');
  const flag = E.moon.scene.children.find((m) => m.type === 'Group' && Math.hypot(m.position.x - FLAG.x, m.position.z - FLAG.z) < 0.01)!; flag.updateMatrixWorld(true);
  const cloth = flag.children.find((m) => (m as import('three').Mesh).geometry.type === 'PlaneGeometry')!;
  const gap = (p: V) => { const x = p.x - FLAG.x, z = p.z - FLAG.z, u = Math.max(0, Math.min(1.35, x * c + z * s)), y = p.y - E.moon.height(FLAG.x, FLAG.z); return Math.hypot(x - u * c, z - u * s, y - Math.max(1.45, Math.min(2.35, y))); };
  let failed = 0;
  // name, how far from the flag, which way round (0 = he stands and the student turns the view), the view
  for (const [name, far, way, view] of [['round it, 2 m', 2, 1, 'behind'], ['round it the other way, 2 m', 2, -1, 'behind'], ['round it, 4 m', 4, 1, 'behind'], ['the other way, 4 m', 4, -1, 'behind'], ['he stands 1.5 m away, the view turns', 1.5, 0, 'behind'], ['he stands 3 m away, the view turns', 3, 0, 'behind'], ['round it, seen from the front', 2.5, 1, 'front'], ['round it, seen from the side', 2.5, 1, 'side']] as const) {
    E.setView(view); E.keys.clear(); E.vel.set(0, 0, 0); E.pos.set(FLAG.x + 0.65, 0, FLAG.z + far); E.pos.y = E.moon.height(E.pos.x, E.pos.z); E.yaw = 0; E.pitch = 0.2; E.dragged = 9;
    for (let i = 0; i < 90; i++) E.tick(dt, true);
    let gone = 0, hid = 0, run = 0, longest = 0, near = 9, jump = 0, n = 0, around = 0, old = Math.atan2(E.pos.x - FLAG.x - 0.65, E.pos.z - FLAG.z); was.copy(E.camera.position);
    if (way) E.keys.add('KeyW');
    for (let i = 0; i < 30 * 40; i++) {
      if (way) { const a = Math.atan2(E.pos.x - FLAG.x - 0.65, E.pos.z - FLAG.z), r = Math.hypot(E.pos.x - FLAG.x - 0.65, E.pos.z - FLAG.z); const to = a - way * (Math.PI / 2 - Math.max(-0.7, Math.min(0.7, (r - far) * 0.8))) - E.yaw; around += Math.abs(Math.atan2(Math.sin(a - old), Math.cos(a - old))); old = a; E.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * Math.min(1, dt * 1.5); } // the student steers with the view
      else { E.yaw += dt * 0.5; E.dragged = 0; }
      E.tick(dt, true); n++;
      E.camera.updateMatrixWorld(); const eye = E.camera.position;
      if (!flag.visible) gone++;
      chest.set(E.pos.x, E.pos.y + 1.35, E.pos.z); const d = chest.distanceTo(eye); ray.set(eye, chest.sub(eye).normalize()); ray.far = d;
      if (ray.intersectObject(cloth).length) { hid++; run++; longest = Math.max(longest, run); } else run = 0;
      near = Math.min(near, gap(eye)); jump = Math.max(jump, was.distanceTo(eye)); was.copy(eye);
    }
    const ok = !gone && longest * dt < 1.2 && near > 0.14 && jump < 0.45;
    if (!ok) failed++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${name}: flag switched off in ${gone} of ${n} pictures; the cloth is before him in ${hid}, at most ${(longest * dt).toFixed(1)} s together; eye to cloth at least ${near.toFixed(2)} m; the eye moves at most ${jump.toFixed(2)} m in one picture${way ? `; ${(around / 6.283).toFixed(1)} times round` : ''}`);
  }
  assert.equal(failed, 0, 'the flag cannot always be seen well');
  console.log('PASS: our flag can always be seen.');
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
