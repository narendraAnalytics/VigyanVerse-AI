import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Rings } from '@/components/cover/rings';
import { Row } from '@/components/home/ruled';
import { BookColors, BookFonts } from '@/constants/book';
import { key, tap } from '@/lib/feel';
import { PASSWORD_RULES } from '@/lib/password-rules';

// The ruled page with a form on it: used by Sign in and Join us.

const PRIVACY_URL = 'https://vigyanverseai.live/privacy';

/** Sizes that follow the phone: the line height and the two handwritten fonts. */
export function useForm() {
  const { s } = usePageMetrics();
  const line = Math.round(38 * s);
  const hand = (size: number) => [form.hand, { fontSize: size * s }];
  const light = (size: number) => [form.light, { fontSize: size * s }];
  return { s, line, hand, light };
}

export function PaperPage({ children }: { children: ReactNode }) {
  const { bottom, ringHeight, height } = usePageMetrics();
  const { s, line, hand } = useForm();
  return (
    <View style={form.page}>
      <View style={form.margin} />
      <KeyboardAwareScrollView
        style={{ marginTop: ringHeight + 54 }}
        contentContainerStyle={{ paddingBottom: bottom + 12, minHeight: height - ringHeight - 54 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={line * 2}>
        <Row line={line}>
          <Pressable accessibilityRole="button" onPress={() => { tap(); router.back(); }} hitSlop={12} style={form.inline}>
            <ChevronLeft size={20 * s} color="#8a2f3b" />
            <Text allowFontScaling={false} style={[hand(17), form.maroon]}>Back</Text>
          </Pressable>
        </Row>
        {children}
      </KeyboardAwareScrollView>
      <Rings height={ringHeight} />
    </View>
  );
}

/** A label line and a writing line. `secret` hides the letters and adds the eye. */
export function Field({ label, secret, onChangeText, ...props }: TextInputProps & { label: string; secret?: boolean }) {
  const { s, line, hand, light } = useForm();
  const [shown, setShown] = useState(false);
  return (
    <>
      <Row line={line}>
        <Text allowFontScaling={false} style={[hand(16), form.label]}>{label}</Text>
      </Row>
      <Row line={line}>
        <View style={form.inline}>
          <TextInput
            accessibilityLabel={label}
            autoCapitalize="none"
            autoCorrect={false}
            allowFontScaling={false}
            placeholderTextColor="rgba(90,52,18,0.4)"
            secureTextEntry={secret && !shown}
            onChangeText={(t) => { key(); onChangeText?.(t); }}
            style={[light(19), form.input, { height: line }]}
            {...props}
          />
          {secret && (
            <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'} onPress={() => { tap(); setShown(!shown); }} hitSlop={12}>
              {shown ? <EyeOff size={22 * s} color="#7a4a21" /> : <Eye size={22 * s} color="#7a4a21" />}
            </Pressable>
          )}
        </View>
      </Row>
    </>
  );
}

/** The five password rules, ticked as the student types. */
export function PasswordChecklist({ password }: { password: string }) {
  const { line, light } = useForm();
  return PASSWORD_RULES.map((rule) => {
    const ok = rule.test(password);
    return (
      <Row key={rule.label} line={line}>
        <Text allowFontScaling={false} accessibilityLabel={`${rule.label}: ${ok ? 'done' : 'not yet'}`} style={[light(15), { color: ok ? '#3d7a45' : '#8a6a4a' }]}>
          {ok ? '✓' : '○'}  {rule.label}
        </Text>
      </Row>
    );
  });
}

export function MainButton({ label, busy, disabled, onPress }: { label: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  const { line, hand } = useForm();
  return (
    <Row line={line} rows={2}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPress}
        style={[form.button, { height: line * 1.4, borderRadius: line, marginBottom: line * 0.25, opacity: !disabled || busy ? 1 : 0.55 }]}>
        {busy ? <ActivityIndicator color="#ffd95a" /> : <Text allowFontScaling={false} style={[hand(21), form.buttonText]}>{label}</Text>}
      </Pressable>
    </Row>
  );
}

export function OrGoogle({ busy, disabled, onPress }: { busy: boolean; disabled: boolean; onPress: () => void }) {
  const { line, hand, light } = useForm();
  return (
    <>
      <Row line={line}>
        <Text allowFontScaling={false} style={[light(15), form.centre]}>─────  or  ─────</Text>
      </Row>
      <Row line={line} rows={2}>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={onPress}
          style={[form.ghost, { height: line * 1.3, borderRadius: line, marginBottom: line * 0.3 }]}>
          {busy ? <ActivityIndicator color="#7a4a21" /> : <Text allowFontScaling={false} style={[hand(18), form.label]}>G   Google</Text>}
        </Pressable>
      </Row>
    </>
  );
}

export function PrivacyLink() {
  const { line, light } = useForm();
  return (
    <Row line={line}>
      <Pressable accessibilityRole="link" onPress={() => { tap(); void WebBrowser.openBrowserAsync(PRIVACY_URL); }}>
        <Text allowFontScaling={false} style={[light(14), form.link, form.centre]}>Privacy Policy</Text>
      </Pressable>
    </Row>
  );
}

export const form = StyleSheet.create({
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
  button: { alignSelf: 'center', minWidth: 180, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: BookColors.emerald },
  buttonText: { color: '#ffd95a' },
  ghost: { alignSelf: 'center', minWidth: 180, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#7a4a21' },
});
