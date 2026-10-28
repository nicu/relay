// Whether a text says an earlier ask is settled (`never mind`, `all
// sorted`, `it's done`), not negated: a thread's open action ends at a
// later message that does (docs/plans/email.md › Messages and threads).

import { clean } from './clean';
import { SETTLED } from './lexicons/en';
import { lazyIndex, matchPhrases, negatedAt, sentencesOf } from './segment';

const settled = lazyIndex(SETTLED);

export function saysSettled(text: string): boolean {
  const cleaned = clean(text);
  return sentencesOf(cleaned.text, cleaned.code).some(
    (sentence) =>
      !sentence.code &&
      matchPhrases(sentence.words, settled()).some(
        (hit) => !negatedAt(sentence.words, hit.at),
      ),
  );
}
