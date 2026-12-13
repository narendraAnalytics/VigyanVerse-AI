// "Check My Handwritten Answer" model test (checkhand.txt section 4). Owner 2026-12-12: Muse Ember 1.1 = primary candidate,
// Claude Haiku 5.5 = challenger (Gemma 4 control comes later, not in this test).
// One vision call per model: the model READS (transcript), JUDGES (marking points, first wrong step) and EXPLAINS
// (detailed, kind feedback in Class 10 English). CODE checks quotes, recomputes arithmetic, checks equation balance
// (src/verify/chemistry.ts) and counts the marks. Crossed-out lines never earn marks.
// Usage (run ONE copy):
//   npx tsx scripts/eval-handwritten.ts <AICredits key file> <out dir> [--models m@effort,m@effort] [--cases id,id]
//   effort = none | minimal | low | medium | high (reasoning_effort) | off (reasoning.enabled false) | budget512
//   (reasoning.max_tokens 512) | omit (send nothing). Default: ember@low, haiku@low.
//   2026-12-12: Ember on AICredits ignored reasoning_effort 'none' (3.8k reasoning tokens, same as 'low').
// Never send names / emails / ids: only the photo + the question + the scheme.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { evaluate } from 'mathjs';
import { checkBalanced, parseEquation } from '../src/verify/chemistry.ts';

const args = process.argv.slice(2);
const [keyFile, outDir] = args;
if (!keyFile || !outDir) throw new Error('usage: eval-handwritten.ts <key file> <out dir> [--models m@effort,...] [--cases id,...]');
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const KEY = readFileSync(keyFile, 'utf8').trim();
const MAX_TOKENS = Number(flag('--max-tokens') ?? 6000);
const BASE = (process.env.AICREDITS_BASE_URL ?? 'https://aicredits.in/v1').replace(/\/+$/, '');
const MODELS = (flag('--models') ?? 'meta/muse-ember@low,anthropic/claude-haiku-5.5@low').split(',').map((s) => {
  const [model, effort = 'low'] = s.split('@');
  return { model, effort };
});

/** `label`: this point is earned by a diagram label with this name (code checks the model's label list for it). */
/** `drawing`: earned by the drawing itself (model says found + diagram.present; no quote to check). */
interface Point { id: string; marks: number; text: string; label?: string; drawing?: boolean }
interface Case { id: string; photo: string; subject: string; question: string; totalMarks: number; scheme: Point[] }

const ROOT = 'D:/2025/vigyanverseai';
const ALL_CASES: Case[] = [
  {
    id: 'physics-bulb-power',
    photo: `${ROOT}/Notebook Bulb.png`,
    subject: 'Physics (Electricity)',
    question: 'A small electric bulb is connected to a 220 V supply and draws a current of 0.5 A. Calculate the power of the bulb. (3 marks)',
    totalMarks: 3,
    scheme: [
      { id: 'p1', marks: 1, text: 'Writes the correct formula P = V x I (or P = VI).' },
      { id: 'p2', marks: 1, text: 'Substitutes the given values correctly: P = 220 x 0.5.' },
      { id: 'p3', marks: 1, text: 'Correct final answer with unit: P = 110 W.' },
    ],
  },
  {
    id: 'chemistry-iron-steam-balance',
    photo: `${ROOT}/Handwritten Chemical Equation Balance.png`,
    subject: 'Chemistry (Chemical Reactions and Equations)',
    question: 'Balance the following chemical equation: Fe + H2O -> Fe3O4 + H2 (3 marks)',
    totalMarks: 3,
    scheme: [
      { id: 'p1', marks: 1, text: 'Iron atoms balanced: coefficient 3 in front of Fe (3Fe), formulas unchanged.' },
      { id: 'p2', marks: 1, text: 'Oxygen and hydrogen balanced: 4H2O on the left and 4H2 on the right.' },
      { id: 'p3', marks: 1, text: 'The complete balanced equation written in final form: 3Fe + 4H2O -> Fe3O4 + 4H2.' },
    ],
  },
  {
    id: 'biology-heart-diagram',
    photo: `${ROOT}/Human Heart Diagram Notes.png`,
    subject: 'Biology (Life Processes)',
    question: 'Draw a neat labelled diagram of the human heart. (5 marks)',
    totalMarks: 5,
    scheme: [
      { id: 'p1', marks: 1, drawing: true, text: 'A recognisable sectional drawing of the heart with four chambers and the main blood vessels.' },
      ...['Right atrium', 'Left atrium', 'Right ventricle', 'Left ventricle', 'Aorta', 'Pulmonary artery', 'Pulmonary vein', 'Vena cava']
        .map((label, i) => ({ id: `p${i + 2}`, marks: 0.5, label, text: `Label "${label}" written and pointing to the correct part.` })),
    ],
  },
];
const caseIds = flag('--cases')?.split(',');
// --photo <file> --tag <name>: same question + scheme on another photo (rotated / blurred copy); results saved as <case>-<tag>.
const PHOTO = flag('--photo');
const TAG = flag('--tag');
const CASES = (caseIds ? ALL_CASES.filter((c) => caseIds.includes(c.id)) : ALL_CASES)
  .map((c) => (PHOTO ? { ...c, id: `${c.id}-${TAG ?? 'alt'}`, photo: PHOTO } : c));

