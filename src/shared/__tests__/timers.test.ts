import { describe, expect, it } from 'vitest';
import { placeInLanes, roundToStep } from '../calendar';
import { movedEntry, resizedEntry } from '../timesheet-drag';
import { daysOverWorkday, overtimeMessage } from '../timesheet';
import {
  clockLabel,
  entrySeconds,
  rolledOver,
  suggestTimerEnd,
  timedIssues,
  timerBoundsProblem,
  type ShownTimer,
  type TimerEntry,
} from '../timers';
import { formatDuration } from '../format';

const at = (time: string, day = '2026-11-18') =>
  new Date(`${day}T${time}:00`).getTime();
const DAY = '2026-11-18';

const entry = (
  issueKey: string,
  { start = '09:00', minutes = 0, since = null as string | null } = {},
): ShownTimer => ({
  id: `timer-${issueKey}`,
  issueKey,
  day: DAY,
  startedAt: at(start),
  seconds: minutes * 60,
  runningSince: since === null ? null : at(since),
  source: 'manual',
  summary: '',
});

describe('clockLabel', () => {
  it('reads hours and minutes', () => {
    expect(clockLabel(0)).toBe('0:00');
    expect(clockLabel(25 * 60 + 59)).toBe('0:25');
    expect(clockLabel(102 * 60)).toBe('1:42');
  });
});

describe('an entry’s time', () => {
  it('is what it held, and what runs now on top', () => {
    expect(entrySeconds(entry('PAY-1', { minutes: 20 }), at('12:00'))).toBe(
      20 * 60,
    );
    expect(
      entrySeconds(
        entry('PAY-1', { minutes: 20, since: '11:50' }),
        at('12:00'),
      ),
    ).toBe(30 * 60);
  });
});

describe('timerBoundsProblem', () => {
  const now = at('12:00');
  it('refuses the future', () => {
    expect(timerBoundsProblem(at('13:00'), 0, now)).toMatch(/future/);
    // Two hours from 11:00 would end at 13:00.
    expect(timerBoundsProblem(at('11:00'), 2 * 3600, now)).toMatch(/future/);
    expect(timerBoundsProblem(at('10:00'), 3600, now)).toBeNull();
  });
});

describe('timedIssues', () => {
  const state = (entries: ShownTimer[]) => ({ day: DAY, entries });

  it('lists the running first, each with its time today', () => {
    const issues = timedIssues(
      state([
        entry('PAY-2', { minutes: 20 }),
        entry('PAY-1', { minutes: 20, since: '10:00' }),
      ]),
      DAY,
      at('10:10'),
    );
    expect(
      issues.map((one) => [one.issueKey, one.running, one.seconds]),
    ).toEqual([
      ['PAY-1', true, 30 * 60],
      ['PAY-2', false, 20 * 60],
    ]);
  });

  it('leaves out those taken off with ×, until they run again', () => {
    const hidden = { ...entry('PAY-2', { minutes: 20 }), hidden: true };
    expect(timedIssues(state([hidden]), DAY, at('10:10'))).toEqual([]);
    expect(
      timedIssues(
        state([{ ...hidden, runningSince: at('10:00') }]),
        DAY,
        at('10:10'),
      ),
    ).toHaveLength(1);
  });
});

describe('rolledOver', () => {
  it('splits an entry running past midnight', () => {
    const running: TimerEntry = {
      ...entry('PAY-1', { minutes: 30, since: '23:00' }),
    };
    const ids = ['timer-next'];
    const days = rolledOver(running, at('01:00', '2026-11-19'), () =>
      ids.shift()!,
    );
    expect(
      days?.map((one) => [one.day, one.seconds / 60, one.runningSince]),
    ).toEqual([
      [DAY, 90, null],
      ['2026-11-19', 0, at('00:00', '2026-11-19')],
    ]);
    expect(rolledOver(running, at('23:30'), () => 'x')).toBeNull();
  });
});

describe('roundToStep', () => {
  it('rounds up to whole steps, never past the room left', () => {
    expect(roundToStep(18 * 60, 15)).toBe(30 * 60);
    expect(roundToStep(60, 15)).toBe(15 * 60);
    expect(roundToStep(15 * 60, 15)).toBe(15 * 60);
    // Up would be 45m, past the 40m the day has left: down to 30m.
    expect(roundToStep(38 * 60, 15, 40 * 60)).toBe(30 * 60);
  });
});

describe('short durations', () => {
  it('reads seconds under a minute', () => {
    expect(formatDuration(40)).toBe('40s');
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(90)).toBe('2m');
  });
});

describe('lanes by drawn size', () => {
  it('puts blocks whose boxes would touch side by side', () => {
    const items = [
      { item: 'a', start: 10, end: 10.01 },
      { item: 'b', start: 10.05, end: 10.06 },
    ];
    expect(placeInLanes(items).map((p) => p.lanes)).toEqual([1, 1]);
    expect(placeInLanes(items, 0.25).map((p) => [p.lane, p.lanes])).toEqual([
      [0, 2],
      [1, 2],
    ]);
  });
});

