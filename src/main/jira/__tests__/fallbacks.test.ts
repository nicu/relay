// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { refused } from '../../sync/__tests__/issue-data-harness';
import type { JiraClient } from '../client';
import { fetchInboxActivity, fetchOwnActivity } from '../inbox';
import { fetchPriorities } from '../issue-edits';
import { fetchOpenSprints } from '../sprints';

// A second request is for what Jira refused, never for a failure.
const PASSING = [429, 500, 503];

function clientFailing(status: number) {
  const fail = async () => {
    throw refused(status, 'No');
  };
  const searchIssues = vi.fn(fail);
  const sendRequest = vi.fn(fail);
  const searchPriorities = vi.fn(fail);
  const client = {
    issueSearch: { searchIssues },
    issuePriorities: { searchPriorities },
    sendRequest,
  } as unknown as JiraClient;
  return { client, searchIssues, sendRequest, searchPriorities };
}

describe.each(PASSING)('a %i isn’t tried again another way', (status) => {
  it('by own activity', async () => {
    const { client, searchIssues } = clientFailing(status);
    await fetchOwnActivity(client, 'me', 0).catch(() => null);
    expect(searchIssues).toHaveBeenCalledTimes(1);
  });

  it('by sprints', async () => {
    const { client, searchIssues } = clientFailing(status);
    await fetchOpenSprints(client, 'NW', 'customfield_1').catch(() => null);
    expect(searchIssues).not.toHaveBeenCalled();
  });

  it('by priorities', async () => {
    const { client, sendRequest } = clientFailing(status);
    await fetchPriorities(client).catch(() => null);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('by mentions', async () => {
    const { client, searchIssues } = clientFailing(status);
    searchIssues.mockImplementationOnce(
      async () => ({ issues: [], isLast: true }) as never,
    );
    await fetchInboxActivity(client, 'me', 0, {
      keepDays: 30,
      mentions: {
        known: new Set(),
        richFields: [{ id: 'customfield_2', name: 'Steps' }],
      },
    }).catch(() => null);
    expect(searchIssues).toHaveBeenCalledTimes(2);
  });
});
