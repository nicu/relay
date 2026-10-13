// Word-level diffs of plain text, for a field's old and new value in an
// issue's activity. Pure and deterministic: the same two texts always give
// the same runs.

export type DiffOp = 'same' | 'add' | 'del';

/** A stretch of text that is kept, added or removed. */
export interface DiffRun {
  text: string;
  op: DiffOp;
}

export interface TextDiff {
  runs: DiffRun[];
  /** Words added and removed. */
  added: number;
  removed: number;
}

/**
 * Most tokens (lines, then words within a changed block) one diff may add
 * or remove. Past it, that stretch shows as removed whole and added whole.
 */
const MAX_EDITS = 1000;

/** Lines, each with its line break. */
const linesOf = (text: string) => text.match(/[^\n]*\n|[^\n]+/g) ?? [];

/** Words and the spaces between them, as separate tokens. */
const wordsOf = (text: string) => text.match(/\s+|\S+/g) ?? [];

const wordCount = (text: string) => text.match(/\S+/g)?.length ?? 0;

const normalise = (text: string) => text.replace(/\r\n?/g, '\n');

/** Lines in a text, ignoring trailing line breaks: "+38 lines". */
export function lineCount(text: string) {
  const trimmed = normalise(text).replace(/\n+$/, '');
  return trimmed ? trimmed.split('\n').length : 0;
}

/**
 * The fewest ops turning `a` into `b` (Myers' O(ND) diff, after the common
 * ends are set aside). Null past `MAX_EDITS`.
 */
function tokenOps(a: string[], b: string[]): DiffRun[] | null {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  const at = (tokens: string[], index: number) => tokens[start + index];

  // v[k + offset]: the furthest x reached on diagonal k (x − y). trace[d]
  // keeps diagonals −d..d as they were before round d, to walk back.
  const limit = Math.min(n + m, MAX_EDITS);
  const offset = limit + 1;
  const v = new Int32Array(2 * offset + 1);
  const trace: Int32Array[] = [];
  let found = n + m === 0;
  for (let d = 0; d <= limit && !found; d++) {
    trace.push(v.slice(offset - d, offset + d + 1));
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
          ? v[offset + k + 1]
          : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && at(a, x) === at(b, y)) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = true;
        break;
      }
    }
  }
  if (!found) return null;

  const middle: DiffRun[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const before = trace[d];
    const past = (k: number) => before[k + d];
    const k = x - y;
    const prevK =
      k === -d || (k !== d && past(k - 1) < past(k + 1)) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : past(prevK);
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      middle.push({ text: at(a, --x), op: 'same' });
      y--;
    }
    if (d === 0) break;
    if (x === prevX) middle.push({ text: at(b, --y), op: 'add' });
    else middle.push({ text: at(a, --x), op: 'del' });
  }
  middle.reverse();

  const same = (tokens: string[]) =>
    tokens.map((text): DiffRun => ({ text, op: 'same' }));
  return [...same(a.slice(0, start)), ...middle, ...same(a.slice(endA))];
}

/** Words of one changed block: removed `from`, added `to`. */
function wordRuns(from: string, to: string): DiffRun[] {
  return (
    tokenOps(wordsOf(from), wordsOf(to)) ?? [
      { text: from, op: 'del' },
      { text: to, op: 'add' },
    ]
  );
}

/**
 * Joins neighbouring runs of the same op, removals before additions between
 * kept text, and drops empty ones.
 */
function merge(runs: DiffRun[]): DiffRun[] {
  const merged: DiffRun[] = [];
  let removed = '';
  let added = '';
  const push = (text: string, op: DiffOp) => {
    if (!text) return;
    const last = merged.at(-1);
    if (last?.op === op) last.text += text;
    else merged.push({ text, op });
  };
  const flush = () => {
    push(removed, 'del');
    push(added, 'add');
    removed = '';
    added = '';
  };
  for (const run of runs) {
    if (run.op === 'del') removed += run.text;
    else if (run.op === 'add') added += run.text;
    else {
      flush();
      push(run.text, 'same');
    }
  }
  flush();
  return merged;
}

/**
 * How `from` became `to`, word by word: lines are matched first, then the
 * words inside each block of changed lines.
 */
export function diffWords(from: string, to: string): TextDiff {
  const a = normalise(from);
  const b = normalise(to);
  const lines = tokenOps(linesOf(a), linesOf(b)) ?? [
    { text: a, op: 'del' as const },
    { text: b, op: 'add' as const },
  ];

  const runs: DiffRun[] = [];
  let removed = '';
  let added = '';
  const flush = () => {
    if (removed || added) runs.push(...wordRuns(removed, added));
    removed = '';
    added = '';
  };
  for (const line of lines) {
    if (line.op === 'del') removed += line.text;
    else if (line.op === 'add') added += line.text;
    else {
      flush();
      runs.push(line);
    }
  }
  flush();

  const result = merge(runs);
  const count = (op: DiffOp) =>
    result
      .filter((run) => run.op === op)
      .reduce((sum, run) => sum + wordCount(run.text), 0);
  return { runs: result, added: count('add'), removed: count('del') };
}
