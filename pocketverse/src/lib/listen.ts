import { type AudioPlayer, createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { supabase } from '@/lib/supabase';
import { callServer, type Message, NO_CREDITS, PROBLEMS, serverPrices, studentNumber } from '@/lib/tutor';

// "Listen": voice-speak reads one answer aloud. The sound is kept while the app is open, so hearing it again is free.

type State = { id: string | null; playing: boolean; problem: string | null; saved: string[] };
const start: State = { id: null, playing: false, problem: null, saved: [] };
let state = start;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useListen = () => useSyncExternalStore(subscribe, () => state);

const files = new Map<string, File>();
let player: AudioPlayer | null = null;
const asked = new Set<string>(); // on their way from the server: never paid for twice

const silence = () => {
  player?.release();
  player = null;
};

// state.id is the answer the student wants to hear: a reply for any other one is kept but not played.
export function stopListening() {
  silence();
  set({ id: null, playing: false });
}

function play(id: string, file: File) {
  silence();
  const next = createAudioPlayer(file.uri);
  next.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish && player === next) stopListening();
  });
  player = next;
  next.play();
  set({ id, playing: true, problem: null });
}

export async function listen(message: Message) {
  const saved = files.get(message.id);
  if (saved) {
    play(message.id, saved);
    return;
  }
  if (asked.has(message.id)) {
    silence();
    set({ id: message.id, playing: false, problem: null });
    return;
  }
  const prices = serverPrices();
  if (prices.balance !== null && prices.balance < prices.listenPrice) {
    set({ problem: NO_CREDITS });
    return;
  }
  silence();
  const student = studentNumber();
  set({ id: message.id, playing: false, problem: null });
  asked.add(message.id);
  const result = await callServer<{ audioBase64: string }>('voice-speak', {
    // The answer and its example, not "Explain more". `card` lets the server read up to 900 characters.
    text: (message.example ? `${message.text}\n\nFor example. ${message.example}` : message.text).slice(0, 2000),
    language: 'en',
    card: true,
  });
  asked.delete(message.id);
  if (student !== studentNumber()) return;
  if ('code' in result) {
    if (state.id !== message.id) return;
    set({ id: null, problem: result.code === 'no_credits' ? NO_CREDITS : (PROBLEMS[result.code] ?? 'No sound came. Check your internet and try again.') });
    return;
  }
  try {
    const file = new File(Paths.cache, `listen-${student}-${message.id}.mp3`);
    file.create({ overwrite: true });
    // The write runs in the background: playing before it ends gives silence.
    await file.write(result.data.audioBase64, { encoding: 'base64' });
    if (student !== studentNumber()) return file.delete();
    files.set(message.id, file);
    set({ saved: [...state.saved, message.id] });
    if (state.id === message.id) play(message.id, file);
  } catch {
    if (state.id === message.id) set({ id: null, problem: 'The sound could not be played on this phone.' });
  }
}

// Shared family phones: the next student hears and keeps nothing of the last one.
let student: string | null = null;
supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user.id ?? null;
  if (next === student) return;
  student = next;
  asked.clear();
  silence();
  for (const file of files.values()) {
    try {
      file.delete();
    } catch {
      // Already gone.
    }
  }
  files.clear();
  set(start);
});
