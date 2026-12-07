'use client';

// The Knowledge Library in the book (owner 2026-12-05; plan: featurelib.txt). Outside: the animated closed book
// (left) and what the Library is + "Enter the Library" (right; signed out: sign in first). Enter plays the walk-in
// video (LibraryWalk, mounted by BookShell), which zooms into the lectern book and leaves the book open here at the
// inside pages: the question page (left) and the answer pages. Asking = function library-ask (Rs 5 per answered
// question; declined questions free), typed or spoken (voice-transcribe first, like the tutor).
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { BookOpen, ChevronLeft, Lightbulb, ChevronRight, Download, Loader2, Lock, Mic, Square } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { createStore, useStore } from '@/lib/store';
import { LIBRARY_OPEN, LIBRARY_STARTERS, TYPE_CPS, askLibrary, decideLibrary, forgetPages, goToPage, loadSavedPages, nextQuestion, saveLibraryPages, enterLibrary, leaveLibrary, library, libraryAsk, pickCheck, showAllTyping, typingPlan, type LibraryAnswer, type TypedBlock } from '@/lib/library-store';
import { isLocked, openAddMoney, priceOf, rupees, wallet } from '@/lib/wallet-store';
import { ApiError } from '@/lib/api';
import { startRecording, type Recording } from '@/lib/voice';
import { ClosedBook, Owl } from '@/components/library/ClosedBook';
import { LIBRARY_COPY } from '@/lib/library-copy';
import { usePreview } from '@/components/book/page-context';

// Enter hovered / focused on the right page opens the cover a little wider on the left page.
const peekStore = createStore({ peek: false });


/**
 * Inside only while signed in (owner 2026-12-07): "inside" is remembered per tab, so after a sign-out the book used to
 * stay open at the ask page. Signed out -> forget it and show the entrance. While auth is still loading keep the
 * remembered phase, so a reload does not flash the entrance.
 */
function useInside() {
  const { phase } = useStore(library);
  const auth = useAuth();
  const preview = usePreview();
  const signedOut = !auth.loading && !auth.user;
  useEffect(() => {
    if (!preview && signedOut && phase !== 'outside') leaveLibrary();
  }, [preview, signedOut, phase]);
  return phase === 'inside' && !signedOut;
}

export function LibraryLeft() {
  const inside = useInside();
  useEffect(() => { decideLibrary(); }, []);
  return inside ? <LibTurn><AskPage /></LibTurn> : <Entrance />;
}

export function LibraryRight() {
  const inside = useInside();
  return inside ? <LibTurn><KnowMorePage /></LibTurn> : <EnterPage />;
}

/**
 * Each question is its own page (owner 2026-12-06): Next question and the ◀ ▶ arrows turn BOTH pages together, forward
 * or back like a real book (the Online Class page-turn animation), and the page starts at the top. Reduced motion: no turn.
 */
function LibTurn({ children }: { children: React.ReactNode }) {
  const { turn, dir } = useStore(libraryAsk);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.closest('.page-scroll')?.scrollTo({ top: 0 }); }, [turn]);
  return <div ref={ref} key={turn} className={turn === 0 ? undefined : dir === 'back' ? 'page-turn-back' : 'page-turn-fwd'}>{children}</div>;
}

/** ◀ Page 2 of 3 ▶ : back to earlier questions of this visit, on to the empty ask page at the end. */
function PageArrows() {
  const s = useStore(libraryAsk);
  if (!s.pages.length) return null;
  const onAskPage = s.at === s.pages.length;
  const btn = 'grid h-8 w-8 place-items-center rounded-full text-ink-soft ring-1 ring-ink/15 hover:bg-ink/[0.05] hover:text-ink disabled:opacity-35';
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5 self-center">
      <button type="button" className={btn} disabled={s.sending || s.at === 0} onClick={() => goToPage(s.at - 1)} aria-label="Previous page">
        <ChevronLeft aria-hidden className="h-4 w-4" />
      </button>
      {/* like a real book (owner 2026-12-06): Page 1, Page 2, ... and the empty asking page is simply the next number */}
      <span className="min-w-[4.5rem] text-center font-hand text-lg text-ink-soft" aria-live="polite">Page {s.at + 1}</span>
      <button type="button" className={btn} disabled={s.sending || onAskPage} onClick={() => goToPage(s.at + 1)} aria-label={`Page ${s.at + 2}`}>
        <ChevronRight aria-hidden className="h-4 w-4" />
      </button>
    </span>
  );
}

