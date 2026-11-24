import { useMemo } from 'react';
import { usePersistentState } from './usePersistentState';

/**
 * A view's folded groups, kept under `storageKey` (`.collapsed`): those
 * folded, or, folded by default (the Releases page's, a release each), all
 * but those opened (`.opened`), so a new group starts folded.
 */
export function useGroupFolds(
  storageKey: string,
  groups: readonly { id: string }[],
  foldedByDefault: boolean,
) {
  const [folded, setFolded] = usePersistentState<string[]>(
    `${storageKey}.collapsed`,
    [],
  );
  const [opened, setOpened] = usePersistentState<string[]>(
    `${storageKey}.opened`,
    [],
  );
  const collapsed = useMemo(
    () =>
      foldedByDefault
        ? groups.map((group) => group.id).filter((id) => !opened.includes(id))
        : folded,
    [foldedByDefault, groups, opened, folded],
  );
  const setCollapsed = (next: string[]) => {
    if (!foldedByDefault) return setFolded(next);
    // Those shown now open, and those opened before that aren't shown.
    const shown = new Set(groups.map((group) => group.id));
    setOpened([
      ...opened.filter((id) => !shown.has(id)),
      ...[...shown].filter((id) => !next.includes(id)),
    ]);
  };
  return { collapsed, setCollapsed };
}
