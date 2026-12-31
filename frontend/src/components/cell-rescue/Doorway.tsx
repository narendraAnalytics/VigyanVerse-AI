'use client';

// The way into every game. Play: the cover picture leaves the page and grows until it fills the window, drifts slowly while the
// game loads behind it, then the camera goes through the picture into the game. Drawn over the whole window (a portal), because
// anything inside the left page lies under the right page and the ribbons.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { cellRescue, closeGame, gameDrawn, type Door, forAll } from '@/lib/cell-rescue-store';
import { useStore } from '@/lib/store';
import './cell-rescue.css';
import '../the-race/race.css';
import '../ai-detective/detective.css';
import '../superbug/superbug.css';
import '../civic/city/city.css';

/** The words on the way in. The title has the same style (`look`) as the game's own opening title, so it stays in its place. */
const WORDS: Record<number, { title: string; line: string; wait: string; look: string; tone?: string }> = {
  1: { title: 'First light', line: 'A leaf has lived all night on its stored starch. Help it make food again.', wait: 'Going down to cell size…', look: 'is-leaf' },
  2: { title: 'Oxygen Zero', line: 'The station is losing its air. Make oxygen before it runs out.', wait: 'Going up to the space station…', look: '' },
  3: { title: 'The Race', line: 'Every step needs energy. Go inside a leg muscle and keep the runner running.', wait: 'Going to the start line…', look: 'is-leaf rc-title', tone: 'is-race' },
  4: { title: 'The AI Detective', line: 'A video says that a leopard is in the school. Find out what is true.', wait: 'Flying over the town…', look: 'is-leaf ad-title', tone: 'is-detective' },
  5: { title: 'Superbug Survival', line: 'A medicine is about to meet hundreds of bacteria. Who will live?', wait: 'Setting up the microscope…', look: 'is-leaf sb-title', tone: 'is-superbug' },
  7: { title: 'Clean City Mission', line: 'One lane, one morning, and you.', wait: 'Walking to the lane…', look: 'cy-title', tone: 'is-city' }, // Civic Sense, game 1
  8: { title: 'Road Safety Hero', line: 'Four roads, one school morning, and you.', wait: 'Walking out of the door…', look: 'cy-title', tone: 'is-city' }, // Civic Sense, game 2
  9: { title: 'Respect Their Space', line: 'A famous family, a big crowd, and you.', wait: 'Walking to the crowd…', look: 'cy-title', tone: 'is-city' }, // Civic Sense, game 3
  10: { title: 'Needs vs Wants', line: 'School opens on Monday, and the purse is in your hand.', wait: 'Walking to the bazaar…', look: 'cy-title', tone: 'is-city' }, // Civic Sense, game 4
  11: { title: 'Community Helper', line: 'One street. Who needs you, and how?', wait: 'Walking to your street…', look: 'cy-title', tone: 'is-city' }, // Civic Sense, game 5
  6: { title: 'Lunar Mission', line: 'Leave the station, reach the Moon and walk on it.', wait: 'Going up to the space station…', look: 'lm-title' },
};

/** The picture's flight, in ms. The game is built only after it: building it stops the computer for a moment. */
const FLIGHT = 1000;
/** Shortest time the title is on the screen, so that it can be read. */
const READ = 2200;
const DIVE = 950;

export const fetchGame = (mission: number): Promise<unknown> =>
  mission === 11 ? import('../civic/help/HelpScreen') : mission === 10 ? import('../civic/needs/NeedsScreen') : mission === 9 ? import('../civic/space/SpaceScreen') : mission === 8 ? import('../civic/road/RoadScreen') : mission === 7 ? import('../civic/city/CityScreen') : mission === 6 ? import('../moon-walk/MoonScreen') : mission === 5 ? import('../superbug/SuperbugScreen') : mission === 4 ? import('../ai-detective/DetectiveScreen') : mission === 3 ? import('../the-race/RaceScreen') : mission === 2 ? import('../oxygen-zero/OxygenScreen') : import('./GameScreen');

