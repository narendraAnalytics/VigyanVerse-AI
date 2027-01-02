// The tutor writes plain text, so the app marks the important words itself, by code: the words of the student's own
// question where they appear in the answer. Markdown bold is then drawn in the third ink colour.
const SMALL = new Set(['what', 'when', 'where', 'which', 'does', 'this', 'that', 'with', 'from', 'have', 'they', 'there', 'about', 'explain', 'please', 'tell', 'give', 'between', 'define', 'mean', 'into', 'your', 'will', 'would', 'should', 'could', 'happen', 'happens', 'difference', 'example', 'write', 'answer']);

export function markImportant(answer: string, question: string): string {
  // Leave alone an answer that already has its own bold, code or formulas.
  if (/\*\*|`|\$/.test(answer)) return answer;
  const words = [...new Set(question.toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !SMALL.has(w));
  if (!words.length) return answer;
  const pattern = new RegExp(`\\b(${words.map((w) => w.replace(/s$/, '')).join('|')})(s|es)?\\b`, 'gi');
  return answer.replace(pattern, '**$&**');
}

const ELEMENTS = '(?:He|Li|Be|Ne|Na|Mg|Al|Si|Cl|Ar|Ca|Mn|Fe|Ni|Cu|Zn|Br|Ag|Sn|Ba|Au|Hg|Pb|Cr|H|B|C|N|O|F|P|S|K|I)';
const GROUP = `(?:${ELEMENTS}\\d*|\\((?:${ELEMENTS}\\d*)+\\)\\d*)`;
const FORMULA = new RegExp(`(?<![A-Za-z])(\\d*)(${GROUP}+)(?![A-Za-z\\d])`, 'g');

/** "4H2O" is shown as 4H₂O: the numbers inside a formula go small, the number in front stays. "R1" is left alone. */
export const formulas = (text: string) =>
  text.replace(FORMULA, (_, front: string, formula: string) => front + formula.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]));

/** Markdown joins single lines, so maths working keeps its lines here, and "*" is written as the times sign. */
export const written = (text: string) => formulas(text).replace(/ \* /g, ' × ').replace(/(?<!\n)\n(?!\n|\s*(?:\d+\.|-) )/g, '\n\n');
