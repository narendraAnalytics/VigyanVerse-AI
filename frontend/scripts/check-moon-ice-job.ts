// Lunar Mission, mission 3: plays the whole mission without a screen (no browser, no graphics chip). Run: npx tsx scripts/check-moon-ice-job.ts
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} });
Object.assign(globalThis, { document: { createElement: el, createElementNS: el } });
const load = createRequire(import.meta.url), T = load('three') as typeof import('three');
const kit = load.resolve('../src/components/moon-walk/kit'), real = load(kit) as object;
load.cache[kit]!.exports = { ...real, canvasTexture: (w: number, h: number, draw: (c: unknown, w: number, h: number) => void) => { if (w < 1000 && h !== 512) draw(ctx, w, h); return new T.Texture(); } }; // no painted ground: it takes long and nobody sees it

async function main() {
  const { MoonScene, ICE, MODULE } = await import('../src/components/moon-walk/moon'), { IceJob, PLACES, stand } = await import('../src/components/moon-walk/ice'), { moonHud } = await import('../src/lib/moon-store'), W = await import('../src/lib/moon-ice');
  const moon = new MoonScene(new T.Texture(), true), quiet = new Proxy({}, { get: () => () => {} }), before = new Set<unknown>(); moon.scene.traverse((o) => before.add(o));
  const job = new IceJob(moon, quiet as never), ice = () => moonHud.get().ice!, pos = new T.Vector3(ICE.x - 0.6, 0, ICE.z + 6.2), none = new T.Vector3();
  let keys = 0, draws = 0, tris = 0, lights = 0;
  moon.scene.traverse((o) => { if (before.has(o)) return; if (o instanceof T.Light) lights += 1; if (o instanceof T.Mesh) { draws += 1; const g = o.geometry as import('three').BufferGeometry; tris += (g.index?.count ?? g.attributes.position.count) / 3; } });
  const run = (s: number) => { for (let i = 0; i < s * 30; i++) { if (job.act) { const a = job.act; pos.x += (a.stand.x - pos.x) * 0.3; pos.z += (a.stand.z - pos.z) * 0.3; const far = Math.hypot(a.at.x - (a.stand.x + (a.left ? -0.36 : 0.36)), a.at.y - moon.height(ICE.x, ICE.z) + 0.045 - 1.48, a.at.z + 0.085 - a.stand.z); assert.ok(far < 0.66, `too far for the arm at ${a.spot}: ${far.toFixed(2)}`); } moon.collide(pos, none); job.look(pos, true); job.steer(keys); job.update(1 / 30, true); } };
  const go = (s: keyof typeof PLACES) => { pos.copy(stand(s)).add(ICE); const was = pos.clone(); moon.collide(pos, none); assert.ok(pos.distanceTo(was) < 0.02, `the feet cannot stand at ${s}`); run(0.2); }, E = (s = 2) => { job.press(); run(s); };
  // the machine with a wheel: drive the ice to a place, as a student does it
  const drive = (to: number) => { for (let i = 0; i < 400 && Math.abs(ice().d - to) > 0.012; i++) { keys = ice().d > to ? 1 : -1; if (Math.abs(ice().d - to) < 0.12) { run(1 / 30); keys = 0; run(0.2); } else run(1 / 30); } keys = 0; run(1); assert.ok(Math.abs(ice().d - to) < 0.06, `${ice().d} is not ${to}`); };

  for (const [round, tries] of [[0, []], [1, [['plane', 1.5], ['convex', 1.5], ['concave', 3], ['concave', 2], ['concave', 1.0]]]] as [number, [string, number][]][]) {
    job.begin(); pos.set(ICE.x - 0.6, 0, ICE.z + 6.2); run(0.5);
    job.press(); job.toggle(); job.next(); job.take(); run(1); assert.equal(ice().step, 'ice', 'nothing happens far from the box'); assert.equal(job.place()?.name, 'Ice box');
    go('meter'); assert.match(ice().prompt?.e ?? '', /thermometer/); E(); assert.equal(ice().step, 'cold'); job.press(); job.toggle(); assert.equal(ice().temp, -160); job.next(); assert.equal(ice().step, 'mirrors');
    const order = round ? [2, 0, 1] : [0, 1, 2]; order.forEach((i, n) => { go(`t${i}`); assert.match(ice().prompt?.e ?? '', new RegExp(W.TESTS[i].name)); job.next(); assert.equal(ice().step, 'mirrors'); E(); assert.equal(ice().note.text, W.SEEN[W.TESTS[i].id].text); assert.ok(job.shot); assert.equal(!!ice().next, n === 2); job.press(); if (n < 2) assert.equal(ice().note.text, W.ICE_SAY.open); });
    job.next(); assert.equal(ice().step, 'found'); job.next(); assert.equal(ice().step, 'aim'); run(2);
    // turn the big mirror; the light misses the ice until it looks at the Sun
    assert.equal(ice().temp, -160); go('aim'); keys = 1; run(1); assert.ok(ice().tilt > 0.26, 'the mirror turns only while the wheel is held'); keys = 0; E(1); assert.equal(ice().hold, 'aim'); assert.ok(job.tied);
    keys = -1; run(0.7); assert.ok(ice().tilt > 0.3); keys = 1; for (let i = 0; i < 300 && ice().tilt > 0.012; i++) run(1 / 30); keys = 0; run(1); assert.equal(ice().step, 'focus'); assert.equal(ice().tilt, 0); assert.equal(ice().hold, null);
    // move the ice: cold far away, water near 2 m
    go('rail'); E(1); assert.equal(ice().hold, 'rail'); drive(3); run(6); assert.ok(ice().temp < -100 && ice().melted === 0, `at 3 m: ${ice().temp}`); job.press(); run(0.3); assert.equal(ice().hold, null); go('rail'); E(1);
    drive(round ? 1.2 : 1.9); if (round) { run(5); assert.ok(ice().melted === 0 && ice().temp < -40, `at 1.2 m: ${ice().temp}`); drive(2.1); }
    for (let i = 0; i < 300 && ice().melted < 0.3; i++) run(1 / 30); assert.equal(ice().temp, 0); assert.ok(ice().melted > 0 && ice().melted < 1, 'ice stays at 0 degrees while it melts'); run(8); assert.equal(ice().step, 'melt'); assert.ok(ice().found! > 1.8 && ice().found! < 2.2);
    job.next(); assert.equal(ice().step, 'half'); assert.match(ice().note.text, /half of R/); job.next(); assert.ok(moonHud.get().fade); job.press(); job.next(); run(2.4); assert.equal(moonHud.get().fade, null);
    // the proof
    assert.equal(ice().step, 'proof'); assert.equal(ice().temp, -160); assert.equal(ice().mirror, null); assert.notEqual(ice().rack[2], 'concave');
    job.toggle(); assert.equal(ice().note.text, W.ICE_SAY.noMirror); go('rail'); E(); assert.equal(ice().note.text, W.ICE_SAY.noMirror);
    const put = (k: string) => { const i = ice().rack.indexOf(k as never); if (ice().on === i) return; go(`c${i}`); if (!ice().looks[i]) { assert.match(ice().prompt?.e ?? '', /Look into/); E(); assert.match(ice().note.text, k === 'concave' ? /bigger/ : k === 'convex' ? /smaller/ : /just as big/); assert.equal(ice().on, null === ice().on ? null : ice().on); } assert.match(ice().prompt?.e ?? '', /^Put mirror/); E(3.2); assert.equal(ice().on, i); assert.equal(ice().mirror!.kind, k); assert.ok(!ice().lit); };
    for (const [k, d] of [...tries, ['concave', 1.5]] as [string, number][]) {
      put(k); go('rail'); if (!ice().hold) E(1); assert.equal(ice().hold, 'rail'); drive(d); const n = ice().tries; job.toggle(); assert.equal(ice().tries, n + 1); keys = 1; const at = ice().d; run(1); keys = 0; assert.equal(ice().d, at, 'the ice stands still while the cover is open'); job.toggle(); assert.equal(ice().note.text, W.ICE_SAY.lightOn); assert.equal(ice().tries, n + 1);
      if (d === 1.5 && k === 'concave') break; run(6); assert.ok(!ice().lit); assert.equal(ice().step, 'proof'); assert.equal(ice().note.text, W.missed(k as never, ice().d, W.ABC[ice().on!]).text); assert.equal(ice().melted, 0);
    }
    run(14); assert.equal(ice().step, 'done'); assert.equal(ice().tries, tries.length + 1); assert.ok(Math.abs(ice().again! - 1.5) < 0.06); job.next(); assert.equal(moonHud.get().phase, 'done');
  }
  job.end(); assert.equal(moonHud.get().ice, null); assert.ok(!job.active);
  // nobody walks into the hot light or through a machine
  for (let i = 0; i < 6000; i++) { const p = new T.Vector3(ICE.x + Math.random() * 20 - 9, 0, ICE.z + Math.random() * 9 - 5); for (let k = 0; k < 4; k++) moon.collide(p, none); const x = p.x - ICE.x, z = p.z - ICE.z; assert.ok(!(x > -1.6 && x < 2.7 && Math.abs(z + 1.6) < 1.1), `stands in the light at ${x.toFixed(1)}, ${z.toFixed(1)}`); }
  // the low Sun reaches the big mirror: no hill between them
  let high = -9; for (let far = 6; far < 148; far += 0.5) for (const z of [-3, 0, 3]) high = Math.max(high, (moon.height(ICE.x - far, ICE.z - 1.6 + z) - moon.height(ICE.x, ICE.z) - 1) / far); console.log(`highest hill towards the Sun: ${high.toFixed(3)}, the Sun stands at 0.090`); assert.ok(high < 0.085);
  let lump = 0; for (let x = -8; x < 11; x += 0.5) for (let z = -4; z < 4; z += 0.5) lump = Math.max(lump, Math.abs(moon.height(ICE.x + x, ICE.z + z) - moon.height(ICE.x, ICE.z))); console.log(`the yard is flat to ${lump.toFixed(2)} m`); assert.ok(lump < 0.2); assert.ok(ICE.distanceTo(MODULE) > 15);
  console.log(`PASS: the whole mission twice (right at once, and with five wrong tries), reach, walls and sunlight. New to draw: ${draws} things, ${Math.round(tris / 1000)}k corners (triangles), ${lights} lamps.`);
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
