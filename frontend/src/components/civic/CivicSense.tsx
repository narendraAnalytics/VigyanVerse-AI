'use client';

// Civic Sense: its own page /civic-sense (CivicLeft = what it is + what the Constitution asks, CivicRight = the five games + the four
// groups of waste), reached from the green tab on the book's edge (components/library/LibraryTab.tsx). Words: lib/civic-copy.ts. Picture: LaneScene.tsx.
// Owner 2026-12-30: no white, black or blue letters here.
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useEffect, useRef, type CSSProperties } from 'react';
import { clsx } from 'clsx';
import { ArrowLeft, Car, HandHeart, Lock, Play, Recycle, Sprout, Star, TrafficCone, type LucideIcon } from 'lucide-react';
import { usePreview } from '@/components/book/page-context';
import { CIVIC, type CivicIcon } from '@/lib/civic-copy';
import { StudentGate } from '@/components/sections/Gate';
import { nextSetupStep, useAuth } from '@/lib/auth';
import { cellRescue, enterGames, leaveGames, loadCellRescue, openGame, forAll } from '@/lib/cell-rescue-store';
import { CITY, civicPage } from '@/lib/city-store';
import { useStore } from '@/lib/store';
import { Doorway, doorFrom, fetchGame } from '../cell-rescue/Doorway';
import { CityHow, CityKeys } from './city/CityHow';
import { LaneScene } from './LaneScene';
import { sign } from './sign-font';
import '../cell-rescue/cell-rescue.css';
import './civic.css';

// three.js is loaded only after Play: the book page stays light
const CityScreen = dynamic(() => import('./city/CityScreen'), { ssr: false });

const ICONS: Record<CivicIcon, LucideIcon> = { bins: Recycle, road: TrafficCone, space: Car, help: HandHeart, tree: Sprout };

export function CivicLeft() {
  const preview = usePreview();
  const { duties } = CIVIC, { game } = useStore(civicPage);
  useEffect(() => { if (!preview) { enterGames(); return () => { leaveGames(); setTimeout(() => civicPage.set({ game: false }), 1600); }; } }, [preview]);
  if (game) return <CityPage />;
  return (
    <div className={clsx('cv-page', sign.variable)}>
      <h1 data-page-heading tabIndex={-1} className="cv-title">{CIVIC.name}</h1>
      <div className={clsx('cv-lane cv-cover', !preview && 'is-clean')}>
        <LaneScene className="cv-scene" />
        <p>{CIVIC.motto}</p>
      </div>
      <p className="cv-what">{CIVIC.what}</p>
      <p>{CIVIC.why}</p>
      <section className="cv-duties">
        <h2>{duties.title}</h2>
        <p>{duties.intro}</p>
        <ul>{duties.list.map((d) => <li key={d.quote}><q>{d.quote}</q><span>{d.plain}</span></li>)}</ul>
      </section>
    </div>
  );
}

/** The page of game 1: its picture, Play, how to play and the keys. */
function CityPage() {
  const preview = usePreview(), auth = useAuth(), { playing, best, door, failed } = useStore(cellRescue), cover = useRef<HTMLImageElement>(null);
  const ready = !auth.loading && !!auth.user && nextSetupStep(auth) === null && auth.profile?.role === 'student', canPlay = ready || forAll(CITY), uid = auth.user?.id, b = best[CITY], { city } = CIVIC;
  useEffect(() => { if (ready && uid) loadCellRescue(uid); }, [ready, uid]);
  return (
    <div className={clsx('cv-page', sign.variable)}>
      <button type="button" className="cr-back cv-back" onClick={() => civicPage.set({ game: false })}><ArrowLeft aria-hidden /> About Civic Sense</button>
      <h1 data-page-heading tabIndex={-1} className="cv-title">{city.name}</h1>
      <p className="cv-what">{city.story}</p>
      <div className="cr-cover cv-game">
        <Image ref={cover} src="/games/clean-city.webp" alt={city.alt} fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" />
        {(canPlay || preview) && <button type="button" className="cr-play" onPointerEnter={() => { if (!preview) fetchGame(CITY).catch(() => {}); }} onClick={() => { if (!preview && cover.current) openGame(doorFrom(cover.current)); }}><Play aria-hidden /> Play</button>}
      </div>
      {failed && <p role="alert" className="cv-what">The game could not load. Check your internet and press Play again.</p>}
      {canPlay || preview ? <p>{city.facts} {b && <b className="cv-best">Your best: {b.stars} of 3 stars.</b>}</p> : <StudentGate what="the game Clean City Mission">{null}</StudentGate>}
      <section><h2 className="cv-head">How to play</h2><CityHow /><CityKeys /></section>
      {!preview && canPlay && playing && <CityScreen />}
      {!preview && canPlay && door && <Doorway door={door} mission={CITY} picture="/games/clean-city.webp" />}
    </div>
  );
}

export function CivicRight() {
  const { waste } = CIVIC, { game } = useStore(civicPage), { best } = useStore(cellRescue), stars = best[CITY]?.stars ?? 0;
  return (
    <div className="cv-page">
      <section>
        <h2 className="cv-head">{CIVIC.gamesTitle}</h2>
        <p>{CIVIC.gamesIntro}</p>
        <ul className="cv-games">
          {CIVIC.games.map((g) => {
            const Icon = ICONS[g.icon];
            return (
              <li key={g.key} style={{ '--cv-c': g.colour } as CSSProperties}>
                <span className="cv-plate"><Icon aria-hidden /></span>
                <span><b>{g.name}</b><span className="cv-goal">{g.goal}</span><span className="cv-today"><u>{CIVIC.todayLabel}</u> {g.today}</span></span>
                {g.open ? <button type="button" className="cv-state is-first cv-open" aria-pressed={game} onClick={() => civicPage.set({ game: true })}>{stars ? <span className="cv-stars" role="img" aria-label={`${stars} of 3 stars`}>{[1, 2, 3].map((i) => <Star key={i} aria-hidden className={clsx(stars >= i && 'is-on')} />)}</span> : <Play aria-hidden />} {game ? 'Open' : 'Play now'}</button> : <span className="cv-state"><Lock aria-hidden /> Coming soon</span>}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="cv-waste">
        <h2>{waste.title}</h2>
        <p>{waste.intro}</p>
        <dl>{waste.list.map((w) => <div key={w.name}><dt>{w.name}</dt><dd>{w.text}</dd></div>)}</dl>
      </section>
    </div>
  );
}
