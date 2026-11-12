// A virtual list's numbers: where its rows sit, which are in the window, how
// far to scroll, and what a row's state is. No DOM, no React.

export interface VirtualItem {
  index: number;
  key: string;
  /** Offset from the top of the scroll content, in px. */
  start: number;
  size: number;
}

export interface RowLayout {
  starts: number[];
  sizes: number[];
  totalSize: number;
}

/** Every row's place. Linear in the item count, cheap even for 10k rows. */
export function rowLayout(
  count: number,
  sizeAt: (index: number) => number,
  { gap = 0, paddingStart = 0, paddingEnd = 0 } = {},
): RowLayout {
  const starts: number[] = [];
  const sizes: number[] = [];
  let cursor = paddingStart;
  for (let index = 0; index < count; index++) {
    const size = sizeAt(index);
    starts[index] = cursor;
    sizes[index] = size;
    cursor += size + (index < count - 1 ? gap : 0);
  }
  return { starts, sizes, totalSize: cursor + paddingEnd };
}

/** First index whose row ends after `offset` (binary search over starts). */
export function rowEndingAfter(
  { starts, sizes }: Pick<RowLayout, 'starts' | 'sizes'>,
  offset: number,
) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (starts[mid] + sizes[mid] <= offset) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The rows between two content offsets, for rendering. */
export function rowsBetween(
  layout: Pick<RowLayout, 'starts' | 'sizes'>,
  keys: readonly string[],
  from: number,
  to: number,
) {
  const items: VirtualItem[] = [];
  if (keys.length === 0) return items;
  const { starts, sizes } = layout;
  for (
    let index = rowEndingAfter(layout, from);
    index < keys.length && starts[index] < to;
    index++
  ) {
    items.push({
      index,
      key: keys[index],
      start: starts[index],
      size: sizes[index],
    });
  }
  return items;
}

/** A row and the scroller it must show in, all in the scroller's content. */
export interface RevealRequest {
  top: number;
  size: number;
  /** Height kept clear at the top (sticky rows). */
  inset: number;
  scrollTop: number;
  /** The scroller's height below what covers its top. */
  viewport: number;
  /** Added past the end for the first and last rows: their padding shows. */
  leadPadding: number;
  trailPadding: number;
  align: 'nearest' | 'start';
}

/**
 * Where to scroll to show a row, the least needed; null when it's in view.
 * `start`: a row out of view goes to the top instead (an entry to read).
 */
export function scrollTopToReveal({
  top,
  size,
  inset,
  scrollTop,
  viewport,
  leadPadding,
  trailPadding,
  align,
}: RevealRequest): number | null {
  const bottom = top + size;
  if (align === 'start') {
    // In view already when its top shows, with half of it above the end.
    const shown =
      top - inset >= scrollTop && top < scrollTop + viewport - size / 2;
    return shown ? null : Math.max(0, top - inset);
  }
  if (top - inset < scrollTop) return Math.max(0, top - inset - leadPadding);
  if (bottom > scrollTop + viewport) return bottom - viewport + trailPadding;
  return null;
}

/** A row's element id, unique in the window and safe in `aria-*` references. */
export const virtualRowId = (listId: string, key: string) =>
  `${listId}-${key.replace(/[^\w-]/g, '_')}`;

/**
 * Where tabbing into a list puts the cursor: the selection, or the first row;
 * no row when the selection is elsewhere (another column of a board), so one
 * card isn't marked beside the selected one.
 */
export function cursorOnFocus(
  keys: readonly string[],
  selection: ReadonlySet<string>,
) {
  if (keys.length === 0) return null;
  const selected = keys.findIndex((key) => selection.has(key));
  if (selected < 0 && selection.size > 0) return null;
  return Math.max(0, selected);
}

/** The selection is in this list, or there's none. */
export const selectionIsHere = (
  keys: readonly string[],
  selection: ReadonlySet<string>,
) => selection.size === 0 || keys.some((key) => selection.has(key));

/** How far a sideways scroller moves to show a column; 0 when it's in view. */
export function sidewaysScrollBy(
  area: { left: number; right: number },
  own: { left: number; right: number },
) {
  if (own.left < area.left) return own.left - area.left;
  if (own.right > area.right)
    return Math.min(own.right - area.right, own.left - area.left);
  return 0;
}

/**
 * Which of the rows in view just arrived (they fade in): those not in the
 * list before. None on the list's first fill, and none when every row in
 * view is new (another list, a filter changed): only a few rows joining
 * what was there count, as an issue created or synced in.
 */
export function arrivedRows(
  before: ReadonlySet<string> | null,
  inView: readonly string[],
): ReadonlySet<string> {
  if (!before || before.size === 0) return NO_ROWS;
  const arrived = inView.filter((key) => !before.has(key));
  if (arrived.length === 0 || arrived.length === inView.length) return NO_ROWS;
  return new Set(arrived);
}

const NO_ROWS: ReadonlySet<string> = new Set();
