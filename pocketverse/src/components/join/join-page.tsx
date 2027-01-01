import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Field, form, MainButton, OrGoogle, PaperPage, PrivacyLink, useForm } from '@/components/form/paper';
import { Row } from '@/components/home/ruled';
import { Bindu } from '@/components/mascot/bindu';
import { nudge, tap } from '@/lib/feel';
import { googleStudent } from '@/lib/google-sign-in';
import { PASSWORD_HINT, PASSWORD_RULES, passwordStrongEnough } from '@/lib/password-rules';
import { supabase } from '@/lib/supabase';

/** The plain words for what Supabase refused. Never says whether the email has an account. */
function noteFor(error: { code?: string; status?: number; name?: string }) {
  if (error.code === 'weak_password') return PASSWORD_HINT;
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return 'Please check your email address.';
  if (error.status === 429) return 'Too many emails were sent. Wait a minute, then try again.';
  if (error.name === 'AuthRetryableFetchError') return 'No internet. Check your connection and try again.';
  return 'Something went wrong. Please try again.';
}

/** Join us: the form, then the 6-digit code from the email. The same account as on the website. */
export function JoinPage() {
  const { s, line, hand, light } = useForm();
  // Set when Sign in sends a student here whose email is not checked yet.
  const sentTo = useLocalSearchParams<{ email?: string }>().email;
  const [stage, setStage] = useState<'form' | 'code'>(sentTo ? 'code' : 'form');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(sentTo ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const ready = !!name.trim() && !!email.trim() && passwordStrongEnough(password) && !busy;

  const fail = (text: string) => {
    nudge();
    setNote(text);
  };

  const done = () => {
    setPassword('');
    router.back();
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

  const create = async () => {
    if (!ready) return;
    tap();
    setBusy('email');
    setNote(null);
    try {
      const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() } } });
      // An email that already has an account goes to the code page too: nobody learns who has one.
      if (error && error.code !== 'user_already_exists') fail(noteFor(error));
      else setStage('code');
    } catch {
      fail('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    if (code.length !== 6 || busy) return;
    tap();
    setBusy('email');
    setNote(null);
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: 'signup' });
      if (error || !data.user) {
        fail(error?.name === 'AuthRetryableFetchError' ? noteFor(error) : 'That code is not right or has expired.');
        return;
      }
      // The same profile row the website writes. The bookplate comes later.
      const display = String(data.user.user_metadata?.name ?? name).trim();
      if (display) {
        const saved = await supabase.from('profiles').insert([{ id: data.user.id, role: 'student', display_name: display, preferred_language: 'en' }]);
        if (saved.error && saved.error.code !== '23505') console.warn('Profile:', saved.error.message);
      }
      done();
    } catch {
      fail('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    tap();
    setNote(null);
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    if (error) fail(noteFor(error));
    else setResent(true);
  };

  const noteBox = note && (
    <View style={form.note} accessibilityLiveRegion="polite">
      <Text allowFontScaling={false} style={light(16)}>{note}</Text>
    </View>
  );

  const signInLink = (text: string) => (
    <Row line={line}>
      <Pressable accessibilityRole="button" onPress={() => { tap(); router.replace('/sign-in'); }}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(17), form.link, form.centre]}>{text}</Text>
      </Pressable>
    </Row>
  );

  if (stage === 'code') {
    return (
      <PaperPage>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(26), form.maroon]}>Check your email</Text>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} style={light(16)}>We sent a 6-digit code to</Text>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(17), form.label]}>{email.trim()}</Text>
        </Row>
        <Row line={line} />
        <Field
          label="6-digit code"
          value={code}
          onChangeText={(t) => { setCode(t.replace(/\D/g, '')); setNote(null); }}
          placeholder="······"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          maxLength={6}
          onSubmitEditing={() => void verify()}
        />
        {noteBox}
        <MainButton label="Verify" busy={busy === 'email'} disabled={code.length !== 6 || !!busy} onPress={() => void verify()} />
        <Row line={line}>
          <Pressable accessibilityRole="button" onPress={() => void resend()}>
            <Text allowFontScaling={false} style={[hand(16), form.link, form.centre]}>{resent ? 'Sent again' : 'Send the code again'}</Text>
          </Pressable>
        </Row>
        <Row line={line} />
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[light(15), form.centre]}>No code? You may already have an account.</Text>
        </Row>
        {signInLink('Sign in')}
      </PaperPage>
    );
  }

  return (
    <PaperPage>
      <Row line={line}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(26), form.maroon]}>Start your notebook</Text>
      </Row>
      <Row line={line} rows={2}>
        <View style={form.hello}>
          <Bindu size={48 * s} />
          <View style={form.bubble}>
            <Text allowFontScaling={false} style={light(16)}>Hello! It takes a minute.</Text>
          </View>
        </View>
      </Row>

      <Field label="Your first name" value={name} onChangeText={(t) => { setName(t); setNote(null); }} autoCapitalize="words" autoComplete="given-name" maxLength={60} />
      <Field label="Email" value={email} onChangeText={(t) => { setEmail(t); setNote(null); }} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" secret value={password} onChangeText={(t) => { setPassword(t); setNote(null); }} autoComplete="new-password" />
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(password);
        return (
          <Row key={rule.label} line={line}>
            <Text allowFontScaling={false} accessibilityLabel={`${rule.label}: ${ok ? 'done' : 'not yet'}`} style={[light(15), { color: ok ? '#3d7a45' : '#8a6a4a' }]}>
              {ok ? '✓' : '○'}  {rule.label}
            </Text>
          </Row>
        );
      })}

      {noteBox}
      <MainButton label="Create account" busy={busy === 'email'} disabled={!ready} onPress={() => void create()} />
      <OrGoogle busy={busy === 'google'} disabled={!!busy} onPress={() => void google()} />
      {signInLink('Already have one? Sign in')}
      <Row line={line}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[light(14), form.centre]}>Only your first name. No phone, no address.</Text>
      </Row>
      <PrivacyLink />
    </PaperPage>
  );
}
