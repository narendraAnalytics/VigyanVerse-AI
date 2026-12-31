'use client';

// Respect Their Space: the full-window game. The 3D world is engine.ts; this file draws the cards on top of it. Shared pieces: Learn & Play
// (cell-rescue.css, parts.tsx), Clean City Mission (city.css) and Road Safety Hero (road.css). No white, black or blue letters (owner).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, MapPin, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { gameDrawn } from '@/lib/cell-rescue-store';
import { SPACE_HANDS, SPACE_SAYS, SPACE_STAR_CAME, SPACE_STAR_WRONG, SPACE_STEPS, spaceBadge, spaceHud, type SpaceFact, type SpaceHud } from '@/lib/space-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { leave, Sheet, Tool } from '../../cell-rescue/parts';
import { sign } from '../sign-font';
import { SpaceCredits, SpaceHow, SpaceKeys } from './SpaceHow';
import { SpaceEngine } from './engine';
import '../../cell-rescue/cell-rescue.css';
import '../city/city.css';
import '../road/road.css';
import './space.css';

export default function SpaceScreen() {
  const [round, setRound] = useState(0), [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body) : null;
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), engine = useRef<SpaceEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set()), reduced = useReducedMotion(), hud = useStore(spaceHud);
  const onKey = useCallback((code: string, on: boolean) => setDown((old) => { if (old.has(code) === on) return old; const next = new Set(old); if (on) next.add(code); else next.delete(code); return next; }), []);
  useEffect(() => {
    if (!host.current || !prompt.current) return;
    try { engine.current = new SpaceEngine({ host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, onKey }); } catch (e) { console.error('[space] 3D could not start', e); spaceHud.set({ phase: 'broken' }); gameDrawn(); }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced]);
  useEffect(() => { if (process.env.NODE_ENV !== 'production') Object.assign(window, { __space: engine, __hud: () => spaceHud.get() }); }, []); // for tests on localhost

  const inPlay = hud.phase === 'play' || hud.phase === 'paused', at = SPACE_STEPS.findIndex((s) => s.id === hud.step), key = (code: string, on: boolean) => engine.current?.key(code, on), inside = hud.film !== null && hud.dark > 0;
  return (
    <div ref={root} className={clsx('cr-root cy-root', sign.variable)} role="dialog" aria-modal="true" aria-label="Respect Their Space" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />
      {inPlay && <div className="sp-dark" style={{ opacity: hud.dark }} aria-hidden />}
      {inPlay && <div key={inside ? 'inside' : hud.step} className="rd-cut" aria-hidden />}
      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden><kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd><span>{hud.prompt}</span></div>

      {hud.phase === 'intro' && <div className="cr-title cy-title"><h2>Respect Their Space</h2><p className="cr-title-line">A famous family, a big crowd, and you.</p><p className="cr-title-skip">Press any game key to begin</p></div>}

      {inPlay && !hud.film && (
        <section className="cr-card" aria-label="Mission">
          <p className="cr-card-head"><b>Their space</b></p>
          <ol className="cr-steps">{SPACE_STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}</ol>
          {hud.meter && <div className="sp-meter" role="img" aria-label={`${hud.meter.name}: ${Math.round(hud.meter.k * 100)} percent`}>{hud.meter.name}<i><em style={{ transform: `scaleX(${hud.meter.k})` }} /></i></div>}
          {hud.step === 'lake' && <p className="sp-meter sp-came">At the family’s door: <b>{hud.came}</b></p>}
        </section>
      )}
      {inPlay && (
        <div className="cr-top">
          <div className="cr-say"><span className="cr-face"><TeacherAvatar teacher="tulsi" size={26} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span><p><small>Tulsi Ma’am, your AI teacher</small>{hud.line}</p></div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{spaceBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && hud.says && <p key={hud.says} className="sp-says"><small>{hud.says === SPACE_SAYS.thanks ? 'The grandmother' : 'The cricketer'}</small>{hud.says}</p>}
      {inPlay && hud.film && <><div className="cy-bars is-on" aria-hidden /><div className="cy-film"><b>{hud.film}</b>{inside && <div className="sp-seat"><button type="button" tabIndex={-1} className="rd-key" onPointerDown={(e) => { e.preventDefault(); key('Space', true); }} onPointerUp={() => key('Space', false)} onPointerLeave={() => key('Space', false)}><kbd className="cr-cap">Space</kbd> hold her hand</button><button type="button" tabIndex={-1} className="rd-key" onClick={() => engine.current?.outside()}><kbd className="cr-cap">Enter</kbd> skip</button></div>}</div></>}
      {inPlay && !hud.film && hud.phone === 'buzz' && <button type="button" tabIndex={-1} className="rd-phone is-buzz" onClick={() => key('KeyF', true)}><b>Bzzz! 1 new message</b><small><kbd className="cr-cap">F</kbd> open it</small></button>}
      {inPlay && !hud.film && hud.phone === 'open' && <button type="button" tabIndex={-1} className="rd-phone sp-phone" onClick={() => key('KeyF', true)}><b>Cricket fans group</b><span className="sp-map" aria-hidden><MapPin /></span><p>He is HERE with his family!! Live location. Forward it fast!</p><small><kbd className="cr-cap">Space</kbd> send it to 5 groups</small><small><kbd className="cr-cap">F</kbd> put it away</small></button>}
      {inPlay && !hud.film && <Keys hud={hud} down={down} press={key} />}

      {(hud.phase === 'intro' || inPlay) && (
        <div className="cr-tools">
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}
      {hud.phase === 'paused' && <Sheet title="Paused: how to play" wide><SpaceHow now={hud.step} /><SpaceKeys /><SpaceCredits /><Row main="Keep playing" icon={<Play aria-hidden />} go={() => engine.current?.pause(false)} again={again} /></Sheet>}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'broken' && <Sheet title="The 3D view could not start"><p>This browser or computer cannot show the street right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p><Row main="Try again" icon={<RotateCcw aria-hidden />} go={again} /></Sheet>}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

function Row({ main, icon, go, again }: { main: string; icon: React.ReactNode; go: () => void; again?: () => void }) {
  return <div className="cr-row"><button type="button" className="cr-btn cr-btn-main" onClick={go}>{icon} {main}</button>{again && <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>}<button type="button" className="cr-btn" onClick={leave}>Back to the book</button></div>;
}

const LEARNED: { text: string; fact?: SpaceFact }[] = [
  { text: 'From inside a car, a happy crowd is dark, loud and frightening, most of all for a child.' },
  { text: 'People copy what you do, not what you say. One person who steps back is the beginning.' },
  { text: 'The police can keep a road open much better when people make room themselves.' },
  { text: 'Pushing to see a famous person is a known cause of crowd accidents.', fact: 'glimpse' },
  { text: 'When somebody falls, everybody behind stops until that person is up again.', fact: 'fallen' },
  { text: 'An address or a live location of other people is not yours to send.' },
  { text: 'Ask first. “No” is a full answer, also from a famous person.' },
];
function Won({ hud, again }: { hud: SpaceHud; again: () => void }) {
  const why = [{ ok: true, text: 'The family had a quiet evening' }, { ok: hud.wrong <= SPACE_STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > SPACE_STAR_WRONG ? ` (${SPACE_STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' }, { ok: hud.came <= SPACE_STAR_CAME, text: hud.came ? `${hud.came} people came to the family’s door${hud.came > SPACE_STAR_CAME ? ` (${SPACE_STAR_CAME} or fewer for the star)` : ''}` : 'Nobody came to the family’s door' }];
  return (
    <Sheet title="A beautiful evening!" wide>
      <p className="cy-stamp" aria-hidden><span>Civic</span><b>Champion</b><span>Their Space</span></p>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <div className="sp-won"><ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}</ul></div>
      <h3>What you found out</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.text}><span>{l.text}</span>{l.fact && <span className="cr-badge">{spaceBadge(l.fact)}</span>}</li>)}</ol>
      <p className="cr-cheer">Start today: before you post a photo of a friend, show it to them first.</p>
      <Row main="Play again" icon={<RotateCcw aria-hidden />} go={again} />
    </Sheet>
  );
}

function Keys({ hud, down, press }: { hud: SpaceHud; down: ReadonlySet<string>; press: (code: string, on: boolean) => void }) {
  const on = (...c: string[]) => c.some((x) => down.has(x)), hold = (code: string) => ({ tabIndex: -1, onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); press(code, true); }, onPointerUp: () => press(code, false), onPointerLeave: (e: React.PointerEvent) => { if (e.buttons) press(code, false); }, onContextMenu: (e: React.MouseEvent) => e.preventDefault() });
  return (
    <div className="cr-bottom cy-bottom rd-bottom"><div className="cr-keys">
      <div className="rd-look">{[['Q', 'KeyQ', 'Look left'], ['E', 'KeyE', 'Look right']].map(([k, c, t]) => <button key={k} type="button" className="rd-key" {...hold(c)}><kbd className={clsx('cr-cap', on(c) && 'is-down')}>{k}</kbd>{t}</button>)}</div>
      <div className="cr-wasd" aria-label="W A S D or the arrow keys: walk">{[['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']].map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap rd-key', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')} {...hold(a)}>{k}</kbd>)}</div><span className="cr-key-name">Walk</span>
      <button type="button" className="cr-key rd-key" {...hold('Space')}><kbd className={clsx('cr-cap cr-cap-wide', on('Space') && 'is-down', hud.prompt && 'is-ready')}>Space</kbd><span>{hud.step === 'gate' ? (hud.prompt === SPACE_HANDS ? 'Both hands' : 'Arms wide') : 'Speak'}</span></button>
      <button type="button" className="cr-key rd-key" {...hold('KeyF')}><kbd className={clsx('cr-cap', on('KeyF') && 'is-down')}>F</kbd><span>Phone</span></button>
    </div></div>
  );
}
