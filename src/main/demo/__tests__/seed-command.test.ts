// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { onWritten } from '../../db/tables';
import { testDatabase } from '../../../test/db';
import { MockIssueRow } from '../../../test/rows';
import { createIssueRepository } from '../../db/issues';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createRulesRepository } from '../../db/rules';
import type { DemoSeed } from '../../../shared/demo-seed';
import { registerDemoSeed } from '../seed-command';

vi.mock('electron', () => {
  throw new Error('The demo seed must not import electron.');
});

function setup() {
  const db = testDatabase();
  const issues = createIssueRepository(db);
  const rules = createRulesRepository(db);
  const requests = createMcpRequestRepository(db, { now: () => 5 });
  // What each committed write wrote, by table.
  const announced: string[][] = [];
  onWritten(db, null, (tables) => void announced.push(tables));
  // The handler as the bus would run it (core/commands.ts needs Electron).
  let handler: (seed: DemoSeed) => void = () => undefined;
  const commands = {
    run: async (_id: 'demo.seed', seed: DemoSeed) => handler(seed),
  };
  registerDemoSeed(
    {
      commands: {
        handle: (_id: string, registered: typeof handler) => {
          handler = registered;
        },
      } as never,
    },
    {
      issues,
      rules,
      requests,
      now: () => 5,
    },
  );
  return { issues, rules, requests, announced, commands };
}

describe('demo.seed', () => {
  it('puts stored issues on a list in order, as a sync would, and says so', async () => {
    const { issues, announced, commands } = setup();
    issues.upsertRows(
      ['NW-3', 'NW-1', 'NW-2'].map((key) => MockIssueRow({ key })),
    );
    announced.length = 0;
    await commands.run('demo.seed', {
      lists: [{ list: 'triage', keys: ['NW-3', 'NW-1', 'NW-404'] }],
    });
    expect(issues.list('triage').map((issue) => issue.key)).toEqual([
      'NW-3',
      'NW-1',
    ]);
    expect(announced.flat()).toContain('issue_lists');
  });

  it('stores a rule’s ask and an MCP request waiting, and announces Inbox and the review', async () => {
    const { rules, requests, announced, commands } = setup();
    await commands.run('demo.seed', {
      ruleAsks: [
        {
          id: 'ask:e2e',
          ruleId: 'e2e',
          issueKey: 'NW-220',
          action: { do: 'comment', text: 'Picked up' },
        },
      ],
      mcpRequests: [
        {
          id: 'request-1',
          clientId: 'claude',
          clientLabel: 'Claude Code',
          tool: 'add_comment',
          args: { key: 'NW-220', body: 'Done' },
          call: {
            mutation: 'issueCommentAdd',
            params: { key: 'NW-220', body: 'Done' },
          },
          summary: 'Comment on NW-220: “Done”',
        },
      ],
    });
    expect(rules.openAsks()).toMatchObject([
      { id: 'ask:e2e', issueKey: 'NW-220', createdAt: 5 },
    ]);
    expect(requests.pending()).toMatchObject([
      { id: 'request-1', status: 'pending', createdAt: 5 },
    ]);
    expect(announced.flat()).toEqual(
      expect.arrayContaining(['rule_asks', 'mcp_requests']),
    );
  });

  it('announces nothing for an empty seed', async () => {
    const { announced, commands } = setup();
    await commands.run('demo.seed', {});
    expect(announced).toEqual([]);
  });
});
