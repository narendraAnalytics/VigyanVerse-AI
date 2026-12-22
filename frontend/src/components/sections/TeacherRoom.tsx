'use client';

// The teacher's pages (owner 2026-12-17), same book as the students' site, own navbar: Staff room (classes + codes),
// Students (one student's papers + chapter checks), Papers (newest first; read a paper, change a mark), Weak chapters.
// Data: lib/teacher-store.ts. The backend checks every step (own class, student a member NOW); the page only shows.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clsx } from 'clsx';
import { Check, CheckCheck, ChevronLeft, ChevronRight, Copy, Loader2, Minus, PenLine, Plus, RefreshCw, Send, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useStore } from '@/lib/store';
import { usePageLayout, usePreview } from '@/components/book/page-context';
import { PAPER_INFO, type MockPaperId } from '@/lib/mock-exam-store';
import {
  changeMark, checkedTotal, createClass, goToAnswer, markPaperDone, loadClasses, loadOverview, loadPapers, newCode, openFocus, openPaper, openStudent,
  schoolYear, selectClass, setSubjectView, teacher, waitingCount, type PaperAnswer, type PaperRow, type StudentChapter, type StudentPaper,
} from '@/lib/teacher-store';
import { useChapters } from '@/lib/chapters';
import { chemText } from '@/lib/chem-text';
import { Card, ErrorText, Field } from './Account';
import { TeacherGate, TeacherLeft, useTeacherStatus } from './Teacher';

const MAX_STUDENTS = 60;

// ---------------------------------------------------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------------------------------------------------
const num = (n: number | null | undefined) => {
  const v = Number(n ?? 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
};
const paperTitle = (p: { paper: string; chapter?: string | null }) =>
  p.paper === 'chapter' && p.chapter ? `Written test: ${p.chapter}` : PAPER_INFO[p.paper as MockPaperId]?.title ?? p.paper;
const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not handed in';
const STATUS: Record<string, string> = { marking: 'Being marked', reading: 'Being read', failed: 'Could not be marked' };

/** Loads the classes once for any teacher page. */
function useClasses() {
  const [status] = useTeacherStatus();
  const preview = usePreview();
  const t = useStore(teacher);
  useEffect(() => {
    if (!preview && status === 'ready' && t.classes === null && !t.classesError) void loadClasses();
  }, [preview, status, t.classes, t.classesError]);
  return t;
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-tight outline-none">{children}</h1>
      <div aria-hidden className="deco-rule mt-3" />
    </>
  );
}

function Loading({ what }: { what: string }) {
  return <p className="mt-6 flex items-center gap-2 text-ink-faint"><Loader2 aria-hidden className="h-4 w-4 animate-spin" /> {what}</p>;
}

/** Class tabs when there is more than one class; nothing when there is one. */
function ClassPicker() {
  const t = useStore(teacher);
  if (!t.classes || t.classes.length < 2) return null;
  return (
    <div role="tablist" aria-label="Your classes" className="mt-4 flex flex-wrap gap-2">
      {t.classes.map((c) => (
        <button key={c.id} type="button" role="tab" aria-selected={c.id === t.classId} onClick={() => selectClass(c.id)}
          className={clsx('rounded-full border px-3 py-1 text-sm transition-colors',
            c.id === t.classId ? 'border-emerald bg-emerald text-paper' : 'border-ink/25 text-ink-soft hover:bg-gold/15')}>
          {c.name}
        </button>
      ))}
    </div>
  );
}

/** No class yet: point to the Staff room. */
function NoClass() {
  return (
    <div className="mt-6 text-ink-soft">
      <p>You have no class yet.</p>
      <Link href="/teacher" className="ink-button mt-4">Make a class in the Staff room</Link>
    </div>
  );
}

/** "Roll 104" after a name (two students can share a first name). */
function Roll({ id }: { id: string | null | undefined }) {
  const r = useStore(teacher).overview?.students.find((x) => x.id === id)?.roll_no;
  return r ? <span className="ml-1.5 text-xs font-normal opacity-70">Roll {r}</span> : null;
}

