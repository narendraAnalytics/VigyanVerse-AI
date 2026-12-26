// Job 1 "Power" on the screen: the teacher's note, the live map of the student's own circuit, and the page at the end.
// Every number comes from lib/moon-circuit.ts.
import { clsx } from 'clsx';
import { BookOpen, ChevronRight, Lightbulb, Power, RotateCcw } from 'lucide-react';
import { ncertBadge, type FactId } from '@/lib/cell-rescue-store';
import { loops, MACHINES, VOLTS, type Socket } from '@/lib/moon-circuit';
import type { JobHud } from '@/lib/moon-store';
import type { Note } from '@/lib/moon-power';

export const Badge = ({ id }: { id: FactId }) => <span className="mw-ncert"><BookOpen aria-hidden />{ncertBadge(id)}</span>;

/** The teacher's card of any job: the problem, her note, and the button that goes on. */
export function Coach({ name, steps, step, problem, solved, job, onNext, onHint }: { name: string; steps: readonly string[]; step: string; problem: string; solved: boolean; job: { note: Note; next: string | null; help: boolean }; onNext: () => void; onHint: () => void }) {
  const at = steps.indexOf(step);
  return (
    <section className={clsx('mw-coach', `is-${job.note.tone ?? 'ask'}`)} aria-label={name}>
      <header><b>Bindu Ma&rsquo;am</b><span>AI teacher</span><i aria-label={`Step ${at + 1} of ${steps.length}`}>{steps.map((s, i) => <em key={s} className={clsx(i < at && 'is-done', i === at && 'is-now')} />)}</i></header>
      <div className={clsx('mw-problem', solved && 'is-solved')}><small>{solved ? 'Problem solved' : 'Problem to solve'}</small><b>{problem}</b></div>
      <p key={job.note.text} role="status">{job.note.text}</p>
      {(job.note.fact || job.next || job.help) && (
        <footer>
          {job.note.fact && <Badge id={job.note.fact} />}
          {job.help && <button type="button" className="mw-hint-btn" onClick={onHint}><Lightbulb /> Hint</button>}
          {job.next && <button type="button" className="mw-next" onClick={onNext}>{job.next}<kbd>Enter</kbd><ChevronRight /></button>}
        </footer>
      )}
    </section>
  );
}

const SHORT = { lamp: 'Lamp', heater: 'Heater', radio: 'Radio', pump: 'Pump' } as const;
/** The student's own circuit, drawn as it is joined now. */
export function CircuitMap({ job, onPower, onClear }: { job: JobHud; onPower: () => void; onClear: () => void }) {
  const n = job.machines.length + 1, w = 340 / n, mid = (i: number) => w * (i + 0.5), wiring = job.step === 'line' || job.step === 'full' || job.step === 'pump';
  const x = (s: Socket) => (s === '+' ? mid(0) - 17 : s === '-' ? mid(0) + 17 : mid(1 + job.machines.findIndex((m) => s.startsWith(m.id))) + (s.endsWith('a') ? -17 : 17));
  const looped = loops(job.wires, job.machines.map((m) => m.id));
  return (
    <section className={clsx('mw-circuit', job.on && 'is-on')} aria-label="Your circuit">
      <header><b>Your circuit</b><span>{job.on ? `${job.total.toFixed(1)} A` : 'Power off'}</span></header>
      <svg viewBox="0 0 340 172" role="img" aria-label={`${job.wires.length} cables. ${job.machines.map((m) => `${SHORT[m.id]} ${Math.round(m.volts)} volts${looped.includes(m.id) ? ', its two sides are joined together' : ''}`).join(', ')}`}>
        <rect x={mid(0) - 29} y="26" width="58" height="42" rx="7" className="mw-c-box" /><text x={mid(0)} y="17" className="mw-c-name">Power</text><text x={mid(0)} y="52" className="mw-c-volt">{VOLTS} V</text>
        {job.machines.map((m, i) => { const bad = job.broken === m.id, k = bad ? 'is-bad' : m.volts > VOLTS * 0.98 ? 'is-full' : m.volts > 0 ? 'is-weak' : ''; return (
          <g key={m.id} className={k}>
            <rect x={mid(i + 1) - 29} y="26" width="58" height="42" rx="7" className="mw-c-box" /><text x={mid(i + 1)} y="17" className="mw-c-name">{SHORT[m.id]}</text>
            <text x={mid(i + 1)} y="46" className="mw-c-volt">{bad ? 'Fault' : `${Math.round(m.volts)} V`}</text>
            <rect x={mid(i + 1) - 21} y="54" width="42" height="5" rx="2.5" className="mw-c-bar" /><rect x={mid(i + 1) - 21} y="54" width={42 * m.power} height="5" rx="2.5" className="mw-c-fill" />
          </g>
        ); })}
        {job.wires.map((c) => { const a = x(c.a), b = x(c.b), deep = 92 + Math.min(66, Math.abs(a - b) * 0.24) + (c.id % 3) * 5, d = `M${a} 76 C${a} ${deep + 12} ${b} ${deep + 12} ${b} 76`; return (
          <g key={c.id}><path d={d} className="mw-c-wire" />{job.on && c.amps !== 0 && <path d={d} className="mw-c-flow" style={{ animationDuration: `${Math.max(0.35, 2.2 / (0.6 + Math.abs(c.amps)))}s`, animationDirection: c.amps < 0 ? 'reverse' : 'normal' }} />}</g>
        ); })}
        {(['+', '-', ...job.machines.flatMap((m) => [`${m.id}.a`, `${m.id}.b`])] as Socket[]).map((s) => <circle key={s} cx={x(s)} cy="74" r="4.6" className={clsx('mw-c-pin', s === '+' && 'is-plus', s === '-' && 'is-minus', job.carry === s && 'is-held', looped.some((id) => s.startsWith(id)) && 'is-looped')} />)}
        {looped.map((id) => <text key={id} x={mid(1 + job.machines.findIndex((m) => m.id === id))} y="79" className="mw-c-warn">!</text>)}
        <text x={mid(0) - 17} y="91" className="mw-c-sign">+</text><text x={mid(0) + 17} y="91" className="mw-c-sign">−</text>
      </svg>
      {wiring && (
        <footer>
          <button type="button" className={clsx('mw-switch', job.on && 'is-on')} aria-pressed={job.on} onClick={onPower}><Power />{job.on ? 'Switch off' : 'Switch on'}<kbd>Q</kbd></button>
          <button type="button" className="mw-clear" disabled={!job.wires.length} onClick={onClear}><RotateCcw />Clear cables</button>
        </footer>
      )}
    </section>
  );
}

