'use client';

// MOCK BOARD EXAMS (owner 2026-12-09; ../featur-final.txt).
//   MockExamHall    the card under the chalkboard: four papers (Biology, Chemistry, Physics, the full paper) with their
//                   lock state, the chapter checklist (before-class check, sections, after-class check) and results.
//   MockExamScreen  a whole-screen portal drawn like a REAL board question paper (owner: platform name, subject,
//                   student name, fee paid ...): header, general instructions, sections, answer boxes, timer; then the
//                   examiner marking; then the STATEMENT OF MARKS, revision suggestions and the answer key.
// Marks come only from the server (mock_review); nothing is computed or shown before the paper is handed in.
import clsx from 'clsx';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ClipboardList, FileText, GraduationCap, Lock, Printer } from 'lucide-react';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { teacherForSubject } from '@/lib/class-teachers';
import { useStore } from '@/lib/store';
import { isLocked, openAddMoney, rupees, wallet } from '@/lib/wallet-store';
import { useRouter } from 'next/navigation';
import { openChapterMapSoon } from '@/lib/class-store';
import {
  answerKey, closeMockScreen, handIn, loadMockStatus, mockExams, openMockReview, PAPER_INFO, resumeMarking, setAnswer, startPaper,
  type MockKind, type MockPaperId, type PaperQuestion, type PaperStatus, type Review, type ReviewQuestion,
} from '@/lib/mock-exam-store';
import './class-checks.css';
import './mock-exam.css';

const KIND_NAME: Record<MockKind, string> = {
  mcq: 'Multiple choice (1 mark)', ar: 'Assertion-Reason (1 mark)', short2: 'Very short answer (2 marks)',
  short3: 'Short answer (3 marks)', long5: 'Long answer (5 marks)', case: 'Case-based (4 marks)',
};
/** CBSE's usual word guide for written answers. */
const WORDS: Partial<Record<MockKind, string>> = { short2: 'about 30-50 words', short3: 'about 50-80 words', long5: 'about 80-120 words' };
const fmt = (n: number | null | undefined) => (n == null ? '?' : Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(1));
/**
 * ONE roll number per student for every paper, retake and the final (owner 2026-12-09): students.roll_no, given
 * automatically when the bookplate is made ("VV-100001"). Until that column exists: a fixed number from the account id.
 */
const rollNo = (studentId: string, stored: number | null) =>
  stored ? `VV-${stored}` : `VV-${String(parseInt(studentId.replace(/-/g, '').slice(0, 8), 16) % 10_000_000).padStart(7, '0')}`;