function ScoreBar({ pct }: { pct: number }) {
  const color = pct < 40 ? '#a23b2a' : pct < 60 ? 'var(--gold-deep)' : 'var(--emerald)';
  return (
    <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
      <span className="block h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, pct))}%`, background: color }} />
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Staff room
// ---------------------------------------------------------------------------------------------------------------------
export function StaffRoomLeft() {
  const [status] = useTeacherStatus();
  const { profile } = useAuth();
  if (status !== 'ready') return <TeacherLeft />;
  return (
    <div>
      <p className="text-sm text-ink-faint">Staff room</p>
      <h2 className="mt-2 font-display text-4xl leading-tight">Welcome, {profile?.display_name ?? 'teacher'}</h2>
      <h3 className="mt-7 font-display text-2xl">How your class works</h3>
      <ol className="mt-3 space-y-3 text-ink-soft">
        {[
          'Every VigyanVerse student is in your class by themselves. No codes to hand out.',
          'When the AI examiner has marked a student\'s Exam Hall paper, it comes to Papers, under "To check".',
          'Open it, read the answers, change any mark the AI got wrong, then press Done checking.',
          'The student sees "Checked by your teacher": marks up, marks confirmed or marks changed.',
        ].map((line, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-gold-deep font-display text-sm text-gold-deep">{i + 1}</span>
            <span>{line}</span>
          </li>
        ))}
      </ol>
      <h3 className="mt-7 font-display text-2xl">Good to know</h3>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[0.95rem] text-ink-soft">
        <li>A student can switch sharing off on their bookplate page: their results leave your pages at once.</li>
        <li>A paper not checked within 7 days shows &ldquo;Marked by AI&rdquo; to the student. You can still check it later.</li>
        <li>The AI&rsquo;s mark is always kept; every mark you change is saved with the time.</li>
        <li>You see only exam results, never a student&rsquo;s chats, email or payments.</li>
      </ul>
    </div>
  );
}

export function StaffRoomRight() {
  return <TeacherGate title="Staff room"><Classes /></TeacherGate>;
}

function Classes() {
  const t = useClasses();
  const [making, setMaking] = useState(false);
  return (
    <div className="mx-auto max-w-md pl-10">
      <Heading>Your classes</Heading>
      {t.classesError && <ErrorText>{t.classesError}</ErrorText>}
      {t.classes === null && !t.classesError && <Loading what="Opening your classes…" />}
      {t.classes?.length === 0 && !making && (
        <p className="mt-6 text-ink-soft">No class yet. Make your first one: it takes a few seconds.</p>
      )}
      <div className="mt-6 space-y-5">
        {t.classes?.map((c) => <ClassCard key={c.id} id={c.id} />)}
      </div>
      {t.classes?.some((c) => c.is_house) ? null : making
        ? <NewClassForm onDone={() => setMaking(false)} />
        : (
          <button type="button" className={clsx('mt-6', t.classes?.length ? 'ghost-button' : 'ink-button')} onClick={() => setMaking(true)}>
            <Plus aria-hidden className="h-4 w-4" /> New class
          </button>
        )}
    </div>
  );
}

function ClassCard({ id }: { id: string }) {
  const t = useStore(teacher);
  const c = t.classes?.find((x) => x.id === id);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!c) return null;
  if (c.is_house) return <HouseCard id={id} />;
  const full = c.students >= MAX_STUDENTS;

  const copy = async () => {
    if (!c.code) return;
    try { await navigator.clipboard.writeText(c.code); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* blocked */ }
  };
  const remake = async () => {
    setBusy(true); setError(null);
    try { await newCode(c.id); setAsking(false); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <article className="rounded-xl border border-ink/15 bg-[#fbf6ea]/80 p-5 shadow-[0_1px_0_rgba(34,30,23,0.06)]">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-2xl leading-tight">{c.name}</h3>
        <span className="shrink-0 text-sm text-ink-faint">{c.year}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-ink-soft">Join code</span>
        <span className="rounded-md border-2 border-dashed border-gold-deep/70 bg-paper px-3 py-1 font-display text-2xl tracking-[0.18em] text-emerald-deep">
          {c.code}
        </span>
        <button type="button" onClick={copy} className="ghost-button !px-3 !py-1 text-sm" aria-label={`Copy the code ${c.code}`}>
          {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="mt-4">
        <p className="flex items-center justify-between text-sm text-ink-soft">
          <span className="flex items-center gap-1.5"><Users aria-hidden className="h-4 w-4" /> {c.students} of {MAX_STUDENTS} students</span>
          {full && <span className="font-semibold text-[#a23b2a]">Class is full</span>}
        </p>
        <span className="mt-1.5 block"><ScoreBar pct={(100 * c.students) / MAX_STUDENTS} /></span>
      </div>
      {asking ? (
        <div className="pencil-note mt-4 px-4 py-3 text-[0.98rem]">
          <p>The old code stops working. Students already in the class stay.</p>
          <div className="mt-2 flex flex-wrap gap-2 font-sans text-sm">
            <button type="button" className="ink-button !py-1.5" disabled={busy} onClick={remake}>
              {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Make a new code
            </button>
            <button type="button" className="ghost-button !py-1.5" onClick={() => setAsking(false)}>Keep this code</button>
          </div>
        </div>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link href="/teacher/students" onClick={() => selectClass(c.id)} className="ink-button !py-1.5">Students</Link>
        <Link href="/teacher/chapters" onClick={() => selectClass(c.id)} className="ghost-button !py-1.5">Weak chapters</Link>
        {!asking && (
          <button type="button" className="ghost-button !py-1.5" onClick={() => setAsking(true)}>
            <RefreshCw aria-hidden className="h-4 w-4" /> New code
          </button>
        )}
      </div>
    </article>
  );
}

function HouseWaiting() {
  const n = waitingCount(useStore(teacher).papers);
  if (!n) return null;
  return (
    <Link href="/teacher/papers" className="mt-3 flex items-center gap-2 rounded-lg bg-[#fff1e6] px-3 py-2 text-sm font-semibold text-[#9a3412] hover:bg-[#ffe6d1]">
      <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#c2410c] px-1.5 text-xs text-white">{n}</span>
      {n === 1 ? 'paper is' : 'papers are'} waiting for you to check
    </Link>
  );
}

/** The VigyanVerse class: every student is in it by themselves (owner 2026-12-17), so no code and no size limit. */
function HouseCard({ id }: { id: string }) {
  const c = useStore(teacher).classes?.find((x) => x.id === id);
  if (!c) return null;
  return (
    <article className="rounded-xl border border-ink/15 bg-[#fbf6ea]/80 p-5 shadow-[0_1px_0_rgba(34,30,23,0.06)]">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-2xl leading-tight">{c.name}</h3>
        <span className="shrink-0 text-sm text-ink-faint">{c.year}</span>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-ink-soft"><Users aria-hidden className="h-4 w-4" /> {c.students} {c.students === 1 ? 'student' : 'students'}</p>
      <p className="mt-1 text-sm text-ink-faint">Every VigyanVerse student joins this class by themselves.</p>
      <HouseWaiting />
      {/* owner 2026-12-18: the three buttons on ONE line (tighter padding; a very narrow phone may still wrap) */}
      <div className="mt-4 flex flex-wrap gap-1.5 text-sm">
        <Link href="/teacher/papers" onClick={() => selectClass(c.id)} className="ink-button !gap-1 !px-3 !py-1.5 whitespace-nowrap">Papers to check</Link>
        <Link href="/teacher/students" onClick={() => selectClass(c.id)} className="ghost-button !gap-1 !px-3 !py-1.5 whitespace-nowrap">Students</Link>
        <Link href="/teacher/chapters" onClick={() => selectClass(c.id)} className="ghost-button !gap-1 !px-3 !py-1.5 whitespace-nowrap">Weak chapters</Link>
      </div>
    </article>
  );
}

function NewClassForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [year, setYear] = useState(schoolYear());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) { setError('Give the class a name, like Class 10 A.'); return; }
    setBusy(true); setError(null);
    try { await createClass(name, year); onDone(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate className="mt-6 rounded-xl border border-dashed border-ink/25 p-5">
      <h3 className="mb-4 font-display text-2xl">New class</h3>
      <Field label="Class name" hint="What your students know it as, like Class 10 A" maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      <Field label="School year" hint="Like 2026-27" maxLength={7} value={year} onChange={(e) => setYear(e.target.value)} />
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <button className="ink-button" disabled={busy}>{busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Make the class</button>
        <button type="button" className="ghost-button" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Students
// ---------------------------------------------------------------------------------------------------------------------
function useOverview() {
  const t = useClasses();
  const preview = usePreview();
  useEffect(() => {
    if (!preview && t.classId && !t.overview && !t.overviewError) void loadOverview();
  }, [preview, t.classId, t.overview, t.overviewError]);
  return t;
}

export function StudentsLeft() {
  const open = !!useStore(teacher).paperId;
  return <TeacherGate title="Students">{open ? <PaperQuestionPage back={{ label: 'Back to the student', go: () => void openPaper(null) }} /> : <StudentList />}</TeacherGate>;
}

function StudentList() {
  const t = useOverview();
  const o = t.overview?.class.id === t.classId ? t.overview : null;
  return (
    <div>
      <Heading>Students</Heading>
      <ClassPicker />
      {t.classes?.length === 0 && <NoClass />}
      {t.overviewError && <ErrorText>{t.overviewError}</ErrorText>}
      {t.classId && !o && !t.overviewError && <Loading what="Opening the class…" />}
      {o && (
        <>
          <p className="mt-4 text-ink-soft">{o.class.name}: {o.students.length} {o.students.length === 1 ? 'student' : 'students'}</p>
          {o.students.length === 0 && (
            <p className="mt-4 text-ink-soft">{t.classes?.find((c) => c.id === o.class.id)?.is_house ? 'No students yet. New students join by themselves.' : <>No students yet. Give them the code <b className="tracking-wider text-emerald-deep">{o.class.code}</b>.</>}</p>
          )}
          <ul className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
            {o.students.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => void openStudent(s.id)} aria-current={t.studentId === s.id ? 'true' : undefined}
                  className={clsx('flex w-full items-start gap-3 px-2 py-3 text-left transition-colors hover:bg-gold/10', t.studentId === s.id && 'bg-gold/15')}>
                  <span className="w-10 shrink-0 pt-0.5 text-sm text-ink-faint">{s.roll_no ?? ''}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{s.name ?? 'A student'}</span>
                    <span className="block text-sm text-ink-soft">
                      {s.papers === 0 ? 'No papers yet'
                        : `${s.papers} ${s.papers === 1 ? 'paper' : 'papers'}${s.latest ? `, last: ${paperTitle(s.latest)} ${num(s.latest.checked_score ?? s.latest.score)} / ${num(s.latest.max)}` : ''}`}
                    </span>
                    {s.weak && <span className="block text-sm text-[#a23b2a]">Needs help: {s.weak}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function StudentsRight() {
  return <TeacherGate title="A student"><StudentPanel /></TeacherGate>;
}

function StudentPanel() {
  const t = useStore(teacher);
  if (t.paperId) return <PaperAnswerPage />;
  if (!t.studentId) return <Empty title="A student" text="Pick a student on the left to see their papers and chapter checks." />;
  if (t.studentError) return <Card title="A student"><ErrorText>{t.studentError}</ErrorText></Card>;
  if (!t.student) return <Card title="A student"><Loading what="Opening their results…" /></Card>;
  const { student, papers, checks } = t.student;
  return (
    <div className="mx-auto max-w-md pl-10">
      <Heading>{student.name ?? 'A student'}</Heading>
      {student.roll_no && <p className="mt-2 text-sm text-ink-faint">Roll no. {student.roll_no}</p>}
      <h2 className="mt-6 font-display text-2xl">Exam Hall papers</h2>
      {papers.length === 0 ? <p className="mt-2 text-ink-soft">No papers yet.</p> : <PaperList rows={papers} />}
      <h2 className="mt-8 font-display text-2xl">Chapter checks</h2>
      {checks.length === 0 ? <p className="mt-2 text-ink-soft">No chapter checks yet.</p> : (
        <table className="mt-3 w-full text-left text-sm">
          <thead className="text-ink-faint">
            <tr><th className="pb-2 font-normal">Chapter</th><th className="pb-2 text-right font-normal">Before class</th><th className="pb-2 text-right font-normal">After class</th></tr>
          </thead>
          <tbody className="divide-y divide-ink/10">
            {checks.map((c) => (
              <tr key={c.number}>
                <td className="py-2 pr-2">{c.number}. {c.chapter}</td>
                <td className="py-2 text-right tabular-nums">{c.before ? `${num(c.before.score)} / ${num(c.before.max)}` : 'Not taken'}</td>
                <td className="py-2 text-right tabular-nums">{c.after ? `${num(c.after.score)} / ${num(c.after.max)}` : 'Not taken'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function PaperList({ rows, showName }: { rows: (StudentPaper | PaperRow)[]; showName?: boolean }) {
  const t = useStore(teacher);
  return (
    <ul className="mt-3 divide-y divide-ink/10 border-y border-ink/10">
      {rows.map((p) => {
        const done = p.status === 'done';
        return (
          <li key={p.id}>
            <button type="button" onClick={() => void openPaper(p.id)} aria-current={t.paperId === p.id ? 'true' : undefined}
              className={clsx('flex w-full items-start justify-between gap-3 px-2 py-3 text-left transition-colors hover:bg-gold/10', t.paperId === p.id && 'bg-gold/15')}>
              <span className="min-w-0">
                {showName && 'studentName' in p && <span className="block font-semibold text-ink">{p.studentName}<Roll id={p.studentId} /></span>}
                <span className={clsx('block', showName ? 'text-sm text-ink-soft' : 'font-semibold text-ink')}>{paperTitle(p)}{p.mode === 'paper' ? ' (on paper)' : ''}</span>
                <span className="block text-sm text-ink-faint">{day(p.at)}</span>
              </span>
              <span className="shrink-0 text-right">
                {done
                  ? <span className="block font-display text-xl tabular-nums">{num(p.checked > 0 ? p.checked_score : p.score)} / {num(p.max)}</span>
                  : <span className="block text-sm text-ink-faint">{STATUS[p.status] ?? p.status}</span>}
                {p.sent_at && !p.done_at && <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#7c3aed] to-[#db2777] px-2 py-0.5 text-xs font-semibold text-white"><Send aria-hidden className="h-3 w-3" /> To check</span>}
                {(p.done_at || (!p.sent_at && p.checked > 0)) && <span className="mt-0.5 inline-block rounded-full bg-emerald/10 px-2 py-0.5 text-xs font-semibold text-emerald-deep">Checked by you</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return <Card title={title}><p className="text-ink-soft">{text}</p></Card>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Papers
// ---------------------------------------------------------------------------------------------------------------------
export function PapersLeft() {
  const open = !!useStore(teacher).paperId;
  return <TeacherGate title="Papers">{open ? <PaperQuestionPage back={{ label: 'Back to all papers', go: () => void openPaper(null) }} /> : <RecentPapers />}</TeacherGate>;
}

function RecentPapers() {
  const t = useOverview(); // the overview gives the roll numbers
  const preview = usePreview();
  // "To check" first (owner 2026-12-17: papers arrive by themselves when the AI marks are ready)
  const [show, setShow] = useState<'sent' | 'checked' | 'all'>('sent');
  useEffect(() => {
    if (!preview && t.classId && !t.papers && !t.papersError) void loadPapers();
  }, [preview, t.classId, t.papers, t.papersError]);
  const rows = (t.papers ?? []).filter((p) => show === 'all'
    || (show === 'sent' ? !!p.sent_at && !p.done_at : !!p.done_at));
  const sentCount = (t.papers ?? []).filter((p) => p.sent_at && !p.done_at).length;
  return (
    <div>
      <Heading>Papers</Heading>
      <ClassPicker />
      {t.classes?.length === 0 && <NoClass />}
      {t.papersError && <ErrorText>{t.papersError}</ErrorText>}
      {t.classId && !t.papers && !t.papersError && <Loading what="Collecting your students' papers…" />}
      {t.papers && (
        <>
          <div role="radiogroup" aria-label="Which papers" className="mt-4 inline-flex rounded-full border border-ink/20 p-0.5 text-sm">
            {([['sent', `To check${sentCount ? ` (${sentCount})` : ''}`], ['checked', 'Checked'], ['all', 'All papers']] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={show === v} onClick={() => setShow(v)}
                className={clsx('rounded-full px-3 py-1 transition-colors', show === v ? 'bg-emerald text-paper' : 'text-ink-soft hover:bg-gold/15')}>
                {label}
              </button>
            ))}
          </div>
          {rows.length === 0
            ? <p className="mt-5 text-ink-soft">{t.papers.length === 0 ? 'No papers yet. They appear here when your students sit an Exam Hall paper.' : show === 'sent' ? 'Nothing to check. A paper arrives here by itself when the AI examiner has marked it.' : 'No paper checked yet.'}</p>
            : <PaperList rows={rows} showName />}
        </>
      )}
    </div>
  );
}

export function PapersRight() {
  return <TeacherGate title="A paper"><PapersPanel /></TeacherGate>;
}

function PapersPanel() {
  const t = useStore(teacher);
  if (!t.paperId) return <Empty title="A paper" text="Pick a paper on the left to read the answers and change a mark." />;
  return <PaperAnswerPage />;
}

// ---------------------------------------------------------------------------------------------------------------------
// One paper, question by question, with "Change mark"
// ---------------------------------------------------------------------------------------------------------------------
/** Turns with the open paper's page (the Online Class / Library page-turn); starts each page at the top. */
function Turn({ children }: { children: React.ReactNode }) {
  const { page, pageDir, paperId } = useStore(teacher);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.closest('.page-scroll')?.scrollTo({ top: 0 }); }, [page]);
  const animate = page !== 0 || pageDir === 'back';
  return <div ref={ref} key={`${paperId}:${page}`} className={animate ? (pageDir === 'back' ? 'page-turn-back' : 'page-turn-fwd') : undefined}>{children}</div>;
}

/** ◀ Page 3 of 18 ▶ : both pages turn together. */
function PaperArrows() {
  const t = useStore(teacher);
  const n = t.paper?.answers.length ?? 0;
  if (n < 2) return null;
  const btn = 'grid h-8 w-8 place-items-center rounded-full text-ink-soft ring-1 ring-ink/15 hover:bg-ink/[0.05] hover:text-ink disabled:opacity-35';
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5 self-center">
      <button type="button" className={btn} disabled={t.page === 0} onClick={() => goToAnswer(t.page - 1)} aria-label="Previous answer">
        <ChevronLeft aria-hidden className="h-4 w-4" />
      </button>
      <span className="min-w-[6.5rem] text-center font-hand text-lg text-ink-soft" aria-live="polite">Page {t.page + 1} of {n}</span>
      <button type="button" className={btn} disabled={t.page >= n - 1} onClick={() => goToAnswer(t.page + 1)} aria-label="Next answer">
        <ChevronRight aria-hidden className="h-4 w-4" />
      </button>
    </span>
  );
}

/** LEFT page of an open paper: back link, paper title + totals, then this page's QUESTION and its marking points. */
function PaperQuestionPage({ back }: { back: { label: string; go: () => void } }) {
  const t = useStore(teacher);
  const p = t.paper;
  const a = p?.answers[t.page];
  const name = (p && (t.papers?.find((x) => x.id === p.paper.id)?.studentName ?? (t.student?.student.id === p.paper.student ? t.student.student.name : null))) ?? null;
  return (
    <div>
      <button type="button" onClick={back.go} className="mb-3 flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ChevronLeft aria-hidden className="h-4 w-4" /> {back.label}
      </button>
      {t.paperError && <ErrorText>{t.paperError}</ErrorText>}
      {!p && !t.paperError && <Loading what="Opening the paper…" />}
      {p && (
        <>
          <Heading>{paperTitle(p.paper)}</Heading>
          <p className="mt-2 text-sm text-ink-faint">{name ? <>{name}<Roll id={p.paper.student} />, </> : ''}{day(p.paper.at)}{p.paper.mode === 'paper' ? ', written on paper' : ''}</p>
          <PaperTotals />
          <AnswerDots />
          {a ? <Turn><QuestionSide a={a} /></Turn> : <p className="mt-6 text-ink-soft">This paper has no answers.</p>}
        </>
      )}
    </div>
  );
}

/** RIGHT page of an open paper: this page's ANSWER, the marks and Change mark; the send box below. */
function PaperAnswerPage() {
  const t = useStore(teacher);
  const p = t.paper;
  if (!p) return <Card title="The answer">{t.paperError ? <ErrorText>{t.paperError}</ErrorText> : <Loading what="Opening the paper…" />}</Card>;
  const a = p.answers[t.page];
  return (
    <div className="mx-auto max-w-md pl-10">
      <div className="flex items-center gap-3">
        <h1 data-page-heading tabIndex={-1} className="font-display text-3xl leading-tight outline-none">Student&rsquo;s answer</h1>
        <PaperArrows />
      </div>
      <div aria-hidden className="deco-rule mt-3" />
      {p.paper.status !== 'done' && (
        <p className="pencil-note mt-4 px-4 py-3">{STATUS[p.paper.status] ?? 'Not marked yet'}. Marks can be changed once it is marked.</p>
      )}
      {a && <Turn><AnswerSide a={a} canChange={p.paper.status === 'done'} /></Turn>}
      <SentBanner />
    </div>
  );
}

function PaperTotals() {
  const p = useStore(teacher).paper;
  if (!p) return null;
  const changed = p.answers.some((a) => a.teacher_marks !== null);
  const ai = p.answers.reduce((s, a) => s + Number(a.ai_marks ?? 0), 0);
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      <span className="rounded-lg border border-ink/15 px-3 py-2">
        <span className="block text-xs text-ink-faint">AI examiner</span>
        <span className="font-display text-2xl tabular-nums">{num(ai)} / {num(p.paper.max)}</span>
      </span>
      {changed && (
        <span className="rounded-lg border border-emerald/40 bg-emerald/5 px-3 py-2">
          <span className="block text-xs text-emerald-deep">With your marks</span>
          <span className="font-display text-2xl tabular-nums text-emerald-deep">{num(checkedTotal(p))} / {num(p.paper.max)}</span>
        </span>
      )}
    </div>
  );
}

/** A paper that came to the teacher (by itself, when the AI marks were ready): read, change any mark, then Done checking. */
// owner 2026-12-18: the Done checking box only on the LAST page (read every answer first); earlier pages get one line.
function SentBanner() {
  const t = useStore(teacher);
  const p = t.paper;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!p?.paper.sent_at) return null;
  const last = Math.max(0, p.answers.length - 1);
  if (!p.paper.done_at && t.page < last) {
    return (
      <p className="mt-5 flex flex-wrap items-center gap-x-2 text-sm text-[#5b21b6]">
        <CheckCheck aria-hidden className="h-4 w-4 shrink-0" /> Done checking is on the last page (Page {last + 1}).
        <button type="button" className="underline underline-offset-4 hover:text-[#4c1d95]" onClick={() => goToAnswer(last)}>Go there</button>
      </p>
    );
  }
  if (p.paper.done_at) {
    return (
      <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald/10 px-3 py-2 text-sm text-emerald-deep">
        <CheckCheck aria-hidden className="h-4 w-4 shrink-0" /> You finished checking on {day(p.paper.done_at)}. The student sees &ldquo;Checked by your teacher&rdquo;.
      </p>
    );
  }
  const done = async () => {
    setBusy(true); setError(null);
    try { await markPaperDone(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-4 rounded-xl border border-[#7c3aed]/35 bg-gradient-to-r from-[#f6f0ff] to-[#fdf0fa] p-4">
      <p className="flex items-center gap-2 font-semibold text-[#4c1d95]"><Send aria-hidden className="h-4 w-4" /> Came to you on {day(p.paper.sent_at)}: the student sees &ldquo;Under teacher review&rdquo;</p>
      <p className="mt-1 text-sm text-ink-soft">Read the answers, change any mark the AI got wrong, then press Done checking. If every mark is right, just press Done checking.</p>
      <ErrorText>{error}</ErrorText>
      <button type="button" onClick={done} disabled={busy}
        className="mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7c3aed] via-[#c026d3] to-[#ec4899] px-4 py-2 font-semibold text-white shadow-[0_8px_20px_-8px_rgba(192,38,211,0.75)] hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#f0abfc] disabled:opacity-70">
        {busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <CheckCheck aria-hidden className="h-4 w-4" />} Done checking
      </button>
    </div>
  );
}

const VERDICT: Record<string, { sign: string; cls: string; label: string }> = {
  explained: { sign: '✓', cls: 'text-emerald-deep', label: 'Explained' },
  partial: { sign: '½', cls: 'text-gold-deep', label: 'Half' },
  wrong: { sign: '✗', cls: 'text-[#a23b2a]', label: 'Wrong' },
  missing: { sign: '–', cls: 'text-ink-faint', label: 'Missing' },
};

/** Right / part marks / wrong / blank, from the mark that counts (the teacher's if changed, else the AI's). */
type AnswerState = 'right' | 'part' | 'wrong' | 'blank';
function answerState(a: PaperAnswer): AnswerState {
  const blank = a.selected_index == null && !a.answer_text?.trim();
  if (blank) return 'blank';
  const got = Number(a.teacher_marks ?? a.ai_marks ?? 0);
  if (got >= Number(a.max)) return 'right';
  return got > 0 ? 'part' : 'wrong';
}
const LOOK: Record<AnswerState, { label: string; box: string; pill: string; dot: string }> = {
  right: { label: 'Right', box: 'border-[#1f7a4d] bg-[#e3f4ea]', pill: 'bg-[#1f7a4d] text-white', dot: 'bg-[#1f7a4d]' },
  part: { label: 'Part marks', box: 'border-[#c27c0e] bg-[#fff4d6]', pill: 'bg-[#c27c0e] text-white', dot: 'bg-[#e0a526]' },
  wrong: { label: 'Wrong', box: 'border-[#b42318] bg-[#fde8e6]', pill: 'bg-[#b42318] text-white', dot: 'bg-[#c8372b]' },
  blank: { label: 'Left blank', box: 'border-dashed border-[#7083a6] bg-[#eef1f7]', pill: 'bg-[#5b6b8a] text-white', dot: 'border border-dashed border-[#7083a6] bg-[#eef1f7]' },
};

/** The whole paper at a glance: one coloured dot per answer; a dot turns to that page. */
function AnswerDots() {
  const t = useStore(teacher);
  const answers = t.paper?.answers ?? [];
  if (answers.length < 2) return null;
  const count = (k: AnswerState) => answers.filter((a) => answerState(a) === k).length;
  return (
    <div className="mt-5">
      <ul className="flex flex-wrap gap-1.5" aria-label="Answers on this paper">
        {answers.map((a, i) => {
          const st = answerState(a);
          return (
            <li key={`dot-${i}`}>
              <button type="button" onClick={() => goToAnswer(i)} aria-label={`${qLabel(a)}: ${LOOK[st].label}`} aria-current={i === t.page ? 'true' : undefined}
                className={clsx('block h-4 w-4 rounded-full transition-transform hover:scale-125', LOOK[st].dot, i === t.page && 'outline-2 outline-offset-2 outline-ink')} />
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
        {(['right', 'part', 'wrong', 'blank'] as const).map((k) => (
          <span key={k} className="flex items-center gap-1"><span aria-hidden className={clsx('inline-block h-2.5 w-2.5 rounded-full', LOOK[k].dot)} /> {LOOK[k].label} {count(k)}</span>
        ))}
      </p>
    </div>
  );
}

const qLabel = (a: PaperAnswer) => `Q${a.n}${a.part ? ` (${a.part.toLowerCase()})` : ''}`;
const optionsOf = (a: PaperAnswer) =>
  Array.isArray(a.options) ? a.options.map((o) => (typeof o === 'string' ? o : String((o as { text?: string })?.text ?? o))) : null;

/** The question, its options (student's pick + right answer) and the marking points with the AI's verdicts. */
function QuestionSide({ a }: { a: PaperAnswer }) {
  const options = optionsOf(a);
  // points are matched by id; a point without an id falls back to the same position (and never shares a key)
  const byId = new Map((a.verdicts ?? []).filter((v) => v.id).map((v) => [v.id, v]));
  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-display text-2xl">{qLabel(a)}</span>
        <span className="text-sm text-ink-faint">{num(a.max)} {Number(a.max) === 1 ? 'mark' : 'marks'}</span>
      </div>
      {a.part_question && a.question && <p className="mt-1 text-sm text-ink-faint">{chemText(a.question)}</p>}
      <p className="mt-2 text-[1.05rem] text-ink">{chemText(a.part_question ?? a.question ?? '')}</p>
      {options && (
        <ul className="mt-3 space-y-1 text-[0.95rem]">
          {options.map((o, i) => (
            <li key={`opt-${i}`} className={clsx('flex gap-2 rounded px-2 py-1',
              i === a.answer_index && 'bg-emerald/10 text-emerald-deep',
              i === a.selected_index && i !== a.answer_index && 'bg-[#a23b2a]/10 text-[#a23b2a]')}>
              <span className="w-5 shrink-0">{String.fromCharCode(97 + i)})</span>
              <span className="flex-1">{chemText(o)}</span>
              {i === a.answer_index && <span className="shrink-0 text-xs font-semibold">Right answer</span>}
            </li>
          ))}
        </ul>
      )}
      {a.scheme && a.scheme.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold text-ink-soft">Marking points</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {a.scheme.map((pt, i) => {
              const v = (pt.id ? byId.get(pt.id) : undefined) ?? a.verdicts?.[i];
              const look = VERDICT[v?.status ?? 'missing'] ?? VERDICT.missing;
              return (
                <li key={`pt-${i}`} className="flex gap-2">
                  <span aria-label={look.label} className={clsx('w-4 shrink-0 text-center font-bold', look.cls)}>{look.sign}</span>
                  <span className="text-ink-soft">
                    {chemText(pt.point)}
                    {v?.status === 'partial' && v.lacks && <span className="block text-xs text-gold-deep">Leaves out: {v.lacks}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** The student's answer, the AI's note and mark, the teacher's mark + note, Change mark. */
function AnswerSide({ a, canChange }: { a: PaperAnswer; canChange: boolean }) {
  const [editing, setEditing] = useState(false);
  const options = optionsOf(a);
  const teacherSet = a.teacher_marks !== null;
  const st = answerState(a);
  return (
    <section className="mt-5">
      <p className="flex items-center justify-between gap-3">
        <span className="font-display text-xl text-ink-soft">{qLabel(a)}</span>
        <span className={clsx('rounded-full px-2.5 py-0.5 text-xs font-semibold', LOOK[st].pill)}>{LOOK[st].label}</span>
      </p>
      {options ? (
        <p className={clsx('mt-3 rounded-md border-l-4 px-4 py-3 text-[1.05rem]', LOOK[st].box)}>
          {a.selected_index === null || a.selected_index === undefined
            ? <span className="text-ink-faint">Not answered</span>
            : <>Picked <b>{String.fromCharCode(97 + a.selected_index)}) {chemText(options[a.selected_index] ?? '')}</b>
              {a.selected_index === a.answer_index ? <span className="ml-2 text-emerald-deep">Right</span> : <span className="ml-2 text-[#a23b2a]">Wrong</span>}</>}
        </p>
      ) : (
        <div className={clsx('mt-3 rounded-md border-l-4 px-4 py-3', LOOK[st].box)}>
          <p className="whitespace-pre-wrap font-[family-name:var(--font-hand)] text-[1.15rem] leading-relaxed text-ink">
            {a.answer_text?.trim() ? chemText(a.answer_text) : <span className="text-ink-faint">No answer written</span>}
          </p>
        </div>
      )}
      {a.ai_note && <p className="mt-3 text-sm italic text-ink-faint">AI examiner: {a.ai_note}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-ink/15 pt-3">
        <p className="text-[0.95rem]">
          <span className={clsx(teacherSet ? 'text-ink-faint line-through decoration-ink/30' : 'text-ink')}>AI mark {num(a.ai_marks)} / {num(a.max)}</span>
          {teacherSet && <span className="ml-2 font-semibold text-emerald-deep">Your mark {num(a.teacher_marks)} / {num(a.max)}</span>}
        </p>
        {canChange && !editing && (
          <button type="button" className="ghost-button !px-3 !py-1 text-sm" onClick={() => setEditing(true)}>
            <PenLine aria-hidden className="h-4 w-4" /> Change mark
          </button>
        )}
      </div>
      {teacherSet && a.teacher_note && !editing && <p className="pencil-note mt-2 px-3 py-2 text-[0.95rem]">{a.teacher_note}</p>}
      {editing && <MarkEditor a={a} onClose={() => setEditing(false)} />}
    </section>
  );
}

function MarkEditor({ a, onClose }: { a: PaperAnswer; onClose: () => void }) {
  const max = Number(a.max);
  const [marks, setMarks] = useState(Number(a.teacher_marks ?? a.ai_marks ?? 0));
  const [note, setNote] = useState(a.teacher_note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const step = (d: number) => setMarks((m) => Math.min(max, Math.max(0, Math.round((m + d) * 2) / 2)));
  const save = async () => {
    setBusy(true); setError(null);
    try { await changeMark(a, marks, note); onClose(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 rounded-lg border border-emerald/30 bg-emerald/[0.04] p-3">
      <p className="text-sm text-ink-soft">Your mark, in half steps</p>
      <div className="mt-2 flex items-center gap-3">
        <button type="button" className="ghost-button !p-2" aria-label="Half a mark less" disabled={marks <= 0} onClick={() => step(-0.5)}><Minus aria-hidden className="h-4 w-4" /></button>
        <output aria-live="polite" className="min-w-[5ch] text-center font-display text-3xl tabular-nums">{num(marks)}</output>
        <button type="button" className="ghost-button !p-2" aria-label="Half a mark more" disabled={marks >= max} onClick={() => step(0.5)}><Plus aria-hidden className="h-4 w-4" /></button>
        <span className="text-ink-faint">of {num(max)}</span>
      </div>
      <label className="mt-3 block text-sm text-ink-soft" htmlFor={`note-${a.item}-${a.part}`}>Note for the student (optional)</label>
      <textarea id={`note-${a.item}-${a.part}`} maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)}
        className="field mt-1 resize-y text-base" placeholder="For example: name the gas given off." />
      <p className="mt-1 text-right text-xs text-ink-faint">{note.length} / 300</p>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ink-button !py-1.5" disabled={busy} onClick={save}>
          {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Save mark
        </button>
        <button type="button" className="ghost-button !py-1.5" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Weak chapters
// ---------------------------------------------------------------------------------------------------------------------
export function ChaptersLeft() {
  const focus = !!useStore(teacher).focusId;
  return <TeacherGate title="Weak chapters">{focus ? <StudentChaptersView /> : <ClassWeak />}</TeacherGate>;
}

const SUBJECTS = [
  { id: 'physics', title: 'Physics', color: 'var(--physics)' },
  { id: 'chemistry', title: 'Chemistry', color: 'var(--chemistry)' },
  { id: 'biology', title: 'Biology', color: 'var(--biology)' },
] as const;
type SubjectId = (typeof SUBJECTS)[number]['id'];
type SubjectView = 'all' | SubjectId;
const VIEW_TABS: { id: SubjectView; title: string; color: string }[] = [{ id: 'all', title: 'All subjects', color: 'var(--ink)' }, ...SUBJECTS];
const shownSubjects = (v: SubjectView) => SUBJECTS.filter((s) => v === 'all' || s.id === v);

/** Subject tabs on the Weak chapters left page (owner 2026-12-18): All subjects, or one subject's chapters only. */
function SubjectTabs() {
  const v = useStore(teacher).subjectView;
  return (
    <div role="radiogroup" aria-label="Which subject" className="mt-4 flex flex-wrap gap-1.5 text-sm">
      {VIEW_TABS.map((s) => {
        const on = v === s.id;
        return (
          <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => setSubjectView(s.id)}
            className={clsx('flex items-center gap-1.5 rounded-full border px-3 py-1 transition-colors',
              on ? 'font-semibold text-paper' : 'border-ink/20 text-ink-soft hover:bg-gold/15')}
            style={on ? { background: s.color, borderColor: s.color } : undefined}>
            {s.id !== 'all' && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: on ? 'var(--paper)' : s.color }} />}
            {s.title}
          </button>
        );
      })}
    </div>
  );
}

// Pie of a subject's chapters (owner 2026-12-18: "nice pie chart view"). Exam Hall % per chapter; below 60% = needs help.
const PIE_PARTS = [
  { key: 'weak', label: 'Need help', note: 'below 60%', color: '#a23b2a' },
  { key: 'good', label: 'Doing well', note: '60% or more', color: 'var(--emerald)' },
  { key: 'untested', label: 'Not tested yet', note: '', color: '#cdbb93' },
] as const;
type PiePart = (typeof PIE_PARTS)[number]['key'];
type Pie = Record<PiePart, number> & { pct: number | null };

function pieOf(pcts: (number | null)[], pct: number | null): Pie {
  return {
    weak: pcts.filter((p) => p !== null && p < 60).length,
    good: pcts.filter((p) => p !== null && p >= 60).length,
    untested: pcts.filter((p) => p === null).length,
    pct,
  };
}

/** A ring cut into the three parts (a small gap between them), the subject's % in the middle. Spans only: it sits in buttons. */
function Donut({ pie, size, label, caption }: { pie: Pie; size: number; label: string; caption: string }) {
  const stroke = Math.max(10, Math.round(size * 0.14));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = pie.weak + pie.good + pie.untested;
  const parts = PIE_PARTS.filter((p) => pie[p.key] > 0);
  const gap = parts.length > 1 ? 3 : 0;
  const said = PIE_PARTS.map((p) => `${pie[p.key]} ${p.label.toLowerCase()}`).join(', ');
  let at = 0;
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <svg role="img" aria-label={`${label}: ${pie.pct === null ? 'no exam marks yet' : `${pie.pct}%`}. Chapters: ${said}.`}
        width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(34,30,23,0.08)" strokeWidth={stroke} />
        {total > 0 && parts.map((p) => {
          const len = (pie[p.key] / total) * c;
          const seg = (
            <circle key={p.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke}
              strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`} strokeDashoffset={-at} />
          );
          at += len;
          return seg;
        })}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        <span className="font-display tabular-nums text-ink" style={{ fontSize: Math.round(size * 0.23) }}>{pie.pct === null ? '–' : `${pie.pct}%`}</span>
        <span className="mt-1 text-xs text-ink-faint">{caption}</span>
      </span>
    </span>
  );
}

/** The pie's key: with counts beside one big pie, swatches only under the three small ones. */
function PieLegend({ pie }: { pie?: Pie }) {
  if (!pie) {
    return (
      <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink-soft">
        {PIE_PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />{p.label}{p.note && ` (${p.note})`}
          </li>
        ))}
      </ul>
    );
  }
  // owner 2026-12-18: no "0 chapters: ..." lines; a part with nothing in it is left out, and when every chapter of the
  // subject is tested a green tick says so instead
  const total = pie.weak + pie.good + pie.untested;
  const allTested = total > 0 && pie.untested === 0;
  return (
    <ul className="mt-2 space-y-1.5 text-sm">
      {PIE_PARTS.filter((p) => pie[p.key] > 0).map((p) => (
        <li key={p.key} className="flex items-baseline gap-2">
          <span aria-hidden className="h-3 w-3 shrink-0 self-center rounded-sm" style={{ background: p.color }} />
          <span className="w-6 text-right font-display text-xl leading-none tabular-nums">{pie[p.key]}</span>
          <span className="text-ink-soft">{pie[p.key] === 1 ? 'chapter' : 'chapters'}: {p.label.toLowerCase()}{p.note && <span className="text-ink-faint"> · {p.note}</span>}</span>
        </li>
      ))}
      {allTested && (
        <li className="mt-1 flex w-fit items-center gap-1.5 rounded-full bg-emerald/10 px-2.5 py-1 text-xs font-semibold text-emerald-deep">
          <Check aria-hidden className="h-3.5 w-3.5" /> All {total} chapters tested
        </li>
      )}
      {total === 0 && <li className="text-ink-faint">No chapters to show yet.</li>}
    </ul>
  );
}

/** All subjects = three small pies (a click opens that subject); one subject = one big pie with its key. */
function SubjectPies({ pies, caption }: { pies: Record<SubjectId, Pie>; caption: string }) {
  const view = useStore(teacher).subjectView;
  if (view === 'all') {
    return (
      <div className="mt-5">
        <div className="grid grid-cols-3 gap-1">
          {SUBJECTS.map((s) => (
            <button key={s.id} type="button" onClick={() => setSubjectView(s.id)} aria-label={`Show ${s.title} only`}
              className="flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 transition-colors hover:bg-gold/10">
              <Donut pie={pies[s.id]} size={96} label={s.title} caption={caption} />
              <span className="flex items-center gap-1.5 font-display text-lg" style={{ color: s.color }}>
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.title}
              </span>
              <span className="text-xs text-ink-faint">
                {pies[s.id].weak > 0 ? `${pies[s.id].weak} need help` : pies[s.id].good > 0 ? 'none need help' : 'not tested yet'}
              </span>
            </button>
          ))}
        </div>
        <PieLegend />
      </div>
    );
  }
  const s = SUBJECTS.find((x) => x.id === view)!;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-paper-deep/40 p-4">
      <Donut pie={pies[view]} size={132} label={s.title} caption={caption} />
      <div className="min-w-0 flex-1">
        <h3 className="flex items-center gap-2 font-display text-2xl" style={{ color: s.color }}>
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.title}
        </h3>
        <PieLegend pie={pies[view]} />
      </div>
    </div>
  );
}

const chapterPct = (c: StudentChapter) => (c.exam && Number(c.exam.max) > 0 ? Math.round((100 * Number(c.exam.got)) / Number(c.exam.max)) : null);

/** LEFT page when the teacher clicked a name: that student's chapters by subject (owner 2026-12-17). */
function StudentChaptersView() {
  const t = useStore(teacher);
  const router = useRouter();
  const f = t.focus?.student.id === t.focusId ? t.focus : null;
  const name = f?.student.name ?? t.overview?.students.find((x) => x.id === t.focusId)?.name ?? 'This student';
  const pies = Object.fromEntries(SUBJECTS.map((s) => {
    const rows = (f?.chapters ?? []).filter((c) => c.subject === s.id);
    const marked = rows.filter((c) => c.exam && Number(c.exam.max) > 0);
    const max = marked.reduce((a, c) => a + Number(c.exam!.max), 0);
    const got = marked.reduce((a, c) => a + Number(c.exam!.got), 0);
    return [s.id, pieOf(rows.map(chapterPct), max > 0 ? Math.round((100 * got) / max) : null)];
  })) as Record<SubjectId, Pie>;
  return (
    <div>
      <button type="button" onClick={() => void openFocus(null)} className="mb-3 flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Whole class
      </button>
      <Heading>{name}&rsquo;s chapters</Heading>
      <p className="mt-1 text-sm text-ink-faint"><Roll id={t.focusId} /></p>
      <SubjectTabs />
      {t.focusError && <ErrorText>{t.focusError}</ErrorText>}
      {!f && !t.focusError && <Loading what="Adding up the marks…" />}
      {f && (
        <>
          <SubjectPies pies={pies} caption="exam marks" />
          <p className="mt-5 text-sm text-ink-soft">Exam Hall marks per chapter (marks you changed count), and the before → after chapter checks.</p>
          {shownSubjects(t.subjectView).map((sub) => {
            const rows = f.chapters.filter((c) => c.subject === sub.id);
            if (!rows.length) return null;
            return (
              <section key={sub.id} className="mt-6" aria-label={sub.title}>
                <h3 className="flex items-center gap-2 font-display text-2xl" style={{ color: sub.color }}>
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: sub.color }} /> {sub.title}
                </h3>
                <ul className="mt-2 divide-y divide-ink/10 border-y border-ink/10">
                  {rows.map((c) => <ChapterRow key={c.id} c={c} />)}
                </ul>
              </section>
            );
          })}
          <button type="button" className="ghost-button mt-6" onClick={() => { void openStudent(f.student.id); router.push('/teacher/students'); }}>
            See their papers
          </button>
        </>
      )}
    </div>
  );
}

function ChapterRow({ c }: { c: StudentChapter }) {
  const pct = chapterPct(c);
  const tested = pct !== null || c.before || c.after;
  return (
    <li className={clsx('py-3', !tested && 'opacity-55')}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-ink"><span className="text-ink-faint">Ch {c.number}</span> {c.title}</span>
        {pct !== null
          ? <span className="shrink-0 font-display text-xl tabular-nums">{pct}%</span>
          : <span className="shrink-0 text-sm text-ink-faint">{tested ? 'No exam yet' : 'Not tested yet'}</span>}
      </div>
      {pct !== null && <span className="mt-1.5 block"><ScoreBar pct={pct} /></span>}
      {tested && (
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-faint">
          {c.exam && <span>Exam Hall: {num(c.exam.got)} / {num(c.exam.max)} marks{c.exam.papers > 1 ? ` from ${c.exam.papers} papers` : ''}</span>}
          {(c.before || c.after) && (
            <span>Checks: {c.before ? `${num(c.before.score)}/${num(c.before.max)}` : '–'} → {c.after ? `${num(c.after.score)}/${num(c.after.max)}` : '–'}</span>
          )}
          {pct !== null && pct < 60 && <span className="rounded-full bg-[#fbe3d6] px-2 py-0.5 font-semibold text-[#9a3412]">Needs help</span>}
        </span>
      )}
    </li>
  );
}

function ClassWeak() {
  const t = useOverview();
  const book = useChapters();
  const o = t.overview?.class.id === t.classId ? t.overview : null;
  // subject of each answered chapter: from the server (teacher-weak-subject), else from the public chapter list
  const subjectOf = (n: number, s?: string) => s ?? book.chapters.find((c) => c.number === n)?.subject_code ?? null;
  const answered = (o?.weak_chapters ?? []).map((w) => ({ ...w, sub: subjectOf(w.number, w.subject) }));
  const pies = Object.fromEntries(SUBJECTS.map((s) => {
    const mine = answered.filter((w) => w.sub === s.id);
    const all = book.chapters.filter((c) => c.subject_code === s.id && c.assessment_scope !== 'formative_only' && c.number != null);
    const pcts = all.map((c) => mine.find((w) => w.number === c.number)?.pct ?? null);
    const avg = mine.length ? Math.round(mine.reduce((a, w) => a + w.pct, 0) / mine.length) : null;
    return [s.id, pieOf(pcts.length ? pcts : mine.map((w) => w.pct), avg)];
  })) as Record<SubjectId, Pie>;
  const view = t.subjectView;
  const viewTitle = SUBJECTS.find((s) => s.id === view)?.title;
  // All subjects: the 5 lowest (as before); one subject: every chapter of it the class answered, lowest first
  const listed = view === 'all' ? answered.slice(0, 5) : answered.filter((w) => w.sub === view);
  return (
    <div>
      <Heading>Weak chapters</Heading>
      <ClassPicker />
      {t.classes?.length === 0 && <NoClass />}
      {t.overviewError && <ErrorText>{t.overviewError}</ErrorText>}
      {t.classId && !o && !t.overviewError && <Loading what="Adding up the marks…" />}
      {o && (
        <>
          <SubjectTabs />
          <SubjectPies pies={pies} caption="class avg" />
          <p className="mt-6 text-ink-soft">
            {view === 'all'
              ? <>The 5 chapters {o.class.name} scores lowest in, hardest first.</>
              : <>{o.class.name}&rsquo;s {viewTitle} chapters, hardest first.</>}
          </p>
          {listed.length === 0
            ? <p className="mt-5 text-ink-soft">{view === 'all'
                ? 'Nothing to show yet. This fills in as your students sit Exam Hall papers.'
                : `No ${viewTitle} questions answered yet. This fills in as your students sit Exam Hall papers.`}</p>
            : (
              <ol className="mt-5 space-y-4">
                {listed.map((w) => {
                  const sub = SUBJECTS.find((x) => x.id === w.sub);
                  return (
                  <li key={w.number}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-ink">
                        <span className="text-ink-faint">Ch {w.number}</span> {w.chapter}
                        {view === 'all' && sub && <span className="ml-2 align-middle rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: sub.color }}>{sub.title}</span>}
                      </span>
                      <span className="shrink-0 font-display text-xl tabular-nums">{w.pct}%</span>
                    </div>
                    <span className="mt-1.5 block"><ScoreBar pct={w.pct} /></span>
                    <span className="mt-1 block text-xs text-ink-faint">{w.students} {w.students === 1 ? 'student' : 'students'} answered questions from it</span>
                  </li>
                  );
                })}
              </ol>
            )}
          <p className="mt-6 text-xs text-ink-faint">From the Exam Hall answers of the students in this class now. Marks you changed count.</p>
        </>
      )}
    </div>
  );
}

export function ChaptersRight() {
  return <TeacherGate title="Who needs help"><WhoNeedsHelp /></TeacherGate>;
}

/**
 * Top of the right page once a name is clicked (owner 2026-12-17: "the name must change too"): THAT student's chapters
 * below 60%, lowest first, from the same data as the left page (teacher_student_chapters).
 */
function StudentNeeds() {
  const t = useStore(teacher);
  const f = t.focus?.student.id === t.focusId ? t.focus : null;
  const name = f?.student.name ?? t.overview?.students.find((x) => x.id === t.focusId)?.name ?? 'This student';
  const inView = SUBJECTS.find((s) => s.id === t.subjectView);
  const tested = (f?.chapters ?? []).filter((c) => (!inView || c.subject === inView.id) && c.exam && c.exam.max > 0)
    .map((c) => ({ c, pct: chapterPct(c)! }));
  const weak = tested.filter((x) => x.pct < 60).sort((a, b) => a.pct - b.pct || a.c.number - b.c.number);
  return (
    <>
      <Heading>{name} needs help with{inView && <span style={{ color: inView.color }}> in {inView.title}</span>}</Heading>
      <p className="mt-1 text-sm text-ink-faint"><Roll id={t.focusId} /></p>
      <button type="button" onClick={() => void openFocus(null)} className="mt-2 flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ChevronLeft aria-hidden className="h-4 w-4" /> Back to the whole class
      </button>
      {t.focusError && <ErrorText>{t.focusError}</ErrorText>}
      {!f && !t.focusError && <Loading what="Adding up the marks…" />}
      {f && (tested.length === 0
        ? <p className="mt-5 text-ink-soft">{inView
            ? `${name} has not answered any ${inView.title} questions in the Exam Hall yet.`
            : `${name} has not written an Exam Hall paper yet, so there is nothing to show.`}</p>
        : weak.length === 0
          ? <p className="mt-5 rounded-xl bg-emerald/10 px-4 py-3 text-emerald-deep">{name} scores 60% or more in every {inView ? `${inView.title} ` : ''}chapter tested so far ({tested.length} {tested.length === 1 ? 'chapter' : 'chapters'}).</p>
          : (
            <>
              <p className="mt-4 text-ink-soft">The chapters where {name} scores <b>below 60%</b> in the Exam Hall, hardest first.</p>
              <div className="mt-4 space-y-3">
                {weak.map(({ c, pct }) => {
                  const sub = SUBJECTS.find((x) => x.id === c.subject);
                  return (
                    <section key={c.id} className="rounded-xl border border-ink/10 bg-paper/50 p-3" style={sub ? { borderLeft: `4px solid ${sub.color}` } : undefined}>
                      <div className="flex items-baseline justify-between gap-3">
                        <h2 className="min-w-0 font-display text-lg leading-snug">
                          <span className="text-ink-faint">Ch {c.number} · </span>{c.title}
                          {sub && <span className="ml-2 align-middle rounded-full px-2 py-0.5 font-sans text-xs font-semibold text-white" style={{ background: sub.color }}>{sub.title}</span>}
                        </h2>
                        <span className={clsx('shrink-0 font-display text-xl tabular-nums', pct < 40 ? 'text-[#a23b2a]' : 'text-gold-deep')}>{pct}%</span>
                      </div>
                      <span className="mt-1.5 block"><ScoreBar pct={pct} /></span>
                    </section>
                  );
                })}
              </div>
            </>
          ))}
    </>
  );
}

/** Name list filters: everyone, or who wrote that paper (owner 2026-12-17). */
const WROTE = [['all', 'All students'], ['physics', 'Physics'], ['chemistry', 'Chemistry'], ['biology', 'Biology'], ['final', 'Final']] as const;

function WhoNeedsHelp() {
  const t = useOverview();
  // one subject choice for both pages (owner 2026-12-18): Physics here = only Physics chapters on the left page too
  const wrote: (typeof WROTE)[number][0] = t.wroteFinal ? 'final' : t.subjectView;
  const setWrote = (v: (typeof WROTE)[number][0]) => (v === 'final' ? setSubjectView('all', true) : setSubjectView(v));
  const single = usePageLayout() === 'single';
  const o = t.overview?.class.id === t.classId ? t.overview : null;
  // one group per chapter: the students whose WEAKEST chapter it is (each student once), lowest % first
  type Group = { title: string; number: number | null; subject: string | null; people: { id: string; name: string; pct: number | null }[] };
  const groups = new Map<string, Group>();
  for (const s of o?.students ?? []) {
    if (!s.weak) continue;
    const g = groups.get(s.weak) ?? { title: s.weak, number: s.weak_detail?.number ?? null, subject: s.weak_detail?.subject ?? null, people: [] };
    g.people.push({ id: s.id, name: s.name ?? 'A student', pct: s.weak_detail?.pct ?? null });
    groups.set(s.weak, g);
  }
  const ordered = [...groups.values()].sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  for (const g of ordered) g.people.sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
  const listed = (o?.students ?? []).filter((s) => wrote === 'all' || (s.wrote ?? []).includes(wrote));
  const nameButton = (p: { id: string; name: string | null; pct?: number | null }) => (
    <li key={p.id}>
      <button type="button" aria-pressed={t.focusId === p.id} onClick={(e) => {
        void openFocus(p.id);
        // phones: one stacked page, the chapters are at the top
        if (single) e.currentTarget.closest('.page-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
      }}
        className={clsx('rounded-full border px-3 py-1 text-sm transition-colors',
          t.focusId === p.id ? 'border-emerald bg-emerald text-paper' : 'border-ink/20 text-ink hover:bg-gold/15')}>
        {p.name ?? 'A student'}<Roll id={p.id} />
        {p.pct != null && <span className={clsx('ml-1.5 font-semibold tabular-nums', t.focusId === p.id ? 'text-paper' : p.pct < 40 ? 'text-[#a23b2a]' : 'text-gold-deep')}>· {p.pct}%</span>}
      </button>
    </li>
  );
  return (
    <div className="mx-auto max-w-md pl-10">
      {t.focusId ? <StudentNeeds /> : (<>
      <Heading>Who needs help</Heading>
      <p className="mt-4 text-ink-soft">
        Students scoring <b>below 60%</b> in a chapter&rsquo;s Exam Hall questions, listed under the chapter they find
        <b> hardest</b>. Each student appears once, with their % in that chapter. Click a name to see all their chapters on the left page.
      </p>
      {o && groups.size === 0 && <p className="mt-5 text-ink-soft">No student is below 60% in any chapter yet.</p>}
      <div className="mt-5 space-y-4">
        {ordered.map((g) => {
          const sub = SUBJECTS.find((x) => x.id === g.subject);
          return (
            <section key={g.title} className="rounded-xl border border-ink/10 bg-paper/50 p-3" style={sub ? { borderLeft: `4px solid ${sub.color}` } : undefined}>
              <h2 className="font-display text-lg leading-snug">
                {g.number != null && <span className="text-ink-faint">Ch {g.number} · </span>}{g.title}
                {sub && <span className="ml-2 align-middle rounded-full px-2 py-0.5 font-sans text-xs font-semibold text-white" style={{ background: sub.color }}>{sub.title}</span>}
              </h2>
              <p className="mt-0.5 text-xs text-ink-faint">Weakest chapter for {g.people.length === 1 ? 'this student' : `these ${g.people.length} students`}:</p>
              <ul className="mt-2 flex flex-wrap gap-2">{g.people.map(nameButton)}</ul>
            </section>
          );
        })}
      </div>
      </>)}
      {o && (
        <section className="mt-8 border-t border-ink/10 pt-5" aria-labelledby="all-students-h">
          <h2 id="all-students-h" className="font-display text-xl">Students</h2>
          <div role="radiogroup" aria-label="Which students" className="mt-3 flex flex-wrap gap-1.5 text-sm">
            {WROTE.map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={wrote === v} onClick={() => setWrote(v)}
                className={clsx('rounded-full border px-3 py-1 transition-colors',
                  wrote === v ? 'border-ink bg-ink text-paper' : 'border-ink/20 text-ink-soft hover:bg-gold/15')}>
                {label}
              </button>
            ))}
          </div>
          {wrote !== 'all' && <p className="mt-2 text-xs text-ink-faint">Students who wrote the {wrote === 'final' ? 'Final (full paper)' : `${WROTE.find((w) => w[0] === wrote)?.[1]} paper`}.</p>}
          {listed.length === 0
            ? <p className="mt-3 text-ink-soft">{wrote === 'all' ? 'No students yet.' : 'Nobody has written this paper yet.'}</p>
            : <ul className="mt-3 flex flex-wrap gap-2">{listed.map(nameButton)}</ul>}
        </section>
      )}
    </div>
  );
}
