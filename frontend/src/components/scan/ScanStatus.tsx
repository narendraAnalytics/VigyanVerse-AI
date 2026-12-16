'use client';

// SCAN EXAM PAPER (phase 1; ../scanexam.txt 5.4): the Exam Hall card for a paper-mode paper after "Send". From the
// server's mock_status only: Sent to your AI examiner -> Reading your pages (x of y) -> Marking -> Your result is ready!
// (gold). It re-reads the status every 20 s while the examiner has a paper and the page is visible. A finished paper
// stays on the card until its result (or its failure note) was opened once on this device.
// ResultArrivedNote (owner 2026-12-16): when a poll sees a paper finish while the student is in the Exam Hall, a
// hand-written note pops up over the book ("Tulsi Ma'am has marked your Biology paper!"). No score in the note.
import clsx from 'clsx';
import { useEffect, useRef } from 'react';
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

/** The card(s) in the Exam Hall: papers with the examiner, and finished ones not opened yet. */
export function ScanStatus() {
  const s = useStore(mockExams);
  useScanPolling();
  const shown = s.attempts.filter((a) => a.mode === 'paper' && (withExaminer(a) || ((a.status === 'done' || a.status === 'failed') && !scanSeen(a.id))));
  if (!shown.length) return null;
  return (
    <div className="scan-status-list">
      <ResultArrivedNote />
      {shown.map((a) => {
        const name = `${PAPER_INFO[a.paper].title} paper`;
        if (a.status === 'failed') {
          return (
            <section key={a.id} className="scan-status is-failed" aria-label={`${name}: not marked`}>
              <p className="scan-status-title">{name}: we could not mark it</p>
              <p>{failNote(a.fail_reason)}</p>
              <button type="button" className="mock-btn is-soft" onClick={() => { markScanSeen(a.id); dismissArrived(a.id); mockExams.set({}); }}>OK</button>
            </section>
          );
        }
        return (
          <section key={a.id} className={clsx('scan-status', a.status === 'done' && 'is-ready')} aria-label={`${name}: with your AI examiner`} aria-live="polite">
            <p className="scan-status-title">{name}, written on paper</p>
            <ExaminerDesk a={a} teachers={paperTeachers(a.paper, s.chapterTests.find((c) => c.chapter_id === a.chapter_id)?.subject)} />
            <ScanSteps a={a} />
            {a.status === 'done'
              ? <button type="button" className="mock-btn" onClick={() => { markScanSeen(a.id); dismissArrived(a.id); void openMockReview(a.id); }}>See my result</button>
              : <p className="text-xs opacity-75">You can close this page: your result will be here.</p>}
          </section>
        );
      })}
    </div>
  );
}
