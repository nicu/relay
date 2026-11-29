// Keyboard preferences (Settings › Keyboard): the shortcut from any app and
// the user's own bindings over the keymap's.

import type { BindingId } from '../../keymap';
import { oneOf, preference, type Preference } from '../../preferences';
import { renamedId } from '../../renamed';

type SpotlightShortcut =
  | 'off'
  | 'Alt+Space'
  | 'Control+Space'
  | 'Shift+CommandOrControl+Space';

/** Command id → binding (`Mod+K`), or null to unbind. */
type Shortcuts = Partial<Record<BindingId, string | null>>;

/**
 * Written out: the bindings name every command, whose definitions name the
 * preferences' keys, so the keys can't wait on the bindings' type.
 */
interface NavigationPreferences {
  spotlightShortcut: Preference<SpotlightShortcut>;
  shortcuts: Preference<Shortcuts>;
}

export const NAVIGATION_PREFERENCES: NavigationPreferences = {
  /**
   * Search from anywhere's global shortcut (the main window in front with
   * ⌘K open, from any app; its old name kept), as an Electron accelerator;
   * `off`: none.
   */
  spotlightShortcut: preference<SpotlightShortcut>({
    default: 'Alt+Space',
    scope: 'app',
    read: (value, { fallback }) =>
      oneOf(
        value,
        ['off', 'Alt+Space', 'Control+Space', 'Shift+CommandOrControl+Space'],
        fallback,
      ),
  }),
  /** Command id → binding (`Mod+K`), or null to unbind. */
  shortcuts: preference<Shortcuts>({
    default: {},
    scope: 'app',
    read: (value) => {
      const shortcuts: Shortcuts = {};
      if (value && typeof value === 'object') {
        for (const [id, binding] of Object.entries(value)) {
          if (binding === null || typeof binding === 'string') {
            shortcuts[renamedId('command', id) as BindingId] = binding;
          }
        }
      }
      return shortcuts;
    },
  }),
};
