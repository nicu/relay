// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { JiraClient } from '../client';
import { fetchInboxActivity } from '../inbox';

const move = (id: string, at: string, to: string) => ({
  id,
  created: at,
  author: { accountId: 'lead', displayName: 'Lead' },
  items: [{ field: 'status', fieldId: 'status', toString: to, to }],
});
const changes = [
  move('1', '2026-11-01T10:00:00.000Z', 'Doing'),
  move('2', '2026-11-02T10:00:00.000Z', 'Review'),
  move('3', '2026-11-03T10:00:00.000Z', 'Done'),
];

/** A Jira whose search sends the newest change only, and the rest in bulk. */
function client(asked: string[][]) {
  return {
    issueSearch: {
      searchIssues: async () => ({
        isLast: true,
        issues: [
          {
            id: '10',
            key: 'PAY-1',
            fields: { status: { statusCategory: { key: 'new' } } },
            changelog: { total: 3, histories: changes.slice(-1) },
          },
        ],
      }),
    },
    issues: {
      getBulkChangelogs: async ({
        issueIdsOrKeys,
      }: {
        issueIdsOrKeys: string[];
      }) => {
        asked.push(issueIdsOrKeys);
        return {
          issueChangeLogs: [{ issueId: '10', changeHistories: changes }],
        };
      },
    },
  } as unknown as JiraClient;
}

describe('a changelog the search cut short', () => {
  it('is read whole, so a rebuild sees every change', async () => {
    const asked: string[][] = [];
    const activity = await fetchInboxActivity(client(asked), 'me', 0, {
      rebuild: true,
    });
    expect(asked).toEqual([['10']]);
    expect(
      activity.events.filter((e) => e.type === 'status').map((e) => e.to),
    ).toEqual(['Doing', 'Review', 'Done']);
  });

  it('reads items the bulk read sends without their empty text', async () => {
    const asked: string[][] = [];
    const jira = client(asked);
    // As /changelog/bulkfetch answers: a cleared field has no toString.
    const cleared = {
      id: '4',
      created: '2026-11-04T10:00:00.000Z',
      author: { accountId: 'lead', displayName: 'Lead' },
      items: [{ field: 'description', fieldId: 'description', from: null }],
    };
    Object.assign(jira.issues, {
      getBulkChangelogs: async () => ({
        issueChangeLogs: [
          { issueId: '10', changeHistories: [...changes, cleared] },
        ],
      }),
    });
    const activity = await fetchInboxActivity(jira, 'me', 0, {
      rebuild: true,
    });
    const field = activity.events.find((e) => e.id.startsWith('h:4:'));
    expect(field?.to).toBeUndefined();
  });
});
