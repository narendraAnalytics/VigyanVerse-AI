import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { BookColors } from '@/constants/book';

// One slow rise and one slow fall take 3 seconds together.
const slowly = {
  animationDuration: '1.5s',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
} as const;

const float = { from: { transform: [{ translateY: 3 }] }, to: { transform: [{ translateY: -3 }] } };
const glow = { from: { opacity: 0.7, transform: [{ scale: 1 }] }, to: { opacity: 1, transform: [{ scale: 1.06 }] } };

/** The logo in its cream circle, gently floating. Still when the phone has animations turned off. */
export function FloatingLogo({ size }: { size: number }) {
  const still = useReducedMotion();
  const outer = size + 14;

  return (
    <Animated.View style={[styles.centre, { width: outer, height: outer }, !still && { animationName: float, ...slowly }]}>
      <Animated.View style={[styles.halo, { borderRadius: outer }, !still && { animationName: glow, ...slowly }]} />
      <View style={[styles.centre, styles.medallion, { width: size, height: size, borderRadius: size / 2 }]}>
        <Image source={require('@/assets/images/logo.png')} style={{ width: size * 0.8, height: size * 0.8 }} contentFit="contain" />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  centre: { alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(201,162,74,0.3)' },
  medallion: { backgroundColor: BookColors.paper, borderWidth: 1.5, borderColor: BookColors.gold },
});
