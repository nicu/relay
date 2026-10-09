import type { CommandId } from '../../shared/commands';
import { bindingLabel, KEYMAP } from '../../shared/keymap';
import type { WindowFrameInfo } from '../../shared/window-frame';

/** Frame info is fixed for the lifetime of the window. */
export function usePlatform(): WindowFrameInfo & {
  /** Shortcut label for a command (`⌘K`, `Ctrl K`), if it has one. */
  shortcutFor: (id: CommandId) => string | undefined;
} {
  const frame = window.jiraAssistant.frame;
  return {
    ...frame,
    shortcutFor: (id) => {
      const binding = KEYMAP[id];
      return binding ? bindingLabel(binding, frame.platform) : undefined;
    },
  };
}
