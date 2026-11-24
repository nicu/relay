// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { restoredPlacement } from '../placement';

const MAIN = { x: 0, y: 25, width: 1512, height: 920 };
const LEFT = { x: -1920, y: 0, width: 1920, height: 1080 };

describe('restoredPlacement', () => {
  it('opens where it closed, on another display too', () => {
    const kept = { x: -1700, y: 100, width: 1360, height: 860 };
    expect(restoredPlacement(kept, [MAIN, LEFT])).toEqual(kept);
    const maximized = { ...kept, maximized: true };
    expect(restoredPlacement(maximized, [MAIN, LEFT])).toEqual(maximized);
  });

  it('on the main display once its own is unplugged', () => {
    const kept = { x: -1700, y: 100, width: 1360, height: 860 };
    expect(restoredPlacement(kept, [MAIN])).toBeUndefined();
  });

  it('only with its title bar on a display', () => {
    // Its top above every display, though its bottom shows.
    const above = { x: 100, y: -800, width: 1360, height: 860 };
    expect(restoredPlacement(above, [MAIN])).toBeUndefined();
    // A sliver at the edge isn't enough to grab.
    const sliver = { x: 1500, y: 100, width: 1360, height: 860 };
    expect(restoredPlacement(sliver, [MAIN])).toBeUndefined();
  });

  it('none kept, or none sized', () => {
    expect(restoredPlacement(undefined, [MAIN])).toBeUndefined();
    expect(
      restoredPlacement({ x: 0, y: 0, width: 0, height: 0 }, [MAIN]),
    ).toBeUndefined();
  });
});
