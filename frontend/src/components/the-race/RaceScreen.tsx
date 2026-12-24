'use client';

// The race (mission 3): the full-window game. The 3D world is engine.ts; this file draws everything flat on top of it, in the same
// style as missions 1 and 2 (cell-rescue.css), plus the small running track at the top (race.css).
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { clock, gameDrawn, ncertBadge, type FactId } from '@/lib/cell-rescue-store';
import { ATP_LOADS, CO2_LOADS, O2_EACH, O2_LOADS, RACE_STAR_LEFT, RACE_STAR_WRONG, RACE_TIME, raceHud, type Cargo, type RaceHud, type RaceStep } from '@/lib/race-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { HowSteps, KeyPanel } from '../cell-rescue/HowToPlay';
import { leave, Sheet, Tool } from '../cell-rescue/parts';
import { RaceEngine } from './engine';
import '../cell-rescue/cell-rescue.css';
import './race.css';

const STEPS: { id: RaceStep; text: string }[] = [
  { id: 'blood', text: 'Meet the blood' },
  { id: 'glucose', text: 'Break the glucose' },
  { id: 'mito', text: 'Feed the mitochondrion' },
  { id: 'atp', text: 'Charge the ATP' },
  { id: 'win', text: 'Win the race' },
];

export default function RaceScreen() {
  const [round, setRound] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  // the opening on the track plays once per visit, not on "Start again"
  return createPortal(<Round key={round} opening={round === 0} again={() => setRound((r) => r + 1)} />, document.body);
}

