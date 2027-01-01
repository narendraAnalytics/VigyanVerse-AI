import Animated, { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const INK = '#221e17';
const BODY = 'M46 10 H74 V44 L106 112 Q110 126 96 126 H24 Q10 126 14 112 L46 44 Z';
const bob = { from: { transform: [{ translateY: 0 }] }, to: { transform: [{ translateY: -5 }] } };

/** Bindu, the website's study companion: a little conical flask with a face. */
export function Bindu({ size, thinking }: { size: number; thinking?: boolean }) {
  const still = useReducedMotion();
  return (
    <Animated.View
      style={[
        { width: size, height: size * 1.15 },
        !still && { animationName: bob, animationDuration: '1.6s', animationIterationCount: 'infinite', animationDirection: 'alternate', animationTimingFunction: 'ease-in-out' },
      ]}>
      <Svg viewBox="0 0 120 138" width="100%" height="100%">
        <Defs>
          <LinearGradient id="glass" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#fdf8ec" />
            <Stop offset="1" stopColor="#efe3c6" />
          </LinearGradient>
          <LinearGradient id="liquid" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#5fb36b" />
            <Stop offset="1" stopColor="#1f5f5b" />
          </LinearGradient>
          <ClipPath id="body">
            <Path d={BODY} />
          </ClipPath>
        </Defs>
        <Ellipse cx={60} cy={132} rx={38} ry={5} fill="rgba(34,30,23,0.18)" />
        <Path d={BODY} fill="url(#glass)" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <G clipPath="url(#body)">
          <Path d="M0 84 Q30 78 60 84 T120 84 V140 H0 Z" fill="url(#liquid)" />
          <Circle cx={40} cy={104} r={4} fill="#a8dcb0" opacity={0.8} />
          <Circle cx={76} cy={112} r={3} fill="#a8dcb0" opacity={0.8} />
        </G>
        <Rect x={41} y={5} width={38} height={9} rx={4} fill="#c9a24a" stroke={INK} strokeWidth={3} />
        <Circle cx={46} cy={66} r={4.5} fill={INK} />
        <Circle cx={74} cy={66} r={4.5} fill={INK} />
        <Circle cx={47.5} cy={64.5} r={1.4} fill="#fff" />
        <Circle cx={75.5} cy={64.5} r={1.4} fill="#fff" />
        <Circle cx={38} cy={75} r={4} fill="#e8907a" opacity={0.55} />
        <Circle cx={82} cy={75} r={4} fill="#e8907a" opacity={0.55} />
        <Path d={thinking ? 'M54 78 H66' : 'M52 76 Q60 84 68 76'} fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
        <Path d="M74 8 Q92 -4 100 10 Q86 18 74 8 Z" fill="#3d7a45" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}
