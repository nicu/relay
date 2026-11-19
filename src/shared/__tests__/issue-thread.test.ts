import { describe, expect, it } from 'vitest';
import { MockInboxEvent } from '../../test/mocks/inbox.mock';
import {
  MockIssueComment,
  MockIssueWorklog,
  MockPerson,
} from '../../test/mocks/models.mock';
import { MockFieldAssistantEvent } from '../../test/mocks/src/shared/field-suggestions.mock';
import type { IssueComment } from '../data/models';
import {
  activityIsNew,
  commentIsNew,
  composerPlaceholder,
  detailsMessage,
  earlierLabel,
  eventIsNew,
  isEdited,
  lastByOther,
  mergeActivity,
  noWorklogsText,
  openingTab,
  rememberTab,
  replyComment,
  replyTarget,
  threadFocus,
  threadOrder,
  threadStart,
  worklogSummary,
} from '../issue-thread';

describe('mergeActivity', () => {
  it('merges Jira’s history and the Assistant’s work, oldest first', () => {
    const history = [MockInboxEvent({ at: 1 }), MockInboxEvent({ at: 3 })];
    const assistant = [MockFieldAssistantEvent({ at: 2 })];
    expect(
      mergeActivity(history, assistant).map((item) => item.event.at),
    ).toEqual([1, 2, 3]);
  });

  it('keeps the history as it is without the Assistant', () => {
    const history = [MockInboxEvent({ at: 5 }), MockInboxEvent({ at: 1 })];
    expect(mergeActivity(history, []).map((item) => item.event.at)).toEqual([
      5, 1,
    ]);
  });
});

describe('where a panel opens', () => {
  it('opens on the tab last chosen on the issue, unless something put it in Inbox', () => {
    expect(openingTab(threadFocus(undefined), undefined, 'worklogs')).toBe(
      'worklogs',
    );
    const comment = threadFocus(
      MockInboxEvent({ id: 'c:42', type: 'comment' }),
    );
    expect(openingTab(comment, undefined, 'worklogs')).toBe('comments');
  });

  it('remembers the last tab of the latest issues, the oldest forgotten', () => {
    let tabs = rememberTab({}, 'A-1', 'comments', 2);
    tabs = rememberTab(tabs, 'A-2', 'activity', 2);
    tabs = rememberTab(tabs, 'A-1', 'worklogs', 2);
    tabs = rememberTab(tabs, 'A-3', 'comments', 2);
    expect(tabs).toEqual({ 'A-1': 'worklogs', 'A-3': 'comments' });
  });

  it('opens at a comment on Comments', () => {
    const focus = threadFocus(MockInboxEvent({ id: 'c:42', type: 'comment' }));
    expect(focus).toEqual({ comment: '42', change: null });
    expect(openingTab(focus, 'worklogs')).toBe('comments');
  });

  it('opens at any other change on Activity', () => {
    const focus = threadFocus(MockInboxEvent({ id: 'e1', type: 'field' }));
    expect(focus).toEqual({ comment: null, change: 'e1' });
    expect(openingTab(focus)).toBe('activity');
  });

  it('opens where it was asked to, else on Comments', () => {
    const focus = threadFocus(undefined);
    expect(openingTab(focus, 'activity')).toBe('activity');
    expect(openingTab(focus)).toBe('comments');
  });
});

describe('isEdited', () => {
  it('counts a comment changed a minute or more after posting', () => {
    expect(
      isEdited(MockIssueComment({ createdAt: 0, updatedAt: 59_999 })),
    ).toBe(false);
    expect(
      isEdited(MockIssueComment({ createdAt: 0, updatedAt: 60_000 })),
    ).toBe(true);
  });
});

describe('what is new', () => {
  const comment = MockIssueComment({ createdAt: 10 });

  it('marks others’ comments since you last saw it', () => {
    expect(commentIsNew(comment, 5, false)).toBe(true);
    expect(commentIsNew(comment, 15, false)).toBe(false);
  });

  it('never marks your own, or anything before it was first seen', () => {
    expect(commentIsNew(comment, 5, true)).toBe(false);
    expect(commentIsNew(comment, null, false)).toBe(false);
  });

  it('marks others’ changes only', () => {
    expect(eventIsNew(MockInboxEvent({ at: 10 }), 5)).toBe(true);
    expect(eventIsNew(MockInboxEvent({ at: 10, self: true }), 5)).toBe(false);
  });

  it('never marks the Assistant’s entries', () => {
    const event = MockFieldAssistantEvent({ at: 10 });
    expect(activityIsNew({ kind: 'assistant', event }, 5)).toBe(false);
  });
});

describe('threadStart', () => {
  it('shows a short thread whole', () => {
    expect(threadStart(50, false)).toBe(0);
  });

  it('shows the newest 50 of a long one', () => {
    expect(threadStart(80, false)).toBe(30);
  });

  it('reaches back to what must be seen', () => {
    expect(threadStart(80, false, 10, -1)).toBe(10);
  });

  it('shows it all once asked', () => {
    expect(threadStart(80, true, 10)).toBe(0);
  });
});

