// The one way a repository reads a JSON column (docs/data-layer.md ›
// SQLite): a column that's missing, empty or unreadable gives the caller's
// fallback, so one bad row never fails a whole read.

/** `text` parsed, or `fallback` when there's none or it doesn't parse. */
export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (text === null || text === undefined || text === '') return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}
