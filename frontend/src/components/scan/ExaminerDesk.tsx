'use client';

// SCAN EXAM PAPER: "The examiner's desk" (owner 2026-12-15, option A). While the AI examiner has a paper-mode paper, a
// small ruled answer page shows what is happening, next to the subject teacher's mascot:
//   reading  -> a warm lamp band moves down the page and handwritten lines appear behind it; the pages still to read
//               stack up behind ("Page 2 of 3")
//   marking  -> a red pen draws ticks down the margin, one by one
//   ready    -> a gold MARKED stamp lands on the page
// Pure CSS + SVG (scan.css). DECORATIVE ONLY: the ticks are never the student's real marks (the steps list and the
// result say what happened), so the whole desk is aria-hidden. Reduced motion / book previews = a still picture.
import clsx from 'clsx';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { usePreview } from '@/components/book/page-context';
import { TEACHERS, teacherForSubject, type Teacher } from '@/lib/class-teachers';
import type { AttemptRow } from '@/lib/mock-exam-store';

const ROW = 18;     // ruling, in the SVG's units
const TOP = 26;     // first ruled line
const LINES = [78, 64, 82, 52, 74, 60]; // how long each handwritten line is (% of the writing width)

/** A wavy "handwriting" stroke on ruled line i. */
function scribble(i: number): string {
  const y = TOP + i * ROW - 4;
  const x0 = 22, w = (LINES[i] / 100) * 74;
  let d = `M${x0} ${y}`;
  for (let x = x0, k = 0; x < x0 + w; x += 4, k++) d += ` q2 ${k % 2 ? 3 : -3} 4 0`;
  return d;
}

/** The paper's subject teacher (owner 2026-12-15); the Final = all three teachers. */
export function paperTeachers(paper: string, subject?: string | null): Teacher[] {
  if (paper === 'final') return [TEACHERS.biology, TEACHERS.chemistry, TEACHERS.physics];
  return [teacherForSubject(paper === 'chapter' ? subject : paper)];
}

export type DeskStage = 'reading' | 'marking' | 'ready';

export function deskStage(a: AttemptRow): DeskStage {
  return a.status === 'done' ? 'ready' : a.status === 'marking' ? 'marking' : 'reading';
}

export function ExaminerDesk({ a, teachers }: { a: AttemptRow; teachers: Teacher[] }) {
  const preview = usePreview();
  const stage = deskStage(a);
  const total = Number(a.pages_total ?? 0);
  const read = Number(a.pages_read ?? 0);
  const behind = Math.min(Math.max(total - Math.min(read, total) - 1, 0), 3);
  const caption = stage === 'ready' ? 'Marked!'
    : stage === 'marking' ? 'Marking your answers…'
    : total ? `Reading page ${Math.min(read + 1, total)} of ${total}…` : 'Reading your pages…';
  return (
    <div className={clsx('scan-desk', `is-${stage}`, preview && 'is-still')} aria-hidden>
      <div className="scan-desk-sheet-wrap">
        {stage === 'reading' && Array.from({ length: behind }, (_, i) => (
          <span key={i} className="scan-desk-behind" style={{ ['--k' as string]: i + 1 }} />
        ))}
        <div className="scan-desk-sheet">
          <svg viewBox="0 0 120 140" className="scan-desk-svg">
            {Array.from({ length: 7 }, (_, i) => (
              <line key={i} x1="0" x2="120" y1={TOP + i * ROW} y2={TOP + i * ROW} className="scan-desk-rule" />
            ))}
            <line x1="16" x2="16" y1="0" y2="140" className="scan-desk-margin" />
            {LINES.map((_, i) => (
              <path key={i} d={scribble(i)} pathLength={1} className="scan-desk-ink" style={{ ['--i' as string]: i }} />
            ))}
            {stage !== 'reading' && LINES.map((_, i) => (
              <path key={`t${i}`} d={`M103 ${TOP + i * ROW - 7} l3 4 l7 -9`} pathLength={1} className="scan-desk-tick" style={{ ['--i' as string]: i }} />
            ))}
          </svg>
          {stage === 'reading' && <span className="scan-desk-lamp" />}
          {stage === 'marking' && (
            <svg viewBox="0 0 24 24" className="scan-desk-pen">
              <path d="M3 21l3.5-1 11-11-2.5-2.5-11 11L3 21z" fill="#c0392b" />
              <path d="M14.5 6.5l2.5 2.5 2-2a1.8 1.8 0 0 0-2.5-2.5l-2 2z" fill="#7a2e1f" />
            </svg>
          )}
          {stage === 'ready' && <span className="scan-desk-stamp">MARKED</span>}
        </div>
      </div>
      <div className="scan-desk-side">
        <div className="scan-desk-teachers">
          {teachers.map((t) => (
            <TeacherAvatar key={t.id} teacher={t.id} size={teachers.length > 1 ? 40 : 58} mood={stage === 'ready' ? 'cheer' : 'thinking'} />
          ))}
        </div>
        <p className="scan-desk-caption">{caption}</p>
      </div>
    </div>
  );
}
