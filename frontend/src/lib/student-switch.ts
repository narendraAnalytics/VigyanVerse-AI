// ONE central "another student on this device" step (owner 2026-12-16; shared devices, minors). When the signed-in
// student signs out, or a different student signs in, auth.tsx calls `studentChanged()`: every store that holds one
// student's data clears itself (each registers its own reset here, so this file imports no store and adds no weight),
// and `studentGen()` moves on, so a reply that arrives after the switch is dropped instead of shown to the next student.
// A page load or a refresh for the SAME student changes nothing. The server was always own-rows only (RLS): this is
// about what stays on the screen.
//
// Use in a store:
//   onStudentChange(() => { myStore.reset(); });
//   const g = studentGen(); const r = await ...; if (g !== studentGen()) return;
// The wallet's balance is cleared by syncWallet; everything else registers here (homework + Library since 2026-12-16).

const resets = new Set<() => void>();
let gen = 0;

/** Register a store's reset; it runs on sign-out and when a different student signs in. */
export function onStudentChange(reset: () => void): void {
  resets.add(reset);
}

/** The current student "generation": capture it before an await, compare after it. */
export function studentGen(): number {
  return gen;
}

/** Called by auth.tsx only. One store's failing reset never stops the others. */
export function studentChanged(): void {
  gen += 1;
  for (const reset of resets) {
    try { reset(); } catch (e) { console.error('[student-switch] a reset failed', e); }
  }
}
