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
  const attended: string[] = [];
  // Each move and timer start the app records as an undo step.
  let recorded = 0;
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
        // Its own commands by their handlers (runOffered plans, then runs).
        run: async (id: string, params: unknown) => {
          const own = handlers.get(id);
          if (!own) return runCommand(id, params);
          ran.push({ id, params });
          return own(params, { window: {} });
        },
      },
      outbound: { attention: (level: string) => void attended.push(level) },
      // The main window, there and loaded.
      windows: {
        get: () => ({ webContents: { isLoading: () => false } }),
        open: () => ({ webContents: { isLoading: () => false } }),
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
      undoMark: () => recorded,
    },
  );
  async function runCommand(id: string, params: unknown) {
    ran.push({ id, params });
    if (id === 'issues.move' || id === 'timers.start') recorded++;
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
  return { run, ran, settings, attended };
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

  describe('run from a branch’s offer', () => {
    const notices = (ran: { id: string; params: unknown }[]) =>
      ran
        .filter((one) => one.id === 'notify.post')
        .map((one) => one.params as Record<string, unknown>);

    it('a status to pick: its run dialog, Relay asking to come forward', async () => {
      const { run, ran, attended } = setup();
      const result = await run('playbooks.runOffered', {
        id: 'start-work',
        key: 'INS-1',
      });
      expect(result).toEqual({ state: 'asks' });
      expect(ran.map((one) => one.id)).toContain('playbooks.open');
      expect(ran.map((one) => one.id)).not.toContain('playbooks.run');
      expect(attended).toEqual(['until-focused']);
    });

    it('nothing to pick: runs as it stands, told with Undo for the whole run', async () => {
      const { run, ran } = setup();
      // Construction picked for INS before, and remembered.
      await run('playbooks.run', {
        id: 'start-work',
        keys: ['INS-1'],
        statuses: { s1: '3' },
        remember: true,
      });
      ran.length = 0;
      const result = (await run('playbooks.runOffered', {
        id: 'start-work',
        key: 'ins-1',
      })) as { state: string };
      expect(result.state).toBe('ran');
      expect(ran.map((one) => one.id)).not.toContain('playbooks.open');
      const [told] = notices(ran);
      expect(told).toMatchObject({
        title: 'Start work on INS-1',
        body: 'Move to Construction · Assign to me · Start timer',
        open: { id: 'issues.peek', params: { key: 'INS-1' } },
        when: 'unfocused',
        actions: [
          {
            label: 'Undo',
            call: {
              id: 'app.undoSince',
              params: { after: 2, through: 4, label: 'Start work on INS-1' },
            },
          },
        ],
      });
    });
  });
});
