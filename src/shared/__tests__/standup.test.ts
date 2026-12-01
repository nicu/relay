import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import {
  MockStandup,
  MockStandupLine,
} from '../../test/mocks/src/shared/standup.mock';
import { MockActivitySignal } from '../../test/mocks/src/shared/activity.mock';
import type { ActivityKind, ActivitySignal } from '../activity';
import { dayStart, HOUR_MS, parseIsoDate } from '../calendar';
import type { IssueStatus } from '../data/models';
import type { DraftEvidence } from '../timesheet';
import {
  activityOf,
  planStandup,
  standupPlaces,
  standupRailFocus,
  previousWorkingDay,
  standupMarkdown,
  yesterdayTitle,
  type StandupInput,
  type StandupIssue,
} from '../standup';
import { DEFAULT_DRAFT_RULES } from '../timesheet';

// Fri 6 Nov 2026, the weekend, Mon 9 Nov.
const FRIDAY = '2026-11-06';
const MONDAY = '2026-11-09';
const ME = 'me';

const weekday = (day: string) => {
  const n = parseIsoDate(day).getDay();
  return n >= 1 && n <= 5;
};

const status = (
  name: string,
  category: IssueStatus['category'] = 'indeterminate',
): IssueStatus => ({ id: name, name, category });

let ids = 0;
const signal = (
  day: string,
  hour: number,
  kind: ActivityKind,
  issueKey: string,
  extra: Partial<ActivitySignal> = {},
) =>
  MockActivitySignal({
    id: `s${++ids}`,
    source: kind === 'commit' ? 'git' : 'jira',
    lane: kind === 'commit' ? 'web' : 'jira',
    at: dayStart(day) + hour * HOUR_MS,
    kind,
    issueKey,
    label: kind === 'status' ? 'To Do → In Progress' : 'Fix it',
    ...extra,
  });

const issue = (key: string, extra: Partial<StandupIssue> = {}) =>
  MockIssue({
    key,
    summary: `Summary of ${key}`,
    status: status('In Progress'),
    assigneeId: ME,
    updatedAt: 1,
    ...extra,
  });

const plan = (input: Partial<StandupInput>) =>
  planStandup({
    date: MONDAY,
    isWorkingDay: weekday,
    signals: [],
    issues: [],
    me: ME,
    ...input,
  });

describe('previousWorkingDay', () => {
  it('reads Friday on a Monday, and skips a day off', () => {
    expect(previousWorkingDay(MONDAY, weekday)).toBe(FRIDAY);
    const offFriday = (day: string) => weekday(day) && day !== FRIDAY;
    expect(previousWorkingDay(MONDAY, offFriday)).toBe('2026-11-05');
  });

  it('is null with no working day in reach', () => {
    expect(previousWorkingDay(MONDAY, () => false)).toBeNull();
  });
});

