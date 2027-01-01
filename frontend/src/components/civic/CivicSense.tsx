'use client';

// Civic Sense: its own page /civic-sense (CivicLeft = what it is + what the Constitution asks, CivicRight = the five games + the four
// groups of waste), reached from the green tab on the book's edge (components/library/LibraryTab.tsx). Words: lib/civic-copy.ts. Picture: LaneScene.tsx.
// Owner 2026-12-30: no white, black or blue letters here.
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { clsx } from 'clsx';
import { ArrowLeft, Car, HandHeart, Lock, Play, Recycle, ShoppingBasket, Star, TrafficCone, X, type LucideIcon } from 'lucide-react';
import { usePreview } from '@/components/book/page-context';
import { CIVIC, type CivicIcon } from '@/lib/civic-copy';
import { StudentGate } from '@/components/sections/Gate';
import { nextSetupStep, useAuth } from '@/lib/auth';
import { cellRescue, enterGames, leaveGames, loadCellRescue, openGame, forAll } from '@/lib/cell-rescue-store';
import { CITY, civicPage } from '@/lib/city-store';
import { useStore } from '@/lib/store';
import { Doorway, doorFrom, fetchGame } from '../cell-rescue/Doorway';
import { ROAD } from '@/lib/road-store';
import { SPACE } from '@/lib/space-store';
import { NEEDS_GAME } from '@/lib/needs-store';
import { HELP_GAME } from '@/lib/help-store';
import { CityHow, CityKeys } from './city/CityHow';
import { RoadHow, RoadKeys } from './road/RoadHow';
import { SpaceHow, SpaceKeys } from './space/SpaceHow';
import { NeedsHow, NeedsKeys } from './needs/NeedsHow';
import { HelpHow, HelpKeys } from './help/HelpHow';
import { LaneScene } from './LaneScene';
import { sign } from './sign-font';
import '../cell-rescue/cell-rescue.css';
import './civic.css';

// three.js is loaded only after Play: the book page stays light
const CityScreen = dynamic(() => import('./city/CityScreen'), { ssr: false }), RoadScreen = dynamic(() => import('./road/RoadScreen'), { ssr: false }), SpaceScreen = dynamic(() => import('./space/SpaceScreen'), { ssr: false }), NeedsScreen = dynamic(() => import('./needs/NeedsScreen'), { ssr: false }), HelpScreen = dynamic(() => import('./help/HelpScreen'), { ssr: false });
/** The games that can be played: the words of their page, the cover, how to play, the game. */
const GAMES = {
  [CITY]: { words: CIVIC.city, cover: '/games/clean-city.webp', How: CityHow, Keys: CityKeys, Screen: CityScreen },
  [ROAD]: { words: CIVIC.road, cover: '/games/road-safety.webp', How: RoadHow, Keys: RoadKeys, Screen: RoadScreen },
  [SPACE]: { words: CIVIC.space, cover: '/games/their-space.webp', How: SpaceHow, Keys: SpaceKeys, Screen: SpaceScreen }, // needs a sign-in: not in forAll
  [NEEDS_GAME]: { words: CIVIC.needs, cover: '/games/needs-wants.webp', How: NeedsHow, Keys: NeedsKeys, Screen: NeedsScreen }, // needs a sign-in too
  [HELP_GAME]: { words: CIVIC.help, cover: '/games/community-helper.webp', How: HelpHow, Keys: HelpKeys, Screen: HelpScreen }, // needs a sign-in too
} as const;

const ICONS: Record<CivicIcon, LucideIcon> = { bins: Recycle, road: TrafficCone, space: Car, basket: ShoppingBasket, help: HandHeart };

