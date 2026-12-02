// Bindu's Class teachers (owner 2026-12-02: "2 female and 1 male teacher"; names with a meaning like Bindu = a drop:
// Arjun = bright, shining (the light bulb), Tulsi = holy basil (the leaf sprout)). One teacher per subject; each speaks with a
// Sarvam Bulbul v4 "edtech" voice (Sarvam's own list for tutoring), gender checked by measured pitch
// (scripts/voice-pitch.ts: aparna 190 Hz, simran 205 Hz = female; kalpit 137 Hz = male). Bindu stays the head of
// "Bindu's Class": she greets every student and teaches Chemistry. The frontend mirrors this in lib/class-teachers.ts.
import { adminBackend } from './backend.ts';

export interface Teacher { id: 'bindu' | 'arjun' | 'tulsi'; name: string; title: string; voice: string }
export const TEACHERS: Record<string, Teacher> = {
  chemistry: { id: 'bindu', name: 'Bindu', title: 'Bindu Ma’am', voice: 'aparna_en_edtech' },
  physics: { id: 'arjun', name: 'Arjun', title: 'Arjun Sir', voice: 'kalpit_en_edtech' },
  biology: { id: 'tulsi', name: 'Tulsi', title: 'Tulsi Ma’am', voice: 'simran_en_edtech' },
};
export const HEAD_TEACHER = TEACHERS.chemistry;

export function teacherForSubject(subject: string | null | undefined): Teacher {
  return (subject && TEACHERS[subject]) || HEAD_TEACHER;
}

/** The voice of the teacher of a class topic (its chapter's subject). Any failure falls back to Bindu's voice. */
export async function voiceForTopic(topicId: string): Promise<string> {
  try {
    const r = await adminBackend().database.from('class_key_points').select('chapters(subject_code)').eq('id', topicId).limit(1);
    const row = ((r.data as unknown as { chapters: { subject_code: string } | null }[] | null) ?? [])[0];
    return teacherForSubject(row?.chapters?.subject_code).voice;
  } catch {
    return HEAD_TEACHER.voice;
  }
}
