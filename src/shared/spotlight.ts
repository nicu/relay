// The spotlight's placement and size (docs/ui-structure.md › Windows): pure,
// so main's window code only applies them (features/spotlight.ts).

import { acceleratorLabel } from './keymap';
import type { Platform } from './window-frame';

/** How far down the screen the spotlight sits, as Spotlight and Raycast do. */
const FROM_TOP = 0.22;
/** The spotlight's height, whatever its palette asks. */
export const SPOTLIGHT_MIN_HEIGHT = 60;
export const SPOTLIGHT_MAX_HEIGHT = 640;

export interface ScreenArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a spotlight `width` wide goes on a screen: centred, near the top. */
export function spotlightPosition(area: ScreenArea, width: number) {
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + area.height * FROM_TOP),
  };
}

/** The height the spotlight takes for the palette's: whole pixels, within its bounds. */
export function spotlightHeight(asked: number) {
  return Math.min(
    SPOTLIGHT_MAX_HEIGHT,
    Math.max(SPOTLIGHT_MIN_HEIGHT, Math.ceil(asked)),
  );
}

/** What a toast says when another app holds the spotlight's shortcut. */
export function shortcutTakenMessage(accelerator: string, platform: Platform) {
  const name = acceleratorLabel(accelerator, platform);
  return `${name} is taken by another app. Pick another in Settings › General › Search from anywhere.`;
}
