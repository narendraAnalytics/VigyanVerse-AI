'use client';

// Oxygen Zero (mission 2): the full-window game. The 3D world is engine.ts; this file draws everything flat on top of it, in the
// same style as mission 1 (cell-rescue.css): Bindu Ma'am's line, the mission card, the keys, pause and the end sheets.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { clock, gameDrawn, ncertBadge, type FactId } from '@/lib/cell-rescue-store';
import { AIR_TIME, ENGINE_LOADS, ICE_NEED, O2_NEED, oxygenHud, STAR_LEFT, STAR_WRONG, type OxygenHud, type OxygenStep } from '@/lib/oxygen-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { HowSteps, KeyPanel } from '../cell-rescue/HowToPlay';
import { leave, Sheet, Tool } from '../cell-rescue/parts';
import { OxygenEngine } from './engine';
import '../cell-rescue/cell-rescue.css';

const STEPS: { id: OxygenStep; text: string }[] = [
  { id: 'ice', text: 'Collect the ice' },
  { id: 'power', text: 'Switch on the splitter' },
  { id: 'split', text: 'Split the water' },
  { id: 'pipe', text: 'Choose the right pipe' },
  { id: 'home', text: 'Fly home' },
];

/** What the student did, one line each, with the textbook page. */
const LEARNED: { text: string; fact: FactId }[] = [
  { text: 'Acid made ions in the water, so the current could flow.', fact: 'acidIons' },
  { text: 'Electricity split water into hydrogen and oxygen.', fact: 'electrolysis' },
  { text: 'You got twice as much hydrogen as oxygen.', fact: 'gasVolume' },
  { text: 'A test flame can show which gas is which.', fact: 'candleTest' },
  { text: 'Hydrogen and oxygen joined and became water again: a combination reaction.', fact: 'waterForms' },
  { text: 'Burning hydrogen gave out heat: an exothermic reaction.', fact: 'heatOut' },
];
/** Time is up: where the student stood, and one tip that does not give the answer away. */
const LOST: Record<OxygenStep, { at: (h: OxygenHud) => string; tip: string }> = {
  ice: { at: (h) => `You brought ${h.ice} of ${ICE_NEED} loads of ice.`, tip: 'carry 3 loads at a time, and start to brake before you reach the blue ring.' },
  power: { at: () => 'The water was in the splitter, but no current was flowing yet.', tip: 'join both rods, switch on, then think: what makes ions in water?' },
  split: { at: (h) => `You made ${h.o2} of ${O2_NEED} O₂.`, tip: 'carry 3 atoms at a time, and remember which rod pulls which atom.' },
  pipe: { at: () => 'The oxygen was ready, but the hose was not joined yet.', tip: 'count the lines on the tubes. Which gas do 2 H₂O make more of?' },
  home: { at: () => 'The crew can breathe, but the ship did not start in time.', tip: 'think of the gases you got from water. Burn them in the same amounts.' },
};

