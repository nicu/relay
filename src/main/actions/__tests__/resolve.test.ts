// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createActionResolver } from '../resolve';

const status = (id: string, name: string) => ({
  id,
  name,
  category: 'indeterminate' as const,
});

/** One stored issue in To Do, whose workflow moves to In Review. */
function resolver() {
  const fields = {
    issue: { key: 'PAY-1', status: status('1', 'To Do') },
    statusChoices: [status('1', 'To Do'), status('2', 'In Review')],
    labels: [],
    priorityChoices: [{ id: 'p1', name: 'High' }],
    fixVersions: ['4.1'],
  };
  const queries = {
    issueFields: ({ key }: { key: string }) => ({
      data: key === 'PAY-1' ? fields : null,
      syncedAt: null,
    }),
  };
  const commands = {
    run: async (id: string) => {
      if (id === 'issues.transitions')
        return { state: 'ready', moves: [status('2', 'In Review')] };
      if (id === 'issues.moveAsks') return { state: 'ready', asks: null };
      if (id === 'issues.versionChoices')
        return {
          versions: [
            { id: 'v1', name: '4.1', unreleased: false },
            { id: 'v2', name: '4.2', unreleased: true },
          ],
        };
      return undefined;
    },
  };
  return createActionResolver({
    queries: queries as never,
    commands: commands as never,
    now: () => 1_000_000,
  });
}

describe('the one executor’s resolve', () => {
  it('moves along the workflow, by name', async () => {
    expect(
      await resolver().resolve({
        kind: 'move',
        key: 'PAY-1',
        to: { name: 'In Review' },
      }),
    ).toEqual({
      call: {
        mutation: 'issueTransition',
        params: { key: 'PAY-1', statusId: '2' },
      },
    });
  });

  it('refuses a status it has no move to, naming the ones it has', async () => {
    const refused = await resolver().resolve({
      kind: 'move',
      key: 'PAY-1',
      to: { name: 'Shipped' },
    });
    expect(refused).toMatchObject({
      error: expect.stringContaining('It can move to: In Review'),
    });
  });

  it('adds the next unreleased version, keeping those it has', async () => {
    expect(
      await resolver().resolve({
        kind: 'addToRelease',
        key: 'PAY-1',
        version: 'next_unreleased',
      }),
    ).toEqual({
      call: {
        mutation: 'issueSetField',
        params: { key: 'PAY-1', field: 'fixVersions', value: ['v1', 'v2'] },
      },
    });
    expect(
      await resolver().resolve({
        kind: 'addToRelease',
        key: 'PAY-1',
        version: '9.9',
      }),
    ).toEqual({ error: expect.stringContaining('it has: 4.1, 4.2') });
  });

  it('sets a field by the name a rule writes', async () => {
    expect(
      await resolver().resolve({
        kind: 'setField',
        key: 'PAY-1',
        field: 'Priority',
        value: 'High',
      }),
    ).toMatchObject({
      call: { mutation: 'issueSetField', params: { key: 'PAY-1' } },
    });
  });

  it('runs what isn’t one write as its command', async () => {
    expect(
      await resolver().resolve({ kind: 'assign', key: 'PAY-1', to: 'me' }),
    ).toEqual({
      command: { id: 'issues.assignToMe', params: { key: 'PAY-1' } },
    });
    expect(
      await resolver().resolve({
        kind: 'runPlaybook',
        key: 'PAY-1',
        playbookId: 'pb',
      }),
    ).toEqual({
      command: { id: 'playbooks.run', params: { id: 'pb', keys: ['PAY-1'] } },
    });
    expect(
      await resolver().resolve({ kind: 'logTime', key: 'PAY-1', seconds: 600 }),
    ).toEqual({
      call: {
        mutation: 'worklogAdd',
        params: { key: 'PAY-1', startedAt: 400_000, seconds: 600 },
      },
    });
  });
});
