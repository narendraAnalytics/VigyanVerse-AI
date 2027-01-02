import { BookCheck, ChevronDown, ChevronUp, Flag, Lightbulb, ListPlus, Square, Volume2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { EnrichedMarkdownText } from 'react-native-enriched-markdown';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { BookColors, BookFonts } from '@/constants/book';
import { tap } from '@/lib/feel';
import { formulas, markImportant, written } from '@/lib/important';
import { ncertBadges } from '@/lib/ncert-badge';
import { listen, stopListening, useListen } from '@/lib/listen';
import { explainMore, Message, reportAnswer, rupees, useTutor } from '@/lib/tutor';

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

/** `onClose` is there once the question has its answer: tapping it shrinks the two to one line. */
export function Question({ text, onClose }: { text: string; onClose?: () => void }) {
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={styles.question}>
      <Pressable accessibilityRole={onClose ? 'button' : undefined} accessibilityLabel={onClose ? `Close the answer to: ${text}` : undefined} disabled={!onClose} onPress={onClose} style={styles.asked}>
        <Text style={styles.questionText}>{formulas(text)}</Text>
        {onClose ? (
          <View style={styles.fold}>
            <ChevronUp size={16} color={QUESTION} />
            <Text style={styles.foldText}>fold</Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/** An older question and answer on one line. Opening it is free; the book mark says the answer has an NCERT page. */
export function Closed({ question, answer, onOpen }: { question: string; answer: Message; onOpen: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open the answer to: ${question}`} onPress={onOpen} style={styles.closed}>
      <ChevronDown size={16} color={QUESTION} />
      <Text numberOfLines={1} style={styles.closedText}>{formulas(question)}</Text>
      {ncertBadges(answer.citations).length > 0 && <BookCheck size={16} color="#2f6b2f" />}
    </Pressable>
  );
}

type Show = (view: ViewInstance) => void;

export function Answer({ message, question, onClose, onMore }: { message: Message; question: string; onClose?: () => void; onMore: Show }) {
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
      {badges.length > 0 && <Text style={styles.heading}>From your textbook</Text>}
      <EnrichedMarkdownText markdown={markImportant(written(message.text), question)} markdownStyle={MARKDOWN} selectable />
      {message.diagram ? <Text style={styles.label}>The drawing for this one is not in the app yet.</Text> : null}
      {badges.map((badge) => (
        <View key={badge} style={styles.badge}>
          <BookCheck size={15} color="#2f6b2f" />
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ))}
      {message.example ? (
        <View style={styles.example}>
          <View style={styles.exampleHead}>
            <Lightbulb size={15} color="#8a6200" />
            <Text style={styles.heading}>For example</Text>
            <Text style={styles.ours}>VigyanVerse AI</Text>
          </View>
          <Text selectable style={styles.exampleText}>{message.example}</Text>
        </View>
      ) : null}
      {/* Each Listen sits under the words it reads. */}
      <Listen message={message} />
      <More message={message} question={question} onMore={onMore} />
      <View style={styles.foot}>
        {onClose ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Fold this answer" hitSlop={10} onPress={onClose} style={styles.footFold}>
            <ChevronUp size={14} color={QUESTION} />
            <Text style={styles.flagText}>fold</Text>
          </Pressable>
        ) : null}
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

/** "Explain more": up to 8 points on the same card, for the price of one question. */
function More({ message, question, onMore }: { message: Message; question: string; onMore: Show }) {
  const { busy, explaining, price, balance } = useTutor();
  const [problem, setProblem] = useState<string | null>(null);
  const [folded, setFolded] = useState(false);
  // Only points that have just arrived move the page to themselves.
  const arrived = useRef(false);
  const heading = useRef<ViewInstance>(null);
  if (message.more) {
    const badges = ncertBadges(message.more.citations);
    const Chevron = folded ? ChevronDown : ChevronUp;
    return (
      <View
        ref={heading}
        style={styles.more}
        onLayout={() => {
          if (!arrived.current || !heading.current) return;
          arrived.current = false;
          onMore(heading.current);
        }}>
        <Pressable accessibilityRole="button" accessibilityLabel={folded ? 'Open Explained more' : 'Fold Explained more'} onPress={() => { tap(); setFolded(!folded); }} style={styles.moreHead}>
          <Chevron size={16} color={QUESTION} />
          <Text style={styles.heading}>Explained more</Text>
          {badges.length > 0 && !message.sum && <Text style={styles.fromBook}>From your textbook</Text>}
        </Pressable>
        {!folded && (
          <Animated.View entering={FadeInDown.duration(220)} style={styles.moreBody}>
            <EnrichedMarkdownText markdown={markImportant(written(message.more.text), question)} markdownStyle={MARKDOWN} selectable />
            {badges.map((badge) => (
              <View key={badge} style={styles.badge}>
                <BookCheck size={15} color="#2f6b2f" />
                <Text style={styles.badgeText}>{badge}</Text>
              </View>
            ))}
            {/* Its own voice: its own id, so it is paid for and saved apart from the short answer. */}
            <Listen message={{ id: `${message.id}-more`, role: 'tutor', text: message.more.text }} />
          </Animated.View>
        )}
      </View>
    );
  }
  if (!message.canExplain || !question) return null;
  const waiting = explaining === message.id;
  const off = busy || (balance !== null && balance < price);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        disabled={off}
        onPress={async () => {
          tap();
          setProblem(null);
          arrived.current = true;
          const failed = await explainMore(message, question);
          if (failed) arrived.current = false;
          setProblem(failed);
        }}
        style={[styles.listen, styles.ask, off && !waiting && styles.off]}>
        <ListPlus size={15} color={BookColors.emerald} />
        <Text style={styles.listenText}>{waiting ? 'Explaining…' : `Explain more ${rupees(price)}`}</Text>
      </Pressable>
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
    </>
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
  asked: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  closed: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(201,162,74,0.6)', backgroundColor: '#fbf4e2' },
  closedText: { flex: 1, fontFamily: BookFonts.hand, fontSize: 16, color: QUESTION },
  heading: { fontFamily: BookFonts.hand, fontSize: 15, color: '#7a4a21' },
  example: { gap: 2, padding: 10, borderRadius: 12, backgroundColor: '#fff4c7', borderWidth: 1, borderStyle: 'dashed', borderColor: '#b98a3a' },
  exampleHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ours: { marginLeft: 'auto', fontFamily: BookFonts.handLight, fontSize: 12, color: '#8a6200' },
  exampleText: { fontFamily: BookFonts.handLight, fontSize: 17, lineHeight: 28, color: '#5a3412' },
  more: { alignItems: 'stretch', gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(122,74,33,0.15)' },
  ask: { alignSelf: 'flex-start', marginRight: 0 },
  moreHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  moreBody: { gap: 6 },
  fromBook: { marginLeft: 'auto', fontFamily: BookFonts.hand, fontSize: 13, color: '#2f6b2f' },
  footFold: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 'auto' },
  fold: { alignItems: 'center' },
  foldText: { fontFamily: BookFonts.handLight, fontSize: 11, color: QUESTION },
  off: { opacity: 0.45 },
  problem: { fontFamily: BookFonts.hand, fontSize: 14, color: '#a3362b' },
  questionText: { flexShrink: 1, fontFamily: BookFonts.hand, fontSize: 18, lineHeight: 28, color: QUESTION },
  answer: { paddingVertical: 14, paddingRight: 14, paddingLeft: 26, borderRadius: 18, backgroundColor: '#fbf4e2', borderWidth: 1, borderColor: 'rgba(201,162,74,0.45)', elevation: 2, gap: 6 },
  margin: { position: 'absolute', left: 14, top: 0, bottom: 0, width: 1.5, backgroundColor: 'rgba(176,69,58,0.5)' },
  label: { fontFamily: BookFonts.handLight, fontSize: 14, color: '#8a6200' },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: '#e3f0d5', borderWidth: 1, borderColor: 'rgba(61,122,69,0.5)' },
  badgeText: { fontFamily: BookFonts.hand, fontSize: 13, color: '#2f6b2f' },
  foot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: 'rgba(122,74,33,0.15)', paddingTop: 8 },
  listen: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginRight: 'auto', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(31,95,91,0.45)', backgroundColor: '#fffaf0' },
  listenText: { fontFamily: BookFonts.hand, fontSize: 14, color: BookColors.emerald },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  flagText: { fontFamily: BookFonts.handLight, fontSize: 14, color: '#7a4a21' },
  reason: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(122,74,33,0.35)', backgroundColor: BookColors.paper },
  thanks: { fontFamily: BookFonts.hand, fontSize: 14, color: '#2f6b2f' },
});
