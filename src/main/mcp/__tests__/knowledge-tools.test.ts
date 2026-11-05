// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { FIXTURE_EXTRACTORS } from '../../../test/knowledge/fixture';
import { adf, day, logBuilder } from '../../../test/knowledge/log';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import type { Mutations } from '../../data/mutations';
import type { Queries } from '../../data/queries';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createMcpToolset } from '../tools';
import { compact } from '../tools/knowledge';
import { data, READER } from './harness';

const NOW = Date.parse('2026-11-04T10:00:00Z');

/** The knowledge tools over a small log, indexed on the real schema. */
function setup() {
  const db = testDatabase();
  const repository = createKnowledgeRepository(db, testKnowledgeIndex());
  const k = logBuilder();
  k.issue({
    key: 'PAY-7',
    summary: 'Refund window',
    components: ['Payments'],
    description: adf('Refunds are paid back within 14 days.'),
  });
  k.commit(
    {
      repo: 'web',
      sha: 'a1',
      subject: 'PAY-7 refund window',
      files: [{ path: 'src/refunds.ts', change: 'M' }],
    },
    day('2026-09-01'),
  );
  repository.appendItems(k.build(), NOW);
  createKnowledgeIndexer({
    repository,
    extractors: FIXTURE_EXTRACTORS,
    now: () => NOW,
  }).run();
  const toolset = createMcpToolset({
    queries: createKnowledgeQueries({ repository }) as unknown as Queries,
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
  return (name: string, args: Record<string, unknown> = {}) =>
    toolset
      .tools()
      .find((tool) => tool.name === name)!
      .run(args, READER);
}

describe('the knowledge tools', () => {
  it('give an issue’s code, compact, and say which issue they don’t know', async () => {
    const call = setup();
    const code = data(await call('knowledge_issue_code', { key: 'PAY-7' }));
    expect(code.commits).toEqual([
      expect.objectContaining({ sha: 'a1', subject: 'PAY-7 refund window' }),
    ]);
    expect(code.files).toEqual([
      expect.objectContaining({ path: 'src/refunds.ts' }),
    ]);
    expect('related' in code).toBe(false);
    const missing = await call('knowledge_issue_code', { key: 'NOPE-1' });
    expect(missing).toMatchObject({
      ok: false,
      error: expect.stringContaining('NOPE-1 isn'),
    });
  });

  it('give what changed a file, topics, a topic, and search', async () => {
    const call = setup();
    expect(
      data(await call('knowledge_code_issues', { path: 'src/refunds.ts' }))
        .issues,
    ).toEqual([expect.objectContaining({ commits: 1 })]);
    const { topics } = data(await call('knowledge_topics'));
    expect(topics).toEqual([
      expect.objectContaining({ id: 'component:PAY/Payments' }),
    ]);
    const topic = data(
      await call('knowledge_topic', { id: 'component:PAY/Payments' }),
    );
    expect(topic.issues).toHaveLength(1);
    const found = data(await call('knowledge_search', { text: '14 days' }));
    expect(found.hits).toEqual([
      expect.objectContaining({
        quote: 'Refunds are paid back within 14 days.',
      }),
    ]);
  });
});

describe('compact views', () => {
  it('drop highlights, empty lists and absent values, and keep the rest', () => {
    expect(
      compact({
        a: 1,
        highlight: [[0, 1]],
        b: [],
        c: null,
        d: [{ e: 'x', highlight: [] }],
      }),
    ).toEqual({
      a: 1,
      d: [{ e: 'x' }],
    });
  });
});
