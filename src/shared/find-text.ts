// Find in page (`page.find`): matching a query in a page's text. Pure, so
// the window's find bar and any other client match the same way.

/**
 * Case folded, one character for one, so an offset in the folded text is
 * the same offset in the original (a character whose lower case is longer,
 * `İ`, stays as it is). Accents stay strict: `e` doesn't find `é`.
 */
export function foldCase(text: string) {
  let folded = '';
  for (const char of text) {
    const lower = char.toLowerCase();
    folded += lower.length === char.length ? lower : char;
  }
  return folded;
}

/**
 * Where `query` occurs in `text`, ignoring case: each match's start, in
 * order, none overlapping (`aa` in `aaaa` twice). Blank queries match
 * nothing.
 */
export function findAll(text: string, query: string): number[] {
  if (!query.trim()) return [];
  const haystack = foldCase(text);
  const needle = foldCase(query);
  const starts: number[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return starts;
    starts.push(at);
    from = at + needle.length;
  }
}

/** The match after (`1`) or before (`-1`) `current`, wrapping round. */
export function stepMatch(current: number, count: number, by: 1 | -1) {
  if (count === 0) return -1;
  if (current < 0) return by === 1 ? 0 : count - 1;
  return (current + by + count) % count;
}

/** The find bar's count: `3 of 12`, `No results`, nothing before typing. */
export function matchCountLabel(current: number, count: number, query: string) {
  if (!query.trim()) return '';
  if (count === 0) return 'No results';
  return `${current + 1} of ${count}`;
}

/** A piece of a quoted line, the match marked. */
export interface FindRun {
  text: string;
  hit: boolean;
}

/** Room either side of the match in its quote, in characters. */
const QUOTE_ROOM = 48;

/**
 * The current match's line as the find bar quotes it when the page cuts it
 * off: whitespace collapsed, about `room` characters either side, an `…`
 * where it's cut.
 */
export function matchQuote(
  before: string,
  match: string,
  after: string,
  room = QUOTE_ROOM,
): FindRun[] {
  const squash = (text: string) => text.replace(/\s+/g, ' ');
  let head = squash(before).trimStart();
  let tail = squash(after).trimEnd();
  if (head.length > room) head = `…${head.slice(-room).trimStart()}`;
  if (tail.length > room) tail = `${tail.slice(0, room).trimEnd()}…`;
  return [
    { text: head, hit: false },
    { text: squash(match), hit: true },
    { text: tail, hit: false },
  ].filter((run) => run.text);
}
