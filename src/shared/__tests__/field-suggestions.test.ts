import { describe, expect, it } from 'vitest';
import { MockDraftBasis } from '../../test/mocks/src/shared/assistant.mock';
import { suggestionMeta } from '../field-suggestions';

const NOW = Date.UTC(2026, 9, 5, 12);
const DAY = 24 * 60 * 60_000;

describe('suggestionMeta', () => {
  it('says what it rests on, then its age', () => {
    const basis = MockDraftBasis({ files: [], commits: ['a1', 'b2'] });
    expect(suggestionMeta(basis, NOW - 2 * DAY, NOW)).toBe(
      'based on 2 commits · 2d',
    );
    expect(suggestionMeta(undefined, NOW, NOW)).toBe('now');
  });
});
