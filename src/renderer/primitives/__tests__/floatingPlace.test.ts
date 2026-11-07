import { describe, expect, it } from 'vitest';
import { keptSpot } from '../floatingPlace';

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

  it('scrolls when it is taller than the window', () => {
    expect(
      keptSpot({ left: 300, top: 100 }, { width: 400, height: 900 }, room, 8),
    ).toEqual({ left: 300, top: 8, maxHeight: 784 });
  });
});
