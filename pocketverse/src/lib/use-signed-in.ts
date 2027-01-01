import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

/** Is a student signed in on this phone? */
export function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    // Also fires once at the start with the saved session.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);
  return signedIn;
}

/** The signed-in student's first name: the bookplate name, else the Google name. Empty until known. */
export function useFirstName() {
  const [name, setName] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [fallback, setFallback] = useState('');
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const meta = session?.user.user_metadata;
      setUserId(session?.user.id ?? null);
      setFallback(meta?.name ?? meta?.full_name ?? '');
    });
    return () => data.subscription.unsubscribe();
  }, []);
  // Asked outside the auth callback: a query inside it can hang the client.
  useEffect(() => {
    setName('');
    if (!userId) return;
    let current = true;
    void supabase.from('profiles').select('display_name').eq('id', userId).maybeSingle().then(({ data }) => {
      if (current) setName(data?.display_name || fallback);
    });
    return () => { current = false; };
  }, [userId, fallback]);
  return userId ? name.trim().split(/\s+/)[0] : '';
}
