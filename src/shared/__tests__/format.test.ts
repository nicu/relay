import { describe, expect, it } from 'vitest';
import { MockDayOff } from '../../test/mocks/src/shared/calendar.mock';
import { parseIsoDate } from '../calendar';
import {
  formatAgo,
  commonFolder,
  counted,
  formatBytes,
  formatDay,
  formatDayOff,
  formatDays,
  formatDaysAgo,
  formatDuration,
  formatHours,
  formatMinutes,
  formatSeconds,
  formatShortDay,
  formatStorageSize,
  initials,
  listed,
  plural,
  sentenceCase,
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

describe('listed', () => {
  it('lists words as a sentence does', () => {
    expect(listed([])).toBe('');
    expect(listed(['a'])).toBe('a');
    expect(listed(['a', 'b'])).toBe('a and b');
    expect(listed(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('commonFolder', () => {
  it('finds the folder files share, if any', () => {
    expect(commonFolder(['web/orders/a.ts', 'web/orders/b/c.ts'])).toBe(
      'web/orders',
    );
    expect(commonFolder(['web/a.ts', 'api/b.ts'])).toBeNull();
    expect(commonFolder(['a.ts'])).toBeNull();
    expect(commonFolder([])).toBeNull();
  });
});

describe('formatSeconds', () => {
  it('keeps a tenth under ten seconds', () => {
    expect(formatSeconds(300)).toBe('0.3s');
    expect(formatSeconds(12_000)).toBe('12s');
    expect(formatSeconds(65_000)).toBe('1m 05s');
  });
});

describe('counted', () => {
  it('reads one, many and grouped thousands', () => {
    expect(counted(1, 'commit')).toBe('1 commit');
    expect(counted(0, 'commit')).toBe('0 commits');
    expect(counted(1234, 'commit')).toBe(`${(1234).toLocaleString()} commits`);
    expect(counted(2, 'match', 'matches')).toBe('2 matches');
  });
});

describe('sentenceCase', () => {
  it('starts upper case, and leaves empty text empty', () => {
    expect(sentenceCase('status → Done')).toBe('Status → Done');
    expect(sentenceCase('')).toBe('');
  });
});

describe('formatShortDay', () => {
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const month = new Intl.DateTimeFormat(undefined, { month: 'short' });
  const JUNE_25 = new Date(2026, 5, 25, 10);
  const JUNE_2 = new Date(2026, 5, 2, 10);
  const MAY_30 = new Date(2026, 4, 30, 10);
  const DEC_30_LAST_YEAR = new Date(2025, 11, 30, 10);
  const near = JUNE_25.getTime();

  it('says the weekday and the date', () => {
    expect(formatShortDay(JUNE_25.getTime())).toBe(
      `${weekday.format(JUNE_25)} 25`,
    );
  });

  it('adds the month when asked', () => {
    expect(formatShortDay(JUNE_25, { month: true })).toBe(
      `${weekday.format(JUNE_25)} 25 ${month.format(JUNE_25)}`,
    );
  });

  it('leaves the month out when it is the near day’s', () => {
    expect(formatShortDay(JUNE_2.getTime(), { near })).toBe(
      `${weekday.format(JUNE_2)} 2`,
    );
  });

  it('adds the month when it isn’t the near day’s', () => {
    expect(formatShortDay(MAY_30.getTime(), { near })).toBe(
      `${weekday.format(MAY_30)} 30 ${month.format(MAY_30)}`,
    );
  });

  it('adds the month and year when the year isn’t the near day’s', () => {
    expect(formatShortDay(DEC_30_LAST_YEAR.getTime(), { near })).toBe(
      `${weekday.format(DEC_30_LAST_YEAR)} 30 ${month.format(DEC_30_LAST_YEAR)} 2025`,
    );
  });

  it('adds the month and year for the same month of another year', () => {
    const lastJune = new Date(2025, 5, 25, 10);
    expect(formatShortDay(lastJune.getTime(), { near })).toBe(
      `${weekday.format(lastJune)} 25 ${month.format(lastJune)} 2025`,
    );
  });
});

describe('formatAgo', () => {
  const now = new Date(2026, 10, 21, 12).getTime();
  it('says how long ago', () => {
    expect(formatAgo(now - 30_000, now)).toBe('just now');
    expect(formatAgo(now - 3 * 60_000, now)).toBe('3 minutes ago');
  });

  it('is never in the future: a lagging now reads as just now', () => {
    expect(formatAgo(now + 13 * 60_000, now)).toBe('just now');
  });
});

describe('plural', () => {
  it('says one, else many', () => {
    expect(plural(1, 'rule')).toBe('1 rule');
    expect(plural(0, 'rule')).toBe('0 rules');
    expect(plural(2, 'match', 'matches')).toBe('2 matches');
  });
});

describe('durations', () => {
  it('reads compact units, the smaller padded after the larger', () => {
    expect(formatDuration(40)).toBe('40s');
    expect(formatDuration(45 * 60)).toBe('45m');
    expect(formatDuration(65 * 60)).toBe('1h 05m');
    expect(formatDuration(6 * 3600)).toBe('6h');
    expect(formatMinutes(90)).toBe('1h 30m');
    expect(formatMinutes(5)).toBe('5m');
  });

  it('says whole days in words', () => {
    expect(formatHours(4)).toBe('4h');
    expect(formatHours(36)).toBe('36h');
    expect(formatHours(48)).toBe('2 days');
    expect(formatHours(24)).toBe('1 day');
    expect(formatDays(1)).toBe('1 day');
  });
});

describe('formatDaysAgo', () => {
  const now = new Date(2026, 10, 24, 9).getTime();
  it('counts calendar days', () => {
    expect(formatDaysAgo(new Date(2026, 10, 24, 1).getTime(), now)).toBe(
      'today',
    );
    expect(formatDaysAgo(new Date(2026, 10, 23, 23).getTime(), now)).toBe(
      'yesterday',
    );
    expect(formatDaysAgo(new Date(2026, 10, 12, 12).getTime(), now)).toBe(
      '12 days ago',
    );
  });
});

describe('initials', () => {
  it('takes the first and last words’ letters', () => {
    expect(initials('Ana Pop')).toBe('AP');
    expect(initials('Ana Maria Pop')).toBe('AP');
    expect(initials('side-co')).toBe('SC');
    expect(initials('acme')).toBe('AC');
    expect(initials('127.0.0.1')).toBe('12');
    expect(initials('')).toBe('?');
  });
});
