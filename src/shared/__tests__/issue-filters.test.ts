import { describe, expect, it } from 'vitest';
import { filterPillNames } from '../issue-filters';

describe('filterPillNames', () => {
  it('spells out up to two names', () => {
    expect(filterPillNames([])).toBe('');
    expect(filterPillNames(['Ana'])).toBe('Ana');
    expect(filterPillNames(['Ana', 'Bo'])).toBe('Ana, Bo');
  });

  it('counts the rest', () => {
    expect(filterPillNames(['Ana', 'Bo', 'Cy', 'Di'])).toBe('Ana, Bo +2');
  });
});
