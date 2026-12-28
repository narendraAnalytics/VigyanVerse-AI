// Lunar Mission: getting on and off the buggy looks natural. The real engine runs here without graphics.
// He never flips round in one picture, his body never jumps to another place, and he stands upright beside the buggy, facing the way it points.
// Run: npx tsx scripts/check-moon-buggy.ts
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

// only the station and the astronaut are needed: no painted pictures, no Moon
const swap = (name: string, with_: Record<string, unknown>) => { const at = load.resolve(`../src/components/moon-walk/${name}`), real = load(at) as object; load.cache[at]!.exports = { ...real, ...with_ }; };
swap('kit', { canvasTexture: () => new T.Texture() });
swap('exhibit', { Exhibit: class { update() {} show() {} hide() {} dispose() {} } });
swap('power', { PowerJob: class { active = false; hit = false; busy = false; act = null; press() { return false; } look() {} over() { return 0; } dispose() {} } });

async function main() {
  const { MoonEngine } = await import('../src/components/moon-walk/engine'), { moonHud } = await import('../src/lib/moon-store');
  const E = new MoonEngine({ host: el(), marker: el(), needle: el(), blip: el(), low: true, onKey() {} } as never) as unknown as {
    start(): void; skip(): void; tick(dt: number, on: boolean): void; board(): void; pos: import('three').Vector3; vel: import('three').Vector3; heading: number; yaw: number; keys: Set<string>; ride: unknown; grounded: boolean; leaving: number;
    man: { root: import('three').Group }; buggy: { heading: number; pos: import('three').Vector3; put(x: number, z: number, h: number): void }; park(): void; moon: { height(x: number, z: number): number };
  };
  const dt = 1 / 30, f = new T.Vector3(), was = new T.Vector3(), turnOf = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 57.3;
  const faces = () => { f.set(0, 0, 1).applyQuaternion(E.man.root.quaternion); return Math.atan2(f.x, f.z); };
  E.start(); E.skip(); for (let i = 0; i < 120; i++) E.tick(dt, true);
  assert.equal(moonHud.get().part, 'moon'); assert.ok(!E.leaving);
  const x0 = E.buggy.pos.x, z0 = E.buggy.pos.z;
  let failed = 0;
  // where he stands before he gets on, the way he looks then, and the steering of the drive
  for (const [name, sx, sz, look, steer] of [['left side', 2, 0, 1.6, ''], ['right side', -2, 0, -1.6, 'KeyA'], ['front, looking at the buggy', 0, 2.7, Math.PI, 'KeyD'], ['back', 0, -2.7, 0, 'KeyA'], ['left side, looking back', 2, 0.4, Math.PI, 'KeyA']] as const) {
    E.buggy.put(x0, z0, 0.4); E.park();
    const s = Math.sin(0.4), c = Math.cos(0.4), px = x0 + sx * c + sz * s, pz = z0 - sx * s + sz * c;
    E.pos.set(px, E.moon.height(px, pz), pz); E.vel.set(0, 0, 0); E.heading = 0.4 + look; E.keys.clear();
    for (let i = 0; i < 20; i++) E.tick(dt, true);
    let turn = 0, jump = 0, old = faces(); was.copy(E.man.root.position);
    const go = (n: number, judge: boolean) => { for (let i = 0; i < n; i++) { E.tick(dt, true); const a = faces(); if (judge) { turn = Math.max(turn, turnOf(a, old)); jump = Math.max(jump, E.man.root.position.distanceTo(was)); } old = a; was.copy(E.man.root.position); } };
    E.board(); assert.ok(E.ride, `${name}: he gets on`); go(45, true);
    E.keys.add('KeyW'); if (steer) E.keys.add(steer); go(60, false); E.keys.clear(); E.keys.add('Space'); go(90, false); E.keys.clear(); go(10, false);
    const on = turn; turn = 0;
    E.board(); go(70, true); assert.ok(!E.ride && E.grounded, `${name}: he is off`);
    const tilt = f.set(0, 1, 0).applyQuaternion(E.man.root.quaternion).angleTo(new T.Vector3(0, 1, 0)) * 57.3, off = turnOf(faces(), E.buggy.heading), dist = Math.hypot(E.pos.x - E.buggy.pos.x, E.pos.z - E.buggy.pos.z);
    const ok = turn < 12 && on < 16 && jump < 0.2 && tilt < 1 && off < 3 && dist > 1.3;
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok ' : 'BAD'} ${name}: getting off he turns at most ${turn.toFixed(1)} degrees in one picture (getting on ${on.toFixed(1)}), moves at most ${jump.toFixed(2)} m, stands ${dist.toFixed(1)} m from the buggy, ${off.toFixed(0)} degrees from its direction, tilt ${tilt.toFixed(1)}`);
  }
  assert.equal(failed, 0, 'getting on or off the buggy does not look natural');
  console.log('PASS: he gets on and off the buggy smoothly and stands upright beside it.');
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
