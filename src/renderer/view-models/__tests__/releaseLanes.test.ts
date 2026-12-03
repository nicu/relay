import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { releaseLanes } from '../../../shared/release-lanes';
import { releaseLaneViews } from '../releaseLanes';

// Wed 18 Nov 2026, noon; Mon–Fri worked.
const NOW = new Date(2026, 10, 18, 12).getTime();
const WEEK = { workingDays: [1, 2, 3, 4, 5], daysOff: [] };

describe('releaseLaneViews', () => {
  it('is a section per role, each release with its day and done/total', () => {
    const lanes = releaseLanes(
      {
        NW: [
          { name: '4.2', releaseDate: '2026-11-16' },
          { name: '4.3', releaseDate: '2026-12-24' },
        ],
      },
      { NW: [{ name: '4.1', releaseDate: '2026-11-13' }] },
      '2026-11-18',
    );
    const done = { id: '3', name: 'Done', category: 'done' as const };
    const views = releaseLaneViews(
      lanes,
      [
        MockIssue({ fixVersions: ['4.2'], status: done }),
        MockIssue({
          fixVersions: ['4.2'],
          status: { id: '1', name: 'To Do', category: 'new' },
        }),
      ],
      NOW,
      WEEK,
    );
    expect(
      views.map((group) => [
        group.title,
        group.lanes.map(({ name, place, meta }) => [name, place.late, meta]),
      ]),
    ).toEqual([
      ['Shipped', [['4.1', false, expect.not.stringContaining('/')]]],
      ['Current', [['4.2', true, expect.stringMatching(/ · 1\/2$/)]]],
      ['Next', [['4.3', false, expect.any(String)]]],
    ]);
  });
});
