// Road Safety Hero: how busy each road is, and the places where a rider can come out of nowhere. Used by the game and by its check.
import { PATHS, ROADS, type PathId, type Ped, type RoadId, type Traffic } from './traffic';

export function openRoad(t: Traffic, id: RoadId): void {
  if (id === 'A') { t.flow({ path: 'A0', mix: 'small', gap: [3.6, 8.5] }); t.flow({ path: 'A1', mix: 'small', gap: [3.6, 9] }); }
  // the first lane of B is full of buses: one that stops hides the lane behind it
  if (id === 'B') { t.flow({ path: 'B0', mix: 'heavy', gap: [5.5, 9] }); t.flow({ path: 'B1', mix: 'two', gap: [7, 12] }); t.flow({ path: 'B2', mix: 'big', gap: [4, 8] }); t.flow({ path: 'B3', mix: 'small', gap: [6, 11] }); t.flow({ path: 'up', mix: 'turn', gap: [11, 17] }, false); }
  if (id === 'C') { t.flow({ path: 'C0', mix: 'big', gap: [3, 6.5] }); t.flow({ path: 'C1', mix: 'big', gap: [3, 6] }); t.flow({ path: 'C2', mix: 'big', gap: [3, 6] }); t.flow({ path: 'C3', mix: 'big', gap: [3, 6.5] }); t.flow({ path: 'down', mix: 'turn', gap: [12, 20] }, false); }
  if (id === 'D') { t.flow({ path: 'D0', mix: 'school', gap: [5, 10] }); t.flow({ path: 'D1', mix: 'school', gap: [5, 10] }); }
}
export function closeRoad(t: Traffic, id: RoadId): void { for (const p of Object.keys(PATHS) as PathId[]) if (PATHS[p].road === id || (id === 'B' && p === 'up') || (id === 'C' && p === 'down')) t.stop(p, true); }

/** Hidden lanes: [the way, how far from the middle of the lane he is when the rider must be on its way] */
export const AMBUSH: Partial<Record<RoadId, PathId[]>> = { A: ['A0', 'A1'], B: ['B1'], D: ['Dover'] };
/** He walks onto the road where something tall hides him: a rider is just passing there. True when one was sent. */
export function watchHidden(t: Traffic, id: RoadId, me: Ped, o: { bus?: boolean } = {}): boolean {
  if (me.vz > -0.5 || me.z > ROADS[id].kerb + 0.4 || (id === 'D' && !o.bus)) return false;
  for (const p of AMBUSH[id] ?? []) { const at = PATHS[p].near(me.x, me.z), z = PATHS[p].at(at.s).z, far = me.z - z; if (far < 1 || far > 3.6) continue; if (t.ambush(p, me, (far - 0.8) / -me.vz + 0.4)) return true; }
  return false;
}
/** He steps down at the big signal while the standing man is red. */
export const steppedOnRed = (t: Traffic, id: RoadId, me: Ped): boolean => id === 'C' && !t.signal.walk && me.vz < -0.3 && me.z < ROADS.C.kerb && me.z > ROADS.C.kerb - 1;
