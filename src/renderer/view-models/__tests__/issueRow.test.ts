import { describe, expect, it } from 'vitest';
import {
  MockIssue,
  MockIssueSearchResult,
  MockIssueStatus,
  MockRelatedIssue,
} from '../../../test/mocks/models.mock';
import {
  releaseGroupOpen,
  blockingView,
  dueView,
  issueRowBase,
  relatedView,
  quietGroup,
  toViewItem,
  unclaimedGroup,
} from '../issueRow';
import { goneQuiet, unclaimed } from '../../../shared/projects';
import { WORK_WEEK } from '../../../shared/calendar';
import { issueRowFields } from '../paletteIssueRows';

const status = MockIssueStatus({ name: 'Ready to test - DEV' });

describe('issueRowBase', () => {
  it('draws an issue’s key, type, summary and status', () => {
    const issue = MockIssue({
      key: 'A-1',
      type: 'Bug',
      summary: 'Crash',
      status,
    });
    expect(issueRowBase(issue)).toEqual({
      key: 'A-1',
      type: { kind: 'bug', name: 'Bug' },
      summary: 'Crash',
      status: expect.any(String),
      statusName: 'Ready to test - DEV',
    });
  });

  it('has no type icon for an issue without a type', () => {
    const link = MockRelatedIssue({ type: undefined });
    expect(issueRowBase(link).type).toBeUndefined();
  });
});

describe('each place’s row, from the same base', () => {
  const issue = MockIssue({
    key: 'A-1',
    type: 'Story',
    summary: 'Ship',
    status,
  });
  const base = issueRowBase(issue);

  it('a list row names the key and summary its own way', () => {
    expect(toViewItem(issue, issue.updatedAt)).toMatchObject({
      issueKey: 'A-1',
      title: 'Ship',
      type: base.type,
      status: base.status,
      statusName: base.statusName,
    });
  });

  it('a palette row labels it by its summary', () => {
    const hit = MockIssueSearchResult({ ...issue });
    expect(issueRowFields(hit)).toMatchObject({
      issueKey: 'A-1',
      label: 'Ship',
      type: base.type,
      status: base.status,
    });
  });

  it('a rail row keeps its key and summary, without the status name', () => {
    expect(relatedView(issue)).toEqual({
      key: 'A-1',
      summary: 'Ship',
      type: base.type,
      status: base.status,
    });
  });
});

describe('unclaimed', () => {
  const open = MockIssueStatus({ category: 'indeterminate' });
  const issue = (over = {}) =>
    MockIssue({
      type: 'Story',
      status: open,
      assigneeId: undefined,
      epic: undefined,
      parent: undefined,
      ...over,
    });

  it('takes open work with nobody on it and no epic', () => {
    expect(unclaimed(issue())).toBe(true);
    expect(unclaimed(issue({ assigneeId: 'sam' }))).toBe(false);
    expect(unclaimed(issue({ epic: { key: 'A-1', summary: 'E' } }))).toBe(
      false,
    );
    expect(unclaimed(issue({ parent: { key: 'A-2', summary: 'P' } }))).toBe(
      false,
    );
    expect(unclaimed(issue({ type: 'Epic' }))).toBe(false);
    expect(
      unclaimed(issue({ status: MockIssueStatus({ category: 'done' }) })),
    ).toBe(false);
  });

  it('pins them in a group of the project’s own, with the oldest’s age', () => {
    const now = Date.parse('2026-11-04T12:00:00Z');
    const day = 24 * 60 * 60 * 1000;
    const [group] = unclaimedGroup(
      'NW',
      [
        issue({ key: 'NW-1', createdAt: now - 3 * day }),
        issue({ key: 'NW-2', createdAt: now - 2 * day }),
      ],
      now,
    );
    expect(group.id).toBe('unclaimed:NW');
    expect(group.issues.map((item) => item.issueKey)).toEqual(['NW-1', 'NW-2']);
    expect(group.detail).toBe('no assignee and no epic · oldest 3d');
    expect(unclaimedGroup('NW', [], now)).toEqual([]);
  });
});

