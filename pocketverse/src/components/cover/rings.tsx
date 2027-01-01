import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { BookColors } from '@/constants/book';

const COUNT = 6;

/** The brass rings along the top edge that the pages will hang from. */
export function Rings({ height }: { height: number }) {
  return (
    <View style={[styles.row, { height: height + 8 }]} pointerEvents="none">
      {Array.from({ length: COUNT }, (_, i) => (
        <View key={i} style={styles.slot}>
          <View style={styles.hole} />
          <LinearGradient
            colors={[BookColors.goldDark, BookColors.goldLight, BookColors.goldDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.ring, { height }]}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-evenly' },
  slot: { width: 20, alignItems: 'center' },
  hole: { position: 'absolute', bottom: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: '#0a2221' },
  ring: { width: 8, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
});
