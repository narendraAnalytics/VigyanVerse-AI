'use client';

// Needs vs Wants: the full-window game. The 3D world is engine.ts; this file draws the cards on top of it. Shared pieces: Learn & Play
// (cell-rescue.css, parts.tsx) and the three Civic Sense games before it (city.css, road.css, space.css). No white, black or blue letters (owner).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { gameDrawn } from '@/lib/cell-rescue-store';
import { MONDAY, NEEDS_STEPS, needsBadge, needsHud, type NeedsFact, type NeedsHud } from '@/lib/needs-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { leave, Sheet, Tool } from '../../cell-rescue/parts';
import { sign } from '../sign-font';
import { LOOKS, NEEDS, good, rupees } from './goods';
import { NeedsCredits, NeedsHow, NeedsKeys } from './NeedsHow';
import { NeedsEngine } from './engine';
import '../../cell-rescue/cell-rescue.css';
import '../city/city.css';
import '../road/road.css';
import '../space/space.css';
import './needs.css';

export default function NeedsScreen() {
  const [round, setRound] = useState(0), [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body) : null;
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), engine = useRef<NeedsEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set()), reduced = useReducedMotion(), hud = useStore(needsHud);
  const onKey = useCallback((code: string, on: boolean) => setDown((old) => { if (old.has(code) === on) return old; const next = new Set(old); if (on) next.add(code); else next.delete(code); return next; }), []);
  useEffect(() => {
    if (!host.current || !prompt.current) return;
    try { engine.current = new NeedsEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, onKey }); } catch (e) { console.error('[needs] 3D could not start', e); needsHud.set({ phase: 'broken' }); gameDrawn(); }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced]);
  useEffect(() => { if (process.env.NODE_ENV !== 'production') Object.assign(window, { __needs: engine, __hud: () => needsHud.get() }); }, []); // for tests on localhost

  const inPlay = hud.phase === 'play' || hud.phase === 'paused', at = NEEDS_STEPS.findIndex((s) => s.id === hud.step), key = (code: string, on: boolean) => engine.current?.key(code, on);
  return (
    <div ref={root} className={clsx('cr-root cy-root', sign.variable)} role="dialog" aria-modal="true" aria-label="Needs vs Wants" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />
      {inPlay && <div key={hud.step} className="rd-cut" aria-hidden />}
      <div ref={prompt} className={clsx('cr-prompt nw-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden>{hud.done ? <i className="nw-done"><Check /></i> : <kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd>}<span>{hud.prompt}</span>{hud.prompt2 && <><kbd className={clsx('cr-cap', down.has('KeyF') && 'is-down')}>F</kbd><span>{hud.prompt2}</span></>}</div>

      {hud.phase === 'intro' && <div className="cr-title cy-title"><h2>Needs vs Wants</h2><p className="cr-title-line">School opens on Monday, and the purse is in your hand.</p><p className="cr-title-skip">Press any game key to begin</p></div>}

      {inPlay && !hud.film && (
        <section className="cr-card" aria-label="Mission">
          <p className="cr-card-head"><b>The shopping</b></p>
          <ol className="cr-steps">{NEEDS_STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}</ol>
          <p className="nw-purse">In the purse <b key={hud.money}>{rupees(hud.money)}</b></p>
          {hud.seen.length > 0 && hud.step !== 'monday' && <div className="nw-list"><h3>What you saw at home</h3><ul>{LOOKS.filter((l) => hud.seen.includes(l.id)).map((l) => { const got = hud.bought.some((id) => good(id).helps === l.id); return <li key={l.id} className={clsx(got && 'is-got')}>{l.name}{got && <span className="sr-only"> (bought or mended)</span>}</li>; })}</ul></div>}
          {hud.later.length > 0 && <div className="nw-list is-later"><h3>Later list</h3><ul>{hud.later.map((id) => <li key={id}>{good(id).name}</li>)}</ul></div>}
        </section>
      )}
      {inPlay && (
        <div className="cr-top">
          <div className="cr-say"><span className="cr-face"><TeacherAvatar teacher="tulsi" size={26} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span><p><small>Tulsi Ma’am, your AI teacher</small>{hud.line}</p></div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{needsBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && hud.says && <p key={hud.says.text} className="sp-says nw-says"><small>{hud.says.who}</small>{hud.says.text}</p>}
      {inPlay && hud.film && <><div className="cy-bars is-on" aria-hidden /><div className="cy-film"><b>{hud.film}</b><button type="button" tabIndex={-1} className="rd-key" onClick={() => engine.current?.skip()}><kbd className="cr-cap">Enter</kbd> skip</button></div></>}
      {inPlay && !hud.film && <Keys hud={hud} down={down} press={key} />}

      {(hud.phase === 'intro' || inPlay) && (
        <div className="cr-tools">
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}
      {hud.phase === 'paused' && <Sheet title="Paused: how to play" wide><NeedsHow now={hud.step} /><NeedsKeys /><NeedsCredits /><Row main="Keep playing" icon={<Play aria-hidden />} go={() => engine.current?.pause(false)} again={again} /></Sheet>}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'broken' && <Sheet title="The 3D view could not start"><p>This browser or computer cannot show the street right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p><Row main="Try again" icon={<RotateCcw aria-hidden />} go={again} /></Sheet>}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

function Row({ main, icon, go, again }: { main: string; icon: React.ReactNode; go: () => void; again?: () => void }) {
  return <div className="cr-row"><button type="button" className="cr-btn cr-btn-main" onClick={go}>{icon} {main}</button>{again && <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>}<button type="button" className="cr-btn" onClick={leave}>Back to the book</button></div>;
}

const LEARNED: { text: string; fact?: NeedsFact }[] = [
  { text: 'A need is a thing you must have. A want is good to have, and it can wait.', fact: 'mustHave' },
  { text: 'The same thing can be a need or a want. It depends on what you already have at home.' },
  { text: 'Mending an old thing often costs much less than a new one.' },
  { text: '“Today only!” and “Only 2 left!” want you to hurry. The bazaar is there tomorrow too.' },
  { text: 'A budget is a plan for your money. A little that is left over is there when somebody falls ill.', fact: 'budget' },
];
function Won({ hud, again }: { hud: NeedsHud; again: () => void }) {
  const why = [{ ok: true, text: 'The new school year has begun' }, { ok: !hud.missing.length, text: hud.missing.length ? `${hud.missing.length} thing${hud.missing.length > 1 ? 's were' : ' was'} missing on Monday` : 'Both of you came to school with everything you needed' }, { ok: hud.ready, text: hud.ready ? 'The money for the medicine was there at once' : 'For the medicine, something had to go back to the shop' }];
  return (
    <Sheet title="The gullak is full again!" wide>
      <p className="cy-stamp" aria-hidden><span>Civic</span><b>Champion</b><span>Needs vs Wants</span></p>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <div className="nw-won"><ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}</ul></div>
      <h3>Your Monday</h3>
      <ul className="nw-monday">{NEEDS.map((n) => { const yes = !hud.missing.includes(n); return <li key={n} className={yes ? 'is-yes' : undefined}>{MONDAY[n][yes ? 'yes' : 'no']}</li>; })}</ul>
      <h3>What you found out</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.text}><span>{l.text}</span>{l.fact && <span className="cr-badge">{needsBadge(l.fact)}</span>}</li>)}</ol>
      <p className="cr-cheer">Start today: before you buy something, sleep on it for one night.</p>
      <Row main="Play again" icon={<RotateCcw aria-hidden />} go={again} />
    </Sheet>
  );
}

function Keys({ hud, down, press }: { hud: NeedsHud; down: ReadonlySet<string>; press: (code: string, on: boolean) => void }) {
  const on = (...c: string[]) => c.some((x) => down.has(x)), hold = (code: string) => ({ tabIndex: -1, onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); press(code, true); }, onPointerUp: () => press(code, false), onPointerLeave: (e: React.PointerEvent) => { if (e.buttons) press(code, false); }, onContextMenu: (e: React.MouseEvent) => e.preventDefault() });
  return (
    <div className="cr-bottom cy-bottom rd-bottom nw-keys"><div className="cr-keys">
      <div className="cr-wasd" aria-label="W A S D or the arrow keys: walk">{[['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']].map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap rd-key', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')} {...hold(a)}>{k}</kbd>)}</div><span className="cr-key-name">Walk</span>
      <button type="button" className="cr-key rd-key" {...hold('Space')}><kbd className={clsx('cr-cap cr-cap-wide', on('Space') && 'is-down', hud.prompt && !hud.done && 'is-ready')}>Space</kbd><span>Do it</span></button>
      <button type="button" className="cr-key rd-key" {...hold('KeyF')}><kbd className={clsx('cr-cap', on('KeyF') && 'is-down', hud.prompt2 && 'is-ready')}>F</kbd><span>Later list</span></button>
    </div></div>
  );
}
