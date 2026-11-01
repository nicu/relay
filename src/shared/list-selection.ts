// A list's selection as plain decisions: what moving the cursor selects,
// what activating acts on, and what typing finds.

/**
 * How moving to a row affects the selection:
 * - `select`: select only that row (plain click, arrows).
 * - `toggle`: add or remove that row (Mod+click, Ctrl+Space).
 * - `extend`: select the range from the anchor (Shift+click, Shift+arrows).
 * - `extendAdd`: add that range to the selection (Mod+Shift+click).
 * - `move`: move the focus only (Ctrl+arrows on Windows and Linux).
 */
export type SelectMode = 'select' | 'toggle' | 'extend' | 'extendAdd' | 'move';

const TYPEAHEAD_RESET = 800;

/** The keys between two rows, either way round, that can be selected. */
export function selectableBetween(
  keys: readonly string[],
  isSelectable: (index: number) => boolean,
  from: number,
  to: number,
) {
  const range: string[] = [];
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
    if (isSelectable(i)) range.push(keys[i]);
  }
  return range;
}

/** The next row in a direction, over unselectable rows when asked to. */
export function rowInDirection(
  from: number,
  direction: 1 | -1,
  last: number,
  skipUnselectable: boolean,
  isSelectable: (index: number) => boolean,
) {
  let index = from + direction;
  while (
    skipUnselectable &&
    index >= 0 &&
    index <= last &&
    !isSelectable(index)
  )
    index += direction;
  return index < 0 || index > last ? from : index;
}

export interface SelectionMove {
  index: number;
  mode: SelectMode;
  keys: readonly string[];
  isSelectable: (index: number) => boolean;
  selection: ReadonlySet<string>;
  multiple: boolean;
  /** Where a range starts, if it has been set. */
  anchor: string | null;
  focusedIndex: number;
}

/**
 * The selection and anchor after moving to a row; null when they stay (a
 * `move`, or a row that can't be selected). A range runs from the anchor,
 * else the focus, else the row itself.
 */
export function selectionAfterMove({
  index,
  mode,
  keys,
  isSelectable,
  selection,
  multiple,
  anchor,
  focusedIndex,
}: SelectionMove): { selection: Set<string>; anchor: string | null } | null {
  if (mode === 'move' || !isSelectable(index)) return null;
  const key = keys[index];
  if (!multiple || mode === 'select') {
    return { selection: new Set([key]), anchor: key };
  }
  if (mode === 'toggle') {
    const next = new Set(selection);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return { selection: next, anchor: key };
  }
  const anchored = anchor === null ? -1 : keys.indexOf(anchor);
  const from =
    anchored >= 0 ? anchored : focusedIndex >= 0 ? focusedIndex : index;
  const range = selectableBetween(keys, isSelectable, from, index);
  return {
    selection:
      mode === 'extendAdd' ? new Set([...selection, ...range]) : new Set(range),
    anchor: keys[from],
  };
}

/** What Enter or double-click acts on: the selection it's in, else the row. */
export function activatedKeys(
  keys: readonly string[],
  index: number,
  selection: ReadonlySet<string>,
  isSelectable: (index: number) => boolean,
) {
  const key = keys[index];
  if (selection.has(key)) return keys.filter((k) => selection.has(k));
  return isSelectable(index) ? [key] : [];
}

/** What's been typed to find a row, and when last. */
export interface Typeahead {
  text: string;
  at: number;
}

/**
 * The row a typed character finds by its label's start, -1 for none.
 * Characters typed close together build a word; repeating one letter cycles
 * through the rows starting with it.
 */
export function findByTyping(
  { text, at }: Typeahead,
  char: string,
  now: number,
  count: number,
  focusedIndex: number,
  getLabel: (index: number) => string,
): { index: number; typeahead: Typeahead } {
  const typed = now - at > TYPEAHEAD_RESET ? char : text + char;
  const typeahead = { text: typed, at: now };
  const cycling = [...typed].every((c) => c === char);
  const needle = cycling ? char : typed;
  const begin =
    focusedIndex < 0 ? 0 : cycling ? focusedIndex + 1 : focusedIndex;
  for (let step = 0; step < count; step++) {
    const index = (begin + step) % count;
    if (getLabel(index).toLowerCase().startsWith(needle)) {
      return { index, typeahead };
    }
  }
  return { index: -1, typeahead };
}
