// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
import type { TimersState } from '../../../shared/timers';
import { toolHarness } from '../../mcp/__tests__/harness';
import { createTimerRepository } from '../../db/timers';
import { registerTimers } from '../../features/timers';
import { registerWriteCommands } from '../../features/write-commands';
import { createWrite, type Mutations } from '../mutations';
import { createTimerMutations } from '../timer-mutations';
import { createDraftMutations } from '../draft-mutations';
import { createWorklogDraftRepository } from '../../db/worklog-drafts';
import { createIssueRepository } from '../../db/issues';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { UndoPlan } from '../undo';

vi.mock('electron', () => {
  throw new Error('Timers need no Electron.');
});

// Timers (docs/plans/playbooks.md › Timers) on a real database: one entry
// per issue per day, the `timer.*` commands an undo step each from a window,
// the `timers` store they keep, and the Timesheet's drags on an entry.

type Handler = (params: unknown, origin: { window: unknown }) => unknown;
const M = 60_000;

function setup() {
  const harness = toolHarness();
  const repo = createTimerRepository(harness.db);
  let clock = new Date('2026-11-18T09:00:00').getTime();
  vi.setSystemTime(clock);
  const drafts = createWorklogDraftRepository(harness.db);
  // A day already logged: 7 of its 8 hours.
  const logged = { seconds: 7 * 3600 };
  const worklogs = {
    week: () => [
      {
        id: 'w-1',
        issueKey: 'PAY-9',
        issueSummary: '',
        startedAt: new Date('2026-11-18T08:00:00').getTime(),
        seconds: logged.seconds,
      },
    ],
  };
  const logs: { key: string; seconds: number }[] = [];
  const mutations = {
    ...harness.mutations,
    ...createTimerMutations({ timers: repo, now: () => clock }),
    ...createDraftMutations({
      drafts,
      issues: createIssueRepository(harness.db),
      worklogs: worklogs as never,
      activity: (() => ({ data: { signals: [] } })) as never,
      logTime: {
        run: (log) => void logs.push(log),
        undoable: (log) => ({
          label: `Log ${log.key}`,
          done: `Logged ${log.key}`,
          capture: () => () => void logs.pop(),
          apply: () => void logs.push(log),
        }),
      },
      preferences: () => DEFAULT_PREFERENCES,
      me: () => 'me-1',
      projects: () => ['PAY'],
      timers: repo,
    }),
  } as Mutations;
  const steps: { plan: UndoPlan; revert: () => void }[] = [];
  const listeners: ((topics: Topic[]) => void)[] = [];
  const announce = (topics: Topic[]) =>
    listeners.forEach((listener) => listener(topics));
  const write = createWrite(
    mutations,
    (plan) => {
      const revert = plan.capture();
      plan.apply();
      steps.push({ plan, revert });
    },
    announce,
  );
  const handlers = new Map<string, Handler>();
  let store: TimersState = { day: '', entries: [] };
  const power = new Map<string, () => void>();
  const notified: { title: string; body: string }[] = [];
  const settings = new Map<string, unknown>();
  const context = {
    settings: {
      get: (key: string) => settings.get(key),
      set: (key: string, value: unknown) => void settings.set(key, value),
    },
    outbound: {
      notify: (note: { title: string; body: string }) =>
        void notified.push(note),
    },
    windows: { open: () => undefined },
    commands: {
      handle: (id: string, fn: Handler) => void handlers.set(id, fn),
    },
    scope: { interval: () => undefined },
    stores: {
      define: (_id: string, value: TimersState) => (store = value),
      set: (_id: string, value: TimersState) => (store = value),
      get: (id: string) =>
        id === 'app.preferences' ? DEFAULT_PREFERENCES : store,
    },
  };
  registerTimers(context as never, {
    write,
    timers: repo,
    summaries: (keys) => new Map(keys.map((key) => [key, `Summary of ${key}`])),
    onChanged: (listener) => void listeners.push(listener),
    changed: announce,
    drafts,
    worklogs: worklogs as never,
    lastSignal: () => undefined,
    power: {
      on: (event, listener) => void power.set(event, listener),
      idleSeconds: () => 0,
    },
  });
  // The Timesheet's drags and ⌫ (`worklog.*`), which route a timer's entry.
  registerWriteCommands(
    context as never,
    write,
    {} as never,
    {} as never,
    () => undefined,
    {} as never,
  );
  const command = (id: string, params?: unknown, inWindow = true) =>
    handlers.get(id)?.(params, { window: inWindow ? {} : null });
  const tick = (minutes: number) => {
    clock += minutes * M;
    vi.setSystemTime(clock);
  };
  const today = () => repo.between('2026-11-18', '2026-11-19');
  return {
    repo,
    steps,
    command,
    tick,
    today,
    logs,
    logged,
    power,
    notified,
    store: () => store,
  };
}

