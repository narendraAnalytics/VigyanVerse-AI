'use client';

// SCAN EXAM PAPER (phase 1; ../scanexam.txt 5.4): the Exam Hall card for a paper-mode paper after "Send". From the
// server's mock_status only: Sent to your AI examiner -> Reading your pages (x of y) -> Marking -> Your result is ready!
// (gold). It re-reads the status every 20 s while the examiner has a paper and the page is visible. A finished paper
// stays on the card until its result (or its failure note) was opened once on this device.
// ResultArrivedNote (owner 2026-12-16): when a poll sees a paper finish while the student is in the Exam Hall, a
// hand-written note pops up over the book ("Tulsi Ma'am has marked your Biology paper!"). No score in the note.
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@/lib/store';
import { usePreview } from '@/components/book/page-context';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import {
  dismissArrived, markScanSeen, mockExams, openMockReview, PAPER_INFO, pollScanStatus, scanSeen, withExaminer, type AttemptRow,
} from '@/lib/mock-exam-store';
import { ExaminerDesk, paperTeachers } from './ExaminerDesk';
import './scan.css';

export const FAIL_NOTE: Record<string, string> = {
  no_labels: 'We could not find question numbers on your pages, so nothing could be marked. Your fee is back. Next time write the question number before every answer (1, 2, ... 24 A).',
  unreadable: 'We could not read your pages. Your fee is back. Try again with clearer photos, or type your answers.',
  gave_up: 'We could not read your pages. Your fee is back. Try again with clearer photos, or type your answers.',
};
export const failNote = (reason?: string | null) => FAIL_NOTE[reason ?? ''] ?? FAIL_NOTE.unreadable;

