import { useEffect, useRef, type ReactNode } from 'react';
import { useTokenPx } from '../hooks/useTokenPx';
import type { MenuPoint } from '../primitives';
import {
  NO_SELECTION,
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';

/** One row of a thread: an entry (it has a menu), or a marker (New, a fold). */
export interface ThreadRow {
  id: string;
  /** Draws it; `focused`: the list's cursor is on it. */
  draw: (focused: boolean) => ReactNode;
  /** An entry's menu, for ⇧F10 and the Menu key on the cursor. */
  menu?: (at?: MenuPoint) => void;
  /** Enter on it (a fold opens). */
  activate?: () => void;
}

/**
 * A thread of comments or changes (an issue's Comments and Activity, a dry
 * run's What happened) as a virtual list: rows measured as they draw, a
 * cursor but no selection, the entry's menu from the keyboard. `outerScroll`
 * when it sits in a panel or page that scrolls as a whole. `reveal` scrolls
 * a row into view once, when it is there (the event Needs me opened at).
 */
export function ThreadListContainer({
  label,
  rows,
  reveal,
  outerScroll,
}: {
  label: string;
  rows: ThreadRow[];
  reveal?: string | null;
  outerScroll?: boolean;
}) {
  const estimate = useTokenPx('--event-intrinsic-h');
  const handle = useRef<VirtualListHandle>(null);
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current || !reveal) return;
    const index = rows.findIndex((row) => row.id === reveal);
    if (index < 0 || !handle.current) return;
    revealed.current = true;
    handle.current.reveal(index);
  });

  return (
    <VirtualListContainer<ThreadRow>
      items={rows}
      getKey={(row) => row.id}
      estimateSize={() => estimate}
      measure
      outerScroll={outerScroll}
      // The cursor moves over entries and folds; nothing is ever selected,
      // so Esc stays with the panel.
      isSelectable={(row) => !!row.menu || !!row.activate}
      skipUnselectable
      multiple={false}
      selection={NO_SELECTION}
      onSelectionChange={() => undefined}
      onActivate={(keys) =>
        rows.find((row) => row.id === keys[0])?.activate?.()
      }
      onItemContextMenu={(row, at) => row.menu?.(at)}
      label={label}
      handleRef={handle}
      renderItem={(row, state) => row.draw(state.focused)}
    />
  );
}
