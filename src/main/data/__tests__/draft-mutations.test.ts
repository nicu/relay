// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dayStart, HOUR_MS } from '../../../shared/calendar';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import { testDatabase } from '../../../test/db';
import { createIssueRepository } from '../../db/issues';
import {
  createWorklogDraftRepository,
  type DraftRow,
} from '../../db/worklog-drafts';
import { createWorklogRepository } from '../../db/worklogs';
import { createTimerRepository } from '../../db/timers';
import { createDraftMutations } from '../draft-mutations';
import type { Queries } from '../queries';

// Tue 20 Oct 2026, a working day of 8 hours from 9:00 (the defaults).
const DAY = '2026-10-20';
const at = (hours: number) => dayStart(DAY) + hours * HOUR_MS;
const H = 3600;

const row = (
  id: string,
  key: string,
  from: number,
  hours: number,
): DraftRow => ({
  id,
  day: DAY,
  issueKey: key,
  startedAt: at(from),
  seconds: hours * H,
  carried: false,
  reason: '1 comment',
  evidence: [],
});

function world(prefs: Partial<Preferences> = {}) {
  const db = testDatabase();
  const drafts = createWorklogDraftRepository(db);
  const signals: {
    id: string;
    at: number;
    kind: 'comment';
    issueKey: string;
    label: string;
  }[] = [];
  const mutations = createDraftMutations({
    drafts,
    issues: createIssueRepository(db),
    worklogs: createWorklogRepository(db),
    activity: (() => ({ data: { signals } })) as unknown as Queries['activity'],
    logTime: { run: () => undefined },
    preferences: () => ({ ...DEFAULT_PREFERENCES, ...prefs }),
    me: () => 'me-1',
    projects: () => ['PAY'],
  });
  // A day shared out as generated: 3h, 3h, 2h.
  drafts.put([
    row('draft-a', 'PAY-1', 9, 3),
    row('draft-b', 'PAY-2', 12, 3),
    row('draft-c', 'PAY-3', 15, 2),
  ]);
  const times = () =>
    Object.fromEntries(
      drafts
        .range(DAY, '2026-10-21')
        .map((d) => [
          d.id,
          [(d.startedAt - dayStart(DAY)) / HOUR_MS, d.seconds / H, !!d.pinned],
        ]),
    );
  return { drafts, mutations, signals, times };
}

/** Runs a mutation as a window does: its undo plan captured, then applied. */
function apply<P>(impl: { undoable?: (params: P) => unknown }, params: P) {
  const plan = impl.undoable?.(params) as {
    done: string;
    capture: () => () => void;
    apply: () => void;
  };
  const revert = plan.capture();
  plan.apply();
  return { done: plan.done, undo: revert };
}

describe('resizing a draft', () => {
  it('pins it, and leaves the others be with Auto-fit off', () => {
    const { mutations, times } = world();
    apply(mutations.worklogDraftsMove, { id: 'draft-a', seconds: 5 * H });
    expect(times()).toEqual({
      'draft-a': [9, 5, true],
      'draft-b': [12, 3, false],
      'draft-c': [15, 2, false],
    });
  });

  it('with Auto-fit on, the others share what is left, one after another; undo puts all back', () => {
    const { mutations, times } = world({ autoFitDrafts: true });
    const before = times();
    const { done, undo } = apply(mutations.worklogDraftsMove, {
      id: 'draft-a',
      seconds: 5 * H,
    });
    expect(done).toBe('Resized draft on PAY-1; fitted 2 other drafts');
    // 3h left, shared 3:2.
    expect(times()).toEqual({
      'draft-a': [9, 5, true],
      'draft-b': [14, 1.75, false],
      'draft-c': [15.75, 1.25, false],
    });
    undo();
    expect(times()).toEqual(before);
  });

  it('with Auto-fit on, a shorter one gives its time to the others', () => {
    const { mutations, times } = world({ autoFitDrafts: true });
    apply(mutations.worklogDraftsMove, { id: 'draft-b', seconds: 1 * H });
    // b is set at 12–13: a keeps 9–12 before it, c fills the 4h after.
    expect(times()).toEqual({
      'draft-a': [9, 3, false],
      'draft-b': [12, 1, true],
      'draft-c': [13, 4, false],
    });
  });
});

