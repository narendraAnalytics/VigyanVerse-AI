// Mission 3 "Water from ice" on the screen: the three small mirrors, the machine with its light drawn from the real numbers, the three new
// mirrors, and the page at the end. The light comes from lib/moon-mirror.ts, never from a picture.
import { clsx } from 'clsx';
import { ABC, deg, LEARNED, LOOKS, m1, m2, TESTS } from '@/lib/moon-ice';
import { at, BIG, fresh, small, SMALL_AT, trace, width, type Mirror } from '@/lib/moon-mirror';
import type { IceHud } from '@/lib/moon-store';
import { Badge } from './PowerPanel';

/** A side view: the mirror at the right, the Sun at the left. `far` = how many metres are shown in front of the mirror, `k` = pixels for one metre. */
function Light({ mirror, tilt = 0, far, k, w, h, lines, on, children }: { mirror: Mirror; tilt?: number; far: number; k: number; w: number; h: number; lines: number[]; on: boolean; children?: React.ReactNode }) {
  const x = (u: number) => w - 12 - u * k, y = (v: number) => h / 2 - v * k, half = mirror.half, edge = Array.from({ length: 9 }, (_, i) => { const v = (i / 4 - 1) * half; return trace(mirror, tilt, v, 0).hit; });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mw-light" aria-hidden>
      {on && lines.map((q) => {
        const r = trace(mirror, tilt, q * half, 0), [u, v] = r.hit, p = at(r, far);
        return (
          <g key={q}>
            <path d={`M${x(far)} ${y(v)} H${x(u)}`} className="mw-l-in" />
            {p && <path d={`M${x(u)} ${y(v)} L${x(far)} ${y(p[0])}`} className="mw-l-out" />}
          </g>
        );
      })}
      <path d={`M${edge.map(([u, v]) => `${x(u).toFixed(1)} ${y(v).toFixed(1)}`).join(' L')}`} className="mw-l-mirror" />
      {children}
    </svg>
  );
}

/** What the student saw at the three small mirrors. */
export function MirrorTable({ ice }: { ice: IceHud }) {
  return (
    <section className="mw-circuit mw-jars mw-mirrors" aria-label="Your three mirrors">
      <header><b>Your mirrors</b><span>width of the light</span></header>
      <ul>{TESTS.map((t) => {
        const seen = ice.open.includes(t.id), m = small(t.id);
        return (
          <li key={t.id} className={clsx(seen && 'is-here')}>
            <Light mirror={m} far={1.1} k={62} w={86} h={44} lines={[-0.85, -0.4, 0.4, 0.85]} on={seen} />
            <p><b>{t.name}</b><span>{t.shape}</span></p>
            <p className="mw-wide"><b>{seen ? `${Math.round(width(m, SMALL_AT) * 100)} cm` : '–'}</b><small>at {Math.round(SMALL_AT * 100)} cm</small></p>
          </li>
        );
      })}</ul>
      <p className="mw-fine">The light lines are drawn for you. On the Moon there is no air, so you cannot see a beam from the side.</p>
    </section>
  );
}

/** The machine: where the ice stands, how wide the light is there, and how warm the ice is. */
export function MachinePanel({ ice, onCover }: { ice: IceHud; onCover?: () => void }) {
  const m = ice.mirror, straight = Math.abs(ice.tilt) < 0.001, K = 60, W = 292, HT = ice.on !== null ? 92 : 104, x = W - 12 - ice.d * K, shows = ice.lit && !!m;
  return (
    <section className={clsx('mw-circuit mw-jars', ice.lit && 'is-on')} aria-label="The mirror machine">
      <header><b>{ice.on !== null ? `Mirror ${ABC[ice.on]}` : 'Big mirror'}</b><span>{ice.on !== null ? `if curved: R = ${m1(fresh('concave').R)}` : ice.lit ? 'Cover open' : 'Cover closed'}</span></header>
      <Light mirror={shows ? m! : fresh('plane')} tilt={ice.tilt} far={4} k={K} w={W} h={HT} lines={[-0.95, -0.6, -0.25, 0.25, 0.6, 0.95]} on={shows}>
        <path d={`M8 ${HT - 13} H${W - 12}`} className="mw-l-rail" />{[1, 2, 3].map((u) => <text key={u} x={W - 12 - u * K} y={HT - 1}>{u} m</text>)}
        <rect x={x - 9} y={HT / 2 - 9} width="18" height="18" rx="3" className={clsx('mw-l-ice', ice.melted > 0.02 && 'is-wet')} />
      </Light>
      <p className="mw-three">
        <span><small>ice to mirror</small><b>{m2(ice.d)}</b></span>
        <span><small>light at the box</small><b>{!shows ? '–' : straight ? `${Math.round(width(m!, ice.d) * 100)} cm` : 'misses it'}</b></span>
        <span className={clsx(ice.temp > -1 && 'is-hot')}><small>ice box</small><b>{deg(ice.temp)}</b></span>
      </p>
      <div className={clsx('mw-left mw-melt', !ice.melted && 'is-dry')} role="img" aria-label={`${Math.round(ice.melted * 100)} percent is water`}><p><b>Water</b><b>Ice</b></p><i><em style={{ width: `${ice.melted * 100}%` }} /></i></div>
      {onCover && <footer><button type="button" className={clsx('mw-switch', ice.lit && 'is-running')} disabled={ice.lit || ice.on === null} onClick={onCover}>{ice.lit ? 'The cover is open' : 'Open the cover'}<kbd>Q</kbd></button></footer>}
    </section>
  );
}

