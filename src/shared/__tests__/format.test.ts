import { describe, expect, it } from 'vitest';
import { MockDayOff } from '../../test/mocks/src/shared/calendar.mock';
import { parseIsoDate } from '../calendar';
import {
  formatBytes,
  formatDay,
  formatDayOff,
  formatStorageSize,
} from '../format';

const GB = 1024 * 1024 * 1024;

describe('formatStorageSize', () => {
  it('reads as formatBytes under a gigabyte', () => {
    expect(formatStorageSize(0)).toBe('0 B');
    expect(formatStorageSize(GB - 1)).toBe(formatBytes(GB - 1));
  });

  it('keeps one decimal from a gigabyte up', () => {
    expect(formatStorageSize(GB)).toBe('1.0 GB');
    expect(formatStorageSize(1.25 * GB)).toBe('1.3 GB');
  });
});

describe('formatDayOff', () => {
  const day = (iso: string) => formatDay(parseIsoDate(iso), { year: true });

  it('names one day once', () => {
    const off = MockDayOff({ start: '2025-12-22', end: '2025-12-22' });
    expect(formatDayOff(off)).toBe(day('2025-12-22'));
  });

  it('spans a range with both ends', () => {
    const off = MockDayOff({ start: '2025-12-22', end: '2026-01-02' });
    expect(formatDayOff(off)).toBe(
      `${day('2025-12-22')} – ${day('2026-01-02')}`,
    );
  });
});
