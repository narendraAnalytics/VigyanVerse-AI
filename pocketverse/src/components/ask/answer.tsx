import { BookCheck, Flag, Square, Volume2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EnrichedMarkdownText } from 'react-native-enriched-markdown';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { BookColors, BookFonts } from '@/constants/book';
import { tap } from '@/lib/feel';
import { markImportant } from '@/lib/important';
import { ncertBadges } from '@/lib/ncert-badge';
import { listen, stopListening, useListen } from '@/lib/listen';
import { Message, reportAnswer, rupees, useTutor } from '@/lib/tutor';

// Everything in the chat looks written in a student's notebook: maroon ink for the question, green for the answer,
// orange on a highlighter for the important words.
const QUESTION = '#8a2f3b';
const ANSWER = '#1f5c36';

const hand = { fontFamily: BookFonts.handLight, fontSize: 18, lineHeight: 30, color: ANSWER };
const MARKDOWN = {
  paragraph: { ...hand, marginBottom: 8 },
  list: { ...hand, bulletColor: ANSWER, markerColor: ANSWER },
  h1: { ...hand, fontFamily: BookFonts.hand, fontSize: 21 },
  h2: { ...hand, fontFamily: BookFonts.hand, fontSize: 20 },
  h3: { ...hand, fontFamily: BookFonts.hand },
  strong: { fontFamily: BookFonts.hand, color: '#b4530a' },
};

const REASONS = [
  ['wrong', 'It is wrong'],
  ['unclear', 'Hard to follow'],
  ['unsafe', 'Not nice or not safe'],
] as const;

export function Question({ text }: { text: string }) {
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={styles.question}>
      <Text style={styles.questionText}>{text}</Text>
    </Animated.View>
  );
}

export function Answer({ message, question }: { message: Message; question: string }) {
  const [report, setReport] = useState<'closed' | 'choose' | 'sending' | 'sent' | 'failed'>('closed');
  const badges = ncertBadges(message.citations);

  const send = async (reason: (typeof REASONS)[number][0]) => {
    tap();
    setReport('sending');
    setReport((await reportAnswer(message, reason)) ? 'sent' : 'failed');
  };

  return (
    <Animated.View entering={FadeInDown.duration(320)} style={styles.answer}>
      <View style={styles.margin} />
      {message.label ? <Text style={styles.label}>{message.label}</Text> : null}
      <EnrichedMarkdownText markdown={markImportant(message.text, question)} markdownStyle={MARKDOWN} selectable />
      {message.diagram ? <Text style={styles.label}>The drawing for this one is not in the app yet.</Text> : null}
      {badges.map((badge) => (
        <View key={badge} style={styles.badge}>
          <BookCheck size={15} color="#2f6b2f" />
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ))}
      <View style={styles.foot}>
        <Listen message={message} />
        {report === 'sent' ? (
          <Text style={styles.thanks}>Thank you, we will check it.</Text>
        ) : report === 'closed' || report === 'failed' ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Report this answer" hitSlop={10} onPress={() => { tap(); setReport('choose'); }} style={styles.flag}>
            <Flag size={14} color="#8c6a4a" />
            <Text style={styles.flagText}>{report === 'failed' ? 'Could not send. Try again' : 'Report'}</Text>
          </Pressable>
        ) : (
          REASONS.map(([reason, words]) => (
            <Pressable key={reason} accessibilityRole="button" disabled={report === 'sending'} onPress={() => send(reason)} style={styles.reason}>
              <Text style={styles.flagText}>{words}</Text>
            </Pressable>
          ))
        )}
      </View>
    </Animated.View>
  );
}

/** The cost is on the button; an answer already read once plays again for free. */
function Listen({ message }: { message: Message }) {
  const sound = useListen();
  const { listenPrice } = useTutor();
  const mine = sound.id === message.id;
  const words = mine
    ? sound.playing ? 'Stop' : 'Getting the voice…'
    : sound.saved.includes(message.id) ? 'Listen again (free)' : `Listen ${rupees(listenPrice)}`;
  const Icon = mine && sound.playing ? Square : Volume2;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words}
      disabled={mine && !sound.playing}
      onPress={() => {
        tap();
        if (mine) stopListening();
        else void listen(message);
      }}
      style={styles.listen}>
      <Icon size={15} color={BookColors.emerald} />
      <Text style={styles.listenText}>{words}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  question: { alignSelf: 'flex-end', maxWidth: '86%', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, borderBottomRightRadius: 4, backgroundColor: '#fde9a8', borderWidth: 1, borderColor: 'rgba(201,162,74,0.7)', elevation: 2 },
  questionText: { fontFamily: BookFonts.hand, fontSize: 18, lineHeight: 28, color: QUESTION },
  answer: { paddingVertical: 14, paddingRight: 14, paddingLeft: 26, borderRadius: 18, backgroundColor: '#fbf4e2', borderWidth: 1, borderColor: 'rgba(201,162,74,0.45)', elevation: 2, gap: 6 },
  margin: { position: 'absolute', left: 14, top: 0, bottom: 0, width: 1.5, backgroundColor: 'rgba(176,69,58,0.5)' },
  label: { fontFamily: BookFonts.handLight, fontSize: 14, color: '#8a6200' },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: '#e3f0d5', borderWidth: 1, borderColor: 'rgba(61,122,69,0.5)' },
  badgeText: { fontFamily: BookFonts.hand, fontSize: 13, color: '#2f6b2f' },
  foot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: 'rgba(122,74,33,0.15)', paddingTop: 8 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 'auto', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(31,95,91,0.45)', backgroundColor: '#fffaf0' },
  listenText: { fontFamily: BookFonts.hand, fontSize: 14, color: BookColors.emerald },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  flagText: { fontFamily: BookFonts.handLight, fontSize: 14, color: '#7a4a21' },
  reason: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(122,74,33,0.35)', backgroundColor: BookColors.paper },
  thanks: { fontFamily: BookFonts.hand, fontSize: 14, color: '#2f6b2f' },
});
