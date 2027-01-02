// Sarvam speech (Phase 6d): Saaras v4 speech-to-text and Bulbul v4 Flash text-to-speech.
// Plain REST (not OpenAI-compatible): the models registry is for chat models only.
// Docs checked 2026-11-15: POST /speech-to-text (multipart, clips < 30 s), POST /text-to-speech
// (JSON, <= 2500 chars, base64 `audios`). Audio is NEVER stored: it goes to Sarvam and the text
// comes back (or the reverse). Costs go to model_usage like every other AI call.
import { readEnv, requireEnv } from './env.ts';
import { SCIENCE_KEYTERMS, validKeyterms } from './keyterms.ts';

const BASE = readEnv('SARVAM_SPEECH_BASE_URL') ?? 'https://api.sarvam.ai';
export const STT_MODEL = 'saaras:v4';
export const TTS_MODEL = 'bulbul:v4-flash';

/** INR, excluding GST, pay-as-you-go (docs.sarvam.ai pricing page, checked 2026-11-15). Recheck before budgeting. */
export const STT_INR_PER_MINUTE = 0.49;
export const TTS_INR_PER_1000_CHARS = 1.0;

export const MAX_AUDIO_SECONDS = 30;
export const MAX_AUDIO_BYTES = 1_000_000;
/** One spoken tutor answer. 600 chars is about Rs 0.60: answers are short by the owner's rule. */
export const MAX_SPEAK_CHARS = 600;
/** The app's answer card: the fuller answer and its real-life example in one Listen (same price). */
export const MAX_CARD_SPEAK_CHARS = 900;
export const MAX_TRANSCRIPT_CHARS = 600;
/** "Bindu explains" (Rs 2): Bindu's welcome + the whole answer, at most about Rs 0.90 of voice. */
export const MAX_LESSON_SPEAK_CHARS = 900;

/** Which price a voice-speak request pays: Listen and "Bindu explains" use the same voice, own prices. */
export function speakTask(purpose: 'listen' | 'bindu'): 'voice_read' | 'bindu_explain' {
  return purpose === 'bindu' ? 'bindu_explain' : 'voice_read';
}

export type SpeechLanguage = 'en' | 'te' | 'auto';

export const STT_LANGUAGE_CODE: Record<SpeechLanguage, string> = { en: 'en-IN', te: 'te-IN', auto: 'unknown' };
export const TTS_LANGUAGE_CODE = { en: 'en-IN', te: 'te-IN' } as const;
/**
 * Default persona voices from the Bulbul v4 Flash catalog (docs voices page; the page labels no gender,
 * these are female-named voices). Each voice is tied to one language. Change them WITHOUT a code change
 * with the secrets TTS_SPEAKER_EN / TTS_SPEAKER_TE (a speaker id such as simran_en_edtech).
 */
export const TTS_SPEAKER = { en: 'aparna_en_edtech', te: 'kavitha_te_conversation' } as const;
const SPEAKER_ID = /^[a-z]+_[a-z]+_[a-z_]+$/;
export function speakerFor(language: 'en' | 'te'): string {
  const chosen = readEnv(language === 'en' ? 'TTS_SPEAKER_EN' : 'TTS_SPEAKER_TE');
  return chosen && SPEAKER_ID.test(chosen) ? chosen : TTS_SPEAKER[language];
}

/** Audio types Saaras accepts (extension used for the multipart file name). */
export const AUDIO_TYPES: Record<string, string> = {
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/webm': 'webm',
  'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/flac': 'flac',
};

export const sttCostInr = (seconds: number) => (Math.max(0, seconds) / 60) * STT_INR_PER_MINUTE;
export const ttsCostInr = (chars: number) => (Math.max(0, chars) / 1000) * TTS_INR_PER_1000_CHARS;

export type FetchFn = typeof fetch;

export interface Transcription { transcript: string; languageCode: string | null; latencyMs: number; costInr: number }
export interface Speech { audioBase64: string; mime: string; chars: number; latencyMs: number; costInr: number }

