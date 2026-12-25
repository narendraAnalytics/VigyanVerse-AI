'use client';

// The AI Detective (mission 4): the full-window game. The 3D world is engine.ts; this file draws everything flat on top of it, in the
// same style as missions 1 to 3 (cell-rescue.css), plus the opened phone and the red town at the top (detective.css).
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Check, Maximize, Moon, Pause, Play, RotateCcw, Send, Star, Volume2, VolumeX, X } from 'lucide-react';
import { clock, gameDrawn } from '@/lib/cell-rescue-store';
import { SURE, SURE_MEANS, TOWN_STAR_LEFT, TOWN_STAR_WRONG, TOWN_TIME, badgeOf, detectiveHud, type AskedPlace, type DetectiveHud, type DetectiveStep, type ModuleFact, type OpenPhone, type PrintLook, type TownMessage } from '@/lib/detective-store';
import { useStore } from '@/lib/store';
import { isLowPower, useReducedMotion } from '@/lib/device';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { HowSteps, KeyPanel } from '../cell-rescue/HowToPlay';
import { leave, Sheet, Tool } from '../cell-rescue/parts';
import { DetectiveEngine } from './engine';
import { playVideo } from './follow';
import { MADE, REAL, type Night } from './nights';
import { video } from './school';
import { printPicture } from './trail-world';
import '../cell-rescue/cell-rescue.css';
import './detective.css';

const STEPS: { id: DetectiveStep; text: string }[] = [
  { id: 'follow', text: 'Follow the video home' },
  { id: 'corridor', text: 'Search the corridor' },
  { id: 'sources', text: 'Ask two real sources' },
  { id: 'machine', text: 'Enter the AI machine' },
  { id: 'tell', text: 'Tell the town' },
];
/** The name of job 4 would tell the answer, so it stays closed until the student is there. */
const stepName = (i: number, at: number, night: Night) => (i !== 3 ? STEPS[i].text : at < 3 ? 'One last test' : night.test.step);

export default function DetectiveScreen() {
  const [round, setRound] = useState(0);
  // the first game is always the first night
  const [night, setNight] = useState<Night>(MADE);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  // the opening plays once per visit, not on "Start again"
  return createPortal(<Round key={round} night={night} opening={round === 0} again={(next) => { if (next) setNight(next); setRound((r) => r + 1); }} />, document.body);
}

