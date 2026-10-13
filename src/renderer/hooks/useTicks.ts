/**
 * Linear-style ticking over a list (see docs/ui-structure.md): X or the
 * checkbox ticks one row, Shift-click ticks a range from the last tick (or
 * the open row). The ticked set and its anchor live with the caller.
 */
export function useTicks({
  order,
  ticked,
  anchor,
  fallback,
  onTick,
}: {
  /** The visible rows' ids, in list order. */
  order: string[];
  /** Ticked ids; may hold rows no longer shown. */
  ticked: ReadonlySet<string>;
  /** The last row ticked or unticked. */
  anchor: string | null;
  /** Where a range starts when the anchor isn't shown: the open row. */
  fallback: string | null;
  onTick: (next: ReadonlySet<string>, anchor: string | null) => void;
}) {
  const shownAnchor = anchor && order.includes(anchor) ? anchor : null;

  /** Visible rows from `a` to `b`, inclusive, in list order. */
  const rangeOf = (a: string, b: string) => {
    const from = order.indexOf(a);
    const to = order.indexOf(b);
    if (from < 0 || to < 0) return [b];
    return order.slice(Math.min(from, to), Math.max(from, to) + 1);
  };

  const tick = (next: Iterable<string>, nextAnchor: string | null) =>
    onTick(new Set(next), nextAnchor);

  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    tick(next, id);
  };

  // Shift-click: tick from the last ticked row (or the open one) to here.
  const tickRange = (id: string) => {
    const from = shownAnchor ?? fallback ?? id;
    tick([...ticked, ...rangeOf(from, id)], from);
  };

  // Ticked rows still in the list, in list order.
  const ids = order.filter((id) => ticked.has(id));

  return {
    ids,
    picking: ids.length > 0,
    /** The anchor, when its row is shown. */
    anchor: shownAnchor,
    rangeOf,
    tick,
    toggle,
    tickRange,
  };
}
