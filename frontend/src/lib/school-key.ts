// Answer key for another school's paper (owner 2026-12-21): the shapes the school-key Edge Function sends, how questions
// are laid out on the book's pages, and the A4 printout. No state and no calls here (school-key-store.ts has those).
import { chemText } from './chem-text';
import { dotCaption, dotDiagramSvg, ionicOf } from './dot-diagram';
import { equationPieces } from './equation';

export interface KeyQuestion {
  id: string; type: 'mcq' | 'written'; marks: number; passage: string; text: string;
  options: { letter: string; text: string }[]; hasOr: boolean; figure: boolean;
}
export interface KeyPaper {
  school: string; faculty: string; test: string; className: string; subject: string; chapter: string; maxMarks: number; questions: KeyQuestion[];
}
export type KeyHeading = Omit<KeyPaper, 'questions'>;
export interface Bohr { symbol: string; p: number; n: number | null; shells: number[] }
export interface KeyItem {
  id: string; type: 'mcq' | 'written'; marks: number; passage: string; question: string;
  options: { letter: string; text: string }[];
  option: string; why: string; cite: string | null;
  points: { text: string; marks: number; cite: string | null }[];
  diagram: string; bohr: Bohr | null;
  /** the reader's words for the printed picture (older keys: missing) */
  picture?: string;
  status: 'ok' | 'check'; notes: string[];
  /** the teacher looked at it: "Looks right", or changed it */
  teacher?: 'seen' | 'edited';
}

/** The question without the reader's [ words for the picture ]: used when the picture itself is shown. */
export const withoutPicture = (t: string) => t.replace(/\s*\[[^[\]]{12,}\]/g, '').trim();

type KeyPoint = KeyItem['points'][number];
export interface KeyLine extends KeyPoint { sub: string | null }
export interface KeyPart { part: string | null; lines: KeyLine[] }
const PART = /^\s*\(([a-h])\)\s*[:.\-–]?\s*/i;
const OWN_SUB = /^\s*\((?:i|ii|iii|iv|v|vi|vii|viii)\)/i;
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
/**
 * Points shown under their part (owner 2026-12-22: "(a), (a), (b), (b)" read badly). Code only, marks untouched: a line
 * that starts "(a)" opens part (a), lines without a letter carry on in the part above, and a part with more than one
 * line numbers them (i), (ii), (iii) unless they carry their own. No letters at all = one group, shown as before.
 */
export function keyParts(points: KeyPoint[]): KeyPart[] {
  const parts: KeyPart[] = [];
  for (const p of points) {
    const m = PART.exec(p.text);
    const letter = m ? m[1].toLowerCase() : null;
    const last = parts.at(-1);
    const line = { ...p, text: m ? p.text.slice(m[0].length) : p.text, sub: null };
    if (last && (letter === null || letter === last.part)) last.lines.push(line);
    else parts.push({ part: letter, lines: [line] });
  }
  for (const g of parts) {
    if (g.part && g.lines.length > 1 && !g.lines.some((l) => OWN_SUB.test(l.text))) g.lines.forEach((l, i) => { l.sub = ROMAN[i] ?? String(i + 1); });
  }
  return parts;
}

export const SITE = 'vigyanverseai.live';
/** "21 Dec 2026, 8:45 pm" */
export const dayTime = () => new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const waiting = (i: KeyItem) => i.status === 'check' && !i.teacher;
export const showMarks = (m: number) => (m === 0.5 ? '½' : Number.isInteger(m) ? String(m) : m % 1 === 0.5 ? `${Math.floor(m)}½` : String(+m.toFixed(2)));
export const marksWord = (m: number) => `${showMarks(m)} mark${m > 1 ? 's' : ''}`;
/** "Class IX" from "IX" / "Class IX"; "" stays "". */
export const classLabel = (c: string) => (c ? `Class ${c.replace(/^class\s*/i, '')}` : '');

