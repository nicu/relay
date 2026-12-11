import { describe, expect, it } from 'vitest';
import { MockDayOff } from '../../test/mocks/src/shared/calendar.mock';
import { dayEnd, dayOffLength, dayStart, placeDay } from '../calendar';

describe('dayOffLength', () => {
  it('counts both ends', () => {
    const one = MockDayOff({ start: '2025-12-22', end: '2025-12-22' });
    const range = MockDayOff({ start: '2025-12-22', end: '2026-01-02' });
    expect(dayOffLength(one)).toBe(1);
    expect(dayOffLength(range)).toBe(12);
  });

  it('stays whole across a clock change', () => {
    const spring = MockDayOff({ start: '2026-03-28', end: '2026-03-30' });
    const autumn = MockDayOff({ start: '2026-10-24', end: '2026-10-26' });
    expect(dayOffLength(spring)).toBe(3);
    expect(dayOffLength(autumn)).toBe(3);
  });
});

describe('dayEnd', () => {
  it('is the next midnight, 23 or 25 hours on a clock change', () => {
    const HOUR = 3_600_000;
    expect(dayEnd('2026-03-29') - dayStart('2026-03-29')).toBe(23 * HOUR);
    expect(dayEnd('2026-10-25') - dayStart('2026-10-25')).toBe(25 * HOUR);
  });

  it('keeps a 25-hour day’s last hour in that day', () => {
    const late = {
      startedAt: new Date(2026, 9, 25, 23, 30).getTime(),
      seconds: 900,
    };
    const { placed } = placeDay('2026-10-25', [late], {
      stacked: false,
      from: 0,
    });
    expect(placed).toMatchObject([{ start: 23.5, end: 23.75 }]);
  });
});
