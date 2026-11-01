// What the Rules page and Recipes share as lists of things to pick, import
// and delete.

/** Who gets the selection when `id` leaves: the next one, else the last. */
export function nextAfter<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  id: string,
): T | undefined {
  const index = items.findIndex((item) => idOf(item) === id);
  return items[index + 1] ?? items[index - 1];
}

/** An import's first ticks: everything that would change something. */
export const changedIds = <E extends { state: string }>(
  entries: readonly E[],
  idOf: (entry: E) => string,
): ReadonlySet<string> =>
  new Set(entries.filter((entry) => entry.state !== 'unchanged').map(idOf));

/** The set with `id` taken out or put in. */
export function toggledId(
  ids: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
