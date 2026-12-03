import { describe, expect, it } from 'vitest';
import type { FilterChoice } from '../../../shared/issue-filters';
import { filterValueRows } from '../issueFilterBar';

const release = (
  label: string,
  standing: NonNullable<FilterChoice['release']>['standing'],
  date: string | null = null,
): FilterChoice => ({
  id: label,
  label,
  count: 4,
  release: {
    standing,
    place: { role: standing === 'shipped' ? 'recent' : null, late: false },
    date,
    done: 1,
  },
});

describe('filterValueRows', () => {
  it('heads each standing once, and dates only what is still to ship', () => {
    const rows = filterValueRows([
      release('4.2', 'current', '2026-11-24'),
      release('4.3', 'next', '2026-12-24'),
      release('4.1', 'shipped', '2026-11-13'),
      release('4.0', 'shipped'),
    ]);
    expect(rows.map((row) => row.header)).toEqual([
      'Current',
      'Next',
      'Shipped',
      undefined,
    ]);
    expect(rows[0].meta).toMatch(/ · 1\/4$/);
    expect(rows[0].metaMono).toBe(true);
    expect(rows[2].meta).toBe('1/4');
  });

  it('counts any other value plainly', () => {
    const [row] = filterValueRows([{ id: 'NW', label: 'Northwind', count: 7 }]);
    expect(row.meta).toBe('7');
    expect(row).not.toHaveProperty('header');
  });
});
