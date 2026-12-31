'use client';

// Community Helper: the full-window game. The 3D world is engine.ts; this file draws the cards on top of it. Shared pieces: Learn & Play
// (cell-rescue.css, parts.tsx) and the other civic games (city, road, space, needs). No white, black or blue letters (owner).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { gameDrawn } from '@/lib/cell-rescue-store';
import { HELP_STEPS, helpBadge, helpHud, type HelpFact, type HelpHud } from '@/lib/help-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { leave, Sheet, Tool } from '../../cell-rescue/parts';
import { sign } from '../sign-font';
import { HelpCredits, HelpHow, HelpKeys } from './HelpHow';
import { HelpEngine } from './engine';
import '../../cell-rescue/cell-rescue.css';
import '../city/city.css';
import '../road/road.css';
import '../space/space.css';
import '../needs/needs.css';
import './help.css';

export default function HelpScreen() {
  const [round, setRound] = useState(0), [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body) : null;
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), engine = useRef<HelpEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set()), reduced = useReducedMotion(), hud = useStore(helpHud);
  const onKey = useCallback((code: string, on: boolean) => setDown((old) => { if (old.has(code) === on) return old; const next = new Set(old); if (on) next.add(code); else next.delete(code); return next; }), []);
  useEffect(() => {
    if (!host.current || !prompt.current) return;
    try { engine.current = new HelpEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, onKey }); } catch (e) { console.error('[help] 3D could not start', e); helpHud.set({ phase: 'broken' }); gameDrawn(); }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced]);
  useEffect(() => { if (process.env.NODE_ENV !== 'production') Object.assign(window, { __help: engine, __hud: () => helpHud.get() }); }, []); // for tests on localhost

  const inPlay = hud.phase === 'play' || hud.phase === 'paused', at = HELP_STEPS.findIndex((s) => s.id === hud.step), key = (code: string, on: boolean) => engine.current?.key(code, on);
  return (
    <div ref={root} className={clsx('cr-root cy-root', sign.variable)} role="dialog" aria-modal="true" aria-label="Community Helper" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />
      {inPlay && <div key={`${hud.step === 'ramp' ? 'gran' : hud.step} ${hud.film}`} className="rd-cut" aria-hidden />}
      <div ref={prompt} className={clsx('cr-prompt nw-prompt', (hud.a || hud.b) && hud.phase === 'play' && 'is-on')} aria-hidden>{hud.a && <><kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd><span>{hud.a}</span></>}{hud.b && <><kbd className={clsx('cr-cap', down.has('KeyF') && 'is-down')}>F</kbd><span>{hud.b}</span></>}</div>

      {hud.phase === 'intro' && <div className="cr-title cy-title"><h2>Community Helper</h2><p className="cr-title-line">One street. Who needs you, and how?</p><p className="cr-title-skip">Press any game key to begin</p></div>}

      {inPlay && !hud.film && (
        <section className="cr-card" aria-label="Mission">
          <p className="cr-card-head"><b>Your street</b></p>
          <ol className="cr-steps">{HELP_STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}</ol>
          {hud.meter && <div className="sp-meter" role="img" aria-label={`${hud.meter.name}: ${Math.round(hud.meter.k * 100)} percent`}>{hud.meter.name}<i><em style={{ transform: `scaleX(${hud.meter.k})` }} /></i></div>}
        </section>
      )}
      {inPlay && (
        <div className="cr-top">
          <div className="cr-say"><span className="cr-face"><TeacherAvatar teacher="bindu" size={26} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span><p><small>Bindu Ma’am, your AI teacher</small>{hud.line}</p></div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{helpBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && hud.says && <p key={hud.says[1]} className={clsx('sp-says hp-says', hud.says[0] === 'You' && 'is-me')}><small>{hud.says[0]}</small>{hud.says[1]}{hud.waiting && <span className="hp-wait" role="img" aria-label="No answer yet"><i /><i /><i /></span>}</p>}
      {inPlay && hud.film && <><div className="cy-bars is-on" aria-hidden /><div className="cy-film"><b>{hud.film}</b><button type="button" tabIndex={-1} className="rd-key" onClick={() => engine.current?.skip()}><kbd className="cr-cap">Enter</kbd> go on</button></div></>}
      {inPlay && !hud.film && <Keys hud={hud} down={down} press={key} />}

      {(hud.phase === 'intro' || inPlay) && (
        <div className="cr-tools">
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}
      {hud.phase === 'paused' && <Sheet title="Paused: how to play" wide><HelpHow now={hud.step} /><HelpKeys /><HelpCredits /><Row main="Keep playing" icon={<Play aria-hidden />} go={() => engine.current?.pause(false)} again={again} /></Sheet>}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'broken' && <Sheet title="The 3D view could not start"><p>This browser or computer cannot show the street right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p><Row main="Try again" icon={<RotateCcw aria-hidden />} go={again} /></Sheet>}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

function Row({ main, icon, go, again }: { main: string; icon: React.ReactNode; go: () => void; again?: () => void }) {
  return <div className="cr-row"><button type="button" className="cr-btn cr-btn-main" onClick={go}>{icon} {main}</button>{again && <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>}<button type="button" className="cr-btn" onClick={leave}>Back to the book</button></div>;
}

const LEARNED: { text: string; fact?: HelpFact }[] = [
  { text: 'Ask first. What somebody needs is often not what it looks like.', fact: 'askFirst' },
  { text: 'A question needs time. Wait for the answer, and “No, thank you” is an answer too.' },
  { text: 'A blind person holds your elbow and walks half a step behind you. Say what is ahead.', fact: 'elbow' },
  { text: 'Nobody takes a blind person’s arm or white cane without asking.', fact: 'arm' },
  { text: 'A ramp is not a parking place. One scooter can close a whole building for somebody.', fact: 'ramp' },
  { text: 'Standing beside somebody can be stronger than shouting, and then an adult has to know.', fact: 'bystander' },
];
function Won({ hud, again }: { hud: HelpHud; again: () => void }) {
  const times = (n: number) => (n === 1 ? 'once' : `${n} times`), why = [{ ok: true, text: 'Four people got the help they wanted' }, { ok: !hud.touched, text: hud.touched ? `You took hold before you asked, ${times(hud.touched)}` : 'You always asked before you took hold' }, { ok: !hud.hasty, text: hud.hasty ? `You asked and did not wait, ${times(hud.hasty)}` : 'You waited for every answer' }];
  return (
    <Sheet title="This street knows you now!" wide>
      <p className="cy-stamp" aria-hidden><span>Civic</span><b>Champion</b><span>Community</span></p>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <div className="hp-won"><ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}</ul></div>
      <h3>What you found out</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.text}><span>{l.text}</span>{l.fact && <span className="cr-badge">{helpBadge(l.fact)}</span>}</li>)}</ol>
      <p className="cr-cheer">Start today: ask “Can I help you?” and wait for the answer.</p>
      <Row main="Play again" icon={<RotateCcw aria-hidden />} go={again} />
    </Sheet>
  );
}

