import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import { parseIsoDate } from '../calendar';
import {
  issueTimes,
  issueTimesText,
  issueTimesTimeline,
  type IssueHistoryEvent,
} from '../issue-times';

const at = (day: string, hour = 12) =>
  parseIsoDate(day).getTime() + hour * 3_600_000;

const STATUSES = [
  MockIssueStatus({ id: '1', name: 'To Do', category: 'new' }),
  MockIssueStatus({ id: '3', name: 'In Progress', category: 'indeterminate' }),
  MockIssueStatus({ id: '4', name: 'In Review', category: 'indeterminate' }),
  MockIssueStatus({ id: '5', name: 'Done', category: 'done' }),
];
const TODO = STATUSES[0];
const DOING = STATUSES[1];
const DONE = STATUSES[3];
const ME = 'me';

const moved = (day: string, to: (typeof STATUSES)[number]) =>
  ({
    type: 'status',
    at: at(day),
    toId: to.id,
    to: to.name,
  }) satisfies IssueHistoryEvent;
const assigned = (day: string): IssueHistoryEvent => ({
  type: 'assigned',
  at: at(day),
});
const handedOff = (day: string): IssueHistoryEvent => ({
  type: 'field',
  field: 'assignee',
  at: at(day),
});

describe('issueTimes', () => {
  it('reads the latest assignment to the user and the first move into progress', () => {
    const times = issueTimes({
      issue: MockIssue({ assigneeId: ME, status: DOING }),
      events: [
        moved('2026-10-28', DOING),
        assigned('2026-10-20'),
        moved('2026-10-30', TODO),
        assigned('2026-10-26'),
        moved('2026-11-02', DOING),
      ],
      statuses: STATUSES,
      me: ME,
    });
    expect(times).toEqual({
      assignedAt: at('2026-10-26'),
      startedAt: at('2026-10-28'),
    });
  });

  it('counts a status by its name when its id isn’t among the project’s', () => {
    const times = issueTimes({
      issue: MockIssue({ assigneeId: ME, status: DOING }),
      events: [{ type: 'status', at: at('2026-11-02'), to: 'in progress' }],
      statuses: STATUSES,
      me: ME,
    });
    expect(times.startedAt).toBe(at('2026-11-02'));
  });

  it('takes its creation when it’s the user’s and no assignment is stored', () => {
    const createdAt = at('2026-10-01');
    expect(
      issueTimes({
        issue: MockIssue({ assigneeId: ME, status: TODO, createdAt }),
        events: [],
        statuses: STATUSES,
        me: ME,
      }),
    ).toEqual({ assignedAt: createdAt, sinceCreated: true });
  });

  it('knows no assignment once someone else held it and none to the user is stored', () => {
    expect(
      issueTimes({
        issue: MockIssue({ assigneeId: ME, status: TODO }),
        events: [handedOff('2026-10-05')],
        statuses: STATUSES,
        me: ME,
      }).assignedAt,
    ).toBeUndefined();
  });

  it('ends at the last move into Done while it’s done, else its last update', () => {
    const issue = MockIssue({
      assigneeId: ME,
      status: DONE,
      updatedAt: at('2026-11-05'),
    });
    const events = [
      assigned('2026-10-20'),
      moved('2026-10-22', DOING),
      moved('2026-10-25', DONE),
      moved('2026-10-27', DOING),
      moved('2026-11-01', DONE),
    ];
    expect(
      issueTimes({ issue, events, statuses: STATUSES, me: ME }).doneAt,
    ).toBe(at('2026-11-01'));
    expect(
      issueTimes({
        issue,
        events: [assigned('2026-10-20')],
        statuses: STATUSES,
        me: ME,
      }).doneAt,
    ).toBe(at('2026-11-05'));
  });

  it('notes the hand-off after the assignment of one no longer the user’s', () => {
    const times = issueTimes({
      issue: MockIssue({ assigneeId: 'anna', status: DOING }),
      events: [
        handedOff('2026-10-01'),
        assigned('2026-10-20'),
        handedOff('2026-10-29'),
      ],
      statuses: STATUSES,
      me: ME,
    });
    expect(times).toMatchObject({
      assignedAt: at('2026-10-20'),
      handedOffAt: at('2026-10-29'),
    });
  });

  it('gives the same times for the same events in any order', () => {
    const events = [
      assigned('2026-10-20'),
      moved('2026-10-22', DOING),
      assigned('2026-10-24'),
    ];
    const input = {
      issue: MockIssue({ assigneeId: ME, status: DOING }),
      statuses: STATUSES,
      me: ME,
    };
    expect(issueTimes({ ...input, events })).toEqual(
      issueTimes({ ...input, events: [...events].reverse() }),
    );
  });
});

