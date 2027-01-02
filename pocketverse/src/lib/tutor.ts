import { useSyncExternalStore } from 'react';

import type { Citation } from '@/lib/ncert-badge';
import { supabase } from '@/lib/supabase';

// The AI Tutor, the same server function, history and credits as the website. The chat lives here, so it stays
// while the student looks at another tab.

export type Message = { id: string; role: 'student' | 'tutor'; text: string; citations?: Citation[]; label?: string | null; diagram?: boolean };
export type Chat = { id: string; title: string | null };

const start = {
  session: 0, // changes with the student: the screen starts again, so nothing typed stays
  messages: [] as Message[],
  conversationId: null as string | null,
  busy: false,
  error: null as string | null,
  balance: null as number | null, // paise
  price: 50, // paise a question, until the server's price is read
  micPrice: 50, // turning speech into words
  listenPrice: 100, // reading one answer aloud
  chats: [] as Chat[],
};
let state = start;
const listeners = new Set<() => void>();
const set = (patch: Partial<typeof start>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useTutor = () => useSyncExternalStore(subscribe, () => state);

// Shared family phones: another student (or signing out) clears everything, and late replies are dropped.
let student: string | null = null;
let generation = 0;
supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user.id ?? null;
  if (next === student) return;
  student = next;
  generation += 1;
  set({ ...start, session: generation });
});

// Private-use characters come from arrows in the textbook PDFs; the old out-of-book title is never shown.
const clean = (text: string) => text.replace(/[\uE000-\uF8FF]/g, '').replace(/[ \t]{2,}/g, ' ');
const shownLabel = (label?: string | null) => (label && !/not from your class 10/i.test(label) ? label : null);
let local = 0;

export async function loadWallet() {
  const g = generation;
  const [wallet, price] = await Promise.all([
    supabase.from('wallets').select('balance_paise').limit(1),
    supabase.from('task_prices').select('task, price_paise').in('task', ['tutor_turn', 'voice_input', 'voice_read']),
  ]);
  if (g !== generation || wallet.error) return;
  const of = (task: string, now: number) => price.data?.find((p) => p.task === task)?.price_paise ?? now;
  set({
    balance: wallet.data?.[0]?.balance_paise ?? 0,
    price: of('tutor_turn', state.price),
    micPrice: of('voice_input', state.micPrice),
    listenPrice: of('voice_read', state.listenPrice),
  });
}

/** 50 -> "₹0.50", 100 -> "₹1". */
export const rupees = (paise: number) => `₹${paise % 100 ? (paise / 100).toFixed(2) : paise / 100}`;

// For the voice calls (lib/voice.ts, lib/listen.ts): whose screen this is, and the balance the server sends back.
export const studentNumber = () => generation;
export function setBalance(paise: unknown) {
  if (typeof paise === 'number') set({ balance: paise });
}
export const serverPrices = () => state;

export const NO_CREDITS = "You're out of credits. You can add more credits on the VigyanVerse website.";

export const PROBLEMS: Record<string, string> = {
  slow_down: 'One moment! Wait a few seconds and ask again.',
  daily_limit: 'That is enough questions for today. Come back tomorrow.',
  try_again: 'The tutor could not answer just now. You were not charged. Try again.',
  consent_required: 'Fill your bookplate first (the Me tab).',
  test_in_progress: 'Finish your chapter check first, then come back.',
};

/** Calls a server function; a failure comes back as its short code ('' = no reply at all). */
export async function callServer<T>(name: string, body: object): Promise<{ data: T } | { code: string }> {
  const g = generation;
  const { data, error } = await supabase.functions.invoke(name, { body, timeout: 40_000 });
  if (!error) {
    if (g === generation) setBalance((data as { balancePaise?: unknown }).balancePaise);
    return { data: data as T };
  }
  const context = (error as { context?: unknown }).context;
  const reply = context instanceof Response ? await context.clone().json().catch(() => ({})) : {};
  if (g === generation) setBalance(reply.balancePaise);
  return { code: reply.error ?? reply.code ?? '' };
}

/** False when the question was not answered, so the typing box can keep it. */
export async function ask(question: string): Promise<boolean> {
  const message = question.trim();
  if (!message || state.busy) return false;
  const g = generation;
  const mine: Message = { id: `l${++local}`, role: 'student', text: message };
  set({ busy: true, error: null, messages: [...state.messages, mine] });

  const result = await callServer<{ messageId?: number; reply: string; citations?: Citation[]; label?: string; meta?: { diagram?: unknown }; conversationId?: string }>(
    'tutor-chat',
    { message, mode: 'tutor', conversationId: state.conversationId ?? undefined },
  );
  if (g !== generation) return false;

  if ('code' in result) {
    set({
      busy: false,
      messages: state.messages.filter((m) => m.id !== mine.id),
      // Out of credits: the locked box says so.
      error: result.code === 'no_credits' ? null : (PROBLEMS[result.code] ?? 'No answer. Check your internet and try again.'),
    });
    return false;
  }
  const { data } = result;

  const reply: Message = {
    id: data.messageId ? String(data.messageId) : `l${++local}`,
    role: 'tutor',
    text: clean(data.reply),
    citations: data.citations,
    label: shownLabel(data.label),
    diagram: !!data.meta?.diagram,
  };
  set({
    busy: false,
    messages: [...state.messages, reply],
    conversationId: data.conversationId ?? state.conversationId,
  });
  return true;
}

export function newChat() {
  if (!state.busy) set({ messages: [], conversationId: null, error: null });
}

export async function loadChats() {
  const g = generation;
  const { data } = await supabase.from('conversations').select('id, title').is('document_id', null).order('updated_at', { ascending: false }).limit(20);
  if (g === generation && data) set({ chats: data });
}

export async function openChat(id: string) {
  if (state.busy) return;
  const g = generation;
  set({ busy: true, error: null });
  const { data, error } = await supabase.from('messages').select('id, role, content, citations, meta').eq('conversation_id', id).order('id', { ascending: true }).limit(100);
  if (g !== generation) return;
  if (error || !data?.length) {
    set({ busy: false, error: 'Could not open that chat. Check your internet.' });
    return;
  }
  set({
    busy: false,
    conversationId: id,
    messages: data.map((m) => ({
      id: String(m.id),
      role: m.role,
      text: clean(m.content),
      citations: m.citations ?? [],
      label: shownLabel(m.meta?.label),
      diagram: !!m.meta?.diagram,
    })),
  });
}

/** A student says an answer is wrong or not right for them (Google Play asks for this). */
export async function reportAnswer(message: Message, reason: 'wrong' | 'unclear' | 'unsafe') {
  const { error } = await supabase.from('answer_reports').insert({
    message_id: /^\d+$/.test(message.id) ? Number(message.id) : null,
    answer: message.text.slice(0, 4000),
    reason,
  });
  return !error;
}
