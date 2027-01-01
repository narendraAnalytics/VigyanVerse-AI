import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';

import { BookColors } from '@/constants/book';

const SPOKES = [12, 24, 36, 48, 60, 72];

/** One Art Deco corner fan (a quarter sunburst), drawn for the bottom-left corner; flipped for the others. */
export function CornerFan({ size, style }: { size: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ position: 'absolute' }, style]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 80 80">
        <G fill="none" stroke={BookColors.gold} strokeWidth={1.4}>
          <Path d="M4 76 A72 72 0 0 1 76 4" />
          <Path d="M4 60 A56 56 0 0 1 60 4" />
          <Path d="M4 44 A40 40 0 0 1 44 4" />
          {SPOKES.map((angle) => {
            const r = (angle * Math.PI) / 180;
            return <Line key={angle} x1={4} y1={76} x2={4 + 72 * Math.sin(r)} y2={76 - 72 * Math.cos(r)} strokeWidth={0.8} />;
          })}
        </G>
        <Circle cx={4} cy={76} r={5} fill={BookColors.gold} />
      </Svg>
    </View>
  );
}