describe('gone quiet', () => {
  const open = MockIssueStatus({ category: 'new' });
  // Wednesday 4 Nov 2026, noon.
  const now = new Date(2026, 10, 4, 12).getTime();
  const day = 24 * 60 * 60 * 1000;
  const calendar = { workingDays: WORK_WEEK, daysOff: [] };
  const issue = (over = {}) =>
    MockIssue({
      type: 'Story',
      status: open,
      assigneeId: 'sam',
      epic: { key: 'A-1', summary: 'E' },
      parent: undefined,
      // 13 weeks: 65 working days.
      updatedAt: now - 91 * day,
      ...over,
    });

  it('takes open work nobody has updated in over 60 working days, whoever has it', () => {
    expect(goneQuiet(issue(), now, calendar)).toBe(true);
    expect(goneQuiet(issue({ assigneeId: undefined }), now, calendar)).toBe(
      true,
    );
    // 12 weeks: 60 working days, not more.
    expect(goneQuiet(issue({ updatedAt: now - 84 * day }), now, calendar)).toBe(
      false,
    );
    expect(goneQuiet(issue({ type: 'Epic' }), now, calendar)).toBe(false);
    expect(
      goneQuiet(
        issue({ status: MockIssueStatus({ category: 'done' }) }),
        now,
        calendar,
      ),
    ).toBe(false);
  });

  it('lets go of one picked up: a status or assignee change on its way to Jira', () => {
    const pending = { pending: true };
    expect(
      goneQuiet(issue({ pendingFields: { assignee: pending } }), now, calendar),
    ).toBe(false);
    expect(
      goneQuiet(issue({ pendingFields: { status: pending } }), now, calendar),
    ).toBe(false);
    // Refused by Jira: nothing changed after all.
    expect(
      goneQuiet(
        issue({ pendingFields: { assignee: { syncError: 'No' } } }),
        now,
        calendar,
      ),
    ).toBe(true);
  });

  it('leaves Unclaimed’s to Unclaimed', () => {
    const nobody = issue({ assigneeId: undefined, epic: undefined });
    expect(unclaimed(nobody)).toBe(true);
    expect(goneQuiet(nobody, now, calendar)).toBe(false);
  });

  it('counts working days on the rules’ calendar: days off aren’t quiet', () => {
    // 64 working days, 5 of them off: 59.
    const updatedAt = now - 90 * day;
    expect(goneQuiet(issue({ updatedAt }), now, calendar)).toBe(true);
    const daysOff = [{ start: '2026-10-05', end: '2026-10-09' }];
    expect(goneQuiet(issue({ updatedAt }), now, { ...calendar, daysOff })).toBe(
      false,
    );
  });

  it('pins them in a group of the project’s own, with the least recently updated’s age', () => {
    const [group] = quietGroup(
      'NW',
      [
        issue({ key: 'NW-1', updatedAt: now - 100 * day }),
        issue({ key: 'NW-2', updatedAt: now - 240 * day }),
      ],
      now,
    );
    expect(group.id).toBe('quiet:NW');
    expect(group.title).toBe('Gone quiet');
    expect(group.issues.map((item) => item.issueKey)).toEqual(['NW-1', 'NW-2']);
    expect(group.detail).toMatch(
      /^untouched 60\+ working days · oldest \d+mo$/,
    );
    expect(quietGroup('NW', [], now)).toEqual([]);
  });
});

describe('the Blocks pill', () => {
  it('names the one issue it blocks, else how many; every one in its tooltip', () => {
    expect(blockingView(['NW-212'])).toEqual({
      label: 'Blocks NW-212',
      title: 'Blocks NW-212',
    });
    expect(blockingView(['NW-212', 'NW-226'])).toEqual({
      label: 'Blocks 2',
      title: 'Blocks NW-212, NW-226',
    });
    expect(blockingView([])).toBeUndefined();
    expect(blockingView(undefined)).toBeUndefined();
  });
});

describe('releaseGroupOpen', () => {
  it('opens a release’s group as its page, and nothing else', () => {
    const opened: string[] = [];
    const open = (name: string) => opened.push(name);
    const { open: release } = releaseGroupOpen(
      { id: 'release:#4.2', title: '4.2' },
      open,
    );
    expect(release?.label).toBe('Open 4.2');
    release?.onOpen();
    expect(opened).toEqual(['4.2']);
    expect(
      releaseGroupOpen({ id: 'release:none', title: 'No release' }, open),
    ).toEqual({});
    expect(
      releaseGroupOpen({ id: 'status:todo', title: 'To Do' }, open),
    ).toEqual({});
  });
});

describe("a row's priority, due date and changed dot", () => {
  const now = new Date(2026, 11, 7, 10).getTime();

  it('says when it is due, late once past and not done', () => {
    expect(dueView('2026-12-11', false, now)).toEqual({
      label: 'Due Fri 11',
      late: false,
    });
    expect(dueView('2026-12-03', false, now)).toEqual({
      label: 'Due Thu 3',
      late: true,
    });
    expect(dueView('2026-12-03', true, now)?.late).toBe(false);
    expect(dueView('2027-01-04', false, now)?.label).toBe('Due Mon 4 Jan 2027');
    expect(dueView(undefined, false, now)).toBeUndefined();
  });

  it('carries any priority, and the dot only when someone else changed it', () => {
    const item = toViewItem(
      MockIssue({ priority: 'Medium', changedSinceSeen: true }),
      now,
    );
    expect(item.priority).toEqual({ name: 'Medium', level: 'medium' });
    expect(item.changed).toBe(true);
    const plain = toViewItem(MockIssue({ priority: 'P1' }), now);
    expect(plain.priority).toEqual({ name: 'P1', level: undefined });
    expect(plain.changed).toBeUndefined();
  });
});