/** Where the cover lies on the page right now. */
export function doorFrom(img: HTMLImageElement): Door {
  const box = (img.parentElement ?? img).getBoundingClientRect();
  const style = getComputedStyle(img), m = new DOMMatrix(style.transform === 'none' ? '' : style.transform);
  return {
    left: box.left, top: box.top, width: box.width, height: box.height, src: img.currentSrc || img.src,
    drift: { x: m.e / (img.offsetWidth || 1), y: m.f / (img.offsetHeight || 1), scale: m.a || 1 },
  };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function Doorway({ door, mission, picture }: { door: Door; mission: number; picture: string }) {
  const { drawn, playing } = useStore(cellRescue);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [since] = useState(() => performance.now());
  // the picture's last place: the same shape, just larger than the window, so it grows without being stretched
  const [place] = useState(() => {
    const W = window.innerWidth, H = window.innerHeight, big = Math.max(W / door.width, H / door.height) * 1.05;
    const width = door.width * big, height = door.height * big, left = (W - width) / 2, top = (H - height) / 2;
    return { left, top, width, height, borderRadius: 6 * big, '--x': `${door.left - left}px`, '--y': `${door.top - top}px`, '--s': 1 / big } as CSSProperties;
  });

  // the flight and the game's files, side by side; then the game starts behind the picture
  useEffect(() => {
    let gone = false;
    root.current?.focus({ preventScroll: true });
    Promise.all([fetchGame(mission), wait(FLIGHT)]).then(
      () => { if (!gone) cellRescue.set({ playing: true }); },
      (e) => { console.error('[learn-and-play] the game did not load', e); if (!gone) cellRescue.set({ door: null, playing: false, failed: true }); },
    );
    return () => { gone = true; };
  }, [mission]);

  // until the game listens to the keys itself: Esc goes back, and the book behind must not turn its pages
  useEffect(() => {
    if (playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') closeGame();
      if (/^(Escape|Space|Enter|Arrow(Up|Down|Left|Right)|Page(Up|Down)|Home|End)$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [playing]);

  // never stay shut for ever
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(gameDrawn, 30000);
    return () => clearTimeout(t);
  }, [playing]);

  // the first pictures of a game stutter: open after a few smooth ones (or after 2.5 s on a slow computer)
  useEffect(() => {
    if (!drawn) return;
    const from = performance.now();
    let raf = 0, last = from, smooth = 0;
    const look = (now: number) => {
      smooth = now - last < 110 ? smooth + 1 : 0;
      last = now;
      if (now - since > READ && (smooth >= 6 || now - from > 2500)) setOpen(true);
      else raf = requestAnimationFrame(look);
    };
    raf = requestAnimationFrame(look);
    return () => cancelAnimationFrame(raf);
  }, [drawn, since]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => cellRescue.set({ door: null }), DIVE + 50);
    return () => clearTimeout(t);
  }, [open]);

  const words = WORDS[mission];
  const drift = { '--dx': `${door.drift.x * 100}%`, '--dy': `${door.drift.y * 100}%`, '--ds': door.drift.scale } as CSSProperties;
  return createPortal(
    <div ref={root} className={clsx('cr-door', words.tone, open && 'is-open')} tabIndex={-1}>
      <div className="cr-door-back" />
      <div className="cr-door-dive">
        <div className="cr-door-pic" style={place}>
          {/* the page's own copy is there at once; the sharp one covers it when it arrives */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="cr-door-drift" style={drift}><img src={door.src} alt="" /><img src={picture} alt="" /></div>
        </div>
      </div>
      <div className="cr-door-shade" />
      <div className="cr-door-words">
        <div className={clsx('cr-title', words.look)}>
          {!forAll(mission) && mission < 7 && <p className="cr-title-small">Mission {mission}</p>}
          <h2>{words.title}</h2>
          <p className="cr-title-line">{words.line}</p>
          {!words.look && <p className="cr-title-skip" aria-hidden>&nbsp;</p>}
        </div>
        <p className="cr-door-wait" role="status">{words.wait}</p>
      </div>
    </div>,
    document.body,
  );
}
