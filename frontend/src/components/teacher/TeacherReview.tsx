'use client';

// Teacher review box on the Exam Hall RESULT page (owner 2026-12-17). No Send button: the server sent the paper to the
// student's teacher when the AI marks were ready (migration teacher-auto-link). One state, one colour (lib/teacher-review):
// under review (violet) -> checked: marks up (green) / confirmed (blue) / changed (amber); 7 days unchecked = Marked by AI.
// The first time a paper under review is opened, a pop-up says it went to the teacher (once per paper on this device).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownRight, ArrowUpRight, Bot, CheckCheck, GraduationCap, Hourglass } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { studentGen } from '@/lib/student-switch';
import { usePreview } from '@/components/book/page-context';
import { useStore } from '@/lib/store';
import { answerReviews, loadAnswerReviews, markSentPopSeen, marks, reviewState, sentPopSeen, type ReviewState } from '@/lib/teacher-review';
import './teacher-review.css';

interface Box {
  sent: { at: string; done_at: string | null; teacher: string | null; expired: boolean } | null;
  score: number | null;
  changed: number;
  checked_score: number | null;
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function TeacherReview({ attemptId, maxScore }: { attemptId: string; maxScore: number }) {
  const [box, setBox] = useState<Box | null>(null);
  const [pop, setPop] = useState(false);
  const preview = usePreview();

  useEffect(() => {
    if (preview) return;
    let live = true;
    const g = studentGen();
    void supabase().rpc('my_paper_send', { p_attempt: attemptId }).then(({ data }) => {
      if (!live || g !== studentGen()) return;
      const b = (data as Box | null) ?? null;
      setBox(b);
      if (b?.sent && !b.sent.done_at && !b.sent.expired && !sentPopSeen(attemptId)) setPop(true);
      // checked: the per-answer teacher marks + notes show under each answer (TeacherAnswerNote)
      if (b?.sent?.done_at) void loadAnswerReviews(attemptId);
      else answerReviews.reset();
    });
    return () => { live = false; };
  }, [attemptId, preview]);

  if (!box?.sent) return null; // older papers, or sharing switched off
  const { sent } = box;
  const state = reviewState(!!sent.done_at, sent.expired, box.score, box.checked_score);
  const who = sent.teacher ?? 'Your teacher';
  const before = marks(box.score);
  const after = marks(box.checked_score);
  const out = marks(maxScore);
  const diff = marks(Math.abs(Number(box.checked_score ?? 0) - Number(box.score ?? 0)));

  const TEXT: Record<ReviewState, { title: string; text: React.ReactNode; Icon: typeof CheckCheck }> = {
    review: {
      title: 'Under teacher review',
      text: <>{who} will check your answers (sent on {day(sent.at)}). Your AI marks count until then.</>,
      Icon: Hourglass,
    },
    ai: {
      title: 'Marked by AI',
      text: <>Your teacher has not checked this paper yet, so the AI examiner&apos;s marks are your result.</>,
      Icon: Bot,
    },
    up: {
      title: 'Checked by your teacher: marks up',
      text: <>{who} checked your paper: <b>{before} → {after}</b> (+{diff}) out of {out}.</>,
      Icon: ArrowUpRight,
    },
    same: {
      title: 'Checked by your teacher: marks confirmed',
      text: <>{who} checked your paper and agrees with the AI examiner: <b>{before}</b> out of {out}.</>,
      Icon: CheckCheck,
    },
    down: {
      title: 'Checked by your teacher: marks changed',
      text: <>{who} checked your paper: <b>{before} → {after}</b> (−{diff}) out of {out}. Your teacher&apos;s marks count.</>,
      Icon: ArrowDownRight,
    },
  };
  const t = TEXT[state];
  return (
    <>
      <section className={`trv-card is-${state}`} aria-live="polite">
        <span className="trv-icon"><t.Icon aria-hidden className="h-6 w-6" /></span>
        <div className="trv-body">
          <p className="trv-title">{t.title}</p>
          <p className="trv-text">{t.text}</p>
        </div>
      </section>
      {pop && <SentPop teacher={sent.teacher} onClose={() => { markSentPopSeen(attemptId); setPop(false); }} />}
    </>
  );
}

/**
 * Under one written answer of a checked paper: the teacher's mark when it differs from the AI examiner's, and the
 * teacher's note (owner 2026-12-17, step 5). Colours as the box: up green, down amber.
 */
export function TeacherAnswerNote({ attemptId, itemId, part, aiMarks }: { attemptId: string; itemId: string; part: string; aiMarks: number | null | undefined }) {
  const s = useStore(answerReviews);
  const r = s.attempt === attemptId ? s.byKey[`${itemId}|${part}`] : undefined;
  if (!r) return null;
  const ai = Number(aiMarks ?? 0);
  const state = r.marks > ai ? 'up' : r.marks < ai ? 'down' : 'same';
  if (state === 'same' && !r.note) return null;
  return (
    <div className={`trv-answer is-${state}`}>
      <p className="trv-answer-title">
        <GraduationCap aria-hidden className="h-4 w-4 shrink-0" />
        {state === 'same' ? 'Your teacher agrees with this mark' : <>Checked by your teacher: <b>{marks(ai)} → {marks(r.marks)}</b> {state === 'up' ? '(marks up)' : '(marks changed)'}</>}
      </p>
      {r.note && <p className="trv-answer-note">&ldquo;{r.note}&rdquo;</p>}
    </div>
  );
}

/** "Sent to your teacher" pop-up (portal: the book is 3D-transformed). OK / Esc closes it; shown once per paper. */
function SentPop({ teacher, onClose }: { teacher: string | null; onClose: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="trv-pop" role="dialog" aria-modal="false" aria-labelledby="trv-pop-title">
      <span className="trv-pop-badge" aria-hidden><GraduationCap className="h-7 w-7" /></span>
      <div>
        <p id="trv-pop-title" className="trv-pop-title">Sent to your teacher!</p>
        <p className="trv-pop-text">
          {teacher ? <b>{teacher}</b> : 'Your teacher'} will check your answers. Your AI marks count until then. You will see
          &ldquo;Checked by your teacher&rdquo; here when it is done.
        </p>
        <button ref={ok} type="button" className="trv-pop-ok" onClick={onClose}>OK</button>
      </div>
    </div>,
    document.body,
  );
}
