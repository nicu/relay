// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import {
  createMcpRequestRepository,
  type McpWriteCall,
} from '../../db/mcp-requests';
import { createMcpMutations } from '../mcp-mutations';
import { createWrite, writeTopics, type Mutations } from '../mutations';
import type { UndoPlan } from '../undo';

vi.mock('electron', () => ({}));

// Now: a stored request past its TTL reads as expired.
const NOW = Date.now();

/** A request waiting with this call, its inner writes recorded. */
function waiting(call: McpWriteCall, command?: Promise<unknown>) {
  const requests = createMcpRequestRepository(testDatabase());
  requests.create({
    id: 'request-1',
    clientId: 'client',
    clientLabel: 'Claude',
    tool: 'tool',
    args: {},
    call,
    summary: 'Do it',
    at: NOW,
  });
  const ran: unknown[] = [];
  const changed = vi.fn();
  const inner = {
    run: (params: unknown) => void ran.push(params),
    undoable: (params: unknown): UndoPlan => ({
      label: 'Inner',
      done: 'Did inner',
      capture: () => () => undefined,
      apply: () => void ran.push(params),
    }),
  };
  const mutations = {
    timerStart: inner,
    decisionAdd: inner,
  } as unknown as Mutations;
  Object.assign(
    mutations,
    createMcpMutations({
      mutations: () => mutations,
      commands: { run: () => command ?? Promise.resolve(null) } as never,
      requests,
      now: () => NOW,
      changed,
    }),
  );
  const recorded: string[][] = [];
  const write = createWrite(
    mutations,
    (plan, topics) => {
      plan.capture();
      plan.apply();
      recorded.push(topics);
    },
    changed,
  );
  return { requests, mutations, write, ran, changed, recorded };
}

describe('approving an MCP request', () => {
  it('announces the stored write’s own topics, not a fixed few', () => {
    const { mutations, write, ran, changed } = waiting({
      mutation: 'timerStart',
      params: { key: 'NW-1' },
    });
    expect(
      writeTopics(mutations, 'mcpRequestApprove', { id: 'request-1' }),
    ).toEqual(['requests', 'timers', 'drafts']);
    write('mcpRequestApprove', { id: 'request-1' }, { record: false });
    expect(ran).toEqual([{ key: 'NW-1' }]);
    expect(changed).toHaveBeenCalledWith(['requests', 'timers', 'drafts']);
  });

  it('records the same topics with its undo step', () => {
    const { write, recorded } = waiting({
      mutation: 'decisionAdd',
      params: { epicKey: 'NW-9', text: 'CSV only' },
    });
    write('mcpRequestApprove', { id: 'request-1' }, { record: true });
    expect(recorded).toEqual([['requests', 'decisions']]);
  });

  it('tells the review when a command’s outcome lands', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const command = new Promise((resolve) => (finish = resolve));
    const { requests, write, changed } = waiting(
      { command: 'rules.run', params: {} },
      command,
    );
    write('mcpRequestApprove', { id: 'request-1' }, { record: false });
    expect(changed).toHaveBeenLastCalledWith(['requests']);
    changed.mockClear();

    finish({ applied: 2 });
    await command;
    await Promise.resolve();
    expect(changed).toHaveBeenCalledWith(['requests']);
    expect(requests.get('request-1')).toMatchObject({
      status: 'approved',
      result: { status: 'done', result: { applied: 2 } },
    });
  });
});
