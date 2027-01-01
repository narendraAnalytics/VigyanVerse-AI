import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/** One or more ruled rows. Whatever is written in them sits on the line. */
export function Row({ line, rows = 1, children }: { line: number; rows?: number; children?: ReactNode }) {
  return (
    <View style={{ height: line * rows }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.rule, { top: line * (i + 1) - 4 }]} />
      ))}
      <View style={styles.writing}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  rule: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(122,74,33,0.18)' },
  writing: { flex: 1, justifyContent: 'flex-end', paddingLeft: 58, paddingRight: 18 },
});
