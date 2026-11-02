import { useState, type DragEvent } from 'react';

type Drop = { id: string; at: 'before' | 'after' } | null;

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
 * Drag to reorder a list's rows (the Rules page's rules, Recipes, Settings' quick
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

  const rowProps = (id: string): DragReorderRow => ({
    dragging: drag === id,
    drop: drop?.id === id ? drop.at : null,
    onDragStart: (event) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
      setDrag(id);
    },
    onDragOver: (event) => {
      if (!drag || drag === id) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const at =
        !after || event.clientY < rect.top + rect.height / 2
          ? 'before'
          : 'after';
      if (drop?.id !== id || drop.at !== at) setDrop({ id, at });
    },
    onDragLeave: () => {
      if (drop?.id === id) setDrop(null);
    },
    onDrop: (event) => {
      event.preventDefault();
      if (drag && drop) {
        const next = ids.filter((one) => one !== drag);
        const target = next.indexOf(drop.id);
        next.splice(drop.at === 'before' ? target : target + 1, 0, drag);
        onReorder(next);
      }
      clear();
    },
    onDragEnd: clear,
  });

  return { rowProps, dragging: drag, drop, onDragEnd: clear };
}
