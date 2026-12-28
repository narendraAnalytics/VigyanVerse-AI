'use client';

// Learn & Play in the book (/learn-and-play, signed-in students only): right page = the missions (click one), how to play it and
// the keys; left page = what Learn & Play is for, and after a click the cover of the chosen mission + Play. The keys and the list are the same for every mission. The 3D game (three.js) is loaded only after Play, so the book stays light.
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useEffect, useId, useRef } from 'react';
import { clsx } from 'clsx';
import { ArrowLeft, Lock, Play, Star } from 'lucide-react';
import { StudentGate } from '@/components/sections/Gate';
import { GAMES_COPY as COPY } from '@/lib/games-copy';
import { usePreview } from '@/components/book/page-context';
import { nextSetupStep, useAuth } from '@/lib/auth';
import { cellRescue, chooseMission, clock, enterGames, forAll, leaveGames, loadCellRescue, MISSIONS, openGame, showAbout } from '@/lib/cell-rescue-store';
import { useStore } from '@/lib/store';
import { Doorway, doorFrom, fetchGame } from './Doorway';
import { HowSteps, KeyPanel, Tips } from './HowToPlay';
import './cell-rescue.css';

// nothing is drawn while a game loads: Doorway.tsx covers the whole window until the game has drawn its first pictures
const GameScreen = dynamic(() => import('./GameScreen'), { ssr: false });
const OxygenScreen = dynamic(() => import('../oxygen-zero/OxygenScreen'), { ssr: false });
const RaceScreen = dynamic(() => import('../the-race/RaceScreen'), { ssr: false });
const DetectiveScreen = dynamic(() => import('../ai-detective/DetectiveScreen'), { ssr: false });
const SuperbugScreen = dynamic(() => import('../superbug/SuperbugScreen'), { ssr: false });
const MoonScreen = dynamic(() => import('../moon-walk/MoonScreen'), { ssr: false });

/** Minutes per game; none = no time limit. */
const MINUTES: Record<number, number> = { 1: 4, 2: 8, 3: 5, 4: 8, 5: 5 };

/** What the pages say about each open mission (the first lines are in lib/games-copy.ts). */
const PAGES: Record<number, { story: string; /** the words on the cover, when the mission has the same name as its game */ tag?: string; cover: string; alt: string }> = {
  1: {
    story: 'It is the end of the night. The leaf cell has used up most of its food. Help it make glucose before its starch runs out.',
    cover: '/games/cell-rescue.webp', alt: 'The probe swimming inside a leaf cell, near a green chloroplast in the sunlight',
  },
  2: {
    story: 'The water tank broke and the air is leaking out. Real space stations make oxygen by splitting water with electricity. Now it is your turn.',
    tag: 'Make air from water', cover: '/games/oxygen-zero.webp', alt: 'A small repair pod carrying ice to a space station, high above the blue Earth',
  },
  3: {
    story: 'A runner is in a school race, and you are inside one cell of a leg muscle. It needs energy for every step. Can you keep it going to the finish line?',
    tag: 'Power the runner', cover: '/games/the-race.webp', alt: 'The probe inside a muscle cell, above long striped fibres and a glowing mitochondrion',
  },
  4: {
    story: 'It is night. A video of a leopard in the school jumps from phone to phone, and people are locking their doors. Nobody has checked it. Can you?',
    tag: 'True or not?', cover: '/games/ai-detective.webp', alt: 'A leopard made of points of light walks over a town at night, and a small drone flies above the roofs between red lines',
  },
  5: {
    story: 'Hundreds of bacteria live in this dish, and almost all of them look the same. A medicine is on its way. Some of them are ready for it, and nobody knows which. Can you find out?',
    tag: 'Who will live?', cover: '/games/superbug.webp', alt: 'The probe shines its lamp on glowing bacteria in a dark dish, and one of them has small amber pumps in its wall',
  },
  6: {
    story: 'You are outside a space station, held by one rope, with the Earth below you. Then you go down to the Moon, where every step is slow and every jump is high.',
    tag: 'Walk on the Moon', cover: '/games/moon-walk.webp', alt: 'An astronaut in a white spacesuit stands on the grey ground of the Moon, under a black sky',
  },
};

