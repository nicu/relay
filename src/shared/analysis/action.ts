// Action required: whether the text asks something of the user. Request
// phrases, second-person questions, being addressed or named and a deadline
// weigh for it; `FYI`, `no need to` and a negated request against.

import { NO_ACTION, REQUESTS, SECOND_PERSON } from './lexicons/en';
import {
  lazyIndex,
  matchPhrases,
  negatedAt,
  round,
  sentenceSpan,
  type Sentence,
  type Word,
} from './segment';
import type {
  ActionValue,
  AnalysisInput,
  FoundDate,
  Signal,
  Span,
} from './types';

const requests = lazyIndex(REQUESTS);
const noAction = lazyIndex(NO_ACTION);

/** How the text reached the user, counted once it asks something. */
const ADDRESSED = { to: 0.3, mention: 0.5, cc: -0.4, bcc: -0.6 };

/** Whether the words hold one of the user's names (each a run of words). */
export function namesMe(words: Word[], names: string[][]) {
  return words.some((_, at) =>
    names.some(
      (name) =>
        name.length > 0 && name.every((t, i) => words[at + i]?.lower === t),
    ),
  );
}

export function actionRequired(
  sentences: Sentence[],
  input: AnalysisInput,
  names: string[][],
  due: FoundDate | undefined,
  wordCount: number,
): Signal<ActionValue> {
  if (wordCount < 3) return { value: 'unknown', score: 0, evidence: [] };
  let asks = 0;
  let against = 0;
  const asking: { score: number; span: Span }[] = [];
  const declining: Span[] = [];
  for (const sentence of sentences) {
    const { words } = sentence;
    let score = 0;
    for (const hit of matchPhrases(words, requests())) {
      const { weight } = hit.phrase;
      if (weight === 0) continue;
      if (negatedAt(words, hit.at)) {
        against += weight / 2;
        declining.push(sentenceSpan(sentence));
      } else score += weight;
    }
    for (const hit of matchPhrases(words, noAction())) {
      against -= hit.phrase.weight;
      declining.push(sentenceSpan(sentence));
    }
    if (sentence.question) {
      const toYou = words.some((w) => SECOND_PERSON.has(w.lower));
      score += toYou ? (score > 0 ? 0.3 : 1) : 0.4;
    }
    if (score > 0 && namesMe(words, names)) score += 0.5;
    if (score > 0) {
      asks += score;
      asking.push({ score, span: sentenceSpan(sentence) });
    }
  }
  let total = asks - against;
  if (asks > 0) {
    total += input.addressedToMe ? ADDRESSED[input.addressedToMe] : 0;
    if (due) total += 0.5;
  }
  // Nothing asked in a text of some length is a no; a weak ask is unknown.
  const value: ActionValue =
    total >= 1
      ? 'yes'
      : against > 0 || (asks === 0 && wordCount >= 6)
        ? 'no'
        : 'unknown';
  const evidence =
    value === 'yes'
      ? asking
          .toSorted((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((a) => a.span)
      : value === 'no'
        ? declining.slice(0, 3)
        : [];
  return { value, score: round(total), evidence };
}
