import { describe, expect, it } from 'vitest';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import {
  dayPicks,
  foundDays,
  listValue,
  movesUnknown,
  noChoices,
  otherDay,
  personValue,
  pointsValue,
  sprintLabel,
  statusGroups,
  toggledId,
  typedLabels,
  typedPoints,
  versionIds,
} from '../field-choices';

describe('statusGroups', () => {
  const todo = MockIssueStatus({ id: '1', name: 'To Do', category: 'new' });
  const blocked = MockIssueStatus({
    id: '2',
    name: 'Blocked',
    category: 'indeterminate',
  });
  const done = MockIssueStatus({ id: '3', name: 'Done', category: 'done' });

  it('puts each move under its board column, without empty columns', () => {
    const groups = statusGroups([done, todo, blocked]);
    expect(groups.map((group) => group.moves.map((to) => to.name))).toEqual(
      expect.arrayContaining([['To Do'], ['Blocked'], ['Done']]),
    );
    expect(groups).toHaveLength(3);
  });

  it('keeps Blocked out of In progress', () => {
    const titles = statusGroups([blocked]).map((group) => group.title);
    expect(titles).toEqual(['Blocked']);
  });

  it('offers only the moves a board drop asked for', () => {
    const groups = statusGroups([todo, done], (to) => to.id === '3');
    expect(groups.flatMap((group) => group.moves)).toEqual([done]);
  });
});

describe('movesUnknown', () => {
  it('says why the moves are not known', () => {
    expect(movesUnknown('waiting')).toMatch(/Waiting for Jira/);
    expect(movesUnknown('offline')).toMatch(/Offline/);
    expect(movesUnknown('failed')).toMatch(/Couldn’t ask Jira/);
  });
});

describe('noChoices', () => {
  it('blames the connection only when offline', () => {
    expect(noChoices('sprints', false)).toBe('Sprints load once you’re online');
    expect(noChoices('sprints', true)).toBe('No open sprints in this project');
  });
});

describe('sprintLabel', () => {
  it('marks the active sprint', () => {
    expect(sprintLabel({ name: 'S1', active: true })).toBe('S1 (active)');
    expect(sprintLabel({ name: 'S2' })).toBe('S2');
  });
});

describe('fix versions', () => {
  const known = [
    { id: 'a', name: '1.0' },
    { id: 'b', name: '2.0' },
  ];

  it('finds the ids of the versions the project still lists', () => {
    expect(versionIds(['2.0', 'gone'], known)).toEqual(['b']);
  });

  it('adds a version, and takes it away on a second pick', () => {
    expect(toggledId(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggledId(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('typedPoints', () => {
  it('takes a number, with a comma too', () => {
    expect(typedPoints('5')).toBe(5);
    expect(typedPoints('2,5')).toBe(2.5);
    expect(typedPoints('0')).toBe(0);
  });

  it('refuses anything else', () => {
    expect(typedPoints('lots')).toBeNull();
    expect(typedPoints('-1')).toBeNull();
  });
});

describe('typedLabels', () => {
  it('splits on spaces and commas, each once', () => {
    expect(typedLabels('api, ui api', [])).toEqual(['api', 'ui']);
  });

  it('leaves out what it already has', () => {
    expect(typedLabels('api', ['api'])).toEqual([]);
  });
});

describe('days', () => {
  // A Wednesday.
  const today = '2026-11-04';

  it('offers today, tomorrow, next Monday and two weeks on', () => {
    expect(
      dayPicks(null, today).map((pick) => [pick.label, pick.value]),
    ).toEqual([
      ['Today', '2026-11-04'],
      ['Tomorrow', '2026-11-05'],
      ['Next Monday', '2026-11-09'],
      ['In two weeks', '2026-11-18'],
    ]);
  });

  it('checks the pick that is set, with no other day to lead', () => {
    const picks = dayPicks('2026-11-05', today);
    expect(picks.filter((pick) => pick.checked).map((p) => p.label)).toEqual([
      'Tomorrow',
    ]);
    expect(otherDay(picks, '2026-11-05', today)).toBeNull();
  });

  it('leads with a set day none of the picks is, checked', () => {
    const picks = dayPicks('2027-01-20', today);
    const other = otherDay(picks, '2027-01-20', today);
    expect(other).toMatchObject({ value: '2027-01-20', checked: true });
    expect(other?.label).toMatch(/2027/);
    expect(other?.meta).toBeUndefined();
  });

  it('has no other day with nothing set', () => {
    expect(otherDay(dayPicks(null, today), null, today)).toBeNull();
  });

  it('finds a typed day first, with its date as the meta', () => {
    const [first, ...rest] = foundDays(
      '+3',
      dayPicks(null, today),
      null,
      today,
    );
    expect(first).toMatchObject({ value: '2026-11-07', meta: '2026-11-07' });
    expect(first.label).toMatch(/^Set to /);
    expect(rest).toEqual([]);
  });

  it('finds picks by name, whatever the case', () => {
    const found = foundDays('TOM', dayPicks(null, today), null, today);
    expect(found.map((day) => day.label)).toEqual(['Tomorrow']);
  });

  it('finds nothing in nonsense', () => {
    expect(foundDays('soon', dayPicks(null, today), null, today)).toEqual([]);
  });
});

describe('field values', () => {
  it('says You for you, and the fallback for nobody', () => {
    expect(personValue({ name: 'Ana', isMe: true }, 'None')).toBe('You');
    expect(personValue({ name: 'Ana', isMe: false }, 'None')).toBe('Ana');
    expect(personValue(undefined, 'Unassigned')).toBe('Unassigned');
  });

  it('lists values, or None', () => {
    expect(listValue(['a', 'b'])).toBe('a, b');
    expect(listValue([])).toBe('None');
  });

  it('shows points, or None when the field is empty', () => {
    expect(pointsValue({ value: 0 })).toBe('0');
    expect(pointsValue({ value: null })).toBe('None');
  });
});
