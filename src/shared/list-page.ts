// What the Rules page and Skills share as lists of things to pick, import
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

/**
 * Who gets the selection when several leave at once: the first that stays
 * after the last of them, else the nearest that stays before.
 */
export function nextAfterAll<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  ids: ReadonlySet<string>,
): T | undefined {
  let last = -1;
  items.forEach((item, index) => {
    if (ids.has(idOf(item))) last = index;
  });
  const stays = (item: T) => !ids.has(idOf(item));
  return (
    items.slice(last + 1).find(stays) ??
    items.slice(0, Math.max(0, last)).reverse().find(stays)
  );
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