describe('earlierLabel', () => {
  it('counts what is left out', () => {
    expect(earlierLabel(1, 'comment')).toBe('Show 1 earlier comment');
    expect(earlierLabel(3, 'change')).toBe('Show 3 earlier changes');
  });
});

describe('threadOrder', () => {
  const row = (entry: number) => `row ${entry}`;
  const isNew = (entry: number) => entry >= 2;

  it('goes newest first unless asked', () => {
    expect(threadOrder([1, 2], false, isNew, row)).toEqual(['row 2', 'row 1']);
    expect(threadOrder([1, 2], true, isNew, row)).toEqual(['row 1', 'row 2']);
  });

  it('puts the New line on top, newest first', () => {
    expect(threadOrder([1, 2, 3], false, isNew, row, 'new')).toEqual([
      'new',
      'row 3',
      'row 2',
      'row 1',
    ]);
  });

  it('puts the New line before the first new one, oldest first', () => {
    expect(threadOrder([1, 2, 3], true, isNew, row, 'new')).toEqual([
      'row 1',
      'new',
      'row 2',
      'row 3',
    ]);
  });

  it('has no New line with nothing new, oldest first', () => {
    expect(threadOrder([1], true, isNew, row, 'new')).toEqual(['row 1']);
  });
});

describe('worklogSummary', () => {
  const me = MockPerson({ id: 'me' });
  const other = MockPerson({ id: 'other' });
  const mine = (worklog: { author?: { id: string } }) =>
    worklog.author?.id === 'me';

  it('says what is logged and what is yours', () => {
    const worklogs = [
      MockIssueWorklog({ seconds: 3600, author: me }),
      MockIssueWorklog({ seconds: 7200, author: other }),
    ];
    expect(worklogSummary(worklogs, mine)).toBe('3h logged · 1h by you');
  });

  it('leaves out yours when it is all yours, or none is', () => {
    const logged = [MockIssueWorklog({ seconds: 3600, author: me })];
    expect(worklogSummary(logged, mine)).toBe('1h logged');
    expect(worklogSummary(logged, () => false)).toBe('1h logged');
  });

  it('says nothing with nothing logged', () => {
    expect(worklogSummary([], mine)).toBeUndefined();
  });
});

describe('empty and failed threads', () => {
  it('tells only mine from none at all', () => {
    expect(noWorklogsText(true)).toBe('You haven’t logged time here.');
    expect(noWorklogsText(false)).toBe('No time logged yet.');
  });

  it('gives Jira’s reason when there is one', () => {
    expect(detailsMessage('Forbidden')).toBe(
      'Couldn’t load it from Jira: Forbidden',
    );
    expect(detailsMessage(undefined)).toBe(
      'Loads from Jira once it’s reachable.',
    );
  });
});

describe('replying', () => {
  const ana = MockPerson({ id: 'ana', name: 'Ana Pop' });
  const me = MockPerson({ id: 'me', name: 'Me' });
  const theirs = MockIssueComment({ id: '1', author: ana });
  const yours = MockIssueComment({ id: '2', author: me });
  const comments = [theirs, yours];
  const mine = (comment: IssueComment) => comment.author?.id === 'me';

  it('finds the last comment by someone else', () => {
    expect(lastByOther(comments, mine)).toBe(theirs);
    expect(lastByOther([yours], mine)).toBeUndefined();
  });

  it('answers the comment named, else that last one', () => {
    expect(replyComment(comments, '2', mine)).toBe(yours);
    expect(replyComment(comments, null, mine)).toBe(theirs);
    expect(replyComment(comments, 'gone', mine)).toBeUndefined();
  });

  it('mentions the author by first name', () => {
    expect(replyTarget(theirs, false)).toEqual({ to: 'Ana', author: ana });
  });

  it('mentions nobody on your own comment', () => {
    expect(replyTarget(yours, true)).toEqual({ to: 'your comment' });
  });

  it('copes with a comment by nobody known', () => {
    const anonymous = MockIssueComment({ author: undefined });
    expect(replyTarget(anonymous, false).to).toBe('this comment');
  });
});

describe('composerPlaceholder', () => {
  it('says whom it replies to first', () => {
    expect(composerPlaceholder('A-1', 'Ana', 'Bo Lee')).toBe(
      'Replying to Ana…',
    );
  });

  it('offers to reply to the last person', () => {
    expect(composerPlaceholder('A-1', undefined, 'Bo Lee')).toBe(
      'Reply to Bo…',
    );
  });

  it('else comments on the issue', () => {
    expect(composerPlaceholder('A-1', undefined, undefined)).toBe(
      'Comment on A-1…',
    );
  });
});
