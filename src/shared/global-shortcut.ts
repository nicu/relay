// Search from anywhere's global shortcut (preference `spotlightShortcut`):
// what a toast says when another app holds it.

import { acceleratorLabel } from './keymap';
import type { Platform } from './window-frame';

/** What a toast says when another app holds the shortcut. */
export function shortcutTakenMessage(accelerator: string, platform: Platform) {
  const name = acceleratorLabel(accelerator, platform);
  return `${name} is taken by another app. Pick another in Settings › General › Search from anywhere.`;
}
