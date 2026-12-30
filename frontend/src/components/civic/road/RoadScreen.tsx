'use client';

// Road Safety Hero: the full-window game. The 3D town is engine.ts; this file draws the cards on top of it. Shared pieces: Learn & Play
// (cell-rescue.css, parts.tsx) and Clean City Mission (city.css). No white, black or blue letters (owner).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { gameDrawn } from '@/lib/cell-rescue-store';
import { ROAD_STAR_WRONG, ROAD_STEPS, TEST, roadBadge, roadHud, type RoadFact, type RoadHud } from '@/lib/road-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { leave, Sheet, Tool } from '../../cell-rescue/parts';
import { sign } from '../sign-font';
import { CityCredits } from '../city/CityHow';
import { RoadHow, RoadKeys } from './RoadHow';
import { RoadEngine } from './engine';
import '../../cell-rescue/cell-rescue.css';
import '../city/city.css';
import './road.css';

export default function RoadScreen() {
  const [round, setRound] = useState(0), [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body) : null;
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), engine = useRef<RoadEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set()), reduced = useReducedMotion(), hud = useStore(roadHud);
  const onKey = useCallback((code: string, on: boolean) => setDown((old) => { if (old.has(code) === on) return old; const next = new Set(old); if (on) next.add(code); else next.delete(code); return next; }), []);
  useEffect(() => {
    if (!host.current || !prompt.current) return;
    try { engine.current = new RoadEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, onKey }); } catch (e) { console.error('[road] 3D could not start', e); roadHud.set({ phase: 'broken' }); gameDrawn(); }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced]);
  useEffect(() => { if (process.env.NODE_ENV !== 'production') Object.assign(window, { __road: engine, __hud: () => roadHud.get() }); }, []); // for tests on localhost

  const inPlay = hud.phase === 'play' || hud.phase === 'paused', at = ROAD_STEPS.findIndex((s) => s.id === hud.step), key = (code: string, on: boolean) => engine.current?.key(code, on), tests = inPlay && hud.film !== null && hud.speed === null && hud.runs.length === TEST.speeds.length && hud.step === 'driver';
  return (
    <div ref={root} className={clsx('cr-root cy-root', sign.variable)} role="dialog" aria-modal="true" aria-label="Road Safety Hero" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />
      {inPlay && <div key={hud.step === 'driver' ? `drive ${hud.film}` : hud.step === 'signal' ? 'back' : 'walk'} className={clsx((hud.step === 'driver' || hud.step === 'signal') && 'rd-cut')} aria-hidden />}
      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden><kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd><span>{hud.prompt}</span></div>

      {hud.phase === 'intro' && <div className="cr-title cy-title"><h2>Road Safety Hero</h2><p className="cr-title-line">Four roads, one school morning, and you.</p><p className="cr-title-skip">Press any game key to begin</p></div>}

      {inPlay && !hud.film && (
        <section className="cr-card" aria-label="Mission">
          <p className="cr-card-head"><b>Way to school</b></p>
          <ol className="cr-steps">{ROAD_STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}</ol>
          <p className="rd-looks" role="img" aria-label={`Looked both ways at ${hud.looked} of 4 roads`}><span>Looked both ways</span>{[1, 2, 3, 4].map((i) => <i key={i} className={clsx(hud.looked >= i && 'is-on')} />)}</p>
        </section>
      )}
      {inPlay && !tests && (
        <div className="cr-top">
          <div className="cr-say"><span className="cr-face"><TeacherAvatar teacher="arjun" size={26} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span><p><small>Arjun Sir, your AI teacher</small>{hud.line}</p></div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{roadBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && hud.speed !== null && <p className="rd-dial"><b>{hud.speed}</b><span>km an hour</span></p>}
      {inPlay && hud.film && <><div className="cy-bars is-on" aria-hidden /><div className="cy-film"><b>{hud.film}</b>{hud.speed !== null && <button type="button" tabIndex={-1} className="rd-key" onPointerDown={(e) => { e.preventDefault(); key('Space', true); }} onPointerUp={() => key('Space', false)}><kbd className="cr-cap">Space</kbd> brake</button>}</div></>}
      {tests && <Tests hud={hud} go={() => { key('Space', true); key('Space', false); }} />}
      {inPlay && !hud.film && hud.phone !== 'off' && (hud.phone === 'buzz'
        ? <button type="button" tabIndex={-1} className="rd-phone is-buzz" onClick={() => key('KeyF', true)}><b>Bzzz! 1 new message</b><small><kbd className="cr-cap">F</kbd> open it</small></button>
        : <button type="button" tabIndex={-1} className="rd-phone" onClick={() => key('KeyF', true)}><b>Your friend</b><p>Where are you? I am at the gate!</p><em>Don’t use your phone while walking on the road.</em><small><kbd className="cr-cap">F</kbd> put it away</small></button>)}
      {inPlay && !hud.film && <Keys hud={hud} down={down} press={key} />}

      {(hud.phase === 'intro' || inPlay) && (
        <div className="cr-tools">
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}
      {hud.phase === 'paused' && <Sheet title="Paused: how to play" wide><RoadHow now={hud.step} /><RoadKeys /><CityCredits /><Row main="Keep playing" icon={<Play aria-hidden />} go={() => engine.current?.pause(false)} again={again} /></Sheet>}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'broken' && <Sheet title="The 3D view could not start"><p>This browser or computer cannot show the street right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p><Row main="Try again" icon={<RotateCcw aria-hidden />} go={again} /></Sheet>}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

/** Two bars: how far the car goes while the driver still thinks, and how far while it brakes. */
function Tests({ hud, go }: { hud: RoadHud; go: () => void }) {
  const long = Math.max(TEST.ball + 3, ...hud.runs.map((r) => r.think + r.brake)) * 1.04, a = hud.runs[0], b = hud.runs[hud.runs.length - 1];
  return (
    <section className="rd-tests" aria-label="The three tests">
      <h2>Twice as fast, four times the braking</h2>
      {hud.runs.map((r) => <div key={r.kmh} className="rd-bar"><span>{r.kmh} km/h</span><div><i style={{ width: `${(r.think / long) * 100}%` }}>{r.think.toFixed(1)} m</i><i style={{ width: `${(r.brake / long) * 100}%` }}>{r.brake.toFixed(1)} m</i><em style={{ left: `${(TEST.ball / long) * 100}%` }} /></div></div>)}
      <p className="rd-ball">Green line: the ball, the rubbish and the bike, {TEST.ball} metres away</p>
      <p>Yellow: the car rolls on while the driver sees the danger and moves the foot. Red: the brake works. At {a.kmh} km an hour the car needed {(a.think + a.brake).toFixed(1)} metres, at {b.kmh} it needed {(b.think + b.brake).toFixed(1)}. Even a good driver cannot stop at once.</p>
      <div className="cr-row"><button type="button" className="cr-btn cr-btn-main" onClick={go}><Play aria-hidden /> Back to the street</button></div>
    </section>
  );
}

function Row({ main, icon, go, again }: { main: string; icon: React.ReactNode; go: () => void; again?: () => void }) {
  return <div className="cr-row"><button type="button" className="cr-btn cr-btn-main" onClick={go}>{icon} {main}</button>{again && <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>}<button type="button" className="cr-btn" onClick={leave}>Back to the book</button></div>;
}

const LEARNED: { text: string; fact?: RoadFact }[] = [
  { text: 'If you cannot see the driver, the driver cannot see you. Find a place where both can see.' },
  { text: 'One driver who stops does not stop the next lane.', fact: 'noOvertaking' },
  { text: 'Twice the speed needs four times the braking distance.' },
  { text: 'A green man does not stop a driver who turns. Look, even when it is your turn.', fact: 'weakest' },
  { text: 'Don’t use your phone while walking on the road. Every message can wait.' },
  { text: 'A small child needs a longer gap than you do.', fact: 'schoolSpeed' },
];
function Won({ hud, again }: { hud: RoadHud; again: () => void }) {
  const why = [{ ok: true, text: 'You and Mini are safe at school' }, { ok: hud.wrong <= ROAD_STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > ROAD_STAR_WRONG ? ` (${ROAD_STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' }, { ok: hud.looked >= 4, text: `Looked to both sides at ${hud.looked} of 4 roads` }];
  return (
    <Sheet title="Safe at the gate!" wide>
      <p className="cy-stamp" aria-hidden><span>Civic</span><b>Champion</b><span>Road Safety</span></p>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <div className="rd-won"><ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}</ul></div>
      <h3>What you found out</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.text}><span>{l.text}</span>{l.fact && <span className="cr-badge">{roadBadge(l.fact)}</span>}</li>)}</ol>
      <p className="cr-cheer">Start today: wave a thank-you when a driver stops for you.</p>
      <Row main="Play again" icon={<RotateCcw aria-hidden />} go={again} />
    </Sheet>
  );
}

function Keys({ hud, down, press }: { hud: RoadHud; down: ReadonlySet<string>; press: (code: string, on: boolean) => void }) {
  const on = (...c: string[]) => c.some((x) => down.has(x)), hold = (code: string) => ({ tabIndex: -1, onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); press(code, true); }, onPointerUp: () => press(code, false), onPointerLeave: (e: React.PointerEvent) => { if (e.buttons) press(code, false); }, onContextMenu: (e: React.MouseEvent) => e.preventDefault() });
  return (
    <div className="cr-bottom cy-bottom rd-bottom"><div className="cr-keys">
      <div className="rd-look">{[['Q', 'KeyQ', 'Look left'], ['E', 'KeyE', 'Look right']].map(([k, c, t]) => <button key={k} type="button" className="rd-key" {...hold(c)}><kbd className={clsx('cr-cap', on(c) && 'is-down')}>{k}</kbd>{t}</button>)}</div>
      <div className="cr-wasd" aria-label="W A S D or the arrow keys: walk">{[['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']].map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap rd-key', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')} {...hold(a)}>{k}</kbd>)}</div><span className="cr-key-name">Walk</span>
      <button type="button" className="cr-key rd-key" {...hold('Space')}><kbd className={clsx('cr-cap cr-cap-wide', on('Space') && 'is-down', hud.prompt && 'is-ready')}>Space</kbd><span>{hud.prompt?.startsWith('Take') ? 'Take her hand' : 'Show your hand'}</span></button>
      <span className="cr-key"><kbd className={clsx('cr-cap cr-cap-mid', on('ShiftLeft', 'ShiftRight') && 'is-down')}>Shift</kbd><span>Run</span></span>
    </div></div>
  );
}
