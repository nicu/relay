// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { IssueStatus } from '../../../shared/data/models';
import { registerStatusRoutes } from '../status-routes';

vi.mock('electron', () => {
  throw new Error('Status routes need no Electron.');
});

// `issues.routes` (docs/plans/playbooks.md › Status routes): what only a
// route reaches, and through what; `issues.move` walks it
// (write-commands.test.ts).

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
});
