import { getRecordingPermissionsAsync, RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { stopListening } from '@/lib/listen';
import { callServer, NO_CREDITS, PROBLEMS, serverPrices, studentNumber } from '@/lib/tutor';

// Android only: never call setAudioModeAsync here. It is not needed to record on Android, and it changes the phone's
// speaker routing: Listen then "played" with no sound (owner's phone, 2027-01-02).
//
// A spoken question: at most 30 seconds, turned into words by voice-transcribe. The words land in the typing box for
// the student to correct. The recording is deleted from the phone at once and the server never stores it.

export const MAX_SECONDS = 30;
// Small and clear enough for speech: about 120 KB for 30 seconds (the server takes 1 MB).
const SPEECH = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 22_050, numberOfChannels: 1, bitRate: 32_000, isMeteringEnabled: true };

const drop = (uri: string | null) => {
  if (!uri) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone: the recording sits in the cache only.
  }
};

export type MicState = 'idle' | 'recording' | 'writing';

export function useMic(onWords: (words: string) => void) {
  const recorder = useAudioRecorder(SPEECH);
  const [state, setState] = useState<MicState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(0);
  const live = useRef(false); // recording now
  const starting = useRef(false);
  const runs = useRef(0); // every cancel adds one: a start that was on its way then gives up

  const end = useCallback(async () => {
    live.current = false;
    await recorder.stop();
    return recorder.uri;
  }, [recorder]);

  const start = async () => {
    const prices = serverPrices();
    setProblem(null);
    // A spoken question pays twice: the words, then the answer.
    if (prices.balance !== null && prices.balance < prices.micPrice + prices.price) {
      setProblem(NO_CREDITS);
      return;
    }
    if (starting.current || live.current) return;
    starting.current = true;
    const mine = runs.current;
    const left = () => runs.current !== mine || AppState.currentState !== 'active';
    const giveUp = async () => {
      await recorder.stop().catch(() => {});
      drop(recorder.uri);
    };
    try {
      // The phone's question covers the app, so the first tap only asks: the next tap records.
      if (!(await getRecordingPermissionsAsync()).granted) {
        const { granted } = await requestRecordingPermissionsAsync();
        setProblem(granted ? 'The microphone is ready. Tap it again and speak.' : 'To speak, allow the microphone for VigyanVerse in your phone settings.');
        return;
      }
      stopListening();
      await recorder.prepareToRecordAsync();
      if (left()) return await giveUp();
      recorder.record();
      started.current = Date.now();
      live.current = true;
      setSeconds(0);
      setState('recording');
    } catch {
      setProblem('The microphone did not start. Try again.');
    } finally {
      starting.current = false;
    }
  };

  const stop = useCallback(async () => {
    if (!live.current) return;
    const length = Math.min(MAX_SECONDS, (Date.now() - started.current) / 1000);
    const student = studentNumber();
    setState('writing');
    let uri: string | null = null;
    try {
      uri = await end();
      // A slip of the finger: nothing is sent or charged.
      if (!uri || length < 0.6) return;
      const audioBase64 = await new File(uri).base64();
      const result = await callServer<{ transcript: string }>('voice-transcribe', {
        audioBase64, mime: 'audio/mp4', seconds: Math.max(0.3, Number(length.toFixed(1))), language: 'en',
      });
      if (student !== studentNumber()) return;
      if ('data' in result) onWords(result.data.transcript);
      else if (result.code === 'no_credits') setProblem(NO_CREDITS);
      else if (result.code === 'no_speech') setProblem('I heard no words. You were not charged. Try again.');
      else setProblem(PROBLEMS[result.code] ?? 'Your words did not come through. Check your internet and try again.');
    } catch {
      setProblem('The recording did not work. Try again.');
    } finally {
      drop(uri);
      setState('idle');
    }
  }, [end, onWords]);

  /** Throws the recording away: nothing is sent or charged. */
  const cancel = useCallback(() => {
    runs.current += 1;
    if (!live.current) return;
    setState('idle');
    void end().then(drop).catch(() => {});
  }, [end]);

  // Leaving the app throws a recording away too.
  useEffect(() => {
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'background') cancel();
    });
    return () => app.remove();
  }, [cancel]);

  // The clock, and the stop at 30 seconds.
  useEffect(() => {
    if (state !== 'recording') return;
    const tick = setInterval(() => {
      const now = Math.floor((Date.now() - started.current) / 1000);
      setSeconds(Math.min(now, MAX_SECONDS));
      if (now >= MAX_SECONDS - 1) void stop();
    }, 250);
    return () => clearInterval(tick);
  }, [state, stop]);

  // How loud the student is right now (dB), for the moving bars.
  const loudness = useCallback(() => (live.current ? recorder.getStatus().metering : undefined), [recorder]);

  return { state, seconds, problem, start, stop, cancel, loudness };
}
