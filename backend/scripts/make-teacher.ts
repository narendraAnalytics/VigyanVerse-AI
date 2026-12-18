// TEACHER ACCOUNT SCRIPT (teacher view; email codes since owner 2026-12-18). VigyanVerse is the only school for now.
// Teachers sign in at the staff door with a TEACHER ID + their own password. The account's email is a PLATFORM inbox
// (@vigyanverseai.live, never a personal address; the first teacher uses admin@vigyanverseai.live). No password is ever
// made for the teacher, printed or written to a file: the account gets an unknown random one and Supabase mails a
// 6-digit code (recovery template, works 1 hour). At the staff door the teacher presses "First time here or forgot your
// password?", types the code and chooses their own password. A late or lost code: the same button sends a new one.
// The Teacher ID lives in app_metadata.teacher_id (server key only); migration teacher-email-sign-in maps it to the inbox.
// Dry run by default; --apply makes the change.
//
// Teacher ID = subject + teacher name: --subject Physics "Arjun Sir" -> physics-arjun (never use the AI teachers' names).
// New teacher:   npx tsx scripts/make-teacher.ts --subject Science "VigyanVerse" --email admin@vigyanverseai.live --by <owner email> --house --apply
//   --house  = this teacher takes the house class "VigyanVerse Class 10" (every student account is linked to it).
// New code:      add --code (an existing teacher, e.g. the first code ran out).
// Rename:        add --from <old Teacher ID> (same account, classes kept).
import { randomBytes } from 'node:crypto';
import { adminClient } from './admin.ts';

const TEACHER_ID = /^[a-z0-9][a-z0-9.-]{2,29}$/; // keep in step with frontend/src/lib/teacher-id.ts
const PLATFORM_DOMAIN = 'vigyanverseai.live';
// Our one school row, made once on 2026-12-17 with school_add (the server key cannot read the school tables: steps only).
const SCHOOL_ID = '3117aa7d-2fee-4eaa-be98-26977acd21fa';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--by', '--subject', '--email', '--from'];
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const apply = args.includes('--apply');
const sendCode = args.includes('--code');
const takeHouse = args.includes('--house');
const [name] = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const byEmail = flag('--by');
const subject = flag('--subject') ?? '';
const inbox = flag('--email')?.trim().toLowerCase();
const SUBJECTS = ['Science', 'Physics', 'Chemistry', 'Biology']; // Science = all three (one class sees every paper)
const USAGE = 'Usage: npx tsx scripts/make-teacher.ts --subject <Science|Physics|Chemistry|Biology> "<name>" --by <owner email> [--email <inbox>@vigyanverseai.live] [--house] [--code] [--from <old id>] [--apply]';
if (!name || !byEmail || !SUBJECTS.some((s) => s.toLowerCase() === subject.toLowerCase())) {
  console.error(USAGE);
  process.exit(1);
}
if (inbox && !new RegExp(`^[a-z0-9._%+-]+@${PLATFORM_DOMAIN.replace('.', '\\.')}$`).test(inbox)) {
  throw new Error(`--email must be a platform inbox ending in @${PLATFORM_DOMAIN} (never a personal address).`);
}
// The name without titles (Sir, Ma'am, Mr, Mrs, Ms, Dr): "Arjun Sir" -> arjun, "Mrs. Tulsi Rao" -> tulsi-rao.
const TITLES = new Set(['sir', 'maam', 'madam', 'mr', 'mrs', 'ms', 'miss', 'dr']);
const nameWords = name.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter((w) => w && !TITLES.has(w));
const teacherId = `${subject.toLowerCase()}-${nameWords.join('-')}`;
if (!TEACHER_ID.test(teacherId)) throw new Error('Teacher ID: 3-30 letters, digits, dots or dashes (no spaces, no @).');
const shown = name.trim();
if (shown.length < 2 || shown.length > 40) throw new Error('The name students see must be 2 to 40 characters.');

/** A password nobody knows (never shown or saved): the teacher sets their own with the emailed code. */
const unknownPassword = () => `${randomBytes(24).toString('base64url')}aA1!`;

const db: any = adminClient().database;

// supabase-js has no "user by email / metadata": page through the accounts (a few hundred at most today).
async function findUser(match: (u: any) => boolean): Promise<any | null> {
  for (let page = 1; page < 50; page++) {
    const r = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (r.error) throw r.error;
    const hit = r.data.users.find(match);
    if (hit) return hit;
    if (r.data.users.length < 200) return null;
  }
  return null;
}
const byTeacherId = (id: string) => findUser((u) => u.app_metadata?.teacher_id === id);
const byAddress = (addr: string) => findUser((u) => (u.email ?? '').toLowerCase() === addr);

