'use client';

// The Moon mission: the full-window game. The 3D world is engine.ts; this file draws everything flat on top of it.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, DoorOpen, Droplets, Eye, Filter, Lightbulb, Maximize, Pause, Play, RotateCcw, Send, Volume2, VolumeX, Wind, X, Square, Zap } from 'lucide-react';
import { closeGame, gameDrawn } from '@/lib/cell-rescue-store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { AIR_OPEN, AIR_PROBLEMS, AIR_STEPS, pct, STAGE } from '@/lib/moon-air';
import { ICE_OPEN, ICE_PROBLEMS, ICE_STAGE, ICE_STEPS } from '@/lib/moon-ice';
import { MOON_LESSON } from '@/lib/moon-lesson';
import { POWER_STEPS, PROBLEMS } from '@/lib/moon-power';
import { WATER_OPEN, WATER_PROBLEMS, WATER_STAGE, WATER_STEPS } from '@/lib/moon-water';
import { moonHud, VIEWS, type StageWords, type View } from '@/lib/moon-store';
import { useStore } from '@/lib/store';
import { AirLearned, FilterPanel, JarTable, LitmusTable } from './AirPanel';
import { playDrop } from './drop';
import { MoonEngine } from './engine';
import { HelmetTable, IceLearned, MachinePanel, MirrorTable } from './IcePanel';
import { CircuitMap, Coach, Learned } from './PowerPanel';
import { FilterTable, FluidTable, GateTable, WaterLearned } from './WaterPanel';
import './moon.css';

/** The short ways into a job on the opening page: only on the developer's computer (owner 2026-12-26). */
const DEV = process.env.NODE_ENV !== 'production';
const VIEW_NAMES: Record<View, string> = { behind: 'Behind', eyes: 'My eyes', front: 'Front', side: 'Side' };
/** One small drawing for each view: the pack on the back, an eye, the helmet from the front and from the side. */
const VIEW_ICONS: Record<View, ReactNode> = {
  behind: <svg viewBox="0 0 24 24" aria-hidden><path d="M8 8.2a4.2 4.2 0 1 1 8 0" /><rect x="6" y="8.2" width="12" height="12.3" rx="2.6" /><path d="M9.5 12h5M9.5 15.5h5" /></svg>,
  eyes: <Eye aria-hidden />,
  front: <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="11" r="8.2" /><rect x="6.8" y="7.6" width="10.4" height="7" rx="3.4" fill="currentColor" fillOpacity="0.35" /><path d="M7.5 21h9" /></svg>,
  side: <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="11" r="8.2" /><path d="M19.6 7.6h-4.2a3.5 3.5 0 0 0 0 7h4.2" fill="currentColor" fillOpacity="0.35" /><path d="M7.5 21h9" /></svg>,
};

export default function MoonScreen() {
  const [round, setRound] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(<Round key={round} again={() => setRound((r) => r + 1)} />, document.body);
}

/** The four missions as stops on one road over the Moon. */
function MissionMap() {
  const stops = [
    { icon: <Zap aria-hidden />, name: 'Power for the base', what: 'Join real circuits: series and parallel', open: true },
    { icon: <Wind aria-hidden />, name: 'Clean air', what: 'Opens when Mission 1 is complete', open: AIR_OPEN },
    { icon: <Droplets aria-hidden />, name: 'Water from ice', what: 'Opens when Mission 2 is complete', open: ICE_OPEN },
    { icon: <Filter aria-hidden />, name: 'Clean the water', what: 'Opens when Mission 3 is complete', open: WATER_OPEN },
  ];
  const road = 'M-10 62 C30 30 60 30 110 50 S230 40 290 52 S420 70 392 108 S250 112 200 116 S20 110 12 146 S70 190 120 178 S240 168 300 180 S380 176 420 160';
  return (
    <div className="mw-quest">
      <svg viewBox="0 0 410 226" preserveAspectRatio="none" aria-hidden>
        <g className="mw-craters"><ellipse cx="205" cy="22" rx="22" ry="8" /><ellipse cx="60" cy="112" rx="26" ry="9" /><ellipse cx="330" cy="119" rx="16" ry="6" /><ellipse cx="206" cy="208" rx="30" ry="9" /><ellipse cx="398" cy="24" rx="16" ry="7" /></g>
        <path d={road} className="mw-road-edge" /><path d={road} className="mw-road" /><path d={road} className="mw-road-line" />
      </svg>
      <ol>{stops.map((s, i) => s.open && <li key={s.name}><b>{s.icon}</b><p><strong><small>Mission {i + 1}:</small> {s.name}</strong><span>{s.what}</span></p></li>)}</ol>
    </div>
  );
}

