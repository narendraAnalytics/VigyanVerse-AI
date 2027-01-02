import { router } from 'expo-router';
import { Atom, FlaskConical, HeartHandshake, Leaf } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Row } from '@/components/home/ruled';
import { BAR_HEIGHT } from '@/components/tabs/tabs';
import { BookColors, BookFonts } from '@/constants/book';
import { tap } from '@/lib/feel';
import { supabase } from '@/lib/supabase';
import { useBookplateMissing, useFirstName, useSignedIn } from '@/lib/use-signed-in';

const SUBJECTS = [
  { name: 'Physics', color: '#b85c12', Icon: Atom },
  { name: 'Chemistry', color: '#b0453a', Icon: FlaskConical },
  { name: 'Biology', color: '#3d7a45', Icon: Leaf },
  { name: 'Civic Sense', color: '#8a6200', Icon: HeartHandshake },
];

/** The first page under the cover: a welcome for a student who has not signed in yet. */
export function HomePage({ onBack }: { onBack: () => void }) {
  const { height, s, bottom, ringHeight } = usePageMetrics();
  const line = Math.round(38 * s);
  const signedIn = useSignedIn();
  const name = useFirstName();
  const noBookplate = useBookplateMissing(signedIn);
  const top = ringHeight + 92;
  const text = { allowFontScaling: false, numberOfLines: 1, adjustsFontSizeToFit: true } as const;
  const hand = (size: number) => [styles.hand, { fontSize: size * s, lineHeight: line }];

  // Rows written below, and empty ruled rows to fill the rest of the phone.
  const written = 15;
  const spare = Math.max(Math.ceil((height - top - bottom - BAR_HEIGHT) / line) - written, 0);

  return (
    <View style={[styles.page, { paddingTop: top }]}>
      <Pressable accessibilityRole="button" onPress={onBack} hitSlop={10} style={[styles.back, { top: ringHeight + 22 }]}>
        <Text allowFontScaling={false} style={[styles.hand, styles.backText, { fontSize: 15 * s }]}>
          ﹀  Swipe down for the cover
        </Text>
      </Pressable>
      <Row line={line}>
        <Text {...text} style={[hand(27), styles.title]}>{signedIn ? (name ? `Welcome back ${name},` : 'Welcome back,') : 'Welcome,'}</Text>
      </Row>
      <Row line={line}>
        <Text {...text} style={[hand(27), styles.title]}>young scientist!</Text>
      </Row>
      <Row line={line} />
      {SUBJECTS.map((subject) => (
        <Row key={subject.name} line={line}>
          <View style={styles.subject}>
            <View style={{ height: line, justifyContent: 'center' }}>
              <subject.Icon size={24 * s} color={subject.color} strokeWidth={2.2} />
            </View>
            <Text {...text} style={[hand(22), { color: subject.color }]}>{subject.name}</Text>
          </View>
        </Row>
      ))}
      <Row line={line} />
      <Row line={line}>
        <Text {...text} style={[hand(19), styles.body]}>Ask a doubt, check your</Text>
      </Row>
      <Row line={line}>
        <Text {...text} style={[hand(19), styles.body]}>homework, sit a practice</Text>
      </Row>
      <Row line={line}>
        <Text {...text} style={[hand(19), styles.body]}>exam.</Text>
      </Row>
      <Row line={line} />
      <Row line={line} rows={2}>
        <Pressable
          accessibilityRole="button"
          // This phone only: the website stays signed in.
          onPress={() => {
            tap();
            if (signedIn) void supabase.auth.signOut({ scope: 'local' });
            else router.push('/sign-in');
          }}
          style={[styles.button, { height: line * 1.4, borderRadius: line, marginBottom: line * 0.3 }]}>
          <Text {...text} style={hand(21)}>
            <Text style={styles.buttonText}>{signedIn ? 'Sign out' : 'Sign in'}</Text>
          </Text>
        </Pressable>
      </Row>
      <Row line={line}>
        {noBookplate ? (
          <Pressable accessibilityRole="button" onPress={() => { tap(); router.push('/bookplate'); }}>
            <Text {...text} style={[hand(19), styles.join]}>Fill your bookplate</Text>
          </Pressable>
        ) : signedIn ? (
          <Text {...text} style={[hand(19), styles.join]}>You are signed in</Text>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => { tap(); router.push('/join'); }}>
            <Text {...text} style={[hand(19), styles.join]}>New here? Join us</Text>
          </Pressable>
        )}
      </Row>
      <Row line={line} rows={spare || 1} />
      <View style={styles.margin} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BookColors.paper, overflow: 'hidden' },
  margin: { position: 'absolute', top: 0, bottom: 0, left: 44, width: 1.5, backgroundColor: 'rgba(176,69,58,0.55)' },
  hand: { fontFamily: BookFonts.hand, includeFontPadding: false },
  back: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 4, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(138,47,59,0.4)', borderStyle: 'dashed', backgroundColor: BookColors.paper, zIndex: 1 },
  backText: { color: '#8a2f3b' },
  subject: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  title: { color: '#8a2f3b' },
  body: { fontFamily: BookFonts.handLight, color: '#5a3412' },
  button: { alignSelf: 'center', paddingHorizontal: 44, justifyContent: 'center', backgroundColor: BookColors.emerald },
  buttonText: { color: '#ffd95a' },
  join: { textAlign: 'center', color: '#8a2f3b', textDecorationLine: 'underline' },
});
