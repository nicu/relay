import type { CommandId } from '../../shared/commands';
import { usePlatform } from './usePlatform';

/** One entry of a list's key strip: `J K Move`. */
export interface KeyHint {
  keys: string[];
  label: string;
}

/**
 * A list's key strip (`KeyHintsPresenter`), the same on every list: moving,
 * selecting, opening and the browser first, then the view's own (`extra`,
 * from `hint`), then ⌘K and the menu. Keys come from the user's keymap; an
 * unbound command is left out. A list of anything but issues (`issues: false`,
 * Rules, Recipes) neither ticks rows nor has a browser page, so it doesn't offer them.
 */
export function useListHints() {
  const { shortcutFor } = usePlatform();
  const hint = (id: CommandId, label: string): KeyHint[] => {
    const keys = shortcutFor(id);
    return keys ? [{ keys: [keys], label }] : [];
  };
  const hints = (extra: KeyHint[], { issues = true } = {}): KeyHint[] => [
    { keys: ['↑', '↓'], label: 'Move' },
    ...(issues ? hint('list.toggleSelect', 'Select') : []),
    { keys: ['↵'], label: 'Open' },
    ...(issues ? hint('issue.openInBrowser', 'In browser') : []),
    ...extra,
    ...hint('view.focusSearch', 'Commands'),
    { keys: ['⇧F10'], label: 'Menu' },
  ];
  return { hint, hints };
}
