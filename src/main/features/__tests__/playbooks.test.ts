// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { IssueStatus } from '../../../shared/data/models';
import { createActionResolver } from '../../actions/resolve';
import { registerPlaybooks } from '../playbooks';

vi.mock('electron', () => {
  throw new Error('Playbooks need no Electron.');
});

// Playbooks (docs/plans/playbooks.md › Playbooks): planned on an issue,
// then each step run as the app's own command.

const status = (id: string, name: string): IssueStatus => ({
  id,
  name,
  category: 'indeterminate',
});

function setup({ assigneeId = null as string | null } = {}) {
  const ran: { id: string; params: unknown }[] = [];
  const handlers = new Map<
    string,
    (params: unknown, origin: unknown) => unknown
  >();
  const settings = new Map<string, unknown>();
  let store: unknown;
  registerPlaybooks(
    {
      settings: {
        get: (key: string) => settings.get(key),
        set: (key: string, value: unknown) => void settings.set(key, value),
      },
      stores: {
        define: (_id: string, value: unknown) => (store = value),
        set: (_id: string, value: unknown) => (store = value),
        get: (id: string) =>
          id === 'timers' ? { day: '', entries: [] } : store,
      },
      commands: {
        handle: (id: string, fn: (p: unknown, o: unknown) => unknown) =>
          void handlers.set(id, fn),
        run: async (id: string, params: unknown) => runCommand(id, params),
      },
    } as never,
    {
      write: (() => undefined) as never,
      // The one executor, over the same commands.
      actions: createActionResolver({
        queries: {} as never,
        commands: {
          run: (id: string, params: unknown) => runCommand(id, params),
        } as never,
      }),
      issue: () => ({
        projectKey: 'INS',
        summary: 'Refunds',
        status: status('1', 'Backlog'),
        assigneeId,
      }),
      me: () => 'me-1',
    },
  );
  async function runCommand(id: string, params: unknown) {
    ran.push({ id, params });
    if (id === 'issues.transitions')
      return { state: 'ready', moves: [status('2', 'Approved')] };
    if (id === 'issues.routes')
      return {
        routes: [
          {
            to: status('3', 'Construction'),
            via: [status('2', 'Approved')],
          },
        ],
      };
    return { state: 'moved' };
  }
  const run = (id: string, params: unknown) =>
    handlers.get(id)?.(params, { window: {} });
  return { run, ran, settings };
}

describe('playbooks', () => {
  it('plans Start work: its move needs a status on this project', async () => {
    const { run } = setup();
    const plan = (await run('playbooks.plan', {
      id: 'start-work',
      key: 'ins-1',
    })) as {
      moves: Record<string, { statusId?: string; choices: IssueStatus[] }>;
    };
    // No “In Progress” on INS: the statuses it can reach, to pick.
    expect(plan.moves.s1.statusId).toBeUndefined();
    expect(plan.moves.s1.choices.map((one) => one.name)).toEqual([
      'Approved',
      'Construction',
    ]);
  });

  it('runs each step as its command, and remembers the status picked', async () => {
    const { run, ran, settings } = setup();
    const result = (await run('playbooks.run', {
      id: 'start-work',
      keys: ['INS-1'],
      statuses: { s1: '3' },
      remember: true,
    })) as { runs: { steps: { label: string; state: string }[] }[] };
    expect(
      result.runs[0].steps.map((step) => [step.label, step.state]),
    ).toEqual([
      ['Move to In Progress', 'done'],
      ['Assign to me', 'done'],
      ['Start timer', 'done'],
    ]);
    expect(
      ran
        .filter(
          (one) =>
            !one.id.startsWith('issue') ||
            one.id === 'issues.move' ||
            one.id === 'issues.assignToMe',
        )
        .map((one) => one.id),
    ).toEqual(['issues.move', 'issues.assignToMe', 'timers.start']);
    const kept = settings.get('playbooks') as {
      id: string;
      steps: { action: { byProject?: Record<string, string> } }[];
    }[];
    expect(
      kept.find((one) => one.id === 'start-work')?.steps[0].action.byProject,
    ).toEqual({
      INS: 'Construction',
    });
  });

  it('sets the playbook a trigger offers through its preference', async () => {
    const { run, ran } = setup();
    await run('playbooks.setTrigger', { trigger: 'merge', id: 'done' });
    await run('playbooks.setTrigger', { trigger: 'branch', id: null });
    expect(ran.filter((one) => one.id === 'settings.set')).toEqual([
      { id: 'settings.set', params: { key: 'mergePlaybook', value: 'done' } },
      { id: 'settings.set', params: { key: 'branchPlaybook', value: '' } },
    ]);
    expect(() =>
      run('playbooks.setTrigger', { trigger: 'merge', id: 'gone' }),
    ).toThrow('no longer exists');
  });
});