function useReady(): boolean {
  const auth = useAuth();
  const ready = !auth.loading && !!auth.user && nextSetupStep(auth) === null && auth.profile?.role === 'student';
  const uid = auth.user?.id;
  useEffect(() => { if (ready && uid) loadCellRescue(uid); }, [ready, uid]);
  return ready;
}

export function CellRescueLeft() {
  const preview = usePreview();
  const ready = useReady();
  const { chosen } = useStore(cellRescue);
  const root = useRef<HTMLDivElement>(null), shown = useRef(chosen);
  useEffect(() => { if (!preview) { enterGames(); return leaveGames; } }, [preview]);
  // other words on this page: show them from the top (on a phone the list of missions is far below them)
  useEffect(() => {
    if (preview || shown.current === chosen) return;
    shown.current = chosen;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.current?.closest('.page-scroll')?.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    // the button that was clicked is gone (a picture, "About Learn & Play"): the keyboard goes on from the heading
    if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>('[data-page-heading]')?.focus({ preventScroll: true });
  }, [chosen, preview]);
  return <div ref={root}>{chosen === null ? <About /> : <Mission key={chosen} chosen={chosen} ready={ready} />}</div>;
}

/** No mission chosen yet: what these games are for. */
function About() {
  // the special mission has its own banner, not a place in the row (owner 2026-12-25)
  const moon = MISSIONS.find((m) => m.open && forAll(m.id));
  return (
    <div className="cr-about">
      <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-none text-[var(--game)] outline-none">{COPY.heading}</h1>
      <p className="cr-motto">{COPY.mission}</p>
      {moon && (
        <button type="button" className="cr-moon" onClick={() => chooseMission(moon.id)}>
          <Image src={PAGES[moon.id].cover} alt="" fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" />
          <span className="cr-moon-words">
            <small>Special mission · open to everyone</small>
            <b>{moon.title}</b>
            <span>Float outside a space station, then walk and drive on the Moon.</span>
            <i><Play aria-hidden /> Go to the Moon</i>
          </span>
        </button>
      )}
      <p className="text-ink-soft">{COPY.why}</p>
      <div className="cr-worlds">
        <section className="is-today"><h2>{COPY.today.title}</h2><p>{COPY.today.text}</p></section>
        <section className="is-tomorrow"><h2>{COPY.tomorrow.title}</h2><p>{COPY.tomorrow.text}</p></section>
      </div>
      <p className="cr-mistakes"><b>{COPY.mistakes.title}</b> {COPY.mistakes.text}</p>
      <h2 className="cr-begin">{COPY.start}</h2>
      <ul className="cr-shelf">
        {MISSIONS.filter((m) => m.open && !forAll(m.id)).map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => chooseMission(m.id)}>
              <Image src={PAGES[m.id].cover} alt="" fill sizes="(min-width: 640px) 12rem, 50vw" className="object-cover" />
              <span>{m.game}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Mission({ chosen, ready }: { chosen: number; ready: boolean }) {
  const preview = usePreview();
  const { playing, best, door, failed } = useStore(cellRescue);
  const cover = useRef<HTMLImageElement>(null);
  const m = MISSIONS.find((x) => x.id === chosen)!, page = PAGES[chosen];
  const b = best[chosen];
  const canPlay = ready || forAll(chosen);
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <button type="button" className="cr-back" onClick={showAbout}><ArrowLeft aria-hidden /> About Learn &amp; Play</button>
        <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-none text-[var(--game)] outline-none">{m.game}</h1>
        <p className="text-ink-soft">{COPY.games[chosen].intro}</p>
      </div>
      <div className="cr-cover">
        <Image ref={cover} src={page.cover} alt={page.alt} fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" />
        <p className="cr-cover-title"><small>{forAll(m.id) ? m.title : `Mission ${m.id}, ${m.subject}`}</small>{page.tag ?? m.title}</p>
        {(canPlay || preview) && (
          <button type="button" className="cr-play" onPointerEnter={() => { if (!preview) fetchGame(chosen).catch(() => {}); }} onClick={() => { if (!preview && cover.current) openGame(doorFrom(cover.current)); }}><Play aria-hidden /> Play mission</button>
        )}
      </div>
      {failed && <p role="alert" className="font-semibold text-[#a8431a]">The game could not load. Check your internet and press Play again.</p>}
      {canPlay || preview ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
          <span>{forAll(chosen) ? 'Free, no sign-in needed.' : 'Free.'} {MINUTES[chosen] ? `Time limit: ${MINUTES[chosen]} minutes. ` : ''}Best on a laptop with a keyboard.</span>
          {b && <span className="font-semibold text-[var(--game)]">Your best: {b.stars} of 3 stars in {clock(b.seconds)}</span>}
        </p>
      ) : <StudentGate what={`the game ${m.game}`}>{null}</StudentGate>}
      {!preview && canPlay && playing && (chosen === 6 ? <MoonScreen /> : chosen === 5 ? <SuperbugScreen /> : chosen === 4 ? <DetectiveScreen /> : chosen === 3 ? <RaceScreen /> : chosen === 2 ? <OxygenScreen /> : <GameScreen />)}
      {!preview && canPlay && door && <Doorway door={door} mission={chosen} picture={page.cover} />}
    </div>
  );
}