describe('planStandup', () => {
  it('lists the previous working day by weight, Done first, with time logged', () => {
    const standup = plan({
      signals: [
        signal(FRIDAY, 9, 'comment', 'PAY-1'),
        signal(FRIDAY, 10, 'commit', 'PAY-2'),
        signal(FRIDAY, 11, 'commit', 'PAY-2'),
        signal(FRIDAY, 12, 'status', 'PAY-3', {
          label: 'In Progress → Done',
        }),
        signal(FRIDAY, 13, 'worklog', 'PAY-2', { seconds: 7200 }),
        // The weekend's own work isn't Friday's.
        signal('2026-11-07', 10, 'comment', 'PAY-9'),
      ],
      issues: [
        issue('PAY-1'),
        issue('PAY-2'),
        issue('PAY-3', { status: status('Done', 'done') }),
      ],
    });
    expect(standup.previous).toBe(FRIDAY);
    expect(standup.yesterday.map((l) => l.issueKey)).toEqual([
      'PAY-3',
      'PAY-2',
      'PAY-1',
    ]);
    expect(standup.yesterday[0]).toMatchObject({
      done: true,
      said: '',
    });
    expect(standup.yesterday[1]).toMatchObject({
      said: '2 commits',
      seconds: 7200,
    });
    expect(yesterdayTitle(standup)).toBe('Friday');
  });

  it('says where an issue moved and what was done, not hand-offs or field changes', () => {
    const standup = plan({
      signals: [
        signal(FRIDAY, 9, 'status', 'PAY-1', { label: 'To Do → In Progress' }),
        signal(FRIDAY, 10, 'status', 'PAY-1', {
          label: 'In Progress → Ready to test',
        }),
        signal(FRIDAY, 11, 'commit', 'PAY-1'),
        signal(FRIDAY, 12, 'comment', 'PAY-1'),
        signal(FRIDAY, 13, 'handoff', 'PAY-1'),
        signal(FRIDAY, 13, 'field', 'PAY-1', { field: 'Labels' }),
        // Only a field change: it says so, rather than nothing.
        signal(FRIDAY, 14, 'field', 'PAY-2', { field: 'Labels' }),
      ],
      issues: [issue('PAY-1'), issue('PAY-2')],
    });
    expect(standup.yesterday.map((l) => [l.issueKey, l.said])).toEqual([
      ['PAY-1', 'Moved to Ready to test, 1 commit, 1 comment'],
      ['PAY-2', '1 field change'],
    ]);
  });

  it('fades repeated status moves, as drafts weigh them', () => {
    const standup = plan({
      signals: [
        ...[9, 9.1, 9.2, 9.3, 9.4].map((h) =>
          signal(FRIDAY, h, 'status', 'PAY-1'),
        ),
        signal(FRIDAY, 10, 'comment', 'PAY-2'),
        signal(FRIDAY, 11, 'comment', 'PAY-2'),
      ],
      issues: [issue('PAY-1'), issue('PAY-2')],
    });
    // Five moves weigh under 2; two comments weigh 2.
    expect(standup.yesterday.map((l) => l.issueKey)).toEqual([
      'PAY-2',
      'PAY-1',
    ]);
  });

  it('leaves out excluded issues and ignored fields', () => {
    const standup = plan({
      signals: [
        signal(FRIDAY, 9, 'comment', 'SUPPORT-1'),
        signal(FRIDAY, 10, 'field', 'PAY-1', { field: 'Rank' }),
        signal(FRIDAY, 11, 'comment', 'PAY-2'),
      ],
      issues: [
        issue('SUPPORT-1'),
        issue('PAY-1', { status: status('To Do', 'new') }),
        issue('PAY-2'),
      ],
      rules: {
        ...DEFAULT_DRAFT_RULES,
        excluded: ['SUPPORT'],
        ignoredFields: ['rank'],
      },
    });
    expect(standup.yesterday.map((l) => l.issueKey)).toEqual(['PAY-2']);
    expect(standup.today.map((l) => l.issueKey)).toEqual(['PAY-2']);
  });

  it('carries the latest earlier day when the previous one had no signals', () => {
    const standup = plan({
      signals: [
        signal('2026-11-04', 10, 'commit', 'PAY-1'),
        signal('2026-11-04', 11, 'comment', 'PAY-2'),
      ],
      issues: [
        issue('PAY-1'),
        // Done since: not carried.
        issue('PAY-2', { status: status('Done', 'done') }),
      ],
    });
    expect(standup.carriedFrom).toBe('2026-11-04');
    expect(standup.yesterday.map((l) => l.issueKey)).toEqual(['PAY-1']);
    expect(standupMarkdown(standup)).toContain('(carried from ');
  });

  it('lists today what goes on: yesterday’s open issues, today’s, then other work in progress', () => {
    const standup = plan({
      signals: [
        signal(FRIDAY, 10, 'commit', 'PAY-1'),
        signal(MONDAY, 9, 'comment', 'PAY-5'),
      ],
      issues: [
        issue('PAY-1'),
        issue('PAY-4', { updatedAt: 5 }),
        issue('PAY-5'),
        issue('PAY-6', { status: status('To Do', 'new') }),
        issue('PAY-7', { assigneeId: 'someone' }),
      ],
    });
    expect(standup.today.map((l) => [l.issueKey, l.said])).toEqual([
      ['PAY-1', 'In Progress'],
      ['PAY-5', '1 comment'],
      ['PAY-4', 'In Progress'],
    ]);
  });

  it('lists the user’s blocked issues oldest first, and keeps them out of Today', () => {
    const standup = plan({
      issues: [
        issue('PAY-1', { blockedBy: ['PAY-40'], updatedAt: 20 }),
        issue('PAY-2', { status: status('Blocked'), updatedAt: 10 }),
        issue('PAY-3', { blockedBy: ['PAY-41'], assigneeId: 'someone' }),
        issue('PAY-4'),
      ],
    });
    expect(standup.blockers.map((l) => [l.issueKey, l.said])).toEqual([
      ['PAY-2', 'In Blocked'],
      ['PAY-1', 'Blocked by PAY-40'],
    ]);
    expect(standup.today.map((l) => l.issueKey)).toEqual(['PAY-4']);
  });

  it('says why there is nothing to report', () => {
    const standup = plan({
      signals: [signal('2026-10-30', 10, 'comment', 'PAY-1')],
      issues: [issue('PAY-1', { status: status('Done', 'done') })],
    });
    expect(standup.empty).toMatch(/^No activity since /);
    expect(standupMarkdown(standup)).toBe(standup.empty);
    expect(plan({}).empty).toBe('No activity in the last 14 days');
  });

  it('gives the same notes for the same input', () => {
    const input: Partial<StandupInput> = {
      signals: [
        signal(FRIDAY, 9, 'comment', 'PAY-1'),
        signal(FRIDAY, 9, 'comment', 'PAY-2'),
      ],
      issues: [issue('PAY-1'), issue('PAY-2', { blockedBy: ['PAY-9'] })],
    };
    expect(plan(input)).toEqual(plan(input));
  });
});

