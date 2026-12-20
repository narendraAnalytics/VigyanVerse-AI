'use client';
// Check my homework (owner 2026-12-12): the panel in the AI Tutor's photo box + the teacher's report. The report is
// an open book (two pages, one on phones) with page turns, "written" piece by piece with a moving pencil: correct = green, wrong = red, the
// teacher's explanation = violet; the marks are stamped in a red circle when the writing ends. Reduced motion = all at once.
// Marks and points come from the server (code). Teachers are AI: the badge always says so.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDropzone } from 'react-dropzone';
import { BookOpen, ChevronLeft, ChevronRight, FileImage, ImagePlus, Library, Lock, Pencil, PencilLine, RotateCw, Trash2, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useStore } from '@/lib/store';
import { isLocked, priceOf, rupees, wallet, hasCredits } from '@/lib/wallet-store';
import { teacherForSubject, teacherById } from '@/lib/class-teachers';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import {
  askDeleteHomework, clearHomework, closeHomeworkReport, deleteSavedHomework, homework, homeworkShelf, loadHomeworkShelf, openHomeworkReport,
  homeworkTask, isWorksheet, MAX_PAGES, moveHomeworkPageUp, WORKSHEET_PAGES, WORKSHEET_QUESTIONS, type HwRow, type HwWorksheet, openSavedHomework, pickHomeworkPhotos, removeHomeworkPage, sendHomework, setHomeworkMarks, SHELF_SIZE, turnHomeworkPhoto, type HwReport, type HwShelfItem,
} from '@/lib/homework-store';
import './homework.css';

const SUBJECT_COLOR: Record<string, string> = { physics: 'var(--physics)', chemistry: 'var(--chemistry)', biology: 'var(--biology)' };
const MARK_CHOICES: (number | null)[] = [null, 1, 2, 3, 5];
const READ_STEPS = ['Looking at your photo', 'Reading your writing, line by line', 'Finding the marking points', 'Writing your report'];

// ---------------------------------------------------------------- "My checked homework" (owner 2026-12-13)
// The last SHELF_SIZE finished checks as book spines: open one again (free, read from the student's own row) or delete it.
const fmtMarks = (n: number | null) => (n == null ? '?' : String(Number(n)));
const shelfDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function HomeworkShelf() {
  const { user } = useAuth();
  const sh = useStore(homeworkShelf);
  // each tab shows only its own checks (owner 2026-12-20)
  const ws = useStore(homework).worksheet;
  const uid = user?.id ?? null;
  useEffect(() => { if (uid) void loadHomeworkShelf(); }, [uid, ws]);
  if (!uid || sh.owner !== uid) return null;
  const mine = sh.worksheet === ws;
  const items = mine ? sh.items ?? [] : [];

  return (
    <section className="hw-shelf" aria-labelledby="hw-shelf-title">
      <h3 id="hw-shelf-title" className="hw-shelf-title"><Library aria-hidden className="h-4 w-4" /> {ws ? 'My checked worksheets' : 'My checked homework'}</h3>
      <p className="text-xs text-ink-faint">Your last {SHELF_SIZE} {ws ? 'worksheets' : 'checks'}: the marks and the teacher’s report, never the photo. Opening one again is free.</p>
      {mine && sh.error && <p role="alert" className="mt-1 font-hand text-pencil">{sh.error}</p>}
      {!mine || sh.items === null ? (
        <p className="mt-2 text-sm text-ink-faint">Fetching your shelf…</p>
      ) : items.length === 0 ? (
        <p className="mt-2 font-hand text-ink-soft">{ws ? 'Nothing here yet. Your first checked worksheet will sit on this shelf.' : 'Nothing here yet. Your first checked answer will sit on this shelf.'}</p>
      ) : (
        <ul className="hw-shelf-list">
          {items.map((it) => <ShelfSpine key={it.id} it={it} opening={sh.opening === it.id} asking={sh.confirmDelete === it.id} deleting={sh.deleting === it.id} />)}
        </ul>
      )}
    </section>
  );
}

