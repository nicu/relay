import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import { WORK_WEEK } from '../calendar';
import { authorMatcher, matchAuthors } from '../code-authors';
import type { Issue } from '../data/models';
import {
  waitingOn,
  waitingReason,
  type PersonActivity,
  type WaitingInput,
  type WaitingIssue,
} from '../waiting';

// Friday 13 Nov 2026, noon.
const NOW = new Date(2026, 10, 13, 12).getTime();
const DAY = 86_400_000;
const calendar = { workingDays: WORK_WEEK, daysOff: [] };
const ANA = { id: 'ana', name: 'Ana Pop' };
const ME = { id: 'me', name: 'Alex Morgan' };

const REVIEW = MockIssueStatus({
  name: 'In Review',
  category: 'indeterminate',
});
const OPEN = MockIssueStatus({ name: 'To Do', category: 'new' });

const waiting = (
  issue: Partial<Issue> & { blocks?: string[] },
): WaitingIssue => {
  const stored = MockIssue({ status: OPEN, ...issue });
  return {
    key: stored.key,
    summary: stored.summary,
    status: stored.status,
    ...(stored.assignee ? { assignee: stored.assignee } : {}),
    ...(stored.blockedBy ? { blockedBy: stored.blockedBy } : {}),
    ...(issue.blocks ? { blocks: issue.blocks } : {}),
  };
};

const input = (
  issue: WaitingIssue,
  activity: Record<string, PersonActivity>,
  over: Partial<WaitingInput> = {},
): WaitingInput => ({
  issue,
  me: ME.id,
  others: new Map(),
  events: [],
  activity: (id) => activity[id] ?? {},
  calendar,
  now: NOW,
  ...over,
});

describe('waitingOn', () => {
  it('waits on the reviewer of an issue in review, quiet since their last activity', () => {
    const issue = waiting({
      key: 'NW-215',
      status: REVIEW,
      assignee: { ...ANA, isMe: false },
      blocks: ['NW-221'],
    });
    const mine = waiting({ key: 'NW-221', assignee: { ...ME, isMe: true } });
    const out = waitingOn(
      input(
        issue,
        // Monday 9 Nov's comment; Friday 6 Nov's commit.
        { ana: { comment: NOW - 4 * DAY, commit: NOW - 7 * DAY } },
        {
          others: new Map([['NW-221', mine]]),
          events: [{ type: 'status', at: NOW - 4 * DAY, to: 'In Review' }],
        },
      ),
    );
    expect(out?.why).toBe('review');
    expect(out?.person).toEqual({ ...ANA, isMe: false });
    expect(out?.quietDays).toBe(4);
    expect(out?.askedAt).toBe(NOW - 4 * DAY);
    expect(out?.blocks).toEqual([
      { key: 'NW-221', summary: mine.summary, mine: true, fixVersions: [] },
    ]);
    expect(waitingReason(out!)).toBe(
      'Waiting on Ana Pop, quiet for 4 working days',
    );
  });

  it('waits on the owner of an open blocker of yours', () => {
    const blocker = waiting({
      key: 'PLAT-88',
      assignee: { ...ANA, isMe: false },
    });
    const issue = waiting({
      key: 'NW-217',
      assignee: { ...ME, isMe: true },
      blockedBy: ['PLAT-88'],
    });
    const out = waitingOn(
      input(
        issue,
        { ana: { transition: NOW - 2 * DAY } },
        {
          others: new Map([['PLAT-88', blocker]]),
        },
      ),
    );
    expect(out?.why).toBe('blocker');
    expect(out?.issue.key).toBe('PLAT-88');
    expect(out?.quietDays).toBe(2);
  });

  it('waits on nobody: your own review, or someone with no record at all', () => {
    const own = waiting({ status: REVIEW, assignee: { ...ME, isMe: true } });
    expect(waitingOn(input(own, {}))).toBeNull();
    const unknown = waiting({
      status: REVIEW,
      assignee: { ...ANA, isMe: false },
    });
    expect(waitingOn(input(unknown, {}))).toBeNull();
  });
});

describe('code authors', () => {
  const people = [
    { id: 'ana', name: 'Ana Pop', email: 'ana@northwind.example' },
    { id: 'tom', name: 'Tom Reyes' },
    { id: 'tom2', name: 'Tom Reyes' },
    { id: 'bogdan', name: 'Bogdan Ionescu' },
  ];
  const match = authorMatcher(people);

  it('matches by exact email, else exact display name', () => {
    expect(match({ email: 'ANA@northwind.example', name: 'ana' })?.id).toBe(
      'ana',
    );
    expect(match({ name: ' bogdan  ionescu ' })?.id).toBe('bogdan');
    expect(match({ name: 'Bogdan' })).toBeNull();
  });

  it('matches nobody on a name two people share', () => {
    expect(match({ name: 'Tom Reyes' })).toBeNull();
  });

  it('adds up one person’s identities, most commits first', () => {
    const out = matchAuthors(
      [
        {
          name: 'Bogdan Ionescu',
          commits: 3,
          topFile: 'a.ts',
          topFileCommits: 2,
        },
        { email: 'ana@northwind.example', commits: 4 },
        { name: 'bogdan ionescu', email: 'b@home', commits: 2 },
        { name: 'Someone Else', commits: 9 },
      ],
      people,
    );
    expect(out.map((one) => [one.person.id, one.commits])).toEqual([
      ['bogdan', 5],
      ['ana', 4],
    ]);
  });
});
