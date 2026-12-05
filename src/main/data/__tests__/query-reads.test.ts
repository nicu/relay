// @vitest-environment node
// What each query reads (docs/plans/foundations.md › Phase 4): every query
// runs on the demo's data, SQLite's authorizer naming each table its
// statements read (db/tables.ts), and its definition's `reads` must name
// them all, or a write to one wouldn't refresh it. A query with no case
// here fails: one the demo doesn't run could read anything.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';
import {
  QUERY_DEFINITIONS,
  type QueryName,
  type QueryParams,
} from '../../../shared/data/queries';
import { TABLES } from '../../../shared/data/tables';
import { recordTables } from '../../db/tables';

vi.mock('electron', () => import('../../../test/electron'));

/** Today in the demo, and the Monday of its week (YYYY-MM-DD). */
const day = (at: Date) => at.toISOString().slice(0, 10);
const today = day(new Date());
const monday = (() => {
  const at = new Date();
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return day(at);
})();
const weekAgo = day(new Date(Date.now() - 7 * 86_400_000));

type Case<Q extends QueryName> =
  | QueryParams<Q>
  | ((app: TestApp) => Promise<QueryParams<Q>>);

/** Each query's params on the demo's data: several where it reads differently. */
const CASES: { [Q in QueryName]: Case<Q>[] } = {
  issueFieldAssistant: [{ key: 'NW-118' }],
  settingsInfo: [{}],
  releaseReadiness: [{ project: 'NW', release: '4.2' }],
  releasePage: [{ release: '4.2' }],
  releaseRoadmap: [{ release: '4.2' }],
  releases: [{}],
  releaseLanes: [{}],
  inbox: [{}],
  activity: [{ from: weekAgo, to: today }],
  workedOn: [{}],
  standup: [{ date: today }],
  standupIssues: [{ date: today }],
  triageSuggestions: [{ keys: ['NW-220', 'NW-150'] }],
  handover: [{ date: today }],
  decisions: [{ epicKey: 'NW-100' }],
  searchDecisions: [{ text: 'rollout' }],
  captures: [undefined],
  conversations: [
    {},
    { filter: { kind: 'scheduled' } },
    { limit: 2 },
    { filter: { runs: ['none'] } },
  ],
  conversation: [
    async (app: TestApp) => ({
      id:
        (await app.read('conversations', {})).items[0]?.conversation.id ??
        'none',
    }),
  ],
  changeSets: [{}],
  mcpRequests: [{}],
  rules: [{}],
  ruleRuns: [
    async (app: TestApp) => ({
      id: (await app.read('rules', {})).rules[0]?.rule.id ?? 'none',
    }),
  ],
  ruleAsks: [{}],
  worklogs: [{ week: monday }],
  worklog: [
    async (app: TestApp) => ({
      id: (await app.read('worklogs', { week: monday }))[0]?.id ?? 'none',
    }),
  ],
  worklogDrafts: [{ from: weekAgo, to: today }],
  worklogDraft: [
    async (app: TestApp) => ({
      id:
        (await app.read('worklogDrafts', { from: weekAgo, to: today }))[0]
          ?.id ?? 'none',
    }),
  ],
  worklogDraftsStatus: [{ from: weekAgo, to: today }],
  skills: [{}],
  errors: [{}],
  issueList: [
    'assigned',
    'involved',
    'mentioned',
    'drafts',
    'tabs',
    'needs-me',
    'outbox',
    'triage',
    'epics',
    'epic:NW-100',
    'project:NW',
    'project-done:NW',
    'release:#4.2',
    'releases',
  ].map((view) => ({ view }) as QueryParams<'issueList'>),
  issueTimes: [{ keys: ['NW-118', 'NW-204'] }],
  searchIssues: [{ text: 'checkout' }],
  findIssues: [{ text: 'NW-118' }, { text: 'checkout' }],
  searchComments: [{ text: 'rollout' }],
  comments: [{}, { epic: 'NW-100' }, { project: 'NW' }],
  projectStatuses: [{}],
  notifications: [{}],
  issueActivity: [{ key: 'NW-118' }],
  issueDetails: [{ key: 'NW-118' }],
  issueFields: [{ key: 'NW-118' }],
  epicPage: [{ key: 'NW-100' }],
  statusHistory: [{ list: 'epic:NW-100' }, { list: 'project:NW' }],
  projectPage: [{ key: 'NW' }],
  issueRichFields: [{ key: 'NW-118' }],
  richTextFields: [{}],
  person: [{ id: 'demo-priya' }],
  people: [{}],
  issueMentions: [{ key: 'NW-118' }],
} as never;

