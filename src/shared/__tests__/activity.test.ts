import { describe, expect, it } from 'vitest';
import {
  MockActivity,
  MockActivityLane,
  MockActivitySignal,
} from '../../test/mocks/src/shared/activity.mock';
import {
  bucketSignals,
  inLane,
  latestSignalDay,
  rootsOf,
  signalTone,
} from '../activity';
import { dayStart, HOUR_MS } from '../calendar';

const signal = (id: string, issueKey?: string) =>
  MockActivitySignal({ id, ...(issueKey ? { issueKey } : {}) });

describe('rootsOf', () => {
  it('groups signals by issue, the busiest first', () => {
    const roots = rootsOf(MockActivity(), [
      signal('a', 'PAY-1'),
      signal('b', 'PAY-2'),
      signal('c', 'PAY-2'),
    ]);
    expect(roots.map((root) => root.key)).toEqual([
      'issue:PAY-2',
      'issue:PAY-1',
    ]);
    expect(roots[0].children?.map((child) => child.key)).toEqual(['b', 'c']);
  });

  it('puts signals naming no issue last, however many', () => {
    const roots = rootsOf(MockActivity(), [
      signal('a'),
      signal('b'),
      signal('c', 'PAY-1'),
    ]);
    expect(roots.map((root) => root.key)).toEqual(['issue:PAY-1', 'issue:']);
    expect(roots[1].item).toEqual({
      kind: 'issue',
      key: '',
      summary: 'No issue',
      count: 2,
    });
    expect(roots[1].children?.[0].item).toMatchObject({
      kind: 'signal',
      issueKey: null,
    });
  });

  it('names an issue by its summary, blank when it has none', () => {
    const roots = rootsOf(MockActivity({ summaries: { 'PAY-1': 'Refunds' } }), [
      signal('a', 'PAY-1'),
      signal('b', 'PAY-2'),
    ]);
    expect(roots.map((root) => root.item)).toEqual([
      { kind: 'issue', key: 'PAY-1', summary: 'Refunds', count: 1 },
      { kind: 'issue', key: 'PAY-2', summary: '', count: 1 },
    ]);
    expect(roots[0].children?.[0].item).toMatchObject({
      kind: 'signal',
      issueKey: 'PAY-1',
    });
  });

  it('has no roots without signals', () => {
    expect(rootsOf(MockActivity(), [])).toEqual([]);
  });
});

describe('bucketSignals', () => {
  const at = (hour: number, minute = 0) =>
    new Date(2026, 5, 25, hour, minute).getTime();
  const lanes = [
    MockActivityLane({ id: 'jira', source: 'jira' }),
    MockActivityLane({ id: 'web', source: 'git' }),
    MockActivityLane({ id: 'api', source: 'git' }),
  ];
  const jira = MockActivitySignal({
    id: 'j',
    source: 'jira',
    lane: 'jira',
    at: at(9),
  });
  const web = MockActivitySignal({
    id: 'w',
    source: 'git',
    lane: 'web',
    at: at(9, 40),
  });
  const api = MockActivitySignal({
    id: 'a',
    source: 'git',
    lane: 'api',
    at: at(14),
  });
  const otherDay = MockActivitySignal({
    id: 'o',
    source: 'jira',
    lane: 'jira',
    at: new Date(2026, 5, 24, 9).getTime(),
  });
  const activity = MockActivity({
    lanes,
    signals: [otherDay, jira, web, api],
  });
  const window = { fromHour: 8, count: 26 };
  const ids = (lane: string, slot: number | null) =>
    bucketSignals(activity, { lane, day: '2026-06-25', slot }, window).map(
      (s) => s.id,
    );

  it('holds a lane’s signals on the day', () => {
    expect(ids('jira', null)).toEqual(['j']);
    expect(ids('web', null)).toEqual(['w']);
  });

  it('sums every repository under git, and every source under any other lane', () => {
    expect(ids('git', null)).toEqual(['w', 'a']);
    expect(ids('all', null)).toEqual(['j', 'w', 'a']);
  });

  it('holds only a half hour when it has a slot', () => {
    expect(ids('all', 3)).toEqual(['w']);
  });

  it('has no git sum with one repository', () => {
    const one = MockActivity({ lanes: lanes.slice(0, 2), signals: [jira] });
    expect([jira, web].filter(inLane(one, 'git'))).toEqual([jira, web]);
  });
});

describe('signalTone', () => {
  it('is Jira’s without a repository, else the repository’s by its place', () => {
    expect(signalTone(undefined, ['web', 'api'])).toBe('jira');
    expect(signalTone('api', ['web', 'api'])).toBe('s2');
    expect(signalTone('gone', ['web', 'api'])).toBe('s1');
  });
});

describe('latestSignalDay', () => {
  const at = (day: string) => dayStart(day) + 10 * HOUR_MS;
  const activity = MockActivity({
    signals: [
      MockActivitySignal({ id: 'a', issueKey: 'PAY-1', at: at('2026-11-02') }),
      MockActivitySignal({ id: 'b', issueKey: 'PAY-1', at: at('2026-11-05') }),
      MockActivitySignal({ id: 'c', issueKey: 'PAY-1', at: at('2026-11-10') }),
      MockActivitySignal({ id: 'd', issueKey: 'PAY-2', at: at('2026-11-06') }),
    ],
  });

  it('answers the issue’s latest day on or before the date', () => {
    expect(latestSignalDay(activity, 'PAY-1', '2026-11-09')).toBe('2026-11-05');
    expect(latestSignalDay(activity, 'PAY-1', '2026-11-05')).toBe('2026-11-05');
    expect(latestSignalDay(activity, 'PAY-1', '2026-11-01')).toBeNull();
    expect(latestSignalDay(activity, 'PAY-3', '2026-11-09')).toBeNull();
  });
});
