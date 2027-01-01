'use client';

// Clean City Mission: the full-window game. The 3D lane is engine.ts; this file draws the cards on top of it. Shared pieces come from
// Learn & Play (cell-rescue.css, parts.tsx); the colours are Civic Sense's own (city.css): no white, black or blue letters.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Pause, Play, RotateCcw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { clock, gameDrawn } from '@/lib/cell-rescue-store';
import { CITY_STAR_LEFT, CITY_STAR_WRONG, CITY_STEPS, CITY_TIME, LITTER, cityBadge, cityHud, type CityFact, type CityHud } from '@/lib/city-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { leave, Sheet, Tool } from '../../cell-rescue/parts';
import { sign } from '../sign-font';
import { CityCredits, CityHow, CityKeys } from './CityHow';
import { CityEngine } from './engine';
import '../../cell-rescue/cell-rescue.css';
import './city.css';

export default function CityScreen() {
  const [round, setRound] = useState(0), [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body) : null;
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), tag = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), engine = useRef<CityEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set()), reduced = useReducedMotion(), hud = useStore(cityHud);
  const onKey = useCallback((code: string, on: boolean) => setDown((old) => { if (old.has(code) === on) return old; const next = new Set(old); if (on) next.add(code); else next.delete(code); return next; }), []);
  useEffect(() => {
    if (!host.current || !prompt.current || !tag.current) return;
    try { engine.current = new CityEngine({ host: host.current, promptEl: prompt.current, tagEl: tag.current, low: isLowPower(), reduced, onKey }); } catch (e) { console.error('[city] 3D could not start', e); cityHud.set({ phase: 'broken' }); gameDrawn(); }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced]);
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as { __city?: unknown }).__city = engine; }, []); // for tests on localhost

  const inPlay = hud.phase === 'play' || hud.phase === 'paused', left = CITY_TIME - hud.seconds, at = CITY_STEPS.findIndex((s) => s.id === hud.step);
  return (
    <div ref={root} className={clsx('cr-root cy-root', sign.variable)} role="dialog" aria-modal="true" aria-label="Clean City Mission" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />
      <div className={clsx('cy-bars', hud.film && 'is-on')} aria-hidden />
      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden><kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd><span>{hud.prompt}</span>{hud.pull > 0 && <i className="cy-pull" style={{ transform: `scaleX(${hud.pull})` }} />}</div>

      {hud.phase === 'intro' && <div className="cr-title cy-title"><h2>Clean City Mission</h2><p className="cr-title-line">One lane, one morning, and you.</p><p className="cr-title-skip">Press any game key to begin</p></div>}

      {inPlay && !hud.film && (
        <section className="cr-card" aria-label="Mission">
          <p className="cr-card-head"><b>Clean City</b></p>
          <ol className="cr-steps">{CITY_STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{s.text}</li>)}</ol>
          {hud.step === 'collect' && <Meter name="In the sack" n={hud.collected} of={LITTER.length} />}
          {hud.step === 'sort' && <Meter name="Sorted" n={hud.sorted} of={LITTER.length} />}
          {hud.step === 'wall' && <Meter name="Clean" n={Math.round(hud.wall * 100)} of={100} unit="%" />}
          {hud.step === 'drain' && <Meter name="Pulled out" n={hud.clumps} of={5} />}
          {hud.step === 'corner' && <Meter name="Chosen for tonight" n={hud.placed.length - hud.spent.length} of={3} />}
          {hud.step === 'corner' && hud.bags !== null && <p className="cy-bags">Bags last night: <b>{hud.bags}</b></p>}
        </section>
      )}
      {inPlay && (
        <div className="cr-top">
          <div className="cr-say"><span className="cr-face"><TeacherAvatar teacher="tulsi" size={26} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span><p><small>Tulsi Ma&rsquo;am, your AI teacher</small>{hud.line}</p></div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{cityBadge(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && hud.film && <div className="cy-film"><b>{hud.film}</b><span><kbd className="cr-cap">Space</kbd> faster</span></div>}
      {/* the name floats over the thing in his hand: the engine moves it */}
      <div ref={tag} className="cy-tag">{inPlay && !hud.film && hud.item && <p key={hud.item} className="cy-item">{hud.item}</p>}</div>
      {inPlay && !hud.film && <Keys hud={hud} down={down} hold={(on) => engine.current?.hold(on)} />}

      {(hud.phase === 'intro' || inPlay) && (
        <div className="cr-tools">
          {inPlay && hud.step !== 'corner' && !hud.film && <span className={clsx('cr-clock', left <= 60 && 'is-soon', left <= 20 && 'is-last')}><small>Truck comes in</small>{clock(left)}</span>}
          <Tool label={hud.muted ? 'Sound on (M)' : 'Sound off (M)'} onClick={() => engine.current?.setMuted(!hud.muted)}>{hud.muted ? <VolumeX /> : <Volume2 />}</Tool>
          <Tool label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}); }}><Maximize /></Tool>
          <Tool label="Pause (Esc)" onClick={() => engine.current?.pause(true)}><Pause /></Tool>
          <Tool label="Leave the game" onClick={leave}><X /></Tool>
        </div>
      )}
      {hud.phase === 'paused' && <Sheet title="Paused: how to play" wide><CityHow now={hud.step} /><CityKeys /><CityCredits /><Row main="Keep playing" icon={<Play aria-hidden />} go={() => engine.current?.pause(false)} again={again} /></Sheet>}
      {hud.phase === 'won' && <Won hud={hud} again={again} />}
      {hud.phase === 'lost' && (
        <Sheet title="The truck has gone. So close!">
          <p>You completed <b>{at} of {CITY_STEPS.length}</b> jobs, with {hud.wrong} wrong move{hud.wrong === 1 ? '' : 's'}.</p>
          <ol className="cr-status">{CITY_STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span><span>{s.text}</span><b>{i < at ? 'Done' : i === at ? 'Stopped here' : 'Not reached'}</b></li>)}</ol>
          <p className="cr-lost-tip"><b>Next time:</b> hold Shift to run, and walk the lane from one end to the other.</p>
          <p className="cr-cheer">Good try! You know the lane now, so the next morning will be faster.</p>
          <Row main="Try again" icon={<RotateCcw aria-hidden />} go={again} />
        </Sheet>
      )}
      {hud.phase === 'broken' && <Sheet title="The 3D view could not start"><p>This browser or computer cannot show the lane right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p><Row main="Try again" icon={<RotateCcw aria-hidden />} go={again} /></Sheet>}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
    </div>
  );
}

