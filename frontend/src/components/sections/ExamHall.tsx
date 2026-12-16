'use client';

// EXAM HALL (owner 2026-12-09): the mock board exams on their own page (/exams), with a navbar icon right after Online
// Class, signed in only. The papers, marking and Statement of Marks are the SAME code as before (MockExam.tsx); only the
// place changed. Left page = the paper boxes; right page = "My results" (every paper written) + roll number + rules.
import Link from 'next/link';
import { useEffect } from 'react';
import { FileText } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useAuth, nextSetupStep } from '@/lib/auth';
import { usePreview } from '@/components/book/page-context';
import { rupees } from '@/lib/wallet-store';
import { loadMockStatus, mockExams, MOCK_OPEN, openMockReview, openUploadFromLink, PAPER_INFO, startPaper } from '@/lib/mock-exam-store';
import { StudentGate } from './Gate';
import { MockExamHall, MockExamScreen } from './MockExam';
import './mock-exam.css';

function useReady() {
  const auth = useAuth();
  const ready = !auth.loading && !!auth.user && nextSetupStep(auth) === null && auth.profile?.role === 'student';
  const name = (auth.profile?.display_name ?? '').trim() || 'Student';
  return { auth, ready, name };
}

function Heading() {
  return (
    <div className="space-y-1">
      <p className="font-hand text-sm text-[var(--exams)]">Mock board examinations</p>
      <h1 className="font-display text-3xl leading-tight text-[var(--exams)]">The Exam Hall</h1>
      <p className="text-sm text-ink-soft">
        Board papers in the real CBSE 2026-27 pattern: one paper per subject, then the full Science paper. Marked with the
        CBSE marking scheme, with answers and revision tips.
      </p>
    </div>
  );
}

export function ExamsLeft() {
  const preview = usePreview();
  const { auth, ready, name } = useReady();
  // The QR code / link from the laptop: /exams?upload=<attempt id> opens that paper's photo screen on this phone.
  useEffect(() => {
    if (preview || !ready || !MOCK_OPEN) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get('upload');
    // The Online Class "Try the written test" link: /exams?written=<chapter id> ASKS to start that chapter's Rs 5 written
    // test (paper mode only; security review 2026-12-16: a link never charges by itself). The query is cleared first.
    const written = q.get('written');
    const uuid = (x: string | null): x is string => !!x && /^[0-9a-f-]{36}$/i.test(x);
    if (!uuid(id) && !uuid(written)) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (uuid(id)) void openUploadFromLink(id);
    else if (uuid(written)) mockExams.set({ writtenAsk: written });
  }, [preview, ready]);
  if (preview) return <div className="space-y-4"><Heading /></div>;
  if (!MOCK_OPEN) return <div className="space-y-4"><Heading /><p className="font-hand text-lg">The Exam Hall opens soon.</p></div>;
  if (!auth.loading && !auth.user) {
    return (
      <div className="space-y-4">
        <Heading />
        <p className="text-sm">Sign in to sit a mock board paper.</p>
        <Link href="/sign-in" className="ink-button inline-flex">Sign in</Link>
      </div>
    );
  }
  if (!ready) return <div className="space-y-4"><Heading /><StudentGate what="the Exam Hall">{null}</StudentGate></div>;
  return (
    <div className="space-y-2">
      <MockExamScreen studentName={name} studentId={auth.user!.id} />
      <Heading />
      <WrittenAsk />
      <MockExamHall />
    </div>
  );
}

