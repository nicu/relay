import { describe, expect, it } from 'vitest';
import {
  hasPills,
  jqlAsSearch,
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

describe('jqlAsSearch', () => {
  it('reads JQL clauses as the operators they stand for', () => {
    expect(jqlAsSearch('parent = PAY-7')).toBe('parent:PAY-7');
    expect(
      jqlAsSearch(
        '"Epic Link" = PAY-7 AND status != "In progress" ORDER BY updated DESC',
      ),
    ).toBe('epic:PAY-7 -status:"In progress"');
    expect(jqlAsSearch("assignee = currentUser() AND labels = 'ui'")).toBe(
      'assignee:me label:"ui"',
    );
    expect(jqlAsSearch('summary ~ refund')).toBe('summary:refund');
  });

  it('leaves what holds no JQL field alone', () => {
    expect(jqlAsSearch('epic:PAY-7 refund')).toBeNull();
    expect(jqlAsSearch('a = b')).toBeNull();
  });
});

describe('mentioned:', () => {
  it('is an operator with a key', () => {
    expect(parseSearch('mentioned:NW-1 -mentioned:PAY-2').terms).toEqual([
      { kind: 'operator', name: 'mentioned', value: 'NW-1', negated: false },
      { kind: 'operator', name: 'mentioned', value: 'PAY-2', negated: true },
    ]);
  });
});
