import { describe, expect, it } from 'vitest';
import { month, shortDay } from '../draftShape';

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const JUNE_25 = new Date(2026, 5, 25, 10);
const JUNE_2 = new Date(2026, 5, 2, 10);
const MAY_30 = new Date(2026, 4, 30, 10);
const DEC_30_LAST_YEAR = new Date(2025, 11, 30, 10);

describe('shortDay', () => {
  it('says the weekday and the date on the draft’s own day', () => {
    const at = JUNE_25.getTime();
    expect(shortDay(at)).toBe(`${weekday.format(JUNE_25)} 25`);
  });

  it('leaves the month out when it is the draft’s', () => {
    expect(shortDay(JUNE_2.getTime(), JUNE_25.getTime())).toBe(
      `${weekday.format(JUNE_2)} 2`,
    );
  });

  it('adds the month when it isn’t the draft’s', () => {
    expect(shortDay(MAY_30.getTime(), JUNE_25.getTime())).toBe(
      `${weekday.format(MAY_30)} 30 ${month.format(MAY_30)}`,
    );
  });

  it('adds the month and year when the year isn’t the draft’s', () => {
    expect(shortDay(DEC_30_LAST_YEAR.getTime(), JUNE_25.getTime())).toBe(
      `${weekday.format(DEC_30_LAST_YEAR)} 30 ${month.format(DEC_30_LAST_YEAR)} 2025`,
    );
  });

  it('adds the month and year for the same month of another year', () => {
    const lastJune = new Date(2025, 5, 25, 10);
    expect(shortDay(lastJune.getTime(), JUNE_25.getTime())).toBe(
      `${weekday.format(lastJune)} 25 ${month.format(lastJune)} 2025`,
    );
  });
});
