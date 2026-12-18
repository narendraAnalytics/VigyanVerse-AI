'use client';

// One quiet line on the My Learning left page (owner 2026-12-17: no class codes for students; every student is linked
// to the VigyanVerse teacher by the server). Shown only while sharing is on; the bookplate page explains it (TeacherShare; no switch since 2026-12-18).
import { useEffect } from 'react';
import { GraduationCap } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/components/book/page-context';
import { loadTeacherShare, teacherShare } from '@/lib/teacher-class-store';

export function TeacherLine() {
  const { user, profile } = useAuth();
  const preview = usePreview();
  const s = useStore(teacherShare);

  useEffect(() => {
    if (!preview && user && profile?.role === 'student' && !teacherShare.get().loaded) void loadTeacherShare();
  }, [preview, user, profile?.role]);

  if (profile?.role !== 'student' || !s.loaded || !s.on) return null;
  return (
    <p className="mt-8 flex items-start gap-2 text-sm text-ink-soft">
      <GraduationCap aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
      <span>
        Your Exam Hall papers are also checked by a VigyanVerse teacher{s.teacher ? <> (<b>{s.teacher}</b>)</> : null}.
      </span>
    </p>
  );
}