function ShelfSpine({ it, opening, asking, deleting }: { it: HwShelfItem; opening: boolean; asking: boolean; deleting: boolean }) {
  const full = it.marks != null && it.total_marks != null && Number(it.marks) >= Number(it.total_marks);
  // a worksheet sits on its own shelf, so "Worksheet:" in front of "Q1, Q2, Q3 · ..." is not needed
  const q = (it.question ?? 'Homework answer').replace(/\s+/g, ' ').replace(/^Worksheet:\s*/, '').trim();
  return (
    <li className="hw-spine" style={{ ['--spine' as string]: it.subject ? SUBJECT_COLOR[it.subject] : 'var(--image)' }}>
      {asking ? (
        <div className="hw-spine-ask" role="group" aria-label="Delete this report?">
          <span className="font-hand">Delete this report for good?</span>
          <button type="button" className="hw-btn hw-btn-del" disabled={deleting} onClick={() => void deleteSavedHomework(it.id)}>{deleting ? 'Deleting…' : 'Yes, delete'}</button>
          <button type="button" className="hw-btn" disabled={deleting} onClick={() => askDeleteHomework(null)}>Keep it</button>
        </div>
      ) : (
        <>
          <button type="button" className="hw-spine-open" onClick={() => void openSavedHomework(it.id)} disabled={opening} aria-label={`Open the report: ${q}, ${fmtMarks(it.marks)} out of ${fmtMarks(it.total_marks)}`}>
            <span className="hw-spine-date">{shelfDate(it.created_at)}</span>
            <span className="hw-spine-q">{opening ? 'Opening…' : q}</span>
            <span className={`hw-spine-marks ${full ? 'is-full' : ''}`}>{fmtMarks(it.marks)}/{fmtMarks(it.total_marks)}</span>
          </button>
          <button type="button" className="hw-spine-bin" onClick={() => askDeleteHomework(it.id)} aria-label="Delete this report"><Trash2 aria-hidden className="h-4 w-4" /></button>
        </>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- the worksheet result (owner 2026-12-19)
// Every question found, in order: answered yes / no, its marks, or why it was not checked; "Open the report" = the usual book.
const WS_TAG: Record<HwWorksheet['items'][number]['status'], string> = {
  done: 'Checked', not_answered: 'Not answered', not_checked: 'Not checked (only 3)', declined: 'Not science',
  no_question: 'Question not found', no_credits: 'No credits', failed: 'Could not check',
};
function WorksheetCard({ row, sheet, saved }: { row: HwRow; sheet: HwWorksheet; saved: boolean }) {
  const charged = Number(row.detail?.charged ?? sheet.checked);
  const price = priceOf('worksheet_check'); // same Rs 4 as homework_check (older worksheets were charged under that)
  // "answered" counts only the questions that are checked (the first 3), also on older saved worksheets (owner 2026-12-20)
  const answeredShown = sheet.items.slice(0, WORKSHEET_QUESTIONS).filter((x) => x.status !== 'not_answered').length;
  const skipped = sheet.items.filter((x) => x.status === 'not_checked').map((x) => `Q${x.no}`);
  return (
    <section className="hw-ws" aria-label="Your worksheet result">
      <header className="hw-ws-head">
        <div>
          <p className="hw-ws-title">Worksheet result</p>
          <p className="hw-ws-meta">
            {sheet.found} question{sheet.found === 1 ? '' : 's'} found · {answeredShown} answered · {sheet.checked} checked
            {charged > 0 && price > 0 ? ` · charged ${rupees(price * charged)}` : ' · nothing charged'}
          </p>
          {skipped.length > 0 && (
            <p className="hw-ws-meta">
              Only the first {WORKSHEET_QUESTIONS} questions are checked. {skipped.join(', ')} {skipped.length === 1 ? 'was' : 'were'} not checked or charged.
            </p>
          )}
        </div>
        {sheet.checked > 0 && <span className="hw-ws-total" aria-label={`${sheet.marks} out of ${sheet.totalMarks} marks`}>{sheet.marks}/{sheet.totalMarks}</span>}
      </header>
      <ol className="hw-ws-list">
        {sheet.items.map((x) => {
          const answered = x.status !== 'not_answered';
          return (
            <li key={x.no} className={`hw-ws-item is-${x.status}`}>
              <span className="hw-ws-q">Q{x.no}</span>
              <div className="min-w-0 flex-1">
                <p className="hw-ws-text">{x.question || 'Question'}</p>
                <p className="hw-ws-sub">
                  <span className={`hw-ws-pill ${answered ? 'is-yes' : 'is-no'}`}>Answered: {answered ? 'Yes' : 'No'}</span>
                  {answered && <span className="hw-ws-pill">{WS_TAG[x.status]}</span>}
                  {/* each question's own subject + its AI teacher (owner 2026-12-20: a worksheet mixes subjects) */}
                  {x.report && (
                    <span className="hw-ws-pill" style={{ color: SUBJECT_COLOR[x.report.subject], borderColor: SUBJECT_COLOR[x.report.subject] }}>
                      {x.report.subject[0].toUpperCase() + x.report.subject.slice(1)} · {teacherForSubject(x.report.subject).title}
                    </span>
                  )}
                  {x.pages.length > 0 && <span>page{x.pages.length > 1 ? 's' : ''} {x.pages.join(', ')}</span>}
                </p>
                {x.message && x.status !== 'done' && answered && <p className="hw-ws-note">{x.message}</p>}
                {/* a blank answer gets no AI answer (owner 2026-12-20): one free pointer instead */}
                {!answered && <p className="hw-ws-note">Write your answer and check it, or ask the AI Tutor how to answer it.</p>}
              </div>
              {x.report && (
                <div className="flex flex-col items-end gap-1">
                  <span className={`hw-ws-marks ${x.report.marks >= x.report.totalMarks ? 'is-full' : ''}`}>{x.report.marks}/{x.report.totalMarks}</span>
                  <button type="button" className="hw-act" onClick={() => homework.set({ openQ: x.no })}><BookOpen aria-hidden className="h-4 w-4" /> Open the report</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {saved && <button type="button" className="hw-act mt-2" onClick={() => homework.set({ viewing: null, openQ: null })}><X aria-hidden className="h-4 w-4" /> Close</button>}
    </section>
  );
}

// ---------------------------------------------------------------- the panel (in the Tutor's photo box)
export function HomeworkPanel() {
  const h = useStore(homework);
  const task = homeworkTask(h.worksheet);
  const locked = isLocked(useStore(wallet), task);
  // one question, its answer on up to MAX_PAGES photos (owner 2026-12-19): several files at once are fine, in the order picked
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { 'image/png': [], 'image/jpeg': [], 'image/webp': [] }, multiple: true, disabled: locked,
    onDrop: (files) => { if (files.length) void pickHomeworkPhotos(files); },
  });
  // Free for now (owner 2026-12-12): price 0 in task_prices; set a price later and these texts show it again.
  const price = priceOf(task);
  const busy = h.phase === 'sending' || h.phase === 'working';
  const stepNow = Math.min(READ_STEPS.length - 1, Math.floor(h.seconds / 6));
  const n = h.images.length;
  const ws = h.worksheet;
  const MAX = ws ? WORKSHEET_PAGES : MAX_PAGES;
  const editing = h.phase === 'preview';

  return (
    <div className="mt-3">
      <p className="text-sm text-ink-soft">Flat page, good light, no people in the photo. Your AI teacher marks it point by point. The photos are not saved.</p>
      <div className="hw-pages-rule" role="note">
        <span className="hw-pages-icons" aria-hidden><FileImage /><FileImage /><FileImage /></span>
        {ws ? (
          <span>
            <b>Up to {WORKSHEET_QUESTIONS} questions, up to {WORKSHEET_PAGES} pages.</b> For each one write <b>Q1</b> and the question with its marks
            like “(3 marks)”, then your answer under it; then <b>Q2</b>, <b>Q3</b> the same way. Add the pages in order. {price > 0 ? <><b>{rupees(price)} a question</b> (at most {rupees(price * WORKSHEET_QUESTIONS)}). </> : null}
            Only Q1 to Q3 are checked, and you pay only for the questions that are checked.
          </span>
        ) : (
          <span>
            <b>One question, up to {MAX_PAGES} pages.</b> Write the question at the top of page 1. If your answer carries on,
            add page 2 and page 3 in order, like a notebook. All the pages are checked together, for one price.
          </span>
        )}
      </div>
      {!ws && <>
      {/* the question's TOTAL (what it is marked out of), not the student's score: a switch, so it never looks like a result */}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
        <span>This question is worth</span>
        <div role="radiogroup" aria-label="Marks this question is worth" className="hw-seg">
          {MARK_CHOICES.map((m) => (
            <button key={String(m)} type="button" role="radio" aria-checked={h.marks === m} disabled={busy} onClick={() => setHomeworkMarks(m)}>
              {m === null ? 'Auto' : m}
            </button>
          ))}
        </div>
        <span>marks</span>
      </div>
      <p className="mt-1 text-xs text-ink-faint">
        {h.marks === null ? 'Auto: your teacher reads the marks next to the question on your photo, like “(3 marks)”.' : `Your answer will be marked out of ${h.marks}.`}
      </p>
      </>}

      {busy && n ? (
        <div className="mt-3 flex flex-wrap items-start gap-4" aria-live="polite">
          <div className="flex flex-wrap gap-2">
            {h.images.map((src, i) => (
              <div key={i} className={`hw-scan ${n > 1 ? 'hw-scan-sm' : ''}`}>
                <img src={src} alt={n > 1 ? `Page ${i + 1} being read` : 'Your homework photo being read'} />
                <span aria-hidden className="hw-scan-band" /><span aria-hidden className="hw-scan-lens" />
                {n > 1 && <span className="hw-page-tag">Page {i + 1}</span>}
              </div>
            ))}
          </div>
          <div>
            <p className="flex items-center gap-2 font-hand text-lg text-image"><Pencil aria-hidden className="hw-wait-pencil h-5 w-5" /> Your AI teacher is reading your {n > 1 ? `${n} pages` : 'page'}… {h.seconds}s</p>
            <ul className="hw-steps mt-1">
              {READ_STEPS.map((s, i) => (
                <li key={s} className={i < stepNow ? 'is-done' : i === stepNow ? 'is-now' : ''}>{i < stepNow ? '✓' : i === stepNow ? '✎' : '○'} {s}</li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-ink-faint">{n > 1 ? 'More pages and diagrams can take up to a minute.' : 'Diagrams can take up to a minute.'}</p>
          </div>
        </div>
      ) : n && h.phase !== 'idle' ? (
        <div className="mt-3 flex flex-col gap-3">
          <ol className="hw-pages" aria-label="The pages of your answer">
            {h.images.map((src, i) => (
              <li key={i} className="hw-page-card">
                <span className="hw-page-tag">Page {i + 1}{i === 0 && !ws ? ' · question' : ''}</span>
                <img src={src} alt={`Page ${i + 1} of your answer`} className="hw-preview" />
                {editing && (
                  <div className="hw-page-tools">
                    <button type="button" onClick={() => void turnHomeworkPhoto(1, i)} aria-label={`Turn page ${i + 1}`}><RotateCw aria-hidden className="h-4 w-4" /><span>Turn</span></button>
                    {i > 0 && <button type="button" onClick={() => moveHomeworkPageUp(i)} aria-label={`Make this page ${i}`}><ChevronLeft aria-hidden className="h-4 w-4" /><span>Earlier</span></button>}
                    <button type="button" onClick={() => removeHomeworkPage(i)} aria-label={`Remove page ${i + 1}`}><X aria-hidden className="h-4 w-4" /><span>Remove</span></button>
                  </div>
                )}
              </li>
            ))}
            {editing && n < MAX && (
              <li>
                <div {...getRootProps()} className={`hw-page-add ${isDragActive ? 'is-drag' : ''}`}>
                  <input {...getInputProps()} aria-label={`Add page ${n + 1} of your answer`} />
                  <ImagePlus aria-hidden className="h-6 w-6" />
                  <span className="font-semibold">Add page {n + 1}</span>
                  <span className="text-xs">{ws ? 'the next page of your worksheet' : 'only if your answer carries on'}</span>
                  <span className="text-xs opacity-70">{MAX - n} more {MAX - n === 1 ? 'page' : 'pages'} can fit</span>
                </div>
              </li>
            )}
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            {editing && (
              <button type="button" className="hw-go" onClick={() => void sendHomework()}>
                <PencilLine aria-hidden className="h-5 w-5" />
                <span className="flex flex-col items-start leading-tight">
                  <span>{ws ? 'Check my worksheet' : 'Check my homework'}</span>
                  <span className="hw-go-sub">{ws ? `${price > 0 ? `${rupees(price)} a question, at most ${rupees(price * WORKSHEET_QUESTIONS)}` : 'Free for now'} · Q1 to Q3` : <>{price > 0 ? rupees(price) : 'Free for now'} · {n > 1 ? `all ${n} pages, one price` : 'your AI teacher marks it'}</>}</span>
                </span>
              </button>
            )}
            <button type="button" className="hw-act" onClick={clearHomework}><ImagePlus aria-hidden className="h-4 w-4" /> {h.phase === 'result' ? 'Check another answer' : 'Start again'}</button>
            {h.phase === 'result' && h.row?.report && !isWorksheet(h.row.report) && <button type="button" className="hw-act" onClick={() => openHomeworkReport(true)}><BookOpen aria-hidden className="h-4 w-4" /> Open the report again</button>}
          </div>
        </div>
      ) : locked ? (
        <button type="button" onClick={() => hasCredits(task, h.worksheet ? 'check your worksheet' : 'check your homework')} className="mt-3 flex w-full flex-col items-center rounded-md border-2 border-dashed border-pencil/40 bg-white/30 px-4 py-5 text-sm">
          <Lock aria-hidden className="h-6 w-6 text-pencil" />
          <span className="mt-1 font-semibold text-pencil">Locked: no credits</span>
          <span className="text-xs text-ink-faint">A homework check costs {rupees(price)}</span>
        </button>
      ) : (
        <div {...getRootProps()} className={`mt-3 flex cursor-pointer flex-col items-center rounded-md border-2 border-dashed px-4 py-5 text-center text-sm transition ${isDragActive ? 'border-image bg-image/10' : 'border-image/35 bg-white/40 hover:border-image'}`}>
          <input {...getInputProps()} aria-label="Upload photos of your homework: page 1 first, up to 3 pages" />
          <FileImage aria-hidden className="h-6 w-6 text-ink-faint" />
          <span className="mt-1">{h.phase === 'preparing' ? 'Getting your pages ready…' : <>Drop page 1 of your {ws ? 'worksheet' : 'homework'} or <span className="underline">choose photos</span></>}</span>
          <span className="text-xs text-ink-faint">Up to {MAX} pages · PNG, JPEG or WebP{price > 0 ? ` · checking costs ${rupees(price)} · unreadable or non-science photos are free` : ' · free for now'}</span>
        </div>
      )}
      {h.note && <p role={h.note.kind === 'error' ? 'alert' : 'status'} className={`mt-2 font-hand ${h.note.kind === 'error' ? 'text-pencil' : 'text-image'}`}>{h.note.text}</p>}
      {/* a worksheet (owner 2026-12-19): a result card with each question; a question's report opens as the usual book */}
      {(() => {
        const row = h.viewing ?? (h.phase === 'result' ? h.row : null);
        if (row && isWorksheet(row.report)) {
          const item = h.openQ != null ? row.report.items.find((x) => x.no === h.openQ) : null;
          return <>
            <WorksheetCard row={row} sheet={row.report} saved={!!h.viewing} />
            {item?.report && <HomeworkReportView key={`${row.id}-${item.no}`} report={item.report} teacherId={null} date={row.created_at} />}
          </>;
        }
        if (h.viewing?.report && !isWorksheet(h.viewing.report)) return <HomeworkReportView key={h.viewing.id} report={h.viewing.report} teacherId={h.viewing.teacher} date={h.viewing.created_at} />;
        if (h.open && h.row?.report && !isWorksheet(h.row.report)) return <HomeworkReportView key={h.row.id} report={h.row.report} teacherId={h.row.teacher} date={h.row.created_at} />;
        return null;
      })()}
      <HomeworkShelf />
    </div>
  );
}

// ---------------------------------------------------------------- the writing clock
// The report is an open BOOK (owner 2026-12-12: "book style, page turn, no scrolling"): two pages side by side on wide
// screens (one page on phones), turned with ◀ ▶ / arrow keys. The report is cut into small UNITS (a heading travels with
// its first line); a hidden page measures every unit and they are packed onto as many pages as they need, so a page never
// scrolls. The teacher writes the pages on screen; turning early shows the earlier pages complete.
interface Seg { start: number; text: string }
interface Range { start: number; end: number }
/** newPage: this unit always starts a new page (owner 2026-12-19: 'Marks, point by point' opens a page) */
interface Unit { key: string; pieces: [string, string | null | undefined][]; el: ReactNode; newPage?: boolean }
interface Script { map: Map<string, Seg>; total: number; unit: Range[]; marksEnd: number }
const WriteCtx = createContext<{ script: Script; t: number }>({ script: { map: new Map(), total: 0, unit: [], marksEnd: 0 }, t: 0 });
const CPS = 85; // characters a second
const PAUSE = 14; // a short breath between pieces
const TURN_MS = 850; // one page turn

function pointNote(p: HwReport['points'][number]): string {
  const second = p.secondOpinion === 'agreed' ? ' Double-checked by a second examiner.' : p.secondOpinion === 'unavailable' && p.unsure ? ' (I was not fully sure I read this right.)' : '';
  if (p.awarded > 0) return `${p.evidence ? `“${p.evidence}”` : 'Shown'}${p.where ? ` (${p.where})` : ''}.${p.half && p.awarded < p.marks ? ` Half a mark: you left out ${p.lacks}.` : ''}${second}`;
  if (p.refused === 'code found a mistake on that line') return `${p.why || 'The working on this line has a mistake.'} The calculator check agrees.`;
  if (p.refused === 'crossed out') return 'This part is crossed out, so it cannot earn the mark.';
  if (p.refused === 'second examiner did not find it') return `${p.why ? `${p.why} ` : ''}A second examiner could not find it clearly on your page.`;
  return p.why || 'This is not on your page yet.';
}

function buildScript(units: Unit[], r: HwReport): Script {
  const map = new Map<string, Seg>();
  let t = 0;
  const unit = units.map((u) => {
    const start = t;
    for (const [id, raw] of u.pieces) {
      const text = raw?.trim();
      if (text) { map.set(id, { start: t, text }); t += text.length + PAUSE; }
    }
    return { start, end: t };
  });
  const last = r.points[r.points.length - 1];
  const lastSeg = last ? map.get(`pw${last.id}`) ?? map.get(`p${last.id}`) : undefined;
  return { map, total: t, unit, marksEnd: lastSeg ? lastSeg.start + lastSeg.text.length : 0 };
}

function Ink({ id, className }: { id: string; className?: string }) {
  const { script, t } = useContext(WriteCtx);
  const seg = script.map.get(id);
  const v = seg ? Math.max(0, Math.min(seg.text.length, Math.floor(t - seg.start))) : 0;
  const writing = !!seg && v > 0 && v < seg.text.length;
  if (!seg || v === 0) return null;
  return <span className={className}>{seg.text.slice(0, v)}{writing && <Pencil aria-hidden className="hw-caret" />}</span>;
}
/** true once the writing has reached this piece (headings, ticks and boxes appear then) */
function useReached(id: string) {
  const { script, t } = useContext(WriteCtx);
  const seg = script.map.get(id);
  return !!seg && t >= seg.start;
}
function Show({ when, children }: { when: string; children: ReactNode }) {
  return useReached(when) ? <>{children}</> : null;
}
function Head({ first, title }: { first: string; title: string }) {
  return useReached(first) ? <h2 className="hw-h2">{title}</h2> : null;
}
function Mark({ ok, half = false }: { ok: boolean; half?: boolean }) {
  return (
    <span className="hw-mark" aria-label={half ? 'half a mark' : ok ? 'correct' : 'not earned'}>
      <svg viewBox="0 0 24 24" className={half ? 'hw-half' : ok ? 'hw-good' : 'hw-bad'} stroke="currentColor">
        {ok ? <path pathLength={1} d="M4 13 L10 19 L20 5" /> : <path pathLength={1} d="M5 5 L19 19 M19 5 L5 19" />}
      </svg>
    </span>
  );
}
function MarksCircle({ r }: { r: HwReport }) {
  return (
    <div className="hw-marks" aria-label={`${r.marks} out of ${r.totalMarks} marks`}>
      <svg viewBox="0 0 92 92"><circle pathLength={1} cx="46" cy="46" r="40" /></svg>
      <span>{r.marks}/{r.totalMarks}</span>
    </div>
  );
}
function MarksHead({ r, first }: { r: HwReport; first: string }) {
  const { script, t } = useContext(WriteCtx);
  const reached = useReached(first);
  if (!reached) return null;
  return (
    <div className="hw-marks-head">
      <h2 className="hw-h2 !mt-0">Marks, point by point</h2>
      {t >= script.marksEnd ? <MarksCircle r={r} /> : <div className="hw-marks hw-marks-wait">marks when<br />I finish</div>}
    </div>
  );
}
function PointRow({ p }: { p: HwReport['points'][number] }) {
  if (!useReached(`p${p.id}`)) return null;
  const ok = p.awarded > 0;
  const half = ok && p.awarded < p.marks;
  const tone = half ? 'hw-half' : ok ? 'hw-good' : 'hw-bad';
  return (
    <div className="hw-point">
      <Mark ok={ok} half={half} />
      <p>
        <Ink id={`p${p.id}`} className={tone} />
        {p.source === 'teacher'
          ? <span className="hw-source hw-source-teacher">Teacher’s point</span>
          : <span className="hw-source hw-source-ncert"><BookOpen aria-hidden className="h-3.5 w-3.5" /> {p.cite ?? 'NCERT'}</span>}
        <Ink id={`pw${p.id}`} className="hw-comment hw-teach" />
      </p>
      <span className={`hw-score ${tone}`}>{half ? '½' : p.awarded}/{p.marks}</span>
    </div>
  );
}
function EndResult({ r, teacher }: { r: HwReport; teacher: ReturnType<typeof teacherForSubject> }) {
  const { script, t } = useContext(WriteCtx);
  if (t < script.total) return null;
  const cite = r.citations.map((c) => `NCERT Ch ${c.chapterNumber ?? '?'} · p. ${c.pages}`).join('; ');
  return (
    <section className="hw-end">
      <h2 className="hw-h2">Your result</h2>
      <div className="flex items-center gap-4">
        <MarksCircle r={r} />
        <div className="hw-sign">
          <TeacherAvatar teacher={teacher.id} size={40} />
          <span>{teacher.title}<br /><span className="hw-meta">your AI teacher</span></span>
        </div>
      </div>
      <p className="hw-meta mt-2">
        {cite ? `Marking points from your textbook: ${cite}. ` : ''}Practice marks by an AI teacher; marks are counted by code from the points above. Ask your school teacher if you are unsure.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="hw-btn" onClick={() => closeHomeworkReport()}>Check another answer</button>
        <button type="button" className="hw-btn hw-btn-main" onClick={() => closeHomeworkReport()}>Close the book</button>
      </div>
    </section>
  );
}

/** The report cut into units, in writing order. A section heading always sits in its first unit (never alone at a page foot). */
function buildUnits(r: HwReport, teacher: ReturnType<typeof teacherForSubject>, date: string): Unit[] {
  const U: Unit[] = [];
  const stepOf = (n: number) => r.feedback.steps.find((s) => s.line === n);
  U.push({
    key: 'q', pieces: [['q', r.question]],
    el: (
      <>
        <header className="hw-head">
          <p className="hw-title">Homework Report</p>
          <p className="hw-meta">
            <span className="hw-chip" style={{ background: SUBJECT_COLOR[r.subject] }}>{r.subject[0].toUpperCase() + r.subject.slice(1)}</span>
            <span>{new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </p>
          <div className="hw-meta"><TeacherAvatar teacher={teacher.id} size={34} /> Marked by {teacher.title} <span className="hw-ai-pill">AI teacher</span></div>
        </header>
        <Head first="q" title="The question" />
        <p><Ink id="q" /></p>
      </>
    ),
  });
  const manyPages = (r.pages ?? 1) > 1;
  const answerLines = r.lines.filter((l) => !l.isQuestion);
  answerLines.forEach((l, i) => {
    const s = stepOf(l.n);
    // an answer over more photos (2026-12-19): a small 'Page 2' mark where each page starts
    const newPage = manyPages && l.page != null && (i === 0 || answerLines[i - 1].page !== l.page);
    const tone = l.struck || s?.verdict === 'crossed_out' ? 'hw-struck' : s?.verdict === 'mistake' ? 'hw-bad' : s?.verdict === 'good' ? 'hw-good' : '';
    U.push({
      key: `l${l.n}`, pieces: [[`l${l.n}`, l.text], [`lc${l.n}`, s?.comment]],
      el: (
        <>
          {i === 0 && <Head first={`l${l.n}`} title={manyPages ? 'What I read on your pages' : 'What I read on your page'} />}
          {newPage && <Show when={`l${l.n}`}><span className="hw-page-mark">Page {l.page}</span></Show>}
          <p><span className="hw-n">{l.n}</span><Ink id={`l${l.n}`} className={`${tone} ${l.unsure ? 'hw-unsure' : ''}`} /><Ink id={`lc${l.n}`} className="hw-comment hw-teach" /></p>
        </>
      ),
    });
  });
  r.feedback.steps.filter((s) => s.line == null && !s.labelId && s.verdict === 'missing').forEach((s, i) => {
    U.push({ key: `ms${i}`, pieces: [[`ms${i}`, s.comment]], el: <p className="hw-bad"><Ink id={`ms${i}`} /></p> });
  });
  r.points.forEach((p, i) => {
    U.push({
      key: `p${p.id}`, pieces: [[`p${p.id}`, p.text], [`pw${p.id}`, pointNote(p)]], newPage: i === 0,
      el: <>{i === 0 && <MarksHead r={r} first={`p${p.id}`} />}<PointRow p={p} /></>,
    });
  });
  r.diagram.labels.forEach((lb, i) => {
    U.push({
      key: `lb${lb.id}`, pieces: [[`lb${lb.id}`, lb.text], [`lbw${lb.id}`, lb.why || r.feedback.steps.find((s) => s.labelId === lb.id)?.comment]],
      el: (
        <>
          {i === 0 && <Head first={`lb${lb.id}`} title="Your diagram labels" />}
          <Show when={`lb${lb.id}`}>
            <div className="hw-point">
              {lb.correctPlace === null ? <span /> : <Mark ok={lb.correctPlace} />}
              <p><Ink id={`lb${lb.id}`} className={lb.correctPlace === false ? 'hw-bad' : 'hw-good'} /><Ink id={`lbw${lb.id}`} className="hw-comment hw-teach" /></p>
              <span />
            </div>
          </Show>
        </>
      ),
    });
  });
  r.diagram.issues.forEach((x, i) => {
    U.push({
      key: `di${i}`, pieces: [[`di${i}`, x]],
      el: <>{i === 0 && r.diagram.labels.length === 0 && <Head first="di0" title="Your diagram" />}<p className="hw-bad"><Ink id={`di${i}`} /></p></>,
    });
  });
  // Where you lost marks + ideas you missed (owner 2026-12-19): made by CODE from the points, so they always match the marks
  const lost = r.lostMarks ?? [];
  if (lost.length) {
    U.push({
      key: 'lm', pieces: lost.map((x, i) => [`lm${i}`, x.reason] as [string, string]),
      el: (
        <Show when="lm0">
          <h2 className="hw-h2">Where you lost marks</h2>
          <div className="hw-box hw-box-bad">
            {lost.map((x, i) => <p key={i} className="hw-lost"><Show when={`lm${i}`}><span className="hw-lost-n">−{x.lost === 0.5 ? '½' : x.lost}</span></Show><Ink id={`lm${i}`} /></p>)}
          </div>
        </Show>
      ),
    });
  }
  const missed = r.missingIdeas ?? [];
  if (missed.length) {
    U.push({
      key: 'mi', pieces: missed.map((x, i) => [`mi${i}`, x.text] as [string, string]),
      el: (
        <Show when="mi0">
          <h2 className="hw-h2">Ideas you missed</h2>
          <ul className="hw-list">
            {missed.map((x, i) => (
              <li key={i}><Ink id={`mi${i}`} className="hw-bad" />
                <Show when={`mi${i}`}>{x.cite ? <span className="hw-source hw-source-ncert"><BookOpen aria-hidden className="h-3.5 w-3.5" /> {x.cite}</span> : <span className="hw-source hw-source-teacher">Teacher’s point</span>}</Show>
              </li>
            ))}
          </ul>
        </Show>
      ),
    });
  }
  // Watch out (owner 2026-12-19): wrong sentences that cost no mark (extra writing, e.g. 'the small intestine makes bile')
  const watch = (r.feedback.watchOut ?? []).filter((x) => x.trim());
  if (watch.length) {
    U.push({
      key: 'wo', pieces: watch.map((x, i) => [`wo${i}`, x] as [string, string]),
      el: (
        <Show when="wo0">
          <h2 className="hw-h2">Watch out</h2>
          <div className="hw-box hw-box-watch">{watch.map((_, i) => <p key={i}><Ink id={`wo${i}`} className="hw-half" /></p>)}</div>
        </Show>
      ),
    });
  }
  const fw = r.firstWrongStep;
  if (fw) {
    U.push({
      key: 'fw', pieces: [['fw1', fw.wrote], ['fw2', fw.shouldBe], ['fw3', fw.why]],
      el: (
        <Show when="fw1">
          <h2 className="hw-h2">Your first wrong step</h2>
          <div className="hw-box hw-box-bad">
            <p className="hw-h3">You wrote{fw.line != null ? ` (line ${fw.line})` : ''}</p>
            <p><Ink id="fw1" className="hw-struck" /></p>
            {fw.shouldBe && <><p className="hw-h3">It should be</p><p><Ink id="fw2" className="hw-good" /></p></>}
            <p><Ink id="fw3" className="hw-teach" /></p>
            {fw.confirmedByCode && <Show when="fw3"><p className="hw-meta">✓ Checked by our calculator, not only by the AI.</p></Show>}
          </div>
        </Show>
      ),
    });
  }
  U.push({
    key: 'ov', pieces: [['ov', r.feedback.overall], ['me', r.feedback.mistakeExplained]],
    el: <Show when="ov"><h2 className="hw-h2">Teacher’s explanation</h2><div className="hw-box hw-box-teach"><p><Ink id="ov" className="hw-teach" /></p><p><Ink id="me" className="hw-teach" /></p></div></Show>,
  });
  if (r.feedback.correctWorking.length) {
    U.push({
      key: 'cw', pieces: r.feedback.correctWorking.map((c, i) => [`cw${i}`, c] as [string, string]),
      el: <Show when="cw0"><h2 className="hw-h2">The correct way</h2><div className="hw-box hw-box-good">{r.feedback.correctWorking.map((_, i) => <p key={i}><Ink id={`cw${i}`} className="hw-good" /></p>)}</div></Show>,
    });
  }
  const tips = (r.feedback.nextTime ?? []).filter((x) => x.trim());
  if (tips.length) {
    U.push({
      key: 'nt', pieces: tips.map((x, i) => [`nt${i}`, x] as [string, string]),
      el: <Show when="nt0"><h2 className="hw-h2">To get full marks next time</h2><ul className="hw-list hw-list-tips">{tips.map((_, i) => <li key={i}><Ink id={`nt${i}`} className="hw-teach" /></li>)}</ul></Show>,
    });
  }
  U.push({ key: 'ck', pieces: [['ck', r.feedback.checkYourself]], el: <><Head first="ck" title="Check yourself next time" /><p><Ink id="ck" className="hw-teach" /></p></> });
  U.push({ key: 'cn', pieces: [['cn', r.feedback.conceptNote]], el: <><Head first="cn" title="The science behind it" /><p><Ink id="cn" className="hw-teach" /></p></> });
  const ph = [r.feedback.photoNote, r.feedback.unclearWords.length ? `Please check these words I was not sure of: ${r.feedback.unclearWords.join(', ')}.` : ''].filter(Boolean).join(' ');
  U.push({ key: 'ph', pieces: [['ph', ph]], el: <><Head first="ph" title="About your photo" /><p><Ink id="ph" className="hw-teach" /></p></> });
  U.push({ key: 'end', pieces: [], el: <EndResult r={r} teacher={teacher} /> });
  return U;
}

function Page({ units, idx, side, num }: { units: Unit[]; idx: number[] | null; side: 'left' | 'right'; num: number }) {
  return (
    <div className={`hw-page hw-page-${side}`}>
      {idx ? idx.map((i) => <div key={units[i].key} className="hw-unit">{units[i].el}</div>) : <p className="hw-blank">Space for your own notes ✎</p>}
      {idx && <span className="hw-pno">{num}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- the report (an open book)
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 900px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

function HomeworkReportView({ report: r, teacherId, date }: { report: HwReport; teacherId: string | null; date: string }) {
  const teacher = teacherId ? teacherById(teacherId as never) : teacherForSubject(r.subject);
  const units = useMemo(() => buildUnits(r, teacher, date), [r, teacher, date]);
  const script = useMemo(() => buildScript(units, r), [units, r]);
  const wide = useWide();

  // pack the units onto pages: a hidden page measures each unit, a new page starts when the next one would not fit
  const spreadRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([units.map((_, i) => i)]);
  useLayoutEffect(() => {
    const m = measureRef.current;
    const sp = spreadRef.current;
    if (!m || !sp) return;
    const pack = () => {
      const cs = getComputedStyle(m);
      const room = m.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const out: number[][] = [];
      let cur: number[] = [];
      let used = 0;
      Array.from(m.children).forEach((c, i) => {
        const h = (c as HTMLElement).offsetHeight;
        if (cur.length && (used + h > room || units[i]?.newPage)) { out.push(cur); cur = []; used = 0; }
        cur.push(i);
        used += h;
      });
      if (cur.length) out.push(cur);
      setPages((prev) => (JSON.stringify(prev) === JSON.stringify(out) ? prev : out));
    };
    pack();
    void document.fonts?.ready.then(pack);
    const ro = new ResizeObserver(pack);
    ro.observe(sp);
    return () => ro.disconnect();
  }, [units, wide]);

  // a view = what is on screen: two pages side by side (wide) or one page (phones)
  const views = useMemo(() => {
    const ids = pages.map((_, i) => i);
    if (!wide) return ids.map((i) => [i] as (number | null)[]);
    const out: (number | null)[][] = [];
    for (let i = 0; i < ids.length; i += 2) out.push([i, i + 1 < ids.length ? i + 1 : null]);
    return out;
  }, [pages, wide]);
  const [at, setAt] = useState(0);
  const [turn, setTurn] = useState<{ dir: 'fwd' | 'back'; from: number } | null>(null);
  const view = Math.min(at, views.length - 1);

  // the clock: write the pages on screen, from where this view starts (earlier pages stay complete)
  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const setClock = (v: number) => { tRef.current = v; setT(v); };
  const shownUnits = views[view].flatMap((p) => (p === null ? [] : pages[p] ?? []));
  const goalStart = shownUnits.length ? script.unit[shownUnits[0]].start : 0;
  const goalEnd = shownUnits.length ? script.unit[shownUnits[shownUnits.length - 1]].end : 0;
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setClock(script.total); return; }
    const from = Math.max(tRef.current, goalStart);
    if (from >= goalEnd) { if (from !== tRef.current) setClock(from); return; }
    setClock(from);
    let raf = 0;
    const begin = performance.now() + (turn ? TURN_MS : 250);
    const step = (now: number) => {
      const next = Math.min(goalEnd, from + (Math.max(0, now - begin) / 1000) * CPS);
      if (tRef.current > next) return; // "Show all at once" jumped ahead: stop writing
      setClock(next);
      if (next < goalEnd) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // the turn flag is read only when a view starts; it must not restart the clock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script, goalStart, goalEnd]);

  const go = (dir: 'fwd' | 'back') => {
    if (turn) return;
    const next = view + (dir === 'fwd' ? 1 : -1);
    if (next < 0 || next >= views.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setAt(next); return; }
    setTurn({ dir, from: view });
    setAt(next);
    window.setTimeout(() => setTurn(null), TURN_MS);
  };
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeHomeworkReport();
      else if (e.key === 'ArrowRight') goRef.current('fwd');
      else if (e.key === 'ArrowLeft') goRef.current('back');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const allWritten = t >= script.total;
  const viewWritten = t >= goalEnd;
  const cur = views[view];
  const old = turn ? views[turn.from] ?? null : null;
  const P = (p: number | null, side: 'left' | 'right') => <Page units={units} idx={p === null ? null : pages[p] ?? null} side={side} num={(p ?? 0) + 1} />;
  const label = wide
    ? `Pages ${(cur[0] ?? 0) + 1}${cur[1] !== null ? `–${(cur[1] ?? 0) + 1}` : ''} of ${pages.length}`
    : `Page ${view + 1} of ${pages.length}`;

  return createPortal(
    <div className="hw-overlay" role="dialog" aria-modal="true" aria-label="Your homework report" onClick={(e) => { if (e.target === e.currentTarget) closeHomeworkReport(); }}>
      <WriteCtx.Provider value={{ script, t }}>
        <div className={`hw-book ${wide ? 'hw-book-wide' : 'hw-book-narrow'}`}>
          <div ref={spreadRef} className="hw-spread">
            {/* the measuring page: every unit fully written, never seen */}
            <WriteCtx.Provider value={{ script, t: script.total }}>
              <div ref={measureRef} className="hw-page hw-page-left hw-measure" aria-hidden>
                {units.map((u) => <div key={u.key} className="hw-unit">{u.el}</div>)}
              </div>
            </WriteCtx.Provider>
            {wide ? (
              <>
                {/* under the turning leaf: forward = old left + new right, back = new left + old right */}
                {P(turn?.dir === 'fwd' && old ? old[0] : cur[0], 'left')}
                {P(turn?.dir === 'back' && old ? old[1] : cur[1], 'right')}
                {turn && old && (
                  <div className={`hw-leaf hw-leaf-${turn.dir}`} aria-hidden>
                    {turn.dir === 'fwd' ? (
                      <><div className="hw-face">{P(old[1], 'right')}</div><div className="hw-face hw-face-back">{P(cur[0], 'left')}</div></>
                    ) : (
                      <><div className="hw-face">{P(old[0], 'left')}</div><div className="hw-face hw-face-back">{P(cur[1], 'right')}</div></>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div key={view} className={turn?.dir === 'back' ? 'page-turn-back hw-one' : turn ? 'page-turn-fwd hw-one' : 'hw-one'}>
                {P(cur[0], 'right')}
              </div>
            )}
          </div>
        </div>
        <nav className="hw-nav" aria-label="Turn the pages">
          <button type="button" className="hw-turn" onClick={() => go('back')} disabled={view === 0 || !!turn} aria-label="Previous page"><ChevronLeft className="h-5 w-5" /></button>
          <span className="hw-nav-label">{label}</span>
          <button type="button" className={`hw-turn ${viewWritten && view < views.length - 1 && !turn ? 'hw-turn-ready' : ''}`} onClick={() => go('fwd')} disabled={view >= views.length - 1 || !!turn} aria-label="Next page"><ChevronRight className="h-5 w-5" /></button>
          {!allWritten && <button type="button" className="hw-btn hw-btn-light" onClick={() => setClock(script.total)}>Show all at once</button>}
          <button type="button" className="hw-close" onClick={() => closeHomeworkReport()}><X aria-hidden className="h-4 w-4" /> Close</button>
        </nav>
      </WriteCtx.Provider>
    </div>,
    document.body,
  );
}
