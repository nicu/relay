import { describe, expect, it } from 'vitest';
import { linkedTextParts } from '../linkedText';

describe('linked text', () => {
  it('cuts words, keys, pull requests and mentions apart', () => {
    expect(
      linkedTextParts('See ONE-12 and PR #7, @Trudy Turner Hi', [
        'Trudy Turner',
      ]),
    ).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'issue', at: 4, key: 'ONE-12', whole: 'ONE-12' },
      { kind: 'text', text: ' and ' },
      { kind: 'pullRequest', at: 15, label: 'PR #7', number: '7' },
      { kind: 'text', text: ', ' },
      {
        kind: 'person',
        at: 22,
        name: '@Trudy Turner',
        rest: ' Hi',
        whole: '@Trudy Turner Hi',
      },
    ]);
  });

  it('leaves an e-mail address as words', () => {
    expect(linkedTextParts('mail ana@Example.com')).toEqual([
      { kind: 'text', text: 'mail ana@Example.com' },
    ]);
  });
});