const Meter = ({ name, n, of, unit = '' }: { name: string; n: number; of: number; unit?: string }) => <p className="cy-meter"><span>{name}</span><b>{unit ? `${n}${unit}` : `${n}/${of}`}</b><i aria-hidden><em style={{ transform: `scaleX(${n / of})` }} /></i></p>;

function Row({ main, icon, go, again }: { main: string; icon: React.ReactNode; go: () => void; again?: () => void }) {
  return <div className="cr-row"><button type="button" className="cr-btn cr-btn-main" onClick={go}>{icon} {main}</button>{again && <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>}<button type="button" className="cr-btn" onClick={leave}>Back to the book</button></div>;
}

const LEARNED: { text: string; fact?: CityFact }[] = [
  { text: 'Peels and tea leaves rot and become compost.', fact: 'bioRots' },
  { text: 'Plastic does not rot. It stays for years and blocks our drains.', fact: 'staysLong' },
  { text: 'Every home sorts its waste into four groups.', fact: 'wetBin' },
  { text: 'Public property belongs to all of us.', fact: 'publicProperty' },
  { text: 'A dirty corner comes back until the reason for it is gone.' },
];
function Won({ hud, again }: { hud: CityHud; again: () => void }) {
  const why = [{ ok: true, text: 'The lane is clean, and stays clean' }, { ok: hud.wrong <= CITY_STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > CITY_STAR_WRONG ? ` (${CITY_STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' }, { ok: CITY_TIME - hud.seconds >= CITY_STAR_LEFT, text: 'Ready 1 minute before the truck' }];
  return (
    <Sheet title="Not one bag!" wide>
      <p className="cy-stamp" aria-hidden><span>Civic</span><b>Champion</b><span>Clean City</span></p>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}</ul>
      <h3>What you found out</h3>
      <ol className="cr-learned">{LEARNED.map((l) => <li key={l.text}><span>{l.text}</span>{l.fact && <span className="cr-badge">{cityBadge(l.fact)}</span>}</li>)}</ol>
      <p className="cr-cheer">Start today: keep your wrapper until you find a bin.</p>
      <Row main="Play again" icon={<RotateCcw aria-hidden />} go={again} />
    </Sheet>
  );
}

function Keys({ hud, down, hold }: { hud: CityHud; down: ReadonlySet<string>; hold: (on: boolean) => void }) {
  const on = (...c: string[]) => c.some((x) => down.has(x)), scrub = hud.step === 'wall' && hud.held === 'brush' && !hud.prompt;
  return (
    <div className="cr-bottom cy-bottom"><div className="cr-keys">
      <div className="cr-wasd" aria-label="W A S D or the arrow keys: walk">{[['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']].map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')}>{k}</kbd>)}</div><span className="cr-key-name">Walk</span>
      <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); hold(true); }} onPointerUp={() => hold(false)} onPointerLeave={() => hold(false)}><kbd className={clsx('cr-cap cr-cap-wide', on('Space') && 'is-down', (hud.prompt || scrub) && 'is-ready')}>Space</kbd><span>{scrub ? 'Hold to scrub' : hud.prompt?.startsWith('Hold') ? 'Hold to pull' : hud.step === 'sort' ? 'Throw' : 'Do it'}</span></button>
      <span className="cr-key"><kbd className={clsx('cr-cap cr-cap-mid', on('ShiftLeft', 'ShiftRight') && 'is-down')}>Shift</kbd><span>Run</span></span>
    </div></div>
  );
}