describe('issueTimesText', () => {
  const now = at('2026-11-07');

  it('says how long ago it was assigned and how long it has been in progress', () => {
    expect(
      issueTimesText(
        { assignedAt: at('2026-10-26'), startedAt: at('2026-11-02') },
        now,
      ),
    ).toBe('Assigned 12 days ago · in progress for 5 days');
  });

  it('says not started, today, yesterday and created', () => {
    expect(issueTimesText({ assignedAt: at('2026-11-07', 9) }, now)).toBe(
      'Assigned today · not started',
    );
    expect(
      issueTimesText(
        {
          assignedAt: at('2026-11-01'),
          sinceCreated: true,
          startedAt: at('2026-11-07', 8),
        },
        now,
      ),
    ).toBe('Yours since created 6 days ago · in progress since today');
    expect(
      issueTimesText(
        { assignedAt: at('2026-11-06'), startedAt: at('2026-11-06') },
        now,
      ),
    ).toBe('Assigned yesterday · in progress for 1 day');
  });

  it('says when it was done and handed off, and when it was never theirs', () => {
    expect(
      issueTimesText(
        {
          assignedAt: at('2026-10-20'),
          startedAt: at('2026-10-22'),
          doneAt: at('2026-11-05'),
        },
        now,
      ),
    ).toBe('Assigned 18 days ago · done 2 days ago, after 14 days in progress');
    expect(
      issueTimesText(
        { assignedAt: at('2026-10-20'), handedOffAt: at('2026-11-06') },
        now,
      ),
    ).toBe('Assigned 18 days ago · not started · handed off yesterday');
    expect(issueTimesText({}, now)).toBe('Not assigned to you · not started');
  });
});

describe('issueTimesTimeline', () => {
  // Saturday 7 November 2026, weeks from Monday.
  const now = at('2026-11-07');

  it('spans the weeks from the earliest assignment to today’s', () => {
    const timeline = issueTimesTimeline(
      [
        { key: 'A-1', status: DOING },
        { key: 'A-2', status: TODO },
      ],
      {
        'A-1': { assignedAt: at('2026-10-19'), startedAt: at('2026-10-26') },
        'A-2': { assignedAt: at('2026-11-03') },
      },
      { now, weekStartsOn: 1 },
    );
    expect(timeline.weeks.map((week) => week.day)).toEqual([
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
    ]);
    const a1 = timeline.rows['A-1'];
    expect(a1.bar?.from).toBe(0);
    // To the end of today: Saturday of the last week, 20 of 21 days.
    expect(a1.bar?.to).toBeCloseTo(20 / 21);
    expect(a1.started).toBeCloseTo(7.5 / 21);
    expect(a1.bar?.tone).toBe('sel');
    expect(a1.text).toBe('Assigned 19 days ago · in progress for 12 days');
    // The app's ages, as Jira's: from an earlier month, months.
    expect(a1.age).toBe('1mo');
    expect(timeline.rows['A-2'].bar?.from).toBeCloseTo(15 / 21);
    expect(timeline.today).toBeCloseTo(19.5 / 21);
  });

  it('ends a done issue’s bar on its day, and draws none for one never the user’s', () => {
    const timeline = issueTimesTimeline(
      [
        { key: 'A-1', status: DONE },
        { key: 'A-2', status: DOING },
      ],
      {
        'A-1': { assignedAt: at('2026-11-02'), doneAt: at('2026-11-04') },
        'A-2': { startedAt: at('2026-11-03') },
      },
      { now, weekStartsOn: 1 },
    );
    expect(timeline.weeks).toHaveLength(1);
    expect(timeline.rows['A-1'].bar).toMatchObject({
      from: 0,
      to: 3 / 7,
      tone: 'ok',
    });
    expect(timeline.rows['A-2'].bar).toBeUndefined();
    expect(timeline.rows['A-2'].started).toBeCloseTo(1.5 / 7);
  });
});
