// A few words of stored text around what matched, the match marked: search
// results' excerpts (main/db/search.ts) and an issue's mentions
// (shared/mentions.ts).

import type { ExcerptRun } from './data/models';

/** Words in an excerpt. */
export const EXCERPT_WORDS = 14;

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
  const words = [...line.matchAll(/\S+/g)];
  const hit = words.findIndex((word) => word.index + word[0].length > at);
  const from = Math.max(0, hit - 4);
  const to = Math.min(words.length, from + EXCERPT_WORDS);
  let cut = line.slice(
    words[from].index,
    words[to - 1].index + words[to - 1][0].length,
  );
  if (from > 0) cut = `…${cut}`;
  if (to < words.length) cut = `${cut}…`;
  const marks = needles
    .filter(Boolean)
    .map((needle) => needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!marks.length) return [{ text: cut }];
  return cut
    .split(new RegExp(`(${marks.join('|')})`, 'i'))
    .flatMap((piece, index) =>
      piece ? [index % 2 ? { text: piece, hit: true } : { text: piece }] : [],
    );
}

/** An excerpt as one string, its marked words in Markdown **bold** (MCP's). */
export function excerptMarkdown(runs: readonly ExcerptRun[]): string {
  return runs.map((run) => (run.hit ? `**${run.text}**` : run.text)).join('');
}
