'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { studentChanged } from './student-switch';
import type { Lang } from './api';

export interface Profile {
  id: string;
  role: 'student' | 'parent' | 'teacher' | 'admin';
  display_name: string;
  preferred_language: Lang;
}

export interface StudentRow {
  profile_id: string;
  board_code: string | null;
  grade: number;
  birth_year: number | null;
  onboarding_completed_at: string | null;
}

interface AuthState {
  loading: boolean;
  user: { id: string; email: string; name?: string } | null;
  profile: Profile | null;
  student: StudentRow | null;
  /** Reload the session, profile and student rows (after sign-in, onboarding, ...). */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  language: Lang;
  setLanguage: (lang: Lang) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export async function authPost<T = Record<string, unknown>>(action: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/auth/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? 'Something went wrong.'), { code: data.error, status: res.status });
  return data as T;
}

/** The signed-in user, verified by Supabase Auth (getUser() asks the server, so a stale cookie is not trusted). */
async function readSession(): Promise<{ id: string; email: string; name?: string } | null> {
  const { data, error } = await supabase().auth.getUser();
  const u = data.user;
  if (error || !u) return null;
  const meta = (u.user_metadata ?? {}) as { name?: string; full_name?: string };
  return { id: u.id, email: u.email ?? "", name: meta.name ?? meta.full_name };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AuthState['user']>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [student, setStudent] = useState<StudentRow | null>(null);
  const [language, setLang] = useState<Lang>('en');
  // Shared devices (owner 2026-12-16): sign-out, or a DIFFERENT student, clears every student store (student-switch.ts).
  // The first read after a page load (undefined -> id) and a refresh for the same student change nothing.
  const lastUid = useRef<string | null | undefined>(undefined);
  const noteUser = useCallback((id: string | null) => {
    const prev = lastUid.current;
    lastUid.current = id;
    if (prev && prev !== id) studentChanged();
  }, []);

  const refresh = useCallback(async () => {
    const client = supabase();
    const u = await readSession();
    if (!u) {
      noteUser(null);
      setUser(null); setProfile(null); setStudent(null); setLoading(false);
      return;
    }
    const name = u.name;
    noteUser(u.id);
    setUser({ id: u.id, email: u.email, name });
    const [p, s] = await Promise.all([
      client.from('profiles').select('id, role, display_name, preferred_language').eq('id', u.id).limit(1),
      client.from('students').select('profile_id, board_code, grade, birth_year, onboarding_completed_at').eq('profile_id', u.id).limit(1),
    ]);
    const prof = (p.data as Profile[] | null)?.[0] ?? null;
    setProfile(prof);
    setStudent((s.data as StudentRow[] | null)?.[0] ?? null);
    if (prof) setLang(prof.preferred_language);
    setLoading(false);
  }, [noteUser]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await authPost('sign-out', {}).catch(() => {});
    // The server cleared the cookies; drop the copy this tab holds in memory too.
    await supabase().auth.signOut({ scope: 'local' }).catch(() => {});
    noteUser(null);
    setUser(null); setProfile(null); setStudent(null);
  }, [noteUser]);

  const setLanguage = useCallback((lang: Lang) => {
    setLang(lang);
    if (profile) void supabase().from('profiles').update({ preferred_language: lang }).eq('id', profile.id);
  }, [profile]);

  const value = useMemo(
    () => ({ loading, user, profile, student, refresh, signOut, language, setLanguage }),
    [loading, user, profile, student, refresh, signOut, language, setLanguage],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

/** Where a signed-in account should go next, or null when it is ready to learn. */
export function nextSetupStep(state: Pick<AuthState, 'user' | 'profile' | 'student'>): '/sign-in' | '/onboarding' | '/parent' | null {
  if (!state.user) return '/sign-in';
  if (!state.profile) return '/onboarding';
  if (state.profile.role === 'parent') return '/parent';
  if (state.profile.role === 'student' && !state.student?.onboarding_completed_at) return '/onboarding';
  return null;
}
