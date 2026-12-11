import { describe, expect, it } from 'vitest';
import { dayStart, HOUR_MS } from '../calendar';
import { movedEntry, resizedEntry } from '../timesheet-drag';

const MINUTE = 60_000;
const at = (day: string, hours: number) => dayStart(day) + hours * HOUR_MS;
const step = { stepMinutes: 15 };

describe('movedEntry', () => {
  const entry = { startedAt: at('2026-10-20', 9), seconds: 3600 };

  it('moves to another time and day, its length kept', () => {
    expect(
      movedEntry(entry, { day: '2026-10-22', hours: 1.5, ...step }),
    ).toEqual({ startedAt: at('2026-10-22', 10.5), seconds: 3600 });
  });

  it('snaps the start to the step', () => {
    // 9:00 + 22 minutes lands on 9:15.
    const moved = movedEntry(entry, {
      day: '2026-10-20',
      hours: 22 / 60,
      ...step,
    });
    expect(moved.startedAt).toBe(at('2026-10-20', 9) + 15 * MINUTE);
  });

  it('stays in its day: never before midnight, ending by the next', () => {
    expect(
      movedEntry(entry, { day: '2026-10-20', hours: -12, ...step }).startedAt,
    ).toBe(at('2026-10-20', 0));
    expect(
      movedEntry(entry, { day: '2026-10-20', hours: 20, ...step }).startedAt,
    ).toBe(at('2026-10-20', 23));
  });
});

describe('resizedEntry', () => {
  const entry = { startedAt: at('2026-10-20', 9), seconds: 3600 };

  it('changes the length in steps, its start kept', () => {
    expect(resizedEntry(entry, { hours: 0.6, ...step })).toEqual({
      startedAt: entry.startedAt,
      seconds: 3600 + 30 * 60,
    });
  });

  it('keeps one step at least', () => {
    expect(resizedEntry(entry, { hours: -5, ...step }).seconds).toBe(15 * 60);
  });

  it('ends by midnight', () => {
    expect(resizedEntry(entry, { hours: 30, ...step }).seconds).toBe(15 * 3600);
  });
});

describe('movedEntry across a clock change', () => {
  it('lands at the clock time on a 23-hour day', () => {
    // Clocks went on an hour on 29 Mar 2026 (Europe/Bucharest).
    const entry = {
      startedAt: new Date(2026, 2, 28, 9).getTime(),
      seconds: 3600,
    };
    expect(
      movedEntry(entry, { day: '2026-03-29', hours: 0, ...step }).startedAt,
    ).toBe(new Date(2026, 2, 29, 9).getTime());
  });
});
