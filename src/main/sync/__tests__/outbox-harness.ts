// The outbox on the real schema, with a fake Jira, a switch for the connection
// and a hand on the clock: what a user would see, with nothing from Electron.

import { vi } from 'vitest';
import { onWritten } from '../../db/tables';
import { ApiError } from 'jira.js';
import type { OutboxKind } from '../../../shared/data/outbox';
import type { IssueStatus } from '../../../shared/data/models';
import type { JiraAccount } from '../../../shared/jira-connection';
import { testDatabase } from '../../../test/db';
import { createIssueDetailsRepository } from '../../db/issue-details';
import { createIssueRepository, type IssueRow } from '../../db/issues';
import { createOutboxRepository, type OutboxOp } from '../../db/outbox';
import { createWorklogRepository } from '../../db/worklogs';
import type { JiraClient } from '../../jira/client';
import { Outbox } from '../outbox';

/** A Wednesday noon, local: every worklog in these tests is in its week. */
export const T0 = new Date(2026, 9, 14, 12).getTime();

export const ME: JiraAccount = { id: 'me', name: 'Me' };
export const ANA: JiraAccount = { id: 'ana', name: 'Ana' };

export const TODO: IssueStatus = { id: '1', name: 'To Do', category: 'new' };
export const DOING: IssueStatus = {
  id: '2',
  name: 'Doing',
  category: 'indeterminate',
};
export const DONE: IssueStatus = { id: '3', name: 'Done', category: 'done' };

/** Jira's answer to a refused or failed request. */
export const refused = (status: number, ...errorMessages: string[]) =>
  new ApiError(`Jira said ${status}`, status, 'Refused', { errorMessages });

/** The connection dropped mid-request. */
export class Dropped extends Error {}

/** Jira, as far as the outbox's writes reach it. */
function fakeJira() {
  /** What Jira holds, by issue: its fields, as Jira's reads return them. */
  const fields: Record<string, Record<string, unknown>> = {};
  /** What the workflow offers, by issue (`GET …?expand=transitions`). */
  const moves: Record<string, { from: string; to: IssueStatus[] }> = {};
  let nextId = 100;
  const id = () => String((nextId += 1));
  const linksOf = (key: string) =>
    ((fields[key] ??= {}).issuelinks ??= []) as unknown[];
  return {
    fields,
    moves,
    issues: {
      getIssue: vi.fn(
        async ({ issueIdOrKey: key }: { issueIdOrKey: string }) => ({
          fields: {
            ...fields[key],
            status: { id: moves[key]?.from ?? fields[key]?.status },
          },
          transitions: (moves[key]?.to ?? []).map((status) => ({
            id: `t${status.id}`,
            to: { id: status.id, name: status.name },
          })),
        }),
      ),
      editIssue: vi.fn(async (_request: unknown) => undefined),
      doTransition: vi.fn(async (_request: unknown) => undefined),
      assignIssue: vi.fn(async (_request: unknown) => undefined),
      createIssue: vi.fn(async (_request: unknown) => ({
        id: '10001',
        key: 'NW-100',
      })),
    },
    issueComments: {
      addComment: vi.fn(
        async ({ body }: { body: unknown; issueIdOrKey: string }) => ({
          id: id(),
          body,
          author: { accountId: 'me', displayName: 'Me' },
          created: new Date(T0).toISOString(),
        }),
      ),
      updateComment: vi.fn(async (_request: unknown) => undefined),
      deleteComment: vi.fn(async (_request: unknown) => undefined),
      getComments: vi.fn(
        async (_request: unknown) =>
          ({ comments: [] }) as { comments: object[] },
      ),
    },
    issueWorklogs: {
      addWorklog: vi.fn(async (request: Record<string, unknown>) => ({
        id: id(),
        timeSpentSeconds: request.timeSpentSeconds,
      })),
      updateWorklog: vi.fn(async (_request: unknown) => undefined),
      deleteWorklog: vi.fn(async (_request: unknown) => undefined),
      getIssueWorklog: vi.fn(
        async (_request: unknown) =>
          ({ worklogs: [] }) as { worklogs: object[] },
      ),
    },
    issueAttachments: {
      addAttachment: vi.fn(
        async ({
          attachments,
        }: {
          attachments: { filename: string; content: Blob };
        }) => [
          {
            id: id(),
            filename: attachments.filename,
            mimeType: attachments.content.type,
            size: attachments.content.size,
            created: new Date(T0).toISOString(),
          },
        ],
      ),
      removeAttachment: vi.fn(async (_request: unknown) => undefined),
      getAttachmentContent: vi.fn(async (_request: unknown) => undefined),
    },
    issueLinks: {
      linkIssues: vi.fn(
        async ({
          type,
          inwardIssue,
          outwardIssue,
        }: {
          type: { name: string };
          inwardIssue: { key: string };
          outwardIssue: { key: string };
        }) => {
          const linkId = id();
          linksOf(outwardIssue.key).push({
            id: linkId,
            type,
            inwardIssue,
          });
          linksOf(inwardIssue.key).push({
            id: linkId,
            type,
            outwardIssue,
          });
        },
      ),
      deleteIssueLink: vi.fn(async (_request: unknown) => undefined),
    },
    issueSearch: {
      searchIssues: vi.fn(
        async (_request: unknown) => ({ issues: [], isLast: true }) as object,
      ),
    },
  };
}

export type FakeJira = ReturnType<typeof fakeJira>;

