// Lunar Mission, job 1 "Power": the words. Every fact names its NCERT page through FactId (set by backend/scripts/make-cell-facts.ts).
// START and END are for Bindu Ma'am's voice: the owner reads them BEFORE they are recorded. Until then they are only on the screen.
import type { FactId } from './cell-rescue-store';
import { shapeOf, VOLTS, type MachineId, type Solved, type Wire } from './moon-circuit';

export type PowerStep = 'cables' | 'line' | 'weak' | 'fault1' | 'full' | 'bright' | 'fault2' | 'pump' | 'done';
export const POWER_STEPS: PowerStep[] = ['cables', 'line', 'weak', 'fault1', 'full', 'bright', 'fault2', 'pump', 'done'];
export interface Note { text: string; fact?: FactId; tone?: 'ask' | 'see' | 'good' | 'no' }

export const START = 'The Sun is low, and the Moon base is dark. Only the tall solar tower still catches the sunlight. Let us bring its power to the machines.';
export const END = 'Well done! The base has power. Side by side, every machine gets its full volts, and one fault does not stop the others.';


/** The problem to solve, always on the card: what is wrong, never how to join the cables. */
const LINE = 'Can one single line of cables run the lamp, the heater and the radio?', BOTH = 'In one line the machines are weak, and one fault stops them all. Solve both.';
export const PROBLEMS: Record<PowerStep, string> = {
  cables: 'The base is dark. Its machines have no power.', line: LINE, weak: LINE, fault1: LINE, full: BOTH, bright: BOTH, fault2: BOTH,
  pump: 'The base has no water. Run the pump, and keep the other machines at full power.', done: 'The base has light, heat, radio and water.',
};

/** What the hands do next, one short line. It says how the cables work, never which sockets to join. */
export function tipFor(p: { step: PowerStep; far: boolean; on: boolean; carry: boolean; near: boolean; same: boolean; wires: number; old?: boolean }): string {
  if (NEXT[p.step]) return 'Read the note, then press Enter';
  if (p.step === 'cables') return p.near ? 'Press E to take the cables' : 'Walk to the yellow light (W A S D)';
  if (p.old && !p.carry) return 'Test 2 has started. Click Clear cables, then join them in a new way';
  if (p.on) return 'Power is on. Press Q to switch it off, then change the cables';
  if (p.carry) return p.same ? 'This end is in. Walk to another socket with the other end' : p.near ? 'Press E to push the plug in' : 'You hold the other end. Walk to a socket';
  if (p.far) return 'Walk to the power yard: follow the yellow light';
  if (p.step === 'line' && !p.wires && !p.near) return 'Start at the SOLAR POWER box on the left: go to its red + socket';
  if (p.near) return p.wires ? 'E adds a cable, X pulls one out, Q tests the circuit' : 'Press E to plug a cable in';
  return p.wires ? 'Go to a socket to add or pull out a cable, or press Q to test' : 'Walk to a socket on a machine or the power box';
}

export const NOTES: Record<PowerStep, Note> = {
  cables: { text: `${START} First take the cables from the buggy.`, tone: 'ask' },
  line: { text: 'Test 1. Make one line: from + to one machine, from that machine to the next, and from the last one back to −. Then press Q for power.', fact: 'closedPath', tone: 'ask' },
  weak: { text: 'All three run, but badly. In one line the same current goes through all of them, and they share the 120 volts. The lamp is dim, the heater stays cold and the radio cannot start. This is a series circuit.', fact: 'seriesHeater', tone: 'see' },
  fault1: { text: 'The radio failed, and everything stopped! In one line there is only one way for the current. One break closes it for all.', fact: 'seriesFail', tone: 'see' },
  full: { text: 'The radio is repaired. Test 2. Change the cables: every machine must get the full 120 volts, and one fault must not stop the others. How would you do it?', tone: 'ask' },
  bright: { text: 'All three work fully! Each machine has its own way from + to −, so each one gets the full 120 volts. This is a parallel circuit. The wires in your home are joined like this too.', fact: 'parallelVolts', tone: 'good' },
  fault2: { text: 'The radio failed again. But look: the lamp and the heater still work. Their own ways are not broken.', fact: 'parallelSplit', tone: 'see' },
  pump: { text: 'The radio is repaired, and a water pump has arrived. Join it so that it gets full power and nothing else gets weaker. This time there is no help from the test before: you decide.', tone: 'ask' },
  done: { text: END, tone: 'good' },
};

