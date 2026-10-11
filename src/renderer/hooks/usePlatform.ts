import type { CommandId } from '../../shared/commands';
import {
  bindingKeys,
  bindingLabel,
  effectiveKeymap,
  toAccelerator,
  type Keymap,
} from '../../shared/keymap';
import type { WindowFrameInfo } from '../../shared/window-frame';
import { useStore } from './useStore';

/** The keymap after the user's overrides (Settings → Keyboard shortcuts). */
export function useEffectiveKeymap(): Keymap {
  return effectiveKeymap(useStore('app.preferences')?.shortcuts);
}

/**
 * Frame info (fixed for the lifetime of the window) and the current
 * shortcuts, which follow the user's overrides.
 */
export function usePlatform(): WindowFrameInfo & {
  keymap: Keymap;
  /** Shortcut label for a command (`⌘K`, `Ctrl K`), if it has one. */
  shortcutFor: (id: CommandId) => string | undefined;
  /** The same shortcut as one string per key cap (`['⌘', 'K']`), or none. */
  keysFor: (id: CommandId) => string[];
  /** The same shortcut as a menu accelerator (`CmdOrCtrl+K`), if it has one. */
  acceleratorFor: (id: CommandId) => string | undefined;
} {
  const frame = window.jiraAssistant.frame;
  const keymap = useEffectiveKeymap();
  return {
    ...frame,
    keymap,
    shortcutFor: (id) => {
      const binding = keymap[id];
      return binding ? bindingLabel(binding, frame.platform) : undefined;
    },
    keysFor: (id) => {
      const binding = keymap[id];
      return binding ? bindingKeys(binding, frame.platform) : [];
    },
    acceleratorFor: (id) => {
      const binding = keymap[id];
      return binding ? toAccelerator(binding) : undefined;
    },
  };
}
