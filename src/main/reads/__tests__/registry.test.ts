// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WORKER_QUERIES } from '../../../shared/data/read-worker';
import { openDatabase, openReadConnection } from '../../db/database';
import { createDecisionRepository } from '../../db/decisions';
import { createIssueRepository } from '../../db/issues';
import { createSearchRepository } from '../../db/search';
import { createSkillsRepository } from '../../db/skills';
import { toIssueRow } from '../../jira/issues';
import { issueDto } from '../../sync/__tests__/issue-data-harness';
import { createWorkerQueries, DEFAULT_READ_CONTEXT } from '../registry';

vi.mock('electron', () => {
  throw new Error('The read worker must not import electron.');
});

let folder: string | null = null;
afterEach(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = null;
});

/** Main's connection and the worker's, on one file, NW-1 and NW-2 stored. */
function opened() {
  folder = mkdtempSync(join(tmpdir(), 'relay-reads-'));
  const file = join(folder, 'relay.db');
  const main = openDatabase(file);
  const issues = createIssueRepository(main);
  issues.replaceList(
    'assigned',
    [
      issueDto('NW-1', { assignee: { accountId: 'ana', displayName: 'Ana' } }),
      issueDto('NW-2'),
    ].flatMap((dto) => toIssueRow(dto) ?? []),
  );
  createDecisionRepository(main).put({
    id: 'decision-1',
    epicKey: 'NW-9',
    text: 'Suppliers upload price lists as CSV only.',
    decidedAt: 2,
    decidedBy: { id: 'ana', name: 'Ana' },
    source: { kind: 'comment', issueKey: 'NW-1', commentId: '10' },
    createdAt: 3,
  });
  // As the account opens: the default skills, seeded by main.
  createSkillsRepository(main).seed();
  const read = openReadConnection(file);
  return { main, issues, read };
}

const PARAMS: Record<(typeof WORKER_QUERIES)[number], unknown> = {
  issueList: { view: 'assigned' },
  issueDetails: { key: 'NW-1' },
  issueFields: { key: 'NW-1' },
  issueActivity: { key: 'NW-1' },
  epicPage: { key: 'NW-9' },
  statusHistory: { list: 'epic:NW-9' },
  projectPage: { key: 'NW' },
  searchIssues: { text: 'NW-1' },
  findIssues: { text: 'NW' },
  searchComments: { text: 'NW' },
  searchDecisions: { text: 'price lists' },
  comments: {},
  person: { id: 'ana' },
  people: {},
  worklogs: { week: '2026-W45' },
  projectStatuses: {},
  issueTimes: { keys: ['NW-1', 'NW-2'] },
  decisions: { epicKey: 'NW-9' },
  releaseReadiness: { project: 'NW', release: '4.2' },
  releasePage: { release: '4.2' },
  releases: {},
  releaseLanes: {},
  releaseRoadmap: { release: '4.2' },
  skills: {},
  rules: {},
  ruleRuns: { id: 'rule-1' },
  ruleAsks: {},
  notifications: {},
  changeSets: {},
  mcpRequests: {},
  conversations: {},
  conversation: { id: 'chat-1' },
  issueMentions: { key: 'NW-1' },
  issueRichFields: { key: 'NW-1' },
  richTextFields: {},
  errors: {},
};

describe('the read worker’s queries', () => {
  it('answer every query on a read-only connection, as the writing one does', () => {
    const { main, read } = opened();
    const worker = createWorkerQueries(read, () => DEFAULT_READ_CONTEXT);
    const same = createWorkerQueries(main, () => DEFAULT_READ_CONTEXT);
    for (const name of WORKER_QUERIES) {
      const run = (queries: typeof worker) =>
        (queries[name] as (params: unknown) => unknown)(PARAMS[name]);
      expect(run(worker), name).toEqual(run(same));
    }
  });

  it('read the skills main seeded', () => {
    const { read } = opened();
    const worker = createWorkerQueries(read, () => DEFAULT_READ_CONTEXT);
    expect(worker.skills({}).data.length).toBeGreaterThan(0);
  });

  it('see what main committed since', () => {
    const { issues, read } = opened();
    const worker = createWorkerQueries(read, () => DEFAULT_READ_CONTEXT);
    const keys = () =>
      worker.issueList({ view: 'assigned' }).data.map((issue) => issue.key);
    expect(keys().sort()).toEqual(['NW-1', 'NW-2']);
    issues.replaceList('assigned', [toIssueRow(issueDto('NW-3'))!]);
    expect(keys()).toEqual(['NW-3']);
    // NW-1 and NW-2 stay stored, and so do the people on them.
    expect(worker.people({}).data.map((p) => p.name)).toEqual(['Ana']);
  });

  it('find comments, descriptions and decisions for the Search page', () => {
    const { main, read } = opened();
    main
      .prepare(
        `INSERT INTO issue_comments (id, issue_key, author_id, author_name,
           body_md, created_at, updated_at)
         VALUES ('10', 'NW-1', 'ana', 'Ana', 'The sync diagram is wrong.', 5, 5)`,
      )
      .run();
    main
      .prepare(
        `INSERT INTO issue_details (key, description_md, synced_at)
         VALUES ('NW-2', 'Draw the sync flow.', 1)`,
      )
      .run();
    createSearchRepository(main, {
      me: () => null,
      richTextFields: () => [],
      now: () => 0,
    }).catchUp();
    const worker = createWorkerQueries(read, () => DEFAULT_READ_CONTEXT);
    const hits = worker.searchComments({ text: 'sync' }).data.items;
    // One word each: the newer first (the description's issue was updated
    // after the comment was written).
    expect(hits.map((hit) => [hit.id, hit.issue.key])).toEqual([
      ['description:NW-2', 'NW-2'],
      ['comment:10', 'NW-1'],
    ]);
    expect(hits[1].author?.name).toBe('Ana');
    const decisions = worker.searchDecisions({ text: 'price lists' }).data;
    expect(decisions.map((d) => d.decision.id)).toEqual(['decision-1']);
  });

  it('can’t write', () => {
    const { read } = opened();
    expect(() => read.exec("DELETE FROM issues WHERE key = 'NW-1'")).toThrow(
      /readonly/i,
    );
  });
});
