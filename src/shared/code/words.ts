// Words in code names for the code index's search (docs/plans/code-index.md).
// Product knowledge's `identifierWords` keeps `And3DS` as `and3`, `ds` and
// `DSChallenge` as one word; code names glue numbers and acronyms to words
// all the time (`useProcessPaymentAnd3DS`, `on3DsAuthentication`,
// `Payment3DSChallenge`), so here each is its own word, and a number is also
// kept with the word after it (`3ds`), as people write it.

import { STOP_WORDS } from '../knowledge/words';

/** A code name's words, lower case: `processPaymentAnd3DS` → process, payment, and, 3, ds, 3ds. */
export function codeNameWords(name: string): string[] {
  const parts = name
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/(\p{L})(\p{N})/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  const glued = parts.flatMap((part, at) =>
    /^\p{N}+$/u.test(part) && parts[at + 1] ? [part + parts[at + 1]] : [],
  );
  return [...parts, ...glued];
}

/**
 * Words that say what's asked about code without naming any of it ("how
 * the 3DS handling works"): left out of a topic's words, unless nothing
 * else is left.
 */
const GENERIC = new Set([
  'code',
  'diagram',
  'flow',
  'handle',
  'handler',
  'handlers',
  'handling',
  'how',
  'logic',
  'process',
  'processing',
  'work',
  'works',
]);

/** What a topic's text names: its words, without stop words and generic ones. */
export function topicWords(text: string): string[] {
  const all = [
    ...new Set(
      text
        .split(/\s+/)
        .map((word) => word.replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase())
        .filter((word) => word.length > 1),
    ),
  ];
  const specific = all.filter(
    (word) => !STOP_WORDS.has(word) && !GENERIC.has(word),
  );
  return specific.length ? specific : all;
}
