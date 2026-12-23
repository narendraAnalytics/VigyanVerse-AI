'use client';

// Cell Rescue in the book (/learn-and-play, signed-in students only): left page = the game's cover + Play, right page = the
// keys and the four missions. The 3D game (three.js) is loaded only after Play, so the book stays light.
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useEffect } from 'react';
import { clsx } from 'clsx';
import { Lock, Play, Star } from 'lucide-react';
import { StudentGate } from '@/components/sections/Gate';
import { usePreview } from '@/components/book/page-context';
import { nextSetupStep, useAuth } from '@/lib/auth';
import { cellRescue, clock, loadCellRescue, MISSIONS, openGame } from '@/lib/cell-rescue-store';
import { useStore } from '@/lib/store';
import { HowSteps, KeyPanel, Tips } from './HowToPlay';
import './cell-rescue.css';

const GameScreen = dynamic(() => import('./GameScreen'), { ssr: false, loading: () => <div className="cr-loading" role="status">Going down to cell size…</div> });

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
  const { playing, best } = useStore(cellRescue);
  // leaving the page (browser back) also leaves the game
  useEffect(() => { if (!preview) return () => { cellRescue.set({ playing: false }); }; }, [preview]);
  const b = best[1];
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-none text-[var(--game)] outline-none">Cell Rescue</h1>
        <p className="text-ink-soft">Shrink down, swim inside a living leaf cell and save it. You learn Life Processes by doing it.</p>
      </div>
      <div className="cr-cover">
        <Image src="/games/cell-rescue.webp" alt="The probe swimming inside a leaf cell, near a green chloroplast in the sunlight" fill sizes="(min-width: 1024px) 46rem, 100vw" className="object-cover" loading="eager" />
        <p className="cr-cover-title"><small>Mission 1</small>First light</p>
        {(ready || preview) && (
          <button type="button" className="cr-play" onClick={openGame}><Play aria-hidden /> Play mission</button>
        )}
      </div>
      {ready || preview ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
          <span>Free. Time limit: 4 minutes. Best on a laptop with a keyboard.</span>
          {b && <span className="font-semibold text-[var(--game)]">Your best: {b.stars} of 3 stars in {clock(b.seconds)}</span>}
        </p>
      ) : <StudentGate what="the game Cell Rescue">{null}</StudentGate>}
      {!preview && ready && playing && <GameScreen />}
    </div>
  );
}

export function CellRescueRight() {
  const { best } = useStore(cellRescue);
  return (
    <div className="space-y-6">
      <section>
        <h2 className="font-display text-2xl text-[var(--game)]">How to play</h2>
        <p className="mt-1 text-sm text-ink-soft">It is the end of the night. The leaf cell has used up most of its food. Help it make glucose before its starch runs out.</p>
        <HowSteps />
        <Tips />
      </section>
      <section>
        <h2 className="font-display text-2xl text-[#0f6b66]">The keys</h2>
        <KeyPanel />
      </section>
      <section>
        <h2 className="font-display text-2xl text-[#a8431a]">The missions</h2>
        <ol className="cr-missions">
          {MISSIONS.map((m) => (
            <li key={m.id} className={clsx(!m.open && 'is-locked')}>
              <span className="cr-no" aria-hidden>{m.id}</span>
              <div><b>{m.title}</b><small>{m.where}</small><p>{m.goal}</p></div>
              {m.open
                ? <span className="cr-mini" aria-label={`${best[m.id]?.stars ?? 0} of 3 stars`}>{[1, 2, 3].map((i) => <Star key={i} aria-hidden className={clsx((best[m.id]?.stars ?? 0) >= i && 'is-on')} />)}</span>
                : <span className="cr-soon"><Lock aria-hidden /> Coming soon</span>}
            </li>
          ))}
        </ol>
      </section>
      <p className="text-sm text-ink-faint">Stars are for fun. They never change your marks in My Learning.</p>
    </div>
  );
}
