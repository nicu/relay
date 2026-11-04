import { describe, expect, it } from 'vitest';
import { MERGE } from '../../../test/knowledge/text/items';
import type { ItemOf } from '../types';
import { commitMessage, commitText } from './commit-text';

const commit = (subject: string, body = ''): ItemOf<'git.commit'> => ({
  ...MERGE,
  content: { ...MERGE.content, subject, body, parents: ['9c1d2e0'] },
});

describe('commit-text', () => {
  it('reads a merged pull request as its title and description, without trailers', () => {
    expect(commitText.extract(MERGE).passages).toEqual([
      {
        kind: 'commit',
        locator: 'message',
        headingPath: [],
        text: 'Send Amex cards through 3DS\n\nAmex payments now require a 3DS challenge before the booking is confirmed.',
        author: MERGE.author,
        writtenAt: MERGE.occurredAt,
        commit: { repo: 'relay-web', sha: '4f00d12' },
      },
    ]);
  });

  it('joins wrapped lines, and keeps bullets and paragraphs apart', () => {
    expect(
      commitMessage(
        'PAY-7 send Amex through 3DS',
        [
          'Amex payments now go through',
          'the 3DS challenge.',
          '',
          '- Visa unchanged',
          '- Mastercard unchanged,',
          '  as before',
          '',
          'Decision: no fallback to frictionless.',
          'Reviewed-by: Liam Chen <liam@acme.example>',
        ].join('\n'),
      ),
    ).toBe(
      [
        'PAY-7 send Amex through 3DS',
        '',
        'Amex payments now go through the 3DS challenge.',
        '',
        '- Visa unchanged',
        '- Mastercard unchanged, as before',
        '',
        'Decision: no fallback to frictionless.',
      ].join('\n'),
    );
  });

  it('keeps a merge with no description as nothing to read', () => {
    expect(
      commitText.extract(commit('Merge pull request #13 from ana/empty')),
    ).toEqual({});
  });

  it('reads a subject alone', () => {
    expect(
      commitText.extract(commit('Fix typo')).passages?.map((one) => one.text),
    ).toEqual(['Fix typo']);
  });
});