function Keys({ hud, down, press }: { hud: HelpHud; down: ReadonlySet<string>; press: (code: string, on: boolean) => void }) {
  const on = (...c: string[]) => c.some((x) => down.has(x)), hold = (code: string) => ({ tabIndex: -1, onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); press(code, true); }, onPointerUp: () => press(code, false), onPointerLeave: (e: React.PointerEvent) => { if (e.buttons) press(code, false); }, onContextMenu: (e: React.MouseEvent) => e.preventDefault() });
  return (
    <div className="cr-bottom cy-bottom rd-bottom"><div className="cr-keys">
      <div className="rd-look">{[['Q', 'KeyQ', 'Look left'], ['E', 'KeyE', 'Look right']].map(([k, c, t]) => <button key={k} type="button" className="rd-key" {...hold(c)}><kbd className={clsx('cr-cap', on(c) && 'is-down')}>{k}</kbd>{t}</button>)}</div>
      <div className="cr-wasd" aria-label="W A S D or the arrow keys: walk">{[['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']].map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap rd-key', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')} {...hold(a)}>{k}</kbd>)}</div><span className="cr-key-name">Walk</span>
      <button type="button" className="cr-key rd-key" {...hold('Space')}><kbd className={clsx('cr-cap cr-cap-wide', on('Space') && 'is-down', hud.a && 'is-ready')}>Space</kbd><span>Speak, do</span></button>
      <button type="button" className="cr-key rd-key" {...hold('KeyF')}><kbd className={clsx('cr-cap', on('KeyF') && 'is-down')}>F</kbd><span>Take hold</span></button>
    </div></div>
  );
}
