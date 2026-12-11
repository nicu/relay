// Matching typed text against labels, for search highlights and ranking.

/** Text matched literally inside a regular expression. */
export const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text matched literally by SQL `LIKE … ESCAPE '\'` (`%` and `_` are wildcards). */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

/**
 * `[start, end)` of `query` in `text`, ignoring case and surrounding spaces;
 * undefined when the query is blank or absent.
 */
export function matchIn(
  text: string,
  query: string,
): [number, number] | undefined {
  const q = query.trim().toLowerCase();
  const start = q ? text.toLowerCase().indexOf(q) : -1;
  return start < 0 ? undefined : [start, start + q.length];
}

export interface Scored {
  score: number;
  match?: [number, number];
}

/**
 * How well `label` matches `query` (lower case): 0 prefix, 1 word start,
 * 2 substring, 3 via its section, 4 letters in order; null for no match.
 */
export function scoreOf(
  label: string,
  context: string,
  query: string,
): Scored | null {
  const text = label.toLowerCase();
  let at = text.indexOf(query);
  if (at === 0) return { score: 0, match: [0, query.length] };
  let first: number | undefined;
  while (at > 0) {
    first ??= at;
    if (/[\s\-–—:/(]/.test(text[at - 1])) {
      return { score: 1, match: [at, at + query.length] };
    }
    at = text.indexOf(query, at + 1);
  }
  if (first !== undefined) {
    return { score: 2, match: [first, first + query.length] };
  }
  if (`${context} ${text}`.toLowerCase().includes(query)) return { score: 3 };
  let from = 0;
  for (const char of query.replace(/\s+/g, '')) {
    from = text.indexOf(char, from) + 1;
    if (from === 0) return null;
  }
  return { score: 4 };
}
