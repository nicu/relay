import { describe, expect, it } from 'vitest';
import {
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
