import { describe, expect, it } from 'vitest';
import {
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