function Round({ again: start, opening, night }: { again: (next?: Night) => void; opening: boolean; night: Night }) {
  const again = () => start();
  const host = useRef<HTMLDivElement>(null), prompt = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null);
  const engine = useRef<DetectiveEngine | null>(null);
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const reduced = useReducedMotion();
  const hud = useStore(detectiveHud);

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
      engine.current = new DetectiveEngine({ night, host: host.current, promptEl: prompt.current, low: isLowPower(), reduced, opening, onKey });
    } catch (e) {
      console.error('[ai-detective] 3D could not start', e);
      detectiveHud.set({ phase: 'broken' }); gameDrawn();
    }
    root.current?.focus({ preventScroll: true });
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [onKey, reduced, opening, night]);

  // dev only: read the state from the console, for screenshots
  useEffect(() => { if (process.env.NODE_ENV !== 'production') (window as unknown as { __detective?: unknown }).__detective = engine; }, []);

  const inPlay = hud.phase === 'play' || hud.phase === 'paused';
  return (
    <div ref={root} className="cr-root is-detective" role="dialog" aria-modal="true" aria-label="The AI Detective, mission 4" tabIndex={-1}>
      <div ref={host} className="cr-host" />
      <div className="cr-vignette" aria-hidden />

      <div ref={prompt} className={clsx('cr-prompt', hud.prompt && hud.phase === 'play' && 'is-on')} aria-hidden>
        <kbd className={clsx('cr-cap', down.has('Space') && 'is-down')}>Space</kbd>
        <span>{hud.prompt}</span>
      </div>

      {(hud.phase === 'opening' || hud.phase === 'intro') && (
        <div className="cr-opening">
          <div className={clsx('cr-title is-leaf ad-title', hud.shot > 0 && 'is-gone')}>
            <p className="cr-title-small">Mission 4</p>
            <h2>The AI Detective</h2>
          </div>
          {hud.phase === 'opening' && hud.shot === 0 && <p className="cr-caption">A video says that a leopard is in the school.</p>}
          {hud.phase === 'opening' && hud.shot === 1 && <p key="on" className="cr-caption">It jumps from phone to phone. Nobody has checked it.</p>}
          {hud.phase === 'opening' && <p className="cr-skip">Press any game key to skip</p>}
        </div>
      )}

      {inPlay && <MissionCard hud={hud} night={night} />}
      {inPlay && (
        <div className="cr-top">
          <RedTown red={hud.red} />
          <div className="cr-say">
            <span className="cr-face"><TeacherAvatar teacher="arjun" size={38} mood={hud.note?.tone === 'wrong' ? 'thinking' : 'happy'} /></span>
            <p><small>Arjun Sir, your AI teacher</small>{hud.line}</p>
          </div>
          {hud.note && <div key={hud.note.id} className={clsx('cr-note', `is-${hud.note.tone}`)}><p>{hud.note.text}</p>{hud.note.fact && <span className="cr-badge">{badgeOf(hud.note.fact)}</span>}</div>}
        </div>
      )}
      {inPlay && hud.phone && !hud.inside && <Phone key={hud.phone.id} phone={hud.phone} />}
      {inPlay && hud.inside && <TheVideo tool={hud.tool} cm={hud.cm} />}
      {inPlay && hud.place && !hud.inside && <PlaceCard key={hud.place.id} place={hud.place} />}
      {inPlay && hud.trail?.look && <PrintCard key={`${hud.trail.look.kind}${hud.trail.look.back}`} look={hud.trail.look} />}
      {inPlay && hud.message && <MessageCard m={hud.message} choose={(i) => engine.current?.choose(i)} />}
      <div className={clsx('ad-dark', hud.dark && 'is-on')} aria-hidden />
      {inPlay && !hud.sent && <Keys hud={hud} down={down} press={(w) => engine.current?.press(w)} />}

      {hud.phase !== 'broken' && hud.phase !== 'lost' && hud.phase !== 'won' && (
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
          <div className="cr-two"><HowSteps small mission={4} now={hud.step} trail={night.id === 'real'} /><KeyPanel small mission={4} /></div>
          <div className="cr-row">
            <button type="button" className="cr-btn cr-btn-main" onClick={() => engine.current?.pause(false)}><Play aria-hidden /> Keep playing</button>
            <button type="button" className="cr-btn" onClick={again}><RotateCcw aria-hidden /> Start again</button>
            <button type="button" className="cr-btn" onClick={leave}>Leave the game</button>
          </div>
        </Sheet>
      )}
      {hud.phase === 'won' && <Won hud={hud} night={night} again={start} />}
      {hud.phase === 'lost' && <TimeUp hud={hud} night={night} again={again} />}
      {hud.phase === 'broken' && (
        <Sheet title="The 3D view could not start">
          <p>This browser or computer cannot show the town right now. Close other tabs and try again, or open the game in Chrome on a laptop.</p>
          <div className="cr-row">
            <button type="button" className="cr-btn cr-btn-main" onClick={again}>Try again</button>
            <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
          </div>
        </Sheet>
      )}
      <p className="sr-only" aria-live="polite">{hud.note?.text ?? hud.line}</p>
      <p className="sr-only" aria-live="polite">{hud.place ? `${hud.place.name}: ${hud.place.words} ${hud.place.how ? `How do you know? ${hud.place.how}` : ''}` : ''}</p>
      <p className="sr-only" aria-live="polite">{hud.phone ? `${hud.phone.name}. Got the video at ${hud.phone.time}. ${hud.phone.words}` : ''}</p>
    </div>
  );
}