/** The new mirrors: only what the student saw in them. */
export function HelmetTable({ ice }: { ice: IceHud }) {
  return (
    <section className={clsx('mw-circuit mw-jars mw-helmets', ice.on !== null && 'is-line')} aria-label="Your helmet in the three new mirrors">
      <header><b>{ice.on !== null ? 'Helmet' : 'My helmet looks'}</b><span>from 1 m away</span></header>
      <ul>{ice.rack.map((k, i) => <li key={ABC[i]} className={clsx(ice.on === i && 'is-here')}><b>{ABC[i]}</b><i className={clsx(ice.looks[i] && `is-${k}`)} aria-hidden /><span>{ice.looks[i] ? LOOKS[k] : '?'}</span></li>)}</ul>
    </section>
  );
}

/** The drawing as in the exam: the pole P, the focus F and the middle of the ball C. */
function Rule() {
  const m: Mirror = { kind: 'concave', R: 4, half: 0.9 }, K = 62, W = 300, x = (u: number) => W - 12 - u * K;
  return (
    <Light mirror={m} far={4.4} k={K} w={W} h={132} lines={[-0.9, -0.5, 0.5, 0.9]} on>
      <path d={`M6 66 H${W - 12}`} className="mw-l-axis" />
      {([['P', 0], ['F', 2], ['C', 4]] as const).map(([t, u]) => <g key={t}><circle cx={x(u)} cy="66" r="3" className="mw-l-dot" /><text x={x(u) - (u ? 0 : 9)} y="82" className="mw-l-name">{t}</text></g>)}
      <path d={`M${x(2)} 98 H${x(0)} M${x(2)} 94 V102 M${x(0)} 94 V102`} className="mw-l-size" /><text x={x(1)} y="112">f = 2.0 m</text>
      <path d={`M${x(4)} 118 H${x(0)} M${x(4)} 114 V122 M${x(0)} 114 V122`} className="mw-l-size" /><text x={x(3)} y="113">R = 4.0 m</text>
    </Light>
  );
}

export function IceLearned({ ice, children }: { ice: IceHud; children: React.ReactNode }) {
  const row = (name: string, R: number, d: number | null) => <tr><th>{name}</th><td>{m1(R)}</td><td>{m1(R / 2)}</td><td>{d === null ? '–' : m2(d)}</td></tr>;
  return (
    <div className="mw-shade">
      <div className="mw-learned mw-air-end" role="dialog" aria-label="What you learned">
        <p className="mw-eyebrow">Mission 3 complete · Water from ice</p>
        <h1>The Moon base has water</h1>
        <div className="mw-two">
          <section className="mw-circuit"><header><b>Principal focus F</b><span>R = 2f</span></header><Rule /></section>
          <section className="mw-circuit"><header><b>Your two mirrors</b></header>
            <table className="mw-ruler"><thead><tr><th /><th>R</th><th>f = R ÷ 2</th><th>your ice</th></tr></thead><tbody>{row('First', BIG.R, ice.found)}{row('Second', fresh('concave').R, ice.again)}</tbody></table>
            <p className="mw-fine">Ice melts a little before and behind F too, because the window of the box is 14 cm wide.</p>
          </section>
        </div>
        <ul className="mw-air-list">{LEARNED.map((l) => <li key={l.text}>{l.text}{l.fact ? <Badge id={l.fact} /> : <span className="mw-src">{l.from}</span>}</li>)}</ul>
        <p className="mw-warn">Never look at the Sun, or into a mirror that reflects it. It can harm your eyes.<Badge id="sunNever" /></p>
        <p className="mw-proof">{ice.tries <= 1 ? 'You found the right mirror and the right place the first time. You understand it!' : `You found the right mirror and the right place after ${ice.tries} tries. Every try showed you why.`}</p>
        {children}
      </div>
    </div>
  );
}