describe('standupMarkdown', () => {
  it('writes each section, None when empty', () => {
    const standup = plan({
      signals: [
        signal(FRIDAY, 9, 'commit', 'PAY-1', {
          commit: { repo: 'web', sha: 'a', branch: 'feature/PAY-1' },
        }),
        signal(FRIDAY, 10, 'worklog', 'PAY-1', { seconds: 5400 }),
      ],
      issues: [issue('PAY-1')],
    });
    expect(standupMarkdown(standup)).toBe(
      [
        '**Friday**',
        '- Worked on: PAY-1 Summary of PAY-1 · 1h 30m',
        '',
        '**Today**',
        '- In progress: PAY-1 Summary of PAY-1',
        '',
        '**Blockers**',
        '- None',
      ].join('\n'),
    );
  });

  it('says which lines block others, until they’re done', () => {
    const standup = plan({
      issues: [issue('PAY-1', { blocks: ['PAY-9', 'PAY-10'] })],
    });
    expect(standup.today[0].blocks).toEqual(['PAY-9', 'PAY-10']);
    expect(standupMarkdown(standup)).toContain(
      '- In progress: PAY-1 Summary of PAY-1 · blocks PAY-9, PAY-10',
    );
  });

  it('lists all of Today', () => {
    const issues = Array.from({ length: 10 }, (_, i) => issue(`PAY-${i + 1}`));
    const standup = plan({ issues });
    expect(standup.today).toHaveLength(10);
    expect(standupMarkdown(standup)).not.toContain('more');
  });
});

describe('activityOf', () => {
  const of = (...kinds: ActivityKind[]): DraftEvidence[] =>
    kinds.map((kind, at) => ({ kind, at, label: 'x', weight: 1 }));
  const progress = status('In Progress');
  const review = status('In Review');

  it('reads a day on an issue as one thing, the first that fits', () => {
    // Done: with work on it Finished, else Closed (won't do, no longer valid).
    expect(activityOf(of('status', 'commit'), true, progress)).toBe('finished');
    expect(activityOf(of('status', 'comment'), true, progress)).toBe('closed');
    // Code or time: worked on, whatever else happened.
    expect(
      activityOf(of('commit', 'status', 'handoff', 'field'), false, review),
    ).toBe('worked');
    expect(activityOf(of('worklog'), false, progress)).toBe('worked');
    // Made it, filled it in and gave it to someone: raised it.
    expect(
      activityOf(of('created', 'field', 'handoff'), false, undefined),
    ).toBe('raised');
    expect(activityOf(of('handoff', 'comment'), false, review)).toBe(
      'handedOff',
    );
    // Moved alone: started when it now sits in In progress, else worked on.
    expect(activityOf(of('status'), false, progress)).toBe('started');
    expect(activityOf(of('status', 'comment'), false, review)).toBe('worked');
    expect(activityOf(of('comment', 'field'), false, progress)).toBe(
      'discussed',
    );
    expect(activityOf(of('assigned'), false, progress)).toBe('started');
    expect(activityOf(of('field'), false, progress)).toBe('updated');
  });

  it('marks each line, in progress and blocked ones too', () => {
    const standup = plan({
      signals: [signal(FRIDAY, 9, 'commit', 'PAY-1')],
      issues: [
        issue('PAY-1'),
        issue('PAY-2'),
        issue('PAY-3', { blockedBy: ['PAY-9'] }),
      ],
    });
    expect(standup.yesterday.map((l) => l.activity)).toEqual(['worked']);
    expect(standup.today.map((l) => [l.issueKey, l.activity])).toEqual([
      ['PAY-1', 'inProgress'],
      ['PAY-2', 'inProgress'],
    ]);
    expect(standup.blockers.map((l) => l.activity)).toEqual(['blocked']);
    expect(standupMarkdown(standup)).toContain(
      '- Blocked: PAY-3 Summary of PAY-3 (Blocked by PAY-9)',
    );
  });
});

