import { useEffect, useRef } from 'react';
import { isEqual } from '../../shared/equal';
import type { PaletteSelection } from '../../shared/palette';

export type { PaletteSelection };

// One window, one shown page: the last page to publish wins.
let published: { owner: object; selection: PaletteSelection } | null = null;

/** The selection the shown page published, if any. */
export function currentPaletteSelection() {
  return published?.selection ?? null;
}

/**
 * Publishes the page's selection to the command palette while mounted.
 * Call from the page container with what its commands would act on, or null.
 */
export function usePaletteContext(selection: PaletteSelection | null) {
  const owner = useRef({}).current;
  // The same selection again (a new object each render) keeps its identity,
  // so the effect runs only when it changes.
  const kept = useRef(selection);
  if (!isEqual(kept.current, selection)) kept.current = selection;
  const shown = kept.current;

  useEffect(() => {
    if (shown) published = { owner, selection: shown };
    else if (published?.owner === owner) published = null;
  }, [owner, shown]);

  useEffect(
    () => () => {
      if (published?.owner === owner) published = null;
    },
    [owner],
  );
}
