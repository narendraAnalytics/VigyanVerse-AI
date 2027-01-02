import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

// The five tab icons (Lucide's shapes), each cut into a still part and a moving part. Each moves once when its tab is
// tapped (`play` counts the taps), then rests. Phones with animations turned off jump straight to the resting picture.

export type IconName = 'index' | 'learn' | 'ask' | 'exams' | 'me';
type Look = { color: string; fill: string; stroke: number };

const out = Easing.out(Easing.cubic);
const both = Easing.inOut(Easing.cubic);
const ms = (to: number, duration: number) => withTiming(to, { duration, easing: both });

function Layer({ size, look, children }: { size: number; look: Look; children: React.ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={look.color} strokeWidth={look.stroke} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
  );
}

/** Home: two solid pages lift off the right side and fall over to the left, one after the other. */
function Book({ size, look, play }: Props) {
  const first = useSharedValue(0);
  const second = useSharedValue(0);
  useEffect(() => {
    if (!play) return;
    const turn = () => withTiming(1, { duration: 620, easing: both });
    first.set(0);
    second.set(0);
    first.set(turn());
    second.set(withDelay(260, turn()));
  }, [play, first, second]);
  const one = usePage(first, size);
  const two = usePage(second, size);

  return (
    <>
      <Layer size={size} look={look}>
        <Path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" fill={look.fill} fillOpacity={0.16} />
        <Path d="M12 5v16" />
      </Layer>
      {[one, two].map((style, i) => (
        <Animated.View key={i} style={[styles.over, style]}>
          <Layer size={size} look={look}>
            {/* Filled in the icon's colour: an outline alone looks like the book itself and is not seen. */}
            <Path d="M12 5a5 5 0 0 1 4-2l4 .002A2 2 0 0 1 22 5v12a2 2 0 0 1-1.999 2H16a5 5 0 0 0-4 2z" fill={look.color} fillOpacity={i ? 0.45 : 0.8} />
          </Layer>
        </Animated.View>
      ))}
    </>
  );
}

/** A page hinged on the spine (the middle of the icon): it narrows, rises above the book, then opens to the left. */
function usePage(turn: SharedValue<number>, size: number) {
  return useAnimatedStyle(() => {
    const at = turn.get();
    const up = Math.sin(at * Math.PI);
    return {
      opacity: at > 0 && at < 1 ? 1 : 0,
      transform: [{ translateY: -up * size * 0.22 }, { scaleX: Math.cos(at * Math.PI) }, { scaleY: 1 + up * 0.12 }],
    };
  });
}

/** Learn: the cap hops and its tassel swings. */
function Cap({ size, look, play }: Props) {
  const hop = useSharedValue(0);
  const swing = useSharedValue(0);
  useEffect(() => {
    if (!play) return;
    hop.set(withSequence(ms(-8, 200), ms(0, 220), ms(-3, 120), ms(0, 120)));
    swing.set(withDelay(150, withSequence(ms(50, 160), ms(-35, 200), ms(18, 160), ms(0, 150))));
  }, [play, hop, swing]);
  const cap = useAnimatedStyle(() => ({ transform: [{ translateY: hop.get() }] }));
  const tassel = useAnimatedStyle(() => ({ transform: [{ rotate: `${swing.get()}deg` }] }));
  const unit = size / 24;

  return (
    <Animated.View style={[styles.fill, cap]}>
      <Layer size={size} look={look}>
        <Path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" fill={look.fill} fillOpacity={0.16} />
        <Path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </Layer>
      <Animated.View style={[styles.over, { transformOrigin: [22 * unit, 10 * unit, 0] }, tassel]}>
        <Layer size={size} look={look}>
          <Path d="M22 10v6" />
        </Layer>
      </Animated.View>
    </Animated.View>
  );
}

