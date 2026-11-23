// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { runJql } from '../../../../e2e/fake-jira/jql';
import { changedIssuesJql } from '../../../shared/involvement';
import type { JiraClient } from '../client';
import { fetchInboxActivity, fetchOwnActivity } from '../inbox';

// The e2e fake reads the app's JQL and nothing else: what a sync sends
// between full passes is in it, or every such sync there fails.
const NOW = new Date(2026, 10, 22, 12).getTime();
const issue = (key: string, minutes: number) => ({
  key,
  fields: {
    project: { key: key.split('-')[0] },
    assignee: { accountId: 'me' },
    updated: new Date(NOW - minutes * 60_000).toISOString(),
  },
  histories: [],
  comments: [],
  worklogs: [],
});
const state = {
  me: { accountId: 'me' },
  issues: new Map(
    [issue('NW-1', 1), issue('NW-2', 30)].map((one) => [one.key, one]),
  ),
} as never;
const since = NOW - 10 * 60_000;

describe('the fake Jira reads the queries of what changed', () => {
  it('the lists’', () => {
    const found = runJql(state, changedIssuesJql(['"NW"'], since), NOW);
    expect(found.map((one) => one.key)).toEqual(['NW-1']);
  });

  it('Inbox’s and Activity’s', async () => {
    const found: string[][] = [];
    const client = {
      issueSearch: {
        searchIssues: async ({ jql }: { jql: string }) => {
          found.push(runJql(state, jql, NOW).map((one) => one.key));
          return { issues: [], isLast: true };
        },
      },
    } as unknown as JiraClient;
    await fetchInboxActivity(client, 'me', since, {
      keepDays: 30,
      changed: { linking: [] },
    });
    await fetchOwnActivity(client, 'me', since, undefined, { changed: true });
    expect(found[0]).toEqual(['NW-1']);
    expect(found).toHaveLength(2);
  });
});
