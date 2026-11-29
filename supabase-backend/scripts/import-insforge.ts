// Copy the InsForge data into the HOSTED Supabase project (step 4 of the move, 2026-11-29). Re-runnable: the
// final run at the cut-over replaces everything with the latest InsForge snapshot.
//
//   1. export (backend/):  npx -y @insforge/cli db export --format json --output <dir>/public.json
//                          npx -y @insforge/cli db query "select u.id, u.email, u.password, u.email_verified, u.created_at,
//                            u.profile, ... from auth.users u" --json > <dir>/auth-users.json
//      Keep <dir> OUTSIDE the repo (emails, a bcrypt hash): it is personal data.
//   2. npx tsx scripts/import-insforge.ts <dir> [--replace-empty-conflicts]
//
// Auth users keep their InsForge ids (every app table points at them); the email+password user keeps the bcrypt
// hash (Supabase accepts it), Google users are re-linked by verified email on their next Google sign-in.
// A Supabase user with the same email but another id blocks the import, unless --replace-empty-conflicts is given:
// then that user is deleted ONLY if it has no profile row (an empty test sign-in).
// Data: ONE transaction (all or nothing): user triggers off, TRUNCATE the public tables, insert every exported row
// with its original id (json_populate_recordset, generated columns skipped), identity sequences moved past the
// copied ids, corpus_lexeme_stats rebuilt, triggers back on. Then exact row counts and every wallet are compared.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const dir = process.argv[2];
if (!dir) throw new Error('usage: import-insforge.ts <export dir> [--replace-empty-conflicts]');
const replaceEmpty = process.argv.includes('--replace-empty-conflicts');

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
const dbUrl = get('SUPABASE_POOLER_URL');
const admin = createClient(get('SUPABASE_URL'), get('SUPABASE_SECRET_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });

type Row = Record<string, unknown>;
const exported = JSON.parse(readFileSync(join(dir, 'public.json'), 'utf8')) as { data: { tables: Record<string, Row[] | { rows: Row[] }> } };
const tableRows = (t: string): Row[] => {
  const v = exported.data.tables[t];
  if (!v) return [];
  return Array.isArray(v) ? v : v.rows ?? [];
};
const authRaw = JSON.parse(readFileSync(join(dir, 'auth-users.json'), 'utf8'));
const authUsers = (authRaw.rows ?? authRaw.data ?? authRaw) as { id: string; email: string; password: string | null; email_verified: boolean; profile: { name?: string } | null }[];

/** Run SQL on the hosted database (psql inside the local Postgres container: this PC has no IPv6). */
function psql(sql: string, tuples = true): string {
  return execFileSync('docker', ['exec', '-i', '-e', `PGURL=${dbUrl}`, 'supabase_db_supabase-backend', 'sh', '-c',
    `psql "$PGURL" -v ON_ERROR_STOP=1 -q ${tuples ? '-t -A -F "|"' : ''}`], { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// Load order follows the foreign keys. corpus_lexeme_stats is rebuilt, not copied (the export truncates it).
const ORDER = [
  'boards', 'subjects', 'curriculum_sources', 'chapters', 'topics', 'topic_prerequisites', 'document_chunks',
  'profiles', 'students', 'parent_student_links', 'parent_invites', 'parent_invite_attempts', 'consent_records',
  'uploaded_documents', 'conversations', 'messages', 'model_usage',
  'questions', 'question_keys', 'assessments', 'assessment_questions', 'student_answers', 'evaluation_results',
  'chapter_mastery', 'revision_schedule', 'learning_events', 'lesson_audio',
  'wallet_settings', 'topup_packs', 'task_prices', 'wallets', 'topups', 'wallet_ledger',
];
const IDENTITY = ['messages', 'model_usage', 'consent_records', 'learning_events', 'wallet_ledger', 'parent_invite_attempts'];

// ---------------------------------------------------------------------------------------------------------------
// 1. Auth users (same ids)
// ---------------------------------------------------------------------------------------------------------------
console.log('Auth users');
const existing: { id: string; email?: string }[] = [];
for (let page = 1; ; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw new Error(`listUsers: ${error.message}`);
  existing.push(...data.users);
  if (data.users.length < 200) break;
}
const profileIds = new Set(psql('select id from public.profiles;').split('\n').map((s) => s.trim()).filter(Boolean));
for (const [i, u] of authUsers.entries()) {
  const label = `account #${i + 1}`;
  if (existing.some((e) => e.id === u.id)) { console.log(`  ${label}: already there (same id)`); continue; }
  const clash = existing.find((e) => e.email?.toLowerCase() === u.email.toLowerCase());
  if (clash) {
    if (!replaceEmpty) throw new Error(`${label}: Supabase already has this email with another id. Re-run with --replace-empty-conflicts (deletes it only if it has no profile).`);
    if (profileIds.has(clash.id)) throw new Error(`${label}: the conflicting Supabase user HAS a profile: not deleting it. Resolve by hand.`);
    const del = await admin.auth.admin.deleteUser(clash.id);
    if (del.error) throw new Error(`${label}: could not delete the empty conflicting user: ${del.error.message}`);
    console.log(`  ${label}: removed the empty Supabase sign-in with the same email (no profile)`);
  }
  const bcrypt = u.password && /^\$2[aby]\$/.test(u.password) ? u.password : undefined;
  const created = await admin.auth.admin.createUser({
    id: u.id,
    email: u.email,
    email_confirm: u.email_verified !== false,
    ...(bcrypt ? { password_hash: bcrypt } : {}),
    user_metadata: u.profile?.name ? { name: u.profile.name } : {},
  } as Parameters<typeof admin.auth.admin.createUser>[0]);
  if (created.error || created.data.user?.id !== u.id) throw new Error(`${label}: createUser failed: ${created.error?.message ?? 'different id'}`);
  console.log(`  ${label}: created with the same id${bcrypt ? ' + password hash' : ''}`);
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Data, one transaction
// ---------------------------------------------------------------------------------------------------------------
const TAG = '$vvimport$';
const parts: string[] = [
  'BEGIN;',
  `CREATE FUNCTION pg_temp.vv_load(t text, rows json) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE cols text; n integer;
BEGIN
  SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO cols
  FROM pg_attribute WHERE attrelid = ('public.' || quote_ident(t))::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '';
  EXECUTE format('INSERT INTO public.%I (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM json_populate_recordset(NULL::public.%I, $1)', t, cols, cols, t) USING rows;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $f$;`,
  ...[...ORDER, 'corpus_lexeme_stats'].map((t) => `ALTER TABLE public.${t} DISABLE TRIGGER USER;`),
  `TRUNCATE ${[...ORDER, 'corpus_lexeme_stats'].map((t) => `public.${t}`).join(', ')} CASCADE;`,
];
for (const t of ORDER) {
  const json = JSON.stringify(tableRows(t));
  if (json.includes(TAG)) throw new Error(`table ${t} contains the quote tag`);
  parts.push(`SELECT pg_temp.vv_load('${t}', ${TAG}${json}${TAG}::json);`);
}
for (const t of IDENTITY) {
  parts.push(`SELECT setval(pg_get_serial_sequence('public.${t}', 'id'), coalesce((SELECT max(id) FROM public.${t}), 1), (SELECT count(*) > 0 FROM public.${t}));`);
}
parts.push(
  'SELECT public.refresh_corpus_lexeme_stats();',
  ...[...ORDER, 'corpus_lexeme_stats'].map((t) => `ALTER TABLE public.${t} ENABLE TRIGGER USER;`),
  'COMMIT;',
);
console.log('\nData (one transaction)');
psql(parts.join('\n'));
console.log('  committed');

// ---------------------------------------------------------------------------------------------------------------
// 3. Verify: exact counts + every wallet
// ---------------------------------------------------------------------------------------------------------------
let failures = 0;
const counts = psql(ORDER.map((t) => `SELECT '${t}', count(*) FROM public.${t};`).join('\n'));
const got = new Map(counts.split('\n').filter(Boolean).map((l) => { const [t, n] = l.split('|'); return [t, Number(n)]; }));
console.log('\nRow counts (InsForge -> Supabase)');
for (const t of ORDER) {
  const want = tableRows(t).length;
  const ok = got.get(t) === want;
  if (!ok) failures++;
  if (!ok || want > 0) console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${t}: ${want} -> ${got.get(t)}`);
}
console.log('\nWallets (to the paisa)');
const ledger = tableRows('wallet_ledger');
const walletRows = psql('SELECT w.student_id, w.balance_paise, coalesce((SELECT sum(l.delta_paise) FROM public.wallet_ledger l WHERE l.student_id = w.student_id), 0) FROM public.wallets w;')
  .split('\n').filter(Boolean).map((l) => l.split('|'));
for (const src of tableRows('wallets')) {
  const row = walletRows.find((r) => r[0] === src.student_id);
  const sumSrc = ledger.filter((l) => l.student_id === src.student_id).reduce((s, l) => s + Number(l.delta_paise), 0);
  // Hard check: the balance and the ledger were copied exactly. Info: does the ledger add up to the balance
  // (manual corrections on InsForge, e.g. the deleted test credit, can make it differ in the SOURCE too).
  const ok = !!row && Number(row[1]) === Number(src.balance_paise) && Number(row[2]) === sumSrc;
  if (!ok) failures++;
  const adds = sumSrc === Number(src.balance_paise) ? 'ledger adds up' : `NOTE: ledger sums to ${sumSrc} in InsForge too`;
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  wallet ${String(src.student_id).slice(0, 8)}…: InsForge ${src.balance_paise} paise -> Supabase ${row?.[1]} paise (${adds})`);
}
const lex = psql('SELECT count(*) FROM public.corpus_lexeme_stats;').trim();
console.log(`\ncorpus_lexeme_stats rebuilt: ${lex} words`);
console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nIMPORT VERIFIED');
process.exitCode = failures ? 1 : 0;
