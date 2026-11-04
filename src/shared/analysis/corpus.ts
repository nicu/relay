// How rare a word is in the local issue corpus (summaries and descriptions):
// what is distinctive for these projects outweighs generic words.

import { STOP_WORDS } from './lexicons/en';
import type { Word } from './segment';
import type { Vocabulary } from './types';

/** Documents holding `term`; 0 for words the corpus never saw. */
export function documentsWith(vocabulary: Vocabulary, term: string) {
  const df = vocabulary.documentFrequency;
  return Object.hasOwn(df, term) ? df[term] : 0;
}

/** Inverse document frequency, 1 and up; 1 for every word with no corpus. */
export function idfOf(vocabulary: Vocabulary) {
  const n = vocabulary.documentCount;
  if (n <= 0) return () => 1;
  return (term: string) =>
    Math.log((n + 1) / (documentsWith(vocabulary, term) + 1)) + 1;
}

/** A word that can carry meaning: not a stop word, has a letter, 2+ long. */
export const isContent = (w: Word) =>
  w.lower.length > 1 && !STOP_WORDS.has(w.lower) && /\p{L}/u.test(w.lower);
