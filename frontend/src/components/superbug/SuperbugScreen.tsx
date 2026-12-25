'use client';

// Superbug Survival (mission 5): the full-window game. The 3D world is engine.ts; this file draws everything flat on top of it, in
// the same style as missions 1 to 4 (cell-rescue.css), plus the live chart and the question card (superbug.css).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { clock, gameDrawn } from '@/lib/cell-rescue-store';
import { BUG_STAR_LEFT, BUG_STAR_WRONG, BUG_TIME, ODD_ONES, badgeOf, bugHud, type AnyFact, type Ask, type BugHud, type BugStep } from '@/lib/superbug-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { HowSteps, KeyPanel } from '../cell-rescue/HowToPlay';
import { leave, Sheet, Tool } from '../cell-rescue/parts';
import { SuperbugEngine } from './engine';
import '../cell-rescue/cell-rescue.css';
import './superbug.css';

const STEPS: { id: BugStep; text: string }[] = [
  { id: 'odd', text: 'Find the odd ones' },
  { id: 'medicine', text: 'Drop the medicine' },
  { id: 'empty', text: 'The empty dish' },
  { id: 'enemy', text: 'Right medicine, right enemy' },
  { id: 'chain', text: 'Break the chain' },
];

export default function SuperbugScreen() {
  const [round, setRound] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  // the opening over the dish plays once per visit, not on "Start again"
  return createPortal(<Round key={round} opening={round === 0} again={() => setRound((r) => r + 1)} />, document.body);
}

function Round({ again, opening }: { again: () => void; opening: boolean }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const engine = useRef<SuperbugEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const reduced = useReducedMotion();
  const hud = useStore(bugHud);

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
      engine.current = new SuperbugEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, opening, onKey });
    } catch (e) {
      console.error('[superbug] 3D could not start', e);
      bugHud.set({ phase: 'broken' }); gameDrawn();
    }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced, opening]);

  // dev only: read the state from the console, for screenshots
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as { __bug?: unknown }).__bug = engine; }, []);

  const inPlay = hud.phase === 'play' || hud.phase === 'paused';
  return (
    <div ref={root} className="cr-root is-superbug" role="dialog" aria-modal="true" aria-label="Superbug Survival, mission 5" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />

      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden>
        <kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd>
        <span>{hud.prompt}</span>
      </div>

      {hud.phase === 'opening' && (
        <div className="cr-opening">
          <div className={clsx('cr-title is-leaf sb-title', hud.shot > 0 && 'is-gone')}>
            <p className="cr-title-small">Mission 5</p>
            <h2>Superbug Survival</h2>
            <p className="cr-title-line">A medicine is about to meet hundreds of bacteria. Who will live?</p>
          </div>
          {hud.shot > 0 && <p key={hud.shot} className="cr-caption">{hud.shot === 1 ? 'It looks like a galaxy. Go closer.' : 'Every star is alive.'}</p>}
          <p className="cr-skip">Press any game key to skip</p>
        </div>
      )}
      {hud.phase === 'intro' && hud.shot > 0 && <div className="cr-from-dark sb-from-dark" aria-hidden />}
      {hud.phase === 'intro' && hud.shot === 0 && (
        <div className="cr-title">
          <p className="cr-title-small">Mission 5</p>
          <h2>Superbug Survival</h2>
          <p className="cr-title-line">A medicine is about to meet hundreds of bacteria. Who will live?</p>
          <p className="cr-title-skip">Press any game key to begin</p>
        </div>
      )}

      {inPlay && <div className={clsx('sb-dark', hud.dark && 'is-on')} aria-hidden />}
      {inPlay && !hud.samples && <div className="cr-top">{hud.ways ? <SpreadChart hud={hud} /> : <LiveChart hud={hud} />}</div>}
      {inPlay && (
        // the words stand under the mission list, never over the dish (owner 2026-12-25)
        <div className="sb-side">
          <MissionCard hud={hud} />
          <div className="sb-talk">
            <div className="cr-say">
              <span className="cr-face"><TeacherAvatar teacher="tulsi" size={26} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span>
              <p><small>Tulsi Ma&rsquo;am, your AI teacher</small>{hud.line}</p>
            </div>
            {hud.sample && <div key={hud.sample.name} className="cr-note sb-sample"><p><b>Sample {hud.sample.name}</b>{hud.sample.text}</p></div>}
            {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{badgeOf(hud.note.fact)}</span>}</div>}
          </div>
        </div>
      )}
      {inPlay && hud.ask && <AskCard key={hud.ask.id} ask={hud.ask} answer={(i) => engine.current?.answer(i)} />}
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
          <div className="cr-two"><HowSteps small mission={5} now={hud.step} /><KeyPanel small mission={5} /></div>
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
          <p>This browser or computer cannot show the dish right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p>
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

