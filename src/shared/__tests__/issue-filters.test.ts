import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import {
  filterChoices,
  filterIssues,
  filterPillNames,
  toggledValues,
} from '../issue-filters';
import { releaseLanes } from '../release-lanes';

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
      filterIssues(issues, { worked: [window] }, now, { workedOn }).map(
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
      filterChoices(issues, 'worked', now, [], { workedOn }).map(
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

  it('lists what is in play first, then the past newest first', () => {
    // Wed 18 Nov 2026: 4.2 current, 4.3 next, 4.1 and 4.0 shipped.
    const at = new Date(2026, 10, 18, 12).getTime();
    const lanes = releaseLanes(
      {
        NW: [
          { name: '4.3', releaseDate: '2026-12-24' },
          { name: '4.2', releaseDate: '2026-11-24' },
        ],
      },
      {
        NW: [
          { name: '4.1', releaseDate: '2026-11-13' },
          { name: '4.0', releaseDate: '2026-10-01' },
        ],
      },
      '2026-11-18',
    );
    const releases = lanes.filter((lane) => !lane.released);
    const named = ['4.0', '4.1', '4.2', '4.3'].map((name, index) =>
      MockIssue({ key: `B-${index}`, fixVersions: [name] }),
    );
    const listed = filterChoices(named, 'release', at, [], { releases, lanes })
      .filter((choice) => choice.release)
      .map(({ label, release }) => [label, release?.standing]);
    expect(listed).toEqual([
      ['4.2', 'current'],
      ['4.3', 'next'],
      ['4.1', 'shipped'],
      ['4.0', 'shipped'],
    ]);
  });
});

describe('the epic filter', () => {
  const issues = [
    MockIssue({ key: 'A-1', epic: { key: 'A-100', summary: 'Checkout' } }),
    MockIssue({ key: 'A-2', epic: { key: 'A-100', summary: 'Checkout' } }),
    MockIssue({ key: 'A-3', epic: { key: 'A-200', summary: 'Search' } }),
    MockIssue({ key: 'A-4' }),
  ];
  // Mocks may give an epic at random: A-4 has none.
  delete (issues[3] as { epic?: unknown }).epic;

  it('keeps the issues of the epics picked, or those with none', () => {
    const keys = (epic: string[]) =>
      filterIssues(issues, { epic }, 0).map((issue) => issue.key);
    expect(keys(['A-100'])).toEqual(['A-1', 'A-2']);
    expect(keys(['A-200', 'none'])).toEqual(['A-3', 'A-4']);
  });

  it('offers each epic by name, with its colour, the most issues first', () => {
    const choices = filterChoices(issues, 'epic', 0);
    expect(choices.map((c) => [c.label, c.count])).toEqual([
      ['Checkout', 2],
      ['Search', 1],
      ['No epic', 1],
    ]);
    expect(choices[0].epic).toBeDefined();
  });
});

describe('toggledValues', () => {
  it('adds a value, takes one away, and replaces a one-value field’s', () => {
    expect(toggledValues('status', ['todo'], 'done')).toEqual(['todo', 'done']);
    expect(toggledValues('status', ['todo', 'done'], 'todo')).toEqual(['done']);
    expect(toggledValues('updated', ['day'], 'week')).toEqual(['week']);
  });
});
