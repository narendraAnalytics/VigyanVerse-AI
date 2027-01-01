import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Field, form, MainButton, OrGoogle, PaperPage, PrivacyLink, useForm } from '@/components/form/paper';
import { Row } from '@/components/home/ruled';
import { Bindu } from '@/components/mascot/bindu';
import { afterSignIn } from '@/lib/bookplate';
import { nudge, tap } from '@/lib/feel';
import { googleStudent, TEACHER_NOTE, turnAwayTeacher } from '@/lib/google-sign-in';
import { supabase } from '@/lib/supabase';

/** "New here", a typo, or an account with no password. Never says whether the email has an account. */
const NO_MATCH = 'no-match';

export function SignInPage() {
  const { s, line, hand, light } = useForm();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ready = !!email.trim() && !!password && !busy;

  const fail = (text: string) => {
    nudge();
    setNote(text);
  };

  const done = () => {
    setPassword('');
    void afterSignIn();
  };

  const google = async () => {
    if (busy) return;
    tap();
    setBusy('google');
    setNote(null);
    const result = await googleStudent();
    setBusy(null);
    if (result === 'ok') done();
    else if (result !== 'cancelled') fail(result.note);
  };

  const signIn = async () => {
    if (!ready) return;
    tap();
    setBusy('email');
    setNote(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error?.code === 'email_not_confirmed') {
        // Send a fresh code and go to the code page.
        await supabase.auth.resend({ type: 'signup', email: email.trim() });
        router.replace({ pathname: '/join', params: { email: email.trim() } });
      } else if (error) {
        if (error.code === 'invalid_credentials') fail(NO_MATCH);
        else if (error.status === 429) fail('Too many tries. Please wait a minute and try again.');
        else if (error.name === 'AuthRetryableFetchError') fail('No internet. Check your connection and try again.');
        else fail('Something went wrong. Please try again.');
      } else if (await turnAwayTeacher(data.user.id)) fail(TEACHER_NOTE);
      else done();
    } catch {
      fail('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <PaperPage>
      <Row line={line}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(26), form.maroon]}>
          Open your notebook
        </Text>
      </Row>
      <Row line={line} rows={3}>
        <View style={form.hello}>
          <Bindu size={56 * s} thinking={note === NO_MATCH} />
          <View style={form.bubble}>
            <Text allowFontScaling={false} style={light(16)}>
              Welcome back. Your chats, notes and progress are waiting.
            </Text>
          </View>
        </View>
      </Row>

      <Field
        label="Email"
        value={email}
        onChangeText={(t) => { setEmail(t); setNote(null); }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoComplete="email"
      />
      <Field
        label="Password"
        secret
        value={password}
        onChangeText={(t) => { setPassword(t); setNote(null); }}
        autoComplete="current-password"
        onSubmitEditing={() => void signIn()}
      />
      <Row line={line}>
        <Pressable accessibilityRole="button" onPress={() => { tap(); router.replace({ pathname: '/forgot', params: { email: email.trim() } }); }} style={form.right}>
          <Text allowFontScaling={false} style={[hand(15), form.link]}>Forgot password?</Text>
        </Pressable>
      </Row>

      {note && (
        <View style={form.note} accessibilityLiveRegion="polite">
          {note === NO_MATCH ? (
            <>
              <Text allowFontScaling={false} style={[hand(19), form.label]}>Hmm, that didn&apos;t open the book!</Text>
              <Text allowFontScaling={false} style={light(15)}>New here? Join us first. It takes a minute.</Text>
              <Text allowFontScaling={false} style={light(15)}>Already have one? Check for a small typo, or reset your password.</Text>
              <Text allowFontScaling={false} style={light(15)}>Joined with Google? Use the Google button. Joined with GitHub? Use “Forgot password?” to set one.</Text>
            </>
          ) : (
            <Text allowFontScaling={false} style={light(16)}>{note}</Text>
          )}
        </View>
      )}

      <MainButton label="Sign in" busy={busy === 'email'} disabled={!ready} onPress={() => void signIn()} />
      <OrGoogle busy={busy === 'google'} disabled={!!busy} onPress={() => void google()} />
      <Row line={line}>
        <Pressable accessibilityRole="button" onPress={() => { tap(); router.replace('/join'); }}>
          <Text allowFontScaling={false} style={[hand(18), form.link, form.centre]}>New here? Join us</Text>
        </Pressable>
      </Row>
      <Row line={line}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[light(14), form.centre]}>
          Your chats, notes and photos stay private to you.
        </Text>
      </Row>
      <PrivacyLink />
    </PaperPage>
  );
}
