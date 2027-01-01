import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Rings } from '@/components/cover/rings';
import { Row } from '@/components/home/ruled';
import { Bindu } from '@/components/mascot/bindu';
import { BookColors, BookFonts } from '@/constants/book';
import { key, nudge, tap } from '@/lib/feel';
import { signInWithGoogle } from '@/lib/google-sign-in';
import { supabase } from '@/lib/supabase';

const PRIVACY_URL = 'https://vigyanverseai.live/privacy';

/** "New here", a typo, or an account with no password. Never says whether the email has an account. */
const NO_MATCH = 'no-match';

export function SignInPage() {
  const { s, bottom, ringHeight, height } = usePageMetrics();
  const line = Math.round(38 * s);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ready = !!email.trim() && !!password && !busy;

  const hand = (size: number) => [styles.hand, { fontSize: size * s }];
  const light = (size: number) => [styles.light, { fontSize: size * s }];

  /** The app is for students. A teacher is signed out again, on this phone only. */
  const fail = (text: string) => {
    nudge();
    setNote(text);
  };

  const enter = async (userId: string) => {
    const who = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
    if (who.data?.role === 'teacher') {
      await supabase.auth.signOut({ scope: 'local' });
      fail('Teachers, please use the website.');
      return;
    }
    setPassword('');
    router.back();
  };

  const google = async () => {
    if (busy) return;
    tap();
    setBusy('google');
    setNote(null);
    try {
      const result = await signInWithGoogle();
      if (!result) return;
      if (result.error) {
        console.warn('Google sign-in:', result.error.code, result.error.message);
        fail('Google sign-in did not work. Please try again.');
        return;
      }
      await enter(result.data.user.id);
    } catch (error) {
      console.warn('Google sign-in:', error);
      fail('Google sign-in did not work. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const signIn = async () => {
    if (!ready) return;
    tap();
    setBusy('email');
    setNote(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        if (error.code === 'invalid_credentials') fail(NO_MATCH);
        else if (error.code === 'email_not_confirmed') fail('Your email is not checked yet. Please finish that on the website for now.');
        else if (error.status === 429) fail('Too many tries. Please wait a minute and try again.');
        else if (error.name === 'AuthRetryableFetchError') fail('No internet. Check your connection and try again.');
        else fail('Something went wrong. Please try again.');
        return;
      }
      await enter(data.user.id);
    } catch {
      fail('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.page}>
      <View style={styles.margin} />
      <KeyboardAwareScrollView
        style={{ marginTop: ringHeight + 54 }}
        contentContainerStyle={{ paddingBottom: bottom + 12, minHeight: height - ringHeight - 54 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={line * 2}>
        <Row line={line}>
          <Pressable accessibilityRole="button" onPress={() => { tap(); router.back(); }} hitSlop={12} style={styles.inline}>
            <ChevronLeft size={20 * s} color="#8a2f3b" />
            <Text allowFontScaling={false} style={[hand(17), styles.maroon]}>Back</Text>
          </Pressable>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(26), styles.maroon]}>
            Open your notebook
          </Text>
        </Row>
        <Row line={line} rows={3}>
          <View style={styles.hello}>
            <Bindu size={56 * s} thinking={note === NO_MATCH} />
            <View style={styles.bubble}>
              <Text allowFontScaling={false} style={light(16)}>
                Welcome back. Your chats, notes and progress are waiting.
              </Text>
            </View>
          </View>
        </Row>

        <Row line={line}>
          <Text allowFontScaling={false} style={[hand(16), styles.label]}>Email</Text>
        </Row>
        <Row line={line}>
          <TextInput
            accessibilityLabel="Email"
            value={email}
            onChangeText={(t) => { key(); setEmail(t); setNote(null); }}
            placeholder="you@example.com"
            placeholderTextColor="rgba(90,52,18,0.4)"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            allowFontScaling={false}
            style={[light(19), styles.input, { height: line }]}
          />
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} style={[hand(16), styles.label]}>Password</Text>
        </Row>
        <Row line={line}>
          <View style={styles.inline}>
            <TextInput
              accessibilityLabel="Password"
              value={password}
              onChangeText={(t) => { key(); setPassword(t); setNote(null); }}
              secureTextEntry={!shown}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              allowFontScaling={false}
              onSubmitEditing={() => void signIn()}
              style={[light(19), styles.input, { height: line }]}
            />
            <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'} onPress={() => { tap(); setShown(!shown); }} hitSlop={12}>
              {shown ? <EyeOff size={22 * s} color="#7a4a21" /> : <Eye size={22 * s} color="#7a4a21" />}
            </Pressable>
          </View>
        </Row>
        <Row line={line}>
          <Pressable accessibilityRole="button" onPress={() => { tap(); setNote('The forgot password page comes next. For now, reset it on the website.'); }} style={styles.right}>
            <Text allowFontScaling={false} style={[hand(15), styles.link]}>Forgot password?</Text>
          </Pressable>
        </Row>

        {note && (
          <View style={styles.note} accessibilityLiveRegion="polite">
            {note === NO_MATCH ? (
              <>
                <Text allowFontScaling={false} style={[hand(19), styles.label]}>Hmm, that didn&apos;t open the book!</Text>
                <Text allowFontScaling={false} style={light(15)}>New here? Join us first. It takes a minute.</Text>
                <Text allowFontScaling={false} style={light(15)}>Already have one? Check for a small typo, or reset your password.</Text>
                <Text allowFontScaling={false} style={light(15)}>Joined with Google? Use the Google button. Joined with GitHub? Use “Forgot password?” to set one.</Text>
              </>
            ) : (
              <Text allowFontScaling={false} style={light(16)}>{note}</Text>
            )}
          </View>
        )}

        <Row line={line} rows={2}>
          <Pressable
            accessibilityRole="button"
            disabled={!ready}
            onPress={() => void signIn()}
            style={[styles.button, { height: line * 1.4, borderRadius: line, marginBottom: line * 0.25, opacity: ready || busy === 'email' ? 1 : 0.55 }]}>
            {busy === 'email' ? <ActivityIndicator color="#ffd95a" /> : <Text allowFontScaling={false} style={[hand(21), styles.buttonText]}>Sign in</Text>}
          </Pressable>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} style={[light(15), styles.centre]}>─────  or  ─────</Text>
        </Row>
        <Row line={line} rows={2}>
          <Pressable
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => void google()}
            style={[styles.ghost, { height: line * 1.3, borderRadius: line, marginBottom: line * 0.3 }]}>
            {busy === 'google' ? <ActivityIndicator color="#7a4a21" /> : <Text allowFontScaling={false} style={[hand(18), styles.label]}>G   Google</Text>}
          </Pressable>
        </Row>
        <Row line={line}>
          <Pressable accessibilityRole="button" onPress={() => { tap(); setNote('The join page comes next. For now, join on the website.'); }}>
            <Text allowFontScaling={false} style={[hand(18), styles.link, styles.centre]}>New here? Join us</Text>
          </Pressable>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[light(14), styles.centre]}>
            Your chats, notes and photos stay private to you.
          </Text>
        </Row>
        <Row line={line}>
          <Pressable accessibilityRole="link" onPress={() => { tap(); void WebBrowser.openBrowserAsync(PRIVACY_URL); }}>
            <Text allowFontScaling={false} style={[light(14), styles.link, styles.centre]}>Privacy Policy</Text>
          </Pressable>
        </Row>
      </KeyboardAwareScrollView>
      <Rings height={ringHeight} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BookColors.paper },
  margin: { position: 'absolute', top: 0, bottom: 0, left: 44, width: 1.5, backgroundColor: 'rgba(176,69,58,0.55)' },
  hand: { fontFamily: BookFonts.hand, includeFontPadding: false },
  light: { fontFamily: BookFonts.handLight, color: '#5a3412', includeFontPadding: false },
  maroon: { color: '#8a2f3b' },
  label: { color: '#7a4a21' },
  link: { color: '#8a2f3b', textDecorationLine: 'underline' },
  centre: { textAlign: 'center' },
  right: { alignSelf: 'flex-end' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { flex: 1, padding: 0 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  bubble: { flex: 1, borderWidth: 1.5, borderColor: 'rgba(122,74,33,0.6)', borderRadius: 16, backgroundColor: '#fffaf0', paddingHorizontal: 12, paddingVertical: 8 },
  note: { marginLeft: 52, marginRight: 14, marginTop: 8, padding: 12, gap: 4, borderRadius: 10, backgroundColor: '#fff4c7', borderWidth: 1, borderStyle: 'dashed', borderColor: '#b98a2e' },
  button: { alignSelf: 'center', minWidth: 180, alignItems: 'center', justifyContent: 'center', backgroundColor: BookColors.emerald },
  buttonText: { color: '#ffd95a' },
  ghost: { alignSelf: 'center', minWidth: 180, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#7a4a21' },
});
