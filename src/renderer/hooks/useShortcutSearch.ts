import { useRef, useState, type KeyboardEvent } from 'react';
import { bindingLabel } from '../../shared/keymap';
import {
  readRecorderKey,
  type ShortcutSearch,
} from '../../shared/shortcut-editor';
import { usePlatform } from './usePlatform';

/**
 * The shortcuts' search: titles and keys typed as text (`cmd k`, `⌘⇧K`), or
 * with Record keys on, a key press, showing only its command.
 */
export function useShortcutSearch() {
  const { platform } = usePlatform();
  const [query, setQuery] = useState('');
  const [byKeys, setByKeys] = useState<ShortcutSearch['byKeys']>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const toggleByKeys = () => {
    // Leaving keeps the keys as a text search, so the list stays as it is.
    if (byKeys)
      setQuery(byKeys.binding ? bindingLabel(byKeys.binding, platform) : '');
    setByKeys(byKeys ? null : {});
    searchRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const key = readRecorderKey(event, platform);
    // Esc clears the search, or leaves Record keys; the next Esc closes Settings.
    if (key === 'cancel') {
      if (!byKeys && !query) return;
      event.preventDefault();
      event.stopPropagation();
      if (byKeys) toggleByKeys();
      else setQuery('');
      return;
    }
    if (!byKeys || key === 'pass') return;
    // Keys searched for never reach the window keymap or the modal.
    event.preventDefault();
    event.stopPropagation();
    if (key === 'clear') {
      setByKeys({});
      return;
    }
    if (key.binding) setByKeys({ binding: key.binding });
  };

  return {
    search: { query, byKeys },
    searchRef,
    setQuery,
    toggleByKeys,
    onKeyDown,
  };
}
