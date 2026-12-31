// Needs vs Wants: the money works out. Run from frontend/:  ../backend/node_modules/.bin/tsx scripts/check-needs.ts
import assert from 'node:assert/strict';
import { GOODS, LOOKS, MEDICINE, PURSE, SNACKS, Shopping, good, type GoodId } from '../src/components/civic/needs/goods';
import { CHEMIST, GATE_X, LANE, STALLS } from '../src/components/civic/needs/places';
const go = (...ids: GoodId[]) => { const s = new Shopping(); s.seen.push(...LOOKS.map((l) => l.id)); for (const id of ids) assert.ok(s.buy(id), `${id} cannot be bought`); return s; };
const wise = go('fixShoes', 'fixZip', 'fixUmbrella', 'shoesHer', 'uniformNew', 'notebooks'); assert.equal(wise.missing().length, 0); assert.ok(wise.money >= MEDICINE); assert.equal(wise.stars(true), 3); console.log(`mends what can be mended: ₹${wise.money} left`);
const allNew = ['shoesPlain', 'bagPlain', 'umbrellaNew', 'shoesHer', 'uniformNew', 'notebooks'].reduce((n, id) => n + good(id as GoodId).price, 0); assert.ok(allNew > PURSE, 'everything new must be too dear'); console.log(`everything new costs ₹${allNew}`);
const one = go('fixShoes', 'fixZip', 'fixUmbrella', 'shoesHer', 'uniformNew', 'notebooks', 'snack', 'snack'); assert.ok(one.money > MEDICINE && !one.missing().length, 'a snack must be possible');
// whatever he buys: the medicine can always be paid in the end, by giving something back
let seed = 5, low = PURSE; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let k = 0; k < 4000; k++) { const s = new Shopping(); s.seen.push(...LOOKS.filter(() => rnd() > 0.3).map((l) => l.id)); for (let i = 0; i < 40; i++) s.buy(GOODS[Math.floor(rnd() * (rnd() > 0.5 ? 12 : GOODS.length))].id); assert.ok(s.money >= 0); let n = 0; while (s.money < MEDICINE && s.returnable().length) { s.giveBack(s.returnable()[0]); n++; } low = Math.min(low, s.money); assert.ok(s.money >= MEDICINE, 'the medicine must always be possible'); assert.ok(good(s.wish())); }
const eater = new Shopping(); while (eater.buy('snack')); assert.equal(eater.snacks, SNACKS); console.log(`4,000 random rounds: at least ₹${low} at the medicine`);
for (const g of GOODS) for (const h of GOODS) if (g !== h) assert.ok(Math.abs(g.x - h.x) >= 0.75, `${g.id} and ${h.id} are too near each other`);
// the tick on the list follows the bag: bought = there, given back = gone
const tick = go('shoesHer'); assert.ok(tick.has('herShoes')); tick.giveBack('shoesHer'); assert.ok(!tick.has('herShoes') && tick.later.includes('shoesHer')); const pair = go('shoesPlain', 'fixShoes'); pair.giveBack('shoesPlain'); assert.ok(pair.has('myShoes'), 'the mended pair is still there');
// the shops stand side by side in front of the gate, every thing in a shop, none at the chemist's
STALLS.forEach((s, i) => { if (i) assert.ok(s.x0 - STALLS[i - 1].x1 >= 0.6, `${s.name} is too near its neighbour`); }); assert.ok(STALLS.at(-1)!.x1 < GATE_X - 0.5 && CHEMIST.x + CHEMIST.r < LANE.x1); for (const g of GOODS) { const s = STALLS.findIndex((q) => g.x >= q.x0 && g.x <= q.x1); assert.ok(s >= 0 && s !== CHEMIST.stall, `${g.id} stands in no shop`); assert.ok(Math.abs(g.x - CHEMIST.x) > CHEMIST.r + 0.52); }
console.log('PASS');
