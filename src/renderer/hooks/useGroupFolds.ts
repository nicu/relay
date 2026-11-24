import { useMemo } from 'react';
import { runCommand } from './useCommands';
import { viewIdOf } from './useListFilter';
import { useStore } from './useStore';

const NONE: readonly string[] = [];

/**
 * A view's folded groups, kept by main per page (store `views`, changed by
 * `views.set`): those folded, or, folded by default (the Releases page's, a
 * release each), all but those opened, so a new group starts folded.
 */
export function useGroupFolds(
  storageKey: string,
  groups: readonly { id: string }[],
  foldedByDefault: boolean,
) {
  const view = viewIdOf(storageKey);
  const kept = useStore('views')[view];
  const folded = kept?.folded ?? NONE;
  const opened = kept?.opened ?? NONE;
  const collapsed = useMemo(
    () =>
      foldedByDefault
        ? groups.map((group) => group.id).filter((id) => !opened.includes(id))
        : [...folded],
    [foldedByDefault, groups, opened, folded],
  );
  const setCollapsed = (next: string[]) => {
    if (!foldedByDefault) {
      void runCommand('views.set', { view, change: { folded: next } });
      return;
    }
    // Those shown now open, and those opened before that aren't shown.
    const shown = new Set(groups.map((group) => group.id));
    void runCommand('views.set', {
      view,
      change: {
        opened: [
          ...opened.filter((id) => !shown.has(id)),
          ...[...shown].filter((id) => !next.includes(id)),
        ],
      },
    });
  };
  return { collapsed, setCollapsed };
}