describe('standupPlaces', () => {
  it('puts each issue once: Blockers, else Yesterday, else Today', () => {
    const standup = plan({
      signals: [
        signal(FRIDAY, 9, 'commit', 'PAY-1'),
        signal(FRIDAY, 10, 'commit', 'PAY-3'),
      ],
      issues: [
        issue('PAY-1'),
        issue('PAY-2'),
        issue('PAY-3', { blockedBy: ['PAY-9'] }),
      ],
    });
    const places = standupPlaces(standup);
    expect([...places].map(([key, place]) => [key, place.section])).toEqual([
      ['PAY-3', 'blockers'],
      ['PAY-1', 'yesterday'],
      ['PAY-2', 'today'],
    ]);
    // The Copy text still has PAY-1 under Today too.
    expect(standup.today.map((l) => l.issueKey)).toContain('PAY-1');
  });
});

describe('standupRailFocus', () => {
  const line = (issueKey: string) => MockStandupLine({ issueKey });
  const standup = MockStandup({
    date: MONDAY,
    previous: FRIDAY,
    carriedFrom: undefined,
    yesterday: [line('PAY-1')],
    today: [line('PAY-2')],
    blockers: [line('PAY-3')],
  });
  const none = () => null;

  it('shows the day the standup looks back at with no row selected', () => {
    expect(standupRailFocus(standup, null, none)).toEqual({
      day: FRIDAY,
      issueKey: null,
    });
    // One the standup doesn't hold: the same.
    expect(standupRailFocus(standup, 'PAY-9', none)).toEqual({
      day: FRIDAY,
      issueKey: null,
    });
  });

  it('follows the selected line to its day', () => {
    expect(standupRailFocus(standup, 'PAY-1', none)).toEqual({
      day: FRIDAY,
      issueKey: 'PAY-1',
    });
    expect(standupRailFocus(standup, 'PAY-2', none)).toEqual({
      day: MONDAY,
      issueKey: 'PAY-2',
    });
  });

  it('shows a carried line on the day it was carried from', () => {
    const carried = { ...standup, carriedFrom: '2026-11-04' };
    expect(standupRailFocus(carried, 'PAY-1', none).day).toBe('2026-11-04');
    expect(standupRailFocus(carried, null, none).day).toBe('2026-11-04');
  });

  it('shows a blocker on its latest day with signals, else the date', () => {
    const latest = (key: string, onOrBefore: string) =>
      key === 'PAY-3' && onOrBefore === MONDAY ? '2026-11-03' : null;
    expect(standupRailFocus(standup, 'PAY-3', latest)).toEqual({
      day: '2026-11-03',
      issueKey: 'PAY-3',
    });
    expect(standupRailFocus(standup, 'PAY-3', none).day).toBe(MONDAY);
  });

  it('places an issue on Blockers before Yesterday', () => {
    const both = { ...standup, blockers: [line('PAY-1')] };
    expect(standupRailFocus(both, 'PAY-1', () => '2026-11-02').day).toBe(
      '2026-11-02',
    );
  });
});