export default function OxygenScreen() {
  const [round, setRound] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body);
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const engine = useRef<OxygenEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const reduced = useReducedMotion();
  const hud = useStore(oxygenHud);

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
      engine.current = new OxygenEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, onKey });
    } catch (e) {
      console.error('[oxygen-zero] 3D could not start', e);
      oxygenHud.set({ phase: 'broken' }); gameDrawn();
    }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced]);

  // dev only: read the state from the console, for screenshots
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as { __oxygen?: unknown }).__oxygen = engine; }, []);

  const inPlay = hud.phase === 'play' || hud.phase === 'paused';
  return (
    <div ref={root} className="cr-root is-space" role="dialog" aria-modal="true" aria-label="Oxygen Zero, mission 2" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />
      <div className={clsx('cr-dive', hud.fade && 'is-on')} aria-hidden />

      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden>
        <kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd>
        <span>{hud.prompt}</span>
      </div>

      {hud.phase === 'intro' && (
        <div className="cr-title">
          <p className="cr-title-small">Mission 2</p>
          <h2>Oxygen Zero</h2>
          <p className="cr-title-line">The station is losing its air. Make oxygen before it runs out.</p>
          <p className="cr-title-skip">Press any game key to begin</p>
        </div>
      )}

      {inPlay && <MissionCard hud={hud} />}
      {inPlay && (
        <div className="cr-top">
          <div className="cr-say">
            <span className="cr-face"><TeacherAvatar teacher="bindu" size={38} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span>
            <p><small>Bindu Ma&rsquo;am, your AI teacher</small>{hud.line}</p>
          </div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{ncertBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && !hud.riding && <Keys hud={hud} down={down} press={(w) => engine.current?.press(w)} />}

      {(inPlay || hud.phase === 'intro') && (
        <div className="cr-tools">
          {inPlay && <TimeLeft seconds={hud.seconds} />}
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}

      {hud.phase === 'paused' && (
        <Sheet title="Paused: how to play" wide>
          <div className="cr-two"><HowSteps small mission={2} now={hud.step} /><KeyPanel small /></div>
          <div className="cr-row">
            <button type="button" className="cr-btn cr-btn-main" onClick={() => engine.current?.pause(false)}><Play aria-hidden /> Keep playing</button>
            <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>
            <button type="button" className="cr-btn" onClick={leave}>Leave the game</button>
          </div>
        </Sheet>
      )}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'lost' && (
        <Sheet title="Time is up. So close!">
          <p>{hud.step === 'home' ? 'The station flew past your landing place.' : 'The station has no air left.'} {LOST[hud.step].at(hud)}</p>
          <p className="cr-lost-tip"><b>Next time:</b> {LOST[hud.step].tip}</p>
          <p className="cr-cheer">Good try! You know the way now, so the next flight will be faster. Try again?</p>
          <Ends again={again} word="Try again" />
        </Sheet>
      )}
      {hud.phase === 'broken' && (
        <Sheet title="The 3D view could not start">
          <p>This browser or computer cannot show the space station right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p>
          <Ends again={again} word="Try again" />
        </Sheet>
      )}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

function Won({ hud, again }: { hud: OxygenHud; again: () => void }) {
  const why = [
    { ok: true, text: 'You flew home' },
    { ok: hud.wrong <= STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > STAR_WRONG ? ` (${STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' },
    { ok: AIR_TIME - hud.seconds >= STAR_LEFT, text: `At least ${STAR_LEFT / 60} minutes left` },
  ];
  return (
    <Sheet title="Everyone is safe, and you are going home" wide>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>
        {why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}
      </div>
      <ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}<li className="is-ok">Time used {clock(hud.seconds)}</li></ul>
      <div className="cr-round-trip">
        <p className="cr-equation" aria-label="2 water, with electricity, gives 2 hydrogen plus oxygen"><span>2H₂O</span><span className="cr-equation-arrow"><small>electricity</small><i aria-hidden /><small>energy goes in</small></span><span>2H₂ + O₂</span></p>
        <p className="cr-equation" aria-label="2 hydrogen plus oxygen, with a spark, gives 2 water"><span>2H₂ + O₂</span><span className="cr-equation-arrow"><small>spark</small><i aria-hidden /><small>energy comes out</small></span><span>2H₂O</span></p>
      </div>
      <h3>What you just did</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.fact}><span>{l.text}</span><span className="cr-badge">{ncertBadge(l.fact)}</span></li>)}</ol>
      <Ends again={again} word="Play again" />
    </Sheet>
  );
}

function Ends({ again, word }: { again: () => void; word: string }) {
  return (
    <div className="cr-row">
      <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> {word}</button>
      <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
    </div>
  );
}

function TimeLeft({ seconds }: { seconds: number }) {
  const left = AIR_TIME - seconds;
  return <span className={clsx('cr-clock', left <= 60 && 'is-soon', left <= 20 && 'is-last')}><small>Time left</small>{clock(left)}</span>;
}

function MissionCard({ hud }: { hud: OxygenHud }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <section className="cr-card" aria-label="Mission">
      <p className="cr-card-head"><b>Mission 2</b> Oxygen Zero</p>
      <ol className="cr-steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}>
            <span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}
          </li>
        ))}
      </ol>
      <div className="cr-counts">
        {hud.step === 'split' ? <>
          <p className="cr-count"><span>H₂O split</span><span /><b>{hud.split}</b></p>
          <p className="cr-count"><span>H₂ made</span><span /><b>{hud.h2}</b></p>
          <p className="cr-count is-o2">
            <span>O₂ made</span>
            <span className="cr-dots" aria-hidden>{Array.from({ length: O2_NEED }, (_, i) => <i key={i} className={i < hud.o2 ? 'is-in' : undefined} />)}</span>
            <b>{hud.o2}/{O2_NEED}</b>
          </p>
        </> : hud.step === 'pipe' ? <>
          <p className="cr-count is-flame">
            <span>Gas tested</span>
            <span className="cr-dots" aria-hidden>{[0, 1].map((i) => <i key={i} className={i < hud.tested ? 'is-in' : undefined} />)}</span>
            <b>{hud.tested}/2</b>
          </p>
          <p className={clsx('cr-lamp', hud.piped && 'is-lit')}><i aria-hidden />{hud.piped ? 'Oxygen flows to the crew' : 'No oxygen for the crew yet'}</p>
        </> : hud.step === 'home' ? <>
          <p className="cr-count is-engine">
            <span>Engine loads</span>
            <span className="cr-dots" aria-hidden>{Array.from({ length: ENGINE_LOADS }, (_, i) => <i key={i} className={clsx(hud.engine[i] && 'is-in', hud.engine[i] === 'O' && 'is-red')} />)}</span>
            <b>{hud.engine.length}/{ENGINE_LOADS}</b>
          </p>
          <p className={clsx('cr-lamp', hud.riding && 'is-lit')}><i aria-hidden />{hud.riding ? 'The engine burns' : 'The engine is off'}</p>
        </> : hud.step !== 'ice' ? <>
          <p className="cr-count is-cable">
            <span>Cables</span>
            <span className="cr-dots" aria-hidden>{[0, 1].map((i) => <i key={i} className={i < hud.cables ? 'is-in' : undefined} />)}</span>
            <b>{hud.cables}/2</b>
          </p>
          <p className={clsx('cr-lamp', hud.current && 'is-lit')}><i aria-hidden />{hud.current ? 'Current flows' : 'No current yet'}</p>
        </> : <p className="cr-count is-water">
          <span>Ice</span>
          <span className="cr-dots" aria-hidden>{Array.from({ length: ICE_NEED }, (_, i) => <i key={i} className={i < hud.ice ? 'is-in' : undefined} />)}</span>
          <b>{hud.ice}/{ICE_NEED}</b>
        </p>}
      </div>
      <div className={clsx('cr-starch', hud.air < 30 && 'is-low')}>
        <span>Air in the station</span><b>{hud.air}%</b>
        <i aria-hidden><em style={{ transform: `scaleX(${hud.air / 100})` }} /></i>
      </div>
    </section>
  );
}

const HOLDS = { '+': '+', '-': '−', acid: 'Acid', glucose: 'Glucose', alcohol: 'Alcohol', hose: 'Hose', flame: 'Flame' };
const MOVE: [string, string, string][] = [['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']];

function Keys({ hud, down, press }: { hud: OxygenHud; down: ReadonlySet<string>; press: (what: 'act' | 'dash' | 'drop') => void }) {
  const on = (...codes: string[]) => codes.some((c) => down.has(c));
  const key = (what: 'act' | 'dash' | 'drop', cap: string, name: string, cls: string | false, ...codes: string[]) => (
    <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press(what); }}>
      <kbd className={clsx('cr-cap', cls, on(...codes) && 'is-down', what === 'act' && hud.prompt && 'is-ready')}>{cap}</kbd><span>{name}</span>
    </button>
  );
  return (
    <div className="cr-bottom">
      <div className={clsx('cr-keys', hud.seconds < 6 && 'is-teaching')}>
        <div className="cr-wasd" aria-label="W A S D or the arrow keys: move">
          {MOVE.map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')}>{k}</kbd>)}
        </div>
        <span className="cr-key-name">Move</span>
        {key('act', 'Space', hud.step === 'ice' ? 'Grab / give' : hud.step === 'split' ? 'Split / take / give' : 'Take / use', 'cr-cap-wide', 'Space')}
        {key('dash', 'Shift', 'Dash', 'cr-cap-mid', 'ShiftLeft', 'ShiftRight')}
        {key('drop', 'X', 'Drop', false, 'KeyX')}
      </div>
      <div className={clsx('cr-hold', (hud.step === 'power' || hud.step === 'pipe') && 'is-one')} aria-label={hud.step === 'split' || hud.step === 'home' ? `Carrying ${hud.atoms.map((a) => (hud.step === 'home' ? `${a}₂` : a)).join(', ') || 'nothing'}` : hud.step === 'ice' ? `Carrying ${hud.cargo} of 3` : `Carrying ${hud.hold ? HOLDS[hud.hold] : 'nothing'}`}>
        {hud.step === 'split' || hud.step === 'home' ? [0, 1, 2].map((i) => <span key={i} className={clsx('cr-slot', hud.atoms[i] && 'is-atom', hud.atoms[i] === 'O' && 'is-red')}>{hud.atoms[i]}{hud.step === 'home' && hud.atoms[i] && '₂'}</span>)
          : hud.step !== 'ice' ? <span className={clsx('cr-slot', hud.hold && 'is-tool', hud.hold === '+' && 'is-plus', hud.hold === '-' && 'is-minus')}>{hud.hold && HOLDS[hud.hold]}</span> : [0, 1, 2].map((i) => <span key={i} className={clsx('cr-slot', i < hud.cargo && 'is-ice')}>{i < hud.cargo ? 'Ice' : ''}</span>)}
        <small>On board</small>
      </div>
    </div>
  );
}
