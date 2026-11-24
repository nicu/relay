import { describe, expect, it } from 'vitest';
import {
  shortcutTakenMessage,
  spotlightHeight,
  spotlightPosition,
  SPOTLIGHT_MAX_HEIGHT,
  SPOTLIGHT_MIN_HEIGHT,
} from '../spotlight';

describe('spotlightPosition', () => {
  it('centres it near the top of the screen', () => {
    expect(
      spotlightPosition({ x: 0, y: 25, width: 1440, height: 875 }, 640),
    ).toEqual({ x: 400, y: 218 });
  });

  it('places it on a second screen by that screen’s area', () => {
    expect(
      spotlightPosition({ x: -1920, y: -200, width: 1920, height: 1080 }, 641),
    ).toEqual({ x: -1280, y: 38 });
  });
});

describe('spotlightHeight', () => {
  it('takes the palette’s height in whole pixels', () => {
    expect(spotlightHeight(312.2)).toBe(313);
  });

  it('keeps within its bounds', () => {
    expect(spotlightHeight(0)).toBe(SPOTLIGHT_MIN_HEIGHT);
    expect(spotlightHeight(5000)).toBe(SPOTLIGHT_MAX_HEIGHT);
  });
});

describe('shortcutTakenMessage', () => {
  it('names the shortcut as the platform draws it', () => {
    expect(shortcutTakenMessage('Alt+Space', 'macos')).toBe(
      '⌥Space is taken by another app. Pick another in Settings › General › Search from anywhere.',
    );
    expect(
      shortcutTakenMessage('Shift+CommandOrControl+Space', 'macos'),
    ).toMatch(/^⇧⌘Space is taken/);
    expect(shortcutTakenMessage('Control+Space', 'macos')).toMatch(
      /^⌃Space is taken/,
    );
    expect(
      shortcutTakenMessage('Shift+CommandOrControl+Space', 'windows'),
    ).toMatch(/^Ctrl Shift Space is taken/);
  });
});
