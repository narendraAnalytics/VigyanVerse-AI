import { router } from 'expo-router';

import { supabase } from '@/lib/supabase';

// The bookplate = the student's name (profiles) and class details (students), the same rows the website writes.

export async function loadBookplate() {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const [profile, student] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    supabase.from('students').select('birth_year, onboarding_completed_at').eq('profile_id', user.id).maybeSingle(),
  ]);
  if (profile.error || student.error) throw new Error('Could not read the bookplate.');
  const meta = user.user_metadata;
  return {
    userId: user.id,
    name: String(profile.data?.display_name ?? meta?.name ?? meta?.full_name ?? ''),
    birthYear: (student.data?.birth_year ?? null) as number | null,
    hasProfile: !!profile.data,
    student: student.data,
    done: !!student.data?.onboarding_completed_at,
  };
}

export type Bookplate = NonNullable<Awaited<ReturnType<typeof loadBookplate>>>;

export async function saveBookplate(plate: Bookplate, name: string, birthYear: number | null) {
  const id = plate.userId;
  const p = plate.hasProfile
    ? await supabase.from('profiles').update({ display_name: name, preferred_language: 'en' }).eq('id', id)
    : await supabase.from('profiles').insert([{ id, role: 'student', display_name: name, preferred_language: 'en' }]);
  if (p.error && p.error.code !== '23505') throw new Error('Could not save your name. Try again.');
  const row = { board_code: 'CBSE', grade: 10, birth_year: birthYear };
  if (!plate.student) {
    const s = await supabase.from('students').insert([{ profile_id: id, ...row }]);
    if (s.error && s.error.code !== '23505') throw new Error('Could not save your class details. Try again.');
  }
  const done = await supabase
    .from('students')
    .update({ ...row, onboarding_completed_at: plate.student?.onboarding_completed_at ?? new Date().toISOString() })
    .eq('profile_id', id);
  if (done.error) throw new Error('Could not finish your bookplate. Try again.');
}

/** After any sign-in: the bookplate first if it is not filled in, else back to the welcome page. */
export async function afterSignIn() {
  const plate = await loadBookplate().catch(() => null);
  if (plate && !plate.done) router.replace('/bookplate');
  else router.back();
}