const SYSTEM = `You are a kind, careful CBSE Class 10 Science examiner (Physics, Chemistry and Biology) checking ONE photographed handwritten answer.
Work in this order: first LOOK at the photo, then READ, then JUDGE, then EXPLAIN.

LOOK (the photo, before reading anything):
- Students photograph notebooks on phones: the page may be rotated 90 or 180 degrees, upside down, sideways, tilted, at an angle,
  curved near the binding, blurred, dim, with shadows or glare, in faint pencil, on lined or squared paper, or with the facing page showing.
  Turn the page in your mind to its upright reading direction FIRST and read it that way. Report what you saw in "photo".
- Read only the answer to the given question. Ignore other questions, printed text, the facing page, doodles and anything that is not this answer;
  set "otherWorkOnPage": true if such things are there.
- If any part of the page is cut off at an edge, set "cutOff": true and copy only what is visible (never complete a cut word or number).
- If a person or face is visible, set "face": true and do not describe the person.
- If you cannot read most of the answer, or cannot read the parts that carry marks (numbers, formulas, equations, labels, key words),
  do NOT guess: reply {"readable":false,"reason":"...","retakeTip":"one short tip, e.g. hold the phone straight above the page in good light"}.

READ (the transcript):
- Copy every written line exactly as the student wrote it, in reading order, one entry per line, including the copied question.
  If the student wrote in two columns or boxes, finish one block before the next. Text added with an insertion mark (^) or an arrow goes where it points.
- Set "isQuestion": true on lines that copy the question or its marks; false on the student's own answer lines.
- Copy mistakes exactly as written: spelling, wrong numbers, wrong units, wrong formulas. NEVER correct, complete or improve the student's text.
- Messy handwriting: read letter by letter using the words around it, but if a mark-carrying word, number, unit, symbol or subscript could be
  read two ways, write your best reading and set "unsure": true. Never invent lines, words or labels that are not on the page.
- Overwriting (one digit written over another) or a smudge: copy the final visible version and set "unsure": true.
- A line or word crossed out by the student: still copy it, set "struck": true. Crossed-out work earns no marks.
- Write plainly: "·" decimal point as ".", multiplication sign as "x", division as "/", powers as ^ (10^-3, x^2), square root as sqrt( ),
  arrows as "->" (reversible "<=>"), chemical subscripts as plain digits (H2O, Fe3O4), charges with ^ (Na^+, SO4^2-), state symbols in
  brackets as written ((s), (aq), (g)), Greek letters by name (rho, Omega, lambda, delta), degree as "deg". Keep the student's units as written.
- A small table: one line per row, cells separated by " | ".
- Diagrams (Biology organs and cells, Physics ray diagrams and circuits, Chemistry apparatus) are NOT lines: put them in "diagram".
  For each label copy its text exactly as written (spelling mistakes too), say what part its arrow or line really touches in the drawing,
  and whether that is the correct place for that label. For a ray diagram also check the rays (direction arrows, through F / C / optical
  centre, the image position, size and nature); for a circuit, the symbols and how the parts are joined (series / parallel, ammeter in series,
  voltmeter in parallel). Put each drawing problem in "drawingIssues". Never add a label or ray that is not drawn.

JUDGE (against the marking scheme you are given):
- For each marking point say if the student's page shows it: found true/false, the line number, and a short exact quote from that line.
  For a point earned by a diagram label, give "labelId" (e.g. "L3") instead of "line", and quote the label text.
- A label point is found only if that label is written AND points to the correct part. A missing label is a "missing" point, never guessed.
- A point is found only if it is really written on a line that is NOT crossed out. A wrong number, coefficient, formula, unit or key word does
  NOT earn the point. The same idea in the student's own words DOES earn a theory point (meaning matters, not exact textbook wording),
  unless the scheme says the exact key word is needed.
- If the scheme point depends on a word you marked "unsure", still judge it on your best reading, but set "unsure": true on that point.
- Check every calculation (numbers AND units), every chemical equation (count atoms on both sides, correct formulas) and every scientific
  statement yourself. Find the FIRST wrong step in the work that is not crossed out, or null if there is none.
- An answer that stops early is "incomplete": judge what is there, list the rest as missing.
- Do NOT give marks or a total. The marks are counted by code from your points.

EXPLAIN (feedback for the student; this is the most important part):
- Do not just say right or wrong. Explain like a good teacher sitting next to the student, in simple Class 10 English, short sentences, kind tone.
- "overall": 2-3 sentences: what the answer does well, and what cost marks (or, if nothing did, what makes it a full-marks answer).
- "steps": one entry per answer line (skip question lines): verdict "good" | "mistake" | "missing" | "crossed_out", and a comment that says WHY.
  For a diagram: one entry for the drawing itself (line 0), one per label (use "labelId" instead of "line"), and one "missing" entry
  (line null) for each label the scheme needs that is not on the page. Extra writing the question did not ask for: say kindly it earns no marks.
  For a crossed-out line, say what was wrong in it and that crossing it out neatly was the right thing to do.
- "mistakeExplained": if there is a mistake, explain how it probably happened and how the student could notice it. Empty string if none.
- "correctWorking": the full correct answer, one line per item, in the layout the student used. Numerical: Given, Formula, substitution,
  answer with unit. Equation: the balanced equation and the atom count of each element on both sides. Theory: the key points in short lines.
  Diagram: each correct label and what it points to (and the correct rays / connections).
- "checkYourself": one quick self-check trick for this kind of question.
- "conceptNote": 1-2 sentences on the science idea behind the question.
- "photoNote": one sentence about the photo if it made reading hard (rotated, blur, light, angle, cut off, messy writing) and a tip for the next
  photo, else "". If handwriting was hard to read, kindly suggest writing a little more clearly, never mock it.
- "unclearWords": the words or numbers you were unsure of, so the student can check them; [] if none.

Reply with ONLY one JSON object, no markdown, in exactly this shape:
{"readable":true,
 "photo":{"rotation":0,"blur":"none|slight|heavy","light":"good|dim|shadow|glare","angle":"straight|tilted|steep","handwriting":"neat|average|messy","cutOff":false,"face":false,"otherWorkOnPage":false},
 "lines":[{"n":1,"text":"...","isQuestion":false,"struck":false,"unsure":false}],
 "diagram":{"present":false,"drawing":"one sentence: what is drawn and how clear it is","labels":[{"id":"L1","text":"...","pointsTo":"...","correctPlace":true,"unsure":false}],"drawingIssues":["..."]},
 "points":[{"pointId":"p1","found":true,"line":3,"quote":"...","unsure":false}],
 "firstWrongStep":{"line":5,"wrote":"...","shouldBe":"...","why":"..."} or null,
 "mistakeType":"concept|calculation|balancing|keyword|unit|diagram|incomplete|none",
 "feedback":{"overall":"...","steps":[{"line":3,"verdict":"good","comment":"..."}],"mistakeExplained":"...","correctWorking":["..."],"checkYourself":"...","conceptNote":"...","photoNote":"...","unclearWords":[]}}
"rotation" = degrees the photo had to be turned clockwise to be upright (0, 90, 180 or 270).
If the photo cannot be read, reply {"readable":false,"reason":"...","retakeTip":"..."}.`;

