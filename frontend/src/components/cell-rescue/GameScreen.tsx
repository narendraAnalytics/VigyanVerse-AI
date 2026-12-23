'use client';

// Cell Rescue: the full-window game. The 3D world is engine.ts (loaded only when the student presses Play); this file draws
// everything flat on top of it: Tulsi Ma'am's line, the mission card, the keys, notes with their NCERT page, pause, result.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { TIME_LIMIT, cellHud, clock, closeGame, MISSIONS, ncertBadge, type FactId, type Hud, type Step } from '@/lib/cell-rescue-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { CellRescueEngine } from './engine';
import { HowSteps, KeyPanel } from './HowToPlay';
import './cell-rescue.css';

const STEPS: { id: Step; text: string }[] = [
  { id: 'swim', text: 'Swim to the ring' },
  { id: 'pore', text: 'Open the pore' },
  { id: 'materials', text: 'Bring CO₂ and water' },
  { id: 'light', text: 'Move into the light' },
  { id: 'reaction', text: 'Make glucose' },
];

/** What the student did, one line each, with the textbook page. */
const LEARNED: { text: string; fact: FactId }[] = [
  { text: 'Water made the guard cells swell, so the pore (stoma) opened.', fact: 'guardSwell' },
  { text: 'Carbon dioxide came in from the air through the pore.', fact: 'poreGas' },
  { text: 'Water from the soil came up through the xylem.', fact: 'xylemWater' },
  { text: 'Chlorophyll in the chloroplast absorbed light energy.', fact: 'absorbLight' },
  { text: 'That energy split water into hydrogen and oxygen.', fact: 'splitWater' },
  { text: 'Carbon dioxide was reduced to a carbohydrate (glucose).', fact: 'reduceCo2' },
];

export default function GameScreen() {
  const [round, setRound] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(<Round key={round} opening={round === 0} again={() => setRound((r) => r + 1)} />, document.body);
}

function Round({ opening, again }: { opening: boolean; again: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const prompt = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<CellRescueEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const reduced = useReducedMotion();
  const hud = useStore(cellHud);

  const onKey = useCallback((code: string, on: boolean) => {
    setDown((old) => {
      if (old.has(code) === on) return old;
      const next = new Set(old);
      if (on) next.add(code); else next.delete(code);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!host.current || !prompt.current) return;
    try {
      engine.current = new CellRescueEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, opening, onKey });
    } catch (e) {
      console.error('[cell-rescue] 3D could not start', e);
      cellHud.set({ phase: 'broken' });
    }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced, opening]);

  // dev only: reach a step or read the state from the console, for screenshots
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as { __cell?: unknown }).__cell = engine; }, []);

  const inPlay = hud.phase === 'play' || hud.phase === 'paused';
  return (
    <div ref={root} className="cr-root" role="dialog" aria-modal="true" aria-label="Cell Rescue, mission 1" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />

      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden>
        <kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd>
        <span>{hud.prompt}</span>
      </div>

      {hud.phase === 'leaf' && (
        <div className="cr-opening">
          <div className={clsx('cr-title is-leaf', hud.shot > 0 && 'is-gone')}>
            <p className="cr-title-small">Mission 1</p>
            <h2>First light</h2>
            <p className="cr-title-line">A leaf has lived all night on its stored starch. Help it make food again.</p>
          </div>
          {hud.shot === 1 && <p className="cr-caption">Its tiny pores are shut for the night.</p>}
          <p className="cr-skip">Press any game key to skip</p>
        </div>
      )}
      {hud.phase === 'intro' && hud.shot > 0 && <div className="cr-from-dark" aria-hidden />}
      {hud.phase === 'intro' && hud.shot === 0 && (
        <div className="cr-title">
          <p className="cr-title-small">Mission 1</p>
          <h2>First light</h2>
          <p className="cr-title-line">A leaf cell has lived all night on its stored starch. Help it make food again.</p>
          <p className="cr-title-skip">Press any game key to begin</p>
        </div>
      )}

      {inPlay && <MissionCard hud={hud} />}
      {inPlay && <Speech hud={hud} />}
      {inPlay && hud.step !== 'reaction' && <Keys hud={hud} down={down} press={(w) => engine.current?.press(w)} />}
      {inPlay && hud.event > 0 && <EventStrip event={hud.event} />}

      {hud.phase !== 'won' && hud.phase !== 'lost' && hud.phase !== 'broken' && (
        <div className="cr-tools">
          {inPlay && <TimeLeft hud={hud} />}
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}

      {hud.phase === 'paused' && (
        <Sheet title="Paused: how to play" wide>
          <div className="cr-two"><HowSteps small now={hud.step} /><KeyPanel small /></div>
          <div className="cr-row">
            <button type="button" className="cr-btn cr-btn-main" onClick={() => engine.current?.pause(false)}><Play aria-hidden /> Keep playing</button>
            <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>
            <button type="button" className="cr-btn" onClick={leave}>Leave the game</button>
          </div>
        </Sheet>
      )}
      {hud.phase === 'won' && <Result hud={hud} again={again} />}
      {hud.phase === 'lost' && <TimeUp hud={hud} again={again} />}
      {hud.phase === 'broken' && (
        <Sheet title="The 3D view could not start">
          <p>This browser or computer cannot show the 3D cell right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p>
          <div className="cr-row">
            <button type="button" className="cr-btn cr-btn-main" onClick={again}>Try again</button>
            <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
          </div>
        </Sheet>
      )}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

function leave() {
  if (document.fullscreenElement) void document.exitFullscreen();
  closeGame();
}

function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  // blur: Space belongs to the game, not to the button pressed last
  return (
    <button type="button" className="cr-tool" aria-label={label} onClick={(e) => { e.currentTarget.blur(); onClick(); }}>
      {children}<span aria-hidden className="cr-tool-name">{label}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ mission card */

function MissionCard({ hud }: { hud: Hud }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <section className="cr-card" aria-label="Mission">
      <p className="cr-card-head"><b>Mission 1</b> First light</p>
      <ol className="cr-steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}>
            <span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}
          </li>
        ))}
      </ol>
      {at >= 1 && at <= 2 && <Pore left={hud.poreLeft} right={hud.poreRight} />}
      {at === 2 && (
        <div className="cr-counts">
          <Count kind="co2" name="CO₂" n={hud.co2} />
          <Count kind="water" name="Water" n={hud.water} />
        </div>
      )}
      {at >= 1 && (
        <div className={clsx('cr-starch', hud.starch < 30 && 'is-low')}>
          <span>Stored starch</span><b>{hud.starch}%</b>
          <i aria-hidden><em style={{ transform: `scaleX(${hud.starch / 100})` }} /></i>
        </div>
      )}
    </section>
  );
}

