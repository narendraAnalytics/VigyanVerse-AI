import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

import { CornerFan } from '@/components/cover/corner-fan';
import { FloatingLogo } from '@/components/cover/floating-logo';
import { Rings } from '@/components/cover/rings';
import { BookColors, BookFonts } from '@/constants/book';

// Each handwritten line stays on one line, shrinking a little on a narrow phone.
const line = { allowFontScaling: false, numberOfLines: 1, adjustsFontSizeToFit: true } as const;

/** The front cover: emerald cloth, a gold Art Deco frame and the rings, filling the phone top to bottom. */
export function Cover() {
  const { width, height } = useWindowDimensions();
  // One scale for everything, so a short phone and a tall phone both fit.
  const s = Math.min(width / 390, height / 820, 1.4);

  // Read once, not live: the layout must not jump when a touch brings the phone's bars back.
  const top = Math.max(initialWindowMetrics?.insets.top ?? 0, 24);
  const bottom = Math.max(initialWindowMetrics?.insets.bottom ?? 0, 24);
  const ringHeight = Math.max(top - 4, 24);
  const fan = 72 * s;
  const logo = 210 * s;

  return (
    <LinearGradient
      colors={[BookColors.clothLight, BookColors.cloth, BookColors.clothDark]}
      locations={[0, 0.7, 1]}
      style={styles.cover}>
      <View style={[styles.frame, { top: ringHeight + 12, bottom: bottom + 8 }]}>
        <View style={styles.innerLine} />
        <CornerFan size={fan} style={styles.bottomLeft} />
        <CornerFan size={fan} style={styles.bottomRight} />
        <CornerFan size={fan} style={styles.topLeft} />
        <CornerFan size={fan} style={styles.topRight} />

        <View style={styles.middle}>
          <Text allowFontScaling={false} style={[styles.kicker, { fontSize: 18 * s }]}>
            Class 10 Science
          </Text>
          <View style={{ marginTop: 24 * s }}>
            <FloatingLogo size={logo} />
          </View>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[styles.title, { fontSize: 46 * s, marginTop: 28 * s }]}>
            <Text style={styles.vigyan}>Vigyan</Text>
            <Text style={styles.verse}>Verse</Text>
          </Text>
          <Text allowFontScaling={false} style={[styles.ai, { fontSize: 26 * s }]}>
            AI
          </Text>
          <View style={{ alignSelf: 'stretch', gap: 6 * s, marginTop: 22 * s }}>
            <Text {...line} style={[styles.hand, { fontSize: 21 * s }]}>
              <Text style={styles.physics}>Physics</Text>
              <Text style={styles.dot}>  •  </Text>
              <Text style={styles.chemistry}>Chemistry</Text>
              <Text style={styles.dot}>  •  </Text>
              <Text style={styles.biology}>Biology</Text>
            </Text>
            <Text {...line} style={[styles.hand, styles.learn, { fontSize: 20 * s }]}>
              Learn Science. Understand Life.
            </Text>
            <Text {...line} numberOfLines={2} style={[styles.hand, styles.civic, { fontSize: 17 * s }]}>
              Your Education Is Incomplete{'\n'}Without Civic Sense.
            </Text>
          </View>
        </View>

        <View style={[styles.open, { bottom: fan * 0.55 }]}>
          <Text allowFontScaling={false} style={[styles.chevron, { fontSize: 22 * s }]}>
            ︿
          </Text>
          <Text allowFontScaling={false} style={[styles.openText, { fontSize: 17 * s }]}>
            Swipe up to open
          </Text>
        </View>
      </View>

      <Rings height={ringHeight} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  cover: { flex: 1 },
  frame: { position: 'absolute', left: 14, right: 14, borderWidth: 1.5, borderColor: BookColors.gold },
  innerLine: { position: 'absolute', top: 5, left: 5, right: 5, bottom: 5, borderWidth: 1, borderColor: 'rgba(201,162,74,0.7)' },
  bottomLeft: { left: 5, bottom: 5 },
  bottomRight: { right: 5, bottom: 5, transform: [{ scaleX: -1 }] },
  topLeft: { left: 5, top: 5, transform: [{ scaleY: -1 }] },
  topRight: { right: 5, top: 5, transform: [{ scale: -1 }] },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingBottom: 40 },
  kicker: { fontFamily: BookFonts.titleItalic, color: BookColors.gold },
  title: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: BookFonts.title,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 4,
  },
  vigyan: { color: '#ffbe4d' },
  verse: { color: '#b9e67a' },
  ai: { fontFamily: BookFonts.titleItalic, color: BookColors.gold },
  hand: { textAlign: 'center', fontFamily: BookFonts.hand },
  physics: { color: '#ffb25c' },
  chemistry: { color: '#ff9d8a' },
  biology: { color: '#a8e06c' },
  dot: { color: BookColors.gold },
  learn: { color: '#ffd95a' },
  civic: { color: '#ffc4a3' },
  open: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  chevron: { color: BookColors.gold },
  openText: { fontFamily: BookFonts.titleItalic, color: BookColors.gold },
});
