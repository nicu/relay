import { describe, expect, it } from 'vitest';
import { tableRow } from './table';

describe('a table row', () => {
  it('reads each cell after its header, empty cells left out', () => {
    expect(tableRow(['Tier', 'Cost', 'Refund'], ['Gold', '$500', ''])).toBe(
      'Tier: Gold · Cost: $500',
    );
  });

  it('reads cell by cell without a header', () => {
    expect(tableRow(null, ['Gold', '$500'])).toBe('Gold · $500');
  });
});