/** Ask: the big star turns and the two small sparks twinkle. */
function Stars({ size, look, play }: Props) {
  const spin = useSharedValue(0);
  const twinkle = useSharedValue(1);
  useEffect(() => {
    if (!play) return;
    spin.set(0);
    // The star has four equal points, so a quarter turn ends looking as it began.
    spin.set(withTiming(90, { duration: 850, easing: out }));
    twinkle.set(withSequence(ms(0, 160), ms(1.9, 240), ms(0.4, 180), ms(1, 200)));
  }, [play, spin, twinkle]);
  const star = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.get()}deg` }, { scale: 1 + Math.sin((spin.get() * Math.PI) / 90) * 0.35 }] }));
  const spark = useAnimatedStyle(() => ({ transform: [{ scale: twinkle.get() }], opacity: Math.min(twinkle.get(), 1) }));
  const unit = size / 24;

  return (
    <>
      <Animated.View style={[styles.fill, star]}>
        <Layer size={size} look={look}>
          <Path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" fill={look.fill} fillOpacity={0.35} />
        </Layer>
      </Animated.View>
      <Animated.View style={[styles.over, { transformOrigin: [20 * unit, 4 * unit, 0] }, spark]}>
        <Layer size={size} look={look}>
          <Path d="M20 2v4M22 4h-4" />
        </Layer>
      </Animated.View>
      <Animated.View style={[styles.over, { transformOrigin: [4 * unit, 20 * unit, 0] }, spark]}>
        <Layer size={size} look={look}>
          <Circle cx="4" cy="20" r="2" />
        </Layer>
      </Animated.View>
    </>
  );
}

/** Exams: the tick writes itself on the paper, from left to right, then stands out for a moment. */
function Paper({ size, look, play }: Props) {
  const written = useSharedValue(1);
  const stamp = useSharedValue(1);
  useEffect(() => {
    if (!play) return;
    written.set(0);
    written.set(withDelay(150, withTiming(1, { duration: 520, easing: both })));
    stamp.set(withDelay(680, withSequence(ms(1.45, 160), ms(1, 180))));
  }, [play, written, stamp]);
  const unit = size / 24;
  // A window over the tick that widens: it starts left of the tick and ends right of it.
  const window = useAnimatedStyle(() => ({ width: (7.5 + 9 * written.get()) * unit }));
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: stamp.get() }] }));

  return (
    <>
      <Layer size={size} look={look}>
        <Path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" fill={look.fill} fillOpacity={0.16} />
        <Path d="M14 2v5a1 1 0 0 0 1 1h5" />
      </Layer>
      <Animated.View style={[styles.over, { transformOrigin: [12 * unit, 15 * unit, 0] }, pop]}>
        <Animated.View style={[styles.window, window]}>
          <Layer size={size} look={{ ...look, stroke: look.stroke + 0.5 }}>
            <Path d="m9 15 2 2 4-4" />
          </Layer>
        </Animated.View>
      </Animated.View>
    </>
  );
}

/** Me: the head nods, like saying hello. */
function Person({ size, look, play }: Props) {
  const nod = useSharedValue(0);
  useEffect(() => {
    if (!play) return;
    nod.set(withSequence(ms(5, 160), ms(-2, 150), ms(4, 150), ms(0, 160)));
  }, [play, nod]);
  const head = useAnimatedStyle(() => ({ transform: [{ translateY: nod.get() }] }));

  return (
    <>
      <Layer size={size} look={look}>
        <Path d="M20 21a8 8 0 0 0-16 0" fill={look.fill} fillOpacity={0.16} />
      </Layer>
      <Animated.View style={[styles.over, head]}>
        <Layer size={size} look={look}>
          <Circle cx="12" cy="8" r="5" fill={look.fill} fillOpacity={0.16} />
        </Layer>
      </Animated.View>
    </>
  );
}

type Props = { size: number; look: Look; play: number };

const DRAWINGS = { index: Book, learn: Cap, ask: Stars, exams: Paper, me: Person };

export function TabIcon({ name, size, color, fill, stroke, play }: { name: IconName; size: number; color: string; fill: string; stroke: number; play: number }) {
  const Drawing = DRAWINGS[name];
  const big = useSharedValue(0);
  useEffect(() => {
    if (play) big.set(withSequence(ms(1, 180), withDelay(560, ms(0, 220))));
  }, [play, big]);
  // The Ask icon sits inside its button, so it only grows.
  const rise = name === 'ask' ? 0 : 4;
  const grow = useAnimatedStyle(() => ({ transform: [{ translateY: -big.get() * rise }, { scale: 1 + big.get() * 0.3 }] }));

  return (
    <Animated.View style={[{ width: size, height: size }, grow]}>
      <Drawing size={size} look={{ color, fill, stroke }} play={play} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  window: { height: '100%', overflow: 'hidden' },
});