/** The pore, drawn as in the textbook: two guard cells that fill with water and bow apart. */
function Pore({ left, right }: { left: number; right: number }) {
  const cell = (side: -1 | 1, v: number) => {
    const t = v / 100, mid = 60 + side * (6 + t * 15), end = 60 + side * 6;
    return `M${end} 8 Q${mid + side * 6} 32 ${end} 56`;
  };
  const open = Math.min(left, right) > 35;
  return (
    <div className="cr-pore">
      <svg viewBox="0 0 120 64" aria-hidden>
        {([[-1, left], [1, right]] as const).map(([side, v]) => (
          <g key={side}>
            <path d={cell(side, v)} fill="none" stroke="#2f6b3a" strokeWidth={13 + v * 0.05} strokeLinecap="round" />
            <path d={cell(side, v)} fill="none" stroke={v > 60 ? '#6fd3ee' : '#a5cf8f'} strokeWidth={9 + v * 0.05} strokeLinecap="round" />
          </g>
        ))}
      </svg>
      <p>Pore <b className={open ? 'is-open' : 'is-shut'}>{open ? 'open' : 'shut'}</b><small>guard cells {left}% and {right}% full</small></p>
    </div>
  );
}

function Count({ kind, name, n }: { kind: 'co2' | 'water'; name: string; n: number }) {
  return (
    <p className={clsx('cr-count', `is-${kind}`)}>
      <span>{name}</span>
      <span className="cr-dots" aria-hidden>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < n ? 'is-in' : undefined} />)}</span>
      <b>{n}/6</b>
    </p>
  );
}

/* ------------------------------------------------------------------ Tulsi Ma'am and the notes */

function Speech({ hud }: { hud: Hud }) {
  return (
    <div className="cr-top">
      <div className="cr-say">
        <span className="cr-face"><TeacherAvatar teacher="tulsi" size={38} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span>
        <p><small>Tulsi Ma&rsquo;am, your AI teacher</small>{hud.line}</p>
      </div>
      {hud.note && hud.event === 0 && (
        <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}>
          <p>{hud.note.text}</p>
          {hud.note.fact && <span className="cr-badge">{ncertBadge(hud.note.fact)}</span>}
        </div>
      )}
    </div>
  );
}

