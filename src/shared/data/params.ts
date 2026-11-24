// What every read and command shares about its params: the one empty
// params object (so a read without params is one cache entry), and how a
// `limit` is kept in range.

/** The params of a read that takes none. */
export const NO_PARAMS: Readonly<Record<string, never>> = Object.freeze({});

/**
 * A caller's `limit`: at least 1, at most `max`, whole, and `fallback` when
 * it isn't a number.
 */
export const clampLimit = (
  limit: number | undefined,
  fallback: number,
  max: number,
) => Math.min(max, Math.max(1, Math.floor(limit ?? fallback) || fallback));

/**
 * A list read's page (docs/data-layer.md › Paging): at most `limit` items,
 * those after the one `before` names (its id) when it pages by cursor.
 * Ranked reads (the searches) take `limit` alone.
 */
export interface PageParams<Cursor = number> {
  limit?: number;
  before?: Cursor;
}

/** A page of a list read: its items, and whether more follow (`before` the last one's id). */
export interface Page<T> {
  items: T[];
  more: boolean;
}

/** A page from `limit + 1` rows read: the first `limit`, and whether one more was there. */
export const pageOf = <T>(rows: readonly T[], limit: number): Page<T> => ({
  items: rows.slice(0, limit),
  more: rows.length > limit,
});
