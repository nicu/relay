// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { day, logBuilder } from '../../../test/knowledge/log';
import { MockIssue } from '../../../test/mocks/models.mock';
import { createBugQueries, knowledgeLogStamp } from '../../data/bug-queries';
import type { Mutations } from '../../data/mutations';
import type { Queries } from '../../data/queries';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createMcpToolset } from '../tools';
import { data, READER } from './harness';

const NOW = day('2026-11-04');

function setup() {
  const db = testDatabase();
  const log = createKnowledgeRepository(db);
  const k = logBuilder();
  for (const key of ['NW-1', 'NW-2'])
    k.issue({ key, summary: key, issueType: 'Bug', components: ['Ledger'] });
  k.commit(
    {
      repo: 'web',
      sha: 'a1',
      subject: 'NW-1 fix',
      files: [{ path: 'src/round.ts', change: 'M' }],
    },
    day('2026-10-20'),
  );
  k.commit(
    {
      repo: 'web',
      sha: 'a2',
      subject: 'NW-2 fix',
      files: [{ path: 'src/round.ts', change: 'M' }],
    },
    day('2026-10-21'),
  );
  k.changelog('NW-2', [
    {
      id: '1',
      at: day('2026-10-22'),
      author: null,
      field: 'status',
      from: 'Done',
      to: 'To Do',
    },
  ]);
  log.appendItems(k.build(), NOW);
  const toolset = createMcpToolset({
    queries: createBugQueries({
      log,
      stamp: knowledgeLogStamp(db),
      issues: {
        byKeys: (keys) =>
          new Map(
            keys.map((key) => [
              key,
              MockIssue({ key, createdAt: day('2026-10-19') }),
            ]),
          ),
      },
      now: () => NOW,
    }) as unknown as Queries,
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
  return (name: string, args: Record<string, unknown>) =>
    toolset
      .tools()
      .find((tool) => tool.name === name)!
      .run(args, READER);
}

describe('the bug tools', () => {
  it('give where a project’s bug fixes land, and bugs per component', async () => {
    const call = setup();
    const result = data(await call('bug_hotspots', { project: 'nw' }));
    expect(result.files).toMatchObject([
      {
        path: 'src/round.ts',
        bugs: ['NW-1', 'NW-2'],
        evidence: { text: '2 bugs, 2 commits' },
      },
    ]);
    expect(result.components).toMatchObject([
      { name: 'Ledger', created: 2, reopened: 1 },
    ]);
  });

  it('give its bounce-backs with their reason', async () => {
    const call = setup();
    const result = data(
      await call('bounce_backs', { project: 'NW', range: '30d' }),
    );
    expect(result.issues).toMatchObject([
      { key: 'NW-2', reopened: 1, evidence: { text: 'Reopened 1×' } },
    ]);
  });
});
