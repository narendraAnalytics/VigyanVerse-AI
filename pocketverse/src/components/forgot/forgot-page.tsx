import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Field, form, MainButton, PaperPage, PasswordChecklist, PrivacyLink, useForm } from '@/components/form/paper';
import { Row } from '@/components/home/ruled';
import { Bindu } from '@/components/mascot/bindu';
import { nudge, tap } from '@/lib/feel';
import { TEACHER_NOTE, turnAwayTeacher } from '@/lib/google-sign-in';
import { PASSWORD_HINT, passwordStrongEnough } from '@/lib/password-rules';
import { supabase } from '@/lib/supabase';

function noteFor(error: { code?: string; status?: number; name?: string }) {
  if (error.code === 'weak_password') return PASSWORD_HINT;
  if (error.code === 'same_password') return 'That is your old password. Choose a new one.';
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return 'Please check your email address.';
  if (error.status === 429) return 'Too many tries. Wait a minute, then try again.';
  if (error.name === 'AuthRetryableFetchError') return 'No internet. Check your connection and try again.';
  return 'Something went wrong. Please try again.';
}

/** Forgot password: the email, then the 6-digit code with a new password. The same steps as the website. */
export function ForgotPage() {
  const { s, line, hand, light } = useForm();
  const typed = useLocalSearchParams<{ email?: string }>().email;
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(typed ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  // A code works once. After it is accepted, another try only sets the password.
  const verified = useRef(false);
  const changed = useRef(false);

  // Leaving after the code but before a new password: do not stay signed in.
  useEffect(
    () => () => {
      if (verified.current && !changed.current) void supabase.auth.signOut({ scope: 'local' });
    },
    [],
  );

  const fail = (text: string) => {
    nudge();
    setNote(text);
  };

  const send = async (again = false) => {
    if (!email.trim() || busy) return;
    tap();
    setBusy(true);
    setNote(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (error) fail(noteFor(error));
      else {
        setStage('code');
        setResent(again);
      }
    } catch {
      fail('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const ready = (verified.current || code.length === 6) && passwordStrongEnough(password) && !busy;

  const change = async () => {
    if (!ready) return;
    tap();
    setBusy(true);
    setNote(null);
    try {
      if (!verified.current) {
        const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: 'recovery' });
        if (error || !data.user) {
          fail(error?.name === 'AuthRetryableFetchError' ? noteFor(error) : 'That code is not right or has expired.');
          return;
        }
        if (await turnAwayTeacher(data.user.id)) {
          fail(TEACHER_NOTE);
          return;
        }
        verified.current = true;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        fail(noteFor(error));
        return;
      }
      changed.current = true;
      setPassword('');
      router.back();
    } catch {
      fail('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const noteBox = note && (
    <View style={form.note} accessibilityLiveRegion="polite">
      <Text allowFontScaling={false} style={light(16)}>{note}</Text>
    </View>
  );

  if (stage === 'email') {
    return (
      <PaperPage>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(24), form.maroon]}>Forgot your password?</Text>
        </Row>
        <Row line={line} rows={3}>
          <View style={form.hello}>
            <Bindu size={52 * s} />
            <View style={form.bubble}>
              <Text allowFontScaling={false} style={light(16)}>It happens. We&apos;ll email you a code.</Text>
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
          onSubmitEditing={() => void send()}
        />
        {noteBox}
        <MainButton label="Email me a code" busy={busy} disabled={!email.trim() || busy} onPress={() => void send()} />
        <Row line={line}>
          <Pressable accessibilityRole="button" onPress={() => { tap(); router.replace('/sign-in'); }}>
            <Text allowFontScaling={false} style={[hand(17), form.link, form.centre]}>Remembered it? Sign in</Text>
          </Pressable>
        </Row>
        <PrivacyLink />
      </PaperPage>
    );
  }

  return (
    <PaperPage>
      <Row line={line}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(26), form.maroon]}>Check your email</Text>
      </Row>
      <Row line={line}>
        <Text allowFontScaling={false} style={light(16)}>If an account uses</Text>
      </Row>
      <Row line={line}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(17), form.label]}>{email.trim()}</Text>
      </Row>
      <Row line={line}>
        <Text allowFontScaling={false} style={light(16)}>a 6-digit code is on its way.</Text>
      </Row>
      <Field
        label="6-digit code"
        value={code}
        onChangeText={(t) => { setCode(t.replace(/\D/g, '')); setNote(null); }}
        placeholder="······"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        maxLength={6}
      />
      <Field
        label="New password"
        secret
        value={password}
        onChangeText={(t) => { setPassword(t); setNote(null); }}
        autoComplete="new-password"
        onSubmitEditing={() => void change()}
      />
      <PasswordChecklist password={password} />
      {noteBox}
      <MainButton label="Change password" busy={busy} disabled={!ready} onPress={() => void change()} />
      <Row line={line}>
        <Pressable accessibilityRole="button" onPress={() => void send(true)}>
          <Text allowFontScaling={false} style={[hand(16), form.link, form.centre]}>{resent ? 'Sent again' : 'Send the code again'}</Text>
        </Pressable>
      </Row>
      <PrivacyLink />
    </PaperPage>
  );
}