/** The page goes back to the five games a moment after he left it; coming back in time stops that, or it would undo a new click on Play. */
let later: ReturnType<typeof setTimeout> | undefined;
export function CivicLeft() {
  const preview = usePreview();
  const { duties } = CIVIC, { game } = useStore(civicPage);
  useEffect(() => { if (!preview) { clearTimeout(later); enterGames(); return () => { leaveGames(); later = setTimeout(() => civicPage.set({ game: null, go: false }), 1600); }; } }, [preview]);
  if (game) return <GamePage key={game} id={game as keyof typeof GAMES} />;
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

/** The page of one game: its picture, Play, how to play and the keys. */
function GamePage({ id }: { id: keyof typeof GAMES }) {
  const preview = usePreview(), auth = useAuth(), { playing, best, door, failed } = useStore(cellRescue), cover = useRef<HTMLImageElement>(null);
  const ready = !auth.loading && !!auth.user && nextSetupStep(auth) === null && auth.profile?.role === 'student', canPlay = ready || forAll(id), uid = auth.user?.id, b = best[id], { words: game, cover: picture, How, Keys, Screen } = GAMES[id], [ask, setAsk] = useState(false);
  useEffect(() => { if (ready && uid) loadCellRescue(uid); }, [ready, uid]);
  // Play in the list: this page slides in, then the game opens through its picture, the same way as the Play button on the picture
  const { go } = useStore(civicPage);
  useEffect(() => {
    if (preview || !go || auth.loading) return;
    if (!canPlay) { civicPage.set({ go: false }); setAsk(true); return; }
    let gone = false; const img = cover.current, pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    img?.scrollIntoView({ block: 'nearest' });
    void Promise.all([pause(520), Promise.race([img?.decode().catch(() => {}), pause(1500)])]).then(() => { if (gone) return; civicPage.set({ go: false }); if (cover.current) openGame(doorFrom(cover.current)); });
    return () => { gone = true; };
  }, [go, preview, canPlay, auth.loading]);
  return (
    <div className={clsx('cv-page', !preview && 'cv-in', sign.variable)}>
      <button type="button" className="cr-back cv-back" onClick={() => civicPage.set({ game: null, go: false })}><ArrowLeft aria-hidden /> About Civic Sense</button>
      <h1 data-page-heading tabIndex={-1} className="cv-title">{game.name}</h1>
      <p className="cv-what">{game.story}</p>
      <div className="cr-cover cv-game">
        <Image ref={cover} src={picture} alt={game.alt} fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" />
        {(canPlay || preview || !auth.loading) && <button type="button" className="cr-play" onPointerEnter={() => { if (!preview && canPlay) fetchGame(id).catch(() => {}); }} onClick={() => { if (preview) return; if (!canPlay) setAsk(true); else if (cover.current) openGame(doorFrom(cover.current)); }}><Play aria-hidden /> Play</button>}
      </div>
      {failed && <p role="alert" className="cv-what">The game could not load. Check your internet and press Play again.</p>}
      {canPlay || preview ? <p>{game.facts} {b && <b className="cv-best">Your best: {b.stars} of 3 stars.</b>}</p> : <StudentGate what={`the game ${game.name}`}>{null}</StudentGate>}
      <section><h2 className="cv-head">How to play</h2><How /><Keys /></section>
      {!preview && !canPlay && ask && <AskSignIn id={id} step={nextSetupStep(auth)} close={() => setAsk(false)} />}
      {!preview && canPlay && playing && <Screen />}
      {!preview && canPlay && door && <Doorway door={door} mission={id} picture={picture} />}
    </div>
  );
}

/** Play without a sign-in (owner 2027-01-01): a pop-up over the page says what is missing. Games 1 and 2 never come here. */
function AskSignIn({ id, step, close }: { id: keyof typeof GAMES; step: string | null; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), { words, cover } = GAMES[id], colour = CIVIC.games.find((g) => g.mission === id)?.colour;
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); }, []); // showModal: the page behind is asleep, Esc closes, the focus goes back
  const [title, text] = step === '/sign-in' ? ['Sign in to play', `${words.name} is free. Sign in with your own account, and your stars are kept for you.`] : step === '/onboarding' ? ['One step is missing', 'First fill in your bookplate. Then the game is open for you.'] : ['For student accounts', `${words.name} can be played with a student account.`];
  return (
    <dialog ref={box} className="cv-ask" aria-labelledby="cv-ask-title" style={{ '--cv-c': colour } as CSSProperties} onClose={close} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="cv-ask-in">
        <div className="cv-ask-pic"><Image src={cover} alt="" fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" /><span className="cv-plate"><Lock aria-hidden /></span></div>
        <h2 id="cv-ask-title">{title}</h2>
        <p>{text}</p>
        <div className="cv-ask-row">
          {step === '/sign-in' && <><Link href="/sign-in" className="cv-ask-main">Sign in</Link><Link href="/sign-up" className="cv-ask-other">Create an account</Link></>}
          {step === '/onboarding' && <Link href="/onboarding" className="cv-ask-main">Fill in my bookplate</Link>}
        </div>
        {step === '/sign-in' && <p className="cv-ask-free">No account yet? {CIVIC.city.name} and {CIVIC.road.name} open without a sign-in.</p>}
        <button type="button" className="cv-ask-x" aria-label="Close" onClick={() => box.current?.close()}><X aria-hidden /></button>
      </div>
    </dialog>
  );
}

export function CivicRight() {
  const preview = usePreview(), { waste } = CIVIC, { game, go } = useStore(civicPage), { best, playing, door } = useStore(cellRescue);
  return (
    <div className="cv-page">
      <section>
        <h2 className="cv-head">{CIVIC.gamesTitle}</h2>
        <p>{CIVIC.gamesIntro}</p>
        <ul className="cv-games">
          {CIVIC.games.map((g) => {
            const Icon = ICONS[g.icon], open = game === g.mission, stars = best[g.mission ?? 0]?.stars ?? 0;
            return (
              <li key={g.key} style={{ '--cv-c': g.colour } as CSSProperties}>
                <span className="cv-plate"><Icon aria-hidden /></span>
                <span><b>{g.name}</b><span className="cv-goal">{g.goal}</span><span className="cv-today"><u>{CIVIC.todayLabel}</u> {g.today}</span></span>
                {g.mission ? (
                  <span className="cv-go">
                    <button type="button" className="cv-play" aria-label={`Play ${g.name}`} disabled={go} onPointerEnter={() => { if (!preview) fetchGame(g.mission!).catch(() => {}); }} onClick={() => { if (!preview && !playing && !door) civicPage.set({ game: g.mission!, go: true }); }}><i aria-hidden><Play /></i>{go && open ? 'Opening…' : stars ? 'Play again' : 'Play now'}</button>
                    {stars > 0 && <span className="cv-stars" role="img" aria-label={`${stars} of 3 stars`}>{[1, 2, 3].map((n) => <Star key={n} aria-hidden className={clsx(stars >= n && 'is-on')} />)}</span>}
                    <button type="button" className="cv-look" aria-pressed={open} aria-label={`How to play ${g.name}`} onClick={() => { if (!preview && !playing && !door && !go) civicPage.set({ game: g.mission! }); }}>How to play</button>
                  </span>
                ) : <span className="cv-state"><Lock aria-hidden /> Coming soon</span>}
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
