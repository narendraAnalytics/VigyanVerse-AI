// Monthly credits receipt (owner 2026-12-02: "like a realistic school fees receipt"). Pure: no React, no Supabase.
// Every amount comes from wallet_ledger rows; the closing balance is the ledger's own balance_after_paise, never a sum.
// Checked by scripts/check-receipt.ts.

/** topup_id: set on a Razorpay top-up; null on credits added by VigyanVerse (no payment). */
export interface ReceiptRow { id: number; kind: string; delta_paise: number; balance_after_paise: number; task: string | null; created_at: string; topup_id?: string | null }
export interface ReceiptLine {
  label: string; qty: number | null; paise: number; sign: '+' | '-' | '';
  /** Spending / refunds listed under the top-up (or opening balance) before them: drawn indented. */
  sub?: boolean;
}
export interface Receipt { lines: ReceiptLine[]; closingPaise: number; empty: boolean }

/** Spending groups in receipt order; a task not listed here goes to "Other". */
const GROUPS: { label: string; match: (task: string) => boolean }[] = [
  { label: 'Online Class', match: (t) => t.startsWith('class_') },
  { label: 'AI Tutor questions', match: (t) => t === 'tutor_turn' || t === 'photo_question' },
  { label: 'Photos read', match: (t) => t === 'photo_read' },
  { label: 'Voice', match: (t) => t === 'voice_input' || t === 'voice_read' },
  { label: 'Quizzes (per 5 questions)', match: (t) => t === 'quiz_batch' },
  { label: 'Bindu explains', match: (t) => t === 'bindu_explain' },
  // its own line (owner 2026-12-05); a spoken Library question's voice-to-text stays under Voice
  { label: 'Library', match: (t) => t === 'library_ask' },
  { label: 'Homework checks', match: (t) => t === 'homework_check' },
  // its own line (owner 2026-12-20): Rs 4 a checked worksheet question; worksheets before migration worksheet-price stay above
  { label: 'Worksheet checks', match: (t) => t === 'worksheet_check' },
  // mock board exam fees, one line per paper (owner 2026-12-09: the receipt names the subject paid for)
  { label: 'Mock board exam: Biology paper', match: (t) => t === 'mock_biology' },
  { label: 'Mock board exam: Chemistry paper', match: (t) => t === 'mock_chemistry' },
  { label: 'Mock board exam: Physics paper', match: (t) => t === 'mock_physics' },
  { label: 'Mock board exam: Full paper (final)', match: (t) => t === 'mock_final' },
  // Scan Exam Paper (2026-12-15): the optional Rs 5 chapter written test, on paper
  { label: 'Mock board exam: Written test (one chapter)', match: (t) => t === 'mock_chapter' },
];
const OTHER = 'Other';
/**
 * One refund line per feature (owner 2026-12-06): "Refund: Online Class (AI could not answer)". A mock exam fee comes back
 * when the paper could not be marked (owner 2026-12-18: say that, not "AI could not answer").
 */
export const refundLabel = (feature: string) =>
  `Refund: ${feature} (${feature.startsWith('Mock board exam') ? 'paper could not be marked' : 'AI could not answer'})`;

/** "23 Nov, 2:01 pm": the time tells two top-ups on the same day apart. */
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
};

/** "4 Dec" (IST, the student's local date). */
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
/** "4 Dec" or "4-6 Dec" for the days a group covers (one month at a time). */
function daysLabel(first: string, last: string): string {
  const a = dayLabel(first), b = dayLabel(last);
  if (a === b) return a;
  const [da] = a.split(' ');
  return `${da}-${b}`;
}

/**
 * `rows` = one month of ledger rows, oldest first; `openingPaise` = the balance just before the month.
 * IN TIME ORDER, like a passbook (owner 2026-12-09: "I topped up after the Library, but the top-up showed above it"):
 * the opening balance, then each top-up followed by what was spent (and refunded) after it, grouped by feature with
 * the dates ("Library, 6 Dec"), until the next top-up. Spending lines are `sub` (drawn indented under their top-up).
 */