/** Questions per opening of the book: about four short ones; the parts of a case stay together with their passage. */
export function keyPages(items: KeyItem[]): number[][] {
  const pages: number[][] = [];
  let size = 0;
  for (let i = 0; i < items.length;) {
    let end = i + 1;
    while (items[i].passage && end < items.length && items[end].passage === items[i].passage) end++;
    const unit = items.slice(i, end);
    const weight = unit.reduce((s, q) => s + (q.type === 'mcq' ? 1.25 : 1 + 0.6 * q.points.length), 0);
    const indexes = unit.map((_, k) => i + k);
    if (pages.length && size + weight <= 5) {
      pages[pages.length - 1].push(...indexes);
      size += weight;
    } else {
      pages.push(indexes);
      size = weight;
    }
    i = end;
  }
  return pages;
}

/** Electron dots of a Bohr diagram, drawn from the shell counts (the server works those out from the atomic number). */
export function bohrDots(shells: number[]): { r: number; dots: [number, number][] }[] {
  return shells.map((count, i) => {
    const r = 34 + i * 20;
    return { r, dots: Array.from({ length: count }, (_, k): [number, number] => {
      const a = (2 * Math.PI * k) / count - Math.PI / 2;
      return [+(100 + r * Math.cos(a)).toFixed(1), +(100 + r * Math.sin(a)).toFixed(1)];
    }) };
  });
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

function bohrSvg(b: Bohr): string {
  const rings = bohrDots(b.shells).map(({ r, dots }) => `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#8a96ad"/>`
    + dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#1f5f5b"/>`).join('')).join('');
  const core = b.n == null ? `<text x="100" y="104" text-anchor="middle" font-size="11">${b.p} p</text>`
    : `<text x="100" y="97" text-anchor="middle" font-size="10">${b.p} p</text><text x="100" y="109" text-anchor="middle" font-size="10">${b.n} n</text>`;
  return `<figure><svg viewBox="0 0 200 200" width="150" height="150">${rings}<circle cx="100" cy="100" r="22" fill="#fdeccd" stroke="#92500a"/>${core}</svg><figcaption>${esc(b.symbol)} (${b.shells.join(', ')})</figcaption></figure>`;
}

/**
 * The printout: a clean A4 page in a new tab, the print window opens by itself ("Save as PDF"). Heading = our name and
 * website, then the school, chapter and faculty. "DRAFT" until the teacher approves. `fmt` writes formulas (CO₂).
 */
export function printKey(head: KeyHeading, items: KeyItem[], approved: string | null, fmt: (t: string) => string, pictures: Record<string, string> = {}) {
  const t = (s: string) => (fmt !== chemText ? esc(fmt(s)) : equationPieces(s).map((p) => (typeof p === 'string' ? esc(fmt(p))
    : `<span class="eq">${esc(fmt(p.left))}<span class="arrow"><small>${p.over}</small></span>${esc(fmt(p.right))}</span>`)).join(''));
  const total = items.reduce((s, i) => s + i.marks, 0);
  const lines = [head.test, head.subject, classLabel(head.className), `${showMarks(head.maxMarks || total)} marks`].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ');
  const cite = (c: string | null) => (c ? ` <span class="ncert">${esc(c)}</span>` : '');
  let passage = '';
  const body = items.map((q) => {
    const src = pictures[q.id];
    const words = (s: string) => t(src ? withoutPicture(s) : s);
    const picture = src ? `<figure class="pic"><img src="${src}" alt=""></figure>` : '';
    const first = q.passage && q.passage !== passage;
    const intro = first ? `<div class="passage">${words(q.passage)}${picture}</div>` : '';
    passage = q.passage;
    const options = q.options.length ? `<p class="options">${q.options.map((o) => `<span>(${esc(o.letter)}) ${t(o.text)}</span>`).join('')}</p>` : '';
    const right = q.options.find((o) => o.letter.toLowerCase().includes(q.option))?.text ?? '';
    const answer = q.type === 'mcq'
      ? `<p class="right"><b>(${esc(q.option || '?')})</b> ${t(right)}${cite(q.cite)}</p>${q.why ? `<p class="why"><b>Why:</b> ${t(q.why)}</p>` : ''}`
      : `<ol>${keyParts(q.points).map((g) => {
        const row = (l: KeyLine, label: string) => `<li><span>${label}${t(l.text)}${cite(l.cite)}</span><em>${showMarks(l.marks)}</em></li>`;
        if (g.part && g.lines.length > 1) return `<li class="part"><b class="pno">(${esc(g.part)})</b><ol>${g.lines.map((l) => row(l, l.sub ? `<b class="sub">(${l.sub})</b>` : '')).join('')}</ol></li>`;
        return g.lines.map((l, i) => row(l, g.part && i === 0 ? `<b class="pno">(${esc(g.part)})</b>` : '')).join('');
      }).join('')}</ol>`;
    const ionic = ionicOf(q);
    const drawing = q.bohr ? bohrSvg(q.bohr) : ionic.length ? ionic.map((c) => `<figure class="dots">${dotDiagramSvg(c)}<figcaption>${esc(dotCaption(c))}</figcaption></figure>`).join('') : q.diagram ? `<p class="why"><b>Diagram:</b> ${t(q.diagram)}</p>` : '';
    const flag = !approved && waiting(q) ? `<p class="flag">Please check: ${t(q.notes[0] ?? '')}</p>` : '';
    return `${intro}<section><p class="question"><b class="no">Q${esc(q.id)}</b><span>${words(q.question)}</span><em>[${showMarks(q.marks)}]</em></p>${q.passage ? '' : picture}${options}<div class="answer">${answer}${drawing}${flag}</div></section>`;
  }).join('');
  const origin = window.location.origin;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Answer key${head.school ? ` - ${esc(head.school)}` : ''} - VigyanVerse AI</title>
<style>
  @page { size: A4; margin: 13mm 13mm 15mm; @bottom-left { content: "VigyanVerse AI  ·  ${SITE}"; font: 9pt Georgia, serif; color: #6b5434; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9pt Georgia, serif; color: #6b5434; } }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font: 11pt/1.45 Georgia, 'Times New Roman', serif; color: #221e17; margin: 0 auto; max-width: 186mm; background: #fff; }
  p { margin: 0; } em { font-style: normal; font-weight: bold; }
  .brand { display: flex; align-items: center; gap: 10px; padding: 8px 14px; background: #1f5f5b; color: #fffaf0; border-radius: 8px 8px 0 0; }
  .brand img { width: 34px; height: 34px; border-radius: 50%; background: #fff; } .brand b { font-size: 15pt; letter-spacing: .02em; }
  .brand a { margin-left: auto; color: #ffe3a0; font-weight: bold; text-decoration: none; }
  .head { text-align: center; padding: 12px 14px; border: 1.5px solid #1f5f5b; border-top: 0; border-radius: 0 0 8px 8px; margin-bottom: 14px; background: #fffaf0; }
  .head h1 { font-size: 18pt; margin: 0; color: #123c39; } .head h2 { font-size: 12.5pt; margin: 3px 0; letter-spacing: .16em; color: #9c4a12; }
  .facts { display: flex; justify-content: space-between; gap: 16px; text-align: left; margin-top: 8px; padding-top: 7px; border-top: 1px dashed #b89c6e; }
  .stamp { display: inline-block; margin-top: 8px; padding: 2px 12px; border: 2px solid; border-radius: 6px; font: bold 9.5pt Arial, sans-serif; letter-spacing: .06em; }
  .stamp.draft { color: #b45309; } .stamp.done { color: #1f7a4d; }
  section { break-inside: avoid; margin: 0 0 11px; } .passage { break-inside: avoid; margin: 12px 0 8px; padding: 8px 12px; background: #eef3fb; border-radius: 6px; color: #1f3c88; font-size: 10.5pt; white-space: pre-line; }
  .question { display: flex; gap: 8px; color: #1f3c88; font-weight: bold; } .question span { flex: 1; white-space: pre-line; } .no { min-width: 30px; color: #c4651f; }
  .options { display: grid; grid-template-columns: 1fr 1fr; gap: 1px 14px; margin: 3px 0 0 38px; color: #3f5487; font-size: 10.5pt; }
  .answer { margin: 5px 0 0 38px; padding: 6px 11px; border-left: 4px solid #1f7a4d; border-radius: 0 6px 6px 0; background: #e9f6ee; color: #14532f; }
  .right { font-size: 11.5pt; } .why { margin-top: 2px; color: #7a4a12; font-size: 10.5pt; }
  ol { list-style: none; margin: 0; padding: 0; } li { display: flex; gap: 12px; padding: 2px 0; } li + li { border-top: 1px dotted #a9cdb7; } li span { flex: 1; } li em { color: #9c4a12; }
  li.part { display: block; } li.part > ol { margin-left: 22px; } .pno { display: inline-block; min-width: 24px; color: #1f5f5b; } .sub { display: inline-block; min-width: 30px; color: #4b6b5a; font-weight: 600; }
  .ncert { display: inline-block; padding: 0 7px; border-radius: 9px; background: #fbe6a2; color: #6b4a12 !important; font: bold 8.5pt Arial, sans-serif; white-space: nowrap; }
  .flag { margin-top: 5px; padding: 3px 8px; background: #fff1d6; color: #8a4b06; font-size: 10pt; }
  figure { margin: 6px 0 0; text-align: center; color: #221e17; } figcaption { font-size: 10pt; }
  li span.eq, .eq { display: inline-block; flex: none; white-space: nowrap; font-size: 1.06em; } .arrow { display: inline-block; position: relative; min-width: 40px; margin: 0 7px; padding: 0 7px 0 3px; text-align: center; vertical-align: .28em; line-height: 1; border-bottom: 1.3px solid; }
  .arrow small { display: block; min-height: 3px; padding-bottom: 2px; font-size: 8pt; font-style: italic; } .arrow::after { content: ""; position: absolute; right: 0; bottom: -3.7px; width: 5px; height: 5px; border: solid; border-width: 1.3px 1.3px 0 0; transform: rotate(45deg); }
  .pic img { max-width: 78mm; max-height: 62mm; } .dots svg { width: 108mm; max-width: 100%; }
  .foot { margin-top: 14px; padding-top: 6px; border-top: 1px solid #b89c6e; font-size: 9.5pt; color: #6b5434; text-align: center; }
  @media screen { body { padding: 20px; } }
</style></head><body>
<div class="brand"><img src="${origin}/logo.png" alt=""><b>VigyanVerse AI</b><a href="https://${SITE}">${SITE}</a></div>
<div class="head">${head.school ? `<h1>${esc(head.school)}</h1>` : ''}<h2>ANSWER KEY</h2><p>${lines}</p>
<div class="facts"><p><b>Chapter:</b> ${esc(head.chapter || '-')}</p><p><b>Faculty:</b> ${esc(head.faculty || '-')}</p></div>
<span class="stamp ${approved ? 'done' : 'draft'}">${approved ? `APPROVED BY THE TEACHER · ${esc(approved)}` : 'DRAFT: NOT YET APPROVED BY A TEACHER'}</span></div>
${body}
<p class="foot">Prepared with AI on VigyanVerse AI${approved ? ' and checked by the teacher' : ''}. Printed ${dayTime()}. https://${SITE}</p>
<script>window.onload = () => setTimeout(() => window.print(), 400);</script>
</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  if (!window.open(url, '_blank')) {
    // Pop-ups blocked: download the page instead (it opens in any browser and prints from there).
    const a = document.createElement('a');
    a.href = url;
    a.download = 'answer-key.html';
    a.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