/** Re-read the status every 20 s while the AI examiner has a paper (and the page is visible), and at once on return. */
export function useScanPolling() {
  const busy = useStore(mockExams).attempts.some(withExaminer);
  useEffect(() => {
    if (!busy) return;
    const id = window.setInterval(() => void pollScanStatus(), 20_000);
    const back = () => { if (document.visibilityState === 'visible') void pollScanStatus(); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', back); };
  }, [busy]);
}

/** What the pop-up calls the paper: "your Biology paper", "your Chapter 6 written test". */
function paperName(a: AttemptRow, chapterNumber?: number): string {
  if (a.paper === 'chapter') return chapterNumber ? `your Chapter ${chapterNumber} written test` : 'your chapter written test';
  if (a.paper === 'final') return 'your full Science paper';
  return `your ${PAPER_INFO[a.paper].title} paper`;
}

/**
 * The pop-up note for a paper that finished while the student was watching (store.arrived). Portal to the body (the
 * book is 3D-transformed, so position: fixed inside it would not stay on screen). Stays until a button is pressed;
 * Esc = Later. The gold card stays in the Exam Hall either way.
 */
function ResultArrivedNote() {
  const s = useStore(mockExams);
  const preview = usePreview();
  const a = s.attempts.find((x) => s.arrived.includes(x.id) && !scanSeen(x.id));
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!a) return;
    first.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') dismissArrived(a.id); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [a]);
  if (!a || preview || typeof document === 'undefined') return null;
  const ch = s.chapterTests.find((c) => c.chapter_id === a.chapter_id);
  const teachers = paperTeachers(a.paper, ch?.subject);
  const who = teachers.length > 1 ? 'Your AI teachers have' : `${teachers[0].title} has`;
  const name = paperName(a, ch?.number);
  const failed = a.status === 'failed';
  return createPortal(
    <div className={clsx('scan-arrived', failed && 'is-failed')} role="dialog" aria-modal="false" aria-labelledby="scan-arrived-title">
      <div className="scan-arrived-mascots" aria-hidden>
        {teachers.map((t) => <TeacherAvatar key={t.id} teacher={t.id} size={teachers.length > 1 ? 38 : 54} mood={failed ? 'thinking' : 'cheer'} />)}
      </div>
      <div className="scan-arrived-body">
        {failed ? (
          <>
            <p id="scan-arrived-title" className="scan-arrived-title">We could not mark {name}.</p>
            <p>{failNote(a.fail_reason)}</p>
            <div className="scan-arrived-actions">
              <button ref={first} type="button" className="mock-btn" onClick={() => { markScanSeen(a.id); dismissArrived(a.id); }}>OK</button>
            </div>
          </>
        ) : (
          <>
            <p id="scan-arrived-title" className="scan-arrived-title">{who} marked {name}!</p>
            <p>Your result is ready.</p>
            <div className="scan-arrived-actions">
              <button ref={first} type="button" className="mock-btn" onClick={() => { markScanSeen(a.id); dismissArrived(a.id); void openMockReview(a.id); }}>See my result</button>
              <button type="button" className="mock-btn is-soft" onClick={() => dismissArrived(a.id)}>Later</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The four steps for one paper (also on the "sent" screen). */
export function ScanSteps({ a }: { a: AttemptRow }) {
  const total = Number(a.pages_total ?? 0), read = Number(a.pages_read ?? 0);
  const at = a.status === 'done' ? 3 : a.status === 'marking' ? 2 : a.status === 'reading' ? 1 : 0;
  const steps = [
    'Sent to your AI examiner',
    total ? `Reading your pages (${Math.min(read, total)} of ${total} done)` : 'Reading your pages',
    'Marking',
    'Your result is ready!',
  ];
  return (
    <ol className="scan-steps" aria-label="Where your paper is">
      {steps.map((label, i) => (
        <li key={label} className={clsx(i < at && 'is-done', i === at && 'is-now', i === 3 && 'is-gold')} aria-current={i === at ? 'step' : undefined}>
          <span className="scan-step-dot" aria-hidden>{i < at || (i === 3 && at === 3) ? '✓' : i + 1}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The paper's subject colour (owner 2026-12-17): Biology green, Chemistry orange, Physics blue (the site's --biology /
 * --chemistry / --physics); the Full Paper gets all three. A chapter test takes its chapter's subject.
 */
function paperSubject(a: AttemptRow, chapterSubject?: string | null): 'biology' | 'chemistry' | 'physics' | 'final' {
  const p = a.paper === 'chapter' ? chapterSubject : a.paper;
  return p === 'biology' || p === 'chemistry' || p === 'physics' ? p : 'final';
}

/** One paper's card: with the examiner (desk + steps), ready (gold, "See my result") or failed (fee back). */
function PaperCard({ a }: { a: AttemptRow }) {
  const s = useStore(mockExams);
  const name = `${PAPER_INFO[a.paper].title} paper`;
  const subject = s.chapterTests.find((c) => c.chapter_id === a.chapter_id)?.subject;
  const ink = `is-${paperSubject(a, subject)}`;
  if (a.status === 'failed') {
    return (
      <section className={clsx('scan-status is-failed', ink)} aria-label={`${name}: not marked`}>
        <p className="scan-status-title">{name}: we could not mark it</p>
        <p>{failNote(a.fail_reason)}</p>
        <button type="button" className="mock-btn is-soft" onClick={() => { markScanSeen(a.id); dismissArrived(a.id); mockExams.set({}); }}>OK</button>
      </section>
    );
  }
  return (
    <section className={clsx('scan-status', ink, a.status === 'done' && 'is-ready')} aria-label={`${name}: with your AI examiner`} aria-live="polite">
      <p className="scan-status-title">{name}, written on paper</p>
      <ExaminerDesk a={a} teachers={paperTeachers(a.paper, subject)} />
      <ScanSteps a={a} />
      {a.status === 'done'
        ? <button type="button" className="mock-btn" onClick={() => { markScanSeen(a.id); dismissArrived(a.id); void openMockReview(a.id); }}>See my result</button>
        : <p className="text-xs opacity-75">You can close this page: your result will be here.</p>}
    </section>
  );
}

/** A swipe shorter than this (px) is a tap, not a page turn. */
const SWIPE_PX = 50;

/**
 * The card(s) in the Exam Hall: papers with the examiner, and finished ones not opened yet. BOOK VIEW (owner 2026-12-17:
 * seven stacked cards were a long scroll): one paper per page, ready ones first, "Turn back" / "Next" + dots (and a
 * swipe on phones) when there are two or more. Opening a result takes its page out; the next one shows.
 */
export function ScanStatus() {
  const s = useStore(mockExams);
  useScanPolling();
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState<'next' | 'back'>('next');
  const downX = useRef<number | null>(null);
  const shown = s.attempts.filter((a) => a.mode === 'paper' && (withExaminer(a) || ((a.status === 'done' || a.status === 'failed') && !scanSeen(a.id))));
  // finished (ready / failed) first: the most useful page opens the book; otherwise keep the store's order
  const pages = [...shown.filter((a) => !withExaminer(a)), ...shown.filter(withExaminer)];
  if (!pages.length) return null;
  const i = Math.min(at, pages.length - 1);
  const go = (to: number) => {
    if (to < 0 || to >= pages.length || to === i) return;
    setDir(to > i ? 'next' : 'back');
    setAt(to);
  };
  const many = pages.length > 1;
  return (
    <div className="scan-status-list">
      <ResultArrivedNote />
      <div
        className="scan-book-view"
        aria-roledescription={many ? 'book of papers' : undefined}
        onPointerDown={(e) => { if (many && e.pointerType !== 'mouse') downX.current = e.clientX; }}
        onPointerUp={(e) => {
          const x0 = downX.current;
          downX.current = null;
          if (x0 === null) return;
          const dx = e.clientX - x0;
          if (Math.abs(dx) >= SWIPE_PX) go(dx < 0 ? i + 1 : i - 1);
        }}
        onPointerCancel={() => { downX.current = null; }}
      >
        <div key={pages[i].id} className={clsx('scan-book-page', many && (dir === 'next' ? 'turn-next' : 'turn-back'))}>
          {many && <p className="scan-book-count" aria-live="polite">Paper {i + 1} of {pages.length}</p>}
          <PaperCard a={pages[i]} />
        </div>
        {many && (
          <nav className="scan-book-nav" aria-label="Your papers">
            <button type="button" className="scan-book-turn" onClick={() => go(i - 1)} disabled={i === 0}>‹ Turn back</button>
            <span className="scan-book-dots">
              {pages.map((p, k) => (
                <button
                  key={p.id} type="button" className={clsx('scan-book-dot', `is-${paperSubject(p, s.chapterTests.find((c) => c.chapter_id === p.chapter_id)?.subject)}`, k === i && 'is-on')}
                  aria-label={`Paper ${k + 1}: ${PAPER_INFO[p.paper].title}${p.status === 'done' ? ', result ready' : p.status === 'failed' ? ', not marked' : ', with your examiner'}`}
                  aria-current={k === i ? 'page' : undefined} onClick={() => go(k)}
                />
              ))}
            </span>
            <button type="button" className="scan-book-turn" onClick={() => go(i + 1)} disabled={i === pages.length - 1}>Next ›</button>
          </nav>
        )}
      </div>
    </div>
  );
}