function Round({ again }: { again: () => void }) {
  const host = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null), needle = useRef<HTMLSpanElement>(null), blip = useRef<HTMLSpanElement>(null);
  const engine = useRef<MoonEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const [hidden, setHidden] = useState(false);
  const hud = useStore(moonHud);
  /** the start button is clicked: the drop falls, and then the mission starts */
  const [drop, setDrop] = useState(false), rain = useRef<HTMLCanvasElement>(null), calm = useReducedMotion(), ready = hud.phase === 'ready';

  const onKey = useCallback((code: string, on: boolean) => {
    setDown((old) => {
      const next = new Set(old);
      if (on) next.add(code); else next.delete(code);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!host.current || !marker.current || !needle.current || !blip.current) return;
    try {
      engine.current = new MoonEngine({ host: host.current, marker: marker.current, needle: needle.current, blip: blip.current, low: isLowPower(), onKey });
    } catch (e) {
      console.error('[moon-walk] 3D could not start', e);
      moonHud.set({ phase: 'broken' }); gameDrawn();
    }
    // dev only: the engine from the console, for screenshots
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __moon?: unknown }).__moon = engine;
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey]);

  const go = useCallback(() => { setDrop(false); engine.current?.start(); root.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!drop || !ready || !root.current || !rain.current || !engine.current) return;
    return playDrop({ root: root.current, canvas: rain.current, engine: engine.current, calm, done: go });
  }, [drop, ready, calm, go]);

  // after part 8 the student can hide the card; key B plays the lesson again and brings it back
  const over = !!hud.talk?.over;
  useEffect(() => { if (!over) setHidden(false); }, [over]);
  const inside = hud.part === 'base', air = inside ? hud.air : null, water = inside ? hud.water : null, ice = inside ? null : hud.ice, job = inside ? null : hud.job, doing = air ?? water ?? ice ?? job, back = () => root.current?.focus({ preventScroll: true }); // the keys work again after a click
  const space = hud.part === 'space', talk = space || inside || (over && hidden) || ((job || ice) && !hud.talk?.on) ? null : hud.talk, stood = space && hud.stood, playing = hud.phase === 'play';
  const key = (label: string, codes: string[], wide = false) => <kbd className={clsx(wide && 'is-wide', codes.some((c) => down.has(c)) && 'is-down')}>{label}</kbd>;
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.(); };
  const task = space
    ? ['Fly to the handrail light', 'Check the antenna', 'Come back to the hatch'][hud.goal]
    : ['Walk to the yellow light', 'Jump inside the light', 'Get on the Moon buggy', 'Drive to the research module'][hud.goal];

  return (
    <div ref={root} className={clsx('mw', talk && 'has-talk', doing && 'has-job', ready && 'is-ready')} tabIndex={-1} role="application" aria-label="Lunar mission" onPointerDown={(e) => e.stopPropagation() /* a finger dragged to look around must not turn the page of the book */}>
      <div ref={host} className="mw-world" />
      {hud.view === 'eyes' && <div className="mw-visor" aria-hidden />}

      <header className="mw-title">
        <p className="mw-name">Lunar Mission</p>
        <p className="mw-part">{space ? 'Part 1 · Outside the station' : water ? 'Mission 4 · Clean the water' : inside ? 'Mission 2 · Clean air' : ice ? 'Mission 3 · Water from ice' : job ? 'Mission 1 · Power' : 'Part 2 · On the Moon'}</p>
      </header>
      {job && (
        <div className="mw-side">
          {playing && <Coach name="Mission 1" steps={POWER_STEPS} step={job.step} problem={PROBLEMS[job.step]} solved={job.step === 'done'} job={job} onNext={() => { engine.current?.next(); back(); }} onHint={() => { engine.current?.hint(); back(); }} />}
          {job.step !== 'cables' && <CircuitMap job={job} onPower={() => { engine.current?.power(); back(); }} onClear={() => { engine.current?.clearCables(); back(); }} />}
        </div>
      )}

      {air && playing && (
        <div className="mw-side">
          <Coach name="Mission 2" steps={AIR_STEPS} step={air.step} problem={AIR_PROBLEMS[air.step]} solved={air.step === 'done'} job={air} onNext={() => { engine.current?.next(); back(); }} onHint={() => { engine.current?.hint(); back(); }} />
          {air.step === 'proof' && <LitmusTable air={air} />}
          {(air.step === 'jars' || air.step === 'found' || (air.step === 'fit' && !air.slot)) && <JarTable air={air} onPump={air.step === 'jars' ? () => { engine.current?.power(); back(); } : undefined} />}
          {(air.slot || air.fan) && <FilterPanel air={air} onFan={air.step === 'fit' || air.step === 'proof' ? () => { engine.current?.power(); back(); } : undefined} />}
        </div>
      )}

      {ice && playing && (
        <div className="mw-side is-tall">
          <Coach name="Mission 3" steps={ICE_STEPS} step={ice.step} problem={ICE_PROBLEMS[ice.step]} solved={ice.step === 'done'} job={ice} onNext={() => { engine.current?.next(); back(); }} onHint={() => { engine.current?.hint(); back(); }} />
          {(ice.step === 'mirrors' || ice.step === 'found') && <MirrorTable ice={ice} />}
          {ice.step === 'proof' && <HelmetTable ice={ice} />}
          {(['aim', 'focus', 'melt', 'half'].includes(ice.step) || ice.on !== null) && <MachinePanel ice={ice} onCover={ice.step === 'proof' ? () => { engine.current?.power(); back(); } : undefined} />}
        </div>
      )}

      {water && playing && (
        <div className="mw-side is-tall">
          <Coach name="Mission 4" steps={WATER_STEPS} step={water.step} problem={WATER_PROBLEMS[water.step]} solved={water.step === 'done'} job={water} onNext={() => { engine.current?.next(); back(); }} onHint={() => { engine.current?.hint(); back(); }} />
          {['known', 'filter', 'through'].includes(water.step) && <FilterTable water={water} onPump={water.step === 'filter' ? () => { engine.current?.power(); back(); } : undefined} />}
          {['tube', 'chosen', 'share', 'enough'].includes(water.step) && <GateTable water={water} onPump={water.step === 'tube' || water.step === 'share' ? () => { engine.current?.power(); back(); } : undefined} />}
          {(water.step === 'proof' || water.step === 'done') && <FluidTable water={water} onPump={water.step === 'proof' ? () => { engine.current?.power(); back(); } : undefined} />}
        </div>
      )}

      <div className="mw-suit" aria-label="Spacesuit readings">
        <Gauge label="Oxygen" value={hud.oxygen} />
        {air ? <Gauge label="CO₂ in the base" value={air.co2 * 50} text={pct(air.co2)} warm /> : <Gauge label="CO₂ in suit" value={hud.co2} warm />}
        <Gauge label="Battery" value={hud.battery} />
        <p className="mw-ok"><span>Suit pressure</span><b>OK</b></p>
        <p className="mw-ok"><span>Gravity</span><b>{space ? 'Weightless' : '1.6 m/s²'}</b></p>
      </div>

      <div className="mw-tools">
        <button type="button" onClick={() => engine.current?.setMuted(!hud.muted)} aria-label={hud.muted ? 'Sound on' : 'Sound off'}>{hud.muted ? <VolumeX /> : <Volume2 />}<span>{hud.muted ? 'Sound on' : 'Sound off'}</span></button>
        <button type="button" onClick={full} aria-label="Full screen"><Maximize /><span>Full screen</span></button>
        <button type="button" onClick={() => engine.current?.pause(true)} aria-label="Pause"><Pause /><span>Pause</span></button>
        <button type="button" onClick={closeGame} aria-label="Leave the game"><X /><span>Leave</span></button>
      </div>

      <div className="mw-views" role="group" aria-label="View (V)">
        {VIEWS.map((v) => <button key={v} type="button" className={`is-${v}`} aria-label={VIEW_NAMES[v]} aria-pressed={hud.view === v} onClick={() => { engine.current?.setView(v); root.current?.focus({ preventScroll: true }); }}>{VIEW_ICONS[v]}<span>{VIEW_NAMES[v]}</span></button>)}
        <kbd>V</kbd>
      </div>

      <div className="mw-top">
        {talk && (
          <section className={clsx('mw-talk', talk.over && 'is-over')} aria-label="Moon lesson">
            <button type="button" className="mw-play" onClick={() => { engine.current?.toggleVoice(); root.current?.focus({ preventScroll: true }); }}>{talk.on ? <Square /> : <Play />}{talk.on ? 'Stop' : talk.over ? 'Play again' : 'Play'}</button>
            <div>
              <p className="mw-who"><b>Bindu Ma&rsquo;am</b> · AI teacher · {talk.over ? 'Lesson complete' : `${talk.part + 1} of ${MOON_LESSON.length}`}</p>
              {!talk.over && <p className="mw-line">{talk.line}</p>}
            </div>
            {talk.over && <button type="button" className="mw-hide" onClick={() => { setHidden(true); root.current?.focus({ preventScroll: true }); }}><X />Hide</button>}
          </section>
        )}
        {playing && !doing && hud.radio && <p className="mw-radio" role="status">{hud.radio}</p>}
      </div>
      {playing && !inside && hud.talk && !hud.talk.over && MOON_LESSON[hud.talk.part].shows && <p className="mw-shows">{MOON_LESSON[hud.talk.part].shows}</p>}
      <div ref={marker} className={clsx('mw-marker', !playing && 'is-off')} />

      {hud.jump && (
        <div className="mw-jump" role="status">
          <p><b>{hud.jump.height.toFixed(1)} m</b><span>high on the Moon</span></p>
          <p><b>{hud.jump.seconds.toFixed(1)} s</b><span>in the air</span></p>
          <p><b>{hud.jump.earth.toFixed(1)} m</b><span>the same push on Earth</span></p>
        </div>
      )}

      <div className="mw-keys" aria-label={space ? 'W A S D: fly, or walk when you stand. Space: push off, up. C: down. X: stop. F: wave.' : 'W A S D: walk. Space: jump. Shift: long hops. E: get on or off the buggy. F: wave. B: stop or play the teacher. In a mission: E takes or plugs in a cable, the air hose or a filter, X puts it back, Q is the power switch, the pump or the fan, Enter goes on. At a beaker E dips the red litmus paper and X the blue one. At a wheel E holds it or lets go, A and D turn it, and Q opens the cover of the mirror. In the water room E opens or closes a gate, turns the water wheel up or tests a fluid, X turns the wheel down, and Q starts the pump.'}>
        <div className="mw-wasd">
          <div>{key('W', ['KeyW', 'ArrowUp'])}</div>
          <div>{key('A', ['KeyA', 'ArrowLeft'])}{key('S', ['KeyS', 'ArrowDown'])}{key('D', ['KeyD', 'ArrowRight'])}</div>
          <small>{hud.ride ? 'Drive' : ice?.hold ? 'A D: turn the wheel' : space && !stood ? 'Fly' : 'Walk'}</small>
        </div>
        <div className="mw-more">
          {!inside && <p>{key('Space', ['Space'], true)}<small>{hud.ride ? 'Brake' : stood ? 'Push off' : space ? 'Up' : 'Jump'}</small></p>}
          {space
            ? <><p>{key('C', ['KeyC'])}<small>Down</small></p><p>{key('X', ['KeyX'])}<small>Stop</small></p></>
            : hud.ride || inside ? null : <p>{key('Shift', ['ShiftLeft', 'ShiftRight'], true)}<small>Long hops</small></p>}
          {!space && !inside && <p className={clsx(!(ice ? ice.prompt?.e : job && job.step !== 'done' ? job.prompt?.e : hud.near) && 'is-dim')}>{key('E', ['KeyE'])}<small>{hud.ride ? 'Get off' : ice ? 'Use' : job && job.step !== 'done' ? 'Cable' : 'Buggy'}</small></p>}
          {air && <><p className={clsx(!air.prompt?.e && 'is-dim')}>{key('E', ['KeyE'])}<small>Use</small></p><p className={clsx(!air.prompt?.x && 'is-dim')}>{key('X', ['KeyX'])}<small>{air.step === 'proof' && !air.hold ? 'Blue paper' : 'Put back'}</small></p><p className={clsx(!['jars', 'fit', 'proof'].includes(air.step) && 'is-dim')}>{key('Q', ['KeyQ'])}<small>{air.step === 'fit' || air.step === 'proof' ? 'Fan' : 'Pump'}</small></p></>}
          {water && <><p className={clsx(!water.prompt?.e && 'is-dim')}>{key('E', ['KeyE'])}<small>Use</small></p>{water.step === 'share' && <p className={clsx(!water.prompt?.x && 'is-dim')}>{key('X', ['KeyX'])}<small>Less</small></p>}<p className={clsx((!['filter', 'tube', 'share', 'proof'].includes(water.step) || water.run) && 'is-dim')}>{key('Q', ['KeyQ'])}<small>Pump</small></p></>}
          {ice?.step === 'proof' && <p className={clsx(!ice.prompt?.q && 'is-dim')}>{key('Q', ['KeyQ'])}<small>Cover</small></p>}
          <p>{key('F', ['KeyF'])}<small>Wave</small></p>
          {!space && (doing || hud.talk) && <p>{key('B', ['KeyB'])}<small>Voice</small></p>}
          <p className="mw-hint">Drag the mouse to look around</p>
        </div>
      </div>

      {playing && hud.goal >= 0 && !doing && task && <p className="mw-task"><span aria-hidden />{task}</p>}
      {playing && doing && !hud.ride && (
        <div className="mw-do">
          {doing.prompt && <p className="mw-press">{doing.prompt.e && <span><kbd>E</kbd> {doing.prompt.e}</span>}{doing.prompt.x && <span><kbd>X</kbd> {doing.prompt.x}</span>}{ice?.prompt?.q && <span><kbd>Q</kbd> {ice.prompt.q}</span>}</p>}
          {doing.tip && <p key={doing.tip} className="mw-tip" role="status"><Lightbulb aria-hidden />{doing.tip}</p>}
        </div>
      )}
      {playing && !space && !inside && !hud.ride && hud.near && (!job || job.step === 'done') && (!ice || ice.step === 'done') && <p className="mw-press"><kbd>E</kbd> Get on the buggy</p>}
      {playing && space && <button type="button" className="mw-skip" onClick={() => engine.current?.skip()}>Go to the Moon ›</button>}
      {playing && !space && !doing && !hud.home && <button type="button" className="mw-skip" onClick={() => { engine.current?.startJob(); back(); }}>Go to Mission 1: Power ›</button>}

      <div className={clsx('mw-map', inside && 'is-off')} aria-hidden><span ref={needle} className="mw-needle"><i>N</i></span><span className="mw-me" /><span ref={blip} className="mw-blip" /></div>

      <div className={clsx('mw-fade', hud.fade && 'is-on')} aria-hidden={!hud.fade} role="status">{hud.stage ? <Stage words={hud.stage} /> : <p>{hud.fade}</p>}</div>

      {ready && <div className="mw-paper" aria-hidden />}
      {ready && (
        <div className="mw-intro">
          <div className="mw-hero">
            <p className="mw-kicker">VigyanVerse · Learn &amp; Play</p>
            <h1><span>Lunar</span> <span>Mission</span></h1>
            <p className="mw-lead">Leave the station. Reach the Moon. Feel what an astronaut feels.</p>
            <div className="mw-plan">
              <ol className="mw-journey">
                <li><b>1</b><p><strong>Float on a rope</strong><span>Stand on a space station, push off and fly above the Earth</span></p></li>
                <li><b>2</b><p><strong>Walk and drive on the Moon</strong><span>High jumps, footprints that stay and a Moon buggy</span></p></li>
              </ol>
              <MissionMap />
            </div>
            <ul className="mw-facts"><li>No air to slow you</li><li>One sixth of Earth&rsquo;s pull</li><li>A black sky in daytime</li></ul>
            {DEV && <div className="mw-dev">
              <button type="button" className="mw-ghost" onClick={() => { engine.current?.startJob(); back(); }}>Go straight to Mission 1</button>
              <button type="button" className="mw-ghost" onClick={() => { engine.current?.startAir(); back(); }}>Go straight to Mission 2</button>
              <button type="button" className="mw-ghost" onClick={() => { engine.current?.startIce(); back(); }}>Go straight to Mission 3</button>
              <button type="button" className="mw-ghost" onClick={() => { engine.current?.startWater(); back(); }}>Go straight to Mission 4</button>
            </div>}
          </div>
          <button type="button" onClick={closeGame} className="mw-back"><X /> Leave</button>
        </div>
      )}
      {ready && <div className="mw-ink" aria-hidden />}
      {ready && drop && <canvas ref={rain} className="mw-rain" aria-hidden />}
      {ready && ( // outside the page that may scroll: always in sight
        <div className="mw-launch">
          <button type="button" className="mw-go" onClick={(e) => { if (drop) { if (e.detail < 2) go(); /* a second click skips the drop, a double click does not */ } else { engine.current?.wake(); setDrop(true); } }}><Play /> Start the mission</button>
          <p className="mw-small">Keyboard and mouse · Turn your sound on</p>
        </div>
      )}
      {hud.phase === 'paused' && (
        <Card eyebrow="Paused" title="Take a breath">
          <button type="button" className="mw-go" onClick={() => engine.current?.pause(false)}><Play /> Keep going</button>
          <button type="button" className="mw-ghost" onClick={again}><RotateCcw /> Start again</button>
        </Card>
      )}
      {hud.phase === 'done' && job && (
        <Learned job={job}>
          {AIR_OPEN && <p className="mw-nextup"><Wind aria-hidden /><span><b>Next · {STAGE.next}</b>{STAGE.why}</span></p>}
          {AIR_OPEN && <button type="button" className="mw-go" onClick={() => { engine.current?.startAir(); back(); }}><DoorOpen /> Start Mission 2</button>}
          <button type="button" className={AIR_OPEN ? 'mw-ghost' : 'mw-go'} onClick={() => { engine.current?.explore(); back(); }}><Play /> Keep exploring</button>
          <button type="button" className="mw-ghost" onClick={() => { engine.current?.startJob(); back(); }}><RotateCcw /> Do Mission 1 again</button>
        </Learned>
      )}
      {hud.phase === 'done' && air && (
        <AirLearned air={air}>
          {ICE_OPEN && <p className="mw-nextup"><Droplets aria-hidden /><span><b>Next · {ICE_STAGE.next}</b>{ICE_STAGE.why}</span></p>}
          {ICE_OPEN && <button type="button" className="mw-go" onClick={() => { engine.current?.startIce(); back(); }}><DoorOpen /> Start Mission 3</button>}
          <button type="button" className={ICE_OPEN ? 'mw-ghost' : 'mw-go'} onClick={() => { engine.current?.startAir(); back(); }}><RotateCcw /> Do Mission 2 again</button>
          <button type="button" className="mw-ghost" onClick={() => { engine.current?.explore(); back(); }}><Play /> Look around</button>
        </AirLearned>
      )}
      {hud.phase === 'done' && ice && (
        <IceLearned ice={ice}>
          {WATER_OPEN && <p className="mw-nextup"><Filter aria-hidden /><span><b>Next · {WATER_STAGE.next}</b>{WATER_STAGE.why}</span></p>}
          {WATER_OPEN && <button type="button" className="mw-go" onClick={() => { engine.current?.startWater(); back(); }}><DoorOpen /> Start Mission 4</button>}
          <button type="button" className={WATER_OPEN ? 'mw-ghost' : 'mw-go'} onClick={() => { engine.current?.startIce(); back(); }}><RotateCcw /> Do Mission 3 again</button>
          <button type="button" className="mw-ghost" onClick={() => { engine.current?.explore(); back(); }}><Play /> Look around</button>
        </IceLearned>
      )}
      {hud.phase === 'done' && water && (
        <WaterLearned water={water}>
          <button type="button" className="mw-go" onClick={() => { engine.current?.sendReady(); back(); }}><Send /> Send: “Moon base is ready”</button>
          <button type="button" className="mw-ghost" onClick={() => { engine.current?.startWater(); back(); }}><RotateCcw /> Do Mission 4 again</button>
          <button type="button" className="mw-ghost" onClick={() => { engine.current?.explore(); back(); }}><Play /> Look around</button>
        </WaterLearned>
      )}
      {hud.phase === 'done' && !doing && (
        <Card eyebrow="You reached the base" title="But the base is dark">
          <p>No light, no heat, no radio. New astronauts are on their way. Can you bring the power back?</p>
          <button type="button" className="mw-go" onClick={() => { engine.current?.startJob(); back(); }}><Zap /> Mission 1: Power</button>
          <button type="button" className="mw-ghost" onClick={() => { engine.current?.explore(); back(); }}><Play /> Keep exploring</button>
          <button type="button" className="mw-ghost" onClick={again}><RotateCcw /> Start again</button>
        </Card>
      )}
      {hud.phase === 'broken' && (
        <Card eyebrow="Lunar Mission" title="The 3D world could not start">
          <p>Close other tabs and try again.</p>
          <button type="button" className="mw-go" onClick={again}><RotateCcw /> Try again</button>
        </Card>
      )}
    </div>
  );
}

/** One mission is done, the next one begins. */
function Stage({ words }: { words: StageWords }) {
  return (
    <div className="mw-stage">
      <p className="mw-stage-done"><Check aria-hidden />{words.done}</p>
      <h2>{words.cheer}</h2>
      <i aria-hidden />
      <small>Now</small>
      <h3>{words.next}</h3>
      <p>{words.why}</p>
    </div>
  );
}

function Gauge({ label, value, text, warm }: { label: string; value: number; text?: string; warm?: boolean }) {
  return (
    <div className={clsx('mw-gauge', warm && 'is-warm')}>
      <p><span>{label}</span><b>{text ?? `${value}%`}</b></p>
      <i><em style={{ width: `${value}%` }} /></i>
    </div>
  );
}

function Card({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mw-shade">
      <div className="mw-card" role="dialog" aria-label={title}>
        <p className="mw-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}
