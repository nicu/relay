import { describe, expect, it } from 'vitest';
import { MockDayOff } from '../../test/mocks/src/shared/calendar.mock';
import { dayOffLength } from '../calendar';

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