/** Files added in the app, in memory. */
function fakeFiles() {
  const bytes = new Map<string, Uint8Array>();
  const settled: [string, string, boolean][] = [];
  return {
    bytes,
    settled,
    read: (id: string) => bytes.get(id) ?? null,
    settle(id: string, jiraId: string, image: boolean) {
      settled.push([id, jiraId, image]);
    },
  };
}

/** An issue's row as a sync stores it. */
export const issueRow = (
  key: string,
  fields: Partial<IssueRow> & { jira?: Record<string, unknown> } = {},
): IssueRow => {
  const { jira, ...columns } = fields;
  return {
    key,
    id: key.replace(/\D/g, ''),
    project_key: key.split('-')[0],
    summary: `${key} summary`,
    status_id: TODO.id,
    status_name: TODO.name,
    status_category: TODO.category,
    issue_type: 'Task',
    parent_key: null,
    parent_summary: null,
    epic_key: null,
    epic_summary: null,
    assignee_id: null,
    created_at: 1,
    updated_at: 1,
    raw: JSON.stringify({ key, fields: jira ?? {} }),
    ...columns,
  };
};

export interface HarnessOptions {
  /** Runs on the repository before the outbox starts (ops a past run left). */
  before?: (repo: ReturnType<typeof createOutboxRepository>) => void;
}

export function outboxHarness({ before }: HarnessOptions = {}) {
  const db = testDatabase();
  const repo = createOutboxRepository(db);
  const issues = createIssueRepository(db);
  const issueDetails = createIssueDetailsRepository(db);
  const worklogs = createWorklogRepository(db);
  const jira = fakeJira();
  const client = jira as unknown as JiraClient;
  const files = fakeFiles();
  const world = {
    online: true,
    signedIn: true,
    time: T0,
    site: 'https://acme.atlassian.net' as string | null,
    /** Field names custom fields have in the list of changes. */
    fieldNames: {} as Record<string, string>,
  };
  /** What happened around the pushes, in order. */
  const log: string[] = [];
  const changes: { keys: string[] }[] = [];
  /** The tables written since `written()` was last called. */
  let since = new Set<string>();
  onWritten(db, null, (tables) => {
    for (const table of tables) since.add(table);
  });
  const written = () => {
    const tables = [...since].sort();
    since = new Set();
    return tables;
  };
  const renames: [string, string][] = [];
  const discarded: string[][] = [];
  const refusals: { key: string; message: string; reason: string }[] = [];
  /** Field changes undone because the issue's screen lacks the field. */
  const offScreen: { key: string; target: string; label: string }[] = [];
  /** What the error log heard: refusals, then what became of them. */
  const errorLog: string[] = [];

  before?.(repo);
  const outbox = new Outbox({
    db,
    outbox: repo,
    issues,
    issueDetails,
    worklogs,
    client: () => (world.signedIn ? client : null),
    online: () => world.online,
    settled: async (key) => void log.push(`settled ${key}`),
    refresh: async (key) => void log.push(`refresh ${key}`),
    changed: (keys) => void changes.push({ keys }),
    isOfflineError: (error) => error instanceof Dropped,
    me: () => ME.id,
    siteUrl: () => world.site,
    files,
    renamed: (from, to) => void renames.push([from, to]),
    discarded: (keys) => void discarded.push(keys),
    moveRefused: (op, message, reason) =>
      void refusals.push({ key: op.issueKey, message, reason }),
    offScreen: (op, { label }) =>
      void offScreen.push({ key: op.issueKey, target: op.target, label }),
    refused: (op, { label, message, status }) =>
      void errorLog.push(
        `refused ${op.id} ${label}: ${message} (${status ?? '-'}, ${op.attempts})`,
      ),
    finished: (op, how) => void errorLog.push(`${how} ${op.id}`),
    fieldName: (id) => world.fieldNames[id] ?? null,
    now: () => world.time,
  });

  /** Lets the worker do all it can: nothing here waits on a real clock. */
  const flush = async () => {
    for (let turn = 0; turn < 30; turn += 1)
      await new Promise((done) => setImmediate(done));
  };

  /** Queues a change as a mutation would. */
  const write = (
    kind: OutboxKind,
    issueKey: string,
    target: string,
    payload: unknown,
    base: unknown = null,
  ) => outbox.enqueue({ issueKey, kind, target, payload, base, origin: 'app' });

  /** Puts an issue in the local rows, and says what Jira's copy holds. */
  const seed = (
    key: string,
    fields: Partial<IssueRow> & { jira?: Record<string, unknown> } = {},
  ) => {
    issues.upsertRows([issueRow(key, fields)]);
    jira.fields[key] ??= { ...fields.jira };
  };

  /** Stores an issue's details, as a first read would. */
  const seedDetails = (key: string, description_md = '') =>
    issueDetails.replace(
      { key, description_md, comments: [], attachments: [] },
      world.time,
    );

  const fieldsOf = (key: string) =>
    (
      JSON.parse(issues.row(key)?.raw ?? '{}') as {
        fields?: Record<string, unknown>;
      }
    ).fields ?? {};

  const ops = () => repo.all();
  const op = (id: number | null) => repo.get(id ?? -1) as OutboxOp;
  /** The issues the last change named. */
  const lastChange = () => changes.at(-1);

  return {
    db,
    repo,
    issues,
    issueDetails,
    worklogs,
    jira,
    files,
    world,
    log,
    changes,
    renames,
    discarded,
    refusals,
    offScreen,
    errorLog,
    outbox,
    flush,
    write,
    seed,
    seedDetails,
    fieldsOf,
    ops,
    op,
    lastChange,
    written,
  };
}

export type Harness = ReturnType<typeof outboxHarness>;
