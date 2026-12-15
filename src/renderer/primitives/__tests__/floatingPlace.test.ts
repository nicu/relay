import { describe, expect, it } from 'vitest';
import { keptSpot, tooltipSpot } from '../floatingPlace';

const room = { w: 1000, h: 800 };

describe('a float that stays put', () => {
  it('stays where it was first placed, whatever its size now', () => {
    expect(
      keptSpot({ left: 300, top: 100 }, { width: 400, height: 300 }, room, 8),
    ).toEqual({ left: 300, top: 100 });
  });

  it('moves only as far as it takes to stay inside the window', () => {
    // Grown wider than the room to its right: slides left, no further.
    expect(
      keptSpot({ left: 700, top: 100 }, { width: 400, height: 300 }, room, 8),
    ).toEqual({ left: 592, top: 100 });
    // Grown taller than the room under it: slides up.
    expect(
      keptSpot({ left: 300, top: 600 }, { width: 400, height: 300 }, room, 8),
    ).toEqual({ left: 300, top: 492 });
  });

  it('opened over its row, keeps its bottom there as it shrinks or grows', () => {
    // A status menu over its row (bottom at 540), narrowed to two rows by
    // typing: it ends on the row still, not 400px above it.
    const upward = { left: 300, top: 140, bottom: 540 };
    expect(keptSpot(upward, { width: 400, height: 80 }, room, 8)).toEqual({
      left: 300,
      top: 460,
    });
    // The typing cleared: back to its full height.
    expect(keptSpot(upward, { width: 400, height: 400 }, room, 8)).toEqual({
      left: 300,
      top: 140,
    });
  });

  it('scrolls when it is taller than the window', () => {
    expect(
      keptSpot({ left: 300, top: 100 }, { width: 400, height: 900 }, room, 8),
    ).toEqual({ left: 300, top: 8, maxHeight: 784 });
  });
});

describe('a tooltip by its control', () => {
  const size = { width: 120, height: 28 };

  it('is centred under its control', () => {
    const rect = { left: 400, right: 440, top: 100, bottom: 124 };
    expect(tooltipSpot(rect, size, room, 6, 8)).toEqual({
      left: 360,
      top: 130,
    });
  });

  it('goes over its control when there is no room below', () => {
    const rect = { left: 400, right: 440, top: 770, bottom: 794 };
    expect(tooltipSpot(rect, size, room, 6, 8)).toEqual({
      left: 360,
      top: 736,
    });
  });

  it('slides in from the window’s edges', () => {
    const left = { left: 0, right: 24, top: 10, bottom: 34 };
    expect(tooltipSpot(left, size, room, 6, 8).left).toBe(8);
    const right = { left: 980, right: 1000, top: 10, bottom: 34 };
    expect(tooltipSpot(right, size, room, 6, 8).left).toBe(872);
  });
});