describe('timers', () => {
  it('runs several at once, one entry per issue, and the store follows', () => {
    const { command, store } = setup();
    command('timers.start', { key: 'pay-1' });
    command('timers.start', { key: 'PAY-2' });
    command('timers.start', { key: 'PAY-1' });
    expect(store().entries.map((entry) => entry.issueKey)).toEqual([
      'PAY-1',
      'PAY-2',
    ]);
    expect(store().entries[0].summary).toBe('Summary of PAY-1');
  });

  it('resumes: started again, the day’s entry keeps its start and adds on', () => {
    const { command, tick, today } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(10);
    command('timers.stop', { key: 'PAY-1' });
    tick(30);
    command('timers.start', { key: 'PAY-1' });
    tick(5);
    command('timers.stop', { key: 'PAY-1' });
    const [entry] = today();
    expect(today()).toHaveLength(1);
    expect(entry.seconds).toBe(15 * 60);
    expect(entry.startedAt).toBe(new Date('2026-11-18T09:00:00').getTime());
    expect(entry.runningSince).toBeNull();
  });

  it('stops, and undo runs it again', () => {
    const { command, steps, tick, today } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(30);
    command('timers.stop', { key: 'PAY-1' });
    expect(today()[0].seconds).toBe(30 * 60);
    expect(steps.at(-1)?.plan.done).toBe('Stopped timer on PAY-1');
    steps.at(-1)?.revert();
    expect(today()[0].runningSince).not.toBeNull();
  });

  it('switches: the others stop, in one undo step', () => {
    const { command, steps, tick, repo } = setup();
    command('timers.start', { key: 'PAY-1' });
    command('timers.start', { key: 'PAY-2' });
    tick(10);
    command('timers.switch', { key: 'PAY-3' });
    expect(repo.running().map((entry) => entry.issueKey)).toEqual(['PAY-3']);
    expect(steps.at(-1)?.plan.done).toBe(
      'Started timer on PAY-3; stopped 2 issues',
    );
    steps.at(-1)?.revert();
    expect(repo.running().map((entry) => entry.issueKey)).toEqual([
      'PAY-1',
      'PAY-2',
    ]);
  });

  it('takes a stopped one off the sidebar until it runs again', () => {
    const { command, tick, store } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(5);
    command('timers.stop', { key: 'PAY-1' });
    command('timers.hide', { key: 'PAY-1' });
    expect(store().entries[0].hidden).toBe(true);
    command('timers.start', { key: 'PAY-1' });
    expect(store().entries[0].hidden).toBeFalsy();
  });

  it('adds forgotten time to the day’s entry, and refuses the future', () => {
    const { command, tick, today } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(10);
    command('timers.stop', { key: 'PAY-1' });
    tick(60);
    const early = new Date('2026-11-18T08:00:00').getTime();
    command('timers.add', { key: 'PAY-1', startedAt: early, seconds: 20 * 60 });
    expect(today().map((one) => [one.startedAt, one.seconds])).toEqual([
      [early, 30 * 60],
    ]);
    expect(() =>
      command('timers.adjust', { id: today()[0].id, seconds: 10 * 3600 }),
    ).toThrow(/future/);
  });

  it('a drag sets its start or its time; a running one runs on', () => {
    const { command, tick, today } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(30);
    const { id } = today()[0];
    const start = new Date('2026-11-18T08:45:00').getTime();
    command('worklogs.move', { id, startedAt: start });
    command('worklogs.resize', { id, seconds: 20 * 60 });
    let [entry] = today();
    expect([entry.startedAt, entry.seconds]).toEqual([start, 20 * 60]);
    expect(entry.runningSince).not.toBeNull();
    tick(5);
    command('timers.stop', { key: 'PAY-1' });
    [entry] = today();
    expect(entry.seconds).toBe(25 * 60);
    command('worklogs.delete', { ids: [id] });
    expect(today()).toEqual([]);
  });

  it('is not an undo step from MCP or automation', () => {
    const { command, steps, store } = setup();
    command('timers.start', { key: 'PAY-1' }, false);
    expect(steps).toEqual([]);
    expect(store().entries[0].source).toBe('agent');
  });

  it('keeps where each start came from', () => {
    const { command, repo, today, tick } = setup();
    command('timers.start', { key: 'PAY-1', from: 'sidebar' });
    tick(1);
    // A window's command with nothing more said: ⌘K or a shortcut.
    command('timers.start', { key: 'PAY-2' });
    // Automation says nothing: unknown.
    command('timers.start', { key: 'PAY-3' }, false);
    expect(today().map((entry) => entry.startedFrom)).toEqual([
      'sidebar',
      'window',
      undefined,
    ]);
    expect(
      repo.events(today()[0].id).map((event) => [event.kind, event.from]),
    ).toEqual([['start', 'sidebar']]);
  });

  it('accepts a timer rounded up, when the day keeps to its hours', () => {
    const { command, tick, today, logs, logged } = setup();
    logged.seconds = 6 * 3600;
    command('timers.start', { key: 'PAY-1' });
    tick(22);
    command('timers.stop', { key: 'PAY-1' });
    const { id } = today()[0];
    expect(command('timesheet.acceptDrafts', { ids: [id] })).toEqual({
      state: 'done',
      count: 1,
    });
    // 22 real minutes logged as 30.
    expect(logs).toEqual([
      expect.objectContaining({ key: 'PAY-1', seconds: 30 * 60 }),
    ]);
    expect(today()).toEqual([]);
  });

  it('past the working day, says which day and logs nothing until confirmed', () => {
    const { command, tick, today, logs, logged } = setup();
    logged.seconds = 7 * 3600 + 45 * 60;
    command('timers.start', { key: 'PAY-1' });
    tick(22);
    command('timers.stop', { key: 'PAY-1' });
    const { id } = today()[0];
    expect(command('timesheet.acceptDrafts', { ids: [id] })).toEqual({
      state: 'over',
      days: [
        { day: '2026-11-18', total: 8 * 3600 + 15 * 60, workday: 8 * 3600 },
      ],
    });
    expect(logs).toEqual([]);
    expect(
      command('timesheet.acceptDrafts', { ids: [id], overtime: true }),
    ).toEqual({
      state: 'done',
      count: 1,
    });
    expect(logs).toHaveLength(1);
  });

  it('waits for a running timer to stop before accepting it', () => {
    const { command, tick, today } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(10);
    expect(command('timesheet.acceptDrafts', { ids: [today()[0].id] })).toEqual(
      {
        state: 'nothing',
      },
    );
  });

  it('marks a lock on a running timer, offers to end it there, and tells once', () => {
    const { command, tick, power, notified, store, repo, today } = setup();
    command('timers.start', { key: 'PAY-1' });
    tick(20);
    power.get('lock-screen')?.();
    tick(60);
    power.get('unlock-screen')?.();
    const { id } = today()[0];
    expect(repo.events(id).map((event) => event.kind)).toEqual([
      'start',
      'lock',
      'unlock',
    ]);
    const suggested = store().suggested?.[id];
    expect(suggested).toMatchObject({
      at: new Date('2026-11-18T09:20:00').getTime(),
      why: 'away',
    });
    expect(notified).toHaveLength(1);
    expect(notified[0].title).toBe('Still working on PAY-1?');
    power.get('unlock-screen')?.();
    expect(notified).toHaveLength(1);
    // Ended there: 20 minutes, the hour away left out.
    command('timers.stop', { ids: [id], at: suggested?.at });
    expect(today()[0].seconds).toBe(20 * 60);
  });
});