/**
 * Under a finished answer: Next question (turns to the next, empty page) and Save as PDF. With more than one answered
 * page, Save as PDF asks which (owner 2026-12-06): this page / all pages / choose pages.
 */
function AnswerActions({ pdf }: { pdf: boolean }) {
  const s = useStore(libraryAsk);
  const w = useStore(wallet);
  // too few credits for one more question (owner 2026-12-06): Next question is locked and opens the top-up sheet;
  // turning back through earlier pages and saving PDFs stay free
  const nextLocked = isLocked(w, 'library_ask');
  const topUpNext = () => openAddMoney({ pricePaise: priceOf('library_ask'), balancePaise: w.balancePaise ?? 0 });
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'this' | 'all' | 'choose'>('this');
  const [picked, setPicked] = useState<number[]>([]);
  const answered = s.pages.map((p, i) => (p.reply.kind === 'answer' ? i : -1)).filter((i) => i >= 0);
  const here = answered.includes(s.at) ? s.at : answered[answered.length - 1];
  const savePdf = () => {
    if (answered.length <= 1) { saveLibraryPages(answered); return; }
    setMode('this'); setPicked([here]); setOpen((v) => !v);
  };
  const chosen = mode === 'this' ? [here] : mode === 'all' ? answered : picked;
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  return (
    <div className="lib-fade flex flex-col gap-2 border-t border-dashed border-ink/20 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        {nextLocked ? (
          <button type="button" className="class-locked-btn" onClick={topUpNext} aria-label="Next question (locked: top up to ask)">
            <Lock aria-hidden className="h-4 w-4" />Top up for the next question
          </button>
        ) : (
          <button type="button" className="ink-button" onClick={() => nextQuestion('')}>
            Next question <ChevronRight aria-hidden className="ml-0.5 inline h-4 w-4" />
          </button>
        )}
        {pdf && (
          <button type="button" className="ghost-button" onClick={savePdf} aria-expanded={answered.length > 1 ? open : undefined}>
            <Download aria-hidden className="mr-1 inline h-4 w-4" />Save as PDF
          </button>
        )}
      </div>
      {pdf && open && (
        <div className="lib-pdf-pick lib-fade" role="group" aria-label="Which pages to save">
          <p className="font-hand text-lg text-[#6b4a12]">Which pages shall I save?</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <label className="lib-pdf-opt"><input type="radio" name="lib-pdf" checked={mode === 'this'} onChange={() => setMode('this')} /> This page (Page {here + 1})</label>
            <label className="lib-pdf-opt"><input type="radio" name="lib-pdf" checked={mode === 'all'} onChange={() => setMode('all')} /> All pages ({answered.length})</label>
            <label className="lib-pdf-opt"><input type="radio" name="lib-pdf" checked={mode === 'choose'} onChange={() => setMode('choose')} /> Choose pages</label>
          </div>
          {mode === 'choose' && (
            <ul className="mt-1 flex max-h-44 flex-col gap-0.5 overflow-y-auto pr-1">
              {answered.map((i) => (
                <li key={i}>
                  <label className="lib-pdf-opt">
                    <input type="checkbox" checked={picked.includes(i)} onChange={() => toggle(i)} />
                    <span className="shrink-0 font-semibold">Page {i + 1}</span>
                    <span className="truncate text-ink-soft">{s.pages[i].asked}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className="ink-button" disabled={!chosen.length} onClick={() => { saveLibraryPages(chosen); setOpen(false); }}>
              Save {chosen.length === 1 ? '1 page' : `${chosen.length} pages`}
            </button>
            <button type="button" className="text-sm text-ink-faint underline underline-offset-4 hover:text-ink" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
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
        <p className="font-hand text-base lib-accent">New!</p>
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
// Book colours (owner 2026-12-05): the question in RED (handwritten), the answer in GREEN, key words (**...** from the
// writer, checked by code) in a bright highlighter. Left page = the question + "From your textbook" (NCERT, citations
// made by code); right page = "Let’s understand it" (was Know more), India, Did you know?, Explore next and one self-check (free, no marks).

/** "**key words**" -> highlighted spans (the server already balanced the marks). `limit` = characters shown so far. */
function Marked({ text, limit = Infinity }: { text: string; limit?: number }) {
  const parts = text.split('**');
  let left = limit;
  const out: React.ReactNode[] = [];
  parts.forEach((p, i) => {
    if (left <= 0) return;
    const shown = p.slice(0, Math.max(0, left));
    left -= p.length;
    out.push(i % 2 ? <mark key={i} className="lib-key">{shown}</mark> : <span key={i}>{shown}</span>);
  });
  const writing = limit < text.replace(/\*\*/g, '').length;
  return <>{out}{writing && limit > 0 && <span aria-hidden className="lib-caret" />}</>;
}

/** Characters of the answer written so far (re-renders every frame while writing; both pages share one clock). */
function useWritten(): number {
  const s = useStore(libraryAsk);
  const total = s.reply?.kind === 'answer' ? typingPlan(s.reply.answer).total : 0;
  const done = s.typedAll || !s.typedFrom;
  const [, tick] = useState(0);
  const written = done ? Infinity : ((Date.now() - s.typedFrom) / 1000) * TYPE_CPS;
  useEffect(() => {
    if (done || written >= total) return;
    const id = requestAnimationFrame(() => tick((n) => n + 1));
    return () => cancelAnimationFrame(id);
  });
  return written >= total ? Infinity : written;
}

/** One block of the answer, written from its place in the reading order. */
function Typed({ text, block, answer }: { text: string; block: TypedBlock; answer: LibraryAnswer }) {
  const written = useWritten();
  const at = typingPlan(answer).offsets[block];
  return <Marked text={text} limit={written - at} />;
}

function AskPage() {
  const s = useStore(libraryAsk);
  const auth = useAuth();
  const preview = usePreview();
  const userId = auth.user?.id ?? null;
  // earlier saved questions become the pages before this one (free read, own rows only)
  useEffect(() => {
    if (preview || auth.loading) return;
    if (userId) void loadSavedPages(userId); else forgetPages();
  }, [preview, auth.loading, userId]);
  const w = useStore(wallet);
  const locked = isLocked(w, 'library_ask');
  const micLocked = isLocked(w, ['voice_input', 'library_ask']);
  // Short of credits: open the top-up sheet (the packs) straight away, like the Online Class (owner 2026-12-05).
  const topUp = (tasks: string[]) => openAddMoney({ pricePaise: tasks.reduce((n, t) => n + priceOf(t), 0), balancePaise: w.balancePaise ?? 0 });
  const short = (tasks: string[]) => w.balancePaise !== null && w.balancePaise < tasks.reduce((n, t) => n + priceOf(t), 0);
  const [voice, setVoice] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);
  useEffect(() => () => recRef.current?.cancel(), []);

  const send = (text: string, spoken = false) => {
    if (!text.trim() || s.sending) return;
    if (short(['library_ask'])) { topUp(['library_ask']); return; }
    void askLibrary(text, spoken);
  };
  const stopMic = async () => {
    const r = recRef.current; if (!r) return;
    recRef.current = null; setVoice('transcribing');
    try {
      const out = await r.stop();
      if (out?.transcript) send(out.transcript, true);
      else setVoiceError('No speech was heard. Try again a little closer to the microphone.');
    } catch (e) {
      setVoiceError(e instanceof ApiError ? e.message : 'Could not hear that. Try again.');
    } finally { setVoice('idle'); }
  };
  const toggleMic = async () => {
    setVoiceError(null);
    if (voice === 'recording') return stopMic();
    // a spoken question is turned into text (voice_input) and then answered (library_ask): check both
    if (short(['voice_input', 'library_ask'])) { topUp(['voice_input', 'library_ask']); return; }
    try {
      recRef.current = await startRecording('en', () => void stopMic());
      setVoice('recording');
    } catch { setVoiceError('The microphone is not available. Check the browser permission.'); }
  };

  const reply = s.reply;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Owl className="h-14 w-12 shrink-0" />
        <div>
          <h1 className="font-display text-2xl leading-tight text-ink">Ask the Library</h1>
          <p className="font-display text-sm italic text-ink-soft">{LIBRARY_COPY.tagline}</p>
        </div>
        <PageArrows />
      </div>

      {/* the ask box only on the empty page (owner 2026-12-06): once the answer is written, the page is the answer */}
      {!reply && !s.sending && <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); send(s.draft); }}>
        <label htmlFor="lib-q" className="sr-only">Your question</label>
        <div className="flex items-start gap-2">
          <button
            type="button" onClick={toggleMic} disabled={voice === 'transcribing' || s.sending}
            aria-label={voice === 'recording' ? 'Stop recording' : micLocked ? 'Ask by voice (locked: no credits)' : 'Ask by voice'}
            className={clsx('relative mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[1.5px] transition',
              voice === 'recording' ? 'animate-pulse border-[#c4332b] bg-[#c4332b] text-paper' : micLocked ? 'border-[#c4332b]/40 text-ink-faint' : 'border-ink/30 text-ink-soft hover:border-[#c4332b] hover:text-[#c4332b]')}
          >
            {voice === 'transcribing' ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : voice === 'recording' ? <Square aria-hidden className="h-4 w-4" /> : <Mic aria-hidden className="h-5 w-5" />}
            {micLocked && voice === 'idle' && <span aria-hidden className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#c4332b] text-paper"><Lock className="h-3 w-3" /></span>}
          </button>
          <textarea
            id="lib-q" rows={2} maxLength={400} value={s.draft} readOnly={locked}
            onChange={(e) => { if (!locked) libraryAsk.set({ draft: e.target.value }); }}
            onClick={locked ? () => topUp(['library_ask']) : undefined}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(s.draft); } }}
            placeholder={locked ? 'Locked: top up to ask a question' : 'What do you wonder about today?'}
            className="lib-ask-box lib-q-text"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type={locked ? 'button' : 'submit'} onClick={locked ? () => topUp(['library_ask']) : undefined} className="ink-button" disabled={s.sending || (!locked && !s.draft.trim())}>
            {locked ? <><Lock aria-hidden className="mr-1 inline h-4 w-4" />Top up to ask</> : <>Ask the librarian ({rupees(priceOf('library_ask'))})</>}
          </button>
          {voiceError && <span className="text-sm text-[#c4332b]" role="status">{voiceError}</span>}
        </div>
        {!reply && !s.sending && (
          <div className="flex flex-wrap gap-1.5">
            {LIBRARY_STARTERS.map((q) => <button key={q} type="button" className="lib-chip" onClick={() => libraryAsk.set({ draft: q })}>{q}</button>)}
          </div>
        )}
      </form>}

      {(s.sending || reply || s.error) && (
        <div className="lib-page-block">
          <p className="lib-label">Your question{whenOf(s) && <span className="text-ink-faint"> · {whenOf(s)}</span>}</p>
          <p className="lib-q-text text-xl leading-snug">{s.asked}</p>
          {s.sending && <Searching />}
          {s.error && <p className="mt-3 text-sm text-[#c4332b]" role="alert">{s.error}</p>}
          {reply?.kind === 'declined' && <p className="mt-3 rounded-md bg-[#fbe6a2]/60 px-3 py-2 font-hand text-lg text-ink">{reply.message}</p>}
          {reply?.kind === 'declined' && <div className="mt-3"><AnswerActions pdf={false} /></div>}
          {reply?.kind === 'answer' && reply.answer.textbook && (
            <div className="mt-3">
              <p className="lib-label">From your textbook</p>
              <p className="lib-a-text"><Typed text={reply.answer.textbook.text} block="textbook" answer={reply.answer} /></p>
              {/* one red ribbon per citation, the full text always shown (wraps on a narrow page; owner 2026-12-06) */}
              <div className="mt-2 flex flex-col items-start gap-1">
                {reply.answer.textbook.citations.map((c) => (
                  <p key={`${c.chapterNumber}-${c.pages}`} className="lib-ribbon-cite">
                    NCERT Ch {c.chapterNumber ?? ''} · p. {c.pages}{c.section ? ' · ' + c.section.split(' > ').pop() : ''}
                  </p>
                ))}
              </div>
            </div>
          )}
          {/* no textbook part: the Library's answer sits under the question (owner 2026-12-05: never "not in the book"),
              in a "From the Library" card so the book part and the Library part always look different (owner 2026-12-06) */}
          {reply?.kind === 'answer' && !reply.answer.textbook && (
            <div className="lib-card lib-card-main mt-3">
              <p className="lib-card-label"><BookOpen aria-hidden className="h-4 w-4" />From the Library</p>
              <p className="lib-a-text lib-dropcap"><Typed text={reply.answer.knowMore} block="knowMore" answer={reply.answer} /></p>
            </div>
          )}
          {reply?.kind === 'answer' && <ShowAll />}
        </div>
      )}
    </div>
  );
}

