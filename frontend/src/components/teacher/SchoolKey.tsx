'use client';

// Teacher page "Other schools" (owner 2026-12-21): a question paper from another school -> a checked answer key.
// Left = the paper under the scan light, then the questions; right = the steps, the list to confirm, then the answers.
// The finished key is a book: both pages turn together. Nothing is saved (lib/school-key-store.ts).
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, FileUp, Image as PictureIcon, LoaderCircle, PenLine, Plus, Printer, ScanLine, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react';
import { usePreview } from '@/components/book/page-context';
import { chemText } from '@/lib/chem-text';
import { TeacherGate } from '@/components/sections/Teacher';
import { bohrDots, classLabel, keyPages, keyParts, marksWord, printKey, showMarks, SITE, waiting, withoutPicture, type Bohr, type KeyHeading, type KeyItem } from '@/lib/school-key';
import {
  approveKey, clearSchoolKey, goToKeyPage, goToQuestion, markPrinted, pickPaper, readPaper, saveAnswer, schoolKey, setHead, setQuestionMarks, writeKey,
} from '@/lib/school-key-store';
import { dotCaption, dotDiagramSvg, ionicOf } from '@/lib/dot-diagram';
import { equationPieces } from '@/lib/equation';
import { useStore } from '@/lib/store';
import './school-key.css';

const plain = (t: string) => t;
/** Formulas get their small numbers (CO₂) on chemistry papers only: in Physics V2 and R1 stay as they are. */
const textFor = (head: KeyHeading | null) => (/chem/i.test(head?.subject ?? '') ? chemText : plain);

/** A sentence of the key: formulas with small numbers, and equations with a real arrow (chemistry papers only). */
function Txt({ t, fmt }: { t: string; fmt: (t: string) => string }) {
  if (fmt !== chemText) return <>{t}</>;
  return <>{equationPieces(t).map((p, i) => (typeof p === 'string' ? fmt(p) : (
    <span key={i} className="sk-eq">{fmt(p.left)}<span className="sk-eq-arrow"><small>{p.over}</small><span className="sr-only"> gives </span></span>{fmt(p.right)}</span>
  )))}</>;
}

export function SchoolKeyLeft() {
  return <TeacherGate title="Other schools"><LeftPage /></TeacherGate>;
}
export function SchoolKeyRight() {
  return <TeacherGate title="Answer key"><RightPage /></TeacherGate>;
}