/** What FTS5 keeps beside a full-text table, by suffix. */
const FTS_SHADOWS = ['data', 'idx', 'content', 'docsize', 'config'];

let app: TestApp;
/** What each query read, over all its cases. */
const read = new Map<QueryName, Set<string>>();
let views: Set<string>;
/** Cases that threw, each with why. */
const failed: string[] = [];

beforeAll(async () => {
  app = await createTestApp();
  const recorder = recordTables(app.account.db);
  views = new Set(
    (
      app.account.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'view' UNION SELECT name FROM cache.sqlite_master WHERE type = 'view'",
        )
        .all() as { name: string }[]
    ).map((row) => row.name),
  );
  for (const [query, cases] of Object.entries(CASES) as [
    QueryName,
    Case<QueryName>[],
  ][]) {
    const tables = new Set<string>();
    for (const given of cases) {
      let params: unknown;
      try {
        params = typeof given === 'function' ? await given(app) : given;
      } catch (error) {
        failed.push(`${query} (its params): ${String(error)}`);
        continue;
      }
      await app.settle();
      const reading = recorder.startReading();
      try {
        await app.read(query, params as never, { sync: false });
      } catch (error) {
        failed.push(`${query} ${JSON.stringify(params)}: ${String(error)}`);
      } finally {
        for (const table of reading()) if (!views.has(table)) tables.add(table);
      }
    }
    read.set(query, tables);
  }
}, 120_000);

afterAll(() => app?.close());

describe('what each query reads', () => {
  it('runs every query on the demo’s data', () => {
    expect(
      Object.keys(QUERY_DEFINITIONS).filter(
        (query) => !Object.hasOwn(CASES, query),
      ),
    ).toEqual([]);
  });

  it('answers every case', () => {
    expect(failed).toEqual([]);
  });

  it('names every table a query reads in its definition', () => {
    const short: Record<string, string[]> = {};
    for (const [query, tables] of read) {
      const declared = new Set<string>(QUERY_DEFINITIONS[query].reads);
      const missing = [...tables]
        .filter((table) => !declared.has(table))
        .sort();
      if (missing.length) short[query] = missing;
    }
    expect(short).toEqual({});
  });

  it('names only tables the schema has', () => {
    const known = new Set<string>(TABLES);
    const unknown = [...read.values()]
      .flatMap((tables) => [...tables])
      .filter((table) => !known.has(table));
    expect([...new Set(unknown)]).toEqual([]);
  });

  // Both files' (relay.db's and its cache's); the migrations' own record
  // aside: nothing reads it but the migrator.
  it('lists every table the schema has', () => {
    const rows = ['main', 'cache'].flatMap(
      (schema) =>
        app.account.db
          .prepare(
            `SELECT name, sql FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'`,
          )
          .all() as { name: string; sql: string }[],
    );
    const virtual = rows
      .filter((row) => /^CREATE VIRTUAL/i.test(row.sql))
      .map((row) => row.name);
    const schema = rows
      .map((row) => row.name)
      // A full-text table's own (`issue_search_data`, …), not one of ours
      // that shares its prefix (`issue_search_dirty`).
      .filter(
        (name) =>
          !virtual.some((v) =>
            FTS_SHADOWS.some((shadow) => name === `${v}_${shadow}`),
          ),
      )
      .sort();
    expect([...TABLES].sort()).toEqual(schema);
  });
});