export function buildReceipt(rows: ReceiptRow[], openingPaise: number): Receipt {
  const lines: ReceiptLine[] = [{ label: 'Opening balance', qty: null, paise: openingPaise, sign: '' }];
  type Group = { qty: number; paise: number; first: string; last: string };
  let spent = new Map<string, Group>();
  let refunds = new Map<string, Group>();
  const add = (m: Map<string, Group>, label: string, paise: number, at: string) => {
    const g = m.get(label) ?? { qty: 0, paise: 0, first: at, last: at };
    g.qty += 1; g.paise += paise; g.last = at;
    m.set(label, g);
  };
  const flush = () => {
    for (const label of [...GROUPS.map((g) => g.label), OTHER]) {
      const g = spent.get(label);
      if (g && g.qty) lines.push({ label: `${label}, ${daysLabel(g.first, g.last)}`, qty: g.qty, paise: g.paise, sign: '-', sub: true });
    }
    for (const label of [...GROUPS.map((g) => g.label), OTHER]) {
      const g = refunds.get(label);
      if (g && g.qty) lines.push({ label: `${refundLabel(label)}, ${daysLabel(g.first, g.last)}`, qty: g.qty, paise: g.paise, sign: '+', sub: true });
    }
    spent = new Map();
    refunds = new Map();
  };
  for (const r of rows) {
    if (r.kind === 'topup') {
      flush();
      // owner 2026-12-18: a real payment says how it was paid; credits added by VigyanVerse (no Razorpay top-up) say so
      lines.push({
        label: r.topup_id ? `Top-up paid via Razorpay, ${shortDate(r.created_at)}` : `Credits added by VigyanVerse, ${shortDate(r.created_at)}`,
        qty: 1, paise: r.delta_paise, sign: '+',
      });
      continue;
    }
    const label = GROUPS.find((g) => g.match(r.task ?? ''))?.label ?? OTHER;
    if (r.kind === 'refund') add(refunds, label, r.delta_paise, r.created_at);
    else add(spent, label, -r.delta_paise, r.created_at);
  }
  flush();
  return { lines, closingPaise: rows.length ? rows[rows.length - 1].balance_after_paise : openingPaise, empty: rows.length === 0 };
}

const ONES = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function under100(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}
function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', rest ? under100(rest) : ''].filter(Boolean).join(' ');
}
/** Whole number in Indian English words: crore, lakh, thousand, hundred. */
function words(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(`${words(crore)} Crore`);
  if (lakh) parts.push(`${under100(lakh)} Lakh`);
  if (thousand) parts.push(`${under100(thousand)} Thousand`);
  if (n) parts.push(under1000(n));
  return parts.join(' ');
}

/** 6050 -> "Rupees Sixty and Fifty Paise Only" (as on a school fee receipt). */
export function amountInWords(paise: number): string {
  const p = Math.abs(Math.round(paise));
  const rupees = Math.floor(p / 100);
  const rest = p % 100;
  return `Rupees ${words(rupees)}${rest ? ` and ${under100(rest)} Paise` : ''} Only`;
}

/** Same number every time for the same student and month, so a saved PDF matches the screen. */
export function receiptNumber(userId: string, month: string): string {
  return `VV/${month}/${userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

/** The month of a timestamp in the student's own time zone: 'YYYY-MM'. */
export function monthKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 'YYYY-MM' -> 'December 2026'. */
export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

/** Start (inclusive) and end (exclusive) of a month in local time, as ISO strings for the ledger query. */
export function monthRange(key: string): { from: string; to: string } {
  const [y, m] = key.split('-').map(Number);
  return { from: new Date(y, m - 1, 1).toISOString(), to: new Date(y, m, 1).toISOString() };
}

/** Every month from `firstKey` up to `nowKey`, newest first. */
export function monthsBetween(firstKey: string, nowKey: string): string[] {
  const out: string[] = [];
  let [y, m] = nowKey.split('-').map(Number);
  const [fy, fm] = firstKey.split('-').map(Number);
  while (y > fy || (y === fy && m >= fm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
    if (out.length > 120) break;
  }
  return out;
}
