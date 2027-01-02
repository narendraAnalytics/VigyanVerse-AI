import { ChevronRight, LucideIcon } from 'lucide-react-native';
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Rings } from '@/components/cover/rings';
import { BAR_HEIGHT, BAR_RAISE } from '@/components/tabs/tabs';
import { BookColors, BookFonts } from '@/constants/book';
import { tap } from '@/lib/feel';

export type Item = { title: string; about: string; color: string; Icon: LucideIcon; onPress?: () => void };

/** A page that hangs from the brass rings: a heading, then one card for each thing inside. */
export function TabPage({ title, note, color, items, children }: { title: string; note: string; color: string; items: Item[]; children?: ReactNode }) {
  const { bottom, ringHeight } = usePageMetrics();
  return (
    <View style={styles.page}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: ringHeight + 28, paddingBottom: bottom + BAR_HEIGHT + BAR_RAISE + 24 }]}
        showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color }]}>{title}</Text>
        <View style={[styles.underline, { backgroundColor: color }]} />
        <Text style={styles.note}>{note}</Text>
        {/* The cards settle in one after another the first time the tab opens. */}
        {items.map((item, i) => (
          <Animated.View key={item.title} entering={FadeInDown.delay(i * 60).duration(320)}>
            <Card item={item} />
          </Animated.View>
        ))}
        {children}
      </ScrollView>
      <Rings height={ringHeight} />
    </View>
  );
}

function Card({ item }: { item: Item }) {
  const { title, about, color, Icon, onPress } = item;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <View style={[styles.ribbon, { backgroundColor: color }]} />
      <View style={[styles.badge, { borderColor: color }]}>
        <Icon size={22} color={color} strokeWidth={2} fill={color} fillOpacity={0.14} />
      </View>
      <View style={styles.words}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardAbout}>{about}</Text>
      </View>
      {onPress ? <ChevronRight size={20} color={color} /> : <Text style={styles.soon}>Soon</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BookColors.paper },
  content: { paddingHorizontal: 20, gap: 12, width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontFamily: BookFonts.title, fontSize: 34, includeFontPadding: false },
  underline: { width: 44, height: 3, borderRadius: 2, marginTop: -6 },
  note: { fontFamily: BookFonts.handLight, fontSize: 17, color: '#5a3412', marginBottom: 6 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingRight: 16,
    paddingLeft: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(201,162,74,0.55)',
    backgroundColor: '#fbf4e2',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#6b4a1a',
  },
  cardPressed: { transform: [{ scale: 0.98 }] },
  ribbon: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  badge: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fffaf0' },
  words: { flex: 1, gap: 1 },
  cardTitle: { fontFamily: BookFonts.title, fontSize: 18, color: BookColors.ink },
  cardAbout: { fontFamily: BookFonts.handLight, fontSize: 14, color: '#6b5230' },
  soon: { fontFamily: BookFonts.hand, fontSize: 13, color: '#8a6a24', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(138,106,36,0.6)', borderRadius: 10, paddingHorizontal: 8, overflow: 'hidden' },
});
