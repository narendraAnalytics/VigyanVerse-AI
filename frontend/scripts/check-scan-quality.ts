// Checks for judgeQuality in src/lib/scan-upload.ts (Scan Exam Paper, the browser's photo check). Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-scan-quality.ts
import assert from 'node:assert/strict';
import { judgeQuality } from '../src/lib/scan-upload';

const good = { meanLuma: 150, lapVariance: 300, width: 1350, height: 1800 };

assert.deepEqual(judgeQuality(good), { ok: true, problem: null }, 'a bright, sharp, big photo is fine');
assert.deepEqual(judgeQuality({ ...good, meanLuma: 40 }), { ok: false, problem: 'dark' }, 'too dark');
assert.deepEqual(judgeQuality({ ...good, lapVariance: 30 }), { ok: false, problem: 'blurred' }, 'blurred');
assert.deepEqual(judgeQuality({ ...good, width: 800, height: 600 }), { ok: false, problem: 'small' }, 'too small');
// edges: the thresholds themselves are fine (dark < 60, blurred < 80, small < 900)
assert.equal(judgeQuality({ ...good, meanLuma: 60 }).ok, true);
assert.equal(judgeQuality({ ...good, lapVariance: 80 }).ok, true);
assert.equal(judgeQuality({ ...good, width: 900, height: 1200 }).ok, true);
// a dark photo is also low-contrast: dark is named first (the fix is the light, not holding still)
assert.equal(judgeQuality({ meanLuma: 30, lapVariance: 10, width: 1350, height: 1800 }).problem, 'dark');

console.log('check-scan-quality: ALL PASS');