/** The button that goes on: the student reads as long as they like. */
export const NEXT: Partial<Record<PowerStep, string>> = { weak: 'What if one fails?', fault1: 'Try a better way', bright: 'What if one fails now?', fault2: 'One last machine', done: 'See what you learned' };

/** Help only when the student asks, a little more each time. */
export const HINTS: Partial<Record<PowerStep, string[]>> = {
  line: ['Think of beads on a string. Each machine has two sides: the current goes in at one side and out at the other.', 'Start at +. Go to the left side of the lamp. From the right side of the lamp go to the left side of the heater.', 'Go on in the same way to the radio. From the right side of the radio go back to −.'],
  full: ['Where are the full 120 volts? Between + and −. What must the two sides of a machine touch to get all of them?', 'Give each machine its own way: one side joined to +, the other side joined to −. No machine should stand in the way of another.', 'One socket can hold four cables. Lamp: left side to +, right side to −. Now do the same for the heater and the radio.'],
  pump: ['Look at the machines that work fully. What do their two sides touch?', 'The pump needs its own way: one side joined to +, the other to −. It can also touch a socket that is already joined to + or −.'],
};

const NAME: Record<MachineId, string> = { lamp: 'the lamp', heater: 'the heater', radio: 'the radio', pump: 'the water pump' };
const list = (ids: MachineId[]) => { const n = ids.map((i) => NAME[i]); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
const big = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Power is on and this is not what the step asks for: what happened, and why. Never what to join. */
export function explain(s: Solved, step: PowerStep, wires: readonly Wire[]): Note {
  const shape = shapeOf(s);
  if (shape === 'short') return { text: 'The fuse cut the power! The current found a way from + to − with no machine on it, so it grew too big. This is a short circuit. At home, never touch bare wires or sockets.', fact: 'shortCircuit', tone: 'no' };
  // the first thing to put right: the power box itself
  const used = (k: '+' | '-') => wires.some((w) => w.a === k || w.b === k), plus = used('+'), minus = used('-');
  if (!plus || !minus) return { text: plus ? 'Nothing is plugged into −. The current must come back there.' : minus ? 'Nothing is plugged into +. The current starts there.' : 'Nothing is plugged into the power box. The current starts at + and comes back to −.', fact: 'closedPath', tone: 'no' };
  const by = s.machines.filter((m) => m.why === 'bypass').map((m) => m.id), open = s.machines.filter((m) => m.why === 'open').map((m) => m.id);
  if (by.length) return { text: `${big(list(by))} ${by.length > 1 ? 'get' : 'gets'} nothing. The cables join its two sides to each other, so there are no volts between them.`, tone: 'no' };
  if (open.length) return { text: `${big(list(open))} ${open.length > 1 ? 'get' : 'gets'} no current. The current needs a closed way: out of +, through the machine and back to −.`, fact: 'closedPath', tone: 'no' };
  if (step === 'line') return { text: shape === 'side' ? 'Everything is bright, but this is not one line. Keep this idea, you will need it soon! First make one line: each cable goes only to the next machine.' : 'This is not one line yet: the current can choose between two ways. Each socket of a machine should hold only one cable.', tone: 'no' };
  const weak = s.machines.filter((m) => m.volts < VOLTS * 0.98).map((m) => m.id);
  return { text: weak.length > 1 ? `${big(list(weak))} are weak. They stand in one line with each other, so they share the ${VOLTS} volts.` : `${big(list(weak))} is weak: it does not get the full ${VOLTS} volts.`, fact: 'seriesShare', tone: 'no' };
}
