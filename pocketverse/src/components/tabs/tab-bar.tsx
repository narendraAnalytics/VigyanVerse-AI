import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { TabIcon } from '@/components/tabs/tab-icon';
import { BAR_HEIGHT, BAR_RAISE, TABS } from '@/components/tabs/tabs';
import { BookColors } from '@/constants/book';
import { useBookOpen } from '@/lib/book-open';
import { tap } from '@/lib/feel';
import { useSignedIn } from '@/lib/use-signed-in';

const SIDE = 14;
const INSIDE = 6;
const MEDALLION = 62;
const GLIDE = { damping: 18, stiffness: 190, mass: 0.8 };

/** A cream bar with a gold edge, floating above the bottom, with the Ask button raised in the middle. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { width } = useWindowDimensions();
  const { bottom } = usePageMetrics();
  const bookOpen = useBookOpen();
  const signedIn = useSignedIn();
  const typing = useKeyboardState((keyboard) => keyboard.isVisible);

  const current = state.routes[state.index].name;
  const index = Math.max(TABS.findIndex((t) => t.name === current), 0);
  const slot = (Math.min(width, 520) - SIDE * 2 - INSIDE * 2) / TABS.length;
  // Only for a signed-in student; out of the way under the shut cover, while the keyboard is up, and on Ask (the chat
  // gets the whole page; its heading has a Home button).
  const hidden = !signedIn || typing || current === 'ask' || (current === 'index' && !bookOpen);

  // Signing out on another tab goes back to the book: without the bar there is no other way there.
  const home = state.routes.find((r) => r.name === 'index')?.key;
  useEffect(() => {
    if (!signedIn && current !== 'index' && home) navigateToTab(home);
  }, [signedIn, current, home, navigateToTab]);

  const away = useSharedValue(hidden ? 1 : 0);
  const pill = useSharedValue(index);
  useEffect(() => {
    // It leaves at once, and waits for the cover to rise a little before it comes up.
    const back = withTiming(0, { duration: 320 });
    away.set(hidden ? withTiming(1, { duration: 220 }) : current === 'index' ? withDelay(600, back) : back);
  }, [hidden, current, away]);
  useEffect(() => {
    pill.set(withSpring(index, GLIDE));
  }, [index, pill]);

  const barStyle = useAnimatedStyle(() => ({
    opacity: 1 - away.get(),
    transform: [{ translateY: away.get() * (BAR_HEIGHT + BAR_RAISE + bottom + 20) }],
  }));
  const colors = TABS.map((t) => t.color);
  const pillStyle = useAnimatedStyle(() => ({
    // The middle has its own button, so the pill slips away under it.
    opacity: Math.min(Math.abs(pill.get() - 2), 1),
    transform: [{ translateX: pill.get() * slot }],
    backgroundColor: interpolateColor(pill.get(), [0, 1, 2, 3, 4], colors),
  }));

  const go = (key: string, focused: boolean) => {
    tap();
    const event = emitter.emit({ type: 'tabPress', target: key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(key);
  };

  return (
    <Animated.View style={[styles.wrap, { bottom: bottom + 4 }, barStyle]} pointerEvents={hidden ? 'none' : 'box-none'}>
      <View style={styles.inner} pointerEvents="box-none">
        <LinearGradient colors={['#fffaf0', '#f6ead0']} style={styles.surface} />
        <View style={styles.pillTrack} pointerEvents="none">
          <Animated.View style={[styles.pillSlot, { width: slot }, pillStyle]}>
            {/* A cream wash over the tab's colour, so the pill stays soft. */}
            <View style={styles.pillWash} />
          </Animated.View>
        </View>
        <View style={styles.row} pointerEvents="box-none">
          {TABS.map((item) => {
            const route = state.routes.find((r) => r.name === item.name);
            if (!route) return null;
            const focused = current === item.name;
            const press = () => go(route.key, focused);
            return item.name === 'ask' ? (
              <AskButton key={item.name} focused={focused} onPress={press} />
            ) : (
              <TabButton key={item.name} item={item} focused={focused} onPress={press} />
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}

function TabButton({ item, focused, onPress }: { item: (typeof TABS)[number]; focused: boolean; onPress: () => void }) {
  // Counts the taps: each one plays the icon's movement once.
  const [play, setPlay] = useState(0);
  const color = focused ? item.color : '#8c7a5e';

  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: focused }} onPress={() => {
        setPlay((n) => n + 1);
        onPress();
      }}
      style={styles.button}>
      <TabIcon name={item.name} size={26} color={color} fill={focused ? item.color : 'none'} stroke={focused ? 2.2 : 1.8} play={play} />
      <Text allowFontScaling={false} style={[styles.label, focused && styles.labelOn, { color }]}>
        {item.label}
      </Text>
    </Pressable>
  );
}

