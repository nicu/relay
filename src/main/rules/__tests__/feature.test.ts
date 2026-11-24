// @vitest-environment node
import { createScope } from '../../account/scope';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../../core/context';
import { registerRules } from '../../features/rules';
import { createWorld, HOUR, NOW, summaryRule } from './world';

vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => null },
  dialog: {},
  Notification: { isSupported: () => false },
  powerMonitor: { on: () => undefined },
}));

const DIGEST = 'digest';

/** The feature over a real service, with the app around it faked. */
function launch(lastScheduled: Record<string, number>) {
  const world = createWorld();
  world.rules.replaceAll([
    summaryRule({
      id: DIGEST,
      then: [
        {
          do: 'assistant',
          skillId: 'notes',
          skillName: 'Notes',
          scope: { kind: 'myWork' },
        },
      ],
    }),
  ]);
  const stored = new Map<string, unknown>([
    ['jira.account', { id: 'me-1' }],
    ['rules.lastScheduled', lastScheduled],
  ]);
  const run = vi.fn(async () => undefined);
  const context = {
    commands: { handle: () => undefined, run },
    windows: { open: () => undefined },
    settings: {
      get: (key: string) => stored.get(key),
      set: (key: string, value: unknown) => stored.set(key, value),
      delete: (key: string) => stored.delete(key),
    },
    stores: {
      get: () => world.prefs,
      subscribe: () => undefined,
    },
    scope: createScope(),
  } as unknown as AppContext;
  const data = {
    sync: {
      register: () => undefined,
      onChanged: () => undefined,
      onTopic: () => undefined,
      refresh: async () => undefined,
      changed: () => undefined,
    },
    issues: world.issues,
  } as never;
  const inbox = {
    rules: world.rules,
    rulesService: world.service,
    statuses: { all: () => [{ projectKey: 'PAY', statuses: [] }] },
    notifications: world.notifications,
    inbox: world.inbox,
    setNotifier: () => undefined,
  } as never;
  registerRules(context, {} as never, data, inbox);
  return { world, run };
}

describe('the scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW + 60_000 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a slot that comes while running starts its drafts', () => {
    const { world, run } = launch({ [DIGEST]: NOW + 30_000 });
    expect(world.runLog()).toEqual([]);
    world.clock.now = NOW + 24 * HOUR;
    vi.advanceTimersByTime(24 * HOUR);
    expect(world.runLog()).toEqual([
      { trigger: 'schedule', source: 'schedule', dry_run: 0 },
    ]);
    expect(run).toHaveBeenCalledWith(
      'assistant.runSkill',
      expect.objectContaining({ skillId: 'notes' }),
      null,
    );
  });

  // Known: the launch's run happens before `onDrafts` is set (and before the
  // Assistant registers its command), so a catch-up's run is logged as asked
  // and never starts. Reported, not fixed: it needs a change outside rules.
  it('a catch-up at launch starts its drafts', () => {
    const { world, run } = launch({ [DIGEST]: NOW - 24 * HOUR });
    vi.advanceTimersToNextTimer();
    expect(world.runLog()).toHaveLength(1);
    expect(run).toHaveBeenCalled();
  });
});