const W = 250, H = 46;
/** The dish in numbers, as it happens. The ones with pumps get their line only after the student has found them all. */
function LiveChart({ hud }: { hud: BugHud }) {
  const known = hud.step !== 'odd', { now, past } = hud, top = Math.max(60, ...past.map((p) => p.ordinary + p.strong)) * 1.08;
  const n = Math.max(past.length - 1, 1), line = (of: (p: BugHud['now']) => number) => past.map((p, i) => `${i ? 'L' : 'M'}${((i / n) * W).toFixed(1)} ${(H - 1.5 - (of(p) / top) * (H - 5)).toFixed(1)}`).join(' ');
  const all = known ? line((p) => p.ordinary) : line((p) => p.ordinary + p.strong), seen = known ? now.ordinary : now.ordinary + now.strong;
  return (
    <div className="sb-chart" role="img" aria-label={`Bacteria in the dish: ${known ? `${now.ordinary} ordinary, ${now.strong} with pumps` : seen}. ${typeof hud.works !== 'number' ? 'What the medicine can do now is not known yet.' : `The medicine still works on ${hud.works}% of them.`}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <path d={`M0 ${H - 1} H${W}`} className="sb-base" />
        {past.length > 1 && <><path d={`${all} V${H} H0 Z`} className="sb-fill" /><path d={all} className="sb-line" />{known && <path d={line((p) => p.strong)} className="sb-line is-strong" />}</>}
      </svg>
      <p className="is-all" aria-hidden><b>{seen}</b><span>{known ? 'ordinary' : 'bacteria'}</span></p>
      <p className="is-strong" aria-hidden><b>{known ? now.strong : '?'}</b><span>with pumps</span></p>
      <p className={clsx('sb-works', typeof hud.works === 'number' && hud.works < 50 && 'is-bad')} aria-hidden><span>The medicine still works</span><b>{hud.works === null ? 'not tried yet' : hud.works === 'open' ? 'on how many?' : `on ${hud.works}%`}</b></p>
    </div>
  );
}

/** Job 5: how many superbugs got through. The line climbs while ways are open and lies flat once the chain is broken. */
function SpreadChart({ hud }: { hud: BugHud }) {
  const { spread, through } = hud, open = hud.ways!.filter((w) => !w.closed).length, top = Math.max(12, through) * 1.12, n = Math.max(spread.length - 1, 1);
  const path = spread.map((v, i) => `${i ? 'L' : 'M'}${((i / n) * W).toFixed(1)} ${(H - 1.5 - (v / top) * (H - 5)).toFixed(1)}`).join(' ');
  return (
    <div className="sb-chart is-spread" role="img" aria-label={`${through} superbugs got through so far. ${open} of 3 ways are open.`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <path d={`M0 ${H - 1} H${W}`} className="sb-base" />
        {spread.length > 1 && <><path d={`${path} V${H} H0 Z`} className="sb-fill" /><path d={path} className="sb-line is-strong" /></>}
      </svg>
      <p className="is-strong" aria-hidden><b>{through}</b><span>got through</span></p>
      <p className={clsx('sb-works', open > 0 && 'is-bad')} aria-hidden><span>Ways still open</span><b>{open ? `${open} of 3` : 'none'}</b></p>
    </div>
  );
}

function MissionCard({ hud }: { hud: BugHud }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <section className="cr-card" aria-label="Mission">
      <p className="cr-card-head"><b>Mission 5</b> Superbug</p>
      <ol className="cr-steps">
        {STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}
      </ol>
      {hud.step === 'odd' && (
        <div className="cr-counts">
          <p className="cr-count is-mark"><span>Marked</span><span className="cr-dots" aria-hidden>{Array.from({ length: ODD_ONES }, (_, i) => <i key={i} className={i < hud.marked ? 'is-in' : undefined} />)}</span><b>{hud.marked}/{ODD_ONES}</b></p>
        </div>
      )}
      {hud.samples && (
        <ul className="sb-samples">
          {hud.samples.map((s) => <li key={s.name} className={`is-${s.state}`}><b>{s.name}</b><span>{s.state === 'new' ? 'not seen yet' : s.state === 'seen' ? 'seen' : s.state === 'out' ? 'the dose did not help' : 'the dose helped'}</span></li>)}
        </ul>
      )}
      {hud.ways && (
        <ul className="sb-samples sb-ways">
          {hud.ways.map((w) => <li key={w.id} className={w.closed ? 'is-right' : 'is-out'}><b aria-hidden>{w.closed ? <Check /> : '!'}</b><span>{w.name}: {w.closed ? 'closed' : 'open'}</span></li>)}
        </ul>
      )}
      {hud.race && !hud.samples && !hud.ways && (
        <div className="sb-race">
          {hud.race.left && <p className="sb-race-time"><span>Catch them!</span><b>{hud.race.left}</b></p>}
          <p className="is-caught"><span>Caught</span><i aria-hidden><em style={{ transform: `scaleX(${Math.min(1, hud.race.caught / hud.race.full)})` }} /></i><b>{hud.race.caught}</b></p>
          <p className="is-here"><span>Swimming</span><i aria-hidden><em style={{ transform: `scaleX(${Math.min(1, hud.race.here / hud.race.full)})` }} /></i><b>{hud.race.here}</b></p>
        </div>
      )}
    </section>
  );
}

/** A question over the dish: A / D or a click, Space or a click on it. */
function AskCard({ ask, answer }: { ask: Ask; answer: (i: number) => void }) {
  return (
    <section className={clsx('sb-ask', `is-${ask.id}`)} aria-label="Question">
      <h3>{ask.title}</h3>
      <div className={clsx('sb-options', ask.options.length === 2 && 'is-two')}>
        {ask.options.map((o, i) => {
          const out = ask.out.includes(i);
          return <button key={o} type="button" tabIndex={-1} disabled={out} className={clsx(i === ask.at && !out && 'is-on', out && 'is-out')} onClick={() => answer(i)}>{o}</button>;
        })}
      </div>
      <p>{ask.hint}</p>
    </section>
  );
}

function TimeLeft({ hud }: { hud: BugHud }) {
  const left = BUG_TIME - hud.seconds;
  return <span className={clsx('cr-clock', left <= 60 && 'is-soon', left <= 20 && 'is-last')}><small>Time left</small>{clock(left)}</span>;
}

const LEARNED: { text: string; facts: AnyFact[] }[] = [
  { text: 'A few bacteria were different before the medicine came.', facts: ['bugDiffer'] },
  { text: 'The medicine killed the ordinary ones. Only the different ones were left to split.', facts: ['selection'] },
  { text: 'This medicine works on bacteria. It does nothing to the viruses of a cold.', facts: ['noVirus'] },
  { text: 'Medicine that is not needed, or shared, only helps the superbugs.', facts: ['notNeeded', 'neverShare'] },
  { text: 'Soap, clean water and vaccines close their ways.', facts: ['cleanWater', 'vaccines'] },
];
function Won({ hud, again }: { hud: BugHud; again: () => void }) {
  const why = [
    { ok: true, text: 'The chain is broken' },
    { ok: hud.wrong <= BUG_STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > BUG_STAR_WRONG ? ` (${BUG_STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' },
    { ok: BUG_TIME - hud.seconds >= BUG_STAR_LEFT, text: 'At least 1 minute left' },
  ];
  return (
    <Sheet title="You broke the chain!" wide>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}<li className="is-ok">Time used {clock(hud.seconds)}</li></ul>
      <div className="sb-real">
        <p className="sb-six" role="img" aria-label="1 in 6">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i ? undefined : 'is-strong'} />)}</p>
        <p><b>This is real.</b> Medicines against bacteria are called antibiotics. In 2023, about 1 in 6 bacterial infections confirmed in laboratories worldwide were resistant to them. <span className="cr-badge">{badgeOf('oneInSix')}</span></p>
      </div>
      <h3>What you found out</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.text}><span>{l.text}</span><span className="sb-badges">{[...new Set(l.facts.map(badgeOf))].map((b) => <span key={b} className="cr-badge">{b}</span>)}</span></li>)}</ol>
      <p className="sb-promise">So take antibiotics only as the doctor says, and wash your hands: it helps everybody.</p>
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Play again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

