import { useRef, useState, type KeyboardEvent } from 'react';
import { matchIn } from '../../shared/text-match';
import type { VirtualListHandle } from '../containers/VirtualListContainer';

/**
 * The search over a checklist (`ChecklistPresenter` with a
 * `PickerListContainer`): the query, ↑ ↓ from the field into the list, and
 * a letter typed in the list back into the field.
 */
export function useChecklistSearch() {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<VirtualListHandle>(null);

  return {
    /** Whether a row with these texts shows: all do while nothing is typed. */
    shows: (...texts: string[]) =>
      !query.trim() || texts.some((text) => matchIn(text, query) !== undefined),
    search: {
      value: query,
      onChange: setQuery,
      inputRef,
      // ↑ ↓ hand the keys to the list.
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        listRef.current?.focus();
      },
    },
    /** For `PickerListContainer`, beside its groups and `onToggle`. */
    list: {
      handleRef: listRef,
      onTypeKey: () => inputRef.current?.focus(),
    },
  };
}
