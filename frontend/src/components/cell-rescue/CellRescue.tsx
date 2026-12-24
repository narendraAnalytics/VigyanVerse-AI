'use client';

// Learn & Play in the book (/learn-and-play, signed-in students only): right page = the missions (click one), how to play it and
// the keys; left page = the cover of the chosen mission + Play. The keys and the list are the same for every mission. The 3D game (three.js) is loaded only after Play, so the book stays light.
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { clsx } from 'clsx';
import { Lock, Play, Star } from 'lucide-react';
import { StudentGate } from '@/components/sections/Gate';
import { usePreview } from '@/components/book/page-context';
import { nextSetupStep, useAuth } from '@/lib/auth';
import { cellRescue, chooseMission, clock, closeGame, loadCellRescue, MISSIONS, openGame } from '@/lib/cell-rescue-store';
import { useStore } from '@/lib/store';
import { Doorway, doorFrom, fetchGame } from './Doorway';
import { HowSteps, KeyPanel, Tips } from './HowToPlay';
import './cell-rescue.css';

// nothing is drawn while a game loads: Doorway.tsx covers the whole window until the game has drawn its first pictures
const GameScreen = dynamic(() => import('./GameScreen'), { ssr: false });
const OxygenScreen = dynamic(() => import('../oxygen-zero/OxygenScreen'), { ssr: false });
const RaceScreen = dynamic(() => import('../the-race/RaceScreen'), { ssr: false });
const DetectiveScreen = dynamic(() => import('../ai-detective/DetectiveScreen'), { ssr: false });

/** Minutes per game. */
const MINUTES: Record<number, number> = { 1: 4, 2: 8, 3: 5, 4: 6 };

/** What the pages say about each open mission. */
const PAGES: Record<number, { intro: string; story: string; /** the words on the cover, when the mission has the same name as its game */ tag?: string; cover: string; alt: string }> = {
  1: {
    intro: 'Shrink down, swim inside a living leaf cell and save it. You learn Life Processes by doing it.',
    story: 'It is the end of the night. The leaf cell has used up most of its food. Help it make glucose before its starch runs out.',
    cover: '/games/cell-rescue.webp', alt: 'The probe swimming inside a leaf cell, near a green chloroplast in the sunlight',
  },
  2: {
    intro: 'A space station is losing its air. Fly out, find water and make oxygen from it. You learn chemical equations by doing it.',
    story: 'The water tank broke and the air is leaking out. Real space stations make oxygen by splitting water with electricity. Now it is your turn.',
    tag: 'Make air from water', cover: '/games/oxygen-zero.webp', alt: 'A small repair pod carrying ice to a space station, high above the blue Earth',
  },
  3: {
    intro: 'Go inside a leg muscle while the race is on. You learn how food becomes energy by doing it.',
    story: 'A runner is in a school race, and you are inside one cell of a leg muscle. It needs energy for every step. Can you keep it going to the finish line?',
    tag: 'Power the runner', cover: '/games/the-race.webp', alt: 'The probe inside a muscle cell, above long striped fibres and a glowing mitochondrion',
  },
  4: {
    intro: 'A video is frightening a whole town. Fly a small detective drone and find out what is true. You learn how to check what you see online by doing it.',
    story: 'It is night. A video of a leopard in the school jumps from phone to phone, and people are locking their doors. Nobody has checked it. Can you?',
    tag: 'True or not?', cover: '/games/ai-detective.webp', alt: 'A leopard made of points of light walks over a town at night, and a small drone flies above the roofs between red lines',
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
  const { playing, best, chosen, door, failed } = useStore(cellRescue);
  const cover = useRef<HTMLImageElement>(null);
  const m = MISSIONS.find((x) => x.id === chosen)!, page = PAGES[chosen];
  // leaving the page (browser back) also leaves the game
  useEffect(() => { if (!preview) return closeGame; }, [preview]);
  const b = best[chosen];
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-none text-[var(--game)] outline-none">{m.game}</h1>
        <p className="text-ink-soft">{page.intro}</p>
      </div>
      <div key={chosen} className="cr-cover">
        <Image ref={cover} src={page.cover} alt={page.alt} fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" />
        <p className="cr-cover-title"><small>Mission {m.id}, {m.subject}</small>{page.tag ?? m.title}</p>
        {(ready || preview) && (
          <button type="button" className="cr-play" onPointerEnter={() => { if (!preview) fetchGame(chosen).catch(() => {}); }} onClick={() => { if (!preview && cover.current) openGame(doorFrom(cover.current)); }}><Play aria-hidden /> Play mission</button>
        )}
      </div>
      {failed && <p role="alert" className="font-semibold text-[#a8431a]">The game could not load. Check your internet and press Play again.</p>}
      {ready || preview ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
          <span>Free. Time limit: {MINUTES[chosen]} minutes. Best on a laptop with a keyboard.</span>
          {b && <span className="font-semibold text-[var(--game)]">Your best: {b.stars} of 3 stars in {clock(b.seconds)}</span>}
        </p>
      ) : <StudentGate what={`the game ${m.game}`}>{null}</StudentGate>}
      {!preview && ready && playing && (chosen === 4 ? <DetectiveScreen /> : chosen === 3 ? <RaceScreen /> : chosen === 2 ? <OxygenScreen /> : <GameScreen />)}
      {!preview && ready && door && <Doorway door={door} mission={chosen} picture={page.cover} />}
    </div>
  );
}

export function CellRescueRight() {
  const { best, chosen } = useStore(cellRescue);
  return (
    <div className="space-y-6">
      <section>
        <h2 className="font-display text-2xl text-[#a8431a]">Choose a mission</h2>
        <ol className="cr-missions">
          {MISSIONS.map((m) => {
            const inside = <><span className="cr-no" aria-hidden>{m.id}</span><span className="cr-mission-text"><b>{m.title}</b><small>{m.where}</small><span>{m.goal}</span></span></>;
            const stars = best[m.id]?.stars ?? 0;
            return (
              <li key={m.id} className={clsx(!m.open && 'is-locked', m.id === chosen && 'is-chosen')}>
                {m.open ? (
                  <button type="button" aria-pressed={m.id === chosen} onClick={() => chooseMission(m.id)}>
                    {inside}
                    <span className="cr-mini" role="img" aria-label={`${stars} of 3 stars`}>{[1, 2, 3].map((i) => <Star key={i} aria-hidden className={clsx(stars >= i && 'is-on')} />)}</span>
                  </button>
                ) : <div>{inside}<span className="cr-soon"><Lock aria-hidden /> Coming soon</span></div>}
              </li>
            );
          })}
        </ol>
      </section>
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
      <p className="text-sm text-ink-faint">Stars are for fun. They never change your marks in My Learning.</p>
    </div>
  );
}