async function mailCode(addr: string) {
  const r = await db.auth.resetPasswordForEmail(addr);
  if (r.error) throw r.error;
  console.log(`A 6-digit code was mailed to ${addr} (works 1 hour). At the staff door: "First time here or forgot your password?"`);
}

async function handHouse(teacher: string, by: string) {
  const r = await db.rpc('teacher_take_house_class', { p_teacher: teacher, p_by: by });
  if (r.error) throw r.error;
  console.log('The house class "VigyanVerse Class 10" now belongs to this teacher; every sharing student is linked.');
}

const owner = await byAddress(byEmail.trim().toLowerCase());
if (!owner) throw new Error('No account for --by.');

// --from <old Teacher ID>: rename an existing teacher (same account, classes kept).
const fromId = flag('--from')?.trim().toLowerCase();
if (fromId) {
  const old = await byTeacherId(fromId);
  if (!old) throw new Error(`No teacher account with ID ${fromId}.`);
  if (await byTeacherId(teacherId)) throw new Error(`Teacher ID ${teacherId} is already taken.`);
  console.log(`Rename ${fromId} -> ${teacherId}, students will see: ${shown}.`);
  if (!apply) { console.log('Dry run: nothing changed. Add --apply to make the change.'); process.exit(0); }
  const upd = await db.auth.admin.updateUserById(old.id, { app_metadata: { teacher_id: teacherId }, user_metadata: { name: shown } });
  if (upd.error) throw upd.error;
  const named = await db.from('profiles').update({ display_name: shown }).eq('id', old.id);
  if (named.error) throw named.error;
  console.log(`Renamed. The teacher now signs in with Teacher ID ${teacherId} (same password).`);
  process.exit(0);
}

const existing = await byTeacherId(teacherId);
if (!existing && !inbox) throw new Error('A new teacher needs --email <inbox>@vigyanverseai.live.');
const taken = inbox && !existing ? await byAddress(inbox) : null;
if (taken) throw new Error(`${inbox} already belongs to another account: choose another platform inbox.`);
if (existing && inbox && inbox !== (existing.email ?? '').toLowerCase()) {
  throw new Error(`Teacher ${teacherId} uses ${existing.email}; changing the inbox is not supported by this script.`);
}

console.log(`Teacher ID ${teacherId}: ${existing ? `account exists (${existing.email})` : `new account with inbox ${inbox}`}`);
console.log(`Students will see the teacher as: ${shown} (subject note: ${subject})`);
if (takeHouse) console.log('Will take the house class "VigyanVerse Class 10".');
if (!existing || sendCode) console.log(`Will mail a 6-digit set-password code to ${existing?.email ?? inbox}.`);
if (!apply) {
  console.log('Dry run: nothing changed. Add --apply to make the change.');
  process.exit(0);
}

let teacher: string;
if (!existing) {
  const made = await db.auth.admin.createUser({
    email: inbox, password: unknownPassword(), email_confirm: true,
    app_metadata: { teacher_id: teacherId }, user_metadata: { name: shown },
  });
  if (made.error) throw made.error;
  teacher = made.data.user.id as string;
  console.log('Account made (no password is known to anyone yet).');
} else {
  teacher = existing.id as string;
  const prof = await db.from('profiles').select('role').eq('id', teacher).maybeSingle();
  if (prof.error) throw prof.error;
  if (prof.data?.role === 'admin') throw new Error('That account is an admin account.');
}

// A new account has no profile yet: school_teacher_joined makes it.
const role = await db.from('profiles').select('role').eq('id', teacher).maybeSingle();
if (role.error) throw role.error;
if (role.data?.role !== 'teacher') {
  const student = await db.from('students').select('profile_id').eq('profile_id', teacher).maybeSingle();
  if (student.error) throw student.error;
  if (student.data) throw new Error('That account is a student account.');
  const inv = await db.rpc('school_teacher_invited', { p_profile: teacher, p_school: SCHOOL_ID, p_subject: subject, p_by: owner.id });
  if (inv.error) throw inv.error;
  const joined = await db.rpc('school_teacher_joined', { p_profile: teacher });
  if (joined.error) throw joined.error;
}
const named = await db.from('profiles').update({ display_name: shown }).eq('id', teacher);
if (named.error) throw named.error;
if (takeHouse) await handHouse(teacher, owner.id);
if (!existing || sendCode) await mailCode(existing?.email ?? inbox!);
console.log(`Done. Sign in at the staff door with Teacher ID ${teacherId}.`);