/** Decode base64 to bytes (the data URL prefix, if any, is removed). Returns null for invalid input. */
export function decodeBase64(b64: string): Uint8Array | null {
  const clean = b64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!clean || clean.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  try {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

const ELEMENT = '(?:He|Li|Be|Ne|Na|Mg|Al|Si|Cl|Ar|Ca|Mn|Fe|Ni|Cu|Zn|Br|Ag|Sn|Ba|Au|Hg|Pb|Cr|H|B|C|N|O|F|P|S|K|I)';
const COUNT = '[0-9₀-₉]';
const PART = `${ELEMENT}${COUNT}*`;
/** A formula with a counted bracket: Pb(NO3)2, Al2(SO4)3, (NH4)2SO4. */
const BRACKETED = new RegExp(`(?<![A-Za-z])(\\d*)((?:${PART})*(?:\\((?:${PART})+\\)[2-9₂-₉](?:${PART})*)+)(?![A-Za-z])`, 'g');
const TIMES = ['', '', 'twice', 'thrice', 'four times', 'five times', 'six times', 'seven times', 'eight times', 'nine times'];
const digit = (d: string) => String(d.charCodeAt(0) >= 0x2080 ? d.charCodeAt(0) - 0x2080 : Number(d));
/** N2, NO3, NH3 ...: the answer is about nitrogen, so "2 N" is not 2 newton. */
const NITROGEN_FORMULA = /N[OH]?[234₂₃₄](?![A-Za-z])/;

/** The voice drops brackets (it read "NO3)2" as "NO thirty two") and reads "2 N" as "2 Newton" (owner 2027-01-02). */
function sayChemistry(text: string): string {
  const said = NITROGEN_FORMULA.test(text) ? text.replace(/(\d) ?N(?![A-Za-z\d₀-₉(])/g, '$1 nitrogen') : text;
  return said.replace(BRACKETED, (_, front: string, formula: string) => {
    const words = formula
      .replace(/\)([2-9₂-₉])/g, (_m, n: string) => ` whole ${TIMES[Number(digit(n))]} `)
      .replace(/\(/g, ' ')
      .replace(new RegExp(`(${ELEMENT})(${COUNT}*)`, 'g'), (_m, el: string, n: string) => `${el} ${[...n].map(digit).join('')} `);
    return `${front} ${words}`.replace(/\s+/g, ' ').trim();
  });
}

/**
 * Maths and science signs as words, so the voice never skips them (owner 2027-01-02). A "-" is read as "minus" only
 * between numbers or single letters, so a dash or a hyphen in a sentence stays; "Na+" keeps its charge sign.
 */
function sayMaths(text: string): string {
  return text
    .replace(/ \* | ?× ?/g, " multiplied by ")
    .replace(/ ?÷ ?|(?<=[\dA-Za-z)]) \/ (?=[\dA-Za-z(])/g, " divided by ")
    .replace(/ \+ |(?<=\d)\+(?=\d)/g, " plus ")
    .replace(/(?<=\d|\b[A-Za-z]\b|\)) [-−–] (?=\d|[A-Za-z]\b|\()|−(?=\d)/g, " minus ")
    .replace(/ ?= ?/g, " equals ")
    .replace(/ ?(?:→|->) ?/g, " gives ")
    .replace(/ ?≈ ?/g, " is about ")
    .replace(/ ?< ?(?=\d)/g, " less than ")
    .replace(/ ?> ?(?=\d)/g, " greater than ")
    .replace(/ ?%/g, " percent")
    .replace(/ ?° ?C\b/g, " degrees Celsius")
    .replace(/°/g, " degrees")
    .replace(/ ?Ω/g, " ohm")
    .replace(/\^2\b|²/g, " squared")
    .replace(/\^3\b|³(?![+\-⁺⁻])/g, " cubed")
    .replace(/ ?@ ?/g, " at ");
}

/** Text for the speaker: no markdown or citation marks, one line, cut at a sentence end if too long. */
export function speakableText(text: string, max = MAX_SPEAK_CHARS): string {
  // Each line of working ends with a pause.
  const clean = sayMaths(sayChemistry(text))
    .replace(/([^.!?:,;\s])[ \t]*\n+(?=\s*\S)/g, '$1. ')
    .replace(/[`*_#>]+/g, '')
    .replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), cut.lastIndexOf('।'));
  return end > max * 0.4 ? cut.slice(0, end + 1) : cut;
}

/** One retry after a short pause on 503 (seen once 2026-11-15: model briefly unavailable, fine on retry). */
async function post(fetchFn: FetchFn, url: string, init: () => RequestInit): Promise<Response> {
  const res = await fetchFn(url, init());
  if (res.status !== 503) return res;
  await new Promise((r) => setTimeout(r, 600));
  return fetchFn(url, init());
}

async function sarvamError(res: Response): Promise<Error> {
  let code = '';
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    code = body.error?.code ?? '';
  } catch { /* not JSON */ }
  return new Error(`sarvam speech HTTP ${res.status}${code ? ` ${code}` : ''}`);
}

export async function transcribe(
  audio: Uint8Array, mime: string, language: SpeechLanguage, seconds: number,
  opts: { fetchFn?: FetchFn; timeoutMs?: number; keyterms?: readonly string[] | null } = {},
): Promise<Transcription> {
  const ext = AUDIO_TYPES[mime] ?? 'wav';
  const form = new FormData();
  form.append('file', new Blob([audio.slice().buffer as ArrayBuffer], { type: mime }), `speech.${ext}`);
  form.append('model', STT_MODEL);
  form.append('language_code', STT_LANGUAGE_CODE[language]);
  // Class 10 Science words bias recognition (saaras:v4 only). English-only speech does not need them.
  const keyterms = validKeyterms(opts.keyterms === undefined ? (language === 'en' ? [] : SCIENCE_KEYTERMS) : (opts.keyterms ?? []));
  if (keyterms.length) form.append('keyterms', JSON.stringify(keyterms));
  const t0 = Date.now();
  const res = await post(opts.fetchFn ?? fetch, `${BASE}/speech-to-text`, () => ({
    method: 'POST', headers: { 'api-subscription-key': requireEnv('SARVAM_API_KEY') }, body: form,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
  }));
  if (!res.ok) throw await sarvamError(res);
  const body = (await res.json()) as { transcript?: string; language_code?: string | null };
  return {
    transcript: (body.transcript ?? '').trim().slice(0, MAX_TRANSCRIPT_CHARS),
    languageCode: body.language_code ?? null,
    latencyMs: Date.now() - t0,
    costInr: sttCostInr(seconds),
  };
}

export async function speak(
  text: string, language: 'en' | 'te',
  opts: { fetchFn?: FetchFn; timeoutMs?: number; speaker?: string } = {},
): Promise<Speech> {
  const t0 = Date.now();
  const res = await post(opts.fetchFn ?? fetch, `${BASE}/text-to-speech`, () => ({
    method: 'POST',
    headers: { 'api-subscription-key': requireEnv('SARVAM_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text, language_code: TTS_LANGUAGE_CODE[language], speaker: opts.speaker && SPEAKER_ID.test(opts.speaker) ? opts.speaker : speakerFor(language), model: TTS_MODEL,
      pace: 1.0, output_audio_codec: 'mp3', speech_sample_rate: 22050,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
  }));
  if (!res.ok) throw await sarvamError(res);
  const body = (await res.json()) as { audios?: string[] };
  const audioBase64 = body.audios?.[0];
  if (!audioBase64) throw new Error('sarvam speech: no audio returned');
  return { audioBase64, mime: 'audio/mpeg', chars: text.length, latencyMs: Date.now() - t0, costInr: ttsCostInr(text.length) };
}

// ---------------------------------------------------------------------------------------------------------------
// Sarvam Dictate (Bindu's Class, 2026-12-01): speech -> FINISHED text (Saaras v4 + a dictation-tuned Sarvam 105B:
// fillers, repeats and false starts removed). POST /v2/dictate, multipart: file, language_code, style (JSON),
// vocabulary (JSON list of {word}). Clip <= 30 s. Live test 2026-12-01 on the owner's key: works ("um, so Ohm's law
// says the current is, the current is ..." -> "So Ohm's law says the current is ..."). Rs 0.50 per minute; failed or
// degraded calls are not billed by Sarvam. Audio is never stored.
export const DICTATE_MODEL = 'dictate-v1';
export const DICTATE_INR_PER_MINUTE = 0.5;
export const MAX_DICTATE_CHARS = 1000;
export const dictateCostInr = (seconds: number) => (Math.max(0, seconds) / 60) * DICTATE_INR_PER_MINUTE;

/** English Class 10 Science words Dictate should spell right (vocabulary hints, <= 1000 allowed; we send few). */
export const SCIENCE_VOCAB_EN: readonly string[] = [
  "Ohm's law", 'potential difference', 'resistance', 'resistivity', 'ammeter', 'voltmeter', 'refraction', 'reflection',
  'refractive index', 'concave', 'convex', 'focal length', 'dispersion', 'spectrum', 'magnetic field', 'solenoid',
  'combination reaction', 'decomposition', 'displacement', 'double displacement', 'precipitate', 'oxidation', 'reduction',
  'exothermic', 'endothermic', 'corrosion', 'rancidity', 'calcium oxide', 'calcium hydroxide', 'slaked lime', 'quick lime',
  'pH', 'indicator', 'phenolphthalein', 'litmus', 'neutralisation', 'baking soda', 'bleaching powder', 'plaster of Paris',
  'covalent bond', 'hydrocarbon', 'alkane', 'alkene', 'ethanol', 'ethanoic acid', 'esterification', 'saponification',
  'photosynthesis', 'chlorophyll', 'stomata', 'respiration', 'aerobic', 'anaerobic', 'pyruvate', 'xylem', 'phloem',
  'transpiration', 'nephron', 'haemoglobin', 'neuron', 'synapse', 'reflex arc', 'hormone', 'auxin', 'gibberellin',
  'pollination', 'fertilisation', 'zygote', 'DNA', 'chromosome', 'heredity', 'dominant', 'recessive', 'ecosystem',
  'food chain', 'trophic level', 'decomposers', 'ozone', 'biodegradable',
];

export interface Dictation { text: string; transcript: string; degraded: string | null; latencyMs: number; costInr: number }

export async function dictate(
  audio: Uint8Array, mime: string, seconds: number,
  opts: { fetchFn?: FetchFn; timeoutMs?: number; vocabulary?: readonly string[] } = {},
): Promise<Dictation> {
  const ext = AUDIO_TYPES[mime] ?? 'wav';
  const vocab = [...new Set((opts.vocabulary ?? SCIENCE_VOCAB_EN).map((w) => w.trim()).filter((w) => w && w.length <= 64))].slice(0, 200);
  const form = () => {
    const f = new FormData();
    f.append('file', new Blob([audio.slice().buffer as ArrayBuffer], { type: mime }), `speech.${ext}`);
    f.append('language_code', 'en-IN');
    f.append('style', JSON.stringify({ preset: 'clean' }));
    if (vocab.length) f.append('vocabulary', JSON.stringify(vocab.map((word) => ({ word }))));
    return f;
  };
  const t0 = Date.now();
  const res = await post(opts.fetchFn ?? fetch, `${BASE}/v2/dictate`, () => ({
    method: 'POST', headers: { 'api-subscription-key': requireEnv('SARVAM_API_KEY') }, body: form(),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
  }));
  if (!res.ok) throw await sarvamError(res);
  const body = (await res.json()) as { text?: string; transcript?: string; degraded?: string | null };
  const transcript = (body.transcript ?? '').trim();
  // degraded: the editing step failed and `text` is the raw transcript (Sarvam does not bill it).
  const text = ((body.text ?? '').trim() || transcript).slice(0, MAX_DICTATE_CHARS);
  return {
    text, transcript: transcript.slice(0, MAX_DICTATE_CHARS), degraded: body.degraded ?? null,
    latencyMs: Date.now() - t0, costInr: body.degraded ? 0 : dictateCostInr(seconds),
  };
}
