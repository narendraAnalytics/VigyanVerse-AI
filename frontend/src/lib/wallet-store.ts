'use client';

// The student's rupee wallet (1 credit = Rs 1, stored in paise) and the Razorpay top-up flow.
// The backend owns every number here: Edge Functions charge `task_prices` before AI work and
// refund failures; a top-up is credited only by the verified Razorpay webhook (Edge Function ->
// credit_topup()), never by this file. The app shows the balance, the packs and the prices, and opens Checkout.
import { createStore } from './store';
import { onStudentChange, studentGen } from './student-switch';
import { supabase, publicClient } from './supabase';
import { monthKey, monthRange, monthsBetween, type ReceiptRow } from './receipt';

export interface Pack { code: string; price_paise: number; credit_paise: number; label: string; highlight: boolean }
export interface TaskPrice { task: string; price_paise: number; label: string }
export interface LedgerRow { id: number; kind: 'topup' | 'charge' | 'refund'; delta_paise: number; balance_after_paise: number; task: string | null; created_at: string }

export type PayPhase = 'idle' | 'starting' | 'paying' | 'confirming' | 'done' | 'slow' | 'cancelled' | 'failed';

export const wallet = createStore({
  /** null until the first read (or when signed out). */
  balancePaise: null as number | null,
  packs: [] as Pack[],
  prices: [] as TaskPrice[],
  activity: [] as LedgerRow[],
  activityLoaded: false,
  /** The Add-money sheet. `need` is set when a task was refused for money. */
  sheetOpen: false,
  need: null as { pricePaise: number; balancePaise: number } | null,
  selected: 'inr_100',
  phase: 'idle' as PayPhase,
  payError: null as string | null,
  lastCreditPaise: 0,
  /** The friendly "Top up now? Yes / Not now" prompt shown when a task is not affordable. */
  prompt: null as { what: string; pricePaise: number; balancePaise: number } | null,
});

