import { StyleSheet, Text, View } from 'react-native';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Row } from '@/components/home/ruled';
import { BookColors, BookFonts } from '@/constants/book';

const SUBJECTS = [
  { name: 'Physics', color: '#b85c12' },
  { name: 'Chemistry', color: '#b0453a' },
  { name: 'Biology', color: '#3d7a45' },
  { name: 'Civic Sense', color: '#8a6200' },
];

/** The first page under the cover: a welcome for a student who has not signed in yet. */
export function HomePage() {
  const { height, s, bottom, ringHeight } = usePageMetrics();
  const line = Math.round(38 * s);
  const top = ringHeight + 92;
  const text = { allowFontScaling: false, numberOfLines: 1, adjustsFontSizeToFit: true } as const;
  const hand = (size: number) => [styles.hand, { fontSize: size * s, lineHeight: line }];

  // Rows written below, and empty ruled rows to fill the rest of the phone.
  const written = 15;
  const spare = Math.max(Math.ceil((height - top - bottom) / line) - written, 0);

  return (
    <View style={[styles.page, { paddingTop: top }]}>
      <Row line={line}>
        <Text {...text} style={[hand(27), styles.title]}>Welcome,</Text>
      </Row>
      <Row line={line}>
        <Text {...text} style={[hand(27), styles.title]}>young scientist!</Text>
      </Row>
      <Row line={line} />
      {SUBJECTS.map((subject) => (
        <Row key={subject.name} line={line}>
          <Text {...text} style={[hand(22), { color: subject.color }]}>✦  {subject.name}</Text>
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
        <View style={[styles.button, { height: line * 1.4, borderRadius: line, marginBottom: line * 0.3 }]}>
          <Text {...text} style={hand(21)}><Text style={styles.buttonText}>Sign in</Text></Text>
        </View>
      </Row>
      <Row line={line}>
        <Text {...text} style={[hand(19), styles.join]}>New here? Join us</Text>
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
  title: { color: '#8a2f3b' },
  body: { fontFamily: BookFonts.handLight, color: '#5a3412' },
  button: { alignSelf: 'center', paddingHorizontal: 44, justifyContent: 'center', backgroundColor: BookColors.emerald },
  buttonText: { color: '#ffd95a' },
  join: { textAlign: 'center', color: '#8a2f3b', textDecorationLine: 'underline' },
});
