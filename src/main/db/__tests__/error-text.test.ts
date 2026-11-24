// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { createChangeSetRepository } from '../change-sets';
import { createMcpRequestRepository } from '../mcp-requests';
import { createOutboxRepository } from '../outbox';
import { createReadCacheRepository } from '../read-cache';
import { createSyncStateRepository } from '../sync-state';

// Error text kept outside the error log (docs/data-layer.md › Error log) is
// redacted as `record` does, at the write: an op's, a topic's, an MCP
// request's, a change set's refusals and a failed read's. What the user
// reads of it stays.

const LEAK =
  'Jira refused https://northwind.atlassian.net/rest/api/3/issue?access_token=s3cr3t with Bearer abcdef123456';
const SHOWN =
  'Jira refused https://northwind.atlassian.net/rest/api/3/issue?… with Bearer [redacted]';

describe('error text kept beside the data', () => {
  it('is redacted in the outbox, failed or in conflict', () => {
    const outbox = createOutboxRepository(testDatabase());
    const add = () =>
      outbox.add({
        issueKey: 'NW-1',
        kind: 'comment.add',
        target: 'comment.add:NW-1',
        payload: null,
        base: null,
        origin: 'app',
        createdAt: 1,
      });
    const failed = add();
    outbox.setState(failed, 'failed', { error: LEAK });
    expect(outbox.get(failed)?.error).toBe(SHOWN);

    const conflict = add();
    outbox.setConflict(conflict, { summary: 'Theirs' }, LEAK);
    expect(outbox.get(conflict)?.error).toBe(SHOWN);
    // Jira's value is data, not an error: kept as it came.
    expect(outbox.get(conflict)?.theirs).toEqual({ summary: 'Theirs' });

    const queued = add();
    outbox.setState(queued, 'queued');
    expect(outbox.get(queued)?.error).toBeNull();
  });

  it('is redacted in a topic’s sync state', () => {
    const syncState = createSyncStateRepository(testDatabase());
    syncState.markError('list:assigned' as Topic, LEAK, 5);
    expect(syncState.get('list:assigned' as Topic).error).toBe(SHOWN);
  });

  it('is redacted in an MCP request, decided or finished later', () => {
    const requests = createMcpRequestRepository(testDatabase(), {
      now: () => 10,
    });
    const create = (id: string) =>
      requests.create({
        id,
        clientId: 'c1',
        clientLabel: 'Claude Code',
        tool: 'add_comment',
        args: {},
        call: { mutation: 'issue.addComment', params: {} } as never,
        summary: 'Comment on NW-1',
        at: 10,
      });
    create('r1');
    requests.decide('r1', 'approved', 11, { error: LEAK });
    expect(requests.get('r1')?.error).toBe(SHOWN);

    create('r2');
    requests.decide('r2', 'approved', 11);
    requests.setOutcome('r2', { error: LEAK });
    expect(requests.get('r2')?.error).toBe(SHOWN);

    const kept = requests.get('r2')!;
    requests.restore({ ...kept, id: 'r3', error: LEAK });
    expect(requests.get('r3')?.error).toBe(SHOWN);
  });

  it('is redacted in a change set’s refusals', () => {
    const sets = createChangeSetRepository(testDatabase(), () => 10);
    const outcome = {
      applied: ['op-1'],
      unchanged: [],
      refused: [{ opId: 'op-2', error: LEAK }],
      created: {},
    };
    sets.create({
      id: 'changes-1',
      source: { kind: 'mcp', label: 'Claude Code' },
      ops: [],
      rejected: [],
      status: 'pending',
      createdAt: 10,
      decidedAt: null,
    });
    sets.decide('changes-1', 'applied', 11, outcome);
    expect(sets.get('changes-1')?.outcome).toEqual({
      ...outcome,
      refused: [{ opId: 'op-2', error: SHOWN }],
    });
  });

  it('is redacted in a failed read kept in the cache', () => {
    const reads = createReadCacheRepository(testDatabase());
    reads.set('jql:x', { at: 1, failed: LEAK, value: undefined });
    expect(reads.get('jql:x')?.failed).toBe(SHOWN);
    reads.set('jql:y', { at: 1, failed: null, value: [1] });
    expect(reads.get('jql:y')).toEqual({ at: 1, failed: null, value: [1] });
  });
});
