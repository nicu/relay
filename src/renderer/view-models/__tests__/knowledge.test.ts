import { describe, expect, it } from 'vitest';
import {
  BRANDS,
  CONCEPTS,
  INDEXED,
  NOTHING,
  REFUND_CONFLICT,
  ROLLOUT,
  concept,
} from '../../containers/__tests__/productViews';
import { commandPaletteRows } from '../commandPaletteRows';
import {
  answerMarkdown,
  conceptTree,
  conflictCorrection,
  glossaryRows,
  knowledgeStatusLine,
  knowledgeSyncStep,
  looksLikeQuestion,
  markedRuns,
  nextToReview,
  releaseText,
  searchedText,
} from '../knowledge';
import { readPaletteQuery } from '../../../shared/palette';

describe('answerMarkdown', () => {
  it('writes the result, the cited lead, the evidence and what was searched', () => {
    const text = answerMarkdown(BRANDS);
    expect(text).toContain('**Which brands use 3DS?**');
    expect(text).toContain('_Answered_');
    expect(text).toContain('Visa, Mastercard and Amex. [1][2]');
    expect(text).toContain('### Code');
    expect(text).toContain(
      '- [2] “Amex cards must go through 3DS” (Shipped · PAY-7 · Acceptance criteria · Sofia Reyes',
    );
    expect(text).toContain('### Timeline');
    expect(text).toContain('- Before 2.3.2: Visa and Mastercard [3]');
    expect(text).toContain(
      'Searched: 2 projects · 1,240 issues · relay-web at HEAD · 3,812 passages',
    );
    expect(text).toContain('answer a7f3a91c');
  });

  it('is the same for the same answer', () => {
    expect(answerMarkdown(ROLLOUT)).toBe(answerMarkdown({ ...ROLLOUT }));
  });

  it('lists both sides of a conflict, and the closest evidence', () => {
    expect(answerMarkdown(ROLLOUT)).toContain(
      "- rolled out; still behind a flag: “Roll out new checkout to 100%” [1] vs “flags.isOn('checkout.newFlow')” [3]",
    );
    const none = answerMarkdown(NOTHING);
    expect(none).toContain('_No evidence_');
    expect(none).toContain('### Closest evidence');
    expect(none).not.toContain('### Code');
  });
});

describe('looksLikeQuestion', () => {
  it.each([
    ['which brands use 3DS?', true],
    ['Does travel protection send an email', true],
    ['how do refunds work', true],
    ['3ds', false],
    ['mark all as read', false],
    ['Settings', false],
  ])('%s → %s', (text, expected) => {
    expect(looksLikeQuestion(text)).toBe(expected);
  });
});

describe('⌘K', () => {
  it('leads with Ask for a question', () => {
    const query = 'which brands use 3DS?';
    const rows = commandPaletteRows({
      query,
      read: readPaletteQuery(query),
      selection: null,
      undo: { canUndo: false, canRedo: false } as never,
      recipes: [],
      hasRepositories: false,
      issues: [],
      done: false,
      lookup: null,
      offline: false,
      keysFor: () => [],
      canRun: () => true,
      hasSuggestion: () => false,
    });
    expect(rows[0]).toMatchObject({
      label: 'Ask “which brands use 3DS?”',
      first: true,
      action: {
        kind: 'run',
        calls: [{ id: 'knowledge.ask', params: { question: query } }],
      },
    });
  });
});

describe('conceptTree', () => {
  it('nests concepts under their first listed parent, by name', () => {
    const tree = conceptTree(CONCEPTS);
    expect(tree.map((node) => node.item.name)).toEqual([
      'Amex',
      'Checkout',
      'Travel protection',
      'Wallets',
    ]);
    const checkout = tree[1];
    expect(checkout.children?.[0].item.name).toBe('Cards');
    expect(checkout.children?.[0].children?.[0].item.name).toBe('3DS');
  });

  it('cuts a loop of parents where it closes', () => {
    const tree = conceptTree([
      concept('a', 'A', { parents: ['concept:b'] }),
      concept('b', 'B', { parents: ['concept:a'] }),
    ]);
    expect(tree).toHaveLength(1);
    expect(tree[0].children).toHaveLength(1);
  });
});

describe('markedRuns', () => {
  it('marks the matched words, whatever order they come in', () => {
    expect(
      markedRuns('Amex cards must go through 3DS', [
        [27, 30],
        [0, 4],
      ]),
    ).toEqual([
      { text: 'Amex', hit: true },
      { text: ' cards must go through ', hit: false },
      { text: '3DS', hit: true },
    ]);
  });
});

describe('the Glossary', () => {
  it('reviews proposed concepts first, and moves on to the next', () => {
    const rows = glossaryRows(CONCEPTS);
    expect(rows[0]).toMatchObject({ kind: 'group', title: 'To review' });
    expect(nextToReview(rows, 'concept:amex')).toBe('concept:wallets');
    expect(nextToReview(rows, 'concept:wallets')).toBe('concept:amex');
  });
});

describe('conflictCorrection', () => {
  it('keys the decision on where both sides are', () => {
    expect(conflictCorrection(REFUND_CONFLICT, 'confirmed', 'a')).toEqual({
      kind: 'conflict',
      a: REFUND_CONFLICT.a.locator,
      b: REFUND_CONFLICT.b.locator,
      decision: 'confirmed',
      right: 'a',
    });
    expect(conflictCorrection(ROLLOUT.conflicts[0], 'dismissed')).toBeNull();
  });
});

describe('what the page says', () => {
  it('words releases, searches and indexing', () => {
    expect(
      releaseText({ name: '2.3.0', date: '2026-09-18', released: true }, 0),
    ).toMatch(/^since 2\.3\.0 · /);
    expect(releaseText({ name: '2.5.0', date: null, released: false }, 0)).toBe(
      'planned for 2.5.0',
    );
    expect(searchedText(NOTHING.searched)).toBe(
      '2 projects · 1,240 issues · relay-web at HEAD · 3,812 passages',
    );
    expect(knowledgeStatusLine(INDEXED, '24h').text).toMatch(
      /^Indexed \d\d:\d\d · 42 concepts$/,
    );
    expect(knowledgeSyncStep(INDEXED)).toBeNull();
    expect(
      knowledgeSyncStep({ ...INDEXED, phase: 'jira', done: 3, total: 9 }),
    ).toEqual({ label: 'Product knowledge', state: 'running', count: '3 / 9' });
  });
});
