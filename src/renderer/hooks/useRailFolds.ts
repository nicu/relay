import { useCallback, useMemo } from 'react';
import type { RailFolds } from '../primitives';
import { usePersistentState } from './usePersistentState';

/**
 * Which rail sections someone folded or opened, by section id, kept across
 * pages and reloads like the sidebar's folds. A section nobody chose for
 * stays as it comes (Connections folded, the rest open).
 */
export function useRailFolds(): RailFolds {
  const [chosen, setChosen] = usePersistentState<Record<string, boolean>>(
    'relay.railFolds',
    {},
  );
  const folded = useCallback(
    (id: string, byDefault: boolean) => chosen[id] ?? byDefault,
    [chosen],
  );
  const toggle = useCallback(
    (id: string, byDefault: boolean) =>
      setChosen((was) => ({ ...was, [id]: !(was[id] ?? byDefault) })),
    [setChosen],
  );
  return useMemo(() => ({ folded, toggle }), [folded, toggle]);
}
