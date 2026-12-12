import { useState, type DragEvent } from 'react';

type Drop = { id: string; at: 'before' | 'after' } | null;

/** The drag's own type: which row moves, read from the event, not state. */
const REORDER = 'application/x-relay-reorder';

/** What a reorderable row takes: its drag state and the native handlers. */
export interface DragReorderRow {
  dragging: boolean;
  drop: 'before' | 'after' | null;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

/**
 * Drag to reorder a list's rows (the Rules page's rules, Skills, Settings' quick
 * actions): the top half of a row drops before it, the bottom half after.
 * `onReorder` gets every id in the new order; `rowProps(id)` is spread on
 * the row (`RuleRow`, `QuickActionRow`). `dragging`, `drop` and
 * `onDragEnd` are the same for a presenter that draws the rows itself.
 * `after: false` drops only before a row, wherever it's over (a rule's
 * actions, whose rows draw only a line above).
 */
export function useDragReorder(
  ids: readonly string[],
  onReorder: (ids: string[]) => void,
  { after = true }: { after?: boolean } = {},
) {
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const clear = () => {
    setDrag(null);
    setDrop(null);
  };

  // Where over a row the pointer is: its top half before it, else after.
  const sideOf = (event: DragEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return !after || event.clientY < rect.top + rect.height / 2
      ? ('before' as const)
      : ('after' as const);
  };
  // The row being dragged: the event says, as a drop or a move may come
  // before React has drawn the drag's start.
  const movingOf = (event: DragEvent<HTMLDivElement>) =>
    event.dataTransfer?.getData?.(REORDER) || drag;

  const rowProps = (id: string): DragReorderRow => ({
    dragging: drag === id,
    drop: drop?.id === id ? drop.at : null,
    onDragStart: (event) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
      event.dataTransfer.setData(REORDER, id);
      setDrag(id);
    },
    onDragOver: (event) => {
      const ours = !!drag || !!event.dataTransfer?.types?.includes(REORDER);
      if (!ours || drag === id) return;
      event.preventDefault();
      const at = sideOf(event);
      if (drop?.id !== id || drop.at !== at) setDrop({ id, at });
    },
    onDragLeave: () => {
      if (drop?.id === id) setDrop(null);
    },
    // This row and where on it the drop happened, not the hint: the hint is
    // state, and a drop right after the last move can read the one before.
    onDrop: (event) => {
      event.preventDefault();
      const moving = movingOf(event);
      if (moving && moving !== id && ids.includes(moving)) {
        const next = ids.filter((one) => one !== moving);
        const target = next.indexOf(id);
        next.splice(
          sideOf(event) === 'before' ? target : target + 1,
          0,
          moving,
        );
        onReorder(next);
      }
      clear();
    },
    onDragEnd: clear,
  });

  return { rowProps, dragging: drag, drop, onDragEnd: clear };
}
