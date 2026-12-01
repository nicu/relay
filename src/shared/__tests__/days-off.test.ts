import { describe, expect, it } from 'vitest';
import { withDaysOff, withoutDaysOff } from '../calendar';

const WEEK = { start: '2026-12-07', end: '2026-12-11' };

describe('withDaysOff', () => {
  it('adds a day, or a range, in order', () => {
    expect(withDaysOff([WEEK], '2026-12-01')).toEqual([
      { start: '2026-12-01', end: '2026-12-01' },
      WEEK,
    ]);
    expect(withDaysOff([], '2026-12-15', '2026-12-14')).toEqual([
      { start: '2026-12-14', end: '2026-12-15' },
    ]);
  });

  it('changes nothing for a day already off', () => {
    expect(withDaysOff([WEEK], '2026-12-09')).toEqual([WEEK]);
    expect(withDaysOff([WEEK], '2026-12-08', '2026-12-10')).toEqual([WEEK]);
  });
});

describe('withoutDaysOff', () => {
  it('drops a single day off', () => {
    const one = { start: '2026-12-01', end: '2026-12-01' };
    expect(withoutDaysOff([one, WEEK], '2026-12-01')).toEqual([WEEK]);
  });

  it('splits a range around a day taken from its middle', () => {
    expect(withoutDaysOff([WEEK], '2026-12-09')).toEqual([
      { start: '2026-12-07', end: '2026-12-08' },
      { start: '2026-12-10', end: '2026-12-11' },
    ]);
  });

  it('trims a range at either end, and leaves others alone', () => {
    const other = { start: '2026-12-24', end: '2026-12-26' };
    expect(withoutDaysOff([WEEK, other], '2026-12-07')).toEqual([
      { start: '2026-12-08', end: '2026-12-11' },
      other,
    ]);
    expect(withoutDaysOff([WEEK], '2026-12-10', '2026-12-20')).toEqual([
      { start: '2026-12-07', end: '2026-12-09' },
    ]);
  });
});
