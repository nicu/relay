import { useRef } from 'react';
import { arrivedRows } from '../lib/virtualList';

/**
 * The rows in view that joined the list since its items last changed (they
 * fade in, `arrivedRows`). Worked out once per new `items`, so a scroll or
 * a cursor move never marks a row again.
 */
export function useArrivedRows<T>(
  items: readonly T[],
  getKey: (item: T) => string,
  inView: readonly string[],
): ReadonlySet<string> {
  const last = useRef<{
    items: readonly T[];
    keys: ReadonlySet<string>;
    arrived: ReadonlySet<string>;
  } | null>(null);
  const seen = last.current;
  if (seen?.items === items) return seen.arrived;
  const arrived = arrivedRows(seen?.keys ?? null, inView);
  last.current = { items, keys: new Set(items.map(getKey)), arrived };
  return arrived;
}
