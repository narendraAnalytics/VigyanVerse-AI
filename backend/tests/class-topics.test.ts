import { describe, expect, it } from 'vitest';
import { compareSectionNo, deepestHeading, groupTopics, verifyPoints, type TopicChunk } from '../src/shared/class-topics.ts';

const chunk = (i: number, path: string | null, content: string, pages: [number, number] = [6, 7], chapter = 'ch1'): TopicChunk => ({
  chapter_id: chapter, section_path: path, page_start: pages[0], page_end: pages[1], content, chunk_index: i,
});
const DEF = 'Such a reaction in which a single product is formed from two or more reactants is known as a combination reaction.';
const LONG = DEF + ' ' + 'Calcium oxide reacts vigorously with water to produce slaked lime (calcium hydroxide) releasing a large amount of heat. '.repeat(4);

describe('deepestHeading', () => {
  it('takes the deepest numbered heading', () => {
    expect(deepestHeading('1.2 Types of Chemical Reactions > 1.2.1 Combination Reaction')).toEqual({ no: '1.2.1', title: 'Combination Reaction' });
    expect(deepestHeading('11.4 Ohm’s Law')).toEqual({ no: '11.4', title: 'Ohm’s Law' });
    expect(deepestHeading('1.2 Types > Activity 1.4')).toEqual({ no: '1.2', title: 'Types' });
    expect(deepestHeading(null)).toBeNull();
    expect(deepestHeading('Questions')).toBeNull();
  });
});

describe('compareSectionNo', () => {
  it('sorts in book order, not text order', () => {
    expect(['1.10', '1.2.1', '1.9', '1.2'].sort(compareSectionNo)).toEqual(['1.2', '1.2.1', '1.9', '1.10']);
  });
});

describe('groupTopics', () => {
  it('groups chunks by deepest heading, drops thin topics and unnumbered chunks, numbers the order', () => {
    const topics = groupTopics([
      chunk(3, '1.2 Types > 1.2.1 Combination Reaction', LONG),
      chunk(1, '1.2 Types of Chemical Reactions', 'Short intro.'),
      chunk(4, '1.2 Types > 1.2.1 Combination Reaction', 'More text on exothermic reactions.', [7, 8]),
      chunk(2, null, LONG),
    ]);
    expect(topics.map((t) => [t.section_no, t.title, t.chunks.length, t.sort])).toEqual([['1.2.1', '1.2.1 Combination Reaction', 2, 0]]);
  });
});

describe('verifyPoints', () => {
  const chunks = [chunk(1, 'x', DEF, [6, 7]), chunk(2, 'x', 'Reactions in which heat is released along with the formation of products are called exothermic chemical reactions.', [7, 8])];
  it('keeps points whose quote is in the textbook, with that chunk’s pages', () => {
    const { points, dropped } = verifyPoints([
      { point: 'Two or more reactants form a single product.', quote: 'a single product is formed from two or more reactants' },
      { point: 'Heat is released: exothermic.', quote: 'heat is released along with the formation of products' },
      { point: 'Made up fact.', quote: 'combination reactions always need sunlight to happen' },
      { point: 'Duplicate.', quote: 'A single product is formed from two or more reactants.' },
      { point: 'Too short quote.', quote: 'single product' },
    ], chunks);
    expect(points).toEqual([
      { id: 'p1', point: 'Two or more reactants form a single product.', quote: 'a single product is formed from two or more reactants', page_start: 6, page_end: 7 },
      { id: 'p2', point: 'Heat is released: exothermic.', quote: 'heat is released along with the formation of products', page_start: 7, page_end: 8 },
    ]);
    expect(dropped).toHaveLength(3);
  });
});

describe('sameIdea', () => {
  it('flags two wordings of one definition, not different ideas', async () => {
    const { sameIdea } = await import('../src/shared/class-topics.ts');
    expect(sameIdea('A combination reaction is a process where two or more reactants combine to form a single product.',
      'When two or more substances combine to form a single product, the reaction is called a combination reaction.')).toBe(true);
    expect(sameIdea('A combination reaction is where two or more reactants combine to form a single product.',
      'Calcium oxide reacts with water to form slaked lime and releases heat.')).toBe(false);
  });
});

describe('clueProblem', () => {
  it('accepts a guiding question and rejects one that gives the point away', async () => {
    const { clueProblem } = await import('../src/shared/class-topics.ts');
    const point = 'Magnesium burns in oxygen to form white magnesium oxide powder.';
    expect(clueProblem('What do you see when a magnesium ribbon burns in air?', point)).toBeNull();
    expect(clueProblem('Does magnesium burn in oxygen to form white magnesium oxide powder?', point)).toBe('gives the point away');
    expect(clueProblem('Tell me about magnesium.', point)).toBe('not a question');
  });
});

describe('lessonLineProblem', () => {
  const teach = 'We just saw how a straight wire carrying current makes a magnetic field. Now let us bend that wire into a circle. ' +
    'Near the wire, the field lines are like small circles, just as before. But at the centre of the loop, all these small circles join up. ' +
    'There, the field lines look almost like straight lines. More turns of wire give a stronger field, because the field of each turn adds up. ' +
    'And a bigger current also gives a stronger field. So a loop of wire is a neat way to make a strong magnetic field in one place.';
  it('accepts a spoken lesson and a chalk note', async () => {
    const { lessonLineProblem } = await import('../src/shared/class-topics.ts');
    expect(lessonLineProblem(teach, 'lesson')).toBeNull();
    expect(lessonLineProblem('More turns = stronger field', 'board')).toBeNull();
    expect(lessonLineProblem('2Mg + O2 → 2MgO', 'board')).toBeNull();
  });
  it('rejects page numbers, numbering, markup, bad lengths, endings and formulas in spoken text', async () => {
    const { lessonLineProblem } = await import('../src/shared/class-topics.ts');
    expect(lessonLineProblem(`${teach} Look at page 12.`, 'lesson')).toBe('page number');
    expect(lessonLineProblem(`${teach} See section 12.2 again.`, 'lesson')).toBe('numbering');
    expect(lessonLineProblem(`${teach} It is **strong**.`, 'lesson')).toBe('markup');
    expect(lessonLineProblem('Too short.', 'lesson')).toBe('length');
    expect(lessonLineProblem(teach.replace(/\.$/, ''), 'lesson')).toBe('ending');
    expect(lessonLineProblem(`${teach} So 2Mg + O2 gives 2MgO.`, 'lesson')).toBe('formula in spoken text');
    expect(lessonLineProblem('A very long chalk note that goes on and on and on and is far too long to fit', 'board')).toBe('length');
  });
  it('lets a decimal number through (physics values)', async () => {
    const { lessonLineProblem } = await import('../src/shared/class-topics.ts');
    expect(lessonLineProblem(`${teach} A current of 1.5 amperes is enough to see it.`, 'lesson')).toBeNull();
  });
  it('templates pass their own checks', async () => {
    const { lessonLineProblem, lessonTemplates } = await import('../src/shared/class-topics.ts');
    expect(lessonLineProblem(lessonTemplates.intro('Magnetic Effects of Electric Current', 8), 'intro')).toBeNull();
    expect(lessonLineProblem(lessonTemplates.recap('Magnetic Effects of Electric Current'), 'recap')).toBeNull();
  });
});
