// Community Helper: the whole story can be played, nobody merges with anybody or anything, and the stars count what they should.
// Run from frontend/:  ../backend/node_modules/.bin/tsx scripts/check-help.ts [play | wild]
import assert from 'node:assert/strict';
import { ME, Story, type Out } from '../src/components/civic/help/story';
import { CRATE_PLACE, SOLID } from '../src/components/civic/help/places';
const part = process.argv[2], DT = 1 / 30, inBox = (x: number, z: number, r: number) => SOLID.find((b) => Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(z - b.z) - b.d / 2)) < r);
let worst = 9, where = '';
/** How near two bodies are; who stands in a thing fails at once. */
function look(s: Story, deep = 0.05): void {
  const all = [{ id: 'me', x: s.me.x, z: s.me.z, r: ME }, ...Object.values(s.all).filter((b) => b.here)];
  for (const a of all) { const b = inBox(a.x, a.z, a.r - deep); assert.ok(!b, `${a.id} stands in the thing at ${b?.x}, ${b?.z} (${s.step} ${s.sub}; ${a.x.toFixed(2)}, ${a.z.toFixed(2)})`); for (const c of s.scooterAt()) { const g = Math.hypot(a.x - c.x, a.z - c.z) - c.r - a.r; if (!(a.id === 'owner')) assert.ok(g > -0.08, `${a.id} is in the scooter ${g} ${s.sub}`); } }
  for (const a of all) for (const b of all) if (a.id < b.id) { const g = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r; if (g < worst) { worst = g; where = `${a.id} and ${b.id}, ${s.step} ${s.sub}`; } }
}
function play(wait: boolean, ask: boolean): Story {
  const log: Out[] = [], s = new Story((e) => log.push(e)); let t = 0; const tick = (x = 0, z = 0, hold = false) => { s.update(DT, x, z, false, hold); look(s); t += DT; assert.ok(t < 420, `the story hangs at ${s.step} ${s.sub} (${s.me.x.toFixed(1)}, ${s.me.z.toFixed(1)})`); };
  const go = (...way: [number, number][]) => { for (const [x, z] of way) { let n = 0; while (Math.hypot(x - s.me.x, z - s.me.z) > 0.14 && n++ < 900) tick(x - s.me.x, z - s.me.z); assert.ok(n < 900, `cannot reach ${x}, ${z} from ${s.me.x.toFixed(2)}, ${s.me.z.toFixed(2)} (${s.step} ${s.sub})`); } };
  const press = (k: 'a' | 'b', text: RegExp) => { const q = s.acts()[k]; assert.ok(q && text.test(q.text), `${text} is not possible at ${s.step} ${s.sub}: ${q?.text}`); q.go(); }, until = (f: () => boolean, hold = false) => { while (!f()) tick(0, 0, hold); }, rest = (n: number) => { const e = t + n; while (t < e) tick(); };
  const talk = () => { rest(0.7); if (!ask) { press('b', /./); rest(1); } press('a', /Ask/); if (!wait) { rest(0.5); press('b', /./); rest(0.5); press('a', /Ask/); } until(() => s.talk === 'ok'); };
  go([43.7, -136.7]); talk(); until(() => { const g = s.all.gran; if (Math.hypot(g.x - s.me.x, g.z - s.me.z) > 1.1) tick(g.x - s.me.x, g.z - s.me.z); return s.sub === 'door'; }); press('a', /Give/); until(() => s.step === 'ramp');
  go([30.4, -135]); talk(); go([36, -135.3], [38.1, -135.4], [38, -137.3], [35.8, -137.35]); press('a', /Lift/); go([38, -137.35], [38, -135.4], [30.6, -134.9], [29.5, -135.6], [30, -136.9]); press('a', /Put/); rest(0.2);
  go([29.6, -135.2], [36, -135.2], [41.4, -135.2], [42.2, -136.2], [44.2, -136.75], [45.9, -136.6]); press('a', /scooter/); go([47.6, -136.6]); rest(1); until(() => s.scooter.k >= 1); go([44.2, -136.75], [42.2, -136.2], [41.4, -135.2], [38.1, -135.4], [38, -137.3], [34.6, -137.35]); press('a', /Lift/); go([38, -137.35], [38, -135.4], [30.6, -134.9], [29.5, -135.6], [30, -136.9]); press('a', /Put/); assert.ok(Math.hypot(s.crates[0].x - CRATE_PLACE[0][0], 0) < 0.01); until(() => s.step === 'bus');
  go([-6.9, -135.9]); talk(); go([-9.6, -136.6]); if (ask) press('a', /ahead/); go([-13, -136.8], [-15.2, -135.6]); if (ask) press('a', /ahead/); go([-19, -135.4], [-20.9, -135.5]); rest(2); go([-20.3, -136.4]);
  if (!wait) { until(() => s.bus.phase === 'stand'); assert.equal(s.bus.no, 8); press('a', /bus/); until(() => s.sub === 'wait'); } until(() => s.bus.phase === 'stand' && s.bus.no === 21 && !s.all.guru.way.length); press('a', /bus/); until(() => s.step === 'gate');
  go([7, -136.4], [5.6, -137.35], [4.75, -137.4]); talk(); until(() => s.sub === 'quiet', true); press('a', /teacher/); go([3.2, -135.7], [0, -136.6], [0, -141.6]); until(() => s.step === 'papers');
  rest(0.8); for (const [x, z] of [[9.6, -136.5], [8.9, -135.6], [10.9, -136.6], [12.3, -136.1], [13.1, -136.7]] as [number, number][]) { go([x, z]); press('a', /Pick/); } until(() => s.done);
  console.log(`${wait ? 'waits' : 'hasty'}, ${ask ? 'asks' : 'grabs'}: ${Math.round(t)} s, touched ${s.touched}, hasty ${s.hasty}; nearest ${worst.toFixed(3)} m: ${where}`); return s;
}
if (part !== 'wild') { const a = play(true, true); assert.equal(a.touched + a.hasty, 0); const b = play(false, false); assert.equal(b.touched, 4); assert.equal(b.hasty, 4); }
// somebody who runs against everybody and everything, in every part
if (part !== 'play') { let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let n = 0; for (const step of ['gran', 'ramp', 'bus', 'gate', 'papers'] as const) for (let k = 0; k < 5; k++) { const s = new Story(() => {}); if (step !== 'gran') s.begin(step); let a = 0; for (let t = 0; t < 70 && !s.done; t += DT) { if (rnd() < 0.03) { const all = Object.values(s.all).filter((b) => b.here), b = all[Math.floor(rnd() * all.length)]; a = rnd() < 0.5 ? Math.atan2(b.x - s.me.x, b.z - s.me.z) : rnd() * 7; } s.update(DT, Math.sin(a), Math.cos(a), rnd() < 0.5, rnd() < 0.3); look(s, 0.09); if (rnd() < 0.05) { const q = s.acts(); (rnd() < 0.7 ? q.a : q.b)?.go(); } n++; } } console.log(`wild: ${n} moments; nearest ${worst.toFixed(3)} m: ${where}`); }
assert.ok(worst > -0.09, `two bodies overlap: ${worst.toFixed(3)} m, ${where}`); console.log('PASS');
