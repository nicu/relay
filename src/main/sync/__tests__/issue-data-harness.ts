import { ApiError } from 'jira.js/core';
import { NO_ARRANGEMENT } from '../../../shared/projects';
import { onWritten } from '../../db/tables';
import { vi } from 'vitest';
import type { TopicSyncStatus } from '../../../shared/data/sync';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { StoreId, StoreMap } from '../../../shared/stores';
import { testDatabase } from '../../../test/db';
import { fakeErrors } from '../../../test/errors';
import { createIssueData } from '../../data/issue-data';
import { createSettings } from '../../db/settings';
import type { JiraClient } from '../../jira';
import type { Stores } from '../deps';

/** A store hub with no windows behind it. */
export function fakeStores(initial: Partial<StoreMap> = {}): Stores {
  const values = new Map<StoreId, unknown>(
    Object.entries({
      'app.preferences': DEFAULT_PREFERENCES,
      'jira.connection': { status: 'connected' },
      'jira.projects': [],
      'projects.arrangement': NO_ARRANGEMENT,
      'app.page': null,
      'app.toast': null,
      ...initial,
    }) as [StoreId, unknown][],
  );
  const listeners = new Set<(id: StoreId, value: never) => void>();
  return {
    define: (id, value) => void values.set(id, value),
    get: <K extends StoreId>(id: K) => values.get(id) as StoreMap[K],
    set(id, value) {
      values.set(id, value);
      for (const listener of listeners) listener(id, value as never);
    },
    subscribe(listener) {
      listeners.add(listener as never);
      return () => listeners.delete(listener as never);
    },
  };
}

/** A search result as Jira sends it. */
export const issueDto = (
  key: string,
  fields: Record<string, unknown> = {},
) => ({
  id: key.replace(/\D/g, ''),
  key,
  fields: {
    summary: `${key} summary`,
    status: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
    issuetype: { name: 'Task' },
    project: { key: key.split('-')[0] },
    created: '2026-10-01T10:00:00.000+0000',
    updated: '2026-10-02T10:00:00.000+0000',
    ...fields,
  },
});

/** Jira's answer to a query it won't run. */
export const refused = (status: number, message: string) =>
  new ApiError(message, status, 'Refused', { errorMessages: [message] });

export type IssueDto = ReturnType<typeof issueDto>;

/** Jira at the edge: only what the sync asks of it, each ask counted. */
export function fakeJira() {
  const answers = {
    /** What a JQL search finds. */
    search: (_jql: string): IssueDto[] | Promise<IssueDto[]> => [],
    /** What a bulk fetch finds (a details read). */
    bulk: (keys: string[]): IssueDto[] => keys.map((key) => issueDto(key)),
    projects: [] as { key: string; name: string }[],
    fields: [] as { id: string; name: string; custom?: boolean }[],
    priorities: [{ id: '1', name: 'High' }],
    users: [] as Record<string, unknown>[],
  };
  const searchIssues = vi.fn(async ({ jql }: { jql: string }) => ({
    issues: await answers.search(jql),
    isLast: true,
  }));
  const bulkFetchIssues = vi.fn(
    async ({ issueIdsOrKeys }: { issueIdsOrKeys: string[] }) => ({
      issues: answers.bulk(issueIdsOrKeys),
    }),
  );
  const getIssue = vi.fn(async (): Promise<unknown> => ({ transitions: [] }));
  const getFields = vi.fn(async () => answers.fields);
  // Raw requests (remote links, development, edit screens), by URL.
  const sendRequest = vi.fn(
    async (_request: { url: string }): Promise<unknown> => ({}),
  );
  /** How many raw requests asked for this path's end (`/remotelink`). */
  const rawAsked = (path: string) =>
    sendRequest.mock.calls.filter(([request]) => request.url.endsWith(path))
      .length;
  const searchPriorities = vi.fn(async () => ({ values: answers.priorities }));
  const searchProjects = vi.fn(async () => ({
    values: answers.projects,
    isLast: true,
  }));
  const client = {
    issueSearch: { searchIssues },
    issueFields: { getFields },
    issuePriorities: { searchPriorities },
    issueLinkTypes: {
      getIssueLinkTypes: async () => ({ issueLinkTypes: [] }),
    },
    projects: { searchProjects },
    issues: { bulkFetchIssues, getIssue },
    issueRemoteLinks: { getRemoteIssueLinks: async () => [] },
    userSearch: { findUsers: async () => answers.users },
    sendRequest,
  } as unknown as JiraClient;
  return {
    client,
    answers,
    searchIssues,
    bulkFetchIssues,
    getIssue,
    getFields,
    sendRequest,
    rawAsked,
    searchPriorities,
    searchProjects,
  };
}

/** The issue data composed as the app does, on a real schema, with no host. */
export function issueHarness({
  stores = fakeStores(),
  jira = fakeJira(),
  db = testDatabase(),
}: {
  stores?: Stores;
  jira?: ReturnType<typeof fakeJira>;
  db?: ReturnType<typeof testDatabase>;
} = {}) {
  const net = { online: true, connected: true };
  /** What each committed write wrote, by table, as windows hear it. */
  const announced: string[][] = [];
  onWritten(db, null, (tables) => void announced.push(tables));
  const statuses: TopicSyncStatus[] = [];
  const settings = createSettings(db);
  const errors = fakeErrors();
  const composed = createIssueData({
    db,
    settings,
    stores,
    client: () => (net.connected ? jira.client : null),
    host: {
      online: () => net.online,
      announceStatus: (status) => statuses.push(status),
    },
    errors,
  });
  return {
    ...composed,
    db,
    settings,
    stores,
    jira,
    net,
    announced,
    statuses,
    errors,
    keys: (list: Parameters<typeof composed.data.issues.list>[0]) =>
      composed.data.issues
        .list(list)
        .map((issue) => issue.key)
        .sort(),
  };
}
