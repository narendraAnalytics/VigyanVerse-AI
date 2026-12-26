// Lunar Mission, job 1 "Power": the real circuit. The student joins sockets with cables in any way; this file works out the
// volts and the current of every machine and every cable from Ohm's law. Nothing here is a ready-made answer.
export type MachineId = 'lamp' | 'heater' | 'radio' | 'pump';
export interface Machine { id: MachineId; name: string; /** what it needs to work fully, amperes at 120 V */ amps: number }
export const VOLTS = 120;
export const MACHINES: readonly Machine[] = [
  { id: 'lamp', name: 'Lamp', amps: 1 },
  { id: 'heater', name: 'Heater', amps: 5 },
  { id: 'radio', name: 'Radio', amps: 2 },
  { id: 'pump', name: 'Water pump', amps: 3 },
];
/** The two sides of the power box, and the two sides of each machine. */
export type Socket = '+' | '-' | `${MachineId}.a` | `${MachineId}.b`;
export interface Wire { id: number; a: Socket; b: Socket }
export interface Reading {
  id: MachineId; volts: number; amps: number; /** 0 to 1: how strongly it works */ power: number;
  /** why it has nothing: no way round, or a cable that joins its own two sides */ why: 'ok' | 'open' | 'bypass' | 'broken';
}
export interface Solved {
  /** + and - joined with no machine between them */ short: boolean;
  machines: Reading[];
  /** the current out of the power box */ total: number;
  /** amperes in each cable, from its a to its b */ wires: Record<number, number>;
}
const CABLE = 0.01; // ohm

export function solve(wires: readonly Wire[], ids: readonly MachineId[], broken: MachineId | null = null): Solved {
  const nodes: Socket[] = ['+', '-', ...ids.flatMap((m): Socket[] => [`${m}.a`, `${m}.b`])], at = new Map(nodes.map((n, i) => [n, i]));
  const live = wires.filter((w) => at.has(w.a) && at.has(w.b));
  // which sockets are one piece of metal
  const root = nodes.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const w of live) root[find(at.get(w.a)!)] = find(at.get(w.b)!);
  const joined = (a: Socket, b: Socket) => find(at.get(a)!) === find(at.get(b)!);
  const dead = (short: boolean): Solved => ({ short, total: 0, wires: Object.fromEntries(live.map((w) => [w.id, 0])), machines: ids.map((id) => ({ id, volts: 0, amps: 0, power: 0, why: id === broken ? 'broken' : joined(`${id}.a`, `${id}.b`) ? 'bypass' : 'open' })) });
  if (joined('+', '-')) return dead(true);

  // the current that comes into a socket goes out again: one equation for each socket
  const n = nodes.length, M = nodes.map(() => new Array<number>(n + 1).fill(0));
  const join = (i: number, j: number, g: number) => { M[i][i] += g; M[j][j] += g; M[i][j] -= g; M[j][i] -= g; };
  nodes.forEach((_, i) => { M[i][i] += 1e-9; }); // a socket that hangs free sits at 0 V
  for (const w of live) join(at.get(w.a)!, at.get(w.b)!, 1 / CABLE);
  const need = (id: MachineId) => MACHINES.find((m) => m.id === id)!.amps;
  for (const id of ids) if (id !== broken) join(at.get(`${id}.a`)!, at.get(`${id}.b`)!, need(id) / VOLTS);
  [VOLTS, 0].forEach((v, i) => { M[i].fill(0); M[i][i] = 1; M[i][n] = v; });
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) { if (r === c || !M[r][c]) continue; const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  const V = M.map((row, i) => row[n] / row[i]), volt = (s: Socket) => V[at.get(s)!];
  const flow = Object.fromEntries(live.map((w) => { const i = (volt(w.a) - volt(w.b)) / CABLE; return [w.id, Math.abs(i) < 1e-3 ? 0 : i]; }));
  const machines = ids.map((id): Reading => {
    const volts = Math.abs(volt(`${id}.a`) - volt(`${id}.b`)), loop = joined(`${id}.a`, `${id}.b`), on = id !== broken && !loop && volts > 0.05;
    return { id, volts: on ? volts : 0, amps: on ? (volts / VOLTS) * need(id) : 0, power: on ? Math.min(1, (volts / VOLTS) ** 2) : 0, why: id === broken ? 'broken' : on ? 'ok' : loop ? 'bypass' : 'open' };
  });
  const total = live.reduce((s, w) => s + (w.a === '+' ? flow[w.id] : w.b === '+' ? -flow[w.id] : 0), 0);
  return { short: false, machines, total, wires: flow };
}

/** Machines whose own two sides are joined by cables: the current passes them by. In a short circuit only a cable straight across counts. */
export function loops(wires: readonly Wire[], ids: readonly MachineId[]): MachineId[] {
  const s = solve(wires, ids), across = (id: MachineId) => wires.some((w) => (w.a === `${id}.a` && w.b === `${id}.b`) || (w.a === `${id}.b` && w.b === `${id}.a`));
  return ids.filter((id) => (s.short ? across(id) : s.machines.find((m) => m.id === id)!.why === 'bypass'));
}

export type Shape = 'short' | 'open' | 'line' | 'side' | 'mixed';
/** What the student has built, read from the currents: one line, side by side, something between, or not finished. */
export function shapeOf(s: Solved): Shape {
  if (s.short) return 'short';
  if (s.machines.some((m) => m.why !== 'ok')) return 'open';
  if (s.machines.every((m) => m.volts > VOLTS * 0.98)) return 'side';
  if (s.machines.every((m) => Math.abs(m.amps - s.total) < 0.02)) return 'line';
  return 'mixed';
}