// ---------------------------------------------------------------------------
// Money helpers
// ---------------------------------------------------------------------------
/** ₹12.50, ₹110, ₹0.50 */
export function rupees(paise: number): string {
  const r = paise / 100;
  return `₹${Number.isInteger(r) ? r.toLocaleString('en-IN') : r.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Colour band of a balance: emerald from Rs 50, amber Rs 10-49.99, red under Rs 10, grey at 0. */
export type Tone = 'good' | 'mid' | 'low' | 'empty';
export function toneOf(paise: number): Tone {
  if (paise <= 0) return 'empty';
  if (paise < 1000) return 'low';
  if (paise < 5000) return 'mid';
  return 'good';
}

export const TASK_LABEL: Record<string, string> = {
  tutor_turn: 'Tutor question', photo_read: 'Photo read', photo_question: 'Photo question', bindu_explain: 'Bindu explains',
  voice_input: 'Voice question', voice_read: 'Answer read aloud', quiz_batch: 'Quiz (5 questions)',
  class_check: 'Online Class check', class_check_voice: 'Online Class check (voice)', class_dictate: 'Online Class: speaking',
  class_understood_voice: 'Online Class: what I understood', class_doubt: 'Online Class: a doubt',
  class_answer: 'Online Class: a question', class_answer_voice: 'Online Class: a question (voice)',
  class_exam: 'Online Class: exam answer marked', class_exam_voice: 'Online Class: exam answer marked (voice)',
  class_teach: 'Online Class: a section’s lesson',
  library_ask: 'Library question',
  homework_check: 'Homework check',
  worksheet_check: 'Worksheet check (one question)',
  mock_biology: 'Mock board exam: Biology paper', mock_chemistry: 'Mock board exam: Chemistry paper',
  mock_physics: 'Mock board exam: Physics paper', mock_final: 'Mock board exam: Full paper (final)',
  mock_chapter: 'Written test (one chapter)',
};

/** Price of a task in paise (falls back to the published defaults until the table is read). */
const DEFAULT_PRICES: Record<string, number> = {
  tutor_turn: 50, photo_read: 150, photo_question: 50, voice_input: 50, voice_read: 50, quiz_batch: 200,
  class_check: 200, class_check_voice: 250, class_dictate: 100,
  // Online Class (migration class-prices-up, owner 2026-12-02)
  class_understood_voice: 200, class_doubt: 150, class_answer_voice: 150, class_answer: 100, class_exam_voice: 400, class_exam: 300,
  // the teaching of a section, once (migration class-teach-price, owner 2026-12-04)
  class_teach: 200,
  // Knowledge Library: one answered question (migration library-price-5, owner 2026-12-05)
  library_ask: 500,
  // Check my homework: Rs 4 a check (migration homework-price-4, owner 2026-12-13; free until then)
  homework_check: 400,
  // Check a worksheet: Rs 4 a checked question, its own charge (migration worksheet-price, owner 2026-12-20)
  worksheet_check: 400,
  // Mock board exams (migration mock-exam-fees, owner 2026-12-09): Rs 10 a subject paper, Rs 50 the final
  mock_biology: 1000, mock_chemistry: 1000, mock_physics: 1000, mock_final: 5000,
  // Scan Exam Paper (migration exam-scan, 2026-12-15): the optional chapter written test, Rs 5
  mock_chapter: 500,
};
export function priceOf(task: string): number {
  return wallet.get().prices.find((p) => p.task === task)?.price_paise ?? DEFAULT_PRICES[task] ?? 0;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
let catalogue: Promise<void> | null = null;
/** Packs and prices are public: read once per page load. */
export function loadCatalogue(): Promise<void> {
  catalogue ??= (async () => {
    const db = publicClient();
    const [packs, prices] = await Promise.all([
      db.from('topup_packs').select('code, price_paise, credit_paise, label, highlight').order('sort'),
      db.from('task_prices').select('task, price_paise, label').order('sort'),
    ]);
    if (packs.error || prices.error) { catalogue = null; return; }
    // the Library's price is listed only once the Library is open (NEXT_PUBLIC_LIBRARY_OPEN)
    const open = process.env.NEXT_PUBLIC_LIBRARY_OPEN === '1';
    // mock exam fees only once the mock exams are open (NEXT_PUBLIC_MOCK_OPEN)
    const mockOpen = process.env.NEXT_PUBLIC_MOCK_OPEN === '1';
    const list = ((prices.data as TaskPrice[]) ?? []).filter((p) => (open || p.task !== 'library_ask') && (mockOpen || !p.task.startsWith('mock_')));
    wallet.set({ packs: (packs.data as Pack[]) ?? [], prices: list });
  })();
  return catalogue;
}

export async function refreshBalance(): Promise<void> {
  const g = studentGen();
  const { data, error } = await supabase().from('wallets').select('balance_paise').limit(1);
  if (error || g !== studentGen()) return; // another student signed in while this loaded
  wallet.set({ balancePaise: (data as { balance_paise: number }[] | null)?.[0]?.balance_paise ?? 0 });
}

export async function loadActivity(): Promise<void> {
  const g = studentGen();
  const { data, error } = await supabase().from('wallet_ledger')
    .select('id, kind, delta_paise, balance_after_paise, task, created_at')
    .order('created_at', { ascending: false }).limit(20);
  if (!error && g === studentGen()) wallet.set({ activity: (data as LedgerRow[]) ?? [], activityLoaded: true });
}

// ---------------------------------------------------------------------------
// Monthly receipt (owner 2026-12-02): the tab next to Recent activity. Rows are the student's own (RLS).
// ---------------------------------------------------------------------------
export const receiptView = createStore({
  tab: 'activity' as 'activity' | 'receipt',
  months: [] as string[],
  month: null as string | null,
  loading: false,
  error: null as string | null,
  rows: [] as ReceiptRow[],
  openingPaise: 0,
});

// Sign-out / another student (student-switch.ts): the receipt of the last student goes (the balance is syncWallet's).
onStudentChange(() => { receiptView.reset(); });

const LEDGER_COLS = 'id, kind, delta_paise, balance_after_paise, task, created_at, topup_id';

/** Months from the first ledger row up to now (newest first); opens the newest. */
export async function loadReceiptMonths(): Promise<void> {
  const g = studentGen();
  const { data, error } = await supabase().from('wallet_ledger').select('created_at').order('created_at', { ascending: true }).limit(1);
  if (g !== studentGen()) return;
  if (error) { receiptView.set({ error: 'Could not load your receipt. Check your connection and try again.' }); return; }
  const now = monthKey(new Date().toISOString());
  const first = (data as { created_at: string }[] | null)?.[0]?.created_at;
  const months = monthsBetween(first ? monthKey(first) : now, now);
  receiptView.set({ months, error: null });
  await loadReceiptMonth(receiptView.get().month ?? months[0]);
}

/**
 * One month's rows (oldest first, read in pages of 1,000) and the balance just before it. `quiet` = a live refresh of
 * the month on screen (owner 2026-12-06: this month's receipt updates after every charge / top-up): no dimming.
 */
export async function loadReceiptMonth(key: string, quiet = false): Promise<void> {
  receiptView.set(quiet ? { month: key } : { month: key, loading: true, error: null });
  const g = studentGen();
  const { from, to } = monthRange(key);
  const db = supabase();
  const rows: ReceiptRow[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await db.from('wallet_ledger').select(LEDGER_COLS)
      .gte('created_at', from).lt('created_at', to)
      .order('created_at', { ascending: true }).order('id', { ascending: true })
      .range(page * 1000, page * 1000 + 999);
    if (g !== studentGen()) return;
    if (error) { receiptView.set({ loading: false, error: 'Could not load your receipt. Check your connection and try again.' }); return; }
    rows.push(...((data as ReceiptRow[] | null) ?? []));
    if (!data || data.length < 1000) break;
  }
  const before = await db.from('wallet_ledger').select('balance_after_paise').lt('created_at', from)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1);
  if (before.error) { receiptView.set({ loading: false, error: 'Could not load your receipt. Check your connection and try again.' }); return; }
  const openingPaise = (before.data as { balance_after_paise: number }[] | null)?.[0]?.balance_after_paise ?? 0;
  // A month change (or another student) while this was loading wins.
  if (receiptView.get().month !== key || g !== studentGen()) return;
  receiptView.set({ rows, openingPaise, loading: false });
}

/** Signed in: balance + catalogue. Signed out: forget the balance. */
export function syncWallet(signedIn: boolean) {
  if (!signedIn) { wallet.set({ balancePaise: null, activity: [], activityLoaded: false, sheetOpen: false }); return; }
  void refreshBalance();
  void loadCatalogue();
}

/** Every paid Edge Function returns the balance after its charge (or refund). */
export function noteBalance(paise: unknown) {
  if (typeof paise === 'number' && Number.isFinite(paise)) wallet.set({ balancePaise: paise });
}

// ---------------------------------------------------------------------------
// The Add-money sheet
// ---------------------------------------------------------------------------
export function openAddMoney(need?: { pricePaise: number; balancePaise: number }) {
  void loadCatalogue();
  const s = wallet.get();
  // Pre-select the smallest pack that covers what is missing (the Rs 100 pack otherwise).
  let selected = s.selected;
  if (need) {
    const missing = need.pricePaise - need.balancePaise;
    selected = s.packs.find((p) => p.credit_paise >= missing && p.price_paise >= 5000)?.code ?? selected;
  }
  wallet.set({ sheetOpen: true, need: need ?? null, selected, phase: 'idle', payError: null });
}

export function closeAddMoney() {
  const p = wallet.get().phase;
  if (p === 'starting' || p === 'confirming') return; // let the payment finish first
  wallet.set({ sheetOpen: false, need: null, phase: 'idle', payError: null });
}

// ---------------------------------------------------------------------------
// "Not enough credits" prompt (Yes, top up / Not now)
// ---------------------------------------------------------------------------
/** Ask the student whether to top up. `what` completes "To ... you need". */
export function askTopUp(what: string, pricePaise: number, balancePaise?: number) {
  void loadCatalogue();
  wallet.set({ prompt: { what, pricePaise, balancePaise: balancePaise ?? wallet.get().balancePaise ?? 0 } });
}

/** Check before a paid task: true = go ahead; false = the prompt is shown (no AI call made). */
export function hasCredits(task: string | string[], what: string, times = 1): boolean {
  const price = (Array.isArray(task) ? task : [task]).reduce((sum, t) => sum + priceOf(t), 0) * times;
  const b = wallet.get().balancePaise;
  if (b === null || b >= price) return true; // unknown balance: the server decides
  askTopUp(what, price, b);
  return false;
}

/** Locked = the balance is KNOWN and below the price (unknown balance never locks; the server decides).
 *  Pass the wallet state so components re-render when the balance or prices change. */
export function isLocked(s: { balancePaise: number | null }, task: string | string[]): boolean {
  if (s.balancePaise === null) return false;
  const price = (Array.isArray(task) ? task : [task]).reduce((sum, t) => sum + priceOf(t), 0);
  return s.balancePaise < price;
}

export function acceptTopUp() {
  const p = wallet.get().prompt;
  wallet.set({ prompt: null });
  openAddMoney(p ? { pricePaise: p.pricePaise, balancePaise: p.balancePaise } : undefined);
}

export function dismissTopUp() {
  wallet.set({ prompt: null });
}

/** Can the student afford `paise` right now? Unknown balance -> let the server decide. */
export function canAfford(paise: number): boolean {
  const b = wallet.get().balancePaise;
  return b === null || b >= paise;
}

// ---------------------------------------------------------------------------
// Razorpay Checkout
// ---------------------------------------------------------------------------
interface RazorpaySuccess { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
interface RazorpayInstance { open(): void; on(event: string, fn: (r: unknown) => void): void }
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

let checkoutScript: Promise<RazorpayCtor> | null = null;
function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  checkoutScript ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('checkout missing')));
    s.onerror = () => { checkoutScript = null; reject(new Error('checkout blocked')); };
    document.head.appendChild(s);
  });
  return checkoutScript;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait for the webhook to credit the top-up (usually a few seconds). */
async function waitForCredit(topupId: string): Promise<'paid' | 'failed' | 'slow'> {
  const db = supabase();
  for (let i = 0; i < 20; i++) {
    await sleep(i < 5 ? 1500 : 3000);
    const { data } = await db.from('topups').select('status').eq('id', topupId).limit(1);
    const status = (data as { status: string }[] | null)?.[0]?.status;
    if (status === 'paid') return 'paid';
    if (status === 'failed' && i > 6) return 'failed';
  }
  return 'slow';
}

export async function buyPack(user: { id: string; email?: string | null; name?: string | null }) {
  const s = wallet.get();
  if (s.phase === 'starting' || s.phase === 'paying' || s.phase === 'confirming') return;
  const pack = s.packs.find((p) => p.code === s.selected);
  if (!pack) return;
  wallet.set({ phase: 'starting', payError: null });

  try {
    const client = supabase();
    const started = await client.rpc('start_topup', { p_pack: pack.code });
    if (started.error || !started.data) {
      const msg = (started.error as { message?: string } | null)?.message ?? '';
      throw new Error(msg.includes('too_many') ? 'too_many' : msg.includes('students only') ? 'bookplate' : 'start');
    }
    const t = started.data as { topup_id: string; amount_paise: number; credit_paise: number; environment: 'test' | 'live' };

    // Our Edge Function makes the Razorpay order (step 7 of the Supabase move): the amount comes from the top-up
    // row on the server, never from here, and the key secret never leaves Supabase. It returns Checkout options
    // ({ key, order_id, amount, currency }).
    const order = await client.functions.invoke<{ checkoutOptions: Record<string, unknown> }>('topup-create-order', {
      body: { topupId: t.topup_id, customerEmail: user.email ?? null, customerName: user.name ?? null },
    });
    if (order.error || !order.data?.checkoutOptions) throw new Error('order');

    const Razorpay = await loadCheckout();
    wallet.set({ phase: 'paying' });
    await new Promise<void>((resolve) => {
      let settled = false;
      const rzp = new Razorpay({
        ...order.data!.checkoutOptions,
        name: 'VigyanVerse AI',
        description: `${rupees(t.credit_paise)} in VigyanVerse AI credits`,
        image: `${window.location.origin}/logo.png`,
        notes: { topup_id: t.topup_id },
        theme: { color: '#1f5f5b', backdrop_color: 'rgba(16, 43, 41, 0.72)' },
        handler: async (_r: RazorpaySuccess) => {
          settled = true;
          wallet.set({ phase: 'confirming' });
          // The money is added only by the signed Razorpay webhook (razorpay-webhook -> credit_topup()): wait for it.
          const result = await waitForCredit(t.topup_id);
          await Promise.all([refreshBalance(), loadActivity()]);
          if (result === 'paid') wallet.set({ phase: 'done', lastCreditPaise: t.credit_paise, need: null });
          else if (result === 'slow') wallet.set({ phase: 'slow', lastCreditPaise: t.credit_paise });
          else wallet.set({ phase: 'failed', payError: 'The bank did not confirm this payment. If money was taken, it is returned automatically by the bank.' });
          resolve();
        },
        modal: {
          confirm_close: true,
          ondismiss: () => {
            if (settled) return;
            wallet.set({ phase: 'cancelled', payError: null });
            resolve();
          },
        },
      });
      rzp.open();
    });
  } catch (e) {
    const code = e instanceof Error ? e.message : '';
    wallet.set({
      phase: 'failed',
      payError: code === 'too_many' ? 'Too many unfinished payments. Wait a little and try again.'
        : code === 'bookplate' ? 'Fill in your bookplate first (name, board and class), then top up.'
        : code.startsWith('checkout') ? 'The payment window could not load. Check your connection (or ad blocker) and try again.'
        : 'Could not start the payment. Try again in a moment.',
    });
  }
}
