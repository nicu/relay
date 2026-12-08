import { describe, expect, it } from 'vitest';
import { headingToSubmenu } from '../menuHover';

// A submenu to the right of its row, from x 200, y 100 to 300.
const submenu = { left: 200, top: 100, right: 400, bottom: 300 };

describe('headingToSubmenu', () => {
  it('a slant down towards the submenu is heading for it', () => {
    expect(
      headingToSubmenu({ x: 100, y: 110 }, { x: 110, y: 120 }, submenu),
    ).toBe(true);
  });

  it('straight down, or away, is not', () => {
    expect(
      headingToSubmenu({ x: 100, y: 110 }, { x: 100, y: 130 }, submenu),
    ).toBe(false);
    expect(
      headingToSubmenu({ x: 100, y: 110 }, { x: 90, y: 115 }, submenu),
    ).toBe(false);
  });

  it('standing still is not', () => {
    expect(
      headingToSubmenu({ x: 100, y: 110 }, { x: 100, y: 110 }, submenu),
    ).toBe(false);
  });

  it('a submenu on the left is aimed at from its right edge', () => {
    const left = { left: 0, top: 100, right: 90, bottom: 300 };
    expect(headingToSubmenu({ x: 150, y: 110 }, { x: 140, y: 120 }, left)).toBe(
      true,
    );
    expect(headingToSubmenu({ x: 150, y: 110 }, { x: 160, y: 120 }, left)).toBe(
      false,
    );
  });
});
