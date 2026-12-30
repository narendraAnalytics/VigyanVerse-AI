// Road Safety Hero: the traffic never touches anybody, a careful student always gets across, and a careless one meets the danger.
// Run from frontend/:  ../backend/node_modules/.bin/tsx scripts/check-road-traffic.ts [traffic | A | B | C | D] [seed]   (parts can run side by side)
import assert from 'node:assert/strict';
import { PATHS, ROADS, SIZE, Traffic, gapTo as gapAt, type Ped, type RoadId, type Vehicle } from '../src/components/civic/road/traffic';
import { AMBUSH, openRoad, steppedOnRed, watchHidden } from '../src/components/civic/road/roads';

const PART = process.argv[2], part = (id: string) => !PART || PART === id;
let seed = Number(process.argv[3] ?? 11); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, DT = 1 / 30;
const gapTo = (v: Vehicle, p: Ped) => gapAt(v, p.x, p.z);
interface Out { slips: number; seconds: number; near: number; hidden: number; crash: number }
/** One crossing. `go` decides when he walks: careful = looks, waits, stops at every lane line; careless = just walks. */
function cross(id: RoadId, x: number, careful: boolean, pace = 2.3): Out {
  const t = new Traffic(rnd), r = ROADS[id]; openRoad(t, id); if (id === 'C') { openRoad(t, 'B'); t.signal.left = careful ? 6 : 14; } const me: Ped = { x, z: r.kerb + 0.6, vx: 0, vz: 0, hand: false }, out: Out = { slips: 0, seconds: 0, near: 9, hidden: 0, crash: 9 }; let jump = 0, home = me.z, patience = 0, off = false;
  const bus = id === 'D' ? t.add('bus', 'D0', 88 - 4.2, { parked: true, v: 0 }) : null; if (bus) { t.stop('D0', false); for (const v of t.all.filter((q) => q !== bus && q.path === PATHS.D0)) t.remove(v); t.flow({ path: 'Dover', mix: 'two', gap: [5, 8] }, false); }
  for (let i = 0; i < 4 / DT; i++) t.update(DT, []);
  for (let s = 0; s < 240; s += DT) {
    if (!careful && id === 'B') { me.hand = true; off ||= t.all.some((v) => v.path === PATHS.B0 && v.yields && v.v < 1.5); } // he shows his hand, one bus stops, and off he goes
    let walk = !careful && (id !== 'B' || off); const lines = r.lanes.map((l) => l.z);
    if (careful) {
      if (bus && bus.parked && s > 6) { bus.parked = false; t.stop('Dover'); t.flow({ path: 'D0', mix: 'school', gap: [6, 10] }, false); }
      me.hand = !!r.zebra; const next = lines.find((z) => z + 1.75 < me.z + 0.05 && me.z < z + 2.6) ?? null, inMedian = r.median && me.z < r.median[0] && me.z > r.median[1]; void inMedian;
      const ahead = id === 'B' || id === 'D' ? lines.filter((z) => z < me.z && z > me.z - 3.2) : lines.filter((z) => z < me.z); // at a zebra he looks again at the edge of whatever stands there
      const enter = next !== null || me.z > r.kerb; walk = !enter || ahead.every((z) => t.all.every((v) => { const d = v.dx > 0 ? x - v.x - SIZE[v.kind].l / 2 : v.x - x - SIZE[v.kind].l / 2; if (Math.abs(v.z - z) > 1.7 || d < -SIZE[v.kind].l - 0.4) return true; if (!t.clear(me.x, me.z, v.x, v.z, v) && d < 40) return t.all.some((e) => e !== v && e.path === v.path && e.still && e.s > v.s && e.s < v.path.near(x, z).s && t.clear(me.x, me.z, e.x, e.z, e)); /* he cannot see it, unless it queues behind one that stands */ const need = (me.z - z + 1.6) / pace + 0.6; return v.still || (v.yields && v.v < 2) || d / Math.max(v.v, 1) > need; }));
      if (id === 'C') walk = me.z > r.kerb ? t.signal.walk && t.signal.left > 9 && t.all.every((v) => v.path !== PATHS.up || v.still || v.s > PATHS.up.near(2, ROADS.C.lanes[0].z).s + 6 || v.s < (PATHS.up.o.stop ?? 0) - 12) : true; if (bus?.parked) walk = false; // in front of a bus that lets people out he does not walk
    }
    if (jump > 0) { jump -= DT; me.vx = 0; me.vz = Math.sign(home - me.z) * 6.5; if (Math.abs(home - me.z) < 0.25) me.vz = 0; } else { me.vz = walk ? -pace : 0; if (me.z > r.kerb) home = r.kerb + 0.6; else if (r.median && me.z < r.median[0] - 0.3 && me.z > r.median[1]) home = me.z; }
    if (jump <= 0 && walk) { if (watchHidden(t, id, me, { bus: !!bus?.parked })) out.hidden++; if (t.danger(me) || steppedOnRed(t, id, me)) { out.slips++; jump = 2.2; t.panic = 2.4; me.vz = 0; } }
    if (t.walled(me, DT)) me.vz = 0;
    me.z += me.vz * DT; t.update(DT, [me]); patience += DT;
    for (const v of t.all) { const g = gapTo(v, me); out.near = Math.min(out.near, g); if (v.v > 0.4) out.crash = Math.min(out.crash, g); }
    if (me.z < r.end - 0.4) { out.seconds = s; break; } if (out.slips > 5) break;
  }
  if (!out.seconds) out.seconds = 999; return out;
}
const mean = (a: number[]) => a.reduce((q, w) => q + w, 0) / a.length;
// 1. the traffic alone: no two vehicles overlap, nobody waits for ever
if (part('traffic')) {
  const t = new Traffic(rnd); (['A', 'B', 'C', 'D'] as RoadId[]).forEach((id) => openRoad(t, id)); let worst = 9, pair = '', most = 0; const stuck = new Map<number, number>(); let longest = 0;
  for (let s = 0; s < 400; s += DT) { t.update(DT, []); most = Math.max(most, t.all.length); if (s > 5) for (const v of t.all) { const w = v.v < 0.2 ? (stuck.get(v.id) ?? 0) + DT : 0; stuck.set(v.id, w); longest = Math.max(longest, w); for (const o of t.all) if (o.id > v.id && Math.abs(o.x - v.x) < 14 && Math.abs(o.z - v.z) < 3) { const p = [-1, -0.5, 0, 0.5, 1].map((k) => ({ x: o.x + (o.dx * k * SIZE[o.kind].l) / 2, z: o.z + (o.dz * k * SIZE[o.kind].l) / 2, vx: 0, vz: 0, hand: false })), g = Math.min(...p.map((q) => gapTo(v, q))) - SIZE[o.kind].w / 2; if (g < worst) { worst = g; pair = `${v.kind} ${v.path.id} / ${o.kind} ${o.path.id} at ${v.x.toFixed(0)}, ${v.z.toFixed(0)}`; } } } }
  console.log('traffic alone: nearest', worst.toFixed(2), 'm', pair, '; most vehicles', most, '; longest wait', longest.toFixed(0), 's'); assert.ok(worst > -0.12, 'two vehicles overlap'); assert.ok(longest < 60, 'a vehicle is stuck');
}
// 2. careful and careless students
for (const [id, good, bad] of [['A', 27, 0], ['B', 0, 0], ['C', 0, 0], ['D', -8, -2.5]] as [RoadId, number, number][]) {
  if (!part(id)) continue;
  const pace = id === 'D' ? 1.5 : 2.3, a = Array.from({ length: 24 }, () => cross(id, good, true, pace)), b = Array.from({ length: 24 }, () => cross(id, bad, false, pace));
  console.log(id, '| careful: slips', a.reduce((q, o) => q + o.slips, 0), 'of 24, seconds', mean(a.map((o) => o.seconds)).toFixed(0), 'longest', Math.max(...a.map((o) => o.seconds)).toFixed(0), 'nearest moving', Math.min(...a.map((o) => o.crash)).toFixed(2), '| careless: with a slip', b.filter((o) => o.slips).length, 'of 24, hidden riders', b.reduce((q, o) => q + o.hidden, 0), 'nearest moving', Math.min(...b.map((o) => o.crash)).toFixed(2));
  assert.ok(Math.min(...a.map((o) => o.crash), ...b.map((o) => o.crash)) > 0.05, `${id}: a vehicle touched him`); assert.ok(Math.max(...a.map((o) => o.seconds)) < 240, `${id}: a careful student waits for ever`); assert.ok(b.filter((o) => o.slips).length >= (id === 'A' ? 14 : 18), `${id}: careless walking is not dangerous`);
  assert.ok(a.reduce((q, o) => q + o.slips, 0) <= 3, `${id}: a careful student is punished`);
}
console.log('AMBUSH', Object.keys(AMBUSH).join(' '), '| PASS');
