import { describe, expect, it } from 'vitest';
import {
  dayAcross,
  DROP_SETTLE_MS,
  dropReleaseAt,
  WRITTEN_SETTLE_MS,
} from '../useBlockDrag';

describe('a dropped block’s hold', () => {
  it('waits a while for its data after the drop', () => {
    expect(dropReleaseAt({ droppedAt: 1_000 }, 1_500)).toBe(
      1_000 + DROP_SETTLE_MS,
    );
  });

  it('lets go a moment after the write, its new times or not (undone at once)', () => {
    expect(dropReleaseAt({ droppedAt: 1_000, writtenAt: 1_050 }, 1_500)).toBe(
      1_050 + WRITTEN_SETTLE_MS,
    );
  });

  it('is counted from the drop, not from now: re-renders don’t put it off', () => {
    const drag = { droppedAt: 1_000 };
    expect(dropReleaseAt(drag, 2_000)).toBe(dropReleaseAt(drag, 3_500));
  });
});

describe('the day across from a point off the grid', () => {
  const column = (day: string, left: number) => ({
    day,
    left,
    right: left + 100,
    top: 0,
    bottom: 500,
  });
  const week = [column('mon', 0), column('tue', 100), column('wed', 200)];

  it('is the column the pointer is over, below the fold too', () => {
    expect(dayAcross(week, 150, 250)).toBe('tue');
    expect(dayAcross(week, 150, 900)).toBe('tue');
    expect(dayAcross(week, 100, -40)).toBe('tue');
  });

  it('is none beside the grid', () => {
    expect(dayAcross(week, -10, 250)).toBeNull();
    expect(dayAcross(week, 300, 250)).toBeNull();
  });

  it('is the nearest row’s on the month', () => {
    const month = [
      { day: 'w1', left: 0, right: 100, top: 0, bottom: 100 },
      { day: 'w2', left: 0, right: 100, top: 100, bottom: 200 },
    ];
    expect(dayAcross(month, 50, 150)).toBe('w2');
    expect(dayAcross(month, 50, 400)).toBe('w2');
    expect(dayAcross(month, 50, -30)).toBe('w1');
  });
});