function LeftPage() {
  const { phase, printed } = useStore(schoolKey);
  const preview = usePreview();
  // the paper and the key exist only in this tab: the browser asks before a finished, unprinted key is closed
  const risky = !preview && (phase === 'solving' || (phase === 'key' && !printed));
  useEffect(() => {
    if (!risky) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [risky]);
  return phase === 'key' ? <QuestionsPage /> : <PaperPage />;
}

function RightPage() {
  const { phase } = useStore(schoolKey);
  return <div className="sk-right">{phase === 'key' ? <AnswersPage /> : phase === 'confirm' ? <ConfirmPage /> : <StepsPage />}</div>;
}

// ------------------------------------------------------------------------------------------------------------ the paper
function PaperPage() {
  const { phase, files, error } = useStore(schoolKey);
  const preview = usePreview();
  const still = useReducedMotion();
  const busy = phase === 'reading' || phase === 'solving';
  return (
    <div>
      <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-tight outline-none">Answer key</h1>
      <div aria-hidden className="deco-rule mt-3" />
      <p className="mt-3 text-ink-soft">For a question paper from another school. Choose one PDF, or up to 6 photos of the pages in order.</p>
      <div className="sk-actions">
        <label className={clsx('sk-btn', busy && 'sk-off')}>
          <FileUp size={16} aria-hidden /> {files.length ? 'Change the paper' : 'Choose the paper'}
          <input type="file" accept="application/pdf,image/*" multiple className="sr-only" disabled={busy}
            onChange={(e) => { void pickPaper(e.target.files); e.target.value = ''; }} />
        </label>
        {files.length > 0 && phase === 'idle' && <button type="button" className="sk-btn sk-solid" onClick={() => void readPaper()}><ScanLine size={16} aria-hidden /> Scan the paper</button>}
        {files.length > 0 && !busy && <button type="button" className="sk-link" onClick={clearSchoolKey}>Clear</button>}
      </div>
      {error && <p role="alert" className="sk-error">{error}</p>}
      <p className="sk-private"><ShieldCheck size={15} aria-hidden /> We do not save the paper or the key: they stay in this tab until you close it. The AI service we use keeps its logs for 7 days.</p>

      {files.length > 0 && !preview && (
        <motion.div key={files[0].url.slice(0, 80)} className={clsx('sk-sheet', busy && 'sk-live')}
          initial={{ opacity: 0, y: 24, rotate: -2 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 18 }}>
          {files.map((f, i) => (f.pdf
            ? <iframe key={i} title={f.name} src={`${f.url}#toolbar=0&navpanes=0&view=FitH`} className="sk-paper" />
            // eslint-disable-next-line @next/next/no-img-element -- the teacher's own photo, in memory
            : <img key={i} src={f.url} alt={`Page ${i + 1}`} className="sk-paper sk-photo" />))}
          <AnimatePresence>
            {busy && (
              <motion.div className="sk-over" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="sk-grid" />
                {!still && (
                  <motion.div className="sk-beam" initial={{ top: '0%' }} animate={{ top: ['0%', '100%'] }}
                    transition={{ duration: 2.2, ease: 'easeInOut', repeat: Infinity, repeatType: 'reverse' }} />
                )}
                <i className="sk-corner sk-tl" /><i className="sk-corner sk-tr" /><i className="sk-corner sk-bl" /><i className="sk-corner sk-br" />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------ the steps
function StepsPage() {
  const { phase, batches } = useStore(schoolKey);
  const total = batches.length || 1;
  const solved = batches.filter((b) => b.state === 'checking' || b.state === 'done').length;
  const checked = batches.filter((b) => b.state === 'done').length;
  const solving = phase === 'solving';
  const steps = [
    { label: 'Reading the paper', note: 'Questions, marks and the heading', done: solving, now: phase === 'reading' },
    { label: 'You check the list', note: 'Is every question there?', done: solving, now: false },
    { label: 'Two examiners write the answers', note: 'Neither sees the other’s work', done: solving && solved === total, now: solving && solved < total },
    { label: 'Comparing, then looking for mistakes', note: 'Marks, sums and facts are checked again', done: false, now: solving && solved > 0 },
    { label: 'Your key opens', note: 'You approve it, then print', done: false, now: false },
  ];
  const share = phase === 'reading' ? 0.1 : solving ? 0.3 + 0.7 * ((solved + checked) / (2 * total)) : 0;
  return (
    <>
      <h2 className="font-display text-3xl leading-tight">{phase === 'idle' ? 'What happens' : 'Working on it'}</h2>
      <div aria-hidden className="deco-rule mt-3" />
      <ol className="sk-steps" aria-live="polite">
        {steps.map((s, i) => (
          <li key={s.label} className={clsx(s.now ? 'sk-now' : s.done && 'sk-past')}>
            <span className="sk-dot" aria-hidden>
              {s.done ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}><Check size={14} /></motion.span>
                : s.now ? <LoaderCircle size={14} className="sk-spin" /> : i + 1}
            </span>
            <span>{s.label}<small>{s.note}</small></span>
          </li>
        ))}
      </ol>
      {phase !== 'idle' && (
        <>
          <div className="sk-bar" role="progressbar" aria-label="Answer key" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
            <motion.i animate={{ width: `${share * 100}%` }} transition={{ duration: 0.8 }} />
          </div>
          <p className="mt-3 text-sm text-ink-faint">{phase === 'reading' ? 'A two-page paper takes about 20 seconds to read.' : 'Keep this tab open. A 25-mark paper takes about 40 seconds.'}</p>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------------------------------------------ the list to confirm
const HEAD_FIELDS: { key: Exclude<keyof KeyHeading, 'maxMarks'>; label: string; wide?: boolean }[] = [
  { key: 'school', label: 'School', wide: true }, { key: 'faculty', label: 'Faculty name' }, { key: 'test', label: 'Test' },
  { key: 'subject', label: 'Subject' }, { key: 'className', label: 'Class' }, { key: 'chapter', label: 'Chapter', wide: true },
];

function ConfirmPage() {
  const { head, questions, batches, error } = useStore(schoolKey);
  if (!head) return null;
  const sum = questions.reduce((s, q) => s + q.marks, 0);
  const matches = !head.maxMarks || Math.abs(sum - head.maxMarks) < 0.01;
  const fmt = textFor(head);
  const started = batches.some((b) => b.state === 'done');
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <h2 className="font-display text-3xl leading-tight">Is this right?</h2>
      <div aria-hidden className="deco-rule mt-3" />
      <div className="sk-form">
        {HEAD_FIELDS.map((f) => (
          <label key={f.key} className={clsx(f.wide && 'sk-wide')}>{f.label}
            <input value={head[f.key]} maxLength={200} onChange={(e) => setHead({ [f.key]: e.target.value })} />
          </label>
        ))}
      </div>
      <p className={clsx('sk-sum', matches ? 'sk-sum-ok' : 'sk-sum-bad')}>
        {matches ? <Check size={16} aria-hidden /> : <TriangleAlert size={16} aria-hidden />}
        {questions.length} questions, {showMarks(sum)} marks.{matches ? '' : ` The paper says ${showMarks(head.maxMarks)}: correct the marks below.`}
      </p>
      <ul className="sk-list">
        {questions.map((q) => (
          <li key={q.id}>
            <b>Q{q.id}</b>
            <span title={fmt(q.text)}>{fmt(q.text)}</span>
            <input type="number" min={0} max={100} step={0.5} value={q.marks} disabled={started} aria-label={`Marks for question ${q.id}`} onChange={(e) => setQuestionMarks(q.id, Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
          </li>
        ))}
      </ul>
      <button type="button" className="sk-btn sk-solid mt-4" onClick={() => void writeKey()}><PenLine size={16} aria-hidden /> {error ? 'Try again' : 'Yes, write the key'}</button>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------------------------------------- the key (book)
/** Both pages turn together; each opening starts at the top. */
function Turn({ children }: { children: React.ReactNode }) {
  const { page, dir } = useStore(schoolKey);
  const preview = usePreview();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.closest('.page-scroll')?.scrollTo({ top: 0 }); }, [page]);
  return <div ref={ref} key={page} className={preview ? undefined : dir === 'back' ? 'page-turn-back' : 'page-turn-fwd'}>{children}</div>;
}

function KeyHead({ head, total }: { head: KeyHeading; total: number }) {
  const { approved } = useStore(schoolKey);
  return (
    <header className="sk-head">
      <p className="sk-brand"><b>VigyanVerse AI</b><span>{SITE}</span></p>
      <div className="sk-head-body">
        {head.school && <h1 data-page-heading tabIndex={-1}>{head.school}</h1>}
        <p className="sk-title">Answer key</p>
        <p>{[head.test, head.subject, classLabel(head.className), `${showMarks(head.maxMarks || total)} marks`].filter(Boolean).join(' · ')}</p>
        <p className="sk-facts"><span><b>Chapter:</b> {head.chapter || '-'}</span><span><b>Faculty:</b> {head.faculty || '-'}</span></p>
      </div>
      {approved && <motion.span className="sk-stamp" initial={{ scale: 2.2, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: -9 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>Approved</motion.span>}
    </header>
  );
}

const colour = (i: KeyItem) => (waiting(i) ? 'sk-is-check' : i.teacher === 'edited' ? 'sk-is-edited' : 'sk-is-ok');

function QuestionsPage() {
  const { head, items, page, pictures } = useStore(schoolKey);
  const pages = keyPages(items);
  const shown = pages[page] ?? [];
  const fmt = textFor(head);
  if (!head) return null;
  return (
    <div>
      <KeyHead head={head} total={items.reduce((s, i) => s + i.marks, 0)} />
      <ul className="sk-dots" aria-label="All questions">
        {items.map((i, n) => (
          <li key={i.id}>
            <button type="button" onClick={() => goToQuestion(n)} className={clsx(colour(i), shown.includes(n) && 'sk-here')} aria-current={shown.includes(n) || undefined}
              aria-label={`Question ${i.id}: ${waiting(i) ? 'please check' : i.teacher === 'edited' ? 'changed by you' : 'OK'}`} />
          </li>
        ))}
      </ul>
      <p className="sk-legend"><i className="sk-is-ok" /> OK <i className="sk-is-check" /> Please check <i className="sk-is-edited" /> Changed by you</p>
      <Turn>
        {shown.map((n, k) => {
          const q = items[n];
          const src = pictures[q.id];
          const words = (t: string) => fmt(src ? withoutPicture(t) : t);
          const picture = src && <PaperPicture src={src} words={q.picture} />;
          return (
            <section key={q.id} className="sk-q">
              {q.passage && q.passage !== items[shown[k - 1]]?.passage && <><p className="sk-passage">{words(q.passage)}</p>{picture}</>}
              <div className="sk-q-line"><b>Q{q.id}</b><p><Txt t={src ? withoutPicture(q.question) : q.question} fmt={fmt} /></p><em>{marksWord(q.marks)}</em></div>
              {!q.passage && picture}
              {q.options.length > 0 && <ul>{q.options.map((o) => <li key={o.letter}>({o.letter}) <Txt t={o.text} fmt={fmt} /></li>)}</ul>}
            </section>
          );
        })}
      </Turn>
    </div>
  );
}

function AnswersPage() {
  const { head, items, page, approved, printed, pictures } = useStore(schoolKey);
  const pages = keyPages(items);
  const [leaving, setLeaving] = useState(false);
  const fmt = textFor(head);
  const left = items.flatMap((i, n) => (waiting(i) ? [n] : []));
  // like "Done checking" on a student's paper: approve on the LAST page only, after the whole key was read
  const atEnd = page >= pages.length - 1;
  if (!head) return null;
  const print = () => { printKey(head, items, approved, fmt, pictures); markPrinted(); };
  return (
    <div>
      <div className="sk-top">
        <h2 className="font-display text-3xl leading-tight">Answers</h2>
        <span className="sk-arrows">
          <button type="button" disabled={page === 0} onClick={() => goToKeyPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} aria-hidden /></button>
          <span aria-live="polite">Page {page + 1} of {pages.length}</span>
          <button type="button" disabled={page >= pages.length - 1} onClick={() => goToKeyPage(page + 1)} aria-label="Next page"><ChevronRight size={16} aria-hidden /></button>
        </span>
      </div>
      <div aria-hidden className="deco-rule mt-3" />
      <Turn>{(pages[page] ?? []).map((n, k) => <Answer key={items[n].id} q={items[n]} delay={k * 0.08} fmt={fmt} src={pictures[items[n].id]} />)}</Turn>

      <div className={clsx('sk-finish', approved && 'sk-finish-done')}>
        {approved ? <p><Check size={16} aria-hidden /> Approved on {approved}.</p>
          : left.length ? <p><TriangleAlert size={16} aria-hidden /> {left.length} {left.length === 1 ? 'answer needs' : 'answers need'} your look. <button type="button" className="sk-link" onClick={() => goToQuestion(left[0])}>Go to Q{items[left[0]].id}</button></p>
            : atEnd ? <p><Check size={16} aria-hidden /> Nothing left to check. If you have read every page, approve the key.</p>
              : <p>Read every page. You approve the key on the last page. <button type="button" className="sk-link" onClick={() => goToKeyPage(page + 1)}>Next page</button></p>}
        {(atEnd || approved) && <div className="sk-actions">
          {!approved && <button type="button" className="sk-btn sk-solid" disabled={left.length > 0} onClick={approveKey}><ShieldCheck size={16} aria-hidden /> Approve the key</button>}
          <button type="button" className={clsx('sk-btn', approved && 'sk-solid')} onClick={print}><Printer size={16} aria-hidden /> {approved ? 'Print / Save as PDF' : 'Print a draft'}</button>
          {!leaving && <button type="button" className="sk-link" onClick={() => (printed ? clearSchoolKey() : setLeaving(true))}>New paper</button>}
        </div>}
        {leaving && (atEnd || approved) && (
          <p className="sk-leave" role="alert">You have not printed this key or saved it as a PDF yet. A new paper will remove it.
            <button type="button" className="sk-link" onClick={() => setLeaving(false)}>Go back to the key</button>
            <button type="button" className="sk-link" onClick={clearSchoolKey}>Remove it and start a new paper</button>
          </p>
        )}
      </div>
    </div>
  );
}

const Cite = ({ text }: { text: string | null }) => (text ? <span className="sk-ncert">{text}</span> : null);

/** The picture printed on the school's paper, cut out of the PDF. */
const PaperPicture = ({ src, words }: { src: string; words?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element -- a data URL made in this tab
  <img className="sk-paper-pic" src={src} alt={words || 'The picture printed on the paper'} />
);

function Answer({ q, delay, fmt, src }: { q: KeyItem; delay: number; fmt: (t: string) => string; src?: string }) {
  const [editing, setEditing] = useState(false);
  const right = q.options.find((o) => o.letter.toLowerCase().includes(q.option))?.text ?? '';
  const ionic = ionicOf(q);
  return (
    <motion.section className={clsx('sk-a', colour(q))} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + delay }}>
      <div className="sk-a-head">
        <b>Q{q.id}</b>
        <span className="sk-tag">{waiting(q) ? 'Please check' : q.teacher === 'edited' ? 'Changed by you' : q.teacher ? 'Seen by you' : 'OK'}</span>
        {!editing && <button type="button" className="sk-link" onClick={() => setEditing(true)}><PenLine size={13} aria-hidden /> Change</button>}
      </div>
      {editing ? <EditAnswer q={q} close={() => setEditing(false)} /> : (
        <>
          {q.type === 'mcq'
            ? <><p className="sk-right-answer"><b>({q.option || '?'})</b> <Txt t={right} fmt={fmt} /> <Cite text={q.cite} /></p>{q.why && <p className="sk-why"><b>Why:</b> <Txt t={q.why} fmt={fmt} /></p>}</>
            : <ul>{keyParts(q.points).map((g, n) => (
              g.part && g.lines.length > 1
                ? <li key={n} className="sk-part"><b className="sk-part-no">({g.part})</b><ul>{g.lines.map((l, i) => <li key={i}><span>{l.sub && <b className="sk-sub">({l.sub})</b>}<Txt t={l.text} fmt={fmt} /> <Cite text={l.cite} /></span><em>{showMarks(l.marks)}</em></li>)}</ul></li>
                : g.lines.map((l, i) => <li key={`${n}-${i}`}><span>{g.part && i === 0 && <b className="sk-part-no">({g.part})</b>}<Txt t={l.text} fmt={fmt} /> <Cite text={l.cite} /></span><em>{showMarks(l.marks)}</em></li>)
            ))}</ul>}
          {q.bohr ? <BohrDrawing b={q.bohr} /> : ionic.length > 0 ? ionic.map((c) => (
            <figure key={dotCaption(c)} className="sk-dots-pic">
              {/* our own SVG, built from numbers and element symbols only */}
              <div dangerouslySetInnerHTML={{ __html: dotDiagramSvg(c) }} />
              <figcaption>{dotCaption(c)}</figcaption>
            </figure>
          )) : q.diagram && <p className="sk-why"><b>Diagram:</b> {fmt(q.diagram)}</p>}
          {src ? <figure className="sk-from-paper"><figcaption><PictureIcon size={13} aria-hidden /> From the picture on the paper</figcaption><PaperPicture src={src} words={q.picture} /></figure>
            : q.picture && <p className="sk-picture"><PictureIcon size={13} aria-hidden /><span><b>From the picture:</b> {fmt(q.picture)}</span></p>}
          {waiting(q) && (
            <div className="sk-note">
              <p><Txt t={q.notes[0] ?? ''} fmt={fmt} /></p>
              {q.notes.length > 1 && <details><summary>{q.notes.length - 1} more {q.notes.length === 2 ? 'note' : 'notes'}</summary><ul>{q.notes.slice(1).map((n, i) => <li key={i}>{fmt(n)}</li>)}</ul></details>}
              <button type="button" className="sk-btn sk-small" onClick={() => saveAnswer(q.id, null)}><Check size={13} aria-hidden /> The answer is right</button>
            </div>
          )}
        </>
      )}
    </motion.section>
  );
}

function EditAnswer({ q, close }: { q: KeyItem; close: () => void }) {
  const [question, setQuestion] = useState(q.question);
  const [marks, setMarks] = useState(q.marks);
  const [option, setOption] = useState(q.option);
  const [why, setWhy] = useState(q.why);
  const [points, setPoints] = useState(q.points);
  const change = (i: number, patch: Partial<KeyItem['points'][number]>) => setPoints((all) => all.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  const save = () => {
    // a changed line loses its NCERT tag: the page was found for the old words
    const kept = points.filter((p) => p.text.trim()).map((p) => ({ ...p, text: p.text.trim(), cite: q.points.some((o) => o.text === p.text.trim() && o.cite === p.cite) ? p.cite : null }));
    const same = option === q.option && why.trim() === q.why;
    saveAnswer(q.id, { question: question.trim() || q.question, marks, ...(q.type === 'mcq' ? { option, why: why.trim(), cite: same ? q.cite : null } : { points: kept }) });
    close();
  };
  return (
    <div className="sk-edit">
      <label>Question<textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
      <label className="sk-edit-marks">Marks<input type="number" min={0} step={0.5} value={marks} onChange={(e) => setMarks(Math.max(0, Number(e.target.value) || 0))} /></label>
      {q.type === 'mcq' ? (
        <>
          <label>Right option<select value={option} onChange={(e) => setOption(e.target.value)}>{q.options.map((o) => { const l = o.letter.toLowerCase().match(/[a-z]/)?.[0] ?? ''; return <option key={o.letter} value={l}>({l}) {o.text}</option>; })}</select></label>
          <label>Why<textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} /></label>
        </>
      ) : (
        <>
          {points.map((p, i) => (
            <div key={i} className="sk-edit-point">
              <textarea rows={2} aria-label={`Point ${i + 1}`} value={p.text} onChange={(e) => change(i, { text: e.target.value })} />
              <input type="number" min={0} step={0.5} aria-label={`Marks for point ${i + 1}`} value={p.marks} onChange={(e) => change(i, { marks: Math.max(0, Number(e.target.value) || 0) })} />
              <button type="button" aria-label={`Remove point ${i + 1}`} onClick={() => setPoints((all) => all.filter((_, k) => k !== i))}><Trash2 size={15} aria-hidden /></button>
            </div>
          ))}
          <button type="button" className="sk-link" onClick={() => setPoints((all) => [...all, { text: '', marks: 0.5, cite: null }])}><Plus size={13} aria-hidden /> Add a point</button>
        </>
      )}
      <div className="sk-actions"><button type="button" className="sk-btn sk-solid sk-small" onClick={save}>Save</button><button type="button" className="sk-link" onClick={close}>Cancel</button></div>
    </div>
  );
}

// Drawn by code from the shell counts, never by a model.
function BohrDrawing({ b }: { b: Bohr }) {
  return (
    <figure className="sk-bohr">
      <svg viewBox="0 0 200 200" role="img" aria-label={`Bohr diagram of ${b.symbol}: ${b.shells.join(', ')}`}>
        {bohrDots(b.shells).map(({ r, dots }) => (
          <g key={r}><circle cx="100" cy="100" r={r} fill="none" stroke="currentColor" opacity=".45" />{dots.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="4" fill="#1f5f5b" />)}</g>
        ))}
        <circle cx="100" cy="100" r="22" fill="#fdeccd" stroke="#92500a" />
        <text x="100" y={b.n == null ? 104 : 97} textAnchor="middle" fontSize="10" fill="#3b2a05">{b.p} p</text>
        {b.n != null && <text x="100" y="109" textAnchor="middle" fontSize="10" fill="#3b2a05">{b.n} n</text>}
      </svg>
      <figcaption>{b.symbol} ({b.shells.join(', ')})</figcaption>
    </figure>
  );
}
