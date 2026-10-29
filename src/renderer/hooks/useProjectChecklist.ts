import { useRef, useState, type KeyboardEvent } from 'react';
import type { ProjectRef } from '../../shared/projects';
import { matchIn } from '../../shared/text-match';
import type { PickerGroupView } from '../presenters/RuleValuePickerPresenter';
import type { VirtualListHandle } from '../containers/VirtualListContainer';

/**
 * A checklist of projects with a search over it (the Projects setup step,
 * Settings › Projects): what the search shows, toggling one, and All / None
 * on what it shows. `onChange` gets the whole set of checked keys.
 */
export function useProjectChecklist(
  projects: readonly ProjectRef[],
  checked: ReadonlySet<string>,
  onChange: (keys: Set<string>) => void,
) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<VirtualListHandle>(null);

  const shown = projects.filter(
    (project) =>
      matchIn(project.key, query) !== undefined ||
      matchIn(project.name, query) !== undefined,
  );
  const toggle = (key: string) => {
    const next = new Set(checked);
    if (!next.delete(key)) next.add(key);
    onChange(next);
  };
  // All and None act on what the search shows.
  const setShown = (on: boolean) => {
    const next = new Set(checked);
    for (const project of shown)
      if (on) next.add(project.key);
      else next.delete(project.key);
    onChange(next);
  };

  const groups: PickerGroupView[] = [
    {
      options: shown.map((project) => ({
        id: project.key,
        label: project.name,
        meta: project.key,
        checked: checked.has(project.key),
      })),
    },
  ];
  const count = projects.filter((project) => checked.has(project.key)).length;

  return {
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
    /** For `PickerListContainer`. */
    list: {
      groups,
      onToggle: toggle,
      handleRef: listRef,
      onTypeKey: () => inputRef.current?.focus(),
    },
    count: `${count} of ${projects.length} projects`,
    onAll: () => setShown(true),
    onNone: () => setShown(false),
  };
}
