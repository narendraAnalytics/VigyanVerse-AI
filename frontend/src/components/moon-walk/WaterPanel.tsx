// Mission 4 "Clean the water" on the screen: what came through the filter, the four gates with the student's own result, the three
// fluids of the spare machine, and the page at the end. Every number comes from lib/moon-water.ts.
import { clsx } from 'clsx';
import { Droplets } from 'lucide-react';
import type { WaterHud } from '@/lib/moon-store';
import { ABC, COLOURS, DAY, HOLDS, LEARNED, lost, SMALL, STUFF, STUFF_NAMES } from '@/lib/moon-water';
import { Badge } from './PowerPanel';

const Dot = ({ c, off }: { c: string; off?: boolean }) => <i className={clsx('mw-dot', off && 'is-off')} style={{ '--dot': c } as React.CSSProperties} aria-hidden />;
const Pump = ({ on, run, word }: { on: () => void; run: boolean; word: string }) => <footer><button type="button" className={clsx('mw-switch', run && 'is-running')} disabled={run} onClick={on}><Droplets />{run ? 'The pump is running' : word}<kbd>Q</kbd></button></footer>;

/** What is in the used water, and what the filter kept back. */
export function FilterTable({ water, onPump }: { water: WaterHud; onPump?: () => void }) {
  const seen = water.step === 'through';
  return (
    <section className="mw-circuit mw-jars mw-stuff" aria-label="The used water">
      <header><b>Used water</b><span>{seen ? 'after the filter' : 'what is in it'}</span></header>
      <ul>{[...STUFF.map((s) => [STUFF_NAMES[s], COLOURS[s]]), ['Dust', '#8a6a48']].map(([name, c]) => <li key={name}><Dot c={c} /><b>{name}</b>{seen && <span>{name === 'Dust' ? 'stayed behind' : 'came through'}</span>}</li>)}</ul>
      {onPump && <Pump on={onPump} run={water.run} word="Start the pump" />}
    </section>
  );
}

/** The four gates as the student set them, and what went back in the last run. */
export function GateTable({ water, onPump }: { water: WaterHud; onPump?: () => void }) {
  const r = water.result, wheel = ['share', 'enough'].includes(water.step);
  return (
    <section className={clsx('mw-circuit mw-jars mw-stuff', water.run && 'is-on')} aria-label="Your four gates">
      <header><b>{wheel ? 'Your water wheel' : 'Your gates'}</b><span>goes back</span></header>
      <ul>{STUFF.map((s) => <li key={s} className={clsx(water.gates[s] && 'is-here')}><Dot c={COLOURS[s]} /><b>{STUFF_NAMES[s]}</b><span>{wheel && s === 'water' ? `wheel at ${water.share} %` : water.gates[s] ? 'gate open' : 'gate closed'}</span><em>{r ? `${r[s]} %` : '–'}</em></li>)}</ul>
      {wheel && <p className="mw-three"><span><small>filtered in a day</small><b>{DAY} L</b></span><span className={clsx(r && 'is-hot')}><small>lost in a day</small><b>{r ? `${lost(water.share)} L` : '?'}</b></span></p>}
      {onPump && <Pump on={onPump} run={water.run} word="Start the pump" />}
    </section>
  );
}

/** The fluids A, B and C: only what the student tested; and what is left in the model blood. */
export function FluidTable({ water, onPump }: { water: WaterHud; onPump?: () => void }) {
  return (
    <section className={clsx('mw-circuit mw-jars mw-stuff mw-fluids', water.run && 'is-on')} aria-label="The spare machine">
      <header><b>Your tests</b><span>{water.on === null ? 'no fluid chosen' : `fluid ${ABC[water.on]} in the machine`}</span></header>
      <table><thead><tr><th /><th>Glucose</th><th>Salts</th><th>Urea</th></tr></thead><tbody>
        {water.rack.map((f, i) => <tr key={ABC[i]} className={clsx(water.on === i && 'is-here')}><th>{ABC[i]}</th>{SMALL.map((s) => <td key={s}>{water.looks[i] ? <><Dot c={COLOURS[s]} off={!HOLDS[f][s]} />{HOLDS[f][s] ? 'yes' : 'no'}</> : '?'}</td>)}</tr>)}
        <tr className="is-blood"><th>Left in the blood</th>{SMALL.map((s) => <td key={s}>{water.left ? `${water.left[s]} %` : '–'}</td>)}</tr>
      </tbody></table>
      {onPump && <Pump on={onPump} run={water.run} word="Start the pump" />}
    </section>
  );
}

/** One nephron, as it is drawn in the exam: the ball in its cup, the long tube, and what goes back. */
function Nephron() {
  const up = ['water', 'glucose', 'salts'] as const;
  return (
    <svg viewBox="0 0 320 132" className="mw-nephron" role="img" aria-label="A nephron: the glomerulus in Bowman's capsule, then a long tube. Water, glucose and salts are taken back, urea leaves as urine.">
      <path d="M12 26 H30 q6 0 8 8 M12 62 H28 q8 0 10 -8" className="mw-n-blood" /><path d="M36 34 q14 -10 20 2 q6 12 -8 12 q-14 0 -10 8 q8 10 18 0 q6 -8 -4 -14" className="mw-n-blood" />
      <path d="M44 20 Q78 14 78 44 Q78 72 44 68 M78 44 H98 q8 0 8 -12 t9 -12 t9 12 v34 q0 12 9 12 t9 -12 V34 q0 -12 9 -12 t9 12 v32 q0 12 9 12 t9 -12 V40 q0 -8 8 -8 H270 V108" className="mw-n-tube" />
      {up.map((s, i) => <g key={s}><circle cx={128 + i * 44} cy="96" r="5" fill={COLOURS[s]} /><path d={`M${128 + i * 44} 84 V76`} className="mw-n-way" /><text x={128 + i * 44} y="114">{STUFF_NAMES[s]}</text></g>)}
      <text x="172" y="128" className="mw-n-word">taken back into the blood</text><circle cx="270" cy="116" r="5" fill={COLOURS.urea} /><text x="296" y="112">Urea +</text><text x="297" y="124">water</text><text x="50" y="88" className="mw-n-word">filter</text><text x="236" y="24" className="mw-n-word">long tube</text>
    </svg>
  );
}

export function WaterLearned({ water, children }: { water: WaterHud; children: React.ReactNode }) {
  return (
    <div className="mw-shade">
      <div className="mw-learned mw-air-end" role="dialog" aria-label="What you learned">
        <p className="mw-eyebrow">Mission 4 complete · Clean the water</p>
        <h1>The base can use its water again and again</h1>
        <div className="mw-two">
          <section className="mw-circuit"><header><b>One nephron of a kidney</b></header><Nephron /><p className="mw-fine">Your machine was a simple model of it. A real nephron is far smaller, and living cells do the sorting.</p></section>
          <FluidTable water={water} />
        </div>
        <ul className="mw-air-list">{LEARNED.map((l) => <li key={l.text}>{l.text}{l.fact ? <Badge id={l.fact} /> : <span className="mw-src">{l.from}</span>}</li>)}</ul>
        <p className="mw-proof">{water.tries <= 1 ? 'You chose the right fluid the first time. You understand how a kidney cleans the blood!' : `You found the right fluid after ${water.tries} tries. Every try showed you why.`}</p>
        {children}
      </div>
    </div>
  );
}