const dateLine = (iso?: string) => new Date(iso ?? Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const feeLine = (paise: number | null | undefined) => (!paise ? '₹0.00 (free)' : `${rupees(paise)} paid`);

// =====================================================================================================================
// The card on the Online Class page
// =====================================================================================================================
export function MockExamHall() {
  const s = useStore(mockExams);
  useEffect(() => { if (!s.loaded) void loadMockStatus(); }, [s.loaded]);
  if (!s.loaded) return null;
  const open = s.attempts.find((a) => a.status === 'started' || a.status === 'marking');
  return (
    <section className="mock-hall" aria-label="Mock board exams">
      <div className="mock-hall-head">
        <span className="mock-hall-icon"><ClipboardList className="h-5 w-5" aria-hidden /></span>
        <div>
          <p className="mock-hall-title">Mock Board Exams 2026-27</p>
          <p className="mock-hall-sub">Real CBSE pattern (Science 086). A subject paper opens when every chapter of the subject is complete.</p>
        </div>
      </div>
      {open && (
        <p className="mock-hall-open">
          You have the {PAPER_INFO[open.paper].title} paper open.{' '}
          <button type="button" className="underline" onClick={() => open.status === 'marking' ? resumeMarking(open.id) : void startPaper(open.paper)}>
            {open.status === 'marking' ? 'See the marking' : 'Continue writing'}
          </button>
        </p>
      )}
      <div className="mock-cards">
        {(['biology', 'chemistry', 'physics'] as const).map((p) => <PaperCard key={p} status={s.papers.find((x) => x.paper === p)} paper={p} />)}
        <FinalCard status={s.papers.find((x) => x.paper === 'final')} subjects={s.papers.filter((x) => x.paper !== 'final')} />
      </div>
      {s.note && <p className="mock-hall-note">{s.note}</p>}
    </section>
  );
}

/**
 * One BIG box per subject paper (owner 2026-12-09: "nice design like big boxes"): left = the subject teacher's mascot,
 * title, section / marks / time pills and the state (score ring, lock, or "Ready" stamp) with the buttons; right = a
 * clean chapter table (Before | Sections | After), ticks in the subject colour, nothing wrapping.
 */
function PaperCard({ paper, status }: { paper: 'biology' | 'chemistry' | 'physics'; status?: PaperStatus }) {
  const s = useStore(mockExams);
  const info = PAPER_INFO[paper];
  const teacher = teacherForSubject(paper);
  const done = s.attempts.filter((a) => a.paper === paper && a.status === 'done');
  const first = [...done].reverse().find((a) => a.counted) ?? done[done.length - 1];
  const busy = s.phase === 'starting';
  const chapters = status?.chapters ?? [];
  const complete = chapters.filter((c) => c.done).length;
  const locked = !status?.unlocked;
  const price = status?.price_paise ?? 0;
  const pct = chapters.length ? Math.round((100 * complete) / chapters.length) : 0;
  return (
    <article className={clsx('mock-card', `is-${paper}`, locked && 'is-locked')} aria-label={`${info.title} paper`}>
      <div className="mock-card-side">
        <div className="mock-card-id">
          <span className="mock-card-avatar"><TeacherAvatar teacher={teacher.id} size={46} /></span>
          <div className="min-w-0">
            <p className="mock-card-title">{info.title}</p>
            <p className="mock-card-pills"><span>{info.section}</span><span>{info.marks} marks</span><span>{info.minutes} min</span></p>
          </div>
        </div>
        {first ? (
          <div className="mock-card-score">
            <span className="mock-ring">{fmt(first.score)}<small>/{fmt(first.max_score)}</small></span>
            <span className="mock-card-tag">{first.counted ? 'Your result' : 'Practice'}<br /><small>{done.length} paper{done.length > 1 ? 's' : ''} written</small></span>
          </div>
        ) : locked ? (
          <div className="mock-card-lock">
            <Lock className="h-5 w-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p><b>{complete} of {chapters.length}</b> chapters complete</p>
              <div className="mock-card-bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
            </div>
          </div>
        ) : (
          <p className="mock-card-ready">{status?.bank_ready ? 'Ready to sit!' : 'Coming soon'}</p>
        )}
        {!locked && status?.bank_ready && <p className="mock-card-fee">Exam fee: {price ? `${rupees(price)} per paper` : 'free'}</p>}
        <div className="mock-card-actions">
          {!locked && status?.bank_ready && <SitButton paper={paper} again={done.length > 0} price={price} minutes={info.minutes} busy={busy} />}
          {first && <button type="button" className="mock-btn is-soft" onClick={() => void openMockReview(first.id)}>See the result</button>}
        </div>
      </div>
      <div className="mock-card-main">
        <table className="mock-chapters">
          <caption className="sr-only">{info.title}: what each chapter needs before the paper opens</caption>
          <thead><tr><th scope="col">Chapter</th><th scope="col">Before</th><th scope="col">Sections</th><th scope="col">After</th></tr></thead>
          <tbody>
            {chapters.map((c) => {
              const learned = c.sections > 0 && c.learned === c.sections;
              return (
                <tr key={c.chapter_id} className={clsx(c.done && 'is-done')}>
                  <th scope="row"><span className="mock-ch-no">{c.number}</span><span className="mock-ch-name">{c.title}</span><span className="mock-ch-note" aria-hidden>{c.title}</span></th>
                  <td><Step ok={c.pre === 'done'} label={c.pre === 'done' ? fmt(c.pre_score) + '/' + fmt(c.pre_max) : 'to do'} /></td>
                  <td><Step ok={learned} label={`${c.learned}/${c.sections}`} /></td>
                  <td><Step ok={c.post} label={c.post ? fmt(c.post_score) + '/' + fmt(c.post_max) : 'to do'} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {locked && <p className="mock-card-hint">Every chapter needs its before-class check, all sections and its after-class check.</p>}
      </div>
    </article>
  );
}

/**
 * Start a paper (fee charged by the server at the start; owner 2026-12-09: Rs 10 a subject, Rs 50 the final). One tap
 * asks first (the fee and the timer start together); a known balance below the fee shows the lock and opens Top up.
 */
function SitButton({ paper, again, price, minutes, busy }: { paper: MockPaperId; again: boolean; price: number; minutes: number; busy: boolean }) {
  const w = useStore(wallet);
  const [ask, setAsk] = useState(false);
  const fee = price ? rupees(price) : 'free';
  const label = paper === 'final' ? (again ? 'Sit a new final paper' : 'Sit the final paper') : (again ? 'Sit a new paper' : 'Sit the paper');
  if (price && isLocked(w, `mock_${paper}`)) {
    // Hand-written sticky note on hover / focus (owner 2026-12-09: never the browser's black-and-white tooltip).
    const left = w.balancePaise ?? 0;
    const note = left > 0
      ? `This paper costs ${fee} and you have ${rupees(left)}. Top up a little, then sit your paper!`
      : `This paper costs ${fee}. Top up your credits first, then sit your paper!`;
    return (
      <span className="precheck-lock">
        <button type="button" className="class-locked-btn" aria-describedby={`mock-fee-note-${paper}`}
          onClick={() => openAddMoney({ pricePaise: price, balancePaise: left })}>
          <Lock className="h-4 w-4" aria-hidden /> {label} ({fee}): top up first
        </button>
        <span id={`mock-fee-note-${paper}`} role="note" className="precheck-note">{note}</span>
      </span>
    );
  }
  if (!ask) {
    return (
      <button type="button" className="mock-btn" disabled={busy} onClick={() => setAsk(true)}>
        <FileText className="h-4 w-4" aria-hidden /> {label} ({fee})
      </button>
    );
  }
  const time = minutes >= 120 ? `${minutes / 60}-hour` : `${minutes}-minute`;
  return (
    <div className="mock-confirm-start" role="group" aria-label="Start the paper?">
      <p>{price ? <>Start now? <b>{fee}</b> will be taken from your credits and the {time} timer starts.</> : <>Start now? The {time} timer starts.</>}</p>
      <div className="mock-card-actions">
        <button type="button" className="mock-btn" disabled={busy} onClick={() => { setAsk(false); void startPaper(paper); }}>
          {price ? `Yes, pay ${fee} and start` : 'Yes, start'}
        </button>
        <button type="button" className="mock-btn is-soft" onClick={() => setAsk(false)}>Not now</button>
      </div>
    </div>
  );
}

function Step({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={clsx('mock-stepchip', ok && 'is-ok')}>
      <span aria-hidden>{ok ? '✓' : '○'}</span> {label}
      <span className="sr-only">{ok ? ' done' : ' not done yet'}</span>
    </span>
  );
}

/** The final: a wide gold box; the three subject papers are its steps. */
function FinalCard({ status, subjects }: { status?: PaperStatus; subjects: PaperStatus[] }) {
  const s = useStore(mockExams);
  const info = PAPER_INFO.final;
  const done = s.attempts.filter((a) => a.paper === 'final' && a.status === 'done');
  const first = [...done].reverse().find((a) => a.counted) ?? done[done.length - 1];
  const ready = !!status?.unlocked && !!status?.bank_ready;
  return (
    <article className={clsx('mock-card is-final', !status?.unlocked && 'is-locked')} aria-label="Full paper">
      <div className="mock-final-head">
        <span className="mock-card-avatar is-cap"><GraduationCap className="h-7 w-7" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="mock-card-title">The Final: {info.title}</p>
          <p className="mock-card-pills"><span>{info.section}</span><span>{info.marks} marks</span><span>3 hours</span></p>
        </div>
        {first && <span className="mock-ring">{fmt(first.score)}<small>/{fmt(first.max_score)}</small></span>}
      </div>
      <ol className="mock-final-steps">
        {(['biology', 'chemistry', 'physics'] as const).map((p) => {
          const st = subjects.find((x) => x.paper === p);
          return (
            <li key={p} className={clsx(st?.finished && 'is-ok')}>
              <span aria-hidden>{st?.finished ? '✓' : <Lock className="inline h-3.5 w-3.5" />}</span> {PAPER_INFO[p].title} paper
              <span className="sr-only">{st?.finished ? ' written' : ' not written yet'}</span>
            </li>
          );
        })}
        <li className={clsx('is-goal', ready && 'is-ok')}>🎓 Final</li>
      </ol>
      <div className="mock-card-actions">
        {ready ? <SitButton paper="final" again={done.length > 0} price={status?.price_paise ?? 0} minutes={info.minutes} busy={s.phase === 'starting'} /> : <p className="mock-card-hint">Write all three subject papers first. The final is the full board paper: 39 questions, 80 marks.</p>}
        {first && <button type="button" className="mock-btn is-soft" onClick={() => void openMockReview(first.id)}>See the result</button>}
      </div>
    </article>
  );
}

// =====================================================================================================================
// The whole-screen paper
// =====================================================================================================================
export function MockExamScreen({ studentName, studentId }: { studentName: string; studentId: string }) {
  const s = useStore(mockExams);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || s.phase === 'idle') return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Mock board exam" className="mock-screen">
      <div className="mx-auto w-full max-w-4xl">
        {s.phase === 'starting' && <Sheet><p className="py-16 text-center font-hand text-xl">The invigilator is handing out your paper...</p></Sheet>}
        {(s.phase === 'writing' || s.phase === 'handing') && s.paper && <PaperView name={studentName} roll={rollNo(studentId, s.rollNo)} />}
        {s.phase === 'marking' && <Marking />}
        {s.phase === 'review' && s.review && <Result r={s.review} name={studentName} roll={rollNo(studentId, s.rollNo)} />}
      </div>
    </div>,
    document.body,
  );
}

function Sheet({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('mock-sheet', className)}>{children}</div>;
}

function PaperHeader({ paper, name, roll, date, minutes, marks, fee }: {
  paper: MockPaperId; name: string; roll: string; date?: string; minutes: number; marks: number; fee: number | null;
}) {
  const info = PAPER_INFO[paper];
  return (
    <header className="mock-header">
      <div className="mock-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width={44} height={44} className="mock-logo" />
        <div>
          <p className="mock-brand-name">VigyanVerse AI</p>
          <p className="mock-brand-line">Online Class · Mock Board Examination 2026-27</p>
        </div>
        <span className="mock-code">Code No. 086</span>
      </div>
      <h1 className="mock-title">SCIENCE · CLASS X</h1>
      <p className="mock-subtitle">{paper === 'final' ? 'Full Paper: Section A Biology, Section B Chemistry, Section C Physics' : `${info.section}: ${info.title}`}</p>
      <dl className="mock-facts">
        <div><dt>Candidate</dt><dd>{name}</dd></div>
        <div><dt>Roll No.</dt><dd className="font-mono">{roll}</dd></div>
        <div><dt>Date</dt><dd>{dateLine(date)}</dd></div>
        <div><dt>Time allowed</dt><dd>{minutes >= 120 ? `${minutes / 60} hours` : `${minutes} minutes`}</dd></div>
        <div><dt>Maximum marks</dt><dd>{marks}</dd></div>
        <div><dt>Exam fee</dt><dd>{feeLine(fee)}</dd></div>
      </dl>
    </header>
  );
}

function Countdown({ endsAt, onEnd }: { endsAt: number; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const left = Math.max(0, Math.round((endsAt - now) / 1000));
  useEffect(() => { if (left === 0) onEnd(); }, [left, onEnd]);
  const hh = Math.floor(left / 3600), mm = Math.floor((left % 3600) / 60), ss = String(left % 60).padStart(2, '0');
  const stage = left > 600 ? 'is-calm' : left > 180 ? 'is-soon' : 'is-last';
  return (
    <span className={clsx('test-timer', stage)} aria-label={`${hh} hours ${mm} minutes ${ss} seconds left`}>
      <span aria-hidden className="test-timer-dot" />{hh ? `${hh}:${String(mm).padStart(2, '0')}` : mm}:{ss}
    </span>
  );
}

function PaperView({ name, roll }: { name: string; roll: string }) {
  const s = useStore(mockExams);
  const p = s.paper!;
  const [confirm, setConfirm] = useState(false);
  const endsAt = new Date(p.started_at).getTime() + p.limit_seconds * 1000;
  const info = PAPER_INFO[p.paper];
  const bySubject = useMemo(() => {
    const groups: { subject: string; qs: PaperQuestion[] }[] = [];
    for (const q of p.questions) {
      const g = groups.find((x) => x.subject === q.subject);
      if (g) g.qs.push(q); else groups.push({ subject: q.subject, qs: [q] });
    }
    return groups;
  }, [p.questions]);
  // Answer spaces: one per question, three for a case question (parts A, B, C). The bar counts QUESTIONS (owner
  // 2026-12-09: "0/18 answered but 16 questions"): a case question counts once all its parts are answered.
  const unitsOf = (q: PaperQuestion) => (q.kind === 'case' ? (q.parts ?? []).map((pt) => answerKey(q.item_id, pt.label)) : [answerKey(q.item_id)]);
  const filled = (k: string) => { const a = s.answers[k]; return a?.selectedIndex !== undefined || !!a?.answerText?.trim(); };
  const answered = p.questions.filter((q) => unitsOf(q).every(filled)).length;
  const blanks = p.questions.flatMap(unitsOf).filter((k) => !filled(k)).length;
  const submit = () => { if (blanks && !confirm) { setConfirm(true); return; } void handIn(); };
  const marksTotal = p.questions.reduce((n, q) => n + q.marks, 0);

  return (
    <>
      <div className="mock-bar">
        <span className="mock-bar-title">{info.title} · {answered} of {p.questions.length} questions answered</span>
        <Countdown endsAt={endsAt} onEnd={() => void handIn()} />
        <button type="button" className="mock-btn" disabled={s.phase === 'handing'} onClick={submit}>
          {s.phase === 'handing' ? 'Handing in...' : confirm && blanks ? 'Yes, hand in' : 'Hand in'}
        </button>
      </div>
      {confirm && blanks > 0 && s.phase !== 'handing' && (
        <p className="mock-confirm">You left {blanks} answer{blanks > 1 ? 's' : ''} blank (a case question has 3 parts). Hand in anyway? (Press &quot;Yes, hand in&quot;.)</p>
      )}
      {s.note && <p className="mock-confirm">{s.note}</p>}
      <Sheet>
        <PaperHeader paper={p.paper} name={name} roll={roll} date={p.started_at} minutes={Math.round(p.limit_seconds / 60)} marks={marksTotal} fee={p.fee_paise} />
        <section className="mock-instructions">
          <p className="mock-h">General Instructions:</p>
          <ol>
            <li>This question paper consists of {p.questions.length} questions{bySubject.length > 1 ? ` in ${bySubject.length} sections: Section A is Biology, Section B is Chemistry and Section C is Physics` : ''}.</li>
            <li>All questions are compulsory.</li>
            <li>Multiple choice and Assertion-Reason questions carry 1 mark: choose ONE option.</li>
            <li>Write the answers to 2, 3 and 5-mark questions in the answer box under each question, in your own words.</li>
            <li>Case-based questions have parts A, B and C (1 + 1 + 2 marks): read the source first.</li>
            <li>This is a closed-book paper: your teachers, the AI Tutor and the Library wait outside until you hand in.</li>
          </ol>
        </section>
        {bySubject.map((g) => (
          <section key={g.subject} className="mock-section">
            <p className="mock-section-title">{bySubject.length > 1 || p.paper !== 'final' ? `${sectionOf(g.subject)}: ${title(g.subject)}` : ''}</p>
            {g.qs.map((q, i) => (
              <QuestionBlock key={q.item_id} q={q} showArBanner={q.kind === 'ar' && g.qs[i - 1]?.kind !== 'ar'} />
            ))}
          </section>
        ))}
        <p className="mock-end">*** End of the question paper ***</p>
        {/* The same warning right above the bottom button (owner 2026-12-09: it was only at the top, so a student who
            pressed the bottom "Hand in" had to scroll up to see it). */}
        {confirm && blanks > 0 && s.phase !== 'handing' && (
          <p className="mock-confirm" role="alert">You left {blanks} answer{blanks > 1 ? 's' : ''} blank (a case question has 3 parts). Hand in anyway? Press &quot;Yes, hand in&quot; below, or go back and answer them.</p>
        )}
        {s.note && <p className="mock-confirm" role="alert">{s.note}</p>}
        <div className="flex justify-center pb-2">
          <button type="button" className="mock-btn" disabled={s.phase === 'handing'} onClick={submit}>
            {s.phase === 'handing' ? 'Handing in...' : confirm && blanks ? 'Yes, hand in' : 'Hand in my paper'}
          </button>
        </div>
      </Sheet>
    </>
  );
}

const sectionOf = (subject: string) => ({ biology: 'Section A', chemistry: 'Section B', physics: 'Section C' } as Record<string, string>)[subject] ?? 'Section';
const title = (subject: string) => subject.charAt(0).toUpperCase() + subject.slice(1);
const AR_BANNER = [
  'Both A and R are true, and R is the correct explanation of A.',
  'Both A and R are true, but R is not the correct explanation of A.',
  'A is true, but R is false.',
  'A is false, but R is true.',
];

function QuestionBlock({ q, showArBanner }: { q: PaperQuestion; showArBanner: boolean }) {
  const t = textFor(q.subject);
  const s = useStore(mockExams);
  const disabled = s.phase !== 'writing';
  return (
    <div className="mock-q">
      {showArBanner && (
        <p className="mock-ar-note">The following question(s) consist of two statements: Assertion (A) and Reason (R). Answer by selecting the appropriate option.</p>
      )}
      <div className="mock-q-row">
        <span className="mock-q-no">{q.n}.</span>
        <div className="min-w-0 flex-1">
          {q.kind === 'case' ? <div className="mock-source"><p className="mock-source-label">Read the source and answer the questions that follow.</p><p>{t(q.stem)}</p></div>
            : <p className="mock-q-stem">{q.kind === 'ar' ? arStem(t(q.stem)) : t(q.stem)}</p>}
          {(q.kind === 'mcq' || q.kind === 'ar') && q.options && (
            <div className="mock-options" role="radiogroup" aria-label={`Question ${q.n}`}>
              {q.options.map((o, i) => {
                const on = s.answers[answerKey(q.item_id)]?.selectedIndex === i;
                return (
                  <button key={i} type="button" role="radio" aria-checked={on} disabled={disabled}
                    className={clsx('mock-option', on && 'is-on')} onClick={() => setAnswer(q.item_id, '', { selectedIndex: i })}>
                    <span className="mock-bubble">{'ABCD'[i]}</span><span>{t(o)}</span>
                  </button>
                );
              })}
            </div>
          )}
          {(q.kind === 'short2' || q.kind === 'short3' || q.kind === 'long5') && (
            <AnswerBox itemId={q.item_id} part="" rows={q.kind === 'long5' ? 9 : q.kind === 'short3' ? 6 : 4} hint={WORDS[q.kind]} disabled={disabled} />
          )}
          {q.kind === 'case' && (q.parts ?? []).map((pt) => (
            <div key={pt.label} className="mock-part">
              <p className="mock-q-stem"><b>{pt.label}.</b> {t(pt.question)} <span className="mock-part-marks">({pt.marks})</span></p>
              <AnswerBox itemId={q.item_id} part={pt.label} rows={pt.marks > 1 ? 4 : 2} disabled={disabled} />
            </div>
          ))}
        </div>
        <span className="mock-q-marks">{q.marks}</span>
      </div>
    </div>
  );
}

/** "Assertion (A): ... Reason (R): ..." on two lines, like the board paper. */
function arStem(stem: string): ReactNode {
  const m = /^([\s\S]*?)(Reason\s*\(R\)\s*:[\s\S]*)$/i.exec(stem);
  return m ? <>{m[1].trim()}<br />{m[2].trim()}</> : stem;
}

function AnswerBox({ itemId, part, rows, hint, disabled }: { itemId: string; part: string; rows: number; hint?: string; disabled: boolean }) {
  const s = useStore(mockExams);
  const value = s.answers[answerKey(itemId, part)]?.answerText ?? '';
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  return (
    <div className="mock-answer">
      <textarea rows={rows} value={value} disabled={disabled} maxLength={3000} spellCheck
        aria-label={`Answer${part ? ` part ${part}` : ''}`} placeholder="Write your answer here..."
        onChange={(e) => setAnswer(itemId, part, { answerText: e.target.value })} />
      <p className="mock-answer-foot">{hint ? `Write ${hint}. ` : ''}{words} word{words === 1 ? '' : 's'}</p>
    </div>
  );
}

// =====================================================================================================================
// Marking
// =====================================================================================================================
function Marking() {
  const s = useStore(mockExams);
  return (
    <Sheet className="mock-marking">
      <div className="mock-stamp" aria-hidden>EXAMINER</div>
      <p className="font-display text-2xl">Your paper has been handed in.</p>
      <p className="font-hand text-xl">The examiner is marking your written answers against the CBSE marking scheme...</p>
      <p className="text-sm opacity-70">{s.pending ? `${s.pending} answer${s.pending > 1 ? 's' : ''} left to mark.` : 'Starting...'} Multiple-choice answers are already marked.</p>
      <div className="mock-pen" aria-hidden />
    </Sheet>
  );
}

// =====================================================================================================================
// Statement of marks + suggestions + answer key
// =====================================================================================================================
function Result({ r, name, roll }: { r: Review; name: string; roll: string }) {
  const pct = r.max_score ? Math.round((100 * Number(r.score)) / Number(r.max_score)) : 0;
  const minutes = Math.round(r.limit_seconds / 60);
  const router = useRouter();
  // The statement opens in the Exam Hall: go to the Online Class with that chapter's map open.
  const goRevise = (chapterId: string) => { closeMockScreen(); openChapterMapSoon(chapterId); router.push('/class'); };
  return (
    <>
      <div className="mock-bar">
        <span className="mock-bar-title">Statement of Marks · {PAPER_INFO[r.paper].title}</span>
        <button type="button" className="mock-btn is-soft" onClick={printStatement}><Printer className="h-4 w-4" aria-hidden /> Save as PDF</button>
        <button type="button" className="mock-btn" onClick={closeMockScreen}>Back to class</button>
      </div>
      <Sheet className="mock-print">
        <PaperHeader paper={r.paper} name={name} roll={roll} date={r.submitted_at} minutes={minutes} marks={Number(r.max_score)} fee={r.fee_paise} />
        <section className="mock-marks-card">
          <div className="mock-total">
            <span className="mock-total-ring">{fmt(r.score)}<small>/{fmt(r.max_score)}</small></span>
            <div>
              <p className="mock-h">Marks obtained: {fmt(r.score)} out of {fmt(r.max_score)} ({pct}%)</p>
              <p className="text-sm opacity-75">{r.counted ? 'Your first attempt: this is your result for this paper.' : 'Practice attempt (your first attempt stays your result).'}
                {r.overtime ? ' Handed in after the time was up.' : ''}</p>
              <p className="text-xs opacity-60">A mock paper shows how ready you are today. It is not a prediction of your board marks.</p>
            </div>
          </div>
          <div className="mock-tables">
            <table className="mock-table">
              <caption>By type of question</caption>
              <thead><tr><th>Type</th><th>Marks</th></tr></thead>
              <tbody>{r.summary?.byKind?.map((k) => <tr key={k.kind}><td>{KIND_NAME[k.kind]}</td><td>{fmt(k.got)} / {k.max}</td></tr>)}</tbody>
            </table>
            <table className="mock-table">
              <caption>By chapter</caption>
              <thead><tr><th>Chapter</th><th>Marks</th></tr></thead>
              <tbody>{r.summary?.byChapter?.map((c) => <tr key={c.chapterId}><td>Ch {c.number}. {c.title}</td><td>{fmt(c.got)} / {c.max}</td></tr>)}</tbody>
            </table>
          </div>
          {!!r.summary?.unchecked && <p className="text-sm text-[#9b3a2a]">{r.summary.unchecked} answer(s) could not be checked by the examiner and were given 0.</p>}
        </section>

        <section className="mock-suggest">
          <p className="mock-h">Suggestions for revision</p>
          {r.summary?.weak?.length ? (
            <ul>
              {r.summary.weak.map((w) => (
                <li key={w.chapterId}>
                  <b>Ch {w.number}. {w.title}</b>: {w.pct}% of the marks.
                  {w.sections.length ? <> Revise sections {w.sections.join(', ')} (the points you missed are marked below).</> : ' Read the answer key below.'}{' '}
                  <button type="button" className="mock-link no-print" onClick={() => goRevise(w.chapterId)}>Revise it in the Online Class</button>
                </li>
              ))}
            </ul>
          ) : <p>Well done: no chapter is below 60%. Read the answer key for the points you missed, then try a new paper.</p>}
          <p className="text-sm opacity-75">Tip: in the board exam, write each point clearly; the examiner gives one mark for each point of the scheme.</p>
        </section>

        <section>
          <p className="mock-h">Answer key and examiner&apos;s comments</p>
          {r.questions.map((q) => <ReviewBlock key={q.item_id} q={q} />)}
        </section>
        <p className="mock-end">*** End of the statement ***</p>
      </Sheet>
    </>
  );
}

/**
 * "Save as PDF" (owner test 2026-12-09: page 1 came out blank and every page had the browser's date / URL lines):
 * the statement alone in a clean print window, with the page's own styles and fonts, zero page margin (Chrome then
 * prints no header / footer) and 12 mm padding instead. Pop-ups blocked: print in place (body.mock-printing rules).
 */
function printStatement() {
  const node = document.querySelector('.mock-print');
  const w = node ? window.open('', '_blank') : null;
  if (!node || !w) {
    document.body.classList.add('mock-printing');
    const done = () => { document.body.classList.remove('mock-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    return;
  }
  const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')].map((el) => el.outerHTML).join('\n');
  w.document.open();
  w.document.write(`<!doctype html><html class="${document.documentElement.className}"><head><meta charset="utf-8">
<title>Statement of Marks - VigyanVerse AI</title><base href="${location.origin}/">${styles}
<style>@page { size: A4; margin: 0; } html, body { background: #fffdf6 !important; margin: 0; }
body { padding: 12mm; } .mock-sheet { box-shadow: none !important; margin: 0 !important; padding: 0 !important; }
.no-print { display: none !important; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }</style>
</head><body class="${document.body.className}">${node.outerHTML}</body></html>`);
  w.document.close();
  const go = () => { w.focus(); w.print(); };
  if (w.document.readyState === 'complete') setTimeout(go, 400); else w.addEventListener('load', () => setTimeout(go, 400));
}

/**
 * Chemical formulae as the NCERT book prints them (owner 2026-12-09: "h2c4, but 2 and 4 must be low"): the number after
 * an element symbol or a closing bracket is written low (C4H8 -> C₄H₈, Ca(OH)2 -> Ca(OH)₂), a charge is written high
 * (Ca2+ -> Ca²⁺, OH- -> OH⁻). Only real element symbols, so "Ch 4", roll numbers or R1 / R2 are never touched; only
 * Chemistry questions use it (Physics keeps V2 / R1 as they are). Display only: the student types normally.
 */
const ELEMENTS = "H|He|Li|Be|B|C|N|O|F|Ne|Na|Mg|Al|Si|P|S|Cl|Ar|K|Ca|Mn|Fe|Co|Ni|Cu|Zn|Br|Ag|Sn|I|Ba|Pt|Au|Hg|Pb|Cr";
const SUB = "₀₁₂₃₄₅₆₇₈₉", SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const toSub = (d: string) => [...d].map((x) => SUB[Number(x)]).join("");
const toSup = (d: string) => [...d].map((x) => SUP[Number(x)]).join("");
// Charges first (Ca2+ -> Ca²⁺, Na+ -> Na⁺, OH- -> OH⁻, NH4+ -> NH₄⁺), then the counts (C4H8 -> C₄H₈); a charge is only read
// when a space / punctuation / the end follows, so "C-C bond" or "H-bond" stay as they are.
// String.raw: a plain template string eats the backslashes (`d` would become "d").
const CHARGE = new RegExp(String.raw`(?<![A-Za-z])(OH|NH4|${ELEMENTS})(\d?)([+-])(?=[\s,.;:)]|$)`, "g");
const COUNT = new RegExp(String.raw`(?<![a-wyz])(${ELEMENTS}|\))(\d{1,2})(?!\d)`, "g");
export function chemText(text: string): string {
  let out = text.replace(CHARGE, (_m, el: string, n: string, sign: string) => el + toSup(n) + (sign === "+" ? "⁺" : "⁻"));
  for (let i = 0; i < 3; i++) out = out.replace(COUNT, (_m, el: string, n: string) => el + toSub(n));
  return out;
}
const plain = (s: string) => s;
const textFor = (subject: string) => (subject === "chemistry" ? chemText : plain);

/**
 * One short NCERT line per question (owner test 2026-12-09: "section 5.2 Nutrition > 5.2.1 Autotrophic Nutrition, p. 81;
 * section 5.2 Nutrition > 5.2.1 Autotrophic Nutrition, p. 82; ..."): the last part of each section path, once, with
 * its pages merged ("5.2.1 Autotrophic Nutrition, pp. 81-83").
 */
function citeLine(cites: ReviewQuestion['citations']): string {
  const bySection = new Map<string, number[]>();
  for (const c of cites) {
    const name = (c.section ?? '').split('>').pop()!.trim();
    const pages = bySection.get(name) ?? [];
    for (let p = c.pageStart; p <= (c.pageEnd ?? c.pageStart); p++) pages.push(p);
    bySection.set(name, pages);
  }
  return [...bySection].map(([name, list]) => {
    const lo = Math.min(...list), hi = Math.max(...list);
    const pages = lo === hi ? `p. ${lo}` : `pp. ${lo}-${hi}`;
    return name ? `${name}, ${pages}` : pages;
  }).join('; ');
}

const pageOf = (p: { page_start: number; page_end: number }) => `p. ${p.page_start}${p.page_end !== p.page_start ? `-${p.page_end}` : ''}`;
const secOf = (ref?: string) => (ref ? ref.split(':')[0] : '');

function ReviewBlock({ q }: { q: ReviewQuestion }) {
  const t = textFor(q.subject);
  const got = q.answers.reduce((n, a) => n + Number(a.marks_awarded ?? 0), 0);
  return (
    <div className="mock-q mock-review">
      <div className="mock-q-row">
        <span className="mock-q-no">{q.n}.</span>
        <div className="min-w-0 flex-1 space-y-2">
          {q.kind === 'case' ? <div className="mock-source"><p>{t(q.stem)}</p></div> : <p className="mock-q-stem">{q.kind === 'ar' ? arStem(t(q.stem)) : t(q.stem)}</p>}
          {(q.kind === 'mcq' || q.kind === 'ar') && q.options && (() => {
            const sel = q.answers[0]?.selected_index ?? null;
            return (
              <>
                <div className="mock-options">
                  {q.options.map((o, i) => (
                    <div key={i} className={clsx('mock-option is-static', i === q.answer_index && 'is-right', sel === i && i !== q.answer_index && 'is-wrong')}>
                      <span className="mock-bubble">{'ABCD'[i]}</span><span>{t(o)}</span>
                      {i === q.answer_index && <CheckCircle2 className="ml-auto h-4 w-4 shrink-0" aria-label="right answer" />}
                    </div>
                  ))}
                </div>
                <p className="text-sm">{sel === null ? 'You left this blank.' : sel === q.answer_index ? 'Your answer is right.' : `You chose ${'ABCD'[sel]}.`} {t(q.explanation ?? '')}</p>
              </>
            );
          })()}
          {(q.kind === 'short2' || q.kind === 'short3' || q.kind === 'long5') && (
            <WrittenReview t={t} answer={q.answers[0]} points={q.points ?? []} model={q.explanation} />
          )}
          {q.kind === 'case' && (q.parts ?? []).map((pt) => (
            <div key={pt.label} className="mock-part">
              <p className="mock-q-stem"><b>{pt.label}.</b> {t(pt.question)} <span className="mock-part-marks">({pt.marks})</span></p>
              <WrittenReview t={t} answer={q.answers.find((a) => a.part === pt.label)} points={pt.points ?? []} model={pt.answer ?? null} />
            </div>
          ))}
          {!!q.citations?.length && <p className="text-xs opacity-70">NCERT: Ch {q.chapter_number}, {citeLine(q.citations)}</p>}
        </div>
        <span className={clsx('mock-q-marks is-red')}>{fmt(got)}/{q.marks}</span>
      </div>
    </div>
  );
}

function WrittenReview({ t, answer, points, model }: { t: (s: string) => string; answer?: ReviewQuestion['answers'][number]; points: { id: string; point: string; page_start: number; page_end: number; ref?: string; numeric?: { answer: string } }[]; model: string | null }) {
  return (
    <div className="space-y-1.5">
      <div className="mock-your-answer">
        <p className="mock-label">Your answer</p>
        <p className={clsx(!answer?.answer_text && 'italic opacity-60')}>{answer?.answer_text ? t(answer.answer_text) : 'Left blank'}</p>
        {answer?.status === 'failed' && <p className="text-xs text-[#9b3a2a]">The examiner could not check this answer (0 given).</p>}
        {answer?.nice && answer.answer_text && <p className="mock-examiner">{answer.nice}</p>}
      </div>
      <p className="mock-label">Marking scheme (1 mark each)</p>
      <ul className="mock-scheme">
        {points.map((p, i) => {
          const st = answer?.point_marks?.find((m) => m.id === `p${i + 1}`)?.status ?? 'missing';
          return (
            <li key={p.id + i} className={clsx(st === 'explained' ? 'is-got' : 'is-missed')}>
              <span aria-hidden>{st === 'explained' ? '✓' : st === 'wrong' ? '✗' : '–'}</span>
              <span>{t(p.point)} <span className="opacity-60">{p.numeric ? '(checked by the calculator: the number and its unit)' : <>(NCERT {secOf(p.ref) ? `${secOf(p.ref)}, ` : ''}{pageOf(p)})</>}</span>{st === 'wrong' ? ' · your answer had this wrong' : st === 'missing' ? (p.numeric ? ' · not found in your answer' : ' · missing in your answer') : ''}</span>
            </li>
          );
        })}
      </ul>
      {model && <p className="text-sm"><span className="mock-label">Model answer: </span>{t(model)}</p>}
    </div>
  );
}
