// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import {
  createMcpRequestRepository,
  type McpWriteCall,
} from '../../db/mcp-requests';
import { createMcpMutations } from '../mcp-mutations';
import { createWrite, type Mutations } from '../mutations';
import { onWritten } from '../../db/tables';
import type { UndoPlan } from '../undo';

vi.mock('electron', () => ({}));

// Now: a stored request past its TTL reads as expired.
const NOW = Date.now();

/** A request waiting with this call, its inner writes recorded. */
function waiting(call: McpWriteCall, command?: Promise<unknown>) {
  const db = testDatabase();
  const requests = createMcpRequestRepository(db);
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
  // What each committed write wrote, by table.
  const changed = vi.fn();
  onWritten(db, null, changed);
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
    }),
  );
  const recorded: string[] = [];
  const write = createWrite(mutations, (plan) => {
    plan.capture();
    plan.apply();
    recorded.push(plan.label);
  });
  return { requests, mutations, write, ran, changed, recorded };
}

describe('approving an MCP request', () => {
  it('runs the stored write, the review hearing it was decided', () => {
    const { write, ran, changed } = waiting({
      mutation: 'timerStart',
      params: { key: 'NW-1' },
    });
    write('mcpRequestApprove', { id: 'request-1' }, { record: false });
    expect(ran).toEqual([{ key: 'NW-1' }]);
    expect(changed).toHaveBeenCalledWith(['mcp_requests']);
  });

  it('is one undo step with its stored write', () => {
    const { write, ran, recorded } = waiting({
      mutation: 'decisionAdd',
      params: { epicKey: 'NW-9', text: 'CSV only' },
    });
    write('mcpRequestApprove', { id: 'request-1' }, { record: true });
    expect(recorded).toHaveLength(1);
    expect(ran).toEqual([{ epicKey: 'NW-9', text: 'CSV only' }]);
  });

  it('tells the review when a command’s outcome lands', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const command = new Promise((resolve) => (finish = resolve));
    const { requests, write, changed } = waiting(
      { command: 'rules.run', params: {} },
      command,
    );
    write('mcpRequestApprove', { id: 'request-1' }, { record: false });
    expect(changed).toHaveBeenLastCalledWith(['mcp_requests']);
    changed.mockClear();

    finish({ applied: 2 });
    await command;
    await Promise.resolve();
    expect(changed).toHaveBeenCalledWith(['mcp_requests']);
    expect(requests.get('request-1')).toMatchObject({
      status: 'approved',
      result: { status: 'done', result: { applied: 2 } },
    });
  });
});