export function ExamsRight() {
  const preview = usePreview();
  const { ready } = useReady();
  const s = useStore(mockExams);
  // Re-read every time the Exam Hall opens: a chapter finished in the Online Class (same tab, no reload) must show here.
  useEffect(() => { if (!preview && ready && MOCK_OPEN) void loadMockStatus(); }, [preview, ready]);
  const done = s.attempts.filter((a) => a.status === 'done');
  const fee = (paper: string) => s.papers.find((p) => p.paper === paper)?.price_paise ?? 0;
  return (
    <div className="space-y-5">
      <section className="mock-admit">
        <p className="mock-admit-title">Admit card</p>
        <p className="text-sm">Your roll number stays the same on every paper, every retake and the final.</p>
        <p className="mock-admit-roll">{s.rollNo ? `VV-${s.rollNo}` : '—'}</p>
      </section>

      <section>
        <h2 className="font-display text-xl text-[var(--exams)]">My results</h2>
        {!ready || preview ? null : !done.length ? (
          <p className="mt-1 text-sm text-ink-soft">No paper written yet. When a subject is complete in the Online Class, its paper opens on the left page.</p>
        ) : (
          <ul className="mock-results">
            {done.map((a) => (
              <li key={a.id}>
                <span className="mock-results-paper"><FileText className="mr-1 inline h-4 w-4" aria-hidden />{PAPER_INFO[a.paper].title}</span>
                <span className="mock-results-date">{new Date(a.submitted_at ?? a.started_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                <span className="mock-results-score">{Number(a.score ?? 0)}/{Number(a.max_score ?? 0)}</span>
                <span className="mock-results-tag">{a.counted ? 'Result' : 'Practice'}</span>
                <button type="button" className="mock-link" onClick={() => void openMockReview(a.id)}>See it</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-1 text-sm">
        <h2 className="font-display text-xl text-[var(--exams)]">How the papers open</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Finish every chapter of a subject in the Online Class: the before-class check, every section and the after-class check.</li>
          <li>That subject&apos;s paper opens here (Biology 30 marks, Chemistry 25, Physics 25){fee('biology') ? `: ${rupees(fee('biology'))} per paper` : ''}.</li>
          <li>After all three subject papers, the final opens: the full Science paper, 80 marks, 3 hours{fee('final') ? `, ${rupees(fee('final'))}` : ''}.</li>
          <li>Your first attempt is your result; a new paper (new questions) is practice.</li>
        </ol>
        <p className="pt-1"><Link href="/class" className="mock-link">Go to the Online Class</Link></p>
      </section>
    </div>
  );
}

/** One line in the Online Class pointing to the Exam Hall (the paper boxes moved there, owner 2026-12-09). */
export function ExamHallLink() {
  const s = useStore(mockExams);
  useEffect(() => { if (!s.loaded) void loadMockStatus(); }, [s.loaded]);
  const open = s.papers.filter((p) => p.unlocked && p.bank_ready && !p.finished).map((p) => PAPER_INFO[p.paper].title);
  return (
    <Link href="/exams" className="mock-hall-link">
      <FileText className="h-5 w-5 shrink-0" aria-hidden />
      <span>{open.length ? <><b>{open.join(', ')} paper{open.length > 1 ? 's are' : ' is'} open!</b> Go to the Exam Hall →</> : <>Ready for a mock board paper? <b>Go to the Exam Hall →</b></>}</span>
    </Link>
  );
}

/** "Start the Chapter N written test?" after the Online Class link: fee + time shown, nothing paid until Start. */
function WrittenAsk() {
  const s = useStore(mockExams);
  const id = s.writtenAsk;
  if (!id) return null;
  const ch = s.chapterTests.find((c) => c.chapter_id === id);
  const fee = s.chapterPricePaise;
  return (
    <section className="mock-confirm" role="group" aria-label="Start the written test?">
      <p>
        Start the {ch ? `Chapter ${ch.number} (${ch.title})` : 'chapter'} written test now? You write it on paper
        ({PAPER_INFO.chapter.minutes} minutes){fee != null ? `; the fee is ${rupees(fee)}` : ''}.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="mock-btn" disabled={s.phase === 'starting'}
          onClick={() => { mockExams.set({ writtenAsk: null }); void startPaper('chapter', 'paper', id); }}>Yes, start now</button>
        <button type="button" className="mock-btn is-soft" onClick={() => mockExams.set({ writtenAsk: null })}>Not now</button>
      </div>
    </section>
  );
}
