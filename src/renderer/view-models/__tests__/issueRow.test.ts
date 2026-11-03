import { describe, expect, it } from 'vitest';
import {
  MockIssue,
  MockIssueSearchResult,
  MockIssueStatus,
  MockRelatedIssue,
} from '../../../test/mocks/models.mock';
import { relatedOf } from '../assistantContext';
import {
  issueRowBase,
  relatedView,
  toViewItem,
  unclaimedGroup,
} from '../issueRow';
import { unclaimed } from '../../../shared/projects';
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
    expect(relatedOf(issue)).toEqual({ ...relatedView(issue), relation: '' });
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
