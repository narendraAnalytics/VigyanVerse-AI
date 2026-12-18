'use client';

// "Share my exam papers with my teacher" on the bookplate page (owner 2026-12-17). On by itself for every student (the
// server links them). Owner 2026-12-18: NO switch any more, just the heading + what the teacher sees. An account that was
// switched off earlier (tests) gets one "Share again" button so it is never stuck; to stop, students write to admin@.
import { useEffect, useId } from 'react';
import { GraduationCap, Loader2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/components/book/page-context';
import { loadTeacherShare, setTeacherShare, teacherShare } from '@/lib/teacher-class-store';

export function TeacherShare() {
  const { user, profile } = useAuth();
  const preview = usePreview();
  const s = useStore(teacherShare);
  const id = useId();

  useEffect(() => {
    if (!preview && user && profile?.role === 'student') void loadTeacherShare();
  }, [preview, user, profile?.role]);

  if (profile?.role !== 'student' || !s.loaded || !s.available) return null;
  return (
    <section aria-labelledby={`${id}-h`} className="mt-8 max-w-[44ch] rounded-xl border border-ink/10 bg-paper/60 p-4">
      <div className="flex items-start gap-3">
        <GraduationCap aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-gold-deep" />
        <div className="min-w-0 flex-1">
          <h3 id={`${id}-h`} className="font-display text-lg leading-tight">Share my exam papers with my teacher</h3>
          <p className="mt-1 text-sm text-ink-soft">
            {s.on
              ? `A VigyanVerse teacher${s.teacher ? ` (${s.teacher})` : ''} checks your Exam Hall papers after the AI examiner and may change a mark. They also see your before / after chapter checks. Never your chats, photos, credits or email.`
              : 'Off: your papers are marked by the AI examiner only. No teacher sees them.'}
          </p>
        </div>
      </div>
      {!s.on && (
        <button type="button" className="ink-button mt-3" disabled={s.busy} onClick={() => void setTeacherShare(true)}>
          {s.busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Share again
        </button>
      )}
      {s.error && <p role="alert" className="mt-2 text-sm text-pencil">{s.error}</p>}
    </section>
  );
}
