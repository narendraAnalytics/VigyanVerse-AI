'use client';

// "Enter the Library": the walk-in video plays over the whole window (silent, 5 s: corridor -> stone arch -> the
// lectern book), then the view zooms into the book on the lectern and fades, and the book underneath is open at the
// Library pages, ready for a question. Skip / Esc jump straight in. If the video cannot load or play, the student
// goes straight in (never stuck on a black screen). Mounted once by the book (BookShell), like the intro player.
import { useCallback, useEffect, useRef, useState } from 'react';
import { SkipForward } from 'lucide-react';
import { useStore } from '@/lib/store';
import { BOOK_FOCUS, LIBRARY_VIDEO, arriveInside, library, libraryVideoUrl } from '@/lib/library-store';

const ZOOM_MS = 1100, FADE_MS = 500;

export function LibraryWalk() {
  const { phase } = useStore(library);
  const ref = useRef<HTMLVideoElement>(null);
  const [stage, setStage] = useState<'play' | 'zoom' | 'fade'>('play');
  const [ready, setReady] = useState(false);
  const zooming = useRef(false);

  const zoomIn = useCallback(() => {
    if (zooming.current) return;
    zooming.current = true;
    ref.current?.pause();
    setStage('zoom');
    // the book is open underneath before the fade starts, so the zoom lands on it
    window.setTimeout(() => { arriveInside(); setStage('fade'); }, ZOOM_MS);
  }, []);

  useEffect(() => {
    if (phase !== 'walking') return;
    zooming.current = false; setStage('play'); setReady(false);
    const v = ref.current;
    if (v) {
      v.currentTime = 0;
      v.play().catch(() => zoomIn());
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') zoomIn(); };
    window.addEventListener('keydown', onKey);
    // a slow connection: never wait more than 12 s for a 5 s video
    const guard = window.setTimeout(() => zoomIn(), 12000);
    return () => { window.removeEventListener('keydown', onKey); window.clearTimeout(guard); };
  }, [phase, zoomIn]);

  // after the fade the overlay unmounts (phase is 'inside' by then)
  const [gone, setGone] = useState(true);
  useEffect(() => {
    if (phase === 'walking') { setGone(false); return; }
    if (stage === 'fade') { const id = window.setTimeout(() => setGone(true), FADE_MS); return () => window.clearTimeout(id); }
  }, [phase, stage]);

  if (gone && phase !== 'walking') return null;

  return (
    <div
      className="lib-walk fixed inset-0 z-[90] overflow-hidden bg-[#16171b]"
      style={{ opacity: stage === 'fade' ? 0 : 1, transition: `opacity ${FADE_MS}ms ease` }}
      role="dialog" aria-label="Walking into the VigyanVerse Library"
    >
      <video
        ref={ref}
        src={libraryVideoUrl()}
        muted playsInline preload="auto"
        className="h-full w-full object-cover"
        style={{
          transformOrigin: `${BOOK_FOCUS.x}% ${BOOK_FOCUS.y}%`,
          transform: stage === 'play' ? 'scale(1)' : 'scale(3.4)',
          transition: `transform ${ZOOM_MS}ms cubic-bezier(.55,.05,.35,1)`,
        }}
        onCanPlay={() => setReady(true)}
        onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= LIBRARY_VIDEO.seconds - 0.25) zoomIn(); }}
        onEnded={zoomIn}
        onError={zoomIn}
      />
      {/* paper wash during the zoom: the page of the real book comes up to meet you */}
      <div className="pointer-events-none absolute inset-0 bg-paper" style={{ opacity: stage === 'play' ? 0 : 0.85, transition: `opacity ${ZOOM_MS}ms ease-in` }} />
      {!ready && stage === 'play' && (
        <p className="absolute inset-x-0 bottom-10 text-center font-hand text-lg text-[#ede5cd]">Opening the library doors…</p>
      )}
      {stage === 'play' && (
        <button type="button" onClick={zoomIn} className="absolute bottom-6 right-6 inline-flex items-center gap-1.5 rounded-full bg-[#ede5cd]/90 px-4 py-2 text-sm font-semibold text-[#16171b] shadow">
          <SkipForward className="h-4 w-4" /> Skip
        </button>
      )}
    </div>
  );
}
