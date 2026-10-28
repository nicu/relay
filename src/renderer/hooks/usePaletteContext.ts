import { useEffect, useRef } from 'react';
import type { SelectionKind } from '../../shared/commands';

/**
 * What the shown page has selected, as the command palette offers it: a chip
 * at the top and a first section of the commands that apply to it.
 */
export interface PaletteSelection {
  /** Which selection commands apply (`PaletteSpec.appliesTo`). */
  kinds: SelectionKind[];
  /** How many items are selected (the chip reads `N selected` above one). */
  count: number;
  /** One item: its Jira key, if it has one, its issue type, and its title. */
  key?: string;
  type?: string;
  title?: string;
  /** What `issue` commands run on, once each. */
  issueKeys: string[];
  /** The page's own issue, not one picked in a list: no Open or Peek. */
  page?: boolean;
}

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
  const signature = JSON.stringify(selection);

  useEffect(() => {
    if (selection) published = { owner, selection };
    else if (published?.owner === owner) published = null;
    // `signature` stands for `selection`.
  }, [signature]);

  useEffect(
    () => () => {
      if (published?.owner === owner) published = null;
    },
    [owner],
  );
}
