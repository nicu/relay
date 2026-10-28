// Urgency: phrases (`urgent`, `outage`, `sev1`), the subject counting
// double, and the deadline: due today or the next working day is high,
// within three working days medium. Exclamation marks alone don't count.

import { workingDaysUntil } from './dates';
import { URGENCY } from './lexicons/en';
import {
  hitSpan,
  intensityBefore,
  lazyIndex,
  matchPhrases,
  negatedAt,
  round,
  type Sentence,
} from './segment';
import type {
  AnalysisInput,
  FoundDate,
  Signal,
  Span,
  UrgencyValue,
} from './types';

const phrases = lazyIndex(URGENCY);

const HIGH = 2.5;
const MEDIUM = 1.2;

export function urgency(
  sentences: Sentence[],
  input: AnalysisInput,
  due: FoundDate | undefined,
  wordCount: number,
): Signal<UrgencyValue> {
  let score = 0;
  const evidence: Span[] = [];
  for (const sentence of sentences) {
    const { words } = sentence;
    for (const hit of matchPhrases(words, phrases())) {
      let weight = hit.phrase.weight * (sentence.inSubject ? 2 : 1);
      weight *= intensityBefore(words, hit.at);
      // `not urgent`, `nothing critical`: calmer, not more pressing.
      if (negatedAt(words, hit.at)) weight = -Math.abs(weight) / 2;
      score += weight;
      if (weight > 0) evidence.push(hitSpan(sentence, hit));
    }
  }
  const days = due && workingDaysUntil(input, due.day);
  if (due && days !== undefined && days <= 3) {
    score = Math.max(score, days <= 1 ? HIGH : MEDIUM);
    evidence.push(due.evidence);
  }
  if (wordCount < 3 && evidence.length === 0) {
    return { value: 'unknown', score: 0, evidence: [] };
  }
  const value: UrgencyValue =
    score >= HIGH ? 'high' : score >= MEDIUM ? 'medium' : 'low';
  return {
    value,
    score: round(score),
    evidence: value === 'low' ? [] : evidence,
  };
}
