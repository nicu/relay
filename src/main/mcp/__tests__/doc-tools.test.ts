// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MockIssueDetails } from '../../../test/mocks/issue-models.mock';
import {
  MockIssue,
  MockIssueRef,
  MockIssueWebLink,
} from '../../../test/mocks/models.mock';
import { TEXT_EXTRACTORS } from '../../../shared/knowledge/extractors';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { createDocQueries } from '../../data/doc-queries';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import type { Mutations } from '../../data/mutations';
import type { Queries } from '../../data/queries';
import { createDocRepository } from '../../db/docs';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { seedDocs } from '../../demo/docs';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createMcpToolset } from '../tools';
import { data, READER } from './harness';

const NOW = Date.parse('2026-11-10T09:00:00Z');
const SPEC = 'https://docs.northwind.example/supplier-portal/spec';
const CSV = 'https://docs.northwind.example/supplier-portal/price-list-csv';

/** The doc tools over the demo's docs: NW-112 in epic NW-100, project NW. */
function setup() {
  const db = testDatabase();
  const log = createKnowledgeRepository(db, testKnowledgeIndex());
  const docs = createDocRepository(db);
  seedDocs({ docs, log }, NOW);
  createKnowledgeIndexer({
    repository: log,
    extractors: TEXT_EXTRACTORS,
    now: () => NOW,
  }).run();
  const details = {
    'NW-112': MockIssueDetails({
      issue: MockIssue({
        key: 'NW-112',
        projectKey: 'NW',
        type: 'Story',
        epic: MockIssueRef({ key: 'NW-100' }),
      }),
      links: [
        MockIssueWebLink({
          id: 'jira:2',
          url: CSV,
          title: 'CSV',
          source: 'jira',
        }),
      ],
      attachments: [],
    }),
    'NW-100': MockIssueDetails({
      issue: MockIssue({ key: 'NW-100', projectKey: 'NW', type: 'Epic' }),
      links: [
        MockIssueWebLink({
          id: 'jira:1',
          url: SPEC,
          title: 'Spec',
          source: 'jira',
        }),
      ],
      attachments: [],
    }),
  } as Record<string, ReturnType<typeof MockIssueDetails>>;
  const queries = {
    ...createKnowledgeQueries({ repository: log }),
    ...createDocQueries({ docs, log, details: (key) => details[key] ?? null }),
  } as unknown as Queries;
  const toolset = createMcpToolset({
    queries,
    mutations: {} as Mutations,
    commands: { run: async () => undefined } as never,
    stores: {
      get: () => ({ mcpMode: 'read', mcpAskBeforeWrite: false }),
    } as never,
    sync: {
      read: async () => undefined,
      refresh: async () => undefined,
      status: () => [],
      changed: () => undefined,
    } as never,
    requests: createMcpRequestRepository(db, { now: () => NOW }),
    now: () => NOW,
    newId: () => 'request-1',
  });
  const tool = (name: string) =>
    toolset.tools().find((one) => one.name === name)!;
  return {
    tool,
    call: (name: string, args: Record<string, unknown>) =>
      tool(name).run(args, READER),
  };
}

describe('the doc tools', () => {
  it('are reads: they answer in read mode', () => {
    const { tool } = setup();
    for (const name of ['docs_for', 'docs_search', 'docs_read'])
      expect(tool(name).mode).toBe('read');
  });

  it('docs_for: an issue’s docs, its epic’s and its project’s, with scope and snapshot', async () => {
    const { call } = setup();
    const docs = data(await call('docs_for', { issueKey: 'nw-112' }));
    expect(docs.attached).toEqual([
      expect.objectContaining({
        docId: CSV,
        title: 'Price list CSV format',
        scope: 'issue:NW-112',
        status: 'ok',
      }),
    ]);
    expect(
      (docs.inherited as { scope: string }[]).map((one) => one.scope),
    ).toEqual(['epic:NW-100', 'project:NW']);
    expect(await call('docs_for', { issueKey: 'NOPE-1' })).toMatchObject({
      ok: false,
    });
  });

  it('docs_search: passages with their heading path, within a scope', async () => {
    const { call } = setup();
    const all = data(
      await call('docs_search', { query: 'two approving reviews money' }),
    );
    expect(all.hits[0]).toMatchObject({
      title: 'Northwind engineering handbook',
      headingPath: 'Reviews',
      section: 'reviews',
    });
    // The project's own docs only: the epic's spec is left out.
    const project = data(
      await call('docs_search', { query: 'suppliers', scope: 'project:NW' }),
    );
    expect(
      (project.hits as { docId: string }[]).every((hit) => hit.docId !== SPEC),
    ).toBe(true);
    const issue = data(
      await call('docs_search', {
        query: 'flag suppliers',
        scope: 'NW-112',
        k: 3,
      }),
    );
    expect(issue.hits[0]).toMatchObject({ docId: SPEC, section: 'rollout' });
  });

  it('docs_read: the snapshot whole or one section', async () => {
    const { call } = setup();
    const section = data(
      await call('docs_read', { docId: CSV, section: 'Currencies' }),
    );
    expect(section.section).toBe('Currencies');
    expect(section.text).toContain('Unknown currency');
    expect(section.text).not.toContain('sku');
    expect(section.outline).toEqual([
      '# Price list CSV format',
      '## Columns',
      '## Currencies',
    ]);
    expect(
      await call('docs_read', { docId: 'https://never.example/' }),
    ).toMatchObject({
      ok: false,
    });
  });
});
