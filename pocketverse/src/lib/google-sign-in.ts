import * as Crypto from 'expo-crypto';
import { GoogleOneTapSignIn } from 'react-native-nitro-google-signin';

import { supabase } from '@/lib/supabase';

/**
 * Google's own account chooser ("to continue to VigyanVerse AI"), then the same Supabase account as the website.
 * Returns null when the student closes the chooser.
 */
export async function signInWithGoogle() {
  // Google gets the hash, Supabase gets the original and checks that they match.
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  GoogleOneTapSignIn.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID!, nonce: hashed });
  await GoogleOneTapSignIn.checkPlayServices();

  const response = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (response.type !== 'success' || !response.data) return null;

  return supabase.auth.signInWithIdToken({ provider: 'google', token: response.data.idToken, nonce });
}

/** The app is for students: a teacher is signed out again, on this phone only. */
export async function turnAwayTeacher(userId: string) {
  const who = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (who.data?.role !== 'teacher') return false;
  await supabase.auth.signOut({ scope: 'local' });
  return true;
}

export const TEACHER_NOTE = 'Teachers, please use the website.';

/** The Google button: 'ok', 'cancelled', or the note to show. */
export async function googleStudent(): Promise<'ok' | 'cancelled' | { note: string }> {
  const failed = { note: 'Google sign-in did not work. Please try again.' };
  try {
    const result = await signInWithGoogle();
    if (!result) return 'cancelled';
    if (result.error) {
      console.warn('Google sign-in:', result.error.code, result.error.message);
      return failed;
    }
    return (await turnAwayTeacher(result.data.user.id)) ? { note: TEACHER_NOTE } : 'ok';
  } catch (error) {
    console.warn('Google sign-in:', error);
    return failed;
  }
}
