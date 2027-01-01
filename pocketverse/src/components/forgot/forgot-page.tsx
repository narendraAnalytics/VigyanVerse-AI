import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Field, form, MainButton, PaperPage, PasswordChecklist, PrivacyLink, useForm } from '@/components/form/paper';
import { Row } from '@/components/home/ruled';
import { Bindu } from '@/components/mascot/bindu';
import { afterSignIn } from '@/lib/bookplate';
import { nudge, tap } from '@/lib/feel';
import { TEACHER_NOTE } from '@/lib/google-sign-in';
import { PASSWORD_HINT, passwordStrongEnough } from '@/lib/password-rules';
import { supabase, temporaryClient } from '@/lib/supabase';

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
  // The code signs in this memory-only client. The phone is signed in only after the password is changed.
  const [recovery] = useState(temporaryClient);
  // A code works once. After it is accepted, another try only sets the password.
  const verified = useRef(false);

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
      // "Too many" comes only for a real account, so it looks the same as a sent code.
      if (error && error.status !== 429) fail(noteFor(error));
      else {
        setStage('code');
        setResent(again && !error);
        if (error) setNote('Please wait a minute before asking for another code.');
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
        const { data, error } = await recovery.auth.verifyOtp({ email: email.trim(), token: code, type: 'recovery' });
        if (error || !data.user) {
          fail(error?.name === 'AuthRetryableFetchError' ? noteFor(error) : 'That code is not right or has expired.');
          return;
        }
        verified.current = true;
      }
      const { data: who } = await recovery.auth.getUser();
      const profile = await recovery.from('profiles').select('role').eq('id', who.user?.id ?? '').maybeSingle();
      if (profile.data?.role === 'teacher') {
        fail(TEACHER_NOTE);
        return;
      }
      const { error } = await recovery.auth.updateUser({ password });
      if (error) {
        fail(noteFor(error));
        return;
      }
      const { data } = await recovery.auth.getSession();
      if (data.session) await supabase.auth.setSession(data.session);
      setPassword('');
      await afterSignIn();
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
