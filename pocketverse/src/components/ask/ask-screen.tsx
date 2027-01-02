import { type Href, router, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { History, House, Lock, Mic, Plus, SendHorizontal, Square, X } from 'lucide-react-native';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View, type ViewInstance } from 'react-native';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeOutUp, LinearTransition, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Answer, Closed, Question } from '@/components/ask/answer';
import { Bars, InkDots, Rings as MicRings } from '@/components/ask/mic-motion';
import { usePageMetrics } from '@/components/book/use-page-metrics';
import { Rings } from '@/components/cover/rings';
import { Bindu } from '@/components/mascot/bindu';
import { BookColors, BookFonts } from '@/constants/book';
import { key, nudge, tap } from '@/lib/feel';
import { stopListening, useListen } from '@/lib/listen';
import { ask, loadChats, loadWallet, newChat, NO_CREDITS, openChat, rupees, useTutor } from '@/lib/tutor';
import { MAX_SECONDS, useMic } from '@/lib/voice';

const STARTERS = ['Why is the sky blue?', 'What is a redox reaction?', 'How do we breathe?'];

export function AskScreen() {
  // Shared family phones: a new key throws away the typed words and the open list of the last student.
  const { session } = useTutor();
  return <AskPage key={session} />;
}

function AskPage() {
  const { bottom, ringHeight } = usePageMetrics();
  const chat = useTutor();
  const typing = useKeyboardState((keyboard) => keyboard.isVisible);
  const [text, setText] = useState('');
  const [past, setPast] = useState(false);
  const page = useRef<ScrollViewInstance>(null);
  const empty = chat.messages.length === 0;
  const locked = chat.balance !== null && chat.balance < chat.price;

  // Only the newest answer is open; older ones are one line until the student opens them.
  const newest = chat.messages.findLast((m) => m.role === 'tutor')?.id;
  const [toggled, setToggled] = useState<{ newest?: string; open: Record<string, boolean> }>({ open: {} });
  const opened = toggled.newest === newest ? toggled.open : {};
  // A new answer is shown from its TOP, until the student moves the page.
  const follow = useRef(false);
  const top = useRef<number | null>(null);
  useLayoutEffect(() => {
    follow.current = true;
    top.current = null;
  }, [newest]);
  const toTop = () => {
    if (follow.current && top.current !== null) page.current?.scrollTo({ y: Math.max(0, top.current - 8), animated: true });
  };
  // The open answers fold as soon as a new question is sent (and open again if it could not be answered).
  const asking = chat.messages.at(-1)?.role === 'student';
  // "Explain more" arrived: bring its heading to the top, after the card has finished growing.
  const frame = useRef<ViewInstance>(null);
  const scrolled = useRef(0);
  const showMore = (view: ViewInstance) => {
    follow.current = false;
    setTimeout(() => {
      frame.current?.measureInWindow((_x, top0) => {
        view.measureInWindow((_left, y) => page.current?.scrollTo({ y: Math.max(0, scrolled.current + y - top0 - 8), animated: true }));
      });
    }, 350);
  };
  const toggle = (id: string, open: boolean) => {
    tap();
    follow.current = false;
    setToggled({ newest, open: { ...opened, [id]: open } });
  };

  const sound = useListen();
  // Spoken words are added to what is already typed, never sent by themselves.
  // The box rises a little and settles when the spoken words arrive, so that the student reads them before sending.
  const lift = useSharedValue(0);
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  const addWords = useCallback((words: string) => {
    setText((now) => (now.trim() ? `${now.trim()} ${words}` : words).slice(0, 1000));
    tap();
    lift.set(withSequence(withTiming(-10, { duration: 140 }), withSpring(0, { damping: 9, stiffness: 180 })));
  }, [lift]);
  const mic = useMic(addWords);
  const { cancel } = mic;

  // The balance may have changed on the website. Leaving the page stops the microphone and the voice.
  useFocusEffect(useCallback(() => {
    void loadWallet();
    return () => {
      cancel();
      stopListening();
    };
  }, [cancel]));

  const send = async (question: string) => {
    if (locked || chat.busy || !question.trim()) return;
    tap();
    setText('');
    // A question that was not answered goes back into the box.
    if (!(await ask(question))) {
      nudge();
      setText((now) => now || question);
    }
  };

  return (
    <View style={styles.page}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <View style={[styles.head, { paddingTop: ringHeight + 18 }]}>
          <View style={styles.tools}>
            <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={() => { tap(); router.navigate('/' as Href); }} style={styles.tool}>
              <House size={18} color={BookColors.emerald} />
            </Pressable>
            <Text allowFontScaling={false} style={styles.title}>Ask</Text>
          </View>
          <View style={styles.tools}>
            <Pressable accessibilityRole="button" accessibilityLabel="Past chats" onPress={() => { tap(); void loadChats(); setPast(true); }} style={styles.tool}>
              <History size={18} color={BookColors.emerald} />
            </Pressable>
            {!empty && (
              <Pressable accessibilityRole="button" accessibilityLabel="New chat" onPress={() => { tap(); stopListening(); newChat(); }} style={styles.tool}>
                <Plus size={18} color={BookColors.emerald} />
              </Pressable>
            )}
            <View style={styles.credits}>
              <Text allowFontScaling={false} style={styles.creditsText}>{chat.balance === null ? '₹ …' : `₹ ${(chat.balance / 100).toFixed(2)}`}</Text>
            </View>
          </View>
        </View>

        <View ref={frame} style={styles.fill} collapsable={false}>
        <ScrollView
          ref={page}
          style={styles.fill}
          contentContainerStyle={styles.chat}
          scrollEventThrottle={32}
          onScroll={(event) => { scrolled.current = event.nativeEvent.contentOffset.y; }}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => { follow.current = false; }}
          onContentSizeChange={() => {
            if (empty) return;
            if (chat.busy && !chat.explaining) page.current?.scrollToEnd({ animated: true });
            else toTop();
          }}>
          {empty && !chat.busy ? (
            <View style={styles.welcome}>
              <Bindu size={96} />
              <Text style={styles.hello}>What is puzzling you?</Text>
              {STARTERS.map((starter) => (
                <Pressable key={starter} accessibilityRole="button" disabled={locked} onPress={() => send(starter)} style={styles.starter}>
                  <Text style={styles.starterText}>{starter}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            chat.messages.map((m, i) => {
              // A question is drawn with its answer; alone only while the answer is on its way.
              if (m.role === 'student') return chat.messages[i + 1]?.role === 'tutor' ? null : <Question key={m.id} text={m.text} />;
              const question = chat.messages[i - 1]?.role === 'student' ? chat.messages[i - 1].text : '';
              const open = opened[m.id] ?? (m.id === newest && !asking);
              // Folding: the answer lifts into its question line and the cards below move up with it.
              return (
                <Animated.View
                  key={m.id}
                  layout={LinearTransition.duration(300)}
                  style={styles.card}
                  onLayout={m.id === newest ? (event) => { top.current = event.nativeEvent.layout.y; toTop(); } : undefined}>
                  {open ? (
                    <Animated.View key="open" exiting={FadeOutUp.duration(250)} style={styles.card}>
                      {question ? <Question text={question} onClose={() => toggle(m.id, false)} /> : null}
                      <Answer message={m} question={question} onClose={question ? () => toggle(m.id, false) : undefined} onMore={showMore} />
                    </Animated.View>
                  ) : (
                    <Animated.View key="closed" entering={FadeIn.delay(150).duration(200)}>
                      <Closed question={question || m.text} answer={m} onOpen={() => toggle(m.id, true)} />
                    </Animated.View>
                  )}
                </Animated.View>
              );
            })
          )}
          {chat.busy && !chat.explaining && (
            <View style={styles.thinking}>
              <Bindu size={48} thinking />
              <Text style={styles.thinkingText}>Reading your textbook…</Text>
            </View>
          )}
          {chat.error ? <Text style={styles.error}>{chat.error}</Text> : null}
          {sound.problem ? <Text style={styles.error}>{sound.problem}</Text> : null}
        </ScrollView>
        </View>

        <View style={[styles.dock, { paddingBottom: typing ? 8 : bottom + 8 }]}>
          {locked ? (
            <View style={styles.lock}>
              <Lock size={18} color="#7a4a21" />
              <Text style={styles.lockText}>{NO_CREDITS}</Text>
            </View>
          ) : mic.state !== 'idle' ? (
            <View style={styles.row}>
              {mic.state === 'recording' && (
                <Pressable accessibilityRole="button" accessibilityLabel="Throw this recording away" onPress={() => { tap(); mic.cancel(); }} style={[styles.tool, styles.drop]}>
                  <X size={18} color="#a3362b" />
                </Pressable>
              )}
              <View style={styles.hearing}>
                {mic.state === 'recording' ? <Bars loudness={mic.loudness} /> : <InkDots />}
                <Text allowFontScaling={false} style={styles.hearingText}>
                  {mic.state === 'recording' ? `Listening… 0:${String(mic.seconds).padStart(2, '0')} / 0:${MAX_SECONDS}` : 'Writing your words…'}
                </Text>
              </View>
              {mic.state === 'recording' && (
                <MicRings>
                  <RoundButton label="I have finished speaking" Icon={Square} onPress={() => { tap(); void mic.stop(); }} />
                </MicRings>
              )}
            </View>
          ) : (
            <Animated.View style={[styles.row, lifted]}>
              <TextInput
                value={text}
                onChangeText={(next) => { key(); setText(next); }}
                placeholder="Write your doubt…"
                placeholderTextColor="#9a815c"
                multiline
                maxLength={1000}
                style={styles.input}
              />
              {text.trim() ? (
                <RoundButton label="Ask" Icon={SendHorizontal} off={chat.busy} onPress={() => send(text)} />
              ) : (
                <RoundButton label={`Speak your question, ${rupees(chat.micPrice)}`} Icon={Mic} off={chat.busy} onPress={() => { tap(); void mic.start(); }} />
              )}
            </Animated.View>
          )}
          {!locked && (
            <>
              {mic.problem ? <Text style={styles.error}>{mic.problem}</Text> : null}
              <Text allowFontScaling={false} style={styles.costs}>
                {mic.state === 'idle'
                  ? `Type: ${rupees(chat.price)} a question · Speak: ${rupees(chat.micPrice)} more`
                  : `Speaking costs ${rupees(chat.micPrice)}. Your voice is not stored.`}
              </Text>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
      <Rings height={ringHeight} />

      <Modal visible={past} transparent animationType="slide" onRequestClose={() => setPast(false)}>
        <Pressable style={styles.shade} onPress={() => setPast(false)} />
        <View style={[styles.sheet, { paddingBottom: bottom + 12 }]}>
          <Text style={styles.sheetTitle}>Your chats</Text>
          <ScrollView>
            {chat.chats.length === 0 && <Text style={styles.starterText}>No saved chats yet.</Text>}
            {chat.chats.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" onPress={() => { tap(); setPast(false); stopListening(); void openChat(c.id); }} style={styles.pastRow}>
                <Text numberOfLines={1} style={styles.starterText}>{c.title || 'A chat'}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function RoundButton({ label, Icon, off, onPress }: { label: string; Icon: typeof Mic; off?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={off} onPress={onPress}>
      <LinearGradient colors={[BookColors.clothLight, BookColors.clothDark]} style={[styles.send, off && styles.sendOff]}>
        <Icon size={22} color={BookColors.goldLight} />
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BookColors.paper },
  fill: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(201,162,74,0.45)' },
  title: { fontFamily: BookFonts.title, fontSize: 30, color: BookColors.emerald, includeFontPadding: false },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tool: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fbf4e2', borderWidth: 1, borderColor: 'rgba(201,162,74,0.6)' },
  credits: { height: 36, minWidth: 82, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', backgroundColor: BookColors.emerald, borderWidth: 1.5, borderColor: BookColors.gold },
  creditsText: { textAlign: 'center', fontFamily: BookFonts.hand, fontSize: 15, color: '#ffd95a' },
  chat: { padding: 16, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  card: { gap: 14 },
  welcome: { alignItems: 'center', gap: 12, paddingTop: 12 },
  hello: { alignSelf: 'stretch', textAlign: 'center', fontFamily: BookFonts.hand, fontSize: 24, color: '#8a2f3b' },
  starter: { alignSelf: 'stretch', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(138,106,36,0.6)', backgroundColor: '#fbf4e2' },
  starterText: { fontFamily: BookFonts.handLight, fontSize: 17, color: '#5a3412' },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thinkingText: { flex: 1, fontFamily: BookFonts.handLight, fontSize: 16, color: '#5a3412' },
  error: { textAlign: 'center', fontFamily: BookFonts.hand, fontSize: 15, color: '#a3362b' },
  dock: { paddingHorizontal: 12, paddingTop: 8, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, maxHeight: 130, minHeight: 50, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 25, borderWidth: 1.5, borderColor: 'rgba(201,162,74,0.85)', backgroundColor: '#fffaf0', fontFamily: BookFonts.handLight, fontSize: 17, color: '#8a2f3b' },
  send: { width: 50, height: 50, borderRadius: 25, borderWidth: 2, borderColor: BookColors.gold, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.45 },
  drop: { marginBottom: 7 },
  hearing: { flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 25, borderWidth: 1.5, borderColor: 'rgba(201,162,74,0.85)', backgroundColor: '#fffaf0' },
  hearingText: { fontFamily: BookFonts.hand, fontSize: 16, color: '#8a2f3b' },
  costs: { textAlign: 'center', marginTop: 6, fontFamily: BookFonts.handLight, fontSize: 13, color: '#7a5a30' },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: '#b98a3a', backgroundColor: '#fff4c7' },
  lockText: { flex: 1, fontFamily: BookFonts.hand, fontSize: 15, color: '#5a3412' },
  shade: { flex: 1, backgroundColor: 'rgba(20,14,4,0.45)' },
  sheet: { maxHeight: '65%', paddingHorizontal: 20, paddingTop: 16, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: BookColors.paper, borderTopWidth: 2, borderColor: BookColors.gold },
  sheetTitle: { fontFamily: BookFonts.title, fontSize: 22, color: BookColors.emerald, marginBottom: 8 },
  pastRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(122,74,33,0.18)' },
});