function userText(c: Case): string {
  return [
    `Subject: ${c.subject}`,
    `Question: ${c.question}`,
    `Total marks: ${c.totalMarks}`,
    'Marking scheme:',
    ...c.scheme.map((p) => `- ${p.id} (${p.marks} mark): ${p.text}`),
    '',
    'The photo of the student\'s handwritten answer is attached. Read it, judge it, explain it. JSON only.',
  ].join('\n');
}

function dataUrl(path: string): string {
  const ext = extname(path).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
}

/** Pull the first {...} JSON object out of a reply (models sometimes wrap it in ``` fences). */
function parseJson(text: string): any {
  const s = text.indexOf('{');
  const e = text.lastIndexOf('}');
  if (s < 0 || e <= s) throw new Error('no JSON object');
  return JSON.parse(text.slice(s, e + 1));
}

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const norm = (t: string) => t.toLowerCase().replace(/·/g, '.').replace(/[×✕]/g, 'x').replace(/[₀-₉]/g, (d) => String(SUB.indexOf(d)))
  .replace(/→|⟶|—>|-->/g, '->').replace(/\s+/g, ' ').trim();

interface Line { n: number; text: string; isQuestion?: boolean; struck?: boolean; unsure?: boolean }

/** CODE check of arithmetic: a line "P = a x b" followed by a line "P = n" -> recompute. */
function checkArithmetic(lines: Line[]) {
  const out: { line: number; expr: string; computed: number; written: number; ok: boolean }[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const m = norm(lines[i].text).match(/=\s*([\d.]+\s*[x*/+-]\s*[\d.]+(?:\s*[x*/+-]\s*[\d.]+)*)\s*$/);
    if (!m) continue;
    const next = norm(lines[i + 1].text).match(/=\s*([\d.]+)\s*[a-z]*\s*$/);
    if (!next) continue;
    const computed = Number(evaluate(m[1].replace(/x/g, '*')));
    const written = Number(next[1]);
    out.push({ line: lines[i + 1].n, expr: m[1], computed, written, ok: Math.abs(computed - written) < 1e-6 * Math.max(1, Math.abs(computed)) });
  }
  return out;
}