const ROOFS = 'M0 26 V15 H14 V9 H27 V17 H36 V6 H41 V3 H49 V6 H55 V14 H70 V8 H84 V18 H93 V11 H110 V4 H122 V16 H134 V9 H141 V6 H149 V9 H156 V18 H170 V10 H186 V15 H196 V7 H210 V26 Z';
function RedTown({ red }: { red: number }) {
  return (
    <div className="ad-town" role="img" aria-label={`${red}% of the town is sure without checking`}>
      <svg viewBox="0 0 210 26" aria-hidden>
        <defs><clipPath id="ad-red"><rect width={2.1 * red} height="26" /></clipPath></defs>
        <path d={ROOFS} fill="#2d6470" /><path d={ROOFS} fill="#ff4a50" clipPath="url(#ad-red)" />
      </svg>
      <span aria-hidden>Sure without checking <b>{red}%</b></span>
    </div>
  );
}

/** The phone the student has opened: when the video came, what was written with it, how often it was sent on. */
function Phone({ phone }: { phone: OpenPhone }) {
  const video = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const g = video.current?.getContext('2d'); if (g) playVideo(g, 0, 0, 376, 236); }, []);
  return (
    <section className="ad-phone" aria-hidden>
      <div className="ad-glass">
        <p className="ad-bar"><i>{phone.name[0]}</i>{phone.name}</p>
        <div className="ad-msg"><canvas ref={video} width={376} height={236} /><p>{phone.words}</p></div>
        <p className="ad-got"><span>Came at</span><b>{phone.time}</b><span>Sent on to</span><b>{phone.sent ? `${phone.sent} phone${phone.sent > 1 ? 's' : ''}` : 'nobody yet'}</b></p>
        {phone.first !== null && <p className={clsx('ad-verdict', phone.first && 'is-first')}>{phone.first ? 'The first phone' : 'Not the first phone'}</p>}
      </div>
    </section>
  );
}

/** Job 3: what a place says, and how it knows. Whether it only copied is shown after the student has decided. */
function PlaceCard({ place }: { place: AskedPlace }) {
  return (
    <section className="ad-phone is-place" aria-hidden>
      <div className="ad-glass">
        <p className="ad-bar"><i>{place.name[0]}</i>{place.name}</p>
        <p className="ad-word">“{place.words}”</p>
        {place.how && <div className="ad-how"><b>How do you know?</b><p>“{place.how}”</p></div>}
        {place.state !== 'free' && <p className={clsx('ad-verdict', place.state === 'real' && 'is-first', place.state === 'carried' && 'is-carried')}>{place.state === 'real' ? 'It looked for itself' : place.state === 'copy' ? 'Only a copy' : 'You carry this word'}</p>}
      </div>
    </section>
  );
}

/** Job 4 behind the school: the print under the lamp beside the one from the corridor, in the same size. What it means is the student's to say. */
function PrintCard({ look }: { look: PrintLook }) {
  const mine = useRef<HTMLCanvasElement>(null), here = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (mine.current) printPicture(mine.current, 'cat'); if (here.current) printPicture(here.current, look.kind, look.back); }, [look.kind, look.back]);
  return (
    <section className="ad-phone is-print is-tool" aria-label={`${look.ask} The print from the corridor: 10.5 cm, no claw marks. This print: ${look.cm} cm, ${look.kind === 'dog' ? 'claw marks show' : 'no claw marks'}, its toes point to the ${look.back ? 'school' : 'forest'}, ${look.kind === 'old' ? 'soft edges, dry leaves lie in it' : 'sharp edges'}.`}>
      <div className="ad-glass" aria-hidden>
        <p className="ad-bar"><i>?</i>{look.ask}</p>
        <div className="ad-prints">
          <span>From the corridor</span><span>This print</span>
          <em>▲ to the forest</em>
          <canvas ref={mine} width={240} height={300} /><canvas ref={here} className="is-here" width={240} height={300} />
          <em>▼ to the school</em>
          <b>10.5 cm</b><b>{look.cm} cm</b>
        </div>
      </div>
    </section>
  );
}

