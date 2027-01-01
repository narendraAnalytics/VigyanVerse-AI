import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { encryptedStorage } from '@/lib/encrypted-storage';

// The same Supabase project as the website. Only the two public values; Row Level Security protects the data.
export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { auth: { storage: encryptedStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } },
);

// Refresh the session only while the app is open.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
