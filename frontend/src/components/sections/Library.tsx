'use client';

// The Knowledge Library in the book (owner 2026-12-05; plan: featurelib.txt). Outside: the animated closed book
// (left) and what the Library is + "Enter the Library" (right; signed out: sign in first). Enter plays the walk-in
// video (LibraryWalk, mounted by BookShell), which zooms into the lectern book and leaves the book open here at the
// inside pages: the question page (left) and how an answer is written (right).
// Answers need the library-ask backend (AICredits Claude Haiku + Nova, Sarvam Prism routing): NOT built yet, so asking
// shows an honest "the shelves are being filled" note and charges nothing.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { createStore, useStore } from '@/lib/store';
import { LIBRARY_OPEN, LIBRARY_STARTERS, decideLibrary, enterLibrary, leaveLibrary, library } from '@/lib/library-store';
import { ClosedBook, Owl } from '@/components/library/ClosedBook';
import { LIBRARY_COPY } from '@/lib/library-copy';

// Enter hovered / focused on the right page opens the cover a little wider on the left page.
const peekStore = createStore({ peek: false });


export function LibraryLeft() {
  const { phase } = useStore(library);
  useEffect(() => { decideLibrary(); }, []);
  return phase === 'inside' ? <AskPage /> : <Entrance />;
}

export function LibraryRight() {
  const { phase } = useStore(library);
  return phase === 'inside' ? <HowAnswers /> : <EnterPage />;
}

// ---------------------------------------------------------------- outside
function Entrance() {
  const { peek } = useStore(peekStore);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 py-0">
      <ClosedBook peek={peek} />
      <p className="max-w-[40ch] text-center font-hand text-base leading-snug text-ink-soft">
        {LIBRARY_OPEN ? 'The librarian is waiting. Step inside and ask anything about science.' : 'The librarian is reading up. The Library opens very soon.'}
      </p>
    </div>
  );
}

function EnterPage() {
  const auth = useAuth();
  const signedIn = !!auth.user;
  const peek = (v: boolean) => peekStore.set({ peek: v });
  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <p className="font-hand text-base lib-accent">New in VigyanVerse AI</p>
        <h1 className="font-display text-[clamp(1.3rem,2.15vw,2rem)] leading-tight text-ink sm:whitespace-nowrap">{LIBRARY_COPY.heading}</h1>
        <p className="mt-0.5 font-display text-base italic text-ink-soft">{LIBRARY_COPY.tagline}</p>
      </div>
      <p className="text-[0.95rem] text-ink-soft">{LIBRARY_COPY.intro}</p>
      <ol className="flex flex-col gap-2 text-[0.95rem]">
        {LIBRARY_COPY.steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="lib-step-num">{i + 1}</span>
            <span><strong className="font-display text-ink">{s.title}.</strong> <span className="text-ink-soft">{s.text}</span></span>
          </li>
        ))}
      </ol>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {!LIBRARY_OPEN ? (
          <div className="flex flex-col items-start gap-2">
            <span className="lib-soon" role="status">Coming soon</span>
            <p className="text-sm text-ink-soft">The librarian is still filling the shelves. The doors open very soon!</p>
          </div>
        ) : auth.loading ? (
          <p className="text-ink-faint">Opening your book…</p>
        ) : signedIn ? (
          <button
            type="button" className="ink-button lib-enter"
            onClick={() => { peek(false); enterLibrary(); }}
            onPointerEnter={() => peek(true)} onPointerLeave={() => peek(false)} onFocus={() => peek(true)} onBlur={() => peek(false)}
          >
            Enter the Library
          </button>
        ) : (
          <>
            <Link href="/sign-in" className="ink-button" onPointerEnter={() => peek(true)} onPointerLeave={() => peek(false)}>Sign in to enter the Library</Link>
            <Link href="/sign-up" className="ghost-button">Create an account</Link>
          </>
        )}
      </div>
      {LIBRARY_OPEN && signedIn && <p className="text-sm text-ink-faint">Opens with a 5-second walk into the library.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- inside
function AskPage() {
  const [q, setQ] = useState('');
  const [note, setNote] = useState(false);
  const ask = (text: string) => { setQ(text); setNote(true); };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end gap-3">
        <Owl className="h-16 w-14 shrink-0" />
        <div>
          <h1 className="font-display text-3xl leading-tight text-ink">Ask the Library</h1>
          <p className="font-display italic text-ink-soft">{LIBRARY_COPY.tagline}</p>
        </div>
      </div>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <label htmlFor="lib-q" className="font-hand text-lg text-ink-soft">What do you wonder about today?</label>
        <textarea
          id="lib-q" rows={3} maxLength={400} value={q} onChange={(e) => { setQ(e.target.value); setNote(false); }}
          placeholder="For example: Why is the sky blue?"
          className="lib-ask-box"
        />
        <div className="flex flex-wrap gap-2">
          {LIBRARY_STARTERS.map((s) => (
            <button key={s} type="button" className="lib-chip" onClick={() => ask(s)}>{s}</button>
          ))}
        </div>
        <div><button type="submit" className="ink-button" disabled={!q.trim()}>Ask the librarian</button></div>
      </form>
      {note && (
        <div className="pencil-note max-w-[42ch]" role="status">
          <strong>The librarian is still filling the shelves!</strong> Answers open very soon. Nothing was charged.
        </div>
      )}
    </div>
  );
}

function HowAnswers() {
  return (
    <div className="flex flex-col gap-5">
      <h2 className="font-display text-2xl text-ink">How your answer is written</h2>
      <div className="lib-two-pages">
        <div>
          <p className="font-hand text-lg lib-accent">Left page</p>
          <p className="font-display text-lg text-ink">From your textbook</p>
          <p className="text-sm text-ink-soft">Only what your NCERT book says, with the chapter and page. If the book does not cover it, the librarian shows the closest topic.</p>
        </div>
        <div>
          <p className="font-hand text-lg lib-accent">Right page</p>
          <p className="font-display text-lg text-ink">Know more</p>
          <p className="text-sm text-ink-soft">How it works, a real example from India, and a “Did you know?”. Then one quick question to check yourself.</p>
        </div>
      </div>
      <p className="text-sm text-ink-faint">Simple words, short answers. Ask for more detail any time.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="ghost-button" onClick={() => enterLibrary()}>Walk in again</button>
        <button type="button" className="ghost-button" onClick={() => leaveLibrary()}>Back to the entrance</button>
      </div>
    </div>
  );
}