describe('generating again', () => {
  it('keeps the drafts the user set, and shares the rest of the day around them', () => {
    const { mutations, drafts, signals } = world();
    signals.push(
      {
        id: 's1',
        at: at(10),
        kind: 'comment',
        issueKey: 'PAY-1',
        label: 'A comment',
      },
      {
        id: 's2',
        at: at(11),
        kind: 'comment',
        issueKey: 'PAY-2',
        label: 'A comment',
      },
    );
    apply(mutations.worklogDraftsMove, { id: 'draft-a', seconds: 5 * H });
    const { done } = apply(mutations.worklogDraftsGenerate, {
      from: DAY,
      to: '2026-10-21',
    });
    expect(done).toMatch(/^Made 1 timesheet draft for/);
    const rows = drafts.range(DAY, '2026-10-21');
    expect(rows.map((d) => [d.issueKey, d.seconds / H, !!d.pinned])).toEqual([
      ['PAY-1', 5, true],
      ['PAY-2', 3, false],
    ]);
    expect(rows[1].startedAt).toBe(at(14));
  });
});

describe('pinning and unpinning', () => {
  it('unpins a draft, undo pins it back; unpinned, Auto-fit moves it again', () => {
    const { mutations, times } = world({ autoFitDrafts: true });
    apply(mutations.worklogDraftsMove, { id: 'draft-a', seconds: 5 * H });
    const { done, undo } = apply(mutations.worklogDraftsPin, {
      ids: ['draft-a'],
      pinned: false,
    });
    expect(done).toBe('Unpinned draft on PAY-1');
    expect(times()['draft-a'][2]).toBe(false);
    undo();
    expect(times()['draft-a'][2]).toBe(true);

    apply(mutations.worklogDraftsPin, { ids: ['draft-a'], pinned: false });
    // b moved to 9:00 takes a's place: a follows it.
    apply(mutations.worklogDraftsMove, { id: 'draft-b', startedAt: at(9) });
    expect(times()['draft-a'][0]).toBeGreaterThan(9);
  });

  it('pins drafts so Auto-fit leaves them be; one already pinned is no change', () => {
    const { mutations, times } = world({ autoFitDrafts: true });
    const { done } = apply(mutations.worklogDraftsPin, {
      ids: ['draft-a', 'draft-b'],
      pinned: true,
    });
    expect(done).toBe('Pinned 2 drafts');
    expect(
      mutations.worklogDraftsPin.undoable?.({ ids: ['draft-a'], pinned: true }),
    ).toBeNull();

    apply(mutations.worklogDraftsMove, { id: 'draft-c', seconds: 1 * H });
    expect(times()).toEqual({
      'draft-a': [9, 3, true],
      'draft-b': [12, 3, true],
      'draft-c': [15, 1, true],
    });
  });
});

describe('timers on the Timesheet', () => {
  // PAY-4 timed 18 real minutes, from 9:00; PAY-5 50, from 13:00.
  function timed() {
    const db = testDatabase();
    const drafts = createWorklogDraftRepository(db);
    const timers = createTimerRepository(db);
    const entry = (id: string, key: string, from: number, minutes: number) => ({
      id,
      issueKey: key,
      day: DAY,
      startedAt: at(from),
      seconds: minutes * 60,
      runningSince: null,
      source: 'manual' as const,
    });
    timers.put([
      entry('timer-4', 'PAY-4', 9, 18),
      entry('timer-5', 'PAY-5', 13, 50),
    ]);
    const logs: { key: string; seconds: number }[] = [];
    const signals = [
      {
        id: 'c-1',
        at: at(10),
        kind: 'comment' as const,
        issueKey: 'PAY-1',
        label: 'A comment',
      },
    ];
    const mutations = createDraftMutations({
      drafts,
      issues: createIssueRepository(db),
      worklogs: createWorklogRepository(db),
      activity: (() => ({
        data: { signals },
      })) as unknown as Queries['activity'],
      logTime: { run: (log) => void logs.push(log) },
      preferences: () => DEFAULT_PREFERENCES,
      me: () => 'me-1',
      projects: () => ['PAY'],
      timers,
    });
    return { drafts, timers, mutations, logs };
  }

  it('fills only the time around them, and never makes them drafts', () => {
    const { drafts, mutations } = timed();
    mutations.worklogDraftsGenerate.run({ from: DAY, to: '2026-10-21' });
    const rows = drafts.range(DAY, '2026-10-21');
    expect(rows.map((d) => d.issueKey)).toEqual(['PAY-1']);
    // The 8-hour day less the timers as they'll be logged (30m and 1h).
    expect(rows[0].seconds).toBe(6.5 * H);
  });

  it('accepts them rounded up, and takes them off the timers', () => {
    const { timers, mutations, logs } = timed();
    mutations.worklogDraftsAccept.run({ ids: ['timer-4', 'timer-5'] });
    expect(logs.map((log) => [log.key, log.seconds / 60])).toEqual([
      ['PAY-4', 30],
      ['PAY-5', 60],
    ]);
    expect(timers.byIds(['timer-4', 'timer-5'])).toEqual([]);
  });
});
