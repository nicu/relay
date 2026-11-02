import { describe, expect, it } from 'vitest';
import {
  MockIssue,
  MockIssueSearchResult,
  MockIssueStatus,
  MockRelatedIssue,
} from '../../../test/mocks/models.mock';
import { relatedOf } from '../assistantContext';
import { issueRowBase, relatedView, toViewItem } from '../issueRow';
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
