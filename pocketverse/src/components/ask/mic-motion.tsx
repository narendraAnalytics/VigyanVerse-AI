import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

// The small movements that show the app is hearing the student (owner 2027-01-02). All stay still when the phone has
// animations turned off.

const BARS = [0.45, 0.75, 1, 0.65, 0.85, 0.5];

/** Green bars that follow the voice. `loudness` is the recorder's level in dB: 0 is the loudest. */
export function Bars({ loudness }: { loudness: () => number | undefined }) {
  const still = useReducedMotion();
  const [level, setLevel] = useState(0);
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (still) return;
    const tick = setInterval(() => {
      const db = loudness();
      // Quiet room about -50 dB, close speech about -10 dB. No reading = a gentle wave of its own.
      setLevel(db === undefined ? 0.4 : Math.min(1, Math.max(0, (db + 50) / 40)));
      setBeat((now) => now + 1);
    }, 100);
    return () => clearInterval(tick);
  }, [loudness, still]);

  return (
    <View style={styles.bars}>
      {BARS.map((share, i) => (
        <View key={i} style={[styles.bar, { height: 5 + 21 * level * share * (0.75 + 0.25 * Math.abs(Math.sin(beat / 2 + i))) }]} />
      ))}
    </View>
  );
}

const ring = { from: { opacity: 0.7, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 1.6 }] } };

/** Two soft rings that spread from behind the button it wraps. */
export function Rings({ children }: { children: React.ReactNode }) {
  const still = useReducedMotion();
  return (
    <View>
      {!still && ['0s', '0.7s'].map((delay) => (
        <Animated.View
          key={delay}
          style={[styles.ring, { animationName: ring, animationDuration: '1.4s', animationDelay: delay, animationIterationCount: 'infinite', animationTimingFunction: 'ease-out' }]}
        />
      ))}
      {children}
    </View>
  );
}

const hop = { '0%': { transform: [{ translateY: 0 }] }, '30%': { transform: [{ translateY: -6 }] }, '60%': { transform: [{ translateY: 0 }] }, '100%': { transform: [{ translateY: 0 }] } };

/** Three ink dots hopping while the words are written. */
export function InkDots() {
  const still = useReducedMotion();
  return (
    <View style={styles.dots}>
      {['0s', '0.15s', '0.3s'].map((delay) => (
        <Animated.View key={delay} style={[styles.dot, !still && { animationName: hop, animationDuration: '0.9s', animationDelay: delay, animationIterationCount: 'infinite' }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 3 },
  bar: { width: 4, borderRadius: 2, backgroundColor: '#2f7a4a' },
  ring: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 25, borderWidth: 2, borderColor: '#2f7a4a' },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 16 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#8a2f3b' },
});
