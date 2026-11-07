import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import { filterChoices, filterIssues, filterPillNames } from '../issue-filters';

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

describe('Worked on', () => {
  const now = new Date(2026, 10, 3, 12).getTime();
  const issues = [MockIssue({ key: 'A-1' }), MockIssue({ key: 'A-2' })];
  const workedOn = { week: ['A-1'], month: ['A-1', 'A-2'], lastMonth: [] };

  it('lets through the issues worked on in the window', () => {
    const keys = (window: string) =>
      filterIssues(issues, { worked: [window] }, now, workedOn).map(
        (issue) => issue.key,
      );
    expect(keys('week')).toEqual(['A-1']);
    expect(keys('month')).toEqual(['A-1', 'A-2']);
    expect(keys('lastMonth')).toEqual([]);
  });

  it('lets nothing through before the read arrives', () => {
    expect(filterIssues(issues, { worked: ['week'] }, now)).toEqual([]);
  });

  it('counts each window, in the order the menu offers them', () => {
    expect(
      filterChoices(issues, 'worked', now, [], workedOn).map(
        ({ id, count }) => [id, count],
      ),
    ).toEqual([
      ['week', 1],
      ['month', 2],
      ['lastMonth', 0],
    ]);
  });
});

describe('Release', () => {
  const now = new Date(2026, 10, 3, 12).getTime();
  const issues = [
    MockIssue({ key: 'A-1', fixVersions: ['4.12', '4.9'] }),
    MockIssue({ key: 'A-2', fixVersions: ['4.9'] }),
    MockIssue({ key: 'A-3' }),
  ];
  const keys = (values: string[]) =>
    filterIssues(issues, { release: values }, now).map((issue) => issue.key);

  it('lets through the issues in any chosen release, or in none', () => {
    expect(keys(['4.9'])).toEqual(['A-1', 'A-2']);
    expect(keys(['4.12'])).toEqual(['A-1']);
    expect(keys(['none'])).toEqual(['A-3']);
    expect(keys(['4.12', 'none'])).toEqual(['A-1', 'A-3']);
  });

  it('offers each release by name, an issue counted in each of its own, none last', () => {
    expect(
      filterChoices(issues, 'release', now).map(({ id, label, count }) => [
        id,
        label,
        count,
      ]),
    ).toEqual([
      ['4.9', '4.9', 2],
      ['4.12', '4.12', 1],
      ['none', 'No release', 1],
    ]);
  });
});
