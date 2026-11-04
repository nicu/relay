// Tone: a small work-focused lexicon (frustration and escalation, praise),
// a negator within three words turning a hit around and an intensifier
// right before strengthening it. Words that describe a system (`fail`,
// `kill`, `crash`) carry none. Scored per sentence, long ones dampened.

import { NO_TONE, TONE } from './lexicons/en';
import {
  hitSpan,
  intensityBefore,
  lazyIndex,
  matchPhrases,
  negatedAt,
  round,
  type Sentence,
} from './segment';
import type { Signal, Span, ToneValue } from './types';

const phrases = lazyIndex(TONE);

/** A total at least this far from 0 leans. */
const LEAN = 1;

export function tone(
  sentences: Sentence[],
  wordCount: number,
): Signal<ToneValue> {
  if (wordCount < 3) return { value: 'unknown', score: 0, evidence: [] };
  let total = 0;
  const hits: { weight: number; span: Span }[] = [];
  for (const sentence of sentences) {
    const { words } = sentence;
    let score = 0;
    for (const hit of matchPhrases(words, phrases())) {
      if (hit.length === 1 && NO_TONE.has(hit.phrase.phrase)) continue;
      let weight = hit.phrase.weight;
      weight *= intensityBefore(words, hit.at);
      if (negatedAt(words, hit.at)) weight *= -0.7;
      score += weight;
      hits.push({ weight, span: hitSpan(sentence, hit) });
    }
    total += score / Math.sqrt(Math.max(1, words.length / 12));
  }
  const value: ToneValue =
    total <= -LEAN ? 'negative' : total >= LEAN ? 'positive' : 'neutral';
  const sign = value === 'negative' ? -1 : 1;
  const evidence =
    value === 'neutral'
      ? []
      : hits.filter((h) => Math.sign(h.weight) === sign).map((h) => h.span);
  return { value, score: round(total), evidence };
}
