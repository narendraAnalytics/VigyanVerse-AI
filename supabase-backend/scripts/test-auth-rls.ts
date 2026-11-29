// Auth + table isolation check for the ported schema (Supabase, 2026-11-29).
//
//   npm run test:auth:local   against the local stack (`npx supabase start`); reads URL + keys from
//                             `supabase status`, reads sign-up codes from the local Mailpit inbox.
//
// What it proves:
//   1. Email sign-up with a 6-digit code works (signUp -> code from the email -> verifyOtp), and a wrong
//      password policy is refused.
//   2. A student creates their own profile + students row (the bookplate flow), cannot self-assign admin.
//   3. Student A never sees student B's profile, student row, chats, wallet, ledger, uploads.
//   4. anon reads the public catalogue (chapters, packs, prices) but no student data.
//   5. Money: charge_task refuses with Rs 0, credit_topup (secret key only) credits once per payment,
//      refund_charge / credit_topup are not callable by a student, question_keys are hidden.
//   6. Storage: own folder upload OK, another student's folder refused.
// Test users are deleted at the end (cascade removes their rows).
import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type Env = { url: string; publishable: string; secret: string; mailpit: string };

function localEnv(): Env {
  const raw = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const s = JSON.parse(raw.slice(raw.indexOf('{')));
  const publishable = s.PUBLISHABLE_KEY ?? s.ANON_KEY;
  const secret = s.SECRET_KEY ?? s.SERVICE_ROLE_KEY;
  if (!s.API_URL || !publishable || !secret) throw new Error('supabase status did not return API_URL / keys');
  return { url: s.API_URL, publishable, secret, mailpit: s.MAILPIT_URL ?? s.INBUCKET_URL ?? 'http://127.0.0.1:54324' };
}

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  PASS  ${name}`);
  else {
    failures++;
    console.log(`  FAIL  ${name}${detail === undefined ? '' : `  -> ${JSON.stringify(detail)}`}`);
  }
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const env = localEnv();
const admin = createClient(env.url, env.secret, opts);
const anon = () => createClient(env.url, env.publishable, opts);
const stamp = Date.now();
const password = 'science2026';
const createdIds: string[] = [];

async function codeFromMailpit(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${env.mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const list = (await res.json()) as { messages?: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${env.mailpit}/api/v1/message/${id}`)).json()) as { Text?: string; HTML?: string };
      const m = `${msg.Text ?? ''} ${msg.HTML ?? ''}`.match(/\b(\d{6})\b/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no code email for ${email}`);
}

/** Sign-up through the real email-code flow; returns a signed-in client. */
async function signUpWithCode(name: string): Promise<{ db: SupabaseClient; id: string }> {
  const email = `${name}.${stamp}@example.com`;
  const db = anon();
  const { data, error } = await db.auth.signUp({ email, password });
  if (error || !data.user) throw new Error(`signUp ${name}: ${error?.message}`);
  createdIds.push(data.user.id);
  check(`${name}: sign-up needs the email code first (no session yet)`, data.session === null);
  const code = await codeFromMailpit(email);
  const v = await db.auth.verifyOtp({ email, token: code, type: 'signup' });
  check(`${name}: 6-digit code verifies and signs in`, !v.error && !!v.data.session, v.error?.message);
  return { db, id: data.user.id };
}

async function bookplate(db: SupabaseClient, id: string, name: string) {
  const p = await db.from('profiles').insert({ id, role: 'student', display_name: name });
  check(`${name}: creates own profile`, !p.error, p.error?.message);
  const s = await db.from('students').insert({ profile_id: id, board_code: 'CBSE', grade: 10 });
  check(`${name}: creates own students row`, !s.error, s.error?.message);
}

async function main() {
  console.log(`Local stack: ${env.url}\n`);

  // 1. Auth
  console.log('Auth');
  const weak = await anon().auth.signUp({ email: `weak.${stamp}@example.com`, password: 'short' });
  check('weak password refused (8+ chars with a number)', !!weak.error, weak.error?.message);
  if (weak.data.user) createdIds.push(weak.data.user.id);
  const a = await signUpWithCode('asha');
  const b = await signUpWithCode('bhanu');
  const again = await anon().auth.signInWithPassword({ email: `asha.${stamp}@example.com`, password });
  check('password sign-in after verification', !again.error && !!again.data.session, again.error?.message);

  // 2. Profiles
  console.log('\nProfiles + students');
  const sneaky = await a.db.from('profiles').insert({ id: a.id, role: 'admin', display_name: 'Asha' });
  check('cannot self-assign admin', !!sneaky.error);
  await bookplate(a.db, a.id, 'Asha');
  await bookplate(b.db, b.id, 'Bhanu');
  const ra = await a.db.from('profiles').select('id');
  check('A sees only her own profile', ra.data?.length === 1 && ra.data[0].id === a.id, ra.data);
  const rs = await a.db.from('students').select('profile_id');
  check('A sees only her own students row', rs.data?.length === 1 && rs.data[0].profile_id === a.id, rs.data);
  const roleChange = await a.db.from('profiles').update({ role: 'admin' }).eq('id', a.id);
  check('cannot change own role', !!roleChange.error);
  const rename = await a.db.from('profiles').update({ display_name: 'Asha K' }).eq('id', a.id).select('updated_at, created_at');
  check('can rename self (updated_at trigger runs)', !rename.error && rename.data?.length === 1, rename.error?.message);

  // 3. Chats (identity sequence + RLS)
  console.log('\nChats');
  const conv = await a.db.from('conversations').insert({ title: 'Ohm' }).select('id').single();
  check('A starts a conversation', !conv.error, conv.error?.message);
  const msg = await a.db.from('messages').insert({ conversation_id: conv.data?.id, role: 'student', content: 'What is Ohm\'s law?' });
  check('A adds a message (identity column)', !msg.error, msg.error?.message);
  const steal = await b.db.from('messages').insert({ conversation_id: conv.data?.id, student_id: b.id, role: 'student', content: 'hi' });
  check('B cannot write into A\'s conversation', !!steal.error);
  const bConv = await b.db.from('conversations').select('id');
  const bMsg = await b.db.from('messages').select('id');
  check('B sees none of A\'s chats', bConv.data?.length === 0 && bMsg.data?.length === 0, { c: bConv.data, m: bMsg.data });
  const turn = await a.db.rpc('reserve_turn', { p_conversation: conv.data?.id, p_max_per_minute: 5, p_max_per_day: 50, p_max_cost_inr: 10 });
  check('reserve_turn works as the student', turn.data === 'ok', turn.error?.message ?? turn.data);

  // 4. anon
  console.log('\nanon (signed out)');
  const pub = anon();
  const ch = await pub.from('chapters').select('id');
  check('anon reads active chapters (14 seeded)', ch.data?.length === 14, ch.error?.message ?? ch.data?.length);
  const packs = await pub.from('topup_packs').select('code');
  check('anon reads top-up packs (4)', packs.data?.length === 4, packs.error?.message ?? packs.data?.length);
  const prices = await pub.from('task_prices').select('task, price_paise');
  check('anon reads task prices (7)', prices.data?.length === 7, prices.error?.message ?? prices.data?.length);
  const anonProfiles = await pub.from('profiles').select('id');
  check('anon reads no profiles', !!anonProfiles.error || anonProfiles.data?.length === 0, anonProfiles.data);
  const anonChunks = await pub.from('document_chunks').select('id');
  check('anon cannot read textbook chunks', !!anonChunks.error || anonChunks.data?.length === 0);

  // 5. Money
  console.log('\nCredits');
  const broke = await a.db.rpc('charge_task', { p_task: 'tutor_turn' });
  check('charge_task refuses at Rs 0', broke.data?.ok === false, broke.error?.message ?? broke.data);
  const top = await a.db.rpc('start_topup', { p_pack: 'inr_10' });
  check('start_topup makes a pending Rs 10 top-up', !top.error && top.data?.amount_paise === 1000, top.error?.message ?? top.data);
  const payload = (payId: string, amount: number) => ({
    payload: { payment: { entity: { id: payId, order_id: 'order_test1', amount, currency: 'INR', notes: { topup_id: top.data?.topup_id } } } },
  });
  const byStudent = await a.db.rpc('credit_topup', { p_event_type: 'payment.captured', p_environment: 'test', p_payload: payload('pay_x', 1000) });
  check('a student cannot call credit_topup', !!byStudent.error);
  const cheap = await admin.rpc('credit_topup', { p_event_type: 'payment.captured', p_environment: 'test', p_payload: payload('pay_cheap', 100) });
  check('wrong amount is not credited', cheap.data === 'amount_mismatch', cheap.error?.message ?? cheap.data);
  const wrongEnv = await admin.rpc('credit_topup', { p_event_type: 'payment.captured', p_environment: 'live', p_payload: payload('pay_live', 1000) });
  check('other environment is not credited', wrongEnv.data === 'wrong_environment', wrongEnv.error?.message ?? wrongEnv.data);
  const paid = await admin.rpc('credit_topup', { p_event_type: 'payment.captured', p_environment: 'test', p_payload: payload('pay_ok', 1000) });
  check('correct payment is credited', paid.data === 'credited', paid.error?.message ?? paid.data);
  const twice = await admin.rpc('credit_topup', { p_event_type: 'order.paid', p_environment: 'test', p_payload: payload('pay_ok', 1000) });
  check('same payment is not credited twice', twice.data === 'already_paid', twice.error?.message ?? twice.data);
  const wallet = await a.db.from('wallets').select('balance_paise').single();
  check('A\'s balance is Rs 10.00', wallet.data?.balance_paise === 1000, wallet.data);
  const charge = await a.db.rpc('charge_task', { p_task: 'tutor_turn' });
  check('charge_task takes Rs 0.50', charge.data?.ok === true && charge.data?.balance_paise === 950, charge.data);
  const selfRefund = await a.db.rpc('refund_charge', { p_charge_id: charge.data?.charge_id });
  check('a student cannot refund herself', !!selfRefund.error);
  const refund = await admin.rpc('refund_charge', { p_charge_id: charge.data?.charge_id });
  check('server refund gives Rs 0.50 back once', refund.data?.refunded_paise === 50, refund.error?.message ?? refund.data);
  const bWallet = await b.db.from('wallets').select('student_id');
  const bLedger = await b.db.from('wallet_ledger').select('id');
  check('B sees none of A\'s money', bWallet.data?.length === 0 && bLedger.data?.length === 0, { w: bWallet.data, l: bLedger.data });
  const keys = await a.db.from('question_keys').select('*');
  check('answer keys are hidden from students', !!keys.error || keys.data?.length === 0);

  // Quiz: a question belongs to ONE assessment (else a 2nd quiz could leak the 1st quiz's answer key).
  console.log('\nQuiz');
  const chapter = await admin.from('chapters').select('id').eq('number', 12).single();
  const q = await admin.from('questions').insert({
    chapter_id: chapter.data?.id, type: 'mcq', language: 'en', stem: 'Which law relates V, I and R in a conductor?',
    options: ["Ohm's law", "Snell's law", "Joule's law", "Faraday's law"], source_chunk_ids: [crypto.randomUUID()],
  }).select('id').single();
  await admin.from('question_keys').insert({ question_id: q.data?.id, answer_index: 0, answer: "Ohm's law" });
  const quiz1 = await a.db.from('assessments').insert({ chapter_id: chapter.data?.id }).select('id').single();
  const link1 = await a.db.from('assessment_questions').insert({ assessment_id: quiz1.data?.id, question_id: q.data?.id, position: 1 });
  check('A links a fresh question to her quiz', !link1.error, link1.error?.message);
  const seen = await a.db.from('questions').select('id, stem');
  check('A reads that question (no key columns)', seen.data?.length === 1, seen.error?.message ?? seen.data);
  const quiz2 = await a.db.from('assessments').insert({ chapter_id: chapter.data?.id }).select('id').single();
  const link2 = await a.db.from('assessment_questions').insert({ assessment_id: quiz2.data?.id, question_id: q.data?.id, position: 1 });
  check('the same question cannot join a 2nd quiz (answer-key leak closed)', !!link2.error);
  const early = await a.db.rpc('quiz_review', { p_assessment: quiz1.data?.id });
  check('quiz_review refuses an open quiz', !!early.error);
  await admin.from('questions').delete().eq('id', q.data?.id);

  // 6. Storage
  console.log('\nStorage');
  const png = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' });
  const own = await a.db.storage.from('student-uploads').upload(`${a.id}/notes.png`, png, { contentType: 'image/png' });
  check('A uploads into her own folder', !own.error, own.error?.message);
  const other = await a.db.storage.from('student-uploads').upload(`${b.id}/evil.png`, png, { contentType: 'image/png' });
  check('A cannot upload into B\'s folder', !!other.error);
  const peek = await b.db.storage.from('student-uploads').list(a.id);
  check('B cannot list A\'s folder', !!peek.error || peek.data?.length === 0, peek.data);
  const pdf = await a.db.storage.from('curriculum').upload('x.pdf', new Blob(['%PDF'], { type: 'application/pdf' }), { contentType: 'application/pdf' });
  check('students cannot write the curriculum bucket', !!pdf.error);
  await admin.storage.from('student-uploads').remove([`${a.id}/notes.png`]);
}

try {
  await main();
} finally {
  for (const id of createdIds) await admin.auth.admin.deleteUser(id);
  console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILED`} (test users deleted)`);
  process.exitCode = failures === 0 ? 0 : 1;
}
