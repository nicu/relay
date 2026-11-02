import { describe, expect, it } from 'vitest';
import { MockMessage } from '../../test/conversations';
import { MockDraftBasis } from '../../test/mocks/src/shared/assistant.mock';
import {
  answerSources,
  basisSentence,
  basisSummary,
  timingText,
  usedInChat,
} from '../assistant';

const basis = MockDraftBasis({ files: [], model: 'm', ms: 1000 });

describe('answerSources', () => {
  it('names the code read while code shows', () => {
    const sources = answerSources(
      {
        ...basis,
        branch: 'feature/PAY-12',
        commits: ['a1', 'b2', 'c3', 'd4'],
        changed: ['web/checkout/a.ts', 'web/checkout/b.ts'],
      },
      true,
    );
    expect(sources?.code).toMatchObject({
      branch: 'feature/PAY-12',
      commits: ['a1', 'b2', 'c3'],
      files: '2 files in web/checkout',
      commitCount: 4,
      fileCount: 2,
    });
  });

  it('says what it rests on in a sentence otherwise', () => {
    expect(
      answerSources({ ...basis, commits: ['a1', 'b2'], comments: 3 }, false)
        ?.sentence,
    ).toBe('Based on 2 commits and 3 comments');
    expect(
      answerSources({ ...basis, reads: ['issue', 'epic', 'comments'] }, false)
        ?.sentence,
    ).toBe('Based on the issue, the epic and comments');
  });

  it('says nothing when nothing was read', () => {
    expect(answerSources(basis, true)).toBeNull();
    expect(answerSources(undefined, true)).toBeNull();
  });

  it('starts a suggestion’s header lowercase', () => {
    expect(basisSentence({ ...basis, commits: ['a1'] })).toBe(
      'based on 1 commit',
    );
    expect(basisSentence(basis)).toBeNull();
  });
});

describe('basisSummary', () => {
  it('never says 0 files', () => {
    expect(basisSummary({ ...basis, branch: 'main' })).toBe('main');
    expect(
      basisSummary({
        ...basis,
        files: ['a', 'b'],
        repos: [{ name: 'web' }, { name: 'api' }],
      }),
    ).toBe('2 files · web, api');
  });
});

describe('timingText', () => {
  it('says how long an answer took, once timed', () => {
    expect(
      timingText({
        ...basis,
        ms: 12_000,
        firstMs: 3100,
        modelCalls: 4,
        toolMs: 800,
      }),
    ).toBe('12s · first words after 3.1s · 4 model calls · tools 0.8s · m');
    expect(timingText(basis)).toBeNull();
  });
});

describe('usedInChat', () => {
  it('lists branches, commits, then the files by their folder', () => {
    const rows = usedInChat([
      MockMessage({
        basis: {
          ...basis,
          repos: [{ name: 'web', branch: 'feature/A-1' }],
          commits: ['a1'],
          changed: ['web/x/a.ts', 'web/x/b.ts'],
        },
      }),
      MockMessage({ basis: { ...basis, commits: ['a1', 'b2'] } }),
    ]);
    expect(rows.map((row) => [row.kind, row.label])).toEqual([
      ['branch', 'feature/A-1'],
      ['commits', 'a1'],
      ['commits', 'b2'],
      ['file', '2 files in web/x'],
    ]);
    expect(rows[0].meta).toBe('web');
  });

  it('is empty when no answer read code', () => {
    expect(usedInChat([MockMessage()])).toEqual([]);
  });
});