function AskButton({ focused, onPress }: { focused: boolean; onPress: () => void }) {
  const item = TABS[2];
  // One slow gold glow when the bar first appears, then still.
  const glow = useSharedValue(0);
  const press = useSharedValue(1);
  const [play, setPlay] = useState(0);
  useEffect(() => {
    glow.set(withDelay(900, withTiming(1, { duration: 1600 })));
  }, [glow]);
  const halo = useAnimatedStyle(() => ({
    opacity: glow.get() === 0 ? 0 : (1 - glow.get()) * 0.8,
    transform: [{ scale: 1 + glow.get() * 0.45 }],
  }));
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));

  return (
    <View style={styles.button} pointerEvents="box-none">
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel="Ask the AI tutor"
        accessibilityState={{ selected: focused }}
        onPress={() => {
          setPlay((n) => n + 1);
          onPress();
        }}
        onPressIn={() => press.set(withTiming(0.92, { duration: 90 }))}
        onPressOut={() => press.set(withSpring(1, GLIDE))}
        style={styles.askTouch}>
        <Animated.View style={[styles.halo, halo]} />
        <Animated.View style={[styles.medallion, pressed]}>
          <LinearGradient colors={[BookColors.clothLight, BookColors.clothDark]} style={[styles.medallionFace, focused && styles.medallionOn]}>
            <TabIcon name="ask" size={28} color={BookColors.goldLight} fill={focused ? BookColors.goldLight : 'none'} stroke={2} play={play} />
          </LinearGradient>
        </Animated.View>
        <Text allowFontScaling={false} style={[styles.label, styles.askLabel, focused && styles.labelOn]}>
          {item.label}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, height: BAR_HEIGHT + BAR_RAISE, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 520, height: '100%', paddingHorizontal: SIDE },
  surface: {
    position: 'absolute',
    left: SIDE,
    right: SIDE,
    bottom: 0,
    height: BAR_HEIGHT,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(201,162,74,0.85)',
    elevation: 12,
    shadowColor: '#3a2a10',
  },
  pillTrack: { position: 'absolute', left: SIDE + INSIDE, bottom: 7, height: BAR_HEIGHT - 14 },
  pillSlot: { height: '100%', borderRadius: 22, overflow: 'hidden', marginHorizontal: 0 },
  pillWash: { flex: 1, backgroundColor: 'rgba(255,248,232,0.86)' },
  row: { position: 'absolute', left: SIDE + INSIDE, right: SIDE + INSIDE, bottom: 0, top: 0, flexDirection: 'row' },
  button: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 12, gap: 3 },
  // The full width of its tab: a label measured to fit its letters loses the last one on Android.
  label: { alignSelf: 'stretch', textAlign: 'center', fontFamily: 'Literata_500Medium', fontSize: 11.5, includeFontPadding: false, letterSpacing: 0.2 },
  labelOn: { fontFamily: 'Literata_700Bold' },
  askTouch: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', height: BAR_HEIGHT + BAR_RAISE - 12 },
  medallion: { position: 'absolute', top: 0, width: MEDALLION, height: MEDALLION, borderRadius: MEDALLION / 2, elevation: 14, backgroundColor: BookColors.cloth },
  medallionFace: { flex: 1, borderRadius: MEDALLION / 2, borderWidth: 2.5, borderColor: BookColors.gold, alignItems: 'center', justifyContent: 'center' },
  medallionOn: { borderColor: BookColors.goldLight, borderWidth: 3.5 },
  halo: { position: 'absolute', top: 0, width: MEDALLION, height: MEDALLION, borderRadius: MEDALLION / 2, borderWidth: 3, borderColor: BookColors.gold },
  askLabel: { color: BookColors.emerald },
});