export function CellRescueRight() {
  const { best, chosen } = useStore(cellRescue);
  const preview = usePreview();
  const notes = useId();
  // the special mission has the whole page: its steps and keys, not the list of the other five (owner 2026-12-26)
  const alone = chosen !== null && forAll(chosen);
  const root = useRef<HTMLDivElement>(null), was = useRef(alone);
  useEffect(() => {
    if (preview || was.current === alone) return;
    was.current = alone;
    root.current?.closest('.page-scroll')?.scrollTo({ top: 0 });
  }, [alone, preview]);
  return (
    <div ref={root} className="space-y-6">
      {!alone && <section>
        <h2 className="font-display text-2xl text-[#a8431a]">Choose a mission</h2>
        <ol className="cr-missions">
          {MISSIONS.filter((m) => !forAll(m.id)).map((m) => {
            const inside = <><span className="cr-no" aria-hidden>{m.id}</span><span className="cr-mission-text"><b>{m.title}</b><small>{m.where}</small><span>{m.goal}</span></span></>;
            const stars = best[m.id]?.stars ?? 0;
            return (
              <li key={m.id} className={clsx(`is-m${m.id}`, !m.open && 'is-locked', m.id === chosen && 'is-chosen')}>
                {m.open ? (
                  <button type="button" aria-pressed={m.id === chosen} aria-describedby={`${notes}-${m.id}`} onClick={() => chooseMission(m.id)}>
                    {inside}
                    <span className="cr-mini" role="img" aria-label={`${stars} of 3 stars`}>{[1, 2, 3].map((i) => <Star key={i} aria-hidden className={clsx(stars >= i && 'is-on')} />)}</span>
                  </button>
                ) : <div>{inside}<span className="cr-soon"><Lock aria-hidden /> Coming soon</span></div>}
                {m.open && <div id={`${notes}-${m.id}`} className="cr-learn"><b>{COPY.learn}</b><ul>{COPY.games[m.id].learn.map((t) => <li key={t}>{t}</li>)}</ul></div>}
              </li>
            );
          })}
        </ol>
      </section>}
      {chosen !== null && (
        <>
          <section key={chosen} className="cr-swap">
            <h2 className="font-display text-2xl text-[var(--game)]">How to play: {MISSIONS.find((m) => m.id === chosen)!.title}</h2>
            <p className="mt-1 text-sm text-ink-soft">{PAGES[chosen].story}</p>
            <HowSteps mission={chosen} />
            <Tips mission={chosen} />
          </section>
          <section>
            <h2 className="font-display text-2xl text-[#0f6b66]">The keys</h2>
            <KeyPanel mission={chosen} />
          </section>
        </>
      )}
      {!alone && <p className="text-sm text-ink-faint">Stars are for fun. They never change your marks in My Learning.</p>}
    </div>
  );
}
