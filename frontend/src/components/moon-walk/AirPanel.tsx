// Job 2 "Clean air" on the screen: the three jars with the student's own numbers, the filter in the air cleaner, the litmus
// papers, and the page at the end.
import { clsx } from 'clsx';
import { ArrowRight, Fan, Wind } from 'lucide-react';
import { FILTERS, JARS, LETTERS, litmus, pct, type JarId, type Paper } from '@/lib/moon-air';
import type { AirHud } from '@/lib/moon-store';
import { Badge } from './PowerPanel';

/** A small jar: clear, or milky after the test of the base. */
const Icon = ({ id, on, milky }: { id: JarId; on: boolean; milky: boolean }) => (
  <svg viewBox="0 0 34 46" className={clsx('mw-jar', on && 'is-on', milky && 'is-milky')} aria-hidden>
    <rect x="8" y="2" width="18" height="6" rx="2" className="mw-j-cap" /><rect x="5" y="8" width="24" height="35" rx="5" className="mw-j-glass" /><rect x="7" y="18" width="20" height="23" rx="3.5" className="mw-j-water" />
    <path d="M16 5 V36" className="mw-j-tube" />{on && [0, 1, 2].map((i) => <circle key={`${id}${i}`} cx={13 + i * 4} cy="36" r="1.7" className="mw-j-bub" style={{ animationDelay: `${i * 0.27}s` }} />)}
  </svg>
);

export function JarTable({ air, onPump }: { air: AirHud; onPump?: () => void }) {
  return (
    <section className="mw-circuit mw-jars" aria-label="Your three tests">
      <header><b>Your tests</b><span>carbon dioxide (CO₂)</span></header>
      <ul>
        {JARS.map((j) => {
          const on = air.run === j.id, t = on ? air.live : air.tests[j.id] ?? null;
          return (
            <li key={j.id} className={clsx(air.hose === j.id && 'is-here', on && 'is-on')}>
              <Icon id={j.id} on={on} milky={j.id === 'base' && (!!air.tests.base || (on && t !== null && t.out !== null && t.out < t.into * 0.6))} />
              <p><b>{j.kind}</b><span>{j.name}</span></p>
              <p className="mw-in-out"><span><small>in</small>{t ? pct(t.into) : '–'}</span><ArrowRight aria-hidden /><span><small>out</small>{t && t.out !== null ? pct(t.out) : '–'}</span></p>
            </li>
          );
        })}
      </ul>
      {air.step === 'fit' && <p className="mw-names"><small>The filters hold</small>{air.rack.map((k) => <b key={k} className={clsx(air.hold === k && 'is-held')}>{FILTERS[k]}</b>)}</p>}
      {onPump && <footer><button type="button" className={clsx('mw-switch', air.run && 'is-running')} disabled={!!air.run} onClick={onPump}><Wind />{air.run ? 'The pump is running' : 'Run the pump'}<kbd>Q</kbd></button></footer>}
    </section>
  );
}

/** The filter in the air cleaner: the air that goes in and comes out, and the base that turns into a salt. */
export function FilterPanel({ air, onFan }: { air: AirHud; onFan?: () => void }) {
  const f = air.fan, name = air.slot === null ? 'No filter' : air.secret ? `Filter ${LETTERS[air.rack.indexOf(air.slot)]}` : FILTERS[air.slot], left = f?.left ?? null;
  return (
    <section className={clsx('mw-circuit mw-jars', f?.on && 'is-on')} aria-label="The air cleaner">
      <header><b>Air cleaner</b><span>{f?.on ? 'Fan on' : 'Fan off'}</span></header>
      <ul><li className="is-here">
        <p><b>{name}</b><span>carbon dioxide (CO₂)</span></p>
        <p className="mw-in-out"><span><small>in</small>{f ? pct(f.into) : '–'}</span><ArrowRight aria-hidden /><span><small>out</small>{f ? pct(f.out) : '–'}</span></p>
      </li></ul>
      {left !== null && <div className="mw-left" role="img" aria-label={`${Math.round(left * 100)} percent of the base is left`}><p><b>Base left</b><b>Salt made</b></p><i><em style={{ width: `${left * 100}%` }} /></i></div>}
      {onFan && <footer><button type="button" className={clsx('mw-switch', f?.on && 'is-running')} disabled={!!f?.on} onClick={onFan}><Fan />{f?.on ? 'The fan is running' : 'Start the fan'}<kbd>Q</kbd></button></footer>}
    </section>
  );
}

const Strip = ({ kind, paper, done }: { kind: JarId; paper: Paper; done: boolean }) => (
  <span className="mw-litmus"><i className={clsx(`is-${paper}`, done && `to-${litmus(kind, paper)}`)} aria-hidden /><small>{done ? (litmus(kind, paper) === paper ? `stayed ${paper}` : `turned ${litmus(kind, paper)}`) : 'not tested'}</small></span>
);
/** What the student saw in each beaker: only the colours, never what they mean. */
export function LitmusTable({ air }: { air: AirHud }) {
  return (
    <section className="mw-circuit mw-jars mw-papers" aria-label="Your litmus tests">
      <header><b>Your papers</b><span>red · blue litmus</span></header>
      <ul>{air.rack.map((k, i) => <li key={LETTERS[i]} className={clsx(air.hold === k && 'is-here')}><b>{LETTERS[i]}</b><Strip kind={k} paper="red" done={!!air.dips[k]?.red} /><Strip kind={k} paper="blue" done={!!air.dips[k]?.blue} /></li>)}</ul>
    </section>
  );
}

export function AirLearned({ air, children }: { air: AirHud; children: React.ReactNode }) {
  return (
    <div className="mw-shade">
      <div className="mw-learned mw-air-end" role="dialog" aria-label="What you learned">
        <p className="mw-eyebrow">Mission 2 complete · Clean air</p>
        <h1>The Moon base has clean air again</h1>
        <div className="mw-two"><JarTable air={air} /><LitmusTable air={air} /></div>
        <ul className="mw-air-list">
          <li>Carbon dioxide is acidic, so it reacts with a base<Badge id="co2Acidic" /></li>
          <li>Base + carbon dioxide → salt + water. When all the base has become a salt, the filter is used up<Badge id="co2Base" /></li>
          <li>An acid turns blue litmus red. A base turns red litmus blue<Badge id="litmus" /></li>
          <li>Real spacecraft did this too: Apollo used filters with lithium hydroxide<span className="mw-src">NASA</span></li>
        </ul>
        <p className="mw-proof">{air.tries <= 1 ? 'You found the new filter right the first time, and you proved it. You understand it!' : `You found the new filter after ${air.tries} tries. Every try showed you why.`}</p>
        {children}
      </div>
    </div>
  );
}
