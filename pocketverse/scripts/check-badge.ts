// Run: ../backend/node_modules/.bin/tsx scripts/check-badge.ts
import { markImportant } from '../src/lib/important';
import { ncertBadges } from '../src/lib/ncert-badge';

const same = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`FAIL: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
};
const c = { chapterNumber: 5, section: null, pageStart: 86, pageEnd: 86 };
same(ncertBadges([c]), ['NCERT Ch 5 · p. 86']);
same(ncertBadges([c, c, { ...c, pageEnd: 87 }]), ['NCERT Ch 5 · p. 86', 'NCERT Ch 5 · p. 86-87']);
same(ncertBadges([{ ...c, chapterNumber: null }]), ['NCERT · p. 86']);
same(ncertBadges(null), []);
same(markImportant('Blue light scatters most.', 'Why is the sky blue?'), '**Blue** light scatters most.');
same(markImportant('It is **red**.', 'why red'), 'It is **red**.');
console.log('badge and ink checks PASS');
