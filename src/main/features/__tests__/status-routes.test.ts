// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { IssueStatus } from '../../../shared/data/models';
import { registerStatusRoutes } from '../status-routes';

vi.mock('electron', () => {
  throw new Error('Status routes need no Electron.');
});

// `issues.moveTo` (docs/plans/playbooks.md › Status routes): one move as
// `issues.move`; several along the route Relay has seen, as one change.

const status = (id: string, name: string): IssueStatus => ({
  id,
  name,
  category: 'indeterminate',
});
const BACKLOG = status('1', 'Backlog');
const APPROVED = status('2', 'Approved for Development');
const CONSTRUCTION = status('3', 'Construction');

function setup() {
  const writes: { mutation: string; params: unknown }[] = [];
  const moves: unknown[] = [];
  const handlers = new Map<
    string,
    (params: unknown, origin: unknown) => unknown
  >();
  registerStatusRoutes(
    {
      commands: {
        handle: (id: string, fn: (p: unknown, o: unknown) => unknown) =>
          void handlers.set(id, fn),
        run: async (id: string, params: unknown) => {
          moves.push({ id, params });
          return { state: 'moved' };
        },
      },
    } as never,
    {
      write: ((mutation: string, params: unknown) =>
        void writes.push({ mutation, params })) as never,
      graph: {
        edges: () => [
          { from: '1', to: '2', type: 'Story' },
          { from: '2', to: '3', type: 'Story' },
        ],
        statuses: () =>
          new Map([BACKLOG, APPROVED, CONSTRUCTION].map((s) => [s.id, s])),
      },
      issue: () => ({ projectKey: 'INS', type: 'Story', status: BACKLOG }),
      directMoves: () => [APPROVED],
    },
  );
  const run = (id: string, params: unknown) =>
    handlers.get(id)?.(params, { window: {} });
  return { run, writes, moves };
}

describe('status routes', () => {
  it('lists the statuses only a route reaches, with what they pass through', () => {
    const { run } = setup();
    expect(run('issues.routes', { key: 'INS-1' })).toEqual({
      routes: [{ to: CONSTRUCTION, via: [APPROVED] }],
    });
  });

  it('moves along the route as one change', async () => {
    const { run, writes, moves } = setup();
    expect(await run('issues.moveTo', { key: 'ins-1', statusId: '3' })).toEqual(
      {
        state: 'moved',
        via: [APPROVED],
      },
    );
    expect(writes).toEqual([
      {
        mutation: 'issueTransition',
        params: { key: 'INS-1', statusId: '3', via: [APPROVED] },
      },
    ]);
    expect(moves).toEqual([]);
  });

  it('makes a direct move as any move', async () => {
    const { run, writes, moves } = setup();
    await run('issues.moveTo', { key: 'INS-1', statusId: '2' });
    expect(moves).toEqual([
      { id: 'issues.move', params: { key: 'INS-1', statusId: '2' } },
    ]);
    expect(writes).toEqual([]);
  });
});
