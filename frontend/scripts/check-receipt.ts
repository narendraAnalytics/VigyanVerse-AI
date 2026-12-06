// Checks for src/lib/receipt.ts (the frontend has no test runner). Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-receipt.ts
import assert from 'node:assert/strict';
process.env.TZ = 'Asia/Kolkata'; // receipts show the student's local (IST) date and time
import { amountInWords, buildReceipt, monthKey, monthLabel, monthsBetween, receiptNumber, type ReceiptRow } from '../src/lib/receipt';

let id = 0;
const row = (kind: string, task: string | null, delta: number, after: number, at: string): ReceiptRow =>
  ({ id: ++id, kind, task, delta_paise: delta, balance_after_paise: after, created_at: at });

// A December month: opening 4000, two top-ups, class + tutor + quiz + bindu + voice + unknown + a refund.
const rows: ReceiptRow[] = [
  row('topup', null, 5000, 9000, '2026-12-03T05:00:00Z'),
  row('charge', 'class_doubt', -150, 8850, '2026-12-03T06:00:00Z'),
  row('charge', 'class_answer_voice', -150, 8700, '2026-12-03T06:05:00Z'),
  row('charge', 'tutor_turn', -50, 8650, '2026-12-04T06:00:00Z'),
  row('charge', 'photo_question', -50, 8600, '2026-12-04T06:01:00Z'),
  row('charge', 'quiz_batch', -200, 8400, '2026-12-05T06:00:00Z'),
  row('charge', 'quiz_batch', -200, 8200, '2026-12-05T06:00:01Z'),
  row('charge', 'bindu_explain', -300, 7900, '2026-12-06T06:00:00Z'),
  row('charge', 'voice_input', -50, 7850, '2026-12-06T07:00:00Z'),
  row('charge', 'voice_read', -100, 7750, '2026-12-06T07:01:00Z'),
  row('charge', 'mystery_task', -25, 7725, '2026-12-07T07:00:00Z'),
  row('refund', 'voice_input', 50, 7775, '2026-12-07T07:05:00Z'),
  row('topup', null, 1000, 8775, '2026-12-18T05:00:00Z'),
];
const r = buildReceipt(rows, 4000);
const byLabel = (l: string) => r.lines.find((x) => x.label === l);
assert.equal(r.empty, false);
assert.equal(r.closingPaise, 8775, 'closing = last row balance_after');
assert.equal(r.lines[0].label, 'Opening balance');
assert.equal(r.lines[0].paise, 4000);
assert.deepEqual(r.lines.filter((l) => l.label.startsWith('Top-up')).map((l) => [l.label, l.paise, l.sign]),
  [['Top-up, 3 Dec, 10:30 am (Razorpay)', 5000, '+'], ['Top-up, 18 Dec, 10:30 am (Razorpay)', 1000, '+']]);
assert.deepEqual([byLabel('Online Class')?.qty, byLabel('Online Class')?.paise, byLabel('Online Class')?.sign], [2, 300, '-']);
assert.deepEqual([byLabel('AI Tutor questions')?.qty, byLabel('AI Tutor questions')?.paise], [2, 100]);
assert.deepEqual([byLabel('Quizzes (per 5 questions)')?.qty, byLabel('Quizzes (per 5 questions)')?.paise], [2, 400]);
assert.deepEqual([byLabel('Bindu explains')?.qty, byLabel('Bindu explains')?.paise], [1, 300]);
assert.deepEqual([byLabel('Voice')?.qty, byLabel('Voice')?.paise], [2, 150]);
assert.deepEqual([byLabel('Other')?.qty, byLabel('Other')?.paise], [1, 25]);
assert.deepEqual([byLabel('Refund: Voice (AI could not answer)')?.qty, byLabel('Refund: Voice (AI could not answer)')?.paise, byLabel('Refund: Voice (AI could not answer)')?.sign], [1, 50, '+']);
assert.equal(byLabel('Photos read'), undefined, 'zero groups are left out');
assert.deepEqual(r.lines.map((l) => l.label), [
  'Opening balance', 'Top-up, 3 Dec, 10:30 am (Razorpay)', 'Top-up, 18 Dec, 10:30 am (Razorpay)', 'Online Class', 'AI Tutor questions',
  'Voice', 'Quizzes (per 5 questions)', 'Bindu explains', 'Other', 'Refund: Voice (AI could not answer)',
]);

// Empty month and the very first month.
const e = buildReceipt([], 1234);
assert.deepEqual([e.empty, e.closingPaise, e.lines.length, e.lines[0].label], [true, 1234, 1, 'Opening balance']);
const first = buildReceipt([row('topup', null, 1000, 1000, '2026-11-17T05:00:00Z')], 0);
assert.equal(first.lines[0].paise, 0);
assert.equal(first.closingPaise, 1000);

// Only refunds: no top-up or spending rows.
const onlyRefund = buildReceipt([row('refund', 'tutor_turn', 50, 550, '2026-12-01T05:00:00Z')], 500);
assert.deepEqual(onlyRefund.lines.map((l) => l.label), ['Opening balance', 'Refund: AI Tutor questions (AI could not answer)']);

// Words (Indian numbering).
assert.equal(amountInWords(6050), 'Rupees Sixty and Fifty Paise Only');
assert.equal(amountInWords(1000), 'Rupees Ten Only');
assert.equal(amountInWords(0), 'Rupees Zero Only');
assert.equal(amountInWords(50), 'Rupees Zero and Fifty Paise Only');
assert.equal(amountInWords(12345600), 'Rupees One Lakh Twenty-Three Thousand Four Hundred Fifty-Six Only');
assert.equal(amountInWords(11000), 'Rupees One Hundred Ten Only');

// Receipt number + months.
assert.equal(receiptNumber('e3e141ab-1234-5678-9abc-def012345678', '2026-12'), 'VV/2026-12/E3E141');
assert.equal(monthKey('2026-12-02T14:29:29.819+00:00'), '2026-12');
assert.equal(monthLabel('2026-12'), 'December 2026');

assert.deepEqual(monthsBetween('2026-11', '2027-01'), ['2027-01', '2026-12', '2026-11']);
assert.deepEqual(monthsBetween('2026-12', '2026-12'), ['2026-12']);

console.log('receipt checks PASS');

// Refunds per feature (owner 2026-12-06): one line each, in the receipt's group order.
const twoRefunds = buildReceipt([
  row('refund', 'library_ask', 500, 1500, '2026-12-02T05:00:00Z'),
  row('refund', 'class_understood_voice', 200, 1700, '2026-12-02T06:00:00Z'),
  row('refund', 'class_check', 200, 1900, '2026-12-02T07:00:00Z'),
], 1000);
assert.deepEqual(twoRefunds.lines.map((l) => [l.label, l.qty, l.paise]), [
  ['Opening balance', null, 1000],
  ['Refund: Online Class (AI could not answer)', 2, 400],
  ['Refund: Library (AI could not answer)', 1, 500],
]);
console.log('refund-per-feature checks PASS');
