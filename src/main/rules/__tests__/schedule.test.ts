// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dueSummaries, lastSlot, nextSlot, nextWake } from '../schedule';
import { changeRule, HOUR, NOW, summaryRule } from './world';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
/** NOW is a Wednesday at noon. */
const WEDNESDAY = 3;
const noon = NOW;

describe('slots', () => {
  it('the last slot is at or before now', () => {
    expect(lastSlot(EVERY_DAY, '12:00', noon)).toBe(noon);
    expect(lastSlot(EVERY_DAY, '13:00', noon)).toBe(noon + HOUR - 24 * HOUR);
    expect(lastSlot([], '12:00', noon)).toBeNull();
  });

  it('the next slot is after now', () => {
    expect(nextSlot(EVERY_DAY, '13:00', noon)).toBe(noon + HOUR);
    expect(nextSlot([WEDNESDAY], '12:00', noon)).toBe(noon + 7 * 24 * HOUR);
    expect(nextSlot([], '12:00', noon)).toBeNull();
  });
});

describe('what’s due', () => {
  const digest = summaryRule({ id: 'digest', then: [] });

  it('a rule seen for the first time starts from its next slot', () => {
    expect(dueSummaries([digest], {}, noon + 1)).toEqual({
      last: { digest: noon + 1 },
      due: [],
      late: false,
    });
  });

  it('a slot that came is due, once', () => {
    const first = dueSummaries([digest], { digest: noon - 1 }, noon + 1);
    expect(first).toEqual({
      last: { digest: noon + 1 },
      due: ['digest'],
      late: false,
    });
    expect(dueSummaries([digest], first.last, noon + 2).due).toEqual([]);
  });

  it('a slot noticed long after was missed', () => {
    const seen = dueSummaries([digest], { digest: noon - 1 }, noon + HOUR);
    expect(seen.late).toBe(true);
  });

  it('a rule turned off starts again from its next slot', () => {
    const off = { ...digest, enabled: false };
    expect(dueSummaries([off], { digest: noon - 1 }, noon + 1)).toEqual({
      last: { digest: noon + 1 },
      due: [],
      late: false,
    });
  });

  it('forgets deleted rules and rules no longer summaries', () => {
    const other = changeRule({ id: 'other', then: [] });
    const stored = { other: 1, deleted: 1 };
    expect(dueSummaries([other], stored, noon).last).toEqual({});
    expect(stored).toEqual({ other: 1, deleted: 1 });
  });
});

describe('the next wake', () => {
  const soon = summaryRule({ id: 'soon', at: '12:30', then: [] });

  it('is the earliest slot, within an hour', () => {
    expect(nextWake([soon], noon, null)).toBe(noon + HOUR / 2);
    expect(nextWake([], noon, null)).toBe(noon + HOUR);
    const late = summaryRule({ id: 'late', at: '20:00', then: [] });
    expect(nextWake([late], noon, null)).toBe(noon + HOUR);
  });

  it('comes sooner for held notifications', () => {
    expect(nextWake([soon], noon, noon + 5)).toBe(noon + 5);
  });

  it('skips rules turned off', () => {
    expect(nextWake([{ ...soon, enabled: false }], noon, null)).toBe(
      noon + HOUR,
    );
  });
});