/** CODE check of equations: every answer line with "->" is atom-counted; formulas must match the question's. */
function checkEquations(lines: Line[], question: string) {
  const qEq = question.match(/[A-Za-z0-9 +]+->[A-Za-z0-9 +]+/)?.[0];
  const qFormulas = qEq ? new Set([...parseEquation(qEq).reactants, ...parseEquation(qEq).products].map((s) => s.formula)) : null;
  const out: { line: number; equation: string; balanced: boolean; imbalance: Record<string, number>; formulasOk: boolean | null; ok: boolean }[] = [];
  for (const l of lines) {
    if (l.isQuestion || l.struck) continue;
    // keep the original letter case (Fe, H2O) but normalise arrows / subscripts
    const t = l.text.replace(/[₀-₉]/g, (d) => String(SUB.indexOf(d))).replace(/→|⟶|—>|-->/g, '->');
    if (!t.includes('->')) continue;
    try {
      const eq = t.replace(/^[^A-Za-z0-9]*/, '').trim();
      const res = checkBalanced(eq);
      const p = parseEquation(eq);
      const formulasOk = qFormulas ? [...p.reactants, ...p.products].every((s) => qFormulas.has(s.formula)) : null;
      out.push({ line: l.n, equation: eq, ...res, formulasOk, ok: res.balanced && formulasOk !== false });
    } catch { /* not an equation we can parse: leave it to the model */ }
  }
  return out;
}

