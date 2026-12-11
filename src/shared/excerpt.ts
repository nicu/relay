// A few words of stored text around what matched, the match marked: search
// results' excerpts (main/db/search.ts) and an issue's mentions
// (shared/mentions.ts).

import type { ExcerptRun } from './data/models';
import { escapeRegExp } from './text-match';

/** Words in an excerpt. */
export const EXCERPT_WORDS = 14;

/**
 * `line` cut to `size` words around the character at `at`, `before` of
 * them ahead of its word, with `…` where it's cut. `fill`: near the end it
 * starts earlier so it still holds `size` words, and a line that short is
 * whole.
 */
export function wordsAround(
  line: string,
  at: number,
  {
    size,
    before,
    fill = false,
  }: { size: number; before: number; fill?: boolean },
): string {
  const words = [...line.matchAll(/\S+/g)];
  if (words.length === 0) return line;
  const hit = Math.max(
    0,
    words.findIndex((word) => word.index + word[0].length > at),
  );
  const from = Math.max(
    0,
    fill ? Math.min(hit - before, words.length - size) : hit - before,
  );
  const to = Math.min(words.length, from + size);
  const last = words[to - 1];
  const cut = line.slice(words[from].index, last.index + last[0].length);
  return `${from > 0 ? '…' : ''}${cut}${to < words.length ? '…' : ''}`;
}

/** `text` in runs, each place a needle is (any case) marked, in the needles' order of preference. */
export function markNeedles(
  text: string,
  needles: readonly string[],
): ExcerptRun[] {
  const marks = needles.filter(Boolean).map(escapeRegExp);
  if (!marks.length) return text ? [{ text }] : [];
  return text
    .split(new RegExp(`(${marks.join('|')})`, 'i'))
    .flatMap((piece, index) =>
      piece ? [index % 2 ? { text: piece, hit: true } : { text: piece }] : [],
    );
}

/**
 * An excerpt of `text` around the first of `needles` (its start without
 * any), each needle marked; null for empty text.
 */
export function excerptOf(
  text: string,
  needles: string[],
): ExcerptRun[] | null {
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return null;
  const lower = line.toLowerCase();
  const found = needles
    .map((needle) => lower.indexOf(needle))
    .filter((at) => at >= 0);
  const at = found.length ? Math.min(...found) : 0;
  return markNeedles(
    wordsAround(line, at, { size: EXCERPT_WORDS, before: 4 }),
    needles,
  );
}

/** An excerpt as one string, its marked words in Markdown **bold** (MCP's). */
export function excerptMarkdown(runs: readonly ExcerptRun[]): string {
  return runs.map((run) => (run.hit ? `**${run.text}**` : run.text)).join('');
}