const EVENT_NAMES: { title: string; fact: FactId }[] = [
  { title: 'Light is absorbed', fact: 'absorbLight' },
  { title: 'Water is split', fact: 'splitWater' },
  { title: 'CO₂ becomes glucose', fact: 'reduceCo2' },
];
function EventStrip({ event }: { event: number }) {
  return (
    <ol className="cr-events">
      {EVENT_NAMES.map((e, i) => (
        <li key={e.title} className={clsx(i + 1 === event && 'is-now', i + 1 < event && 'is-done')}>
          <b>{i + 1}</b><span>{e.title}<small>{ncertBadge(e.fact)}</small></span>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ keys */

const MOVE: [string, string, string][] = [['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']];

function Keys({ hud, down, press }: { hud: Hud; down: ReadonlySet<string>; press: (what: 'act' | 'dash' | 'drop') => void }) {
  const on = (...codes: string[]) => codes.some((c) => down.has(c));
  const hold = hud.cargo;
  return (
    <div className="cr-bottom">
      <div className={clsx('cr-keys', hud.step === 'swim' && 'is-teaching')}>
        <div className="cr-wasd" aria-label="W A S D or the arrow keys: swim">
          {MOVE.map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')}>{k}</kbd>)}
        </div>
        <span className="cr-key-name">Swim</span>
        <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press('act'); }}>
          <kbd className={clsx('cr-cap cr-cap-wide', on('Space') && 'is-down', hud.prompt && 'is-ready')}>Space</kbd><span>Grab / give</span>
        </button>
        <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press('dash'); }}>
          <kbd className={clsx('cr-cap cr-cap-mid', on('ShiftLeft', 'ShiftRight') && 'is-down')}>Shift</kbd><span>Dash</span>
        </button>
        <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press('drop'); }}>
          <kbd className={clsx('cr-cap', on('KeyX') && 'is-down')}>X</kbd><span>Drop</span>
        </button>
      </div>
      <div className="cr-hold" aria-label={`Carrying ${hold.length} of 3`}>
        {[0, 1, 2].map((i) => <span key={i} className={clsx('cr-slot', hold[i] && `is-${hold[i]}`)}>{hold[i] === 'co2' ? 'CO₂' : hold[i] === 'water' ? 'H₂O' : hold[i] === 'o2' ? 'O₂' : ''}</span>)}
        <small>On board</small>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ sheets */

function Sheet({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className="cr-shade">
      <section className={clsx('cr-sheet', wide && 'is-wide')}>
        <h2 ref={ref} tabIndex={-1}>{title}</h2>
        {children}
      </section>
    </div>
  );
}

/** Counts down; it stands still until the first job starts and once the reaction runs. */
function TimeLeft({ hud }: { hud: Hud }) {
  const left = TIME_LIMIT - hud.seconds, runs = hud.step !== 'swim' && hud.step !== 'reaction';
  return (
    <span className={clsx('cr-clock', runs && left <= 60 && 'is-soon', runs && left <= 20 && 'is-last')}>
      <small>Time left</small>{clock(left)}
    </span>
  );
}

const TIPS: Partial<Record<Step, string>> = {
  pore: 'Go left to the blue xylem tube first, take 3 loads of water at once, and give 2 loads to each guard cell.',
  materials: 'Always carry 3 loads at a time, and use Shift to dash. Bring all the CO₂ first, while the pore is wide open.',
  light: 'You were almost there! Press Space beside the big chloroplast and pull it left into the sunlight.',
};

/** Time is up: what is done, what was still missing, and one tip for the next try. */
function TimeUp({ hud, again }: { hud: Hud; again: () => void }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  const jobs = STEPS.slice(1);
  return (
    <Sheet title="Time is up">
      <p>The stored starch is finished, so the cell has no food left. You completed <b>{at - 1} of {jobs.length}</b> jobs.</p>
      <ol className="cr-status">
        {jobs.map((s, i) => {
          const done = i + 1 < at, now = i + 1 === at;
          return (
            <li key={s.id} className={clsx(done && 'is-done', now && 'is-now')}>
              <span className="cr-tick" aria-hidden>{done ? <Check /> : i + 1}</span>
              <span>{s.text}{now && s.id === 'materials' && <small>CO₂ {hud.co2} of 6, water {hud.water} of 6</small>}{now && s.id === 'pore' && <small>guard cells {hud.poreLeft}% and {hud.poreRight}% full</small>}</span>
              <b>{done ? 'Done' : now ? 'Stopped here' : 'Not reached'}</b>
            </li>
          );
        })}
      </ol>
      <p className="cr-lost-line">Wrong moves: {hud.wrong}</p>
      {TIPS[hud.step] && <p className="cr-lost-tip"><b>Next time:</b> {TIPS[hud.step]}</p>}
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Try again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

function Result({ hud, again }: { hud: Hud; again: () => void }) {
  const next = MISSIONS[1];
  const why = [
    { ok: true, text: 'Glucose made' },
    { ok: hud.wrong <= 1, text: hud.wrong === 0 ? 'No wrong moves' : `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''} (1 or none for the star)` },
    { ok: hud.stars === 3 || (hud.stars === 2 && hud.wrong > 1), text: 'At least 40% starch left' },
  ];
  return (
    <Sheet title="The cell can feed itself again" wide>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>
        {[0, 1, 2].map((i) => <Star key={i} className={clsx(why[i].ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}
      </div>
      <ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}<li className="is-ok">Time used {clock(hud.seconds)}</li></ul>
      <p className="cr-equation" aria-label="6 carbon dioxide plus 12 water, with chlorophyll and sunlight, gives glucose plus 6 oxygen plus 6 water">
        <span>6CO₂ + 12H₂O</span>
        <span className="cr-equation-arrow"><small>chlorophyll</small><i aria-hidden /><small>sunlight</small></span>
        <span><b>C₆H₁₂O₆</b> + 6O₂ + 6H₂O</span>
      </p>
      <h3>What you just did</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.fact}><span>{l.text}</span><span className="cr-badge">{ncertBadge(l.fact)}</span></li>)}</ol>
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Play again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
        <span className="cr-next">Next, coming soon: Mission {next.id}, {next.title}</span>
      </div>
    </Sheet>
  );
}
