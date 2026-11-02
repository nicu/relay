import { describe, expect, it } from 'vitest';
import {
  hasPills,
  NO_PILLS,
  parseSearch,
  pillQuery,
  splitWords,
  termText,
  withoutLast,
  SEARCH_OPERATORS,
  searchOperator,
  searchOperatorLabel,
} from '../issue-search';

describe('searchOperatorLabel', () => {
  it('is the syntax, then the other names', () => {
    const comment = searchOperator('comment');
    expect(comment && searchOperatorLabel(comment)).toBe(
      'comment:words · comments:',
    );
  });

  it('is the syntax alone without other names', () => {
    const spec = { ...SEARCH_OPERATORS[0], aliases: undefined };
    expect(searchOperatorLabel(spec)).toBe(spec.syntax);
  });
});

describe('search pills', () => {
  const ana = { value: 'ana', name: 'Ana Pop' };

  it('types each term back as parsed', () => {
    const typed = 'refresh -"old token" by:"Ana Pop"';
    expect(
      parseSearch(typed)
        .terms.map((term) => termText(term))
        .join(' '),
    ).toBe(typed);
  });

  it('splits plain words from the rest', () => {
    expect(splitWords('ana pop -done is:open')).toEqual({
      words: 'ana pop',
      rest: '-done is:open',
    });
  });

  it('puts the pills’ operators first, the typed words last', () => {
    expect(
      pillQuery('tok', { ...NO_PILLS, people: { by: ana }, notDone: true }),
    ).toBe('by:ana is:open tok');
  });

  it('scopes each plain word, keeping a trailing space', () => {
    expect(pillQuery('refresh tok ', { ...NO_PILLS, scope: 'comment' })).toBe(
      'comment:refresh comment:tok ',
    );
  });

  it('takes the rightmost pill off first', () => {
    const all = {
      scope: 'summary' as const,
      people: { by: ana, mentions: ana },
      notDone: true,
    };
    const once = withoutLast(all);
    expect(once.notDone).toBe(false);
    const twice = withoutLast(once);
    expect(Object.keys(twice.people)).toEqual(['by']);
    const empty = withoutLast(withoutLast(twice));
    expect(hasPills(empty)).toBe(false);
    expect(hasPills(twice)).toBe(true);
  });
});
