import { useRef } from 'react';
import { extendRun } from '../../shared/inbox-selection';
import { useInboxCursor } from './useInboxCursor';
import { useTicks } from './useTicks';

/**
 * Inbox's ticked rows, and the open item as the list moves: a Shift+arrow
 * key extends the ticks along with the move, and reversing unticks.
 */
export function useInboxPicks(order: string[]) {
  const [cursor, setCursor] = useInboxCursor();
  // What the current Shift+arrow run ticked, so reversing unticks it.
  const run = useRef<string[]>([]);
  // Set by a Shift+arrow key press; the list's move then extends from here.
  const extendFrom = useRef<string | null>(null);

  // Ticking by hand ends a Shift+arrow run.
  const ticks = useTicks({
    order,
    ticked: cursor.picked,
    anchor: cursor.anchor,
    fallback: cursor.current,
    onTick: (next, nextAnchor) => {
      run.current = [];
      setCursor({ picked: next, anchor: nextAnchor });
    },
  });

  // The list's selection is the open item only; ticks live in `picked`.
  const onSelectionChange = (next: ReadonlySet<string>) => {
    const id = [...next][0];
    if (!id) return; // The list's own Esc: keep the open item.
    const from = extendFrom.current;
    extendFrom.current = null;
    if (!from) {
      setCursor({ current: id, snoozeMenu: false });
      return;
    }
    const start = ticks.anchor ?? from;
    const range = ticks.rangeOf(start, id);
    const picked = extendRun(cursor.picked, run.current, range);
    run.current = range;
    setCursor({ current: id, picked, anchor: start, snoozeMenu: false });
  };

  return {
    picked: ticks.ids,
    picking: ticks.picking,
    anchor: ticks.anchor,
    tick: ticks.tick,
    toggle: ticks.toggle,
    tickRange: ticks.tickRange,
    onSelectionChange,
    /** The next move of the list ticks from this row. */
    extendFrom: (id: string | null) => {
      extendFrom.current = id;
    },
    endRun: () => {
      run.current = [];
    },
  };
}

export type InboxPicks = ReturnType<typeof useInboxPicks>;
