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