function Round({ again, opening }: { again: () => void; opening: boolean }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const engine = useRef<RaceEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const reduced = useReducedMotion();
  const hud = useStore(raceHud);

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
      engine.current = new RaceEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, opening, onKey });
    } catch (e) {
      console.error('[the-race] 3D could not start', e);
      raceHud.set({ phase: 'broken' }); gameDrawn();
    }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced, opening]);

  // dev only: read the state from the console, for screenshots
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as { __race?: unknown }).__race = engine; }, []);

  const inPlay = hud.phase === 'play' || hud.phase === 'paused' || hud.phase === 'finish';
  return (
    <div ref={root} className="cr-root is-race" role="dialog" aria-modal="true" aria-label="The Race, mission 3" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />

      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden>
        <kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd>
        <span>{hud.prompt}</span>
      </div>

      {hud.phase === 'shoes' && (
        <div className="cr-opening">
          <div className={clsx('cr-title is-leaf rc-title', hud.shot > 0 && 'is-gone')}>
            <p className="cr-title-small">Mission 3</p>
            <h2>The Race</h2>
            <p className="cr-title-line">Every step needs energy. Go inside a leg muscle and keep the runner running.</p>
          </div>
          {hud.shot === 1 && <p className="cr-caption">With every step, this muscle pulls.</p>}
          <p className="cr-skip">Press any game key to skip</p>
        </div>
      )}
      {hud.phase === 'intro' && hud.shot > 0 && <div className="cr-from-dark rc-from-dark" aria-hidden />}
      {hud.phase === 'intro' && hud.shot === 0 && (
        <div className="cr-title">
          <p className="cr-title-small">Mission 3</p>
          <h2>The Race</h2>
          <p className="cr-title-line">Every step needs energy. Keep the runner running.</p>
          <p className="cr-title-skip">Press any game key to begin</p>
        </div>
      )}

      {inPlay && <MissionCard hud={hud} />}
      {inPlay && (
        <div className="cr-top">
          <Track hud={hud} />
          <div className="cr-say">
            <span className="cr-face"><TeacherAvatar teacher="tulsi" size={38} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span>
            <p><small>Tulsi Ma&rsquo;am, your AI teacher</small>{hud.line}</p>
          </div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{ncertBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && <Keys hud={hud} down={down} press={(w) => engine.current?.press(w)} />}

      {hud.phase !== 'broken' && hud.phase !== 'lost' && hud.phase !== 'won' && (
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
          <div className="cr-two"><HowSteps small mission={3} now={hud.step} /><KeyPanel small /></div>
          <div className="cr-row">
            <button type="button" className="cr-btn cr-btn-main" onClick={() => engine.current?.pause(false)}><Play aria-hidden /> Keep playing</button>
            <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>
            <button type="button" className="cr-btn" onClick={leave}>Leave the game</button>
          </div>
        </Sheet>
      )}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'lost' && <TimeUp hud={hud} again={again} />}
      {hud.phase === 'broken' && (
        <Sheet title="The 3D view could not start">
          <p>This browser or computer cannot show the muscle cell right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p>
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

/** The race outside: a drawn runner on a small red track. More energy in the cell = faster legs. */
function Track({ hud }: { hud: RaceHud }) {
  const word = hud.pace > 0.75 ? 'Fast' : hud.pace > 0.45 ? 'Running' : 'Slow: needs energy';
  return (
    <div className="rc-track" style={{ '--step': `${(1.15 - hud.pace * 0.7).toFixed(2)}s`, '--far': hud.far } as CSSProperties} role="img" aria-label={`The runner: ${word}, ${Math.round(hud.far * 100)}% of the race`}>
      <div className="rc-lanes" aria-hidden><i /><i /><b className="rc-finish" />
        <span className="rc-runner"><Runner /></span>
      </div>
      <p aria-hidden><span>Runner</span><b>{word}</b></p>
    </div>
  );
}

function Runner() {
  const limb = (cls: string, x: number, y: number, a: number, b: number, w: number) => (
    <g className={cls} style={{ transformOrigin: `${x}px ${y}px` }}>
      <path d={`M${x} ${y} V${y + a}`} strokeWidth={w} />
      <g className="rc-low" style={{ transformOrigin: `${x}px ${y + a}px` }}><path d={`M${x} ${y + a} V${y + a + b}${cls.includes('leg') ? ` h4.5` : ''}`} strokeWidth={w - 0.8} /></g>
    </g>
  );
  return (
    <svg viewBox="0 0 44 48" aria-hidden>
      <g className="rc-bob" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <g opacity="0.62">{limb('rc-arm is-b', 24, 15, 7, 7, 3.4)}{limb('rc-leg is-b', 20.5, 27, 8.5, 9, 4.4)}</g>
        <path d="M24.6 14.5 L20.8 27" strokeWidth="6.4" stroke="#ef8a2c" />
        <circle cx="27.6" cy="7" r="4.4" fill="currentColor" stroke="none" />
        {limb('rc-leg', 20.5, 27, 8.5, 9, 4.6)}{limb('rc-arm', 24, 15, 7, 7, 3.4)}
      </g>
    </svg>
  );
}

function MissionCard({ hud }: { hud: RaceHud }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <section className="cr-card" aria-label="Mission">
      <p className="cr-card-head"><b>Mission 3</b> The Race</p>
      <ol className="cr-steps">
        {STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}
      </ol>
      {hud.step === 'blood' && (
        // the names appear only once the student has found the right ones
        <div className="cr-counts">
          <Count cls="is-food" name={hud.glucose ? 'Glucose' : 'Food'} n={hud.glucose} of={1} />
          <Count cls="is-o2" name={hud.o2 ? 'Oxygen' : 'Gas'} n={hud.o2} of={O2_LOADS} />
        </div>
      )}
      {hud.step === 'mito' && (
        // the gas has no row until the student meets it: a full list would give the answer away
        <div className="cr-counts rc-inside">
          <p>Inside the mitochondrion</p>
          <Count cls="is-food" name="Pyruvate" n={hud.mito.pyruvate} of={1} />
          {hud.mito.gas > 0 && <Count cls="is-o2" name={hud.mito.gas > 1 ? 'Oxygen' : 'A gas'} n={hud.mito.o2} of={O2_EACH} />}
          <Count cls="is-energy" name="Broken down" n={hud.mito.broken} of={2} />
        </div>
      )}
      {hud.step === 'atp' && <div className="cr-counts"><Count cls="is-energy" name="ATP charged" n={hud.atp} of={ATP_LOADS} /></div>}
      {hud.step === 'win' && (
        <div className="cr-counts">
          <Count cls="is-energy" name="ATP used" n={hud.used} of={ATP_LOADS} />
          <Count cls="is-waste" name="CO₂ cleared" n={hud.out} of={CO2_LOADS} />
        </div>
      )}
    </section>
  );
}

const SLOT: Record<Cargo, string> = { pyruvate: 'Pyruvate', adp: 'ADP', phosphate: 'P', atp: 'ATP', glucose: 'Glucose', o2: 'O₂', co2: 'CO₂', urea: 'Urea' };

function Count({ cls, name, n, of }: { cls: string; name: string; n: number; of: number }) {
  return (
    <p className={clsx('cr-count', cls)}>
      <span>{name}</span>
      <span className="cr-dots" aria-hidden>{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'is-in' : undefined} />)}</span>
      <b>{n}/{of}</b>
    </p>
  );
}

function TimeLeft({ hud }: { hud: RaceHud }) {
  const left = RACE_TIME - hud.seconds, runs = hud.phase !== 'finish';
  return <span className={clsx('cr-clock', runs && left <= 60 && 'is-soon', runs && left <= 20 && 'is-last')}><small>Time left</small>{clock(left)}</span>;
}

/** The five things the student did, each with its textbook page. */
const LEARNED: { text: string; fact: FactId }[] = [
  { text: 'The blood brought glucose in its plasma, and oxygen on its red blood cells.', fact: 'redOxygen' },
  { text: 'In the cytoplasm, one glucose became two pyruvates.', fact: 'glucoseBreak' },
  { text: 'In the mitochondrion, with oxygen, pyruvate became carbon dioxide and water.', fact: 'pyruvateCo2' },
  { text: 'The energy that came out made ATP from ADP and phosphate.', fact: 'atpMake' },
  { text: 'The muscle used the ATP to pull.', fact: 'atpMuscle' },
];

function Won({ hud, again }: { hud: RaceHud; again: () => void }) {
  const why = [
    { ok: true, text: 'The runner won the race' },
    { ok: hud.wrong <= RACE_STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > RACE_STAR_WRONG ? ` (${RACE_STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' },
    { ok: RACE_TIME - hud.seconds >= RACE_STAR_LEFT, text: 'At least 1 minute left' },
  ];
  return (
    <Sheet title="You won the race!" wide>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>
        {why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}
      </div>
      <ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}<li className="is-ok">Time used {clock(hud.seconds)}</li></ul>
      <p className="cr-equation" aria-label="Glucose plus 6 oxygen gives 6 carbon dioxide plus 6 water plus energy"><span>C₆H₁₂O₆ + 6O₂</span><span className="cr-equation-arrow"><small>in the cell</small><i aria-hidden /><small>respiration</small></span><span>6CO₂ + 6H₂O + energy</span></p>
      <h3>What you just did</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.fact}><span>{l.text}</span><span className="cr-badge">{ncertBadge(l.fact)}</span></li>)}</ol>
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Play again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

/** The five minutes are over: what is done, where it stopped, one tip, and a kind word (owner 2026-12-24). */
function TimeUp({ hud, again }: { hud: RaceHud; again: () => void }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <Sheet title="Time is up. So close!">
      <p>The race is over, and the muscle did not get enough energy. You completed <b>{at} of {STEPS.length}</b> jobs.</p>
      <ol className="cr-status">
        {STEPS.map((s, i) => (
          <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')}>
            <span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>
            <span>{s.text}{i === at && s.id === 'blood' && <small>food {hud.glucose} of 1, gas {hud.o2} of {O2_LOADS}</small>}{i === at && s.id === 'mito' && <small>{hud.mito.broken} of 2 pyruvates broken down</small>}{i === at && s.id === 'atp' && <small>{hud.atp} of {ATP_LOADS} ATP charged</small>}{i === at && s.id === 'win' && <small>ATP used {hud.used} of {ATP_LOADS}, CO₂ cleared {hud.out} of {CO2_LOADS}</small>}</span>
            <b>{i < at ? 'Done' : i === at ? 'Stopped here' : 'Not reached'}</b>
          </li>
        ))}
      </ol>
      <p className="cr-lost-line">Wrong moves: {hud.wrong}</p>
      {hud.step === 'blood' && <p className="cr-lost-tip"><b>Next time:</b> Carry 3 loads at a time, and hold Space inside the cell to give them all.</p>}
      {hud.step === 'glucose' && <p className="cr-lost-tip"><b>Next time:</b> Ask yourself: can a big glucose go into the mitochondrion, or must it be broken first? Then count the carbon atoms.</p>}
      {hud.step === 'mito' && <p className="cr-lost-tip"><b>Next time:</b> {hud.mito.gas > 1 ? 'Carry 3 loads on every trip, and hold Space at the mitochondrion to put them all in.' : 'The mitochondrion cannot work on pyruvate alone. Think of the gas you took from the red blood cells.'}</p>}
      {hud.step === 'atp' && <p className="cr-lost-tip"><b>Next time:</b> {hud.atp ? 'Pick up the next two parts on your way back, so that no trip is empty.' : 'ATP is made of two parts. Take both, then go where the energy is.'}</p>}
      {hud.step === 'win' && <p className="cr-lost-tip"><b>Next time:</b> Carry 3 loads on every trip. Energy goes to what must pull, and waste goes to what can carry it away.</p>}
      <p className="cr-cheer">Good try! You know the way now, so the next race will be faster. Try again?</p>
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Try again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

const MOVE: [string, string, string][] = [['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']];

function Keys({ hud, down, press }: { hud: RaceHud; down: ReadonlySet<string>; press: (what: 'act' | 'dash' | 'drop') => void }) {
  const on = (...codes: string[]) => codes.some((c) => down.has(c));
  const key = (what: 'act' | 'dash' | 'drop', cap: string, name: string, cls: string, ...codes: string[]) => (
    <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press(what); }}>
      <kbd className={clsx('cr-cap', cls, on(...codes) && 'is-down', what === 'act' && hud.prompt && 'is-ready')}>{cap}</kbd><span>{name}</span>
    </button>
  );
  return (
    <div className="cr-bottom">
      <div className="cr-keys">
        <div className="cr-wasd" aria-label="W A S D or the arrow keys: move">
          {MOVE.map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')}>{k}</kbd>)}
        </div>
        <span className="cr-key-name">Move</span>
        {key('act', 'Space', 'Take / give', 'cr-cap-wide', 'Space')}
        {key('dash', 'Shift', 'Dash', 'cr-cap-mid', 'ShiftLeft', 'ShiftRight')}
        {key('drop', 'X', 'Drop', '', 'KeyX')}
      </div>
      <div className="cr-hold" aria-label={`Carrying ${hud.cargo.length} of 3`}>
        {[0, 1, 2].map((i) => { const k = hud.cargo[i]; return <span key={i} className={clsx('cr-slot', k && `is-${k}`)}>{k ? SLOT[k] : ''}</span>; })}
        <small>On board</small>
      </div>
    </div>
  );
}