describe('dragging a timer', () => {
  it('moves by the minute and never past now', () => {
    const block = { startedAt: at('10:00'), seconds: 22 * 60 };
    const now = at('10:30');
    // 20 minutes longer would end at 10:42: it stops at now.
    expect(
      resizedEntry(block, { hours: 20 / 60, stepMinutes: 1, endsBy: now })
        .seconds,
    ).toBe(30 * 60);
    // 3 minutes longer, by the minute: 25m, not a 15-minute step.
    expect(
      resizedEntry(block, { hours: 3 / 60, stepMinutes: 1, endsBy: now })
        .seconds,
    ).toBe(25 * 60);
    // With the worklog step (⌥ or ⇧ held): the nearest 15 minutes.
    expect(
      resizedEntry(block, { hours: 3 / 60, stepMinutes: 15, endsBy: now })
        .seconds,
    ).toBe(30 * 60);
    // Moved an hour later, it can end at now at the latest.
    const moved = movedEntry(block, {
      day: DAY,
      hours: 1,
      stepMinutes: 1,
      endsBy: now,
    });
    expect(moved.startedAt + moved.seconds * 1000).toBeLessThanOrEqual(now);
  });

  it('stacked, drags as far as the current time’s line', () => {
    // Started 10:08, 22m so far; drawn from 09:00, the line at 10:30 is
    // 90 minutes below its top.
    const block = { startedAt: at('10:08'), seconds: 22 * 60 };
    const now = at('10:30');
    const drawnRoom = 90 * 60;
    // Grown by an hour: 82m, ending now, so started at 09:08.
    const grown = resizedEntry(block, {
      hours: 1,
      stepMinutes: 1,
      endsBy: now,
      drawnRoom,
    });
    expect([grown.startedAt, grown.seconds]).toEqual([
      now - 82 * 60_000,
      82 * 60,
    ]);
    // Past the line: it stops there.
    expect(
      resizedEntry(block, { hours: 3, stepMinutes: 1, endsBy: now, drawnRoom })
        .seconds,
    ).toBe(90 * 60);
    // Shrunk: its start stays.
    expect(
      resizedEntry(block, {
        hours: -10 / 60,
        stepMinutes: 1,
        endsBy: now,
        drawnRoom,
      }),
    ).toEqual({ startedAt: block.startedAt, seconds: 12 * 60 });
  });
});

describe('the working day when accepting', () => {
  it('names the days it would take past their hours', () => {
    const logs = [
      { startedAt: at('09:00'), seconds: 30 * 60 },
      { startedAt: at('09:00', '2026-11-19'), seconds: 30 * 60 },
    ];
    const loggedOn = (day: string) => (day === DAY ? 8 * 3600 : 0);
    const days = daysOverWorkday(logs, loggedOn, 8 * 3600);
    expect(days).toEqual([{ day: DAY, total: 8.5 * 3600, workday: 8 * 3600 }]);
    expect(overtimeMessage(days)).toMatch(/8h 30m, 30m over your 8h day/);
  });
});

describe('suggestTimerEnd', () => {
  const clock = (time: number) => new Date(time).toTimeString().slice(0, 5);
  const running = { runningSince: at('09:00'), issueKey: 'PAY-1' };
  const options = {
    events: [] as { kind: 'lock' | 'unlock' | 'idle'; at: number }[],
    workdayEnd: at('18:00'),
    clock,
  };

  it('offers nothing while the work goes on', () => {
    expect(
      suggestTimerEnd(running, {
        ...options,
        lastSignal: at('10:30'),
        now: at('11:00'),
      }),
    ).toBeNull();
    expect(
      suggestTimerEnd(
        { ...running, runningSince: null },
        {
          ...options,
          now: at('20:00'),
        },
      ),
    ).toBeNull();
  });

  it('offers the earliest of a lock, a quiet issue and the end of the day', () => {
    expect(
      suggestTimerEnd(running, {
        ...options,
        events: [
          { kind: 'lock', at: at('12:30') },
          { kind: 'unlock', at: at('13:30') },
        ],
        lastSignal: at('12:00'),
        now: at('13:40'),
      }),
    ).toEqual({
      at: at('12:30'),
      why: 'away',
      reason: 'the screen locked at 12:30',
    });
    // Quiet for two hours since the last commit.
    expect(
      suggestTimerEnd(running, {
        ...options,
        lastSignal: at('10:10'),
        now: at('12:15'),
      }),
    ).toMatchObject({ at: at('10:10'), why: 'quiet' });
    expect(
      suggestTimerEnd(running, {
        ...options,
        lastSignal: at('17:30'),
        now: at('18:30'),
      }),
    ).toMatchObject({ at: at('18:00'), why: 'workday' });
  });
});
