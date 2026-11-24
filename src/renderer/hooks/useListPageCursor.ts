import { useEffect, useEffectEvent, useRef } from 'react';
import type { VirtualListHandle } from '../containers/VirtualListContainer';

/**
 * A list page's cursor and its list (the Rules page, Skills): starts on the
 * first shown item, moves on when the open one is gone, and brings a new item
 * into view once the list has it. `markNew` says an item was just created
 * here: selected before the list has it.
 */
export function useListPageCursor<T>({
  all,
  shown,
  idOf,
  rowIndex,
  current,
  status,
  select,
}: {
  all: readonly T[];
  shown: readonly T[];
  idOf: (item: T) => string;
  /** The item's row in the list. */
  rowIndex: (id: string | null) => number;
  current: string | null;
  status: string;
  select: (id: string) => void;
}) {
  const pendingNew = useRef<string | null>(null);
  const listRef = useRef<VirtualListHandle>(null);

  const follow = useEffectEvent(() => {
    const known = all.some((item) => idOf(item) === current);
    if (known && pendingNew.current === current) {
      pendingNew.current = null;
      // Bring the new item into view.
      const index = rowIndex(current);
      if (index >= 0) listRef.current?.moveTo(index, 'select');
    }
    if (shown.length === 0 || status !== 'ready') return;
    if (current && pendingNew.current === current) return;
    if (!current || !known) select(idOf(shown[0]));
  });
  useEffect(() => follow(), [current, all, shown, status]);

  return {
    listRef,
    markNew: (id: string) => {
      pendingNew.current = id;
    },
  };
}