/** Job 5: the message to the town. Writing: how sure is each line? Reading: the AI helper's version, line by line, before it goes out. */
function MessageCard({ m, choose }: { m: TownMessage; choose: (i: number) => void }) {
  const read = m.mode === 'read', press = (i: number) => (e: React.PointerEvent) => { e.preventDefault(); choose(i); };
  return (
    <section className={clsx('ad-phone is-message', read && 'is-read', m.watch && 'is-watch')} aria-label="The message to the town">
      <div className="ad-glass">
        <p className="ad-bar"><i>{read ? 'AI' : <Send aria-hidden />}</i>{read ? 'The AI helper’s version' : 'Message to the town'}</p>
        {read && <p className="ad-dear">Good evening, dear town!</p>}
        <ol className="ad-lines">
          {m.lines.map((l, i) => {
            const now = i === m.at;
            return (
              <li key={l.claim} className={clsx(now && 'is-now', !read && l.sure !== null && `is-sure${l.sure}`)} onPointerDown={read ? press(i) : undefined}>
                <p>{l.claim}</p>
                {l.word && <b className="ad-sure">{l.word}</b>}
                {now && m.mode === 'write' && (
                  <>
                    <small>You found: {l.found}</small>
                    <div className="ad-dial">{SURE.map((s, k) => <button key={s} type="button" tabIndex={-1} aria-pressed={m.pick === k} className={clsx(`is-sure${k}`, m.pick === k && 'is-on', l.out.includes(k as 0) && 'is-out')} onPointerDown={press(k)}>{s}</button>)}</div>
                    <small className="ad-means">{m.pick === null ? 'How sure are we?' : `= ${SURE_MEANS[m.pick]}`}</small>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        {read && <button type="button" tabIndex={-1} className={clsx('ad-send', m.at === 3 && 'is-now')} onPointerDown={press(3)}><Send aria-hidden /> Send it</button>}
      </div>
    </section>
  );
}

/** In the corridor: the video in the student's hand, to compare. At the clock it shows the clock; while measuring, the length of the light. */
function TheVideo({ tool, cm }: { tool: DetectiveHud['tool']; cm: number }) {
  const ref = useRef<HTMLCanvasElement>(null), kind = tool?.kind, at = tool?.value ?? 0, clockView = kind === 'clock';
  useEffect(() => {
    const g = ref.current?.getContext('2d'), art = clockView ? video.clock : video.still;
    if (!g || !art) return;
    g.drawImage(art, 0, 0, g.canvas.width, g.canvas.height);
    if (!clockView) return;
    const a = (at * Math.PI) / 6, r = 174 * 0.67;
    g.strokeStyle = '#0fa392'; g.lineWidth = 7; g.beginPath(); g.arc(188 + Math.sin(a) * r, 188 - Math.cos(a) * r, 29, 0, 7); g.stroke();
  }, [clockView, at]);
  return (
    <section className={clsx('ad-phone is-video', kind && 'is-tool')} aria-hidden>
      <div className="ad-glass">
        <p className="ad-bar"><i>▶</i>{clockView ? 'The clock in the video' : 'The video'}</p>
        <div className="ad-msg"><canvas key={clockView ? 'clock' : 'still'} ref={ref} width={376} height={clockView ? 376 : 236} /></div>
        {(kind === 'print' || kind === 'chart') && <p className="ad-read"><span>{kind === 'print' ? 'Your light' : 'Your print'}</span><b>{kind === 'print' ? at.toFixed(1) : cm} cm</b></p>}
        {clockView && <p className="ad-read"><span>Looked at</span><b>{tool?.seen ?? 0} of 12</b></p>}
        {!kind && <p className="ad-ask">Does it fit this corridor?</p>}
      </div>
    </section>
  );
}

const CLUES: ['print' | 'clock' | 'shadow', string][] = [['print', 'Paw print'], ['clock', 'Clock'], ['shadow', 'Shadow']];
/** Behind the school: what has to be found out at the three places where the track splits. */
const TRAIL = ['Whose prints?', 'Which way?', 'From when?'];
function MissionCard({ hud, night }: { hud: DetectiveHud; night: Night }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <section className="cr-card" aria-label="Mission">
      <p className="cr-card-head"><b>Mission 4</b> The AI Detective</p>
      <ol className="cr-steps">
        {STEPS.map((s, i) => <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')} aria-current={i === at ? 'step' : undefined}><span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>{stepName(i, at, night)}</li>)}
      </ol>
      {hud.step === 'corridor' && hud.inside ? (
        <p className="ad-case">{CLUES.map(([id, name]) => <Fragment key={id}><span>{name}</span><b className={clsx(hud.clues[id] && 'is-found')}>{hud.clues[id] ?? (id === 'print' && hud.cm ? `${hud.cm} cm, whose?` : '–')}</b></Fragment>)}</p>
      ) : hud.step === 'tell' ? (
        <p className="ad-case"><span>Lines set</span><b className={clsx(hud.said > 2 && 'is-found')}>{hud.said} of 3</b><span>Message</span><b className={clsx(hud.sent && 'is-found')}>{hud.sent ? 'sent' : 'not sent'}</b></p>
      ) : hud.trail ? (
        <p className="ad-case">{TRAIL.map((name, i) => <Fragment key={name}><span>{name}</span><b className={clsx(hud.trail!.found[i] && 'is-found')}>{hud.trail!.found[i] ?? '–'}</b></Fragment>)}</p>
      ) : hud.hall ? (
        <p className="ad-case"><span>Sets in the machine</span><b className={clsx(hud.loads.length > 1 && 'is-found')}>{hud.loads.length} of 2</b><span>Rings</span><b className={clsx(hud.rings > 4 && 'is-found')}>{hud.rings} of 5</b></p>
      ) : at >= 2 ? (
        <p className="ad-case"><span>Places asked</span><b>{hud.heard} of 6</b><span>Lamps lit</span><b className={clsx(hud.lamps > 0 && 'is-found')}>{hud.lamps} of 2</b></p>
      ) : <p className="ad-case">
        <span>Phones opened</span><b>{hud.opened}</b>
        {hud.home ? <><span>The first phone</span><b className="is-found">{hud.home}</b></> : <><span>Earliest time found</span><b>{hud.earliest ?? '–'}</b></>}
      </p>}
    </section>
  );
}

function TimeLeft({ seconds }: { seconds: number }) {
  const left = TOWN_TIME - seconds;
  return <span className={clsx('cr-clock', left <= 60 && 'is-soon', left <= 20 && 'is-last')}><small>Time left</small>{clock(left)}</span>;
}

/** NCERT's Five Checks, as the student has just done them. */
const report = ({ won }: Night): { name: string; text: string; fact: ModuleFact }[] => [
  { name: 'Source', text: 'You followed the video back to the first phone.', fact: 'knowPath' },
  { name: 'Claim type', text: won.claim, fact: 'specificCheck' },
  { name: 'Compare', text: won.compare, fact: 'twoSources' },
  { name: 'Pause', text: 'You read the message again, and found the changed line.', fact: 'rereadFirst' },
  { name: 'Confidence', text: 'You said how sure we are, and what we do not know.', fact: 'sayHowSure' },
];
function Won({ hud, night, again }: { hud: DetectiveHud; night: Night; again: (next?: Night) => void }) {
  const { won } = night, first = night === MADE;
  const why = [
    { ok: true, text: 'The town knows' },
    { ok: hud.wrong <= TOWN_STAR_WRONG, text: hud.wrong ? `${hud.wrong} wrong move${hud.wrong > 1 ? 's' : ''}${hud.wrong > TOWN_STAR_WRONG ? ` (${TOWN_STAR_WRONG} or fewer for the star)` : ''}` : 'No wrong moves' },
    { ok: TOWN_TIME - hud.seconds >= TOWN_STAR_LEFT, text: 'At least 1 minute left' },
  ];
  return (
    <Sheet title={won.title} wide>
      <div className="cr-stars" role="img" aria-label={`${hud.stars} of 3 stars`}>{why.map((w, i) => <Star key={w.text} className={clsx(w.ok && 'is-on')} style={{ animationDelay: `${0.25 + i * 0.22}s` }} />)}</div>
      <ul className="cr-why">{why.map((w) => <li key={w.text} className={w.ok ? 'is-ok' : undefined}>{w.text}</li>)}<li className="is-ok">Time used {clock(hud.seconds)}</li></ul>
      <div className="ad-told"><p><b>We checked it:</b> {won.told[0]}</p><p><b>Very likely:</b> {won.told[1]}</p><p><b>We do not know</b> {won.told[2]}</p></div>
      {won.think && <p className="ad-think">{won.think}</p>}
      <h3>Your five checks</h3>
      <ol className="cr-learned">{report(night).map((r) => <li key={r.name}><span><b>{r.name}.</b> {r.text}</span><span className="cr-badge">{badgeOf(r.fact)}</span></li>)}</ol>
      {won.care && <p className="cr-lost-tip"><b>In real life:</b> {won.care}</p>}
      {first && <p className="cr-cheer">A new night, and a new video goes round the town. Is it true?</p>}
      <div className="cr-row">
        {first && <button type="button" className="cr-btn cr-btn-main" onClick={() => again(REAL)}><Moon aria-hidden /> Next night</button>}
        <button type="button" className={clsx('cr-btn', !first && 'cr-btn-main')} onClick={() => again()}><RotateCcw aria-hidden /> Play again</button>
        {!first && <button type="button" className="cr-btn" onClick={() => again(MADE)}>The first night</button>}
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

/** The eight minutes are over: what is done, where it stopped, one tip, and a kind word (owner 2026-12-24). */
function TimeUp({ hud, night, again }: { hud: DetectiveHud; night: Night; again: () => void }) {
  const at = STEPS.findIndex((s) => s.id === hud.step);
  return (
    <Sheet title="Time is up. So close!">
      <p>The whole town is sure now, and nobody knows if the video is true. You completed <b>{at} of {STEPS.length}</b> jobs.</p>
      <ol className="cr-status">
        {STEPS.map((s, i) => (
          <li key={s.id} className={clsx(i < at && 'is-done', i === at && 'is-now')}>
            <span className="cr-tick" aria-hidden>{i < at ? <Check /> : i + 1}</span>
            <span>{stepName(i, at, night)}{i === at && s.id === 'follow' && <small>{hud.earliest ? `earliest time found: ${hud.earliest}` : 'no phone opened'}</small>}{i === at && s.id === 'corridor' && <small>{CLUES.filter(([id]) => hud.clues[id]).length} of 3 clues found</small>}{i === at && s.id === 'sources' && <small>{hud.lamps} of 2 lamps lit</small>}{i === at && s.id === 'machine' && <small>{hud.trail ? `${hud.trail.found.length} of 3 tracks found` : hud.hall ? `${hud.rings} of 5 rings` : night.test.way}</small>}{i === at && s.id === 'tell' && <small>{hud.said} of 3 lines set</small>}</span>
            <b>{i < at ? 'Done' : i === at ? 'Stopped here' : 'Not reached'}</b>
          </li>
        ))}
      </ol>
      <p className="cr-lost-line">Wrong moves: {hud.wrong}</p>
      <p className="cr-lost-tip"><b>Next time:</b> {at === 4 ? 'Fly straight to the tower. For each line, ask: do we have a proof, strong clues, or neither?' : at === 0 ? 'Watch which way the lights run along the red lines. Fly against them, and the times get earlier.' : at === 3 ? night.test.tip : at === 2 ? 'Ask each place how it knows. Take the word of a place that looked for itself, not of one that only got the video.' : 'In the corridor, look down first and measure a paw print. Then look at the walls: the chart, the lamp and the clock.'}</p>
      <p className="cr-cheer">Good try! You know the way now, so you will be faster. Try again?</p>
      <div className="cr-row">
        <button type="button" className="cr-btn cr-btn-main" onClick={again}><RotateCcw aria-hidden /> Try again</button>
        <button type="button" className="cr-btn" onClick={leave}>Back to the book</button>
      </div>
    </Sheet>
  );
}

const MOVE: [string, string, string][] = [['W', 'KeyW', 'ArrowUp'], ['A', 'KeyA', 'ArrowLeft'], ['S', 'KeyS', 'ArrowDown'], ['D', 'KeyD', 'ArrowRight']];

/** What A / D (or W / S) do with a tool in hand. */
function Keys({ hud, down, press }: { hud: DetectiveHud; down: ReadonlySet<string>; press: (what: 'act' | 'dash' | 'drop') => void }) {
  const on = (...codes: string[]) => codes.some((c) => down.has(c)), held = hud.hall ? hud.loads : hud.carry;
  const key = (what: 'act' | 'dash' | 'drop', cap: string, name: string, cls: string, ...codes: string[]) => (
    <button type="button" tabIndex={-1} className="cr-key" onPointerDown={(e) => { e.preventDefault(); press(what); }}>
      <kbd className={clsx('cr-cap', cls, on(...codes) && 'is-down', what === 'act' && (hud.prompt || hud.tool) && 'is-ready')}>{cap}</kbd><span>{name}</span>
    </button>
  );
  return (
    <div className="cr-bottom">
      <div className="cr-keys">
        <div className={clsx('cr-wasd', hud.tool && (hud.tool.kind === 'read' ? 'ad-updown' : 'ad-turn'))} aria-label={hud.tool ? `A and D: ${hud.tool.turn}. S: step back` : 'W A S D or the arrow keys: fly'}>
          {MOVE.map(([k, a, b]) => <kbd key={k} className={clsx('cr-cap', `cr-${k.toLowerCase()}`, on(a, b) && 'is-down')}>{k}</kbd>)}
        </div>
        <span className="cr-key-name">{hud.tool ? <>{hud.tool.turn}<br /><small>{hud.tool.kind === 'read' ? 'W: up, S: down' : 'S: step back'}</small></> : 'Fly'}</span>
        {key('act', 'Space', hud.tool?.act ?? (hud.trail ? (hud.trail.end ? 'Say it' : hud.trail.look ? 'Follow this track' : 'Look closely') : hud.running ? 'Through the ring' : hud.hall ? (hud.rings > 4 ? 'Say it' : 'Load / start') : hud.inside ? 'Take a look' : hud.step === 'sources' ? 'Listen / ask' : hud.step === 'tell' ? 'Write' : 'Open / say'), 'cr-cap-wide', 'Space')}
        {hud.tool?.other && key('drop', 'X', hud.tool.other, '', 'KeyX')}
        {!hud.tool && key('dash', 'Shift', 'Dash', 'cr-cap-mid', 'ShiftLeft', 'ShiftRight')}
        {(hud.step === 'sources' || (hud.hall && !hud.running && hud.rings < 5)) && key('drop', 'X', hud.hall ? 'Take out' : 'Drop', '', 'KeyX')}
      </div>
      {(hud.step === 'sources' || hud.hall) && (
        <div className={clsx('cr-hold ad-words', hud.hall && 'is-sets')} aria-label={`${hud.hall ? 'Pictures in the machine' : 'Words you carry'}: ${held.join(', ') || 'none'}`}>
          {[0, 1].map((i) => <span key={i} className={clsx('cr-slot', held[i] && 'is-word')}>{held[i] ?? ''}</span>)}
          <small>{hud.hall ? 'Pictures in the machine' : 'Words you carry'}</small>
        </div>
      )}
    </div>
  );
}
