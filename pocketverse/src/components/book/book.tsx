import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Cover } from '@/components/cover/cover';
import { Rings } from '@/components/cover/rings';
import { HomePage } from '@/components/home/home-page';

const FLICK = 800;
// A whole turn takes this long; a cover let go part-way takes its share of it.
const TURN_MS = 1300;
const EDGE_SHADOW = 70;

/** The top-hinged book: the cover lifts up from the rings to show the home page, and swipes back down. */
export function Book() {
  const { height, ringHeight } = usePageMetrics();
  // 0 = cover shut, 1 = cover lifted out of sight.
  const turn = useSharedValue(0);
  const [open, setOpen] = useState(false);
  const reach = height * 0.75;
  // The cover hangs this far below the rings. The eye is kept far away: a near eye makes the lower edge
  // grow downwards at first, so the cover does not seem to rise.
  const hang = height - ringHeight;
  const eye = height * 5;

  const settle = (to: 0 | 1) => {
    'worklet';
    const duration = Math.max(TURN_MS * Math.abs(to - turn.get()), 450);
    turn.set(withTiming(to, { duration, easing: Easing.inOut(Easing.sin) }));
    scheduleOnRN(setOpen, to === 1);
  };

  const lift = usePanGesture({
    activeOffsetY: [-10, 10],
    onUpdate: (e) => {
      'worklet';
      turn.set(Math.min(Math.max(-e.translationY / reach, 0), 1));
    },
    onDeactivate: (e) => {
      'worklet';
      const up = e.velocityY < -FLICK || (turn.get() > 0.33 && e.velocityY < FLICK);
      settle(up ? 1 : 0);
    },
  });

  const lower = usePanGesture({
    activeOffsetY: [-10, 10],
    onUpdate: (e) => {
      'worklet';
      turn.set(Math.min(Math.max(1 - e.translationY / reach, 0), 1));
    },
    onDeactivate: (e) => {
      'worklet';
      const down = e.velocityY > FLICK || (turn.get() < 0.67 && e.velocityY > -FLICK);
      settle(down ? 0 : 1);
    },
  });

  // The phone's back button closes the page before it leaves the app.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      settle(0);
      return true;
    });
    return () => sub.remove();
  });

  // The cover turns around the line of the rings, its lower edge coming towards the student.
  const cover = useAnimatedStyle(() => ({
    opacity: turn.get() > 0.995 ? 0 : 1,
    transform: [{ perspective: eye }, { rotateX: `${turn.get() * 90}deg` }],
  }));
  const coverShade = useAnimatedStyle(() => ({ opacity: turn.get() * 0.45 }));
  const boardEdge = useAnimatedStyle(() => ({ opacity: Math.min(turn.get() * 10, 1) }));
  // The shadow on the page follows the cover's lower edge up.
  const edgeShadow = useAnimatedStyle(() => {
    const angle = (turn.get() * Math.PI) / 2;
    const edge = ringHeight + (hang * Math.cos(angle) * eye) / (eye - hang * Math.sin(angle));
    return { opacity: Math.min(turn.get() * 6, 1) * (1 - turn.get() * 0.5), transform: [{ translateY: edge }] };
  });
  const pageShade = useAnimatedStyle(() => ({ opacity: (1 - turn.get()) * 0.35 }));

  return (
    <View style={styles.fill}>
      <View style={styles.fill} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
        <HomePage />
        <Animated.View style={[styles.shade, pageShade]} pointerEvents="none" />
      </View>

      <Animated.View style={[styles.edgeShadow, edgeShadow]} pointerEvents="none">
        <LinearGradient colors={['rgba(0,0,0,0.4)', 'rgba(0,0,0,0)']} style={styles.fill} />
      </Animated.View>

      <GestureDetector gesture={lift}>
        <Animated.View
          style={[styles.layer, { transformOrigin: ['50%', ringHeight, 0] }, cover]}
          pointerEvents={open ? 'none' : 'auto'}
          importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}>
          <Cover onOpen={() => settle(1)} />
          <Animated.View style={[styles.shade, coverShade]} pointerEvents="none" />
          <Animated.View style={[styles.thickness, boardEdge]} pointerEvents="none" />
        </Animated.View>
      </GestureDetector>

      {open && (
        <GestureDetector gesture={lower}>
          <View style={[styles.grip, { height: ringHeight + 70 }]} />
        </GestureDetector>
      )}

      <Rings height={ringHeight} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' },
  edgeShadow: { position: 'absolute', top: 0, left: 0, right: 0, height: EDGE_SHADOW },
  // The lower edge of the board, which catches the light as it rises.
  thickness: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, backgroundColor: '#d9c58f' },
  // The strip under the rings that pulls the cover back down.
  grip: { position: 'absolute', top: 0, left: 0, right: 0 },
});