/** "6 Dec, 9:35 am" for an earlier page (not for the question being asked now). */
function whenOf(s: { pages: { when?: string }[]; at: number; sending: boolean }): string | null {
  const w = s.sending ? undefined : s.pages[s.at]?.when;
  if (!w) return null;
  return new Date(w).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

// While the librarian works (a few seconds): a small open book whose pages keep turning, and a line that changes
// as the wait goes on. Display only. Reduced motion: still book, same lines. Previews (page-turn leaves): no timer.
const SEARCH_LINES = ['Looking along the shelves…', 'Opening your NCERT book…', 'Finding a good example…', 'Writing it down for you…'];
function Searching() {
  const preview = usePreview();
  const [line, setLine] = useState(0);
  useEffect(() => {
    if (preview) return;
    const t = setInterval(() => setLine((i) => Math.min(i + 1, SEARCH_LINES.length - 1)), 2200);
    return () => clearInterval(t);
  }, [preview]);
  return (
    <div className="mt-3 flex items-center gap-3" role="status" aria-live="polite">
      <span className="lib-mini-book" aria-hidden>
        <span className="lib-mini-page lib-mini-left" />
        <span className="lib-mini-page lib-mini-right" />
        <span className="lib-mini-page lib-mini-flip" />
        <span className="lib-mini-page lib-mini-flip lib-mini-flip-2" />
        <span className="lib-mini-page lib-mini-flip lib-mini-flip-3" />
      </span>
      <span key={line} className="lib-fade font-hand text-lg text-ink-soft">{SEARCH_LINES[line]}</span>
    </div>
  );
}

function KnowMorePage() {
  const s = useStore(libraryAsk);
  const reply = s.reply;
  if (!reply || reply.kind !== 'answer') return <HowAnswers />;
  const a = reply.answer;
  return <KnowMoreBody a={a} />;
}

function KnowMoreBody({ a }: { a: LibraryAnswer }) {
  const s = useStore(libraryAsk);
  const written = useWritten();
  const plan = typingPlan(a);
  const reached = (b: TypedBlock) => written > plan.offsets[b];
  const finished = written === Infinity;
  return (
    <div className="flex flex-col gap-3">
      {a.textbook && (
        <div>
          <p className="lib-label">Let’s understand it</p>
          <p className="lib-a-text lib-dropcap">{reached('knowMore') ? <Typed text={a.knowMore} block="knowMore" answer={a} /> : <span className="lib-caret" aria-hidden />}</p>
        </div>
      )}
      {/* its own card (owner 2026-12-06), like "Did you know?": a library index card */}
      {a.indianExample && reached('india') && (
        <div className="lib-card lib-fade">
          {/* the left page already says "From the Library" when there is no textbook part: then this card is "In real life" */}
          {a.textbook
            ? <p className="lib-card-label"><BookOpen aria-hidden className="h-4 w-4" />From the Library</p>
            : <p className="lib-card-label"><Lightbulb aria-hidden className="h-4 w-4" />In real life</p>}
          <p className="lib-card-text"><Typed text={a.indianExample} block="india" answer={a} /></p>
        </div>
      )}
      {a.didYouKnow && reached('dyk') && <p className="lib-dyk lib-fade"><strong>Did you know?</strong> <Typed text={a.didYouKnow} block="dyk" answer={a} /></p>}
      {!finished ? null : <><ExploreAndCheck a={a} picked={s.picked} /><AnswerActions pdf /></>}
    </div>
  );
}

function ExploreAndCheck({ a, picked: pickedIndex }: { a: LibraryAnswer; picked: number | null }) {
  const s = { picked: pickedIndex };
  return (
    <div className="lib-fade flex flex-col gap-3">
      {a.exploreNext.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="lib-label !mb-0">Explore next:</span>
          {a.exploreNext.map((t) => <button key={t} type="button" className="lib-chip" onClick={() => nextQuestion(`Tell me about ${t}`)}>{t}</button>)}
        </div>
      )}
      <div className="lib-check">
        <p className="lib-label">Check yourself (free, no marks)</p>
        <p className="font-display text-ink">{a.check.question}</p>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {a.check.options.map((o, i) => {
            const picked = s.picked !== null;
            const right = i === a.check.answerIndex;
            return (
              <button key={i} type="button" disabled={picked} onClick={() => pickCheck(i)}
                className={clsx('lib-option', picked && right && 'lib-option-right', picked && s.picked === i && !right && 'lib-option-wrong')}>
                <span className="mr-1.5 font-semibold">{'ABCD'[i]})</span>{o}
              </button>
            );
          })}
        </div>
        {s.picked !== null && (
          <p className="mt-2 font-hand text-lg" role="status">
            {s.picked === a.check.answerIndex ? <span className="text-[#1f6b45]">Yes! Well done.</span> : <span className="text-[#c4332b]">Not quite: the green one is right.</span>}
          </p>
        )}
      </div>
    </div>
  );
}