/** A circuit as it is drawn in the exam: a battery and resistors. */
function Drawing({ side }: { side?: boolean }) {
  const load = (x: number, y: number, t: string) => <g key={t}><rect x={x - 17} y={y - 7} width="34" height="14" className="mw-d-load" /><text x={x} y={y + 3.6}>{t}</text></g>;
  return (
    <svg viewBox="0 0 210 108" className="mw-drawing" aria-hidden>
      {side
        ? <><path d="M22 20 V92 H98 M112 92 H188 V20 H22 M22 44 H188 M22 68 H188" /><path d="M98 82 V102 M112 87 V97" className="mw-d-cell" />{load(105, 20, 'Lamp')}{load(105, 44, 'Heater')}{load(105, 68, 'Radio')}</>
        : <><path d="M22 34 V84 H98 M112 84 H188 V34 H22" /><path d="M98 74 V94 M112 79 V89" className="mw-d-cell" />{load(52, 34, 'Lamp')}{load(105, 34, 'Heater')}{load(158, 34, 'Radio')}</>}
      <text x="90" y={side ? 104 : 98}>+</text><text x="121" y={side ? 104 : 98}>−</text>
    </svg>
  );
}

export function Learned({ job, children }: { job: JobHud; children: React.ReactNode }) {
  const three = MACHINES.slice(0, 3), cols = [
    { title: 'Series', what: 'one line', volts: job.line, side: false, points: [['The same current goes through every machine', 'seriesSame'], ['They share the volts', 'seriesShare'], ['One fault stops all', 'seriesFail']] },
    { title: 'Parallel', what: 'side by side', volts: job.side, side: true, points: [['The current divides between the machines', 'parallelSplit'], ['Each one gets the full volts', 'parallelVolts'], ['Each has its own way, so one fault does not stop the others', 'parallelSplit']] },
  ] as { title: string; what: string; volts: number[]; side: boolean; points: [string, FactId | null][] }[];
  return (
    <div className="mw-shade">
      <div className="mw-learned" role="dialog" aria-label="What you learned">
        <p className="mw-eyebrow">Mission 1 complete · Power</p>
        <h1>The Moon base has light again</h1>
        <div className="mw-cols">
          {cols.map((c) => (
            <section key={c.title} className={clsx(c.side && 'is-side')}>
              <h2>{c.title}<span>{c.what}</span></h2>
              <Drawing side={c.side} />
              <p className="mw-readings">{three.map((m, i) => <span key={m.id}>{m.name}<b>{c.volts[i] ?? 0} V</b></span>)}</p>
              <ul>{c.points.map(([t, f]) => <li key={t}>{t}{f && <Badge id={f} />}</li>)}</ul>
            </section>
          ))}
        </div>
        <p className="mw-proof">{job.tries <= 1 ? 'You joined the water pump right the first time. You understand it!' : `You joined the water pump right after ${job.tries} tries. Every try showed you why.`}</p>
        {children}
      </div>
    </div>
  );
}
