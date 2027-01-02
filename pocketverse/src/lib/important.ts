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
