// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fetchProjectVersions } from '../issue-edits';

describe('fetchProjectVersions', () => {
  it('keeps each open line’s highest released version beside the latest', async () => {
    const shipped = (id: string, name: string, releaseDate: string) => ({
      id,
      name,
      releaseDate,
      released: true,
    });
    const client = {
      projectVersions: {
        getProjectVersions: async () => [
          { id: '1', name: 'BE - 3.8.3', released: false },
          shipped('2', 'FE - 2.68.0', '2026-09-04'),
          shipped('3', 'BE - 2.68.0', '2026-09-03'),
          shipped('4', 'BE - 2.90.0', '2026-08-28'),
          shipped('5', 'ADMINUI - 2.77.0', '2026-01-01'),
        ],
      },
    };
    const { open, released } = await fetchProjectVersions(
      client as unknown as Parameters<typeof fetchProjectVersions>[0],
      'PAY',
    );
    expect(open.map((version) => version.name)).toEqual(['BE - 3.8.3']);
    // The two latest by day, and BE's highest; no ADMINUI one is open.
    expect(released.map((version) => version.name)).toEqual([
      'FE - 2.68.0',
      'BE - 2.68.0',
      'BE - 2.90.0',
    ]);
  });
});
