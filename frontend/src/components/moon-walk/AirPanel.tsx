// Job 2 "Clean air" on the screen: the three jars with the student's own numbers, and the page at the end of part 1.
import { clsx } from 'clsx';
import { ArrowRight, Wind } from 'lucide-react';
import { JARS, pct, type JarId } from '@/lib/moon-air';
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
      {onPump && <footer><button type="button" className={clsx('mw-switch', air.run && 'is-running')} disabled={!!air.run} onClick={onPump}><Wind />{air.run ? 'The pump is running' : 'Run the pump'}<kbd>Q</kbd></button></footer>}
    </section>
  );
}

export function AirLearned({ air, children }: { air: AirHud; children: React.ReactNode }) {
  return (
    <div className="mw-shade">
      <div className="mw-learned mw-air-end" role="dialog" aria-label="What you learned">
        <p className="mw-eyebrow">Mission 2 · Part 1 complete</p>
        <h1>A base takes carbon dioxide out of the air</h1>
        <JarTable air={air} />
        <ul className="mw-air-list">
          <li>Carbon dioxide is acidic, so it reacts with a base<Badge id="co2Acidic" /></li>
          <li>Base + carbon dioxide → salt + water<Badge id="co2Base" /></li>
          <li>The milky white is calcium carbonate, a new solid<Badge id="limeWall" /></li>
        </ul>
        <p className="mw-proof">Next: fit a filter that holds a base into the air cleaner.</p>
        {children}
      </div>
    </div>
  );
}