/** Label name match that forgives plurals and 1-2 letter spelling slips ("Pulmonary veins", "Aorte"). */
const labelKey = (t: string) => t.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w.replace(/s$/, '')).join(' ');
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const labelMatches = (written: string, wanted: string) => {
  const a = labelKey(written); const b = labelKey(wanted);
  return a === b || editDistance(a, b) <= Math.max(1, Math.floor(b.length / 8));
};

function score(c: Case, j: any) {
  const lines: Line[] = Array.isArray(j.lines) ? j.lines : [];
  const labels: { id: string; text: string; pointsTo?: string; correctPlace?: boolean; unsure?: boolean }[] = j.diagram?.labels ?? [];
  const byN = new Map(lines.map((l) => [l.n, l]));
  const byLabel = new Map(labels.map((l) => [l.id, l]));
  const pts = c.scheme.map((p) => {
    const got = (j.points ?? []).find((x: any) => x.pointId === p.id);
    if (p.drawing) {
      const present = j.diagram?.present === true;
      return { id: p.id, modelFound: !!got?.found, diagramPresent: present, awarded: got?.found && present ? p.marks : 0 };
    }
    if (p.label) {
      // CODE: the label must really be in the model's own label list (fuzzy name match), quoted, and placed correctly.
      const codePresent = labels.some((l) => labelMatches(String(l.text), p.label!));
      const lab = byLabel.get(got?.labelId);
      const quoteOk = !!got?.found && !!lab && labelMatches(String(lab.text), p.label) && norm(String(lab.text)).includes(norm(String(got.quote ?? '')));
      const placeOk = lab?.correctPlace !== false;
      return { id: p.id, label: p.label, codePresent, modelFound: !!got?.found, quoteOk, placeOk, pointsTo: lab?.pointsTo,
        awarded: got?.found && codePresent && quoteOk && placeOk ? p.marks : 0 };
    }
    const line = byN.get(got?.line);
    const quoteOk = !!got?.found && !!got.quote && !!line && norm(String(line.text)).includes(norm(String(got.quote)));
    const notStruck = !line?.struck;
    return { id: p.id, modelFound: !!got?.found, quoteOk, notStruck, awarded: got?.found && quoteOk && notStruck ? p.marks : 0 };
  });
  const answerLines = lines.filter((l) => !l.isQuestion && !l.struck);
  const arithmetic = checkArithmetic(answerLines);
  const equations = checkEquations(lines, c.question);
  const wrong = [...arithmetic.filter((a) => !a.ok).map((a) => a.line), ...equations.filter((e) => !e.ok).map((e) => e.line)].sort((a, b) => a - b);
  const codeFirstWrong = wrong[0] ?? null;
  const modelFirstWrong = j.firstWrongStep?.line ?? null;
  return {
    marks: Math.min(c.totalMarks, pts.reduce((s, p) => s + p.awarded, 0)), outOf: c.totalMarks,
    points: pts, arithmetic, equations,
    labelsWritten: labels.map((l) => `${l.id} ${l.text}${l.correctPlace === false ? ' (WRONG PLACE)' : ''}${l.unsure ? ' (unsure)' : ''}`),
    labelsMissing: pts.filter((p: any) => p.label && !p.codePresent).map((p: any) => p.label),
    struckLines: lines.filter((l) => l.struck).map((l) => l.n),
    unsureLines: lines.filter((l) => l.unsure).map((l) => l.n),
    codeConfirmedFirstWrongLine: codeFirstWrong, modelFirstWrongLine: modelFirstWrong,
    agree: codeFirstWrong === modelFirstWrong,
  };
}

