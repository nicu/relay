import { describe, expect, it } from 'vitest';
import {
  filterReleases,
  releaseFilterChoices,
  releasesInPeriod,
} from '../release-filters';
import { releaseLanes, releaseMarks } from '../release-lanes';
import { upcomingReleases } from '../release-readiness';

const NOW = new Date(2026, 10, 22, 12).getTime();
const version = (name: string, releaseDate?: string) => ({ name, releaseDate });
const OPEN = {
  DATA: [
    version('BE - 3.8.0', '2026-10-30'),
    version('BE - 3.8.3', '2026-11-20'),
    version('BE - 3.9.0', '2026-11-27'),
  ],
  PAY: [version('FE - 3.8.3', '2026-11-20')],
  INSURANCE: [version('ADMINUI - 2.77.0')],
};
const MARKS = releaseMarks(
  releaseLanes(OPEN, {}, '2026-11-22'),
  upcomingReleases(OPEN),
  NOW,
);
const names = (release: string[]) =>
  filterReleases(MARKS, { release })
    .map((mark) => mark.name)
    .sort();

describe('filterReleases', () => {
  it('is any standing chosen, in any line chosen', () => {
    expect(names(['is:current', 'line:BE'])).toEqual(['BE - 3.8.3']);
    expect(names(['is:current', 'is:next', 'line:BE'])).toEqual([
      'BE - 3.8.3',
      'BE - 3.9.0',
    ]);
    expect(names(['line:FE', 'line:ADMINUI'])).toEqual([
      'ADMINUI - 2.77.0',
      'FE - 3.8.3',
    ]);
  });
});

describe('releasesInPeriod', () => {
  it('is the month itself, or the week or day shown', () => {
    const count = (range: 'day' | 'week' | 'month', date: string) =>
      releasesInPeriod(MARKS, range, date, 1).length;
    expect(count('month', '2026-11-22')).toBe(3);
    expect(count('week', '2026-11-18')).toBe(2);
    expect(count('day', '2026-11-27')).toBe(1);
  });
});

describe('releaseFilterChoices', () => {
  it('offers every dated release’s projects and lines, counted in the period', () => {
    const shown = releasesInPeriod(MARKS, 'day', '2026-11-20', 1);
    const choices = (field: 'project' | 'release') =>
      releaseFilterChoices(MARKS, shown, field, [
        { key: 'DATA', name: 'Data' },
      ]).map(({ label, count }) => [label, count]);
    expect(choices('project')).toEqual([
      ['Data', 1],
      ['PAY', 1],
    ]);
    expect(choices('release')).toEqual([
      ['Current', 2],
      ['Next', 0],
      ['Late', 2],
      ['BE', 1],
      ['FE', 1],
    ]);
  });
});