function ShowAll() {
  const s = useStore(libraryAsk);
  const written = useWritten();
  if (s.typedAll || written === Infinity) return null;
  return <button type="button" className="mt-2 text-sm text-ink-faint underline underline-offset-4 hover:text-ink" onClick={showAllTyping}>Show all</button>;
}

function HowAnswers() {
  return (
    <div className="flex flex-col gap-5">
      <h2 className="font-display text-2xl text-ink">How your answer is written</h2>
      <div className="lib-two-pages">
        <div>
          <p className="font-hand text-lg lib-accent">Left page</p>
          <p className="font-display text-lg text-ink">From your textbook</p>
          <p className="text-sm text-ink-soft">What your NCERT book says, with the chapter and page, when the book has it.</p>
        </div>
        <div>
          <p className="font-hand text-lg lib-accent">Right page</p>
          <p className="font-display text-lg text-ink">Let’s understand it</p>
          <p className="text-sm text-ink-soft">How it works, a real-life example from the Library, and a “Did you know?”. Then one quick question to check yourself.</p>
        </div>
      </div>
      <p className="text-sm text-ink-faint">Type or speak your question. Simple words, short answers.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="ghost-button" onClick={() => enterLibrary()}>Walk in again</button>
        <button type="button" className="ghost-button" onClick={() => leaveLibrary()}>Back to the entrance</button>
      </div>
    </div>
  );
}
