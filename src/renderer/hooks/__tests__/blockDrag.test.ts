import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { atClock } from '../../../shared/calendar';
import { settle } from '../../../test/settle';
import {
  dayAcross,
  DROP_SETTLE_MS,
  dropReleaseAt,
  pxPerHour,
  useBlockDrag,
  WRITTEN_SETTLE_MS,
} from '../useBlockDrag';
import { onDay, pointer, press } from './dragHelpers';

describe('how tall an hour is for a block’s edge', () => {
  it('is the time grid’s hour where there is one', () => {
    expect(pxPerHour(48, 200, 3600)).toBe(48);
  });

  it('is the block’s own height for its time without one (a month chip sized by its time)', () => {
    expect(pxPerHour(undefined, 60, 2 * 3600)).toBe(30);
  });

  it('is unknown with neither, so the edge does nothing', () => {
    expect(pxPerHour(undefined, undefined, 3600)).toBeNull();
    expect(pxPerHour(undefined, 60, 0)).toBeNull();
  });
});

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

describe('dragging a Timesheet block to another day', () => {
  // Monday 9:00 for an hour.
  const entry = {
    id: 'worklog-1',
    startedAt: atClock('2026-12-07', 9 * 3600),
    seconds: 3600,
  };
  const moves = () =>
    globalThis.fakeBridge.calls.filter((call) => call.name === 'worklogs.move');

  let restore: () => void;
  beforeEach(() => {
    restore = onDay();
  });
  afterEach(() => restore());

  function dragToTuesday() {
    const hook = renderHook(() => useBlockDrag({ entries: [entry] }));
    act(() => hook.result.current.onMoveStart(entry, press(50)));
    act(() => pointer('pointermove', 150));
    expect(hook.result.current.dragging).toBe('worklog-1');
    return hook;
  }

  it('moves its worklog to the day it’s dropped on', async () => {
    dragToTuesday();
    act(() => pointer('pointerup', 150));
    await act(() => settle());
    expect(moves()).toEqual([
      expect.objectContaining({
        params: {
          id: 'worklog-1',
          startedAt: atClock('2026-12-08', 9 * 3600),
        },
      }),
    ]);
  });

  it('puts it back on Escape, and the drop moves nothing', async () => {
    const { result } = dragToTuesday();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.dragging).toBeNull();
    act(() => pointer('pointerup', 150));
    await act(() => settle());
    expect(moves()).toEqual([]);
  });

  it('moves nothing when the Timesheet closes mid-drag and the pointer is let go after', async () => {
    const { unmount } = dragToTuesday();
    unmount();
    pointer('pointerup', 150);
    await settle();
    expect(moves()).toEqual([]);
  });
});