async function run(model: string, effort: string, c: Case) {
  const started = Date.now();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      temperature: 0,
      // Haiku 5.5 always thinks on AICredits: leave headroom so the JSON is not cut off. 2026-12-12: Ember spent all
      // 6,000 on reasoning for the heart diagram (finish "length", no answer, still billed).
      max_tokens: MAX_TOKENS,
      ...(effort === 'omit' ? {}
        : effort === 'off' ? { reasoning: { enabled: false } } // OpenRouter-style switch
        : /^budget\d+$/.test(effort) ? { reasoning: { max_tokens: Number(effort.slice(6)) } } // OpenRouter-style token cap
        : { reasoning_effort: effort }),
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: [
          { type: 'text', text: userText(c) },
          { type: 'image_url', image_url: { url: dataUrl(c.photo) } },
        ] },
      ],
    }),
  });
  const seconds = (Date.now() - started) / 1000;
  const raw = await res.text();
  if (!res.ok) return { model, effort, case: c.id, ok: false, status: res.status, seconds, error: raw.slice(0, 400) };
  const body = JSON.parse(raw);
  const content: string = body.choices?.[0]?.message?.content ?? '';
  const usage = body.usage ?? {};
  const base = {
    model, effort, servedModel: body.model, case: c.id, seconds,
    finish: body.choices?.[0]?.finish_reason,
    inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens,
    reasoningTokens: usage.completion_tokens_details?.reasoning_tokens,
    costInr: usage.cost,
  };
  try {
    const j = parseJson(content);
    return { ...base, ok: true, result: j, code: j.readable === false ? null : score(c, j) };
  } catch (e) {
    return { ...base, ok: false, error: `bad JSON: ${(e as Error).message}`, content };
  }
}

mkdirSync(outDir, { recursive: true });
const fileFor = (c: Case, model: string, effort: string) => join(outDir, `${c.id}__${model.replace(/[^a-z0-9.-]+/gi, '_')}@${effort}.json`);

if (args.includes('--rescore')) {
  // No model calls: re-run the CODE checks on saved replies (after a scorer fix).
  for (const c of CASES) for (const { model, effort } of MODELS) {
    const f = fileFor(c, model, effort);
    const r = JSON.parse(readFileSync(f, 'utf8'));
    if (!r.result || r.result.readable === false) continue;
    r.code = score(c, r.result);
    writeFileSync(f, JSON.stringify(r, null, 2));
    console.log(`${model}@${effort} | ${c.id} | rescored marks ${r.code.marks}/${r.code.outOf}`);
  }
  process.exit(0);
}
const all: unknown[] = [];
for (const c of CASES) {
  for (const { model, effort } of MODELS) {
    const r: any = await run(model, effort, c);
    all.push(r);
    writeFileSync(fileFor(c, model, effort), JSON.stringify(r, null, 2));
    console.log(`${model}@${effort} | ${c.id} | ok=${r.ok} ${r.status ?? ''} | ${r.seconds?.toFixed(1)} s | in ${r.inputTokens} out ${r.outputTokens} (reasoning ${r.reasoningTokens ?? '?'}) | Rs ${r.costInr?.toFixed?.(3) ?? '?'} | finish ${r.finish ?? '-'}`);
    if (r.code) console.log(`   marks ${r.code.marks}/${r.code.outOf} | first wrong line: model ${r.code.modelFirstWrongLine}, code ${r.code.codeConfirmedFirstWrongLine} | agree=${r.code.agree} | struck ${JSON.stringify(r.code.struckLines)} unsure ${JSON.stringify(r.code.unsureLines)}`);
    if (r.code?.labelsWritten?.length) console.log(`   labels: ${r.code.labelsWritten.join(' | ')}\n   missing (code): ${r.code.labelsMissing.join(', ') || 'none'}`);
    if (r.result?.photo) console.log(`   photo: ${JSON.stringify(r.result.photo)}`);
    if (r.result?.readable === false) console.log(`   UNREADABLE: ${r.result.reason} | tip: ${r.result.retakeTip}`);
    if (!r.ok) console.log(`   ERROR ${r.error}`);
  }
}
writeFileSync(join(outDir, `all-${Date.now()}.json`), JSON.stringify(all, null, 2));