/** The time is over: what is done, where it stopped, one tip, and a kind word (owner 2026-12-24). */
function TimeUp({ hud, again }: { hud: BugHud; again: () => void }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <Sheet title="Time is up. So close!">
      <p>You completed <b>{at} of {STEPS.length}</b> jobs.</p>
      <ol className="cr-status">
        {STEPS.map((s, i) => (
          <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')}>
            <span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>
            <span>{s.text}{i === at && s.id === 'odd' && <small>{hud.marked} of {ODD_ONES} marked</small>}{i === at && hud.ways && <small>{hud.ways.filter((w) => w.closed).length} of 3 ways closed</small>}</span>
            <b>{i < at ? 'Done' : i === at ? 'Stopped here' : 'Not reached'}</b>
          </li>
        ))}
      </ol>
      <p className="cr-lost-line">Wrong moves: {hud.wrong}</p>
      {hud.step === 'odd' && <p className="cr-lost-tip"><b>Next time:</b> Fly over the dish in rows, and look at the wall of each bacterium in your lamp, not at what is inside it.</p>}
      {hud.step === 'medicine' && <p className="cr-lost-tip"><b>Next time:</b> When the dropper comes, press Space. Your probe flies there by itself and lets the drop fall.</p>}
      {hud.step === 'empty' && <p className="cr-lost-tip"><b>Next time:</b> Nobody can catch them all. Keep flying, and press Space when one has a ring round it.</p>}
      {hud.step === 'enemy' && <p className="cr-lost-tip"><b>Next time:</b> Read the note of each sample, and ask: is it an infection, and does it come from bacteria?</p>}
      {hud.step === 'chain' && <p className="cr-lost-tip"><b>Next time:</b> Look at the sign of each way and ask: how do they travel here? What stops exactly that?</p>}
      <p className="cr-cheer">Good try! You know what to look for now, so the next dish will be faster. Try again?</p>
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Try again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

const MOVE: [string, string, string][] = [['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']];

function Keys({ hud, down, press }: { hud: BugHud; down: ReadonlySet<string>; press: (what: 'act' | 'dash') => void }) {
  const on = (...codes: string[]) => codes.some((c) => down.has(c)), hunt = !!hud.race?.left, idle = !hud.ask && !hud.prompt && hud.step !== 'odd' && !hunt; // nothing to do with Space right now
  const key = (what: 'act' | 'dash', cap: string, name: string, cls: string, ready: boolean, ...codes: string[]) => (
    <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press(what); }}>
      <kbd className={clsx('cr-cap', cls, on(...codes) && 'is-down', ready && 'is-ready')}>{cap}</kbd><span>{name}</span>
    </button>
  );
  return (
    <div className={clsx('cr-bottom', hud.ask && 'is-asking')}>
      <div className="cr-keys">
        <div className="cr-wasd" aria-label={hud.ask ? 'A and D: choose' : 'W A S D or the arrow keys: fly'}>
          {MOVE.map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')}>{k}</kbd>)}
        </div>
        <span className="cr-key-name">{hud.ask ? 'Choose' : 'Fly'}</span>
        {key('act', 'Space', hud.ask ? 'Say it' : hud.step === 'odd' ? 'Mark' : hud.prompt === 'Go on' ? 'Go on' : hunt ? 'Catch' : hud.prompt?.startsWith('Look') ? 'Look' : hud.ways ? (hud.prompt?.startsWith('Use') || (hud.carry && !hud.prompt) ? 'Use' : 'Take') : hud.samples ? 'Give' : 'Drop', clsx('cr-cap-wide', idle && 'is-idle'), hud.ask ? hud.ask.at >= 0 : !!hud.prompt, 'Space')}
        {key('dash', 'Shift', 'Dash', 'cr-cap-mid', false, 'ShiftLeft', 'ShiftRight')}
      </div>
      {hud.ways?.some((w) => !w.closed) && <div className="cr-hold is-one" aria-label={hud.carry ? `Carrying: ${hud.carry}` : 'Carrying nothing'}><span className={clsx('cr-slot', hud.carry && 'is-tool')}>{hud.carry}</span><small>On board</small></div>}
    </div>
  );
}
